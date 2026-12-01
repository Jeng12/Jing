import { base64ToUint8Array } from '../utils/base64';

// Web (development): the video is collected in memory and downloaded as a file.

export interface VideoWriter {
  append: (base64: string) => void;
  finish: () => Promise<string>;
  abort: () => void;
}

export function createVideoWriter(_name: string, mime: string): VideoWriter {
  const parts: Uint8Array[] = [];
  return {
    append: base64 => {
      parts.push(base64ToUint8Array(base64));
    },
    finish: async () => URL.createObjectURL(new Blob(parts as BlobPart[], { type: mime })),
    abort: () => {
      parts.length = 0;
    },
  };
}

function download(uri: string, name: string) {
  const a = document.createElement('a');
  a.href = uri;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function shareVideo(uri: string, _mime: string, name: string): Promise<void> {
  download(uri, name);
}

export async function saveVideoToGallery(uri: string, name: string): Promise<void> {
  download(uri, name);
}

export const canSaveToGallery = false;
