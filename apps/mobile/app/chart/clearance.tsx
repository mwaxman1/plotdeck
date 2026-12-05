import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { CLEARANCE_CAVEAT, screenRoute, type LegResult } from '../../src/chart/corridor';
import { clearanceHint, clearanceLabel, clearancePrefill, clearanceUsed, parseClearance } from '../../src/chart/clearanceInput';
import { datumProblem, primarySoundingDatum } from '../../src/chart/manifest';
import { useActivePack } from '../../src/chart/useActivePack';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { AppButton, Body, Field, Heading, ListRow, Notice, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

const STATUS = { clear: 'no charted shallow area crossed', shallow: 'crosses charted shallow water or land', unchecked: 'unchecked — no verified chart basis' } as const;

/** Route clearance screening against charted depth areas (never generates a route). */
export default function ClearanceScreen() {
  const { settings, lib, boatDimensions } = useApp();
  const unit = settings.units.depth;
  const palette = PALETTES[settings.palette];
  const params = useLocalSearchParams<{ route?: string }>();
  const { pack, problem } = useActivePack();
  const [routeId, setRouteId] = useState(typeof params.route === 'string' && params.route !== '' ? params.route : undefined);
  // Prefilled from the hull draft; blank when it is unknown. The user's typing is never overwritten.
  const [clearance, setClearance] = useState(() => clearancePrefill(boatDimensions.hullDraftM, unit));
  const [result, setResult] = useState<{ legs: readonly LegResult[]; error: string | null; usedM: number | null } | null>(null);

  const draft = routeId === undefined ? undefined : lib.routes.draft(routeId);
  const points = routeId === undefined ? [] : (draft?.points ?? lib.routes.latest(routeId)?.points ?? []);
  const name = routeId === undefined ? '' : (draft?.name ?? lib.routes.name(routeId) ?? 'Route');
  const ref = pack === null ? undefined : primarySoundingDatum(pack.row.manifest);
  const blocked = pack === null ? null : datumProblem(pack.row.manifest);

  function run() {
    const parsed = parseClearance(clearance, unit);
    if (!parsed.ok) {
      setResult({ legs: [], error: parsed.error, usedM: null });
      return;
    }
    try {
      setResult({ legs: screenRoute(pack?.index ?? null, blocked, ref, points, parsed.metres), error: null, usedM: parsed.metres });
    } catch (e) {
      setResult({ legs: [], error: e instanceof Error ? e.message : String(e), usedM: null });
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Route clearance' }} />
      <Screen>
        <BackRow to="Chart" palette={palette} />
        <Heading palette={palette}>Route corridor screening (advisory)</Heading>
        <Notice text={CLEARANCE_CAVEAT} palette={palette} />
        {pack === null ? <Notice text={problem ?? 'No chart pack is active: every leg is reported unchecked. Install one from Chart packs.'} palette={palette} /> : null}
        {blocked !== null ? <Notice text={`Depth comparison is off for this chart pack, so every leg is reported unchecked: ${blocked}`} palette={palette} tone="warning" /> : null}
        {routeId === undefined ? (
          <>
            <SecondaryText palette={palette}>Choose a saved or drafted route.</SecondaryText>
            {lib.routes.list().map((r) => (
              <ListRow key={r.id} title={r.name} subtitle={`${r.pointCount} points${r.hasDraft ? ' · draft' : ''}`} onPress={() => setRouteId(r.id)} palette={palette} />
            ))}
          </>
        ) : null}
        {routeId !== undefined ? (
          <>
            <Body palette={palette}>
              {name}
              {draft !== undefined ? ' (draft)' : ''} · {points.length} points
            </Body>
            <Row
              label="Depths compared against"
              value={pack === null || blocked !== null || ref === undefined || ref.code === null ? 'unknown — legs unchecked' : `${ref.name}, ${pack.row.manifest.verticalReference.depthUnits.name}`}
              palette={palette}
            />
            <Field
              label={clearanceLabel(unit)}
              value={clearance}
              onChangeText={setClearance}
              keyboardType="decimal-pad"
              placeholder={unit === 'ft' ? 'e.g. 3' : 'e.g. 1.5'}
              hint={clearanceHint({ hullDraftM: boatDimensions.hullDraftM, text: clearance, unit })}
              palette={palette}
            />
            <AppButton label="Screen route" icon="warning-outline" onPress={run} disabled={points.length < 2} palette={palette} />
            {points.length < 2 ? <SecondaryText palette={palette}>A route needs at least two points to check.</SecondaryText> : null}
          </>
        ) : null}
        {result?.error != null ? <Notice text={result.error} palette={palette} /> : null}
        {result?.usedM != null ? <SecondaryText palette={palette}>{clearanceUsed(result.usedM, unit)}</SecondaryText> : null}
        {result?.legs.map((leg) => (
          <Panel key={leg.leg}>
            <Body palette={palette}>
              Leg {leg.leg}: {STATUS[leg.status]}
            </Body>
            {leg.reasons.map((r) => (
              <SecondaryText key={r} palette={palette}>
                • {r}
              </SecondaryText>
            ))}
            {[...leg.shallow, ...leg.land].map((f) => (
              <ListRow
                key={f.fid}
                title={f.objl === 'LNDARE' ? 'Land area' : `${f.objl} minimum ${f.depthMin ?? '—'} m`}
                subtitle={`${f.cell} · enters at ${f.at.lat.toFixed(5)}, ${f.at.lon.toFixed(5)}`}
                onPress={() => router.push({ pathname: '/chart/feature/[fid]', params: { fid: f.fid } })}
                palette={palette}
              />
            ))}
          </Panel>
        ))}
      </Screen>
    </>
  );
}
