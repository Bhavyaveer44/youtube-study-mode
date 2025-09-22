// Purpose: Popup logic to manage settings and simple Pomodoro timer
import { loadSettings, saveSettings, DEFAULT_SETTINGS } from '../utils/storage.js';

const studyModeToggle = document.getElementById('studyModeToggle');
const channelInput = document.getElementById('channelInput');
const addChannelBtn = document.getElementById('addChannelBtn');
const channelList = document.getElementById('channelList');
const hideShortsToggle = document.getElementById('hideShortsToggle');
const hideTrendingToggle = document.getElementById('hideTrendingToggle');
const keywordInput = document.getElementById('keywordInput');

// Pomodoro
const pomodoroDisplay = document.getElementById('pomodoroDisplay');
const startPomodoroBtn = document.getElementById('startPomodoroBtn');
const resetPomodoroBtn = document.getElementById('resetPomodoroBtn');
const workMinutesInput = document.getElementById('workMinutes');
const breakMinutesInput = document.getElementById('breakMinutes');

let settings = { ...DEFAULT_SETTINGS };
let pomodoroInterval = null;
let timeLeft = 0; // seconds
let isWorkTime = true;
let isPaused = true;

function normalize(str) {
  return (str || '').trim().toLowerCase();
}

async function init() {
  try {
    settings = await loadSettings();
    // UI state
    studyModeToggle.checked = !!settings.enabled;
    hideShortsToggle.checked = !!settings.hideShorts;
    hideTrendingToggle.checked = !!settings.hideTrending;
    keywordInput.value = (settings.blockKeywords || []).join(', ');

    workMinutesInput.value = Math.round(settings.pomodoroWorkDuration / 60) || 25;
    breakMinutesInput.value = Math.round(settings.pomodoroBreakDuration / 60) || 5;

    timeLeft = (settings.pomodoroWorkDuration || 1500);
    updatePomodoroDisplay(timeLeft);
    renderChannelList();

    addListeners();
  } catch (e) {
    console.error('Popup init failed', e);
  }
}

function addListeners() {
  studyModeToggle.addEventListener('change', persistAndNotify(() => ({ enabled: studyModeToggle.checked })));
  hideShortsToggle.addEventListener('change', persistAndNotify(() => ({ hideShorts: hideShortsToggle.checked })));
  hideTrendingToggle.addEventListener('change', persistAndNotify(() => ({ hideTrending: hideTrendingToggle.checked })));

  addChannelBtn.addEventListener('click', onAddChannel);
  channelInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') onAddChannel(); });

  keywordInput.addEventListener('change', persistAndNotify(() => ({
    blockKeywords: keywordInput.value.split(',').map(k => normalize(k)).filter(Boolean)
  })));

  // Pomodoro
  startPomodoroBtn.addEventListener('click', togglePomodoro);
  resetPomodoroBtn.addEventListener('click', resetPomodoro);
  workMinutesInput.addEventListener('change', persistAndNotify(() => ({ pomodoroWorkDuration: (+workMinutesInput.value || 25) * 60 })));
  breakMinutesInput.addEventListener('change', persistAndNotify(() => ({ pomodoroBreakDuration: (+breakMinutesInput.value || 5) * 60 })));
}

function persistAndNotify(patchFn) {
  return async () => {
    try {
      const patch = patchFn();
      settings = { ...settings, ...patch };
      await saveSettings(settings);
      notifyActiveYouTubeTab({ action: 'updateSettings', settings });
      if ('pomodoroWorkDuration' in patch || 'pomodoroBreakDuration' in patch) {
        if (isWorkTime) timeLeft = settings.pomodoroWorkDuration; else timeLeft = settings.pomodoroBreakDuration;
        updatePomodoroDisplay(timeLeft);
      }
    } catch (e) { console.warn('Failed to save settings', e); }
  };
}

function renderChannelList() {
  channelList.innerHTML = '';
  const list = settings.whitelistedChannels || [];
  if (!list.length) {
    const empty = document.createElement('div');
    empty.className = 'channel-item';
    empty.textContent = 'No channels whitelisted yet';
    channelList.appendChild(empty);
    return;
  }
  list.forEach((channel, idx) => {
    const item = document.createElement('div');
    item.className = 'channel-item';
    const name = document.createElement('span');
    name.textContent = channel.name;
    const remove = document.createElement('span');
    remove.className = 'remove-channel';
    remove.innerHTML = '&times;';
    remove.title = 'Remove';
    remove.addEventListener('click', async () => {
      settings.whitelistedChannels.splice(idx, 1);
      await saveSettings(settings);
      renderChannelList();
      notifyActiveYouTubeTab({ action: 'updateSettings', settings });
    });
    item.appendChild(name);
    item.appendChild(remove);
    channelList.appendChild(item);
  });
}

async function onAddChannel() {
  const name = channelInput.value.trim();
  if (!name) return;
  const norm = normalize(name);
  const exists = (settings.whitelistedChannels || []).some(c => normalize(c.name) === norm);
  if (exists) { channelInput.value = ''; return; }
  settings.whitelistedChannels = [...(settings.whitelistedChannels || []), { name }];
  await saveSettings(settings);
  channelInput.value = '';
  renderChannelList();
  notifyActiveYouTubeTab({ action: 'updateSettings', settings });
}

function notifyActiveYouTubeTab(message) {
  try {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.id || !tab.url || !tab.url.includes('youtube.com')) return;
      try {
        // Use callback to avoid unhandled promise rejection when no receiver exists yet
        chrome.tabs.sendMessage(tab.id, message, () => {
          // Intentionally ignore errors like "Could not establish connection. Receiving end does not exist."
          // They occur if content script hasn't loaded yet or tab isn't ready.
          void chrome.runtime?.lastError; // access to silence
        });
      } catch (e) { /* ignore */ }
    });
  } catch (e) { /* ignore */ }
}

// Pomodoro
function togglePomodoro() {
  if (isPaused) startPomodoro(); else pausePomodoro();
}
function startPomodoro() {
  if (timeLeft <= 0) timeLeft = (isWorkTime ? settings.pomodoroWorkDuration : settings.pomodoroBreakDuration) || 1500;
  isPaused = false; startPomodoroBtn.textContent = 'Pause';
  clearInterval(pomodoroInterval);
  pomodoroInterval = setInterval(() => {
    timeLeft = Math.max(0, timeLeft - 1);
    updatePomodoroDisplay(timeLeft);
    if (timeLeft <= 0) {
      clearInterval(pomodoroInterval);
      isWorkTime = !isWorkTime; // swap phase
      timeLeft = isWorkTime ? (settings.pomodoroWorkDuration || 1500) : (settings.pomodoroBreakDuration || 300);
      updatePomodoroDisplay(timeLeft);
      startPomodoro();
    }
  }, 1000);
}
function pausePomodoro() { isPaused = true; startPomodoroBtn.textContent = 'Resume'; clearInterval(pomodoroInterval); }
function resetPomodoro() { clearInterval(pomodoroInterval); isPaused = true; isWorkTime = true; timeLeft = settings.pomodoroWorkDuration || 1500; updatePomodoroDisplay(timeLeft); startPomodoroBtn.textContent = 'Start'; }
function updatePomodoroDisplay(s) {
  const m = Math.floor(s / 60).toString().padStart(2, '0');
  const sec = Math.floor(s % 60).toString().padStart(2, '0');
  pomodoroDisplay.textContent = `${m}:${sec}`;
}

init();
