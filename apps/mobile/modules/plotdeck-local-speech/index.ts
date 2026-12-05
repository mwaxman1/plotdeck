import { requireOptionalNativeModule } from 'expo';

const native = requireOptionalNativeModule('PlotdeckLocalSpeech') as { offlineVoice(): Promise<string | null> } | null;

export async function offlineAndroidVoice(): Promise<string | null> {
  return native?.offlineVoice() ?? null;
}
