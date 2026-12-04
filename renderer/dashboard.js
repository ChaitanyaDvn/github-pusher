// ============================================================
// RENDERER/DASHBOARD.JS — Expanded Dashboard Logic
// ============================================================
// Controls the full control panel window for GitHub Pusher.
// ============================================================

'use strict';

// ── DOM References ────────────────────────────────────────────
// Window Controls
const btnMinimize         = document.getElementById('btn-minimize');
const btnClose            = document.getElementById('btn-close');

// Counter
const bigCount            = document.getElementById('big-count');
const counterRepoSub      = document.getElementById('counter-repo-sub');
const btnRefreshCount     = document.getElementById('btn-refresh-count');

// Auth
const authDisconnected    = document.getElementById('auth-disconnected');
const authConnected       = document.getElementById('auth-connected');
const tokenInput          = document.getElementById('token-input');
const btnConnect          = document.getElementById('btn-connect');
const btnCreateToken      = document.getElementById('btn-create-token');
const btnDisconnect       = document.getElementById('btn-disconnect');
const userAvatar          = document.getElementById('user-avatar');
const userName            = document.getElementById('user-name');
const userLogin           = document.getElementById('user-login');

// Repo
const repoSelect          = document.getElementById('repo-select');
const repoBadges          = document.getElementById('repo-badges');
const badgeRepoName       = document.getElementById('badge-repo-name');
const badgeBranch         = document.getElementById('badge-branch');

// Folder
const btnSelectFolder     = document.getElementById('btn-select-folder');
const folderNameDisplay   = document.getElementById('folder-name-display');
const folderPathDisplay   = document.getElementById('folder-path-display');
const recentFoldersRow    = document.getElementById('recent-folders-row');
const recentFoldersSelect = document.getElementById('recent-folders-select');
const gitIndicator        = document.getElementById('git-indicator');

// Files
const selectedPill        = document.getElementById('selected-pill');
const btnSelectAll        = document.getElementById('btn-select-all');
const btnDeselectAll      = document.getElementById('btn-deselect-all');
const fileListContainer   = document.getElementById('file-list-container');

// Push
const commitMessageInput  = document.getElementById('commit-message-input');
const pushProgressBox     = document.getElementById('push-progress-box');
const progressTerminal    = document.getElementById('progress-terminal');
const btnPushAction       = document.getElementById('btn-push-action');
const btnPushText         = document.getElementById('btn-push-text');
const feedbackBanner      = document.getElementById('feedback-banner');

// Settings & Startup
const toggleStartup       = document.getElementById('toggle-startup');

// Tracker
const btnSyncTracker      = document.getElementById('btn-sync-tracker');
const btnToggleHistory    = document.getElementById('btn-toggle-history');
const trackerTodayLabel   = document.getElementById('tracker-today-label');
const trackerQuotaBadge   = document.getElementById('tracker-quota-badge');
const trackerProgressFill = document.getElementById('tracker-progress-fill');
const statStreak          = document.getElementById('stat-streak');
const statPushed          = document.getElementById('stat-pushed');
const statMissed          = document.getElementById('stat-missed');
const statTotalDsa        = document.getElementById('stat-total-dsa');
const trackerTimeline     = document.getElementById('tracker-timeline');

// ── State ─────────────────────────────────────────────────────
let currentUser     = null;
let selectedRepo    = null;
let currentFolder   = '';
let allFiles        = [];
let selectedFiles   = new Set();
let trackerState    = null;
let showFullHistory = false;

// ============================================================
// INITIALIZATION
// ============================================================
async function init() {
  currentFolder = await window.api.storeGet('selectedFolder', '');
  selectedRepo  = await window.api.storeGet('selectedRepo', null);

  const savedSelected = await window.api.storeGet('selectedFiles', []);
  if (Array.isArray(savedSelected) && savedSelected.length > 0) {
    selectedFiles = new Set(savedSelected);
  }

  const isAuth = await window.api.hasToken();

  if (isAuth) {
    await loadUserProfile();
  } else {
    showDisconnected();
  }

  // Restore folder and recent list
  await loadRecentFolders();

  if (currentFolder) {
    await setFolder(currentFolder, false);
  } else if (!selectedRepo) {
    // If placement dsa is right here on Desktop, auto-detect
    const defaultDsaPath = 'C:\\Users\\cmrdh\\Desktop\\placement dsa';
    const check = await window.api.checkRepo(defaultDsaPath);
    if (check && check.isRepo) {
      await setFolder(defaultDsaPath, true);
    }
  }

  if (selectedRepo) {
    updateRepoDisplay(selectedRepo);
    refreshCounter();
  }

  // Load startup setting
  const startupSetting = await window.api.getStartupSetting();
  if (startupSetting) {
    toggleStartup.checked = startupSetting.enabled;
  }

  // Load DSA & Push Tracker
  await refreshTracker();
}

// ============================================================
// SETTINGS & STARTUP
// ============================================================
toggleStartup.addEventListener('change', async () => {
  const enabled = toggleStartup.checked;
  const result = await window.api.setStartupSetting(enabled);

  if (result && result.success) {
    showFeedback(
      enabled
        ? '✓ Automatic startup enabled. The sidebar will launch when Windows starts.'
        : 'Automatic startup disabled.',
      'success'
    );
  } else {
    showFeedback('Failed to update startup configuration.', 'error');
  }
});

window.api.onStartupChanged((enabled) => {
  toggleStartup.checked = enabled;
});

// ============================================================
// AUTHENTICATION
// ============================================================
function showDisconnected() {
  authDisconnected.classList.remove('hidden');
  authConnected.classList.add('hidden');
  currentUser = null;
}

function showConnected(user) {
  authDisconnected.classList.add('hidden');
  authConnected.classList.remove('hidden');

  userAvatar.src             = user.avatar_url;
  userAvatar.alt             = user.name;
  userName.textContent       = user.name || user.login;
  userLogin.textContent      = `@${user.login}`;
}

async function loadUserProfile() {
  const result = await window.api.getUser();
  if (result && result.success) {
    currentUser = result.user;
    showConnected(result.user);
    await loadRepositories();
  } else {
    showDisconnected();
  }
}

btnConnect.addEventListener('click', async () => {
  const token = tokenInput.value.trim();
  if (!token) {
    tokenInput.focus();
    return;
  }

  btnConnect.disabled    = true;
  btnConnect.textContent = 'Verifying…';

  await window.api.saveToken(token);
  const result = await window.api.getUser();

  btnConnect.disabled    = false;
  btnConnect.textContent = 'Connect';

  if (result && result.success) {
    tokenInput.value = '';
    currentUser = result.user;
    showConnected(result.user);
    await loadRepositories();
    showFeedback('GitHub account connected securely!', 'success');
  } else {
    await window.api.clearToken();
    showFeedback(`Authentication failed: ${result ? result.error : 'Invalid token'}`, 'error');
  }
});

btnDisconnect.addEventListener('click', async () => {
  await window.api.clearToken();
  showDisconnected();
  repoSelect.innerHTML = '<option value="">— Connect GitHub to list repositories —</option>';
  showFeedback('Disconnected from GitHub.', 'success');
});

btnCreateToken.addEventListener('click', () => {
  window.api.openURL('https://github.com/settings/tokens/new?scopes=repo,read:user&description=GitHub%20Pusher%20Desktop');
});

// ============================================================
// REPOSITORIES
// ============================================================
async function loadRepositories() {
  repoSelect.innerHTML = '<option value="">Loading repositories…</option>';
  repoSelect.disabled  = true;

  const result = await window.api.getRepos();
  repoSelect.disabled  = false;

  if (!result || !result.success) {
    repoSelect.innerHTML = '<option value="">Failed to fetch repositories</option>';
    return;
  }

  repoSelect.innerHTML = '<option value="">— Select GitHub Repository —</option>';

  for (const repo of result.repos) {
    const opt = document.createElement('option');
    opt.value = JSON.stringify(repo);
    opt.textContent = `${repo.fullName}${repo.private ? ' 🔒' : ''}`;
    repoSelect.appendChild(opt);
  }

  // Restore previously selected repository
  if (selectedRepo) {
    for (let i = 0; i < repoSelect.options.length; i++) {
      const opt = repoSelect.options[i];
      if (!opt.value) continue;
      try {
        const parsed = JSON.parse(opt.value);
        if (parsed.fullName.toLowerCase() === selectedRepo.fullName.toLowerCase()) {
          repoSelect.selectedIndex = i;
          break;
        }
      } catch (_) {}
    }
  }
}

repoSelect.addEventListener('change', async () => {
  if (!repoSelect.value) {
    selectedRepo = null;
    await window.api.storeDelete('selectedRepo');
    repoBadges.classList.add('hidden');
    bigCount.textContent = '—';
    counterRepoSub.textContent = 'Select a repository';
    validatePushReady();
    return;
  }

  try {
    selectedRepo = JSON.parse(repoSelect.value);
    await window.api.storeSet('selectedRepo', selectedRepo);
    updateRepoDisplay(selectedRepo);
    await refreshCounter();
    validatePushReady();
  } catch (err) {
    console.error('Repo change error:', err);
  }
});

function updateRepoDisplay(repo) {
  badgeRepoName.textContent = repo.fullName;
  badgeBranch.textContent   = `⎇ ${repo.defaultBranch || 'main'}`;
  repoBadges.classList.remove('hidden');
  counterRepoSub.textContent = repo.fullName;
}

// ============================================================
// LOCAL FOLDER SELECTION
// ============================================================
btnSelectFolder.addEventListener('click', async () => {
  const result = await window.api.selectFolder();
  if (result && !result.canceled && result.path) {
    await setFolder(result.path, true);
    await loadRecentFolders();
  }
});

async function setFolder(folderPath, saveToStore = true) {
  currentFolder = folderPath;
  if (saveToStore) {
    await window.api.storeSet('selectedFolder', folderPath);
  }

  const parts = folderPath.replace(/\\/g, '/').split('/').filter(Boolean);
  const folderName = parts.length > 0 ? parts[parts.length - 1] : folderPath;

  folderNameDisplay.textContent = `Selected Folder: ${folderName}`;
  folderPathDisplay.textContent = folderPath;
  folderPathDisplay.title       = folderPath;

  await checkLocalGit(folderPath);
  await scanLocalFolder(folderPath);
}

async function checkLocalGit(folderPath) {
  gitIndicator.className = 'git-indicator';
  const result = await window.api.checkRepo(folderPath);

  if (result && result.isRepo) {
    gitIndicator.classList.remove('hidden');
    gitIndicator.classList.add('ok');
    gitIndicator.textContent = `✓ Git repository (branch: ${result.branch})`;

    if (!selectedRepo && result.owner && result.repo) {
      selectedRepo = {
        owner:         result.owner,
        name:          result.repo,
        fullName:      `${result.owner}/${result.repo}`,
        defaultBranch: result.branch || 'main',
      };
      await window.api.storeSet('selectedRepo', selectedRepo);
      updateRepoDisplay(selectedRepo);
      refreshCounter();
    }
  } else {
    gitIndicator.classList.remove('hidden');
    gitIndicator.classList.add('warn');
    gitIndicator.textContent = '⚠ Not an initialized Git repository.';
  }
}

async function loadRecentFolders() {
  const recent = await window.api.getRecentFolders();
  if (recent && recent.length > 0) {
    recentFoldersSelect.innerHTML = '<option value="">Switch to recent folder…</option>';
    for (const f of recent) {
      const opt = document.createElement('option');
      opt.value = f;
      opt.textContent = f;
      recentFoldersSelect.appendChild(opt);
    }
    recentFoldersRow.classList.remove('hidden');
  } else {
    recentFoldersRow.classList.add('hidden');
  }
}

recentFoldersSelect.addEventListener('change', async () => {
  if (recentFoldersSelect.value) {
    await setFolder(recentFoldersSelect.value, true);
    recentFoldersSelect.value = '';
  }
});

// ============================================================
// FILE SCANNING & SELECTION CHECKLIST
// ============================================================
async function scanLocalFolder(folderPath) {
  fileListContainer.innerHTML = '<div class="empty-state">Scanning files…</div>';

  const result = await window.api.scanFolder(folderPath);

  if (!result || !result.success) {
    fileListContainer.innerHTML = `<div class="empty-state" style="color:var(--red)">Failed to scan: ${result ? result.error : 'Unknown error'}</div>`;
    allFiles = [];
    selectedFiles.clear();
    await window.api.storeSet('selectedFiles', []);
    updateSelectedCount();
    validatePushReady();
    return;
  }

  allFiles = result.files || [];

  // Filter previously selected files so only those that actually exist in the folder remain
  const existingRelativePaths = new Set(allFiles.map(f => f.relativePath));
  for (const filePath of Array.from(selectedFiles)) {
    if (!existingRelativePaths.has(filePath)) {
      selectedFiles.delete(filePath);
    }
  }
  await window.api.storeSet('selectedFiles', Array.from(selectedFiles));

  renderFileList();
  updateSelectedCount();
  validatePushReady();
}

function renderFileList() {
  if (allFiles.length === 0) {
    fileListContainer.innerHTML = '<div class="empty-state">No solution files found in this folder</div>';
    return;
  }

  fileListContainer.innerHTML = '';

  for (const file of allFiles) {
    const row = document.createElement('label');
    row.className = 'file-row';

    const checkbox = document.createElement('input');
    checkbox.type      = 'checkbox';
    checkbox.className = 'file-checkbox';
    checkbox.checked   = selectedFiles.has(file.relativePath);

    checkbox.addEventListener('change', async () => {
      if (checkbox.checked) {
        selectedFiles.add(file.relativePath);
        row.classList.add('checked');
      } else {
        selectedFiles.delete(file.relativePath);
        row.classList.remove('checked');
      }
      updateSelectedCount();
      validatePushReady();
      await window.api.storeSet('selectedFiles', Array.from(selectedFiles));
    });

    if (checkbox.checked) row.classList.add('checked');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'file-name-text';
    nameSpan.title     = file.relativePath;

    if (file.extension === '.cpp') {
      const extIdx = file.relativePath.lastIndexOf('.');
      const base   = file.relativePath.substring(0, extIdx);
      nameSpan.innerHTML = `${escapeHtml(base)}<span class="ext-cpp">.cpp</span>`;
    } else {
      nameSpan.textContent = file.relativePath;
    }

    const sizeSpan = document.createElement('span');
    sizeSpan.className = 'file-size-text';
    sizeSpan.textContent = formatBytes(file.size);

    row.appendChild(checkbox);
    row.appendChild(nameSpan);
    row.appendChild(sizeSpan);
    fileListContainer.appendChild(row);
  }
}

btnSelectAll.addEventListener('click', async () => {
  for (const f of allFiles) {
    selectedFiles.add(f.relativePath);
  }
  renderFileList();
  updateSelectedCount();
  validatePushReady();
  await window.api.storeSet('selectedFiles', Array.from(selectedFiles));
});

btnDeselectAll.addEventListener('click', async () => {
  selectedFiles.clear();
  renderFileList();
  updateSelectedCount();
  validatePushReady();
  await window.api.storeSet('selectedFiles', []);
});

function updateSelectedCount() {
  const count = selectedFiles.size;
  selectedPill.textContent = `${count} ${count === 1 ? 'file' : 'files'} selected`;
}

function validatePushReady() {
  const hasFolder = !!currentFolder;
  const hasRepo   = !!(selectedRepo && selectedRepo.owner && selectedRepo.name);
  const hasFiles  = selectedFiles.size > 0;

  btnPushAction.disabled = !(hasFolder && hasRepo && hasFiles);
  if (!btnPushAction.classList.contains('pushing')) {
    btnPushText.textContent = 'PUSH TO GITHUB ↑';
  }
}

// ============================================================
// ONE-CLICK COMMIT & PUSH TO GITHUB
// ============================================================
commitMessageInput.addEventListener('input', validatePushReady);

btnPushAction.addEventListener('click', async () => {
  if (btnPushAction.disabled) return;

  if (selectedFiles.size === 0) {
    showFeedback('Please select at least one file to push.', 'error');
    return;
  }

  // Automatic default commit message generation
  let defaultMsg;
  if (selectedFiles.size === 1) {
    const singleFile = Array.from(selectedFiles)[0];
    const baseName = singleFile.replace(/\\/g, '/').split('/').pop().replace(/\.cpp$/i, '');
    defaultMsg = `Add ${baseName} solution in C++`;
  } else {
    defaultMsg = `Add ${selectedFiles.size} DSA solutions in C++`;
  }

  const commitMsg = commitMessageInput.value.trim() || defaultMsg;

  btnPushAction.disabled = true;
  btnPushAction.classList.add('pushing');
  btnPushText.textContent = 'PUSHING TO GITHUB…';
  pushProgressBox.classList.remove('hidden');
  progressTerminal.innerHTML = '';
  feedbackBanner.classList.add('hidden');

  logTerminal(`Pushing ${selectedFiles.size} selected file(s) to ${selectedRepo ? selectedRepo.fullName : 'GitHub'}...`);

  const result = await window.api.pushFiles({
    repoPath:      currentFolder,
    files:         Array.from(selectedFiles),
    commitMessage: commitMsg,
    owner:         selectedRepo ? selectedRepo.owner : undefined,
    repo:          selectedRepo ? selectedRepo.name : undefined,
  });

  btnPushAction.classList.remove('pushing');
  btnPushText.textContent = 'PUSH TO GITHUB ↑';

  if (result && result.success) {
    logTerminal(`✓ ${result.message}`, 'ok');
    showFeedback(`✓ ${result.message}`, 'success');

    commitMessageInput.value = '';
    selectedFiles.clear();
    await window.api.storeSet('selectedFiles', []);
    renderFileList();
    updateSelectedCount();
    validatePushReady();

    // Refresh question counter everywhere
    await refreshCounter();
    await window.api.refreshCountAll();
  } else {
    const errorMsg = result ? result.error : 'Unknown error during push';
    logTerminal(`✗ Push failed: ${errorMsg}`, 'err');
    showFeedback(`✗ Push failed: ${errorMsg}`, 'error');
    validatePushReady();
  }
});

window.api.onPushProgress((msg) => {
  logTerminal(msg);
});

function logTerminal(text, type = '') {
  const line = document.createElement('span');
  line.className = `term-line ${type}`;
  line.textContent = text;
  progressTerminal.appendChild(line);
  progressTerminal.scrollTop = progressTerminal.scrollHeight;
}

function showFeedback(message, type) {
  feedbackBanner.textContent = message;
  feedbackBanner.className   = `feedback-banner ${type}`;
  feedbackBanner.classList.remove('hidden');

  if (type === 'success') {
    setTimeout(() => {
      feedbackBanner.classList.add('hidden');
    }, 6000);
  }
}

// ============================================================
// QUESTION COUNTER
// ============================================================
async function refreshCounter() {
  if (!selectedRepo || !selectedRepo.owner || !selectedRepo.name) {
    bigCount.textContent = '—';
    return;
  }

  bigCount.textContent = '···';
  bigCount.classList.add('loading');

  try {
    const result = await window.api.countFiles(
      selectedRepo.owner,
      selectedRepo.name,
      '.cpp'
    );

    bigCount.classList.remove('loading');

    if (result && result.success) {
      bigCount.textContent = String(result.count);
    } else {
      bigCount.textContent = '—';
    }
  } catch (err) {
    bigCount.classList.remove('loading');
    bigCount.textContent = '—';
  }
}

btnRefreshCount.addEventListener('click', async () => {
  btnRefreshCount.classList.add('spinning');
  await refreshCounter();
  btnRefreshCount.classList.remove('spinning');
});

// ============================================================
// WINDOW CONTROLS
// ============================================================
btnMinimize.addEventListener('click', () => {
  window.api.closeDashboard();
});

btnClose.addEventListener('click', () => {
  window.api.closeDashboard();
});

// Focus specific section when opened via Quick Push or Settings
window.api.onFocusSection((sectionId) => {
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.style.boxShadow = '0 0 0 2px var(--blue)';
    setTimeout(() => { el.style.boxShadow = ''; }, 2000);
  }
});

// Listen for global counter refresh requests
window.api.onRefreshCountRequested(() => {
  refreshCounter();
});

// ============================================================
// DSA STREAK & DAILY TRACKER
// ============================================================
async function refreshTracker() {
  try {
    const state = await window.api.getTracker();
    if (state) {
      renderTracker(state);
    }
  } catch (err) {
    console.error('[Dashboard] Tracker load failed:', err);
  }
}

function renderTracker(state) {
  if (!state || !state.summary) return;
  trackerState = state;
  const s = state.summary;

  const limit = s.dailyLimit || 2;
  const todayCount = s.todayDsaCount || 0;
  const pct = Math.min(100, Math.round((todayCount / limit) * 100));

  trackerTodayLabel.textContent = `Today (${s.todayKey}): ${todayCount} / ${limit} DSA`;
  trackerProgressFill.style.width = `${pct}%`;

  trackerQuotaBadge.className = 'tracker-quota-badge';
  if (todayCount >= limit) {
    trackerQuotaBadge.textContent = 'Daily Limit Reached';
    trackerQuotaBadge.classList.add('limit');
  } else if (todayCount > 0 || s.todayProjectCount > 0) {
    trackerQuotaBadge.textContent = `${limit - todayCount} slot left`;
    trackerQuotaBadge.classList.add('ok');
  } else {
    trackerQuotaBadge.textContent = 'Pending';
  }

  statStreak.textContent   = `${s.currentStreak}d`;
  statPushed.textContent   = String(s.daysPushed);
  statMissed.textContent   = String(s.missedDaysCount);
  statTotalDsa.textContent = String(s.totalDsaFiles);

  const items = showFullHistory ? state.timeline : state.timeline.slice(0, 7);
  trackerTimeline.className = showFullHistory ? 'tracker-timeline expanded' : 'tracker-timeline';
  trackerTimeline.innerHTML = '';

  for (const day of items) {
    const row = document.createElement('div');
    row.className = 'tracker-day-row';

    const dateEl = document.createElement('span');
    dateEl.className = 'tracker-day-date';
    dateEl.textContent = day.date;

    const filesEl = document.createElement('span');
    const countEl = document.createElement('span');

    if (day.status === 'pushed') {
      const combined = [...(day.dsaFiles || []), ...(day.projectPushes || [])];
      filesEl.className = 'tracker-day-files';
      filesEl.textContent = combined.join(', ') || 'Pushed';
      filesEl.title = combined.join('\n');

      countEl.className = 'tracker-day-count';
      const totalDay = day.dsaCount + day.projectCount;
      countEl.textContent = `✓ ${totalDay}`;
    } else if (day.status === 'missed') {
      filesEl.className = 'tracker-day-files missed';
      filesEl.textContent = 'Missed';

      countEl.className = 'tracker-day-count missed';
      countEl.textContent = '✗ 0';
    } else {
      filesEl.className = 'tracker-day-files pending';
      filesEl.textContent = 'Pending today';

      countEl.className = 'tracker-day-count pending';
      countEl.textContent = '⏳ 0';
    }

    row.appendChild(dateEl);
    row.appendChild(filesEl);
    row.appendChild(countEl);
    trackerTimeline.appendChild(row);
  }
}

btnToggleHistory.addEventListener('click', () => {
  showFullHistory = !showFullHistory;
  btnToggleHistory.textContent = showFullHistory ? 'Show Recent' : 'Show All';
  if (trackerState) renderTracker(trackerState);
});

btnSyncTracker.addEventListener('click', async () => {
  if (!currentFolder) {
    showFeedback('Select a local folder first to sync Git history.', 'error');
    return;
  }
  btnSyncTracker.disabled = true;
  btnSyncTracker.textContent = 'Syncing…';
  const repoName = selectedRepo ? selectedRepo.fullName : '';
  const res = await window.api.syncTrackerFromGit(currentFolder, repoName);
  btnSyncTracker.disabled = false;
  btnSyncTracker.textContent = 'Sync Git';

  if (res && res.success) {
    renderTracker(res.state);
    showFeedback(
      res.addedCount > 0
        ? `✓ Synced ${res.addedCount} item(s) from Git commit history.`
        : '✓ Tracker is already up to date with Git history.',
      'success'
    );
  } else {
    showFeedback(`Sync failed: ${res ? res.error : 'Unknown error'}`, 'error');
  }
});

window.api.onTrackerUpdated((state) => {
  renderTracker(state);
});

// ── Helpers ──────────────────────────────────────────────────
function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function escapeHtml(str) {
  return str.replace(/[&<>'"]/g, tag => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  }[tag] || tag));
}

// Start
init();
