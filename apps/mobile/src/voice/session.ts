export type VoicePhase = 'idle' | 'requesting' | 'listening' | 'speaking' | 'interrupted' | 'denied';
export const TTS_ECHO_WINDOW_MS = 5_000;

/** Native callbacks are advisory; only an active tap-started session may supply text. */
export function acceptedTranscript(
  phase: VoicePhase,
  transcript: string,
  lastSpokenAtMs: number | null,
  now: number,
): string | null {
  if (phase !== 'listening') return null;
  if (lastSpokenAtMs !== null && now >= lastSpokenAtMs && now - lastSpokenAtMs <= TTS_ECHO_WINDOW_MS) return null;
  return transcript.trim() || null;
}
