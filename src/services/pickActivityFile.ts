import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

// Android/iOS: let the user choose an activity file and read its bytes. Web: pickActivityFile.web.ts.

export async function pickActivityFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const bytes = await new File(asset.uri).bytes();
  return { name: asset.name, bytes };
}
