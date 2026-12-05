import type { SonarSample } from './bundle';

export interface WaterfallColumn { readonly sampleIndex: number; readonly buckets: readonly number[]; readonly partial: boolean }
export interface WaterfallModel { readonly state: 'empty' | 'partial' | 'complete'; readonly columns: readonly WaterfallColumn[] }

/** Four fixed intensity bands; missing sample bins remain missing, never zero. */
export function waterfall(samples: readonly SonarSample[]): WaterfallModel {
  if (samples.length === 0) return { state: 'empty', columns: [] };
  const columns = samples.map((sample, sampleIndex) => ({
    sampleIndex,
    buckets: (sample.intensities ?? []).map(value => Math.min(3, Math.floor(value / 64))),
    partial: sample.intensities === undefined || sample.intensities.length === 0,
  }));
  return { state: columns.some(column => column.partial) ? 'partial' : 'complete', columns };
}
