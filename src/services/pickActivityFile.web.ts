import * as DocumentPicker from 'expo-document-picker';

// Web: the picked file is a browser File object.

export async function pickActivityFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const buffer = asset.file ? await asset.file.arrayBuffer() : await (await fetch(asset.uri)).arrayBuffer();
  return { name: asset.name, bytes: new Uint8Array(buffer) };
}
