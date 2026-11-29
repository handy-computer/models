/* The package's thresholds, under the names the site displays. Inlined by
   astro.config.mjs from packages/models/catalog.json. */
import type { Methodology } from '../../packages/models/src/index.ts';

declare const __MODELS_METHODOLOGY__: Methodology;
const methodology = __MODELS_METHODOLOGY__;

export const RECOMMENDATION = {
  maxError: methodology.maxLanguageErrorPercent,
  experimentalMaxError: methodology.experimentalMaxErrorPercent,
  overallMaxWaitS: methodology.overallMaxWaitSeconds,
  fastMaxWaitS: methodology.fastCpuMaxWaitSeconds,
  accurateMaxWaitS: methodology.accurateMaxWaitSeconds,
} as const;
