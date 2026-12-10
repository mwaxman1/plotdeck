import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Writes the already-previewed text into the cache and offers the share sheet. */
export async function shareDiagnosticFile(name: string, text: string): Promise<void> {
  const out = new File(Paths.cache, name);
  if (out.exists) out.delete();
  out.create();
  out.writeSync(text);
  if (!(await Sharing.isAvailableAsync())) throw new Error(`sharing is not available; the file stays at ${out.uri}`);
  await Sharing.shareAsync(out.uri, { mimeType: 'text/plain', dialogTitle: 'Share PlotDeck diagnostics' });
}
