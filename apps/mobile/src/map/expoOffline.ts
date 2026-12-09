import { OfflineManager, type OfflinePack } from '@maplibre/maplibre-react-native';
import { offlineStyle, parseAreaMeta, type AreaMeta, type AreaPlan } from './offlineAreas';

/** Native glue for saved map areas. Every call is started by a tap on the Offline areas screen. */

export interface SavedArea {
  readonly id: string;
  readonly meta: AreaMeta;
  readonly bounds: readonly [number, number, number, number];
  readonly state: 'inactive' | 'active' | 'complete' | 'unknown';
  readonly percentage: number | null;
  readonly bytes: number | null;
  readonly error: string | null;
}

export async function listAreas(): Promise<readonly SavedArea[]> {
  const packs = await OfflineManager.getPacks();
  const out: SavedArea[] = [];
  for (const p of packs) {
    const meta = parseAreaMeta(p.metadata);
    if (meta === null) continue;
    out.push(await describe(p, meta));
  }
  return out.sort((a, b) => b.meta.createdAt.localeCompare(a.meta.createdAt));
}

async function describe(p: OfflinePack, meta: AreaMeta): Promise<SavedArea> {
  try {
    const s = await p.status();
    return { id: p.id, meta, bounds: p.bounds, state: s.state, percentage: s.percentage, bytes: s.completedResourceSize, error: null };
  } catch (e) {
    return { id: p.id, meta, bounds: p.bounds, state: 'unknown', percentage: null, bytes: null, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function saveArea(
  plan: AreaPlan & { ok: true },
  name: string,
  onProgress: (id: string, percentage: number, bytes: number, done: boolean) => void,
  onError: (id: string, message: string) => void,
): Promise<string> {
  const meta: AreaMeta = { name, base: plan.base, createdAt: new Date().toISOString() };
  const pack = await OfflineManager.createPack(
    { mapStyle: JSON.stringify(offlineStyle(plan.base)), bounds: [...plan.bounds], minZoom: plan.minZoom, maxZoom: plan.maxZoom, metadata: { ...meta } },
    (p, s) => onProgress(p.id, s.percentage, s.completedResourceSize, s.state === 'complete'),
    (p, e) => onError(p.id, e.message),
  );
  return pack.id;
}

export const deleteArea = (id: string) => OfflineManager.deletePack(id);
export const resumeArea = async (id: string) => (await OfflineManager.getPack(id)).resume();
