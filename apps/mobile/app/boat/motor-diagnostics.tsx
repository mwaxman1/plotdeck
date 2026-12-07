import { Stack } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform } from 'react-native';
import {
  addMotorDiagnosticListener,
  connectMotorDiagnostic,
  disconnectMotorDiagnostic,
  inspectMotorPlatform,
  motorDiagnosticStatus,
  sendMotorSessionHandshake,
  type DiagnosticStatus,
  type MotorInspection,
} from '../../modules/plotdeck-motor-diagnostics';
import { REPLAY_RUNS, VERIFIED_BUTTON_IDENTITIES, VERIFIED_IDENTITIES_NOTE } from '../../src/motor/motorState';
import { HandshakeProbe, RECORDED_CHALLENGE_COUNT, type HandshakeState } from '../../src/motor/handshake';
import { DiagnosticSession, type SessionSummary } from '../../src/motor/observations';
import { useApp } from '../../src/state/AppState';
import { PALETTES } from '../../src/theme/palette';
import { AppButton, Body, Heading, Notice, Panel, Row, Screen, SecondaryText } from '../../src/ui/Blocks';
import { BackRow } from '../../src/ui/BackRow';

/** Standing notice, the first thing on the screen; names exactly what this build can transmit. */
export const DIAGNOSTICS_NOTICE = {
  transmits: 'Developer tool. This screen can transmit the session handshake to the motor. It cannot steer, change speed, or stop. Keep the physical remote within reach.',
  receiveOnly: 'Developer tool. In this simulated build it only inspects and receives: it cannot transmit, steer, change speed, or stop. Keep the physical remote within reach.',
} as const;

/**
 * Screen 28 (docs/ux 01 §2, decision D3): link inspection, the session handshake probe and
 * capture replay, moved off the Motor panel so that panel transmits nothing. The probe is
 * rendered and can send only when `mode.handshakeProbe` is true (never in preview-sim, D1).
 */
export default function MotorDiagnosticsScreen() {
  const { settings, mode } = useApp();
  const palette = PALETTES[settings.palette];
  const [inspection, setInspection] = useState<MotorInspection | null>(null);
  const [diagnostic, setDiagnostic] = useState<DiagnosticStatus | null>(null);
  const [busy, setBusy] = useState<'inspect' | 'link' | 'send' | null>(null);
  const [active, setActive] = useState<{ readonly address: string; readonly service: string } | null>(null);
  const session = useRef(new DiagnosticSession());
  const [observed, setObserved] = useState<SessionSummary>(() => session.current.summary());
  const probe = useRef(new HandshakeProbe());
  const [hand, setHand] = useState<HandshakeState>(() => probe.current.state());
  const autoResponseEpoch = useRef<number | null>(null);

  useEffect(
    () =>
      addMotorDiagnosticListener((event) => {
        session.current.observe(event);
        probe.current.observe(event);
        setObserved(session.current.summary());
        setHand(probe.current.state());
      }),
    [],
  );

  async function inspect() {
    setBusy('inspect');
    try {
      setInspection(await inspectMotorPlatform());
      setDiagnostic(await motorDiagnosticStatus());
    } catch (error) {
      Alert.alert('Bluetooth inspection failed', error instanceof Error ? error.message : 'Unknown error');
    } finally {
      setBusy(null);
    }
  }

  async function connect(address: string, service: string) {
    session.current.select(address);
    setBusy('link');
    try {
      setDiagnostic(await connectMotorDiagnostic(address, service));
      setActive({ address, service });
    } catch (error) {
      Alert.alert('Diagnostic connection failed', error instanceof Error ? error.message : 'Unknown error');
      setDiagnostic(await motorDiagnosticStatus());
    } finally {
      setBusy(null);
    }
  }

  /** The operator arms Frame A now and a computed Frame B for the received challenge. */
  function offerHandshakeSend() {
    if (!mode.handshakeProbe || active === null) return;
    Alert.alert(
      'Transmit the session handshake to the motor?',
      'This transmits bytes to the motor. It sends the 4-byte empty handshake frame (50 04 00 00), then computes the 20-byte response for the received 128-byte challenge and sends Frame B (50 04 14 00 + response). Each frame is sent at most once per connection. This is the first non-read-only action in this build. Whether the motor accepts Frame B is untested. There is still no stop control; the physical motor remote remains the only stop path.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Transmit', onPress: () => void sendEmptyHandshake() },
      ],
    );
  }

  async function sendEmptyHandshake() {
    if (!mode.handshakeProbe || active === null) return;
    setBusy('send');
    try {
      setDiagnostic(await sendMotorSessionHandshake(active.address, active.service, null));
    } catch (error) {
      Alert.alert('Handshake send refused', error instanceof Error ? error.message : 'Unknown error');
      setDiagnostic(await motorDiagnosticStatus());
    } finally {
      setBusy(null);
    }
  }

  // Answer the received challenge after the operator's tap and the native Frame A echo.
  // Native enforces at most one Frame B per epoch.
  useEffect(() => {
    if (!mode.handshakeProbe) return;
    if (!hand.armed || hand.frameBSent || !hand.digestComputed || hand.epoch === null) return;
    if (active === null || autoResponseEpoch.current === hand.epoch) return;
    autoResponseEpoch.current = hand.epoch;
    const digest = hand.digestHex;
    if (digest === null) return;
    const { address, service } = active;
    void (async () => {
      setBusy('send');
      try {
        probe.current.frameBBytes(digest); // Validate against the current epoch before native writes.
        setDiagnostic(await sendMotorSessionHandshake(address, service, digest));
      } catch (error) {
        Alert.alert('Computed response send refused', error instanceof Error ? error.message : 'Unknown error');
        setDiagnostic(await motorDiagnosticStatus());
      } finally {
        setBusy(null);
      }
    })();
  }, [hand, active, mode.handshakeProbe]);

  const allowedServices = new Set([
    '00001101-0000-1000-8000-00805f9b34fb',
    '00000000-deca-fade-deca-deafdecacaff',
  ]);
  return (
    <>
      <Stack.Screen options={{ title: 'Motor link diagnostics' }} />
      <Screen>
        <BackRow to="Motor panel" palette={palette} />
        <Notice text={mode.handshakeProbe ? DIAGNOSTICS_NOTICE.transmits : DIAGNOSTICS_NOTICE.receiveOnly} palette={palette} />
        <Heading palette={palette}>Motor link diagnostics</Heading>
        <Panel palette={palette}>
          <Body palette={palette}>Bluetooth diagnostics · no movement</Body>
          <SecondaryText palette={palette}>Inspecting requests Bluetooth permission only after your tap. A diagnostic socket may interrupt the manufacturer app; it never sends commands. Keep the physical remote available.</SecondaryText>
          <AppButton label={busy === 'inspect' ? 'Inspecting…' : 'Inspect bonded devices'} onPress={() => void inspect()} disabled={busy !== null} palette={palette} />
          {inspection === null ? null : (
            <>
              <Row label="Inspection" value={inspection.status} palette={palette} />
              <SecondaryText palette={palette}>{inspection.reason}</SecondaryText>
              {inspection.devices.map((device) => (
                <Panel key={device.address} palette={palette}>
                  <Body palette={palette}>{device.name}{device.address === 'not-exposed-on-ios' ? '' : ` · …${device.address.slice(-5)}`}</Body>
                  {device.serviceSource === undefined ? null : (
                    <SecondaryText palette={palette}>
                      {`${device.deviceType ?? 'unknown'} · class ${device.classOfDevice ?? 'unknown'} · ${device.bondState ?? 'unknown'} · ${device.services.length} services in the cached SDP record, ${device.auditedServices?.length ?? 0} in the audited set`}
                    </SecondaryText>
                  )}
                  {device.services.filter((service) => allowedServices.has(service.toLowerCase())).map((service) => (
                    <AppButton
                      key={service}
                      label={busy === 'link' ? 'Opening link…' : `Connect read-only · ${service.startsWith('00001101') ? 'SPP' : 'vendor'}`}
                      onPress={() => Alert.alert('Open diagnostic connection?', `Only connect to the exact selected motor. No commands will be sent. The manufacturer app may disconnect.`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Connect', onPress: () => void connect(device.address, service) },
                      ])}
                      disabled={busy !== null || diagnostic?.phase === 'connected-read-only'}
                      palette={palette}
                    />
                  ))}
                </Panel>
              ))}
            </>
          )}
          {diagnostic === null ? null : (
            <>
              <Row label="Session" value={diagnostic.phase} palette={palette} />
              <Row label="Bytes received" value={String(diagnostic.bytesReceived ?? 0)} palette={palette} />
              {diagnostic.teardownReason ? <Row label="Last teardown" value={diagnostic.teardownReason} palette={palette} /> : null}
              <Row label="Prop" value={diagnostic.propState} palette={palette} />
              <SecondaryText palette={palette}>Receiving bytes does not establish motor state, acknowledgement or control.</SecondaryText>
              <AppButton label="Refresh diagnostic status" onPress={() => void motorDiagnosticStatus().then(setDiagnostic)} disabled={busy !== null} palette={palette} />
            </>
          )}
          {observed.phase === 'disconnected' ? null : (
            <AppButton
              label={observed.phase === 'connecting' ? 'Cancel diagnostic connect' : 'Disconnect diagnostic'}
              onPress={() => void disconnectMotorDiagnostic().then(setDiagnostic)}
              disabled={observed.phase === 'teardown'}
              palette={palette}
            />
          )}
          {observed.epoch === null ? null : (
            <>
              <Row label="Observed epoch" value={`${observed.epoch} · ${observed.phase}`} palette={palette} />
              <Row label="Frames decoded" value={`${observed.frames} (${observed.identicalRepeats} identical repeats)`} palette={palette} />
              <Row
                label="By type"
                value={Object.entries(observed.framesByType).map(([type, n]) => `${type}×${n}`).join(' ') || 'none'}
                palette={palette}
              />
              {observed.decodeError === null ? null : (
                <Row label="Stream stopped" value={`${observed.decodeError.code}: ${observed.decodeError.message}`} palette={palette} />
              )}
              {observed.teardownReason === null ? null : <Row label="Teardown" value={observed.teardownReason} palette={palette} />}
              {Object.entries(observed.dropped).map(([reason, n]) => (
                <Row key={reason} label={`Dropped · ${reason}`} value={String(n)} palette={palette} />
              ))}
              <SecondaryText palette={palette}>
                Frame bodies are not interpreted: no field in a received frame has verified meaning. Repeats may be retransmissions or real repeats; no sequence number is known.
              </SecondaryText>
            </>
          )}
          {!mode.handshakeProbe || Platform.OS !== 'android' || active === null ? null : (
            <Panel palette={palette}>
              <Body palette={palette}>Session handshake probe · WP-05c, computed response</Body>
              <SecondaryText palette={palette}>
                The only bytes this build can transmit are the empty handshake frame {`50 04 00 00`} and Frame B {`50 04 14 00`} plus the 20-byte response computed for the received 128-byte challenge. At most one of each per connection epoch. The {RECORDED_CHALLENGE_COUNT} recorded challenges are provenance only; a new challenge can also be answered.
              </SecondaryText>
              <Row label="Bytes sent (native)" value={String(observed.bytesSentTotal)} palette={palette} />
              <Row label="Bytes received" value={String(hand.bytesReceived)} palette={palette} />
              <Row
                label="Challenge seen"
                value={
                  !hand.challengeSeen
                    ? 'no'
                    : hand.challengeRecordedMatch
                      ? `yes · matches a recorded row (${hand.challengeHex?.slice(0, 16)}…)`
                      : `yes · new challenge (${hand.challengeHex?.slice(0, 16)}…)`
                }
                palette={palette}
              />
              <Row label="Digest computed" value={hand.digestComputed ? 'yes · response computed for the received challenge' : 'no'} palette={palette} />
              <Row label="Streaming followed (type 2/3)" value={hand.challengeSeen ? (hand.streamingFollowed ? 'yes' : 'not yet') : '—'} palette={palette} />
              <Row label="Transcript chunks" value={String(hand.transcript.length)} palette={palette} />
              <Row label="Sent frames (A/B)" value={`${hand.frameASent ? 'A sent' : 'A eligible'} · ${hand.frameBSent ? 'B sent' : hand.refusalB ?? 'B eligible'}`} palette={palette} />
              {hand.transcriptError === null ? null : <Row label="Transcript stopped" value={hand.transcriptError} palette={palette} />}
              <AppButton
                label="Send session handshake…"
                onPress={offerHandshakeSend}
                disabled={busy !== null || observed.phase !== 'connected-read-only' || hand.frameASent || hand.refusalA !== null}
                palette={palette}
              />
              <SecondaryText palette={palette}>First non-read-only action in this build. The response is computed for the received challenge. Whether the motor accepts Frame B is untested and requires a hardware run.</SecondaryText>
            </Panel>
          )}
        </Panel>
        <Panel>
          <Body palette={palette}>CAPTURE REPLAY — not live bytes</Body>
          <SecondaryText palette={palette}>{VERIFIED_IDENTITIES_NOTE}</SecondaryText>
          {VERIFIED_BUTTON_IDENTITIES.map((identity) => (
            <Row key={identity.code} label={identity.label} value={identity.code} palette={palette} />
          ))}
        </Panel>
        {REPLAY_RUNS.map((run) => (
          <Panel key={run.title}>
            <Body palette={palette}>{run.title}</Body>
            {run.taps.map((tap, i) => (
              <Row
                key={`${i}-${tap.label}`}
                label={`${i + 1}. ${tap.label === 'null' ? 'null control tap' : tap.label}`}
                value={`${tap.observedCodes.length === 0 ? 'no identity' : tap.observedCodes.join(' ')} · ${tap.status}`}
                palette={palette}
              />
            ))}
          </Panel>
        ))}
        <Panel>
          <Body palette={palette}>CAPTURE REPLAY — not live bytes</Body>
          <SecondaryText palette={palette}>{VERIFIED_IDENTITIES_NOTE}</SecondaryText>
          {VERIFIED_BUTTON_IDENTITIES.map((identity) => (
            <Row key={identity.code} label={identity.label} value={identity.code} palette={palette} />
          ))}
        </Panel>
        {REPLAY_RUNS.map((run) => (
          <Panel key={run.title}>
            <Body palette={palette}>{run.title}</Body>
            {run.taps.map((tap, i) => (
              <Row
                key={`${i}-${tap.label}`}
                label={`${i + 1}. ${tap.label === 'null' ? 'null control tap' : tap.label}`}
                value={`${tap.observedCodes.length === 0 ? 'no identity' : tap.observedCodes.join(' ')} · ${tap.status}`}
                palette={palette}
              />
            ))}
          </Panel>
        ))}
      </Screen>
    </>
  );
}
