/* Best/Fast/Accurate come from @handy-computer/models (packages/models), the
   same recommend() Handy and Pi Voice use, so only curated models are picked. */

import {
  bestScore,
  catalog,
  modelWaitSeconds,
  recommend,
  undetectablePreferences,
  type CatalogModel,
  type ModelRecommendation,
} from '../../packages/models/src/index.ts';
import type { Derived } from './derive';
import { RECOMMENDATION } from './thresholds';

const method = catalog.methodology;

export { RECOMMENDATION };

export type RecommendationStatus = 'supported' | 'experimental' | 'unsupported' | 'unbenchmarked';
export type RecommendationReason = 'recommended' | 'experimental-error' | 'error-too-high' | 'no-benchmark-data';

export interface RecommendedModel {
  model: string;
  /** Geometric mean error over all selected languages. */
  err: number;
  /** Highest error on any selected language. */
  worstErr: number;
  worstLanguage: string;
  gpuWait: number;
  cpuWait: number | null;
  /** The overall pick's score (bestScore); lower is better. */
  score: number;
  /** Needs the language set by hand for this language set. */
  manual: boolean;
}

export interface Picks {
  overall: RecommendedModel | null;
  accurate: RecommendedModel | null;
  fast: RecommendedModel | null;
  status: RecommendationStatus;
  reason: RecommendationReason;
  /** True when a multi-language recommendation had to use manual switching. */
  manualSwitch: boolean;
}

const empty = (reason: RecommendationReason, status: RecommendationStatus): Picks => ({
  overall: null,
  accurate: null,
  fast: null,
  status,
  reason,
  manualSwitch: false,
});

function toPick(rec: ModelRecommendation, languages: string[]): RecommendedModel {
  const model: CatalogModel = rec.model;
  const err = rec.error!;
  const worstErr = rec.worstError!;
  const gpuWait = rec.waitSeconds!;
  return {
    model: model.id,
    err,
    worstErr,
    worstLanguage: rec.worstLanguage!,
    gpuWait,
    cpuWait: modelWaitSeconds(model, 'cpu') ?? null,
    score: bestScore(method, { error: err, worstError: worstErr, waitSeconds: gpuWait, streaming: model.capabilities.streaming }),
    manual: languages.length > 1 && undetectablePreferences(model, languages).length > 0,
  };
}

/** The package's picks for exactly this language set; unsupported or unbenchmarked sets get none. */
export function recommendModels(d: Derived, languages: string[]): Picks {
  const langs = [...new Set(languages.map(language => d.canonicalLanguage(language)))];
  const recs = recommend(langs);
  const status = recs[0]?.status ?? 'unbenchmarked';
  if (status === 'unbenchmarked') return empty('no-benchmark-data', 'unbenchmarked');
  if (status === 'unsupported') return empty('error-too-high', 'unsupported');
  const role = (name: 'best' | 'fast' | 'accurate') => toPick(recs.find(rec => rec.roles.includes(name))!, langs);
  const overall = role('best');
  const fast = role('fast');
  const accurate = role('accurate');
  return {
    overall,
    accurate,
    fast,
    status: status === 'eligible' ? 'supported' : 'experimental',
    reason: status === 'eligible' ? 'recommended' : 'experimental-error',
    manualSwitch: [overall, fast, accurate].some(pick => pick.manual),
  };
}

export type PickKey = 'overall' | 'accurate' | 'fast';

export interface PickTag {
  key: PickKey;
  label: string;
  tip?: string;
}

export function pickTagsFor(picks: Picks, model: string): PickTag[] {
  const out: PickTag[] = [];
  const add = (key: PickKey, label: string, pick: RecommendedModel | null, tip?: string) => {
    if (pick?.model === model) out.push({ key, label, tip });
  };
  add(
    'overall',
    picks.status === 'experimental' ? 'experimental pick' : 'overall pick',
    picks.overall,
    picks.status === 'experimental'
      ? `No model stays below ${RECOMMENDATION.maxError}% error; this has the lowest worst-language error.`
      : `The best accuracy and GPU-speed balance, targeting a wait of ${RECOMMENDATION.overallMaxWaitS} seconds or less.`,
  );
  add('accurate', 'accurate pick', picks.accurate);
  add('fast', 'fast pick', picks.fast);
  return out;
}
