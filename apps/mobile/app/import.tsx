import { File } from 'expo-file-system';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  acceptedPlan,
  currentBackupAck,
  defaultAccepted,
  reviewImport,
  reviewRoundTripImport,
  type ExistingLibrary,
  type ImportReview,
  type MergeVerdict,
} from '../src/garmin/merge';
import { GPX_MAX_BYTES, parseGpx } from '../src/gpx';
import { useApp } from '../src/state/AppState';
import { PALETTES } from '../src/theme/palette';
import { AppButton, Body, Heading, Notice, OptionButton, Panel, Row, Screen, SecondaryText } from '../src/ui/Blocks';
import { BackRow } from '../src/ui/BackRow';

const VERDICT_LABEL: Record<MergeVerdict, string> = {
  new: 'New',
  duplicate: 'Duplicate',
  'coordinate-mismatch': 'Same name, different position',
  renamed: 'Same position, different name',
};

type Step =
  | { readonly kind: 'pick' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'review'; readonly file: string; readonly review: ImportReview; readonly accepted: ReadonlySet<string> }
  | { readonly kind: 'done'; readonly summary: string };

export default function ImportScreen() {
  const { settings, lib, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const [step, setStep] = useState<Step>({ kind: 'pick' });
  const roundTrip = useLocalSearchParams<{ roundTrip?: string }>().roundTrip === '1';

  async function pick() {
    try {
      const picked = await File.pickFileAsync({ mimeTypes: ['application/gpx+xml', 'application/xml', 'text/xml', 'application/octet-stream'] });
      if (picked.canceled) return;
      const file = picked.result;
      if (file.size > GPX_MAX_BYTES) {
        setStep({ kind: 'error', message: `${file.name} is ${(file.size / 1048576).toFixed(1)} MiB; the import limit is 20 MiB.` });
        return;
      }
      const existing: ExistingLibrary = {
        marks: lib.marks.list(),
        routes: lib.routes.allLatest(),
        tracks: lib.trips.list().filter((t) => lib.tracks.count(t.id) > 0).map((t) => ({ name: t.name, points: lib.tracks.points(t.id) })),
      };
      const xml = await file.text();
      const review = roundTrip ? reviewRoundTripImport(xml, existing, currentBackupAck()) : reviewImport(parseGpx(xml), existing);
      // Content URIs often expose only a document id (e.g. `msf:1000000032`) as the name.
      setStep({ kind: 'review', file: /\.gpx$/i.test(file.name) ? file.name : 'Selected file', review, accepted: defaultAccepted(review) });
    } catch (e) {
      setStep({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Import GPX' }} />
      <Screen>
        <BackRow to="Library" palette={palette} />
        <Heading palette={palette}>{roundTrip ? 'Import plotter re-export (round trip)' : 'Import GPX'}</Heading>
        <SecondaryText palette={palette}>
          Waypoints become marks; routes become new saved routes; one-segment timestamped tracks become finished trips. Nothing is merged into or overwrites existing items. You choose
          each item before anything is saved, and every field that is not kept is listed.
        </SecondaryText>
        {step.kind === 'error' ? <Notice text={`Not imported: ${step.message}`} palette={palette} /> : null}
        {step.kind === 'done' ? <Notice text={step.summary} palette={palette} tone="info" /> : null}
        {roundTrip && currentBackupAck() === null ? (
          <Notice text="Round-trip import is locked: complete the plotter backup checklist on the Garmin screen first." palette={palette} />
        ) : null}
        {step.kind === 'review' ? (() => {
          const plan = acceptedPlan(step.review, step.accepted);
          const total = plan.waypoints.length + plan.routes.length + plan.tracks.length;
          const toggle = (key: string) => {
            const next = new Set(step.accepted);
            if (!next.delete(key)) next.add(key);
            setStep({ ...step, accepted: next });
          };
          return (
            <>
              <Panel palette={palette}>
                <Body palette={palette}>{step.file}</Body>
                <SecondaryText palette={palette}>
                  A duplicate has the same name and every point within {step.review.toleranceM} m of a saved item or an earlier item in this file. Tap an item to include or exclude it.
                  Accepted items are added; saved items are never changed or replaced.
                </SecondaryText>
                {step.review.items.length === 0 ? <SecondaryText palette={palette}>No usable items in this file.</SecondaryText> : null}
                {step.review.items.map((item) => (
                  <React.Fragment key={item.key}>
                    <OptionButton
                      label={`${item.kind} “${item.name}” · ${VERDICT_LABEL[item.verdict]}`}
                      selected={step.accepted.has(item.key)}
                      onPress={() => toggle(item.key)}
                      palette={palette}
                    />
                    <SecondaryText palette={palette}>{item.detail}</SecondaryText>
                  </React.Fragment>
                ))}
              </Panel>
              {step.review.problems.map((p) => (
                <Notice key={p} text={p} palette={palette} />
              ))}
              {step.review.fieldLoss.length > 0 ? (
                <Panel palette={palette}>
                  <Body palette={palette}>Fields not kept ({step.review.fieldLoss.length})</Body>
                  {step.review.fieldLoss.map((loss, n) => (
                    <Row key={n} label={`${loss.item} · ${loss.field}`} value={loss.value === '' ? '—' : loss.value} palette={palette} />
                  ))}
                </Panel>
              ) : null}
              <AppButton
                label={`Import ${total} selected item(s)`}
                icon="download-outline"
                disabled={total === 0}
                onPress={() => {
                  try {
                    lib.importGpx(plan);
                    touch();
                    setStep({ kind: 'done', summary: `Imported ${plan.waypoints.length} mark(s), ${plan.routes.length} route(s) and ${plan.tracks.length} finished trip track(s).` });
                  } catch (e) {
                    setStep({ kind: 'error', message: `nothing was saved (${e instanceof Error ? e.message : String(e)})` });
                  }
                }}
                palette={palette}
                tone="primary"
              />
            </>
          );
        })() : null}
        <AppButton
          label={step.kind === 'pick' ? 'Choose a GPX file' : 'Choose another file'}
          icon="document-outline"
          disabled={roundTrip && currentBackupAck() === null}
          onPress={() => void pick()}
          palette={palette}
        />
        <AppButton label="Back to Library" onPress={() => router.back()} palette={palette} />
      </Screen>
    </>
  );
}
