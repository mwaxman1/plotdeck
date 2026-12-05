import Constants from 'expo-constants';
import React, { createContext, useContext, useMemo, useState } from 'react';
import { parseBuildVariant, presentBuildMode, type BuildModePresentation } from '../buildmode';
import { decideBootFlow, type BootFlow } from '../bootflow';
import { openLocalDb } from '../db/expoSqlite';
import type { SqlDb } from '../db/driver';
import { migrate } from '../db/migrations';
import { createLibrary, type Library, type Trip } from '../db/library';
import { createBoatProfileRepo, type BoatProfile, createSessionRepo, createSettingsRepo } from '../db/repositories';
import type { AppSettings, ChartSettings, Units } from '../settings';
import type { PaletteName } from '../theme/palette';
import { createOutbox } from '../sync/outbox';

export interface AppContextValue {
  readonly flow: BootFlow;
  readonly settings: AppSettings;
  readonly boatName: string;
  /** hull and air draft in metres; null is unknown (decision D10) */
  readonly boatDimensions: { readonly hullDraftM: number | null; readonly airDraftM: number | null };
  readonly mode: BuildModePresentation;
  readonly lib: Library;
  readonly outbox: ReturnType<typeof createOutbox>;
  /** bumped after every library write, so screens re-read */
  readonly dataVersion: number;
  readonly activeTrip: Trip | undefined;
  /** call after writing through `lib` */
  touch(): void;
  saveUnits(units: Units): void;
  savePalette(palette: PaletteName): void;
  savePositionEnabled(enabled: boolean): void;
  saveChart(chart: ChartSettings): void;
  saveBoatName(name: string): void;
  saveBoatDimensions(hullDraftM: number | null, airDraftM: number | null): void;
  saveLargeTargets(on: boolean): void;
  /** after a restore rewrote settings, boat profile and library rows */
  reloadFromDb(): void;
}

const AppContext = createContext<AppContextValue | null>(null);

const dims = (p: BoatProfile) => ({ hullDraftM: p.hullDraftM, airDraftM: p.airDraftM });

export function AppProvider({ children }: { children: React.ReactNode }) {
  // Open + migrate + read boot state synchronously (expo-sqlite sync API), so the boot
  // flow is known before the router picks its initial route.
  const boot = useMemo(() => {
    const db: SqlDb = openLocalDb();
    migrate(db);
    const sessions = createSessionRepo(db);
    const lib = createLibrary(db);
    // Decision D6: an unended trip is the record that something was open at the last exit.
    const flow = decideBootFlow(sessions.getLast(), { tripOpen: lib.trips.active() !== undefined });
    sessions.markOpened();
    return {
      flow,
      lib,
      outbox: createOutbox(db),
      settingsRepo: createSettingsRepo(db),
      boatRepo: createBoatProfileRepo(db),
      settings: createSettingsRepo(db).get(),
      boatName: createBoatProfileRepo(db).get().name,
      boatDimensions: dims(createBoatProfileRepo(db).get()),
    };
  }, []);

  const mode = useMemo(
    () => presentBuildMode(parseBuildVariant(Constants.expoConfig?.extra?.['buildMode'])),
    [],
  );
  const [settings, setSettings] = useState<AppSettings>(boot.settings);
  const [boatName, setBoatName] = useState(boot.boatName);
  const [boatDimensions, setBoatDimensions] = useState(boot.boatDimensions);
  const [dataVersion, setDataVersion] = useState(0);
  const activeTrip = useMemo(() => boot.lib.trips.active(), [boot, dataVersion]);

  const value = useMemo<AppContextValue>(
    () => ({
      flow: boot.flow,
      settings,
      boatName,
      boatDimensions,
      mode,
      lib: boot.lib,
      outbox: boot.outbox,
      dataVersion,
      activeTrip,
      touch: () => setDataVersion((v) => v + 1),
      saveUnits: (units: Units) => {
        const next = { ...settings, units };
        boot.settingsRepo.save(next);
        setSettings(next);
      },
      savePalette: (palette: PaletteName) => {
        const next = { ...settings, palette };
        boot.settingsRepo.save(next);
        setSettings(next);
      },
      savePositionEnabled: (positionEnabled: boolean) => {
        const next = { ...settings, positionEnabled };
        boot.settingsRepo.save(next);
        setSettings(next);
      },
      saveChart: (chart: ChartSettings) => {
        const next = { ...settings, chart };
        boot.settingsRepo.save(next);
        setSettings(next);
      },
      saveLargeTargets: (largeTargets: boolean) => {
        const next = { ...settings, largeTargets };
        boot.settingsRepo.save(next);
        setSettings(next);
      },
      saveBoatName: (name: string) => {
        boot.boatRepo.setName(name);
        setBoatName(name);
      },
      saveBoatDimensions: (hullDraftM: number | null, airDraftM: number | null) => {
        boot.boatRepo.setDimensions(hullDraftM, airDraftM);
        setBoatDimensions({ hullDraftM, airDraftM });
      },
      reloadFromDb: () => {
        setSettings(boot.settingsRepo.get());
        setBoatName(boot.boatRepo.get().name);
        setBoatDimensions(dims(boot.boatRepo.get()));
        setDataVersion((v) => v + 1);
      },
    }),
    [boot, mode, settings, boatName, boatDimensions, dataVersion, activeTrip],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (ctx === null) throw new Error('useApp used outside AppProvider');
  return ctx;
}
