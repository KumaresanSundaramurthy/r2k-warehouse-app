import Constants from 'expo-constants';

/**
 * Staging and production set EXPO_PUBLIC_API_URL at build time.
 * Local dev needs no setting: the services run on the same PC as the Expo dev server.
 */
const devHost = __DEV__ ? Constants.expoConfig?.hostUri?.split(':')[0] : undefined;
// A tunnel gives a domain name that does not reach the services, so only take an IP or localhost
const localHost = devHost && /^(localhost|\d+(\.\d+){3})$/.test(devHost) ? devHost : 'localhost';

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ?? `http://${localHost}:5000/`;

export const REQUEST_TIMEOUT_MS = 15000;

export const APP_NAME = 'R2K One';
