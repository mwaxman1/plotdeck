import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { prepareGarminExport, type GarminExportItem } from './exchange';
import { currentBackupAck } from './merge';

/** Opening a share sheet is not evidence that Garmin imported the file. */
export async function shareGarminGpx(item: GarminExportItem): Promise<string> {
  const bundle = prepareGarminExport(item);
  const backup = currentBackupAck() === null ? ' Plotter backup not confirmed: complete the checklist on the Garmin screen before importing this file on the plotter.' : '';
  const file = new File(Paths.cache, bundle.filename);
  file.writeSync(bundle.xml);
  if (!(await Sharing.isAvailableAsync())) {
    return `${bundle.filename} was created at ${file.uri}, but a share sheet is unavailable on this device. ${bundle.summary} ${bundle.limitations}${backup}`;
  }
  await Sharing.shareAsync(file.uri, { mimeType: 'application/gpx+xml', dialogTitle: 'Export GPX for Garmin' });
  return `${bundle.filename} was created and the share sheet was opened. Garmin import is not confirmed. ${bundle.summary} ${bundle.limitations}${backup}`;
}
