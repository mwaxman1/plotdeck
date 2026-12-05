import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { acceptedTranscript, TTS_ECHO_WINDOW_MS } from '../src/voice/session';
import { previewLocalCommand } from '../src/voice/confirmation';

describe('voice session boundary', () => {
  const spokenAt = 1_000;
  it('never feeds TTS output, late callbacks, or interrupted audio into preview', () => {
    for (const phase of ['idle', 'requesting', 'speaking', 'interrupted', 'denied'] as const) {
      expect(acceptedTranscript(phase, 'mark catch', null, 1_001)).toBeNull();
    }
    expect(acceptedTranscript('listening', 'mark catch', spokenAt, 1_001)).toBeNull();
    expect(acceptedTranscript('listening', 'mark spot', spokenAt, 1_001)).toBeNull();
    expect(acceptedTranscript('listening', 'mark catch', spokenAt, 1_000 + TTS_ECHO_WINDOW_MS)).toBeNull();
    expect(acceptedTranscript('listening', 'mark catch', spokenAt, 1_001 + TTS_ECHO_WINDOW_MS)).toBe('mark catch');
    const echo = acceptedTranscript('speaking', 'mark catch', spokenAt, 1_001);
    expect(echo === null ? null : previewLocalCommand(echo, null, 1_001)).toBeNull();
  });
  it('pins tap-only offline listening, app/screen interruption, and optional readback', () => {
    const screen = readFileSync(join(process.cwd(), 'app', 'command.tsx'), 'utf8');
    expect(screen).toContain('requiresOnDeviceRecognition: true');
    expect(screen).toContain('AppState.addEventListener');
    expect(screen).toContain('if (state !== \'active\') interrupt();');
    expect(screen).toContain('useFocusEffect(useCallback(() => () => interrupt()');
    expect(screen).toContain('requestMicrophonePermissionsAsync');
    expect(screen).toContain("setVoicePhase('denied')");
    expect(screen).toContain('if (!isRequesting()) return;');
    expect(screen).toContain("const isRequesting = () => voicePhaseRef.current === 'requesting';");
    expect(screen).toContain('acceptedTranscript(');
    expect(screen).toContain('Speech.speak(');
    expect(screen).toContain('if (!readback) return;');
    expect(screen).toContain("Platform.OS === 'android' ? await offlineAndroidVoice() : undefined");
    expect(screen).toContain('item.identifier === voice');
    expect(screen).toContain("setPending(null);");
    expect(screen).toContain("speech !== 'ready'");
    expect(screen).toContain('onPress={preview}');
    expect(previewLocalCommand('mark catch', null, 1_001).kind).toBe('pending');
    const path = join(process.cwd(), 'src', 'voice');
    const sources = ['confirmation.ts', 'localIntent.ts', 'session.ts'].map((file) => readFileSync(join(path, file), 'utf8')).join('\n');
    expect(screen + sources).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|recordingOptions|https?:\/\//);
    const native = readFileSync(join(process.cwd(), 'modules', 'plotdeck-local-speech', 'android', 'src', 'main', 'java', 'app', 'plotdeck', 'localspeech', 'PlotdeckLocalSpeechModule.kt'), 'utf8');
    expect(native).toContain('!it.isNetworkConnectionRequired');
    expect(native).toContain('KEY_FEATURE_NOT_INSTALLED !in it.features');
    expect(native).toContain('it.locale == Locale.US');
  });
});
