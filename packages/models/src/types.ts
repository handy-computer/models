/**
 * What a published model is for: transcription, spoken-language detection,
 * voice activity, speaker diarization, or end-of-turn detection. Only `asr`
 * models transcribe or get recommended. A test fails when transcribe.cpp
 * publishes a role missing here.
 */
export const MODEL_ROLES = ["asr", "langid", "vad", "diarize", "turn"] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

export type TimestampGranularity = "segment" | "word" | "token";

/**
 * How long input is handled: chunked without a limit, refused past a hard
 * cap, or degrading past a soft window.
 */
export type LongFormStrategy = "chunked-unbounded" | "hard-cap" | "soft-window";

/** A streaming latency preset, in milliseconds of audio. */
export type StreamingPreset = {
  readonly name: string;
  /** Left context kept. */
  readonly leftMs: number | null;
  readonly chunkMs: number | null;
  /** Right context awaited. */
  readonly rightMs: number | null;
  /** Audio buffered before a chunk's words appear: the delay a user feels. */
  readonly lookaheadMs: number | null;
  /** The preset the engine uses unless told otherwise. */
  readonly default: boolean;
};

export type ModelFile = {
  /** Path within the repository at `revision`. */
  readonly filename: string;
  /** Exact size in bytes. */
  readonly size: number;
  /** Content hash at `revision`: the trust anchor for any download source. */
  readonly sha256: string;
};

export type CatalogModel = {
  /** Hugging Face repo name without "-gguf", e.g. "Qwen3-ASR-0.6B". Stable. */
  readonly id: string;
  readonly name: string;
  /** Editorial copy for curated models; empty for the rest. */
  readonly description: string;
  /** Hugging Face repo, e.g. "handy-computer/Qwen3-ASR-0.6B-gguf". */
  readonly repository: string;
  /** Pinned commit; download from `resolve/<revision>/<filename>`. */
  readonly revision: string;
  /**
   * Revisions shipped before `revision`, most recently replaced first. A
   * download at one of these may have identical bytes after a relocation;
   * compare hashes before treating it as a model update. One at neither
   * is not a revision shipped by this catalog.
   */
  readonly previousRevisions: readonly string[];
  /** SPDX id, or "other". */
  readonly license: string;
  /** The loader architecture (the GGUF's general.architecture). */
  readonly family: string;
  readonly parameters: string | null;
  /** Language codes in the model's own spelling. */
  readonly languages: readonly string[];
  readonly capabilities: {
    readonly streaming: boolean;
    readonly translate: boolean;
    readonly languageDetection: boolean;
    /** Can return word or segment timestamps. */
    readonly timestamps: boolean;
    /** Labels speakers. Catalogs before 0.4.0 lack it. */
    readonly diarize?: boolean;
  };
  // The facts below come from the transcribe.cpp record. Catalogs before
  // 0.4.0 lack them; a fact the record leaves out is null, never guessed.
  /** How a streaming model streams; null when it doesn't. */
  readonly streaming?: {
    /** "buffered", "cache-aware" or "native", when known. */
    readonly mode: string | null;
    /** The shipped latency presets; empty when the record lists none. */
    readonly presets: readonly StreamingPreset[];
  } | null;
  /** Where a translating model translates to; null when it doesn't. */
  readonly translation?: {
    /** Targets reachable from any source language; null when only `pairs` apply. */
    readonly targets: readonly string[] | null;
    /** The only accepted [from, to] pairs; null when any source reaches every target. */
    readonly pairs: readonly (readonly [string, string])[] | null;
  } | null;
  /** What timestamps come back; empty when none. */
  readonly timestampGranularities?: readonly TimestampGranularity[];
  /** The most speakers a diarizing model tells apart (null when unknown). Only on diarizing models. */
  readonly maxSpeakers?: number | null;
  /**
   * The longest usable input in seconds; null means no practical limit.
   * Absent when the record doesn't say: see `longFormStrategy`.
   */
  readonly maxAudioSeconds?: number | null;
  /** How long input is handled (transcribe.cpp's docs/input-limits.md). */
  readonly longFormStrategy?: LongFormStrategy | null;
  /** The default file's key in `files`: always the benchmarked quant for curated models. */
  readonly quant: string;
  readonly role: ModelRole;
  /** Shown by default and eligible for recommendations. */
  readonly curated: boolean;
  /** Oldest transcribe.cpp release that publishes these exact files. */
  readonly minEngine?: string;
  /** Every published file by quant, the default included. */
  readonly files: Readonly<Record<string, ModelFile>>;
};

/**
 * The picks in plain words. Wait is the seconds after a dictation of
 * `dictationSeconds`, on the benchmark GPU unless said otherwise. When
 * several languages were chosen, automatic switching is preferred, but a
 * usable manual model beats an automatic model over the error floor. Quality
 * is a hard constraint whenever any model stays under
 * `maxLanguageErrorPercent` on every chosen language. The overall pick has
 * the lowest bestScore; its `overallMaxWaitSeconds` limit relaxes before
 * quality does. The fast pick is judged on the benchmark CPU: the most
 * accurate usable model within
 * `fastCpuMaxWaitSeconds`, else the quickest usable model. The most accurate
 * pick has the lowest error among usable models within
 * `accurateMaxWaitSeconds`, else the most accurate usable model. When no
 * usable model exists, the closest model carries every role. It remains
 * experimental below `experimentalMaxErrorPercent`, or when its lower
 * confidence bound reaches that cutoff; otherwise it is unsupported. A pick
 * that is usable but reaches `noteMinErrorPercent` on some chosen language is
 * still recommended, with the shortfall named rather than left to be
 * discovered: the usable band spans most of an order of magnitude, so silence
 * across all of it would say the same thing about very different models.
 */
export type Methodology = {
  readonly dictationSeconds: number;
  /** A model three times as fast may make this share more errors (0.2 = 20%). */
  readonly speedTradeErrorShare: number;
  /** Added to every error before comparing, in percentage points. */
  readonly errorOffsetPercent: number;
  /** Waits up to this many seconds all count as the same. */
  readonly instantWaitSeconds: number;
  /** Weight of the worst chosen language against the geometric mean (0 to 1). */
  readonly worstLanguageWeight: number;
  /** Share taken off a streaming model's error (0.05 = 5%). */
  readonly streamingErrorDiscount: number;
  readonly overallMaxWaitSeconds: number;
  readonly maxLanguageErrorPercent: number;
  readonly noteMinErrorPercent: number;
  readonly experimentalMaxErrorPercent: number;
  readonly fastCpuMaxWaitSeconds: number;
  readonly accurateMaxWaitSeconds: number;
};

export type MachineTier = "accelerated" | "cpu";

export type AccuracyCell = {
  /** Word or character error, in percent. */
  readonly error: number;
  /** Lower bound of the 95% confidence interval, when measured. */
  readonly ciLower?: number;
};

export type ModelResults = {
  /** Keyed by language identity (see languageIdentity). */
  readonly accuracy: Readonly<Record<string, AccuracyCell>>;
  /** Real-time factor on each benchmark tier. */
  readonly performance: Readonly<Partial<Record<MachineTier, number>>>;
};

/** The shape of catalog.json. */
export type CatalogData = {
  readonly schema: 2;
  /** The transcribe.cpp release the facts and benchmarks come from. */
  readonly transcribeCpp: string;
  readonly methodology: Methodology;
  readonly benchmarks: unknown;
  /** Id of the shared spoken-language detector. */
  readonly languageDetector: string;
  /**
   * recommend(["en"]) at the catalog's engine, as model ids, for readers
   * that can't run the method. Catalogs before 0.4.0 lack it.
   */
  readonly englishPicks?: { readonly best: string; readonly fast: string; readonly accurate: string };
  /** Every published model: curated first, then the rest by id. */
  readonly models: readonly CatalogModel[];
  /** Benchmark results keyed by model id. */
  readonly results: Readonly<Record<string, ModelResults>>;
};
