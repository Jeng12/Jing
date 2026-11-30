import * as SecureStore from 'expo-secure-store';
import { AiCredentials, parseStoredCredentials } from './aiTypes';

// The user's own AI API key and its provider, kept in the phone's encrypted storage (Android Keystore).
// Web resolves to apiKeyStore.web.ts instead.

const KEY = 'jing.anthropicApiKey'; // name kept so keys saved by earlier versions still load

export async function getAiCredentials(): Promise<AiCredentials | null> {
  try {
    return parseStoredCredentials(await SecureStore.getItemAsync(KEY));
  } catch {
    return null;
  }
}

export async function setAiCredentials(creds: AiCredentials): Promise<void> {
  await SecureStore.setItemAsync(KEY, JSON.stringify({ provider: creds.provider, key: creds.key.trim() }));
}

export async function clearAiCredentials(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}

// The Garmin Connect Personal API key (see garminApi.ts), in the same encrypted storage.
const GARMIN_KEY = 'jing.garminApiKey';

export async function getGarminKey(): Promise<string | null> {
  try {
    return (await SecureStore.getItemAsync(GARMIN_KEY))?.trim() || null;
  } catch {
    return null;
  }
}

export async function setGarminKey(key: string): Promise<void> {
  await SecureStore.setItemAsync(GARMIN_KEY, key.trim());
}

export async function clearGarminKey(): Promise<void> {
  await SecureStore.deleteItemAsync(GARMIN_KEY);
}
