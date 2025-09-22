// Purpose: Content script to filter YouTube UI based on settings
// Handles SPA navigation and infinite scroll with MutationObserver

(function() {
  const STATE = {
    settings: null,
    lastUrl: location.href,
    observer: null,
    processTimer: null,
  };

  const SELECTORS = {
    VIDEO_ITEMS: [
      'ytd-rich-item-renderer',
      'ytd-grid-video-renderer',
      'ytd-video-renderer',
      'ytd-compact-video-renderer',
      'ytd-reel-item-renderer'
    ].join(','),
    CHANNEL_IN_ITEM: [
      'ytd-channel-name a',
      '#channel-name a',
      '#channel-name yt-formatted-string',
      'ytd-video-owner-renderer a',
      'a.yt-simple-endpoint.style-scope.ytd-channel-name',
      'a[href^="/@"]',                    // @handle links
      'a[href*="/channel/"]'              // channel ID links
    ].join(','),
    SHORTS: [
      'ytd-reel-shelf-renderer',
      '[is-shorts]',
      'ytd-reel-item-renderer',
    ].join(','),
  };

  function log(...args) { /* console.debug('[StudyMode]', ...args); */ }
  function normalize(s) { return (s || '').trim().toLowerCase(); }
  function normalizeLoose(s) {
    return normalize(s).replace(/\s+/g, ' ').replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/[^a-z0-9@]+/g, '');
  }

  // Load settings
  async function loadSettings() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get(['settings'], ({ settings }) => {
          if (!settings) {
            settings = {
              enabled: true,
              whitelistedChannels: [],
              hideShorts: true,
              hideTrending: true,
              blockKeywords: [],
            };
          }
          resolve(settings);
        });
      } catch (e) { resolve({ enabled: true, whitelistedChannels: [], hideShorts: true, hideTrending: true, blockKeywords: [] }); }
    });
  }

  function isTrendingPage() {
    const url = location.pathname + location.search;
    return url.includes('/feed/trending') || url.includes('/feed/explore') || url.includes('/explore');
  }

  function textContent(el) { return (el?.textContent || '').trim(); }

  function getChannelIdentity(el) {
    // Try direct handle link
    const handleA = el.querySelector('a[href^="/@"]');
    let handle = '';
    if (handleA) {
      try {
        const href = handleA.getAttribute('href') || '';
        const m = href.match(/\/(@[^/?#]+)/);
        if (m) handle = m[1];
      } catch {}
    }

    // Try channel ID link
    const idA = el.querySelector('a[href*="/channel/"]');
    let channelId = '';
    if (idA) {
      try {
        const href = idA.getAttribute('href') || '';
        const m = href.match(/\/channel\/([A-Za-z0-9_-]+)/);
        if (m) channelId = m[1];
      } catch {}
    }

    // Visible channel name
    const nameNode = el.querySelector(SELECTORS.CHANNEL_IN_ITEM) || el.querySelector('ytd-video-meta-block #channel-name, #channel-name');
    const name = nameNode ? textContent(nameNode) : '';

    return {
      handle: handle ? normalize(handle) : '',
      id: channelId ? channelId : '',
      name: name ? normalize(name) : ''
    };
  }

  function itemTitle(el) {
    const t = el.querySelector('#video-title, a#video-title, h3 a#video-title, h3');
    return normalize(textContent(t));
  }

  function shouldHideItem(el, settings) {
    if (!settings.enabled) return false;

    // Shorts hiding
    if (settings.hideShorts && el.matches(SELECTORS.SHORTS)) return true;

    // Keyword filter
    const title = itemTitle(el);
    if (title && settings.blockKeywords?.length) {
      for (const kw of settings.blockKeywords) {
        if (!kw) continue;
        if (title.includes(kw)) return true;
      }
    }

    // Channel whitelist
    const list = settings.whitelistedChannels || [];
    if (!list.length) return true; // strict: empty list blocks all

    const ident = getChannelIdentity(el);
    // If we can't identify the channel yet, do not hide now; it may load later (prevents blank feed churn)
    if (!ident.handle && !ident.id && !ident.name) return false;

    const allowed = list.some((c) => {
      const wn = c && c.name ? String(c.name) : '';
      const wNorm = normalize(wn);
      const wLoose = normalizeLoose(wn);
      const nameLoose = normalizeLoose(ident.name);
      // Allow match by:
      // - exact (case-insensitive) name
      // - loose normalized name (ignore spaces/punct)
      // - handle match if whitelist entry starts with '@' or equals handle without '@'
      // - channel ID match if user typed an ID
      if (wNorm && (wNorm === ident.name)) return true;
      if (wLoose && nameLoose && wLoose === nameLoose) return true;
      if (wNorm.startsWith('@')) {
        const wh = wNorm.replace(/^@+/, '');
        const ih = (ident.handle || '').replace(/^@+/, '');
        if (wh && ih && wh === ih) return true;
      }
      if (ident.handle && (wNorm === ident.handle || wNorm === ident.handle.replace(/^@+/, ''))) return true;
      if (ident.id && wNorm === ident.id) return true;
      return false;
    });
    return !allowed;
  }

  function processAll(root = document) {
    try {
      if (!STATE.settings) return;
      const items = root.querySelectorAll(SELECTORS.VIDEO_ITEMS);
      items.forEach((el) => {
        if (el.dataset.__ysmProcessed === '1') return;
        el.dataset.__ysmProcessed = '1';
        const hide = shouldHideItem(el, STATE.settings);
        if (hide) {
          el.style.display = 'none';
          el.dataset.__ysmHidden = '1';
        } else {
          if (el.dataset.__ysmHidden === '1') delete el.dataset.__ysmHidden;
        }
      });

      // Hide shorts shelves explicitly
      if (STATE.settings.hideShorts) {
        document.querySelectorAll(SELECTORS.SHORTS).forEach(n => { n.style.display = 'none'; n.dataset.__ysmHidden = '1'; });
      }

      if (STATE.settings.hideTrending && isTrendingPage()) {
        // Replace page content with a minimal message
        const app = document.querySelector('ytd-app');
        if (app) {
          const blockerId = '__ysm_trending_blocker__';
          if (!document.getElementById(blockerId)) {
            const overlay = document.createElement('div');
            overlay.id = blockerId;
            overlay.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:999999;display:flex;align-items:center;justify-content:center;font:16px/1.4 system-ui;';
            overlay.textContent = 'Trending is hidden by YouTube Study Mode';
            document.body.appendChild(overlay);
          }
        }
      } else {
        const old = document.getElementById('__ysm_trending_blocker__');
        if (old) old.remove();
      }
    } catch (e) { log('processAll error', e); }
  }

  function scheduleProcess() {
    clearTimeout(STATE.processTimer);
    STATE.processTimer = setTimeout(() => processAll(document), 120);
  }

  function observeMutations() {
    if (STATE.observer) STATE.observer.disconnect();
    STATE.observer = new MutationObserver((muts) => {
      let should = false;
      for (const m of muts) {
        if (m.addedNodes && m.addedNodes.length) { should = true; break; }
      }
      if (should) scheduleProcess();
    });
    STATE.observer.observe(document.documentElement || document.body, { childList: true, subtree: true });
  }

  function observeNavigation() {
    // YouTube fires custom events on navigation
    window.addEventListener('yt-navigate-finish', () => { STATE.lastUrl = location.href; scheduleProcess(); });
    window.addEventListener('yt-page-data-fetched', () => { STATE.lastUrl = location.href; scheduleProcess(); });

    // Fallback: URL polling
    setInterval(() => {
      if (location.href !== STATE.lastUrl) {
        STATE.lastUrl = location.href;
        scheduleProcess();
      }
    }, 500);
  }

  function attachStorageListener() {
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.settings) {
          STATE.settings = changes.settings.newValue;
          scheduleProcess();
        }
      });
    } catch (e) { /* ignore */ }
  }

  function attachRuntimeMessages() {
    try {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg?.action === 'updateSettings' && msg.settings) {
          STATE.settings = msg.settings;
          scheduleProcess();
        }
      });
    } catch (e) { /* ignore */ }
  }

  async function main() {
    STATE.settings = await loadSettings();
    observeMutations();
    observeNavigation();
    attachStorageListener();
    attachRuntimeMessages();
    scheduleProcess();
  }

  // Defer start until DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', main);
  } else { main(); }
})();
