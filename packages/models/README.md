# @handy-computer/models

The speech-to-text model catalog and the recommendation method shared by
Handy, Pi Voice, and models.handy.computer. Same package version, same engine,
same languages: same picks everywhere.

## Four levels

| Level | What it is | Where it comes from |
|---|---|---|
| Loadable | Anything the app's engine can open, including a GGUF from disk | the app, at runtime |
| Published | Every model transcribe.cpp publishes (`ALL_MODELS`) | transcribe.cpp `catalog/` |
| Curated | Shown by default and the only models ever recommended (`CURATED_MODELS`) | `curation.yaml` |
| Recommended | Best, Fast and Accurate for the user's languages | computed by `recommend()`, never stored |

Each app chooses how far past Curated it goes. Pi Voice shows Curated; Handy
can also search Published. A model that leaves Curated stays Published, so a
saved setting that points at it keeps resolving through `getModel(id)`.

## Use

```ts
import { recommend, CURATED_MODELS, getModel, modelFile, languageAccuracyGrade, modelWaitSeconds,
  speedMeterLevel, autoLanguagePolicy, LANGUAGE_DETECTION_MODEL } from "@handy-computer/models";

// Best/Fast/Accurate from the curated models this engine can load.
const picks = recommend(["en", "de"], { engineVersion: transcribeVersion() });
for (const pick of picks) {
  pick.roles;          // ["best"], ["fast", "accurate"], ...
  pick.status;         // eligible | experimental | unsupported | unbenchmarked
  const file = modelFile(pick.model); // the default (benchmarked) file: files[quant]
  pick.model.repository, pick.model.revision, file.filename, file.size, file.sha256;
}
```

Download from `https://huggingface.co/<repository>/resolve/<revision>/<filename>`
and verify `sha256`. `files` holds every published file, keyed by quant;
`quant` names the default.

`previousRevisions` lists the revisions this model was pinned to before
`revision`, most recently replaced first, and only ever grows. A download at
one of them was shipped before, but may contain identical model bytes (for
example, after a file relocation). Compare hashes before treating it as a
model update. A download at neither isn't one the catalog ever shipped.
Cache reuse and migration are the app's responsibility.

Beyond the four capability booleans (plus `diarize`), each model carries
what its transcribe.cpp record says it can do, so an app can show it before
the download: `streaming` (mode and latency presets, or null),
`translation` (targets and `[from, to]` pairs, or null),
`timestampGranularities`, `maxSpeakers` (diarizing models), `maxAudioSeconds`
(null: no practical limit; absent: the record doesn't say) and
`longFormStrategy`. A fact the record leaves
out is null or empty, never guessed here. `englishPicks` holds
`recommend(["en"])` as ids, for readers that can't run the method.

Rust reads the same file. The `handy-models` crate
([`crates/handy-models`](../../crates/handy-models)) compiles it in, at the
same version, with serde types and helpers; `generate` writes its copy and
CI fails if the two differ. Unknown fields can be ignored; the `schema`
number changes on any breaking change.

The functions Pi Voice had keep their names and behaviour (`recommendModels`,
`benchmarkModels`, `frontierModelIds`, `accuracyGrade`, `languageAccuracyGrade`,
`speedMeterLevel`, `modelWaitSeconds`, `getPreferredRecommendationLanguages`,
`autoLanguagePolicy`, `undetectablePreferences`, `rankCatalogModels`, ...).
`createCatalog(data)` binds them all to a different catalog, e.g. one fetched
at runtime.

### How the picks are made

Every pick is judged on the benchmark machines, not the user's: error is the
FLEURS word (or character) error rate at the default quant, and wait is the
processing time after a 30-second dictation (`dictationSeconds`). For several
languages, error is the geometric mean over them, and the worst one is kept too.
The values below are `methodology` in `curation.yaml`.

1. **The pool.** Only models that speak every chosen language and have
   benchmarks for them. Quality is a hard constraint: if any model stays under
   `maxLanguageErrorPercent` (20%) on every chosen language, only those count,
   and among them models that can switch between the languages automatically
   come first.
2. **Best** balances accuracy and wait in proportion, among the pool within
   `overallMaxWaitSeconds` (5 s). The lowest score wins:

   ```
   accuracy = ½ × error + ½ × worst language's error        (worstLanguageWeight 0.5)
              × 0.95 for streaming models                    (streamingErrorDiscount)
   score    = ln(accuracy + 3) + β × ln(max(wait, 1.5 s))    (errorOffsetPercent, instantWaitSeconds)
   β        = ln(1 / (1 − 0.2)) / ln 3                       (speedTradeErrorShare)
   ```

   In words: a model three times as fast may make up to 20% more errors and
   still be the better pick. Ratios rather than points or seconds, because
   going from 3 s to 1 s feels like going from 1.5 s to 0.5 s, and 6% error
   is to 3% what 12% is to 6%. Three points are added to every error first,
   so small gaps between already low error rates (3.7% against 4.7%) count
   for less than the same ratio between high ones. Waits under 1.5 s all
   count as instant. For several languages the worst one weighs half, so a
   model that is good at English cannot hide a weak second language.
   Streaming models, which type while the user speaks, get a small edge.
   When no usable model fits 5 s, the same score decides among those within
   `accurateMaxWaitSeconds` (10 s), and past that the quickest usable model.
3. **Fast** is the most accurate model in the pool that finishes within
   `fastCpuMaxWaitSeconds` (4 s) on the benchmark CPU, else the quickest one
   there.
4. **Accurate** is the most accurate model in the pool within
   `accurateMaxWaitSeconds` (10 s), else the most accurate one.
5. When no model is under the floor, the closest one carries every role: it
   is `experimental` below `experimentalMaxErrorPercent` (30%), or when its
   confidence interval reaches it, otherwise `unsupported`. A pick at or over
   `noteMinErrorPercent` (15%) on some language is still recommended, with
   the shortfall named.

`bestScore(methodology, model)` exposes the Best score, so an app that ranks
models itself (on another machine tier, say) orders them the same way.

### Grades and the speed meter

Grades are on measured error at the benchmarked quant: A under 5%, B under
10%, C under 20%, D under 30%, F beyond; each `+`/`-` step is a factor of
∛2. The speed meter counts how many of 1.5, 3, 5, 10 and 20 seconds the
model beats when processing a 30-second dictation on the benchmark GPU.

## curation.yaml

The hand-edited editorial configuration. It holds:

- `transcribeCpp`: the transcribe.cpp release to build from. Use the engine
  version the apps ship; benchmarks can change with engine behaviour.
- `benchmarks`: which quant, dataset and machines the picks are judged on.
- `methodology`: the recommendation thresholds.
- `languageDetector`: the shared spoken-language detector, and its default
  `quant` (F16; every other quant stays in `files`).
- `models`: the curated models, by Hugging Face repo name without `-gguf`,
  each with a `description`. Listing a model is what makes it curated;
  removing it makes it Published only.
- `names`: the display name of every published model, curated or not. A
  model missing here gets a name tidied from its id, and the daily PR lists
  it.

Everything else (languages, capabilities, licence, files, sizes, benchmarks)
comes from transcribe.cpp. If a fact is wrong, fix it in transcribe.cpp.
Byte-identical download relocations can be recorded in `pins.json` as described below.

## Updating

```sh
npm run pins       # after changing transcribeCpp: pin new or re-uploaded files
npm run generate   # rebuild catalog.json from curation.yaml + transcribe.cpp + pins.json
npm run snapshot   # print every pick that changed, and accept the new snapshot
npm test
```

`generate` reads a transcribe.cpp checkout (default `../../../transcribe.cpp`,
or `--transcribe-cpp`/`TRANSCRIBE_CPP`) at the tag in `curation.yaml`, and
needs its tags. It is offline: Hugging Face is only contacted by `npm run
pins`.

`pins.json` is a lock file. Automatic refresh keeps an existing pin while
its file paths and sizes match the release. Otherwise it tries the existing
and preferred revisions, then the newest matching revision. The old revision
moves to the pin's `previous` list. CI fails any change that drops a revision.

A byte-identical file relocation does not need an engine release. After
verifying every relocated file's SHA-256 and size on Hugging Face, update the
pin's `revision`, retain the old revision in `previous`, and add `filename`
to each relocated file entry with its new repository-relative path. Keep the
entry's key as the path from the engine release and keep its hash and size
unchanged. Run `npm run generate` to emit the new download paths. Regular pin
refresh preserves these entries; a later engine release with new paths can
resolve them normally. Revision-based caches may need migration, but matching
hashes mean the existing model bytes remain valid.

When Hugging Face spells a repo differently from transcribe.cpp (after a
rename or a case change, which only redirect), the pin records Hugging Face's
spelling and the catalog's `repository` uses it, since Hugging Face tools name
cache folders after it. The id stays transcribe.cpp's.

A public Hugging Face repo counts as released. A model whose repo is still
private gets no pin and is left out of the catalog; a later `pins` picks it
up once the repo is public. Nothing in this repository names such a model:
not `pins.json`, the logs or the daily PR (all public). `generate` prints only
how many models it left out.

## Automation (`.github/workflows/models.yml`)

Every day the workflow runs `npm run update`: it moves `curation.yaml` to the
newest transcribe.cpp release, refreshes pins, regenerates, re-snapshots the
picks, bumps the patch version, and tests. In practice it only finds
something when transcribe.cpp tags a new release. Then:

| What changed | What happens |
|---|---|
| Nothing | nothing |
| Anything | opens (or refreshes) one PR, `bot/models-catalog`, with the changes in words; merging publishes |
| A new model that would be picked if curated | an issue per model with the evidence and the YAML to paste; close it to say no |

The PR leads with what needs a closer look: pick changes; a curated model's
(or the language detector's) download, licence, languages, capabilities or
minimum engine; and models that need a name. Nothing reaches main or npm without a merge, and every
release is a patch.

PRs and pushes run `generate --check`, the tests and the build. A push to main
with a new `version` in package.json publishes, so a hand edit (curating a
model, changing a threshold) is: edit `curation.yaml`, `npm run generate &&
npm run snapshot`, bump the version, open a PR.

To decline a review PR, change `curation.yaml` or the method on main;
closing the PR alone means the same update reopens it the next day.

One-time setup:

1. Repository Settings → Actions → General → Workflow permissions: allow
   GitHub Actions to create and approve pull requests.
2. Publish 0.1.0 by hand once (`npm publish --access public` from this
   folder), then on npmjs.com add a trusted publisher for the package:
   GitHub Actions, `handy-computer/models`, workflow
   `models.yml`. Trusted publishing needs no token to rotate. Alternatively,
   set an `NPM_TOKEN` repository secret.
3. Optional: an `HF_TOKEN` secret, if Hugging Face rate-limits the pin step.
4. The Rust crate: publish `crates/handy-models` once by hand (`cargo
   publish`), then on crates.io add a trusted publisher for it: GitHub,
   `handy-computer/models`, workflow `models.yml`. A push to main with a new
   crate version (always the package's) then publishes it too.

`test/fixtures/pi-voice-picks.json` and `pi-voice-data.json` record Pi
Voice's picks and data at the time of the move; `parity.test.ts` proves this
code still reproduces their status, Fast and Accurate picks exactly (Best has
changed since, see above). `picks.json` is this package's own snapshot.
