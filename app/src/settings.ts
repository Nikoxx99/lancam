import AsyncStorage from '@react-native-async-storage/async-storage';

import { DEFAULT_QUALITY, type QualityId } from './quality';

export type Settings = {
  cameraId: string | null;
  /** null = let iOS pick (follows headsets and Bluetooth automatically). */
  microphoneId: string | null;
  quality: QualityId;
};

const KEY = 'lancam.settings.v1';

export const DEFAULT_SETTINGS: Settings = { cameraId: null, microphoneId: null, quality: DEFAULT_QUALITY };

export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  AsyncStorage.setItem(KEY, JSON.stringify(settings)).catch(() => {});
}
