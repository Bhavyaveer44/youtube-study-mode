// Purpose: Background service worker for lifecycle and sync
// MV3 service worker (module)

chrome.runtime.onInstalled.addListener(async () => {
  // Initialize defaults if not present
  const { settings } = await chrome.storage.local.get(['settings']);
  if (!settings) {
    await chrome.storage.local.set({ settings: {
      enabled: true,
      whitelistedChannels: [],
      hideShorts: true,
      hideTrending: true,
      blockKeywords: [],
      pomodoroWorkDuration: 1500,
      pomodoroBreakDuration: 300,
      lastUpdated: new Date().toISOString(),
    }});
  }
  try { await setGeneratedIcons(); } catch (e) { /* ignore */ }
});

// Broadcast storage changes to all YouTube tabs
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.settings) return;
  chrome.tabs.query({ url: ['*://*.youtube.com/*'] }, (tabs) => {
    for (const tab of tabs) {
      if (!tab.id) continue;
      try {
        chrome.tabs.sendMessage(tab.id, { action: 'updateSettings', settings: changes.settings.newValue }, () => {
          // Safely ignore when the content script isn't present yet
          void chrome.runtime?.lastError;
        });
      } catch (e) { /* ignore */ }
    }
  });
});

// Also set icons on browser startup
chrome.runtime.onStartup.addListener(async () => {
  try { await setGeneratedIcons(); } catch (e) { /* ignore */ }
});

// Generate simple red icons programmatically and set them
async function setGeneratedIcons() {
  const sizes = [16, 24, 32, 48, 64, 128];
  const imageDataMap = {};
  for (const size of sizes) {
    imageDataMap[size] = generateIconImageData(size);
  }
  await chrome.action.setIcon({ imageData: imageDataMap });
}

function generateIconImageData(size) {
  const data = new Uint8ClampedArray(size * size * 4);
  // Draw a red background with a white diagonal stripe
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const onStripe = Math.abs(y - x) <= Math.max(1, Math.floor(size * 0.08));
      if (onStripe) {
        data[idx] = 255;     // R
        data[idx + 1] = 255; // G
        data[idx + 2] = 255; // B
        data[idx + 3] = 255; // A
      } else {
        data[idx] = 255;     // R
        data[idx + 1] = 59;  // G
        data[idx + 2] = 48;  // B
        data[idx + 3] = 255; // A
      }
    }
  }
  return new ImageData(data, size, size);
}
