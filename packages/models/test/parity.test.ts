// Proves the method moved from Pi Voice unchanged: this package's code, fed
// Pi Voice's own data, makes exactly the picks Pi Voice's code makes. The Best
// pick has changed since the move (see bestScore), so it is left out: status,
// Fast and Accurate must still match exactly.

import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog, createCatalog, languageIdentity, type CatalogData, type CatalogModel } from "../src/index.ts";
import { pickSnapshot } from "../scripts/picks.ts";
import piVoiceData from "./fixtures/pi-voice-data.json" with { type: "json" };
import piVoicePicks from "./fixtures/pi-voice-picks.json" with { type: "json" };

function piVoiceCatalog(): CatalogData {
  const model = (entry: Omit<CatalogModel, "description" | "repository" | "revision" | "previousRevisions" | "license" | "quant" | "role" | "curated" | "files" | "capabilities"> & { capabilities: Omit<CatalogModel["capabilities"], "timestamps"> }, role: CatalogModel["role"]): CatalogModel => ({
    ...entry,
    // Pi Voice's data predates the timestamps capability.
    capabilities: { ...entry.capabilities, timestamps: false },
    description: "",
    repository: "",
    revision: "",
    previousRevisions: [],
    license: "",
    quant: "Q8_0",
    role,
    curated: role === "asr",
    files: {},
  });
  const detector = piVoiceData.languageDetector;
  return {
    schema: 2,
    transcribeCpp: "0.4.0",
    // Pi Voice's thresholds, plus the Best pick's newer settings.
    methodology: { ...catalog.methodology, ...withoutBestPenalty(piVoiceData.methodology) },
    benchmarks: {},
    languageDetector: detector.id,
    models: [
      ...piVoiceData.models.map((entry) => model(entry, "asr")),
      model({ id: detector.id, name: "detector", family: "", parameters: null, languages: detector.languages, capabilities: { streaming: false, translate: false, languageDetection: true } }, "langid"),
    ],
    results: piVoiceData.results,
  };
}

function withoutBestPenalty({ freeWaitSeconds: _free, waitWeight: _weight, ...rest }: typeof piVoiceData.methodology) {
  return rest;
}

/** "status best fast accurate" without the Best pick. */
const withoutBest = (picks: Record<string, string>) =>
  Object.fromEntries(Object.entries(picks).map(([key, pick]) => {
    const [status, , fast, accurate] = pick.split(" ");
    return [key, `${status} ${fast} ${accurate}`];
  }));

test("the package's code on Pi Voice's data reproduces every Pi Voice status, Fast and Accurate pick", () => {
  const catalog = createCatalog(piVoiceCatalog());
  const snapshot = pickSnapshot({
    models: catalog.curatedModels,
    recommendModels: catalog.recommendModels,
    getPreferredRecommendationLanguages: catalog.getPreferredRecommendationLanguages,
    languageIdentity,
  });
  assert.deepEqual(snapshot.preferredLanguages, piVoicePicks.preferredLanguages);
  assert.deepEqual(withoutBest(snapshot.picks), withoutBest(piVoicePicks.picks));
});
