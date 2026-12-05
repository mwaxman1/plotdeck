import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  audienceLine,
  CATEGORIES,
  CATEGORY_LABELS,
  crewStateLine,
  precisionWords,
  visibleBoats,
  type ShareCategory,
} from '../../src/crew/model';
import { formatLatLon, type LatLon } from '../../src/geo';
import { useApp } from '../../src/state/AppState';
import { useCrewSession } from '../../src/state/CrewSession';
import { useNow, usePosition } from '../../src/state/Position';
import { formatAge, POSITION_STALE_MS } from '../../src/status/statusModel';
import { sentPoint } from '../../src/sync/crew';
import { FONT, PALETTES } from '../../src/theme/palette';
import { AppButton, Field, Heading, ListRow, Notice, Panel, Row, Screen, Section, SecondaryText } from '../../src/ui/Blocks';
import { SharePreview, type ShareContent } from '../../src/ui/SharePreview';
import { announce } from '../../src/ui/announce';

/** A saved item the user picked to send, waiting on the share preview. */
interface PendingShare {
  readonly id: string;
  readonly category: ShareCategory;
  readonly label: string;
  readonly at: LatLon;
  /** epoch seconds */
  readonly observedAt: number;
  readonly withheld: readonly string[];
  readonly route?: { readonly revision: number; readonly points: readonly LatLon[] };
}

/**
 * Crew (docs/ux 05 Crew): leads with one state line saying who receives and what leaves.
 * Receive-only is the default; nothing filled invites publishing. Connection fields live on
 * Crew connection (screen 29). Every send goes through the share preview (rule R14).
 */
export default function CrewScreen() {
  const { settings, outbox, lib, dataVersion, touch } = useApp();
  const palette = PALETTES[settings.palette];
  const crew = useCrewSession();
  const { fix, state } = usePosition();
  const now = useNow(5_000);
  const [pending, setPending] = useState<PendingShare | null>(null);
  const [note, setNote] = useState('');
  const [from, setFrom] = useState<string>('ownship');
  const consent = crew.consent;
  const crewId = crew.config.crewId;
  const fixAgeMs = fix === null ? null : now - Date.parse(fix.observedAt);
  const stateLine = crewStateLine({ configured: crew.configured, consent, liveOn: crew.liveOn, fixAgeMs, nowMs: now, pause: crew.pause });
  const publishing = stateLine.startsWith('PUBLISHING') && !stateLine.startsWith('PUBLISHING PAUSED');
  const label = (idle: string) => (crew.busy === idle ? 'Loading…' : idle);
  const busy = crew.busy !== null;

  const items = useMemo(() => {
    void dataVersion;
    return {
      marks: lib.marks.list().slice(0, 10),
      catches: lib.catches.list().filter((c) => c.position !== null).slice(0, 10),
      routes: lib.routes.allLatest().filter((r) => r.points.length > 0).slice(0, 10),
    };
  }, [lib, dataVersion]);

  const precision = consent?.precision ?? null;
  const preview: ShareContent | null =
    pending === null || precision === null
      ? null
      : {
          audience: audienceLine(null),
          leaving: [
            { label: 'Kind', value: CATEGORY_LABELS[pending.category] },
            { label: 'Name or message', value: pending.label === '' ? '—' : pending.label },
            pending.route === undefined
              ? { label: 'Position', value: formatLatLon(sentPoint(pending.at, precision)) }
              : { label: 'Route points', value: `${pending.route.points.length} points, revision ${pending.route.revision}` },
            { label: 'Observed', value: new Date(pending.observedAt * 1000).toLocaleString() },
          ],
          withheld: pending.withheld,
          precision: precisionWords(precision),
          action: `Send ${CATEGORY_LABELS[pending.category]}`,
        };

  // A check-in or rendezvous takes its position from own-ship or a saved mark, never typed.
  const placeFor = (): { at: LatLon; observedAt: number } | { reason: string } => {
    if (from === 'ownship') {
      if (fix === null || fixAgeMs === null) return { reason: 'Needs a position fix.' };
      if (fixAgeMs > POSITION_STALE_MS) return { reason: `The fix is STALE ${formatAge(fixAgeMs)}; pick a saved mark or wait for a current fix.` };
      return { at: fix, observedAt: Math.floor(Date.parse(fix.observedAt) / 1000) };
    }
    const mark = lib.marks.get(from);
    return mark === undefined ? { reason: 'That mark is no longer saved.' } : { at: mark, observedAt: Math.floor(Date.parse(mark.observedAt ?? mark.createdAt) / 1000) };
  };
  const place = placeFor();

  const liveReason = !crew.active
    ? 'Needs an active crew session.'
    : consent?.publisher !== true
      ? 'Needs the publisher grant from the crew owner.'
      : !consent.flags.position
        ? 'Allow position above first.'
        : consent.precision === null
          ? 'Choose a precision first.'
          : state.kind !== 'on' || fix === null
            ? 'Needs a position fix.'
            : null;
  const boats = visibleBoats(crew.boats, now);

  return (
    <Screen>
      <Heading palette={palette}>Crew</Heading>
      <Text style={[styles.state, { color: publishing ? palette.warning : palette.text }]} accessibilityRole="header">
        {stateLine}
      </Text>
      <Notice text="Development identity fixture only." palette={palette} tone="info" />

      {!crew.active ? (
        <>
          <SecondaryText palette={palette}>
            {consent?.revoked === true ? 'Crew access expired or revoked. A new explicit invitation is required.' : 'Joining never publishes anything.'}
          </SecondaryText>
          <AppButton label="Join with an invitation" icon="people-outline" onPress={() => router.push('/crew/connection')} palette={palette} tone="primary" />
        </>
      ) : (
        <Panel palette={palette}>
          <Section palette={palette}>Session</Section>
          <Row label="Expires" value={consent === null ? '—' : new Date(consent.expires_at * 1000).toLocaleString()} palette={palette} />
          <SecondaryText palette={palette}>{audienceLine(null)}</SecondaryText>
          <AppButton
            label={label('Set session to one hour')}
            disabled={busy}
            onPress={() => void crew.run('Set session to one hour', async () => { await crew.request('PUT', `/v1/crew/${crewId}/session`, { expires_in_seconds: 3600 }); await crew.load(); })}
            palette={palette}
          />
        </Panel>
      )}

      {crew.active && consent !== null ? (
        <>
          <Section palette={palette}>What I publish</Section>
          <SecondaryText palette={palette}>{`My publisher grant: ${consent.publisher ? 'on' : 'off'}. Each kind is off until you allow it.`}</SecondaryText>
          {CATEGORIES.map((c) => (
            <React.Fragment key={c}>
              <Row label={CATEGORY_LABELS[c]} value={consent.flags[c] ? 'on' : 'off'} palette={palette} />
              <AppButton
                label={label(`${consent.flags[c] ? 'Stop' : 'Allow'} ${CATEGORY_LABELS[c]}`)}
                disabled={busy}
                onPress={() =>
                  void crew.run(`${consent.flags[c] ? 'Stop' : 'Allow'} ${CATEGORY_LABELS[c]}`, async () => {
                    await crew.request('PUT', `/v1/crew/${crewId}/flags/${c}`, { enabled: !consent.flags[c] });
                    await crew.load();
                  })
                }
                palette={palette}
              />
            </React.Fragment>
          ))}
          <Section palette={palette}>Location precision</Section>
          <SecondaryText palette={palette}>
            Exact sends the selected point. Approximate rounds to 0.01° (about 1 km north–south; east–west varies). Delayed waits 15 minutes and also rounds. Rounding happens on this phone before upload. Names and messages you type can reveal a place.
          </SecondaryText>
          <Notice text="A precise position can reveal a fishing spot even when catch positions are hidden." palette={palette} />
          {(['exact', 'approximate', 'delayed'] as const).map((choice) => (
            <AppButton
              key={choice}
              label={label(choice === consent.precision ? `Selected: ${choice}` : `Choose ${choice}`)}
              disabled={busy || choice === consent.precision}
              onPress={() => void crew.run(`Choose ${choice}`, async () => { await crew.request('PUT', `/v1/crew/${crewId}/precision`, { precision: choice }); await crew.load(); })}
              palette={palette}
            />
          ))}

          <Section palette={palette}>Live boat marker</Section>
          <SecondaryText palette={palette}>
            Foreground only. Starts only after you tap and keeps running on other screens, with SHARING in the status bar, until you stop it or PlotDeck leaves the screen. A stale fix is never sent.
          </SecondaryText>
          {crew.liveOn ? (
            <AppButton label="Stop publishing boat marker" icon="stop" onPress={() => crew.setLive(false)} palette={palette} tone="primary" />
          ) : (
            <AppButton label="Start publishing boat marker" onPress={() => crew.setLive(true)} disabled={liveReason !== null} palette={palette} />
          )}
          {liveReason !== null && !crew.liveOn ? <SecondaryText palette={palette}>{liveReason}</SecondaryText> : null}
          {crew.pause !== null ? <Notice text={crew.pause} palette={palette} /> : null}

          <Section palette={palette}>Incoming</Section>
          {boats.length === 0 ? <SecondaryText palette={palette}>No boat positions received in the last 5 minutes.</SecondaryText> : null}
          {boats.map(({ id, sample, ageMs }) => (
            <Text key={id} style={[styles.data, { color: ageMs > POSITION_STALE_MS ? palette.warning : palette.text }]}>
              {`Boat ${id.slice(0, 8)}: ${formatLatLon(sample)} · ${ageMs > POSITION_STALE_MS ? 'STALE ' : ''}${formatAge(ageMs)} old`}
            </Text>
          ))}
          {crew.shares.length === 0 ? <SecondaryText palette={palette}>No selected shares yet.</SecondaryText> : null}
          {crew.shares.map((s) => (
            <React.Fragment key={s.id}>
              <Row label={`${CATEGORY_LABELS[s.category]}: ${s.data.label}`} value={s.state} palette={palette} />
              {s.state === 'delivered' ? (
                <AppButton
                  label={label(`Acknowledge ${CATEGORY_LABELS[s.category]}`)}
                  disabled={busy}
                  onPress={() => void crew.run(`Acknowledge ${CATEGORY_LABELS[s.category]}`, async () => { await crew.request('POST', `/v1/crew/${crewId}/shares/${s.id}/ack`); await crew.load(); }, 'Acknowledged on the dev server.')}
                  palette={palette}
                />
              ) : null}
            </React.Fragment>
          ))}

          <Section palette={palette}>Send</Section>
          <SecondaryText palette={palette}>Pick a saved item. A preview shows exactly what leaves before anything is sent. Catch photos and their metadata stay on this phone.</SecondaryText>
          {items.marks.map((m) => (
            <ListRow
              key={m.id}
              title={`Mark: ${m.name}`}
              subtitle={consent.flags.marks ? 'Preview and send' : 'Allow marks above to send'}
              icon="pin-outline"
              onPress={() => {
                if (!consent.flags.marks) return;
                setPending({ id: m.id, category: 'marks', label: m.name, at: m, observedAt: Math.floor(Date.parse(m.observedAt ?? m.createdAt) / 1000), withheld: ['notes', 'tags', 'folder'] });
              }}
              palette={palette}
            />
          ))}
          {items.catches.map((c) => (
            <ListRow
              key={c.id}
              title={`Catch: ${c.species === '' ? 'unnamed' : c.species}`}
              subtitle={consent.flags.catches ? 'Preview and send' : 'Allow catches above to send'}
              icon="fish-outline"
              onPress={() => {
                if (!consent.flags.catches || c.position === null) return;
                setPending({ id: c.id, category: 'catches', label: c.species, at: c.position, observedAt: Math.floor(Date.parse(c.capturedAt) / 1000), withheld: ['photos', 'length', 'weight', 'notes'] });
              }}
              palette={palette}
            />
          ))}
          {items.routes.map((r) => (
            <ListRow
              key={r.id}
              title={`Route: ${r.name} revision ${r.revision}`}
              subtitle={r.points.length > 100 ? 'Too many points to send (the limit is 100)' : consent.flags['route-revisions'] ? 'Preview and send' : 'Allow route revisions above to send'}
              icon="git-commit-outline"
              onPress={() => {
                const first = r.points[0];
                if (!consent.flags['route-revisions'] || first === undefined || r.points.length > 100) return;
                setPending({
                  id: r.id,
                  category: 'route-revisions',
                  label: r.name,
                  at: first,
                  observedAt: Math.floor(Date.parse(r.createdAt) / 1000),
                  withheld: ['point names', 'notes'],
                  route: { revision: r.revision, points: r.points.map((p) => ({ lat: p.lat, lon: p.lon })) },
                });
              }}
              palette={palette}
            />
          ))}

          <Section palette={palette}>Check-in or rendezvous</Section>
          <Field label="Message" value={note} onChangeText={setNote} palette={palette} />
          <SecondaryText palette={palette}>Position from:</SecondaryText>
          <AppButton label={from === 'ownship' ? 'Selected: own-ship' : 'Use own-ship'} onPress={() => setFrom('ownship')} disabled={from === 'ownship'} palette={palette} />
          {items.marks.slice(0, 5).map((m) => (
            <AppButton key={m.id} label={from === m.id ? `Selected: ${m.name}` : `Use mark ${m.name}`} onPress={() => setFrom(m.id)} disabled={from === m.id} palette={palette} />
          ))}
          {'reason' in place ? <SecondaryText palette={palette}>{place.reason}</SecondaryText> : null}
          {(['check-ins', 'rendezvous'] as const).map((c) => (
            <AppButton
              key={c}
              label={`Preview ${CATEGORY_LABELS[c]}`}
              disabled={!consent.flags[c] || note.trim() === '' || 'reason' in place}
              onPress={() => {
                if ('reason' in place) return;
                setPending({ id: outbox.newId(), category: c, label: note.trim(), at: place.at, observedAt: place.observedAt, withheld: [] });
              }}
              palette={palette}
            />
          ))}

          <AppButton
            label={label('Revoke my membership')}
            tone="danger"
            disabled={busy}
            onPress={() =>
              void crew.run('Revoke my membership', async () => {
                crew.setLive(false);
                await crew.request('DELETE', `/v1/crew/${crewId}/membership`);
                await crew.load();
              })
            }
            palette={palette}
          />
          <SecondaryText palette={palette}>Revocation stops future delivery. It cannot recall screenshots, exports, or copies already seen.</SecondaryText>
        </>
      ) : null}

      {crew.message === '' ? null : <SecondaryText palette={palette}>{crew.message}</SecondaryText>}
      {outbox.failed().length === 0 ? null : (
        <>
          <Section palette={palette}>Sync review</Section>
          <SecondaryText palette={palette}>These changes stopped trying after repeated failures. Nothing on this phone was changed. Retry queues one again; otherwise it stays here and is never sent.</SecondaryText>
          {outbox.failed().map((op) => (
            <React.Fragment key={op.id}>
              <Row label={`${op.action === 'delete' ? 'Delete' : 'Save'} ${op.entityType} · ${op.attempts} attempts`} value={op.reason ?? 'no reason recorded'} palette={palette} />
              <AppButton
                label={`Retry ${op.entityType}`}
                onPress={() => {
                  outbox.retry(op.id);
                  touch();
                  announce(`${op.entityType} queued to send again.`);
                }}
                palette={palette}
              />
            </React.Fragment>
          ))}
        </>
      )}
      <ListRow title="Connection" subtitle={crew.configured ? 'Dev server and crew identity' : 'not connected'} icon="link-outline" onPress={() => router.push('/crew/connection')} palette={palette} />

      <SharePreview
        content={preview}
        palette={palette}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          const p = pending;
          setPending(null);
          if (p === null) return;
          void crew.run(`Send ${CATEGORY_LABELS[p.category]}`, async () => {
            await crew.share(p.id, p.category, {
              label: p.label,
              fix: { lat: p.at.lat, lon: p.at.lon, observedAt: p.observedAt },
              ...(p.route === undefined ? {} : { revision: p.route.revision, points: p.route.points }),
            });
            announce(`${CATEGORY_LABELS[p.category]} handed to the crew service.`);
          });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  state: { fontFamily: FONT.monoMedium, fontSize: 15, lineHeight: 22 },
  data: { fontFamily: FONT.monoMedium, fontSize: 14, lineHeight: 20 },
});
