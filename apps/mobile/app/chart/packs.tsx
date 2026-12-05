import { Directory, File } from 'expo-file-system';
import { Stack } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { archiveFileSource, directorySource, expoTarget, importArchive, openPackIndex, packFilesPresent, removeFile } from '../../src/chart/expoPack';
import { searchFeatures } from '../../src/chart/featureIndex';
import { readSourceManifest, runInstall, type PackSource } from '../../src/chart/installer';
import { coverageSummary, datumProblem, datumSummary, editionDates, type ChartManifest } from '../../src/chart/manifest';
import type { PackRow } from '../../src/chart/packStore';
import { packStore } from '../../src/chart/useActivePack';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { AppButton, Body, Heading, Notice, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

type Preview = { readonly source: PackSource; readonly manifest: ChartManifest; readonly close?: () => void };

const mib = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MiB`;
const isArchive = (uri: string) => uri.endsWith('.plotpack');
const baseName = (uri: string) => decodeURIComponent(uri.slice(uri.lastIndexOf('/') + 1));

/** Reopen an install's source for resume: a copied archive or the picked folder. */
function reopen(row: PackRow): { source: PackSource; close?: () => void } {
  return isArchive(row.source) ? archiveFileSource(row.source) : { source: directorySource(new Directory(row.source)) };
}

/** The staged index must answer an offline query before the pack can become ready. */
function probe(dir: string) {
  const db = openPackIndex(dir);
  try {
    if (db.get(`SELECT COUNT(*) AS n FROM features`) === undefined) throw new Error('feature index is empty');
    searchFeatures(db, 'LIGHTS', 1);
  } finally {
    db.close();
  }
}

export default function ChartPacksScreen() {
  const { settings, activeTrip } = useApp();
  const palette = PALETTES[settings.palette];
  const store = packStore();
  const [rows, setRows] = useState<readonly PackRow[]>(() => store.list());
  const [preview, setPreview] = useState<Preview | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: 'warning' | 'info' } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pause = useRef(false);
  const refresh = () => setRows(store.list());

  async function pickArchive() {
    setMessage(null);
    try {
      const picked = await File.pickFileAsync();
      if (picked.canceled) return;
      if (!isArchive(picked.result.name)) {
        setMessage({ text: `Not installed: ${picked.result.name} is not a .plotpack archive.`, tone: 'warning' });
        return;
      }
      setBusy('import');
      const local = await importArchive(picked.result);
      try {
        setPreview(archiveFileSource(local));
      } catch (e) {
        removeFile(local);
        setMessage({ text: `Not installed (archive rejected): ${e instanceof Error ? e.message : String(e)}. The pack in use (if any) is unchanged.`, tone: 'warning' });
      }
    } catch (e) {
      setMessage({ text: `No file read: ${e instanceof Error ? e.message : String(e)}`, tone: 'warning' });
    } finally {
      setBusy(null);
    }
  }

  async function pick() {
    setMessage(null);
    try {
      const source = directorySource(await Directory.pickDirectoryAsync());
      const read = await readSourceManifest(source);
      if ('error' in read) setMessage({ text: `Not installed: ${read.error}`, tone: 'warning' });
      else setPreview({ source, manifest: read.manifest });
    } catch (e) {
      setMessage({ text: `No folder read: ${e instanceof Error ? e.message : String(e)}`, tone: 'warning' });
    }
  }

  async function install(id: string, source: PackSource, close?: () => void) {
    setBusy(id);
    pause.current = false;
    const outcome = await runInstall(store, id, source, expoTarget, {
      shouldPause: () => pause.current,
      onProgress: refresh,
      probe,
    });
    close?.();
    // The copied archive is kept only while a paused install may resume from it.
    if (outcome.kind !== 'paused' && isArchive(source.label)) removeFile(source.label);
    setBusy(null);
    refresh();
    if (outcome.kind === 'failed') setMessage({ text: `Pack rejected (${outcome.failure}): ${outcome.error}. The pack in use (if any) is unchanged.`, tone: 'warning' });
    else if (outcome.kind === 'ready') setMessage({ text: 'Pack verified. Activate it to use it on the chart.', tone: 'info' });
  }

  function startInstall(p: Preview) {
    setPreview(null);
    const id = `${p.manifest.id}-${p.manifest.version}-${Date.now().toString(36)}`;
    store.create({ id, manifest: p.manifest, dir: expoTarget.dirFor(id), source: p.source.label });
    refresh();
    void install(id, p.source, p.close);
  }

  function cancelPreview(p: Preview) {
    p.close?.();
    if (isArchive(p.source.label)) removeFile(p.source.label);
    setPreview(null);
  }

  function resume(row: PackRow) {
    try {
      const r = reopen(row);
      void install(row.id, r.source, r.close);
    } catch (e) {
      setMessage({ text: `Cannot resume: ${e instanceof Error ? e.message : String(e)}`, tone: 'warning' });
    }
  }

  function rollback(confirmed = false) {
    const target = store.lastKnownGood();
    if (target === undefined) return;
    if (!packFilesPresent(target.dir)) {
      setMessage({ text: `Cannot roll back: the files of ${target.version} are missing.`, tone: 'warning' });
      return;
    }
    const r = store.rollback({ tripActive: activeTrip !== undefined, confirmed });
    if (r.kind === 'needs-confirm') {
      Alert.alert('Roll back the chart pack during a trip?', r.reason, [
        { text: 'Keep current pack', style: 'cancel' },
        { text: 'Roll back', onPress: () => rollback(true) },
      ]);
      return;
    }
    refresh();
    if (r.kind === 'active') setMessage({ text: `Rolled back to ${target.manifest.name} ${target.version}.`, tone: 'info' });
  }

  function activate(row: PackRow, confirmed = false) {
    const r = store.activate(row.id, { tripActive: activeTrip !== undefined, confirmed });
    if (r.kind === 'needs-confirm') {
      Alert.alert('Switch chart pack during a trip?', r.reason, [
        { text: 'Keep current pack', style: 'cancel' },
        { text: 'Switch pack', onPress: () => activate(row, true) },
      ]);
      return;
    }
    refresh();
    setMessage({ text: `${row.manifest.name} ${row.version} is now the active chart pack.`, tone: 'info' });
  }

  const lkg = store.lastKnownGood();
  const active = rows.find((r) => r.active);
  const activeDatum = active === undefined ? null : datumProblem(active.manifest);
  return (
    <>
      <Stack.Screen options={{ title: 'Chart packs' }} />
      <Screen>
        <BackRow to="Chart" palette={palette} />
        <Heading palette={palette}>Chart packs</Heading>
        <SecondaryText palette={palette}>
          Install a .plotpack archive (or a pack folder) built by tools/chartpack and copied to the phone. The archive's members must
          match its manifest, and every installed file is checked against the manifest's sha256 before the pack can be activated. The
          previous pack stays installed for rollback. Packs are planning packs — not for navigation.
        </SecondaryText>
        {message !== null ? <Notice text={message.text} palette={palette} tone={message.tone} /> : null}
        {active === undefined ? (
          <Notice text="No chart pack is active. The chart shows a blank background until a verified pack is activated." palette={palette} />
        ) : (
          <Panel>
            <Body palette={palette}>Active: {active.manifest.name}</Body>
            <Row label="Pack" value={`${active.manifest.id} · ${active.version}`} palette={palette} />
            <Row label="Coverage" value={coverageSummary(active.manifest)} palette={palette} />
            <Row label="Editions" value={editionDates(active.manifest)} palette={palette} />
            <Row label="Datum" value={`${datumSummary(active.manifest).horizontal}; soundings ${datumSummary(active.manifest).sounding}; ${datumSummary(active.manifest).units}`} palette={palette} />
            <Row label="Size" value={`${active.manifest.files.length} files · ${mib(active.manifest.totalBytes)}`} palette={palette} />
            <Row label="Installed" value={active.createdAt} palette={palette} />
            <Row label="Activated" value={active.activatedAt ?? '—'} palette={palette} />
            <Row label="Installed from" value={baseName(active.source)} palette={palette} />
            <Row label="Built" value={`${active.manifest.generatedAt} from NOAA ENC retrieved ${active.manifest.sourceRetrievedAt}`} palette={palette} />
            {activeDatum !== null ? <Notice text={`Clearance and corridor checks are off for this pack: ${activeDatum}`} palette={palette} tone="warning" /> : null}
            {lkg !== undefined ? (
              <AppButton label={`Roll back to ${lkg.version}`} icon="arrow-undo-outline" onPress={() => rollback()} disabled={busy !== null} palette={palette} />
            ) : null}
          </Panel>
        )}
        {preview !== null ? (
          <Panel>
            <Body palette={palette}>
              {preview.manifest.name} · {preview.manifest.version}
            </Body>
            <Row label="Label" value={preview.manifest.label} palette={palette} />
            <Row label="Source cells" value={String(preview.manifest.sourceCells.length)} palette={palette} />
            <Row label="Editions" value={editionDates(preview.manifest)} palette={palette} />
            <Row label="Files" value={`${preview.manifest.files.length} · ${mib(preview.manifest.totalBytes)}`} palette={palette} />
            <Row label="Coverage" value={coverageSummary(preview.manifest)} palette={palette} />
            <Row label="Build verification" value={preview.manifest.verification.result} palette={palette} />
            {datumProblem(preview.manifest) !== null ? <Notice text={`Datum: ${datumProblem(preview.manifest)} Clearance and corridor checks will be off.`} palette={palette} tone="warning" /> : null}
            <AppButton label="Copy and verify" icon="download-outline" onPress={() => startInstall(preview)} palette={palette} />
            <AppButton label="Cancel" onPress={() => cancelPreview(preview)} palette={palette} />
          </Panel>
        ) : (
          <>
            <AppButton label="Install .plotpack file" icon="document-outline" onPress={() => void pickArchive()} disabled={busy !== null} palette={palette} />
            <AppButton label="Install from folder" icon="folder-open-outline" onPress={() => void pick()} disabled={busy !== null} palette={palette} />
          </>
        )}
        {rows.length === 0 ? <Body palette={palette}>No chart packs installed.</Body> : null}
        {rows.map((row) => (
          <Panel key={row.id}>
            <Body palette={palette}>
              {row.manifest.name} · {row.version}
              {row.active ? ' · ACTIVE' : row.id === lkg?.id ? ' · last known good' : ''}
            </Body>
            <Row label="State" value={row.state} palette={palette} />
            {row.state === 'downloading' || row.state === 'verifying' || row.state === 'paused' ? (
              <Row label={row.state === 'verifying' ? 'Verified' : 'Copied'} value={`${row.doneFiles} / ${row.totalFiles} files`} palette={palette} />
            ) : null}
            {row.error !== null ? <Row label="Error" value={row.error} palette={palette} /> : null}
            <Row label="Editions" value={editionDates(row.manifest)} palette={palette} />
            {busy === row.id ? <AppButton label="Pause" icon="pause" onPress={() => (pause.current = true)} palette={palette} /> : null}
            {row.state === 'paused' && busy === null ? (
              <AppButton label="Resume" icon="play" onPress={() => resume(row)} palette={palette} />
            ) : null}
            {row.state === 'ready' && !row.active ? <AppButton label="Activate" icon="checkmark" onPress={() => activate(row)} palette={palette} /> : null}
          </Panel>
        ))}
      </Screen>
    </>
  );
}
