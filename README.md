# YouTube Study Mode (Chrome Extension)

Purpose: Filter YouTube to show only whitelisted channels, hide Shorts/Trending, and add optional keyword filtering and a Pomodoro timer.

## Folder structure

```
youtube-study-mode/
├─ manifest.json                # MV3 manifest
├─ popup/
│  ├─ popup.html                # Popup UI
│  ├─ popup.css                 # Popup styles
│  └─ popup.js                  # Popup logic
├─ content/
│  └─ content.js                # Content script: filtering + observers
├─ background/
│  └─ service-worker.js         # MV3 service worker (lifecycle + broadcast)
└─ utils/
   └─ storage.js                # Settings helper using chrome.storage.local
```

## Features

- Study Mode toggle to enable/disable filtering.
- Whitelist of channels (match by channel name visible in the UI).
- Hide Shorts everywhere.
- Hide Trending/Explore pages (shows a blocking overlay).
- Keyword-based filtering of titles.
- Pomodoro timer in popup.
- Works with SPA navigation and infinite scroll using MutationObserver and URL change detection.
- Persists settings via chrome.storage.local.

## Load in Chrome

1. Go to chrome://extensions.
2. Enable "Developer mode" (top-right).
3. Click "Load unpacked" and select this `youtube-study-mode/` directory.
4. Pin the extension. Open YouTube and toggle Study Mode in the popup.

## Tips

- Add channels exactly as their name appears on YouTube video cards for best matching.
- If a layout changes, adjust selectors inside `content/content.js`.

## Notes

- The extension avoids throwing errors even if messaging fails, using try/catch.
- No icons are required; notifications use no icon to avoid asset dependency.
