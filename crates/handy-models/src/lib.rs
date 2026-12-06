//! The curated transcribe.cpp model catalog shared by Handy, Pi Voice and
//! models.handy.computer: the same `catalog.json` the npm package
//! `@handy-computer/models` ships, at the same version, compiled in.
//!
//! ```
//! let catalog = handy_models::catalog();
//! let model = catalog.model("qwen3-asr-0.6b").unwrap(); // any case
//! let file = model.default_file().unwrap();
//! let url = model.download_url(file); // verify file.sha256 after download
//! # assert!(url.starts_with("https://huggingface.co/"));
//! ```
//!
//! Only the stable model fields are typed; anything else in the file
//! (benchmarks, methodology, fields added later) is ignored. Recommendations
//! for arbitrary languages need the npm package's `recommend()`; the English
//! picks are precomputed in [`Catalog::english_picks`].

use std::collections::BTreeMap;
use std::fmt;
use std::sync::OnceLock;

use serde::Deserialize;

/// The catalog schema this crate reads. It changes on any breaking change;
/// additive fields keep it.
pub const SCHEMA: u32 = 2;

/// The bundled catalog.json, verbatim.
pub const CATALOG_JSON: &str = include_str!("../catalog.json");

/// The bundled catalog, parsed once.
pub fn catalog() -> &'static Catalog {
    static CATALOG: OnceLock<Catalog> = OnceLock::new();
    CATALOG.get_or_init(|| parse(CATALOG_JSON).expect("the bundled catalog.json is valid (tested)"))
}

/// Parse a catalog.json, e.g. a newer one fetched at runtime. Fails on any
/// schema other than [`SCHEMA`].
pub fn parse(json: &str) -> Result<Catalog, Error> {
    #[derive(Deserialize)]
    struct Head {
        schema: u32,
    }
    let head: Head = serde_json::from_str(json).map_err(Error::Json)?;
    if head.schema != SCHEMA {
        return Err(Error::Schema(head.schema));
    }
    serde_json::from_str(json).map_err(Error::Json)
}

#[derive(Debug)]
pub enum Error {
    Json(serde_json::Error),
    /// A schema this crate doesn't read.
    Schema(u32),
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Json(error) => write!(f, "invalid catalog.json: {error}"),
            Error::Schema(schema) => write!(f, "catalog schema {schema} is not {SCHEMA}"),
        }
    }
}

impl std::error::Error for Error {}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Catalog {
    pub schema: u32,
    /// The transcribe.cpp release the facts come from, e.g. "0.5.2".
    pub transcribe_cpp: String,
    /// Id of the shared spoken-language detector.
    pub language_detector: String,
    /// `recommend(["en"])`, as ids. Catalogs before 0.4.0 lack it.
    #[serde(default)]
    pub english_picks: Option<EnglishPicks>,
    /// Every published model: curated first, then the rest by id.
    pub models: Vec<Model>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct EnglishPicks {
    pub best: String,
    pub fast: String,
    pub accurate: String,
}

impl Catalog {
    /// A model by id, ignoring case (apps have spelled ids differently).
    pub fn model(&self, id: &str) -> Option<&Model> {
        self.models.iter().find(|model| model.id == id).or_else(|| {
            self.models
                .iter()
                .find(|model| model.id.eq_ignore_ascii_case(id))
        })
    }

    /// Shown by default and the only models ever recommended.
    pub fn curated(&self) -> impl Iterator<Item = &Model> {
        self.models
            .iter()
            .filter(|model| model.curated && model.role == Role::Asr)
    }

    pub fn language_detector(&self) -> Option<&Model> {
        self.model(&self.language_detector)
    }

    /// The English picks as models: (best, fast, accurate).
    pub fn english_picks(&self) -> Option<(&Model, &Model, &Model)> {
        let picks = self.english_picks.as_ref()?;
        Some((
            self.model(&picks.best)?,
            self.model(&picks.fast)?,
            self.model(&picks.accurate)?,
        ))
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Model {
    /// Hugging Face repo name without "-gguf", e.g. "Qwen3-ASR-0.6B". Stable.
    pub id: String,
    pub name: String,
    /// Editorial copy for curated models; empty for the rest.
    pub description: String,
    /// Hugging Face repo, e.g. "handy-computer/Qwen3-ASR-0.6B-gguf".
    pub repository: String,
    /// The pinned commit every file and hash belongs to.
    pub revision: String,
    /// Revisions pinned before, most recent first. Files there may be
    /// byte-identical; compare hashes before treating one as an update.
    #[serde(default)]
    pub previous_revisions: Vec<String>,
    /// SPDX id, or "other".
    pub license: String,
    /// The loader architecture (GGUF general.architecture).
    pub family: String,
    pub parameters: Option<String>,
    /// Language codes in the model's own spelling.
    pub languages: Vec<String>,
    pub capabilities: Capabilities,
    /// How it streams; None when it doesn't (or before 0.4.0).
    #[serde(default)]
    pub streaming: Option<Streaming>,
    /// Where it translates to; None when it doesn't (or before 0.4.0).
    #[serde(default)]
    pub translation: Option<Translation>,
    /// "segment", "word" or "token"; empty when none.
    #[serde(default)]
    pub timestamp_granularities: Vec<String>,
    /// The most speakers a diarizing model tells apart, when known.
    #[serde(default)]
    pub max_speakers: Option<u32>,
    /// The longest usable input in seconds, when the record says. `None`
    /// means unknown or no practical limit: see `long_form_strategy`
    /// ("chunked-unbounded" has none).
    #[serde(default)]
    pub max_audio_seconds: Option<f64>,
    /// "chunked-unbounded", "hard-cap" or "soft-window".
    #[serde(default)]
    pub long_form_strategy: Option<String>,
    /// The default file's key in `files`.
    pub quant: String,
    pub role: Role,
    /// Shown by default and eligible for recommendations.
    pub curated: bool,
    /// Oldest transcribe.cpp release that publishes these exact files.
    #[serde(default)]
    pub min_engine: Option<String>,
    /// Every published file, keyed by quant.
    pub files: BTreeMap<String, ModelFile>,
}

impl Model {
    /// The default (benchmarked) file.
    pub fn default_file(&self) -> Option<&ModelFile> {
        self.files.get(&self.quant)
    }

    /// `https://huggingface.co/<repository>/resolve/<revision>/<filename>`.
    pub fn download_url(&self, file: &ModelFile) -> String {
        format!(
            "https://huggingface.co/{}/resolve/{}/{}",
            self.repository, self.revision, file.filename
        )
    }
}

/// What a model is for. Only `Asr` models transcribe or get recommended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Asr,
    Langid,
    Vad,
    Diarize,
    /// End-of-turn detection.
    Turn,
    /// A role added after this crate version.
    #[serde(other)]
    Other,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub streaming: bool,
    pub translate: bool,
    pub language_detection: bool,
    #[serde(default)]
    pub timestamps: bool,
    #[serde(default)]
    pub diarize: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Streaming {
    /// "buffered", "cache-aware" or "native", when known.
    pub mode: Option<String>,
    /// The shipped latency presets; empty when the record lists none.
    #[serde(default)]
    pub presets: Vec<StreamingPreset>,
}

/// A latency preset, in milliseconds of audio.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamingPreset {
    pub name: String,
    pub left_ms: Option<f64>,
    pub chunk_ms: Option<f64>,
    pub right_ms: Option<f64>,
    /// Audio buffered before a chunk's words appear: the delay a user feels.
    pub lookahead_ms: Option<f64>,
    #[serde(default)]
    pub default: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Translation {
    /// Targets reachable from any source; None when only `pairs` apply.
    pub targets: Option<Vec<String>>,
    /// The only accepted (from, to) pairs; None when unrestricted.
    pub pairs: Option<Vec<(String, String)>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ModelFile {
    /// Path within the repository at the model's revision.
    pub filename: String,
    pub size: u64,
    pub sha256: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_catalog_parses_with_every_model_downloadable() {
        let catalog = catalog();
        assert_eq!(catalog.schema, SCHEMA);
        assert!(catalog.models.len() > 50);
        for model in &catalog.models {
            assert_eq!(model.revision.len(), 40, "{}", model.id);
            let file = model
                .default_file()
                .unwrap_or_else(|| panic!("{} has no default file", model.id));
            assert_eq!(file.sha256.len(), 64, "{}", model.id);
            assert!(file.size > 0);
            assert_ne!(
                model.role,
                Role::Other,
                "{}: a role this crate doesn't know",
                model.id
            );
        }
    }

    #[test]
    fn lookup_ignores_case_and_prefers_an_exact_match() {
        let catalog = catalog();
        let model = catalog
            .model("qwen3-asr-0.6b")
            .expect("found ignoring case");
        assert_eq!(model.id, "Qwen3-ASR-0.6B");
        assert_eq!(
            catalog.model("Qwen3-ASR-0.6B").unwrap().id,
            "Qwen3-ASR-0.6B"
        );
        assert!(catalog.model("no-such-model").is_none());
    }

    #[test]
    fn curated_models_are_transcription_models() {
        let curated: Vec<_> = catalog().curated().collect();
        assert!(!curated.is_empty());
        assert!(curated
            .iter()
            .all(|model| model.role == Role::Asr && !model.description.is_empty()));
        let turn = catalog()
            .models
            .iter()
            .filter(|model| model.role == Role::Turn);
        assert!(turn.clone().count() > 0 && turn.clone().all(|model| !model.curated));
        assert_eq!(catalog().language_detector().unwrap().role, Role::Langid);
    }

    #[test]
    fn download_url_is_pinned() {
        let model = catalog().model("whisper-large-v3-turbo").unwrap();
        let file = model.default_file().unwrap();
        assert_eq!(
            model.download_url(file),
            format!(
                "https://huggingface.co/handy-computer/whisper-large-v3-turbo-gguf/resolve/{}/{}",
                model.revision, file.filename
            ),
        );
    }

    #[test]
    fn english_picks_are_curated_models() {
        let (best, fast, accurate) = catalog().english_picks().expect("English picks");
        for model in [best, fast, accurate] {
            assert!(model.curated && model.role == Role::Asr, "{}", model.id);
        }
    }

    #[test]
    fn facts_match_capabilities() {
        for model in &catalog().models {
            assert_eq!(
                model.streaming.is_some(),
                model.capabilities.streaming,
                "{}",
                model.id
            );
            assert_eq!(
                model.translation.is_some(),
                model.capabilities.translate,
                "{}",
                model.id
            );
            assert_eq!(
                !model.timestamp_granularities.is_empty(),
                model.capabilities.timestamps,
                "{}",
                model.id
            );
            assert!(model.long_form_strategy.is_some(), "{}", model.id);
        }
        let models = &catalog().models;
        assert!(models.iter().any(|model| model
            .streaming
            .as_ref()
            .is_some_and(|s| !s.presets.is_empty())));
        assert!(models.iter().any(|model| model
            .translation
            .as_ref()
            .is_some_and(|t| t.pairs.is_some())));
    }

    #[test]
    fn unknown_fields_and_roles_are_ignored_and_other_schemas_refused() {
        let json = r#"{"schema": 2, "transcribeCpp": "9.9.9", "languageDetector": "x", "future": [1],
            "models": [{"id": "x", "name": "X", "description": "", "repository": "o/x-gguf",
            "revision": "r", "license": "mit", "family": "f", "parameters": null, "languages": [],
            "capabilities": {"streaming": false, "translate": false, "languageDetection": false, "new": true},
            "quant": "Q8_0", "role": "something-new", "curated": false, "files": {}, "alsoNew": {}}]}"#;
        let catalog = parse(json).unwrap();
        assert_eq!(catalog.models[0].role, Role::Other);
        assert!(catalog.english_picks.is_none() && catalog.models[0].streaming.is_none());
        let next = json.replacen("\"schema\": 2", "\"schema\": 3", 1);
        assert!(matches!(parse(&next), Err(Error::Schema(3))));
    }
}
