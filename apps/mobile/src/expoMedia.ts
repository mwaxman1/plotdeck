import { Directory, File, Paths } from 'expo-file-system';
import type { MediaFiles } from './media';

/** Private app storage (<document>/media), not the shared MediaStore/gallery. */
const dir = () => {
  const d = new Directory(Paths.document, 'media');
  if (!d.exists) d.create({ intermediates: true });
  return d;
};

export const mediaUri = (name: string): string => new File(dir(), name).uri;

export const expoMediaFiles: MediaFiles = {
  write: (name, bytes) => new File(dir(), name).writeSync(bytes),
  read: (name) => new File(dir(), name).bytesSync(),
  remove(name) {
    const f = new File(dir(), name);
    if (f.exists) f.delete();
  },
  list: () => dir().list().filter((e) => e instanceof File).map((f) => f.name),
};
