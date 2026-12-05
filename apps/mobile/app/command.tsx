import { router, Stack, useFocusEffect } from 'expo-router';
import { useBatteryLevel } from 'expo-battery';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import * as Speech from 'expo-speech';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, TextInput } from 'react-native';
import { offlineAndroidVoice } from '../modules/plotdeck-local-speech';
import { formatLatLon } from '../src/geo';
import { useActivity } from '../src/state/Activity';
import { useApp } from '../src/state/AppState';
import { positionStatus, useNow, usePosition } from '../src/state/Position';
import { buildStatusItems } from '../src/status/statusModel';
import { FONT, PALETTES, SPACE, TOUCH_TARGET } from '../src/theme/palette';
import { AppButton, Heading, Notice, Panel, Screen, SecondaryText } from '../src/ui/Blocks';
import { BackRow } from '../src/ui/BackRow';
import { confirmationProblem, previewLocalCommand, secondsLeft, type PendingLocalCommand } from '../src/voice/confirmation';
import { acceptedTranscript, type VoicePhase } from '../src/voice/session';

export default function CommandScreen() {
  const { settings, mode, lib, activeTrip, touch } = useApp();
  const { state, fix } = usePosition();
  const batteryLevel = useBatteryLevel();
  const now = useNow();
  const palette = PALETTES[settings.palette];
  const [command, setCommand] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [catchId, setCatchId] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingLocalCommand | null>(null);
  const [speech, setSpeech] = useState<'unchecked' | 'ready' | 'unavailable'>('unchecked');
  const [speechReason, setSpeechReason] = useState('Check on-device recognition before granting microphone permission.');
  const [voicePhase, setVoicePhaseState] = useState<VoicePhase>('idle');
  // LISTENING sits in the status rail for exactly as long as the microphone is open.
  const { setListening } = useActivity();
  useEffect(() => {
    setListening(voicePhase === 'listening');
    return () => setListening(false);
  }, [voicePhase, setListening]);
  const voicePhaseRef = useRef<VoicePhase>('idle');
  const lastSpokenAtMs = useRef<number | null>(null);
  const [readback, setReadback] = useState(false);

  function setVoicePhase(next: VoicePhase) {
    voicePhaseRef.current = next;
    setVoicePhaseState(next);
  }
  const isRequesting = () => voicePhaseRef.current === 'requesting';

  const interrupt = useCallback(() => {
    if (voicePhaseRef.current === 'speaking') lastSpokenAtMs.current = Date.now();
    voicePhaseRef.current = 'interrupted';
    setVoicePhaseState('interrupted');
    setPending(null);
    ExpoSpeechRecognitionModule.abort();
    void Speech.stop();
  }, []);

  useSpeechRecognitionEvent('end', () => {
    if (voicePhaseRef.current === 'listening') setVoicePhase('idle');
  });
  useSpeechRecognitionEvent('result', (event) => {
    if (!event.isFinal) return;
    const transcript = acceptedTranscript(voicePhaseRef.current, event.results[0]?.transcript ?? '', lastSpokenAtMs.current, Date.now());
    if (transcript === null) return;
    setCommand(transcript);
    setPending(null);
    setResult('Transcribed locally. Review the exact words, then preview the command. Nothing has been saved.');
  });
  useSpeechRecognitionEvent('error', (event) => {
    if (voicePhaseRef.current === 'listening' || voicePhaseRef.current === 'requesting') {
      setVoicePhase('interrupted');
      setPending(null);
      if (event.error !== 'aborted') setResult(`On-device speech failed: ${event.message}. No command was run.`);
    }
  });
  useFocusEffect(useCallback(() => () => interrupt(), [interrupt]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') interrupt();
    });
    return () => subscription.remove();
  }, [interrupt]);

  async function checkOfflineSpeech() {
    try {
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable() || !ExpoSpeechRecognitionModule.supportsOnDeviceRecognition()) {
        setSpeech('unavailable');
        setSpeechReason('This device does not report an on-device recognizer. Typed commands remain available.');
        return;
      }
      if (Platform.OS === 'android') {
        const locales = await ExpoSpeechRecognitionModule.getSupportedLocales({});
        if (!locales.installedLocales.some((locale) => locale.toLowerCase() === 'en-us')) {
          setSpeech('unavailable');
          setSpeechReason('English (US) offline speech model is not installed. Install it in Android speech settings, then check again. No network recognizer will be used.');
          return;
        }
      }
      setSpeech('ready');
      setSpeechReason('On-device English recognition reported available. Audio is not saved; exact-device offline behavior still needs testing.');
    } catch (error) {
      setSpeech('unavailable');
      setSpeechReason(`Could not verify offline speech: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function listen() {
    if (speech !== 'ready' || voicePhaseRef.current === 'listening' || voicePhaseRef.current === 'requesting' || voicePhaseRef.current === 'speaking') return;
    setPending(null);
    setVoicePhase('requesting');
    try {
      const permission = await ExpoSpeechRecognitionModule.requestMicrophonePermissionsAsync();
      if (!isRequesting()) return;
      if (!permission.granted) {
        setVoicePhase('denied');
        setResult('Microphone permission was not granted. No audio was captured.');
        return;
      }
      setVoicePhase('listening');
      setResult('Listening on-device. No command will run until you review and confirm it.');
      ExpoSpeechRecognitionModule.start({ lang: 'en-US', requiresOnDeviceRecognition: true, interimResults: false, continuous: false });
    } catch (error) {
      if (voicePhaseRef.current !== 'interrupted') setVoicePhase('interrupted');
      setResult(`Could not start on-device speech: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function speakConfirmation(message: string) {
    if (!readback) return;
    setVoicePhase('speaking');
    const finish = () => {
      lastSpokenAtMs.current = Date.now();
      if (voicePhaseRef.current === 'speaking') setVoicePhase('idle');
    };
    try {
      const voice = Platform.OS === 'android' ? await offlineAndroidVoice() : undefined;
      if (voicePhaseRef.current !== 'speaking') return;
      if (Platform.OS === 'android' && (!voice || !(await Speech.getAvailableVoicesAsync()).some((item) => item.identifier === voice))) {
        setVoicePhase('idle');
        setResult(`${message} Local audio voice unavailable; confirmation remains on screen.`);
        return;
      }
      lastSpokenAtMs.current = Date.now();
      Speech.speak(message, {
        language: 'en-US',
        ...(voice ? { voice } : {}),
        onDone: finish,
        onStopped: finish,
        onError: finish,
      });
    } catch {
      if (voicePhaseRef.current === 'speaking') {
        setVoicePhase('idle');
        setResult(`${message} Audio readback unavailable.`);
      }
    }
  }

  function preview() {
    const next = previewLocalCommand(command, fix, Date.now());
    setCatchId(null);
    if (next.kind === 'rejected') {
      setPending(null);
      setResult(next.reason);
      return;
    }
    setPending(next.command);
    setResult(`Preview: ${next.command.kind === 'catch' ? 'save a catch' : next.command.kind === 'spot' ? 'save a spot' : 'read status'}. Tap Confirm within 15 seconds. No action has occurred.`);
  }

  function confirm() {
    if (pending === null) return;
    const issue = confirmationProblem(pending, command, Date.now());
    if (issue !== null) {
      setPending(null);
      setResult(issue);
      return;
    }
    try {
      let message: string;
      if (pending.kind === 'status') {
        message = buildStatusItems(mode, { batteryLevel, position: positionStatus(state, now) }).map((i) => i.spoken).join('. ');
      } else if (pending.kind === 'catch') {
        const capturedAt = new Date(pending.issuedAtMs).toISOString();
        const id = lib.catches.record({ tripId: activeTrip?.id ?? null, capturedAt, fix: pending.fixAtRequest });
        touch();
        setCatchId(id);
        message = `Catch saved locally at ${new Date(capturedAt).toLocaleTimeString()}${pending.fixAtRequest === null ? ' without a current position fix' : ` at ${formatLatLon(pending.fixAtRequest)}`}. Add details if you want.`;
      } else if (pending.fixAtRequest === null) {
        setResult('Spot not saved: no fresh request-time position fix.');
        return;
      } else {
        lib.marks.add({ name: `Spot ${lib.marks.list().length + 1}`, kind: 'spot', source: 'gps', position: pending.fixAtRequest, accuracyM: pending.fixAtRequest.accuracyM, observedAt: pending.fixAtRequest.observedAt });
        touch();
        message = `Spot saved locally at ${formatLatLon(pending.fixAtRequest)}. Open it in Library to add details.`;
      }
      setResult(message);
      setCommand('');
      setPending(null);
      void speakConfirmation(message);
    } catch (e) {
      setPending(null);
      setResult(`Command failed; nothing was confirmed saved. ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Local commands' }} />
      <Screen>
        <BackRow to="Trips" palette={palette} />
        <Heading palette={palette}>Local commands</Heading>
        <Notice text="On-device speech only. Listening starts from your tap; recognition can never execute a command without a separate confirmation. No motor command path exists." palette={palette} tone="info" />
        <Panel palette={palette}>
          <SecondaryText palette={palette}>{speechReason}</SecondaryText>
          <SecondaryText palette={palette}>Voice state: {voicePhase === 'denied' ? 'microphone permission denied; typed commands still work' : voicePhase === 'interrupted' ? 'interrupted; no command is pending' : voicePhase}</SecondaryText>
          <AppButton label="Check offline speech support" icon="mic-outline" onPress={() => void checkOfflineSpeech()} palette={palette} />
          {/* One filled action at a time: Listen while nothing is pending, Confirm while a preview is. */}
          <AppButton label="Listen for a command" icon="mic" onPress={() => void listen()} disabled={speech !== 'ready' || voicePhase === 'listening' || voicePhase === 'requesting' || voicePhase === 'speaking'} palette={palette} tone={pending === null ? 'primary' : 'default'} />
          {voicePhase === 'listening' || voicePhase === 'requesting' ? <AppButton label="Cancel listening" icon="close" onPress={interrupt} palette={palette} /> : null}
          <AppButton label={`Speak confirmations: ${readback ? 'on' : 'off'}`} icon="volume-high-outline" onPress={() => { if (voicePhase === 'speaking') interrupt(); setReadback(!readback); }} palette={palette} />
        </Panel>
        <Panel palette={palette}>
          <SecondaryText palette={palette}>Try “Mark catch”, “Mark spot”, or “Status”. Spoken words and typed text follow the same review step.</SecondaryText>
          <TextInput
            value={command}
            onChangeText={(text) => { setCommand(text); setPending(null); }}
            placeholder="Enter a local command"
            placeholderTextColor={palette.secondary}
            accessibilityLabel="Local command"
            returnKeyType="done"
            style={{ minHeight: TOUCH_TARGET, borderWidth: 1, borderRadius: 12, borderColor: palette.secondary, color: palette.text, fontFamily: FONT.label, fontSize: 16, paddingHorizontal: SPACE.s12 }}
          />
          <AppButton label="Preview command" icon="eye-outline" disabled={command.trim() === '' || voicePhase === 'listening' || voicePhase === 'requesting' || voicePhase === 'speaking'} onPress={preview} palette={palette} />
          {pending === null ? null : secondsLeft(pending, now) > 0 ? (
            <AppButton label={`Confirm ${pending.kind} within ${secondsLeft(pending, now)} s`} icon="checkmark" onPress={confirm} palette={palette} tone="primary" />
          ) : (
            <>
              <SecondaryText palette={palette}>Confirmation expired. Nothing was saved.</SecondaryText>
              <AppButton label="Preview again" icon="refresh" onPress={preview} palette={palette} tone="primary" />
            </>
          )}
        </Panel>
        {result !== null ? <Notice text={result} palette={palette} tone="info" /> : null}
        {catchId !== null ? <AppButton label="Add catch details" onPress={() => router.push({ pathname: '/catch/[id]', params: { id: catchId } })} palette={palette} /> : null}
        <SecondaryText palette={palette}>Unrecognized, negated, sharing, navigation and motor requests do nothing. If the phone lacks an installed offline model, only typed commands are available.</SecondaryText>
      </Screen>
    </>
  );
}
