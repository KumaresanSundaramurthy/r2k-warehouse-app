/*
 * Username + password kept for fingerprint / face sign-in.
 * The pair sits in SecureStore behind biometrics: Android asks for the fingerprint to save and to read it.
 */
import * as SecureStore from 'expo-secure-store';

const SECRET_KEY = 'r2k_saved_login';
const OWNER_KEY = 'r2k_saved_login_owner'; // username only, so we know a login is saved without prompting

const SECRET_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: 'r2k-saved-login',
  requireAuthentication: true,
  authenticationPrompt: 'Confirm your fingerprint for R2K One',
};

export type SavedLogin = { identifier: string; password: string };

/** False when the phone has no strong fingerprint / face set up. */
export function canSaveLogin(): boolean {
  try {
    return SecureStore.canUseBiometricAuthentication();
  } catch {
    return false;
  }
}

export const getSavedAccount = (): Promise<string | null> => SecureStore.getItemAsync(OWNER_KEY).catch(() => null);

/** Rejects when the fingerprint prompt is cancelled or fails. */
export async function saveLogin(identifier: string, password: string): Promise<void> {
  await SecureStore.setItemAsync(SECRET_KEY, JSON.stringify({ identifier, password }), SECRET_OPTIONS);
  await SecureStore.setItemAsync(OWNER_KEY, identifier);
}

/**
 * Rejects when the prompt is cancelled (the saved login stays).
 * Resolves null when the saved entry is gone, e.g. after a new fingerprint was enrolled.
 */
export async function readSavedLogin(): Promise<SavedLogin | null> {
  const raw = await SecureStore.getItemAsync(SECRET_KEY, SECRET_OPTIONS);
  if (!raw) {
    await forgetSavedLogin();
    return null;
  }
  return JSON.parse(raw) as SavedLogin;
}

export async function forgetSavedLogin(): Promise<void> {
  await SecureStore.deleteItemAsync(SECRET_KEY, SECRET_OPTIONS).catch(() => {});
  await SecureStore.deleteItemAsync(OWNER_KEY).catch(() => {});
}
