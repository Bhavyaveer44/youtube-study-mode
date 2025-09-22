// Purpose: Persistent settings using chrome.storage.local
export const DEFAULT_SETTINGS = {
  enabled: true,
  whitelistedChannels: [], // [{ name: 'CrashCourse' }]
  hideShorts: true,
  hideTrending: true,
  blockKeywords: [], // lowercase strings
  pomodoroWorkDuration: 25 * 60,
  pomodoroBreakDuration: 5 * 60,
  lastUpdated: new Date().toISOString(),
};

export async function loadSettings() {
  try {
    const { settings } = await chrome.storage.local.get(['settings']);
    if (!settings) {
      await chrome.storage.local.set({ settings: DEFAULT_SETTINGS });
      return { ...DEFAULT_SETTINGS };
    }
    // Merge with defaults to keep new fields
    const merged = { ...DEFAULT_SETTINGS, ...settings };
    if (!Array.isArray(merged.whitelistedChannels)) merged.whitelistedChannels = [];
    if (!Array.isArray(merged.blockKeywords)) merged.blockKeywords = [];
    return merged;
  } catch (e) {
    console.warn('loadSettings failed', e);
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings) {
  const next = { ...DEFAULT_SETTINGS, ...settings, lastUpdated: new Date().toISOString() };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export async function clearAll() {
  await chrome.storage.local.clear();
}
