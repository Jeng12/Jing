import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as MediaLibrary from 'expo-media-library';
import { base64ToUint8Array } from '../utils/base64';

// The flyby video arrives from the map page in base64 chunks; they are written straight to a file in the
// cache, which can then be shared or saved to the gallery. Web resolves to videoExport.web.ts.

export interface VideoWriter {
  append: (base64: string) => void;
  /** Closes the file and returns its URI. */
  finish: () => Promise<string>;
  abort: () => void;
}

export function createVideoWriter(name: string, _mime: string): VideoWriter {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  const handle = file.open();
  let open = true;
  const close = () => {
    if (open) handle.close();
    open = false;
  };
  return {
    append: base64 => handle.writeBytes(base64ToUint8Array(base64)),
    finish: async () => {
      close();
      return file.uri;
    },
    abort: () => {
      try {
        close();
        if (file.exists) file.delete();
      } catch {
        // nothing to clean up
      }
    },
  };
}

export async function shareVideo(uri: string, mime: string, _name: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone.');
  await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: 'Share your flyby' });
}

/** Saves to the phone's gallery (no permission needed on Android 13 and newer). */
export async function saveVideoToGallery(uri: string, _name: string): Promise<void> {
  const permission = await MediaLibrary.requestPermissionsAsync(true, []);
  if (!permission.granted) throw new Error('Jing needs permission to save the video to your gallery.');
  await MediaLibrary.saveToLibraryAsync(uri);
}

export const canSaveToGallery = true;
