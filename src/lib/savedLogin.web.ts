/** Web has no secure hardware storage, so a password is never saved there. */
export type SavedLogin = { identifier: string; password: string };

export const canSaveLogin = (): boolean => false;
export const getSavedAccount = async (): Promise<string | null> => null;
export const saveLogin = async (_identifier: string, _password: string): Promise<void> => {};
export const readSavedLogin = async (): Promise<SavedLogin | null> => null;
export const forgetSavedLogin = async (): Promise<void> => {};
