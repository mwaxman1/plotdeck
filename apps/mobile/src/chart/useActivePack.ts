import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import type * as GeoJSON from 'geojson';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { SqlDb } from '../db/driver';
import { openLocalDb } from '../db/expoSqlite';
import { openPackIndex, packFilesPresent, readCoverage, readPackStyle } from './expoPack';
import { createPackStore, type PackRow, type PackStore } from './packStore';
import { editionDates } from './manifest';
import type { ChartStatus } from '../status/statusModel';

export interface ActivePack {
  readonly row: PackRow;
  readonly index: SqlDb;
  readonly style: StyleSpecification;
  readonly coverage: GeoJSON.FeatureCollection;
}

let store: PackStore | undefined;
let loaded: { id: string; pack: ActivePack } | undefined;

/** The app database's pack store; interrupted installs are settled on first use after boot. */
export function packStore(): PackStore {
  if (store === undefined) {
    store = createPackStore(openLocalDb());
    store.recoverInterrupted();
  }
  return store;
}

function load(): { pack: ActivePack | null; problem: string | null } {
  const row = packStore().active();
  if (row === undefined) return { pack: null, problem: null };
  if (loaded?.id === row.id) return { pack: loaded.pack, problem: null };
  if (!packFilesPresent(row.dir)) return { pack: null, problem: `The active chart pack (${row.version}) is missing files; reinstall it.` };
  try {
    const pack = { row, index: openPackIndex(row.dir), style: readPackStyle(row.dir) as unknown as StyleSpecification, coverage: readCoverage(row.dir) };
    loaded = { id: row.id, pack };
    return { pack, problem: null };
  } catch (e) {
    return { pack: null, problem: `The active chart pack could not be opened: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Active pack for a screen, re-read whenever the screen gains focus (installs happen elsewhere). */
export function useActivePack(): { readonly pack: ActivePack | null; readonly problem: string | null } {
  const [state, setState] = useState(load);
  useFocusEffect(
    useCallback(() => {
      setState(load());
    }, []),
  );
  return state;
}

/** What the status rail and sheet say about the chart pack, from the same load the Chart uses. */
export function chartStatus(): ChartStatus {
  const { pack, problem } = load();
  if (problem !== null) return { kind: 'problem', text: problem };
  if (pack === null) return { kind: 'none' };
  return { kind: 'active', name: pack.row.manifest.name, editions: editionDates(pack.row.manifest) };
}
