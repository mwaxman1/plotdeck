import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Writes the Library GPX into the cache and opens the share sheet. Call it only from a share preview's confirm. */
export async function shareLibraryGpx(filename: string, xml: string): Promise<{ readonly shared: boolean; readonly uri: string; readonly name: string }> {
  const file = new File(Paths.cache, filename);
  file.writeSync(xml);
  if (!(await Sharing.isAvailableAsync())) return { shared: false, uri: file.uri, name: file.name };
  await Sharing.shareAsync(file.uri, { mimeType: 'application/gpx+xml', dialogTitle: 'Export GPX' });
  // shareAsync resolves whether or not the user actually sent it; callers say only that the file was created.
  return { shared: true, uri: file.uri, name: file.name };
}
