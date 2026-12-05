/** Version 1 is a JSON container. Omitted observations remain unknown. */
export interface SonarManifest {
  readonly version: 1;
  readonly id: string;
  readonly recordingLabel: string;
  readonly provenance: 'synthetic' | 'unknown' | 'user-recording';
  readonly sourceDevice?: string;
  readonly timeBase: { readonly unit: 'ms' | 's'; readonly origin?: string };
  readonly channels: readonly {
    readonly id: string;
    readonly label: string;
    readonly unit: 'intensity-0-255';
    readonly depthUnit?: 'm' | 'ft';
    readonly positionUnit?: 'degrees';
  }[];
}
export interface SonarSample {
  readonly time?: number;
  readonly position?: { readonly latitude: number; readonly longitude: number };
  readonly depth?: number;
  readonly intensities?: readonly number[];
}
export interface SonarChannel { readonly id: string; readonly samples: readonly SonarSample[] }
export interface SonarBundle { readonly manifest: SonarManifest; readonly channels: readonly SonarChannel[] }
export interface ChannelIndex {
  readonly channelId: string;
  readonly unit: 'intensity-0-255';
  readonly timeIndex: readonly { readonly sampleIndex: number; readonly time: number }[];
  readonly positionIndex: readonly { readonly sampleIndex: number; readonly latitude: number; readonly longitude: number; readonly unit: 'degrees' }[];
}

export const displayUnknown = (value: string | undefined): string => value === undefined || value.trim() === '' ? 'unknown' : value;
export const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
export const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function isManifest(value: unknown): value is SonarManifest {
  if (!isObject(value) || value['version'] !== 1 || typeof value['id'] !== 'string' || value['id'].trim() === '' ||
    typeof value['recordingLabel'] !== 'string' || value['recordingLabel'].trim() === '' ||
    !['synthetic', 'unknown', 'user-recording'].includes(String(value['provenance'])) ||
    (value['sourceDevice'] !== undefined && typeof value['sourceDevice'] !== 'string') ||
    !isObject(value['timeBase']) || !['ms', 's'].includes(String(value['timeBase']['unit'])) ||
    (value['timeBase']['origin'] !== undefined && typeof value['timeBase']['origin'] !== 'string') ||
    !Array.isArray(value['channels'])) return false;
  const ids = new Set<string>();
  for (const channel of value['channels']) {
    if (!isObject(channel) || typeof channel['id'] !== 'string' || channel['id'].trim() === '' ||
      ids.has(channel['id']) || typeof channel['label'] !== 'string' || channel['label'].trim() === '' ||
      channel['unit'] !== 'intensity-0-255' ||
      (channel['depthUnit'] !== undefined && !['m', 'ft'].includes(String(channel['depthUnit']))) ||
      (channel['positionUnit'] !== undefined && channel['positionUnit'] !== 'degrees')) return false;
    ids.add(channel['id']);
  }
  return true;
}
