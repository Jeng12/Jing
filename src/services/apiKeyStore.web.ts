import { AiCredentials, parseStoredCredentials } from './aiTypes';

// Web has no secure keystore; the key stays in this browser's local storage only.

const KEY = 'jing.anthropicApiKey';

export async function getAiCredentials(): Promise<AiCredentials | null> {
  try {
    return parseStoredCredentials(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export async function setAiCredentials(creds: AiCredentials): Promise<void> {
  localStorage.setItem(KEY, JSON.stringify({ provider: creds.provider, key: creds.key.trim() }));
}

export async function clearAiCredentials(): Promise<void> {
  localStorage.removeItem(KEY);
}

const GARMIN_KEY = 'jing.garminApiKey';

export async function getGarminKey(): Promise<string | null> {
  try {
    return localStorage.getItem(GARMIN_KEY)?.trim() || null;
  } catch {
    return null;
  }
}

export async function setGarminKey(key: string): Promise<void> {
  localStorage.setItem(GARMIN_KEY, key.trim());
}

export async function clearGarminKey(): Promise<void> {
  localStorage.removeItem(GARMIN_KEY);
}
