// ============================================================
// RENDERER/SIDEBAR.JS — Floating Desktop Widget Logic
// ============================================================
// Controls interactions on the right-edge desktop widget.
//
// INTERACTIONS:
//   - Single-click on widget: Toggle small quick-access panel
//   - Double-click on widget: Open complete dashboard
//   - Click upward arrow (↑): Open quick push interface
//   - Click (×) button: Hide widget (accessible via tray)
//   - Right-click widget: Open 6-item context menu
//   - Vertical drag: Move vertically along right screen edge
// ============================================================

'use strict';

// ── DOM References ────────────────────────────────────────────
const sidebarDock     = document.getElementById('sidebar-dock');
const btnHideWidget   = document.getElementById('btn-hide-widget');
const btnLogo         = document.getElementById('btn-logo');
const btnCounter      = document.getElementById('btn-counter');
const btnPushArrow    = document.getElementById('btn-push-arrow');
const countEl         = document.getElementById('counter-value');
const dragGrip        = document.getElementById('drag-grip');

// Quick-Access Panel
const quickPanel      = document.getElementById('quick-panel');
const btnCloseQuick   = document.getElementById('btn-close-quick');
const qpRepoName      = document.getElementById('qp-repo-name');
const qpCountNumber   = document.getElementById('qp-count-number');
const qpTrackerPill   = document.getElementById('qp-tracker-pill');
const qpFolderName    = document.getElementById('qp-folder-name');
const qpBtnPush       = document.getElementById('qp-btn-push');
const qpBtnDashboard  = document.getElementById('qp-btn-dashboard');

// ── State ─────────────────────────────────────────────────────
let isAuthenticated   = false;
let selectedRepo      = null;
let currentFolder     = '';
let isQuickPanelOpen  = false;

// Click vs Double-click discriminator
let clickTimeout      = null;
const CLICK_DELAY     = 220; // milliseconds

// ============================================================
// INITIALIZATION
// ============================================================
async function init() {
  await loadStateAndCount();

  // Auto-refresh counter every 5 minutes
  setInterval(() => {
    loadStateAndCount();
  }, 5 * 60 * 1000);
}

// ============================================================
// LOAD REPO, FOLDER & COUNTER
// ============================================================
async function loadStateAndCount() {
  isAuthenticated = await window.api.hasToken();
  selectedRepo    = await window.api.storeGet('selectedRepo', null);
  currentFolder   = await window.api.storeGet('selectedFolder', '');

  // If no repo selected yet, check if default local repo has GitHub remote
  if (!selectedRepo && currentFolder) {
    try {
      const repoCheck = await window.api.checkRepo(currentFolder);
      if (repoCheck && repoCheck.isRepo && repoCheck.owner && repoCheck.repo) {
        selectedRepo = {
          owner:         repoCheck.owner,
          name:          repoCheck.repo,
          fullName:      `${repoCheck.owner}/${repoCheck.repo}`,
          defaultBranch: repoCheck.branch || 'main',
        };
        await window.api.storeSet('selectedRepo', selectedRepo);
      }
    } catch (_) {}
  }

  // Update logo status
  if (!isAuthenticated && !selectedRepo) {
    btnLogo.classList.add('not-auth');
    btnLogo.title = 'GitHub Pusher — Right-click for options';
  } else {
    btnLogo.classList.remove('not-auth');
  }

  // Update quick panel metadata
  updateQuickPanelMeta();
  await refreshTrackerPill();

  // Fetch count
  if (selectedRepo && selectedRepo.owner && selectedRepo.name) {
    await refreshCounter();
  } else {
    setCounter('—', '');
  }
}

async function refreshCounter() {
  if (!selectedRepo || !selectedRepo.owner || !selectedRepo.name) return;

  setCounter('···', 'loading');

  try {
    const result = await window.api.countFiles(
      selectedRepo.owner,
      selectedRepo.name,
      '.cpp'
    );

    if (result && result.success) {
      setCounter(String(result.count), '');
      qpCountNumber.textContent = String(result.count);
    } else {
      setCounter('—', '');
      qpCountNumber.textContent = '—';
    }
  } catch (err) {
    setCounter('—', '');
    qpCountNumber.textContent = '—';
  }
}

function setCounter(text, stateClass) {
  countEl.textContent = text;
  countEl.className   = 'counter-number';
  if (stateClass) {
    countEl.classList.add(stateClass);
  }
}

function updateQuickPanelMeta() {
  if (selectedRepo) {
    qpRepoName.textContent = selectedRepo.fullName;
    qpRepoName.title       = selectedRepo.fullName;
  } else {
    qpRepoName.textContent = 'None';
  }

  if (currentFolder) {
    const parts = currentFolder.replace(/\\/g, '/').split('/').filter(Boolean);
    qpFolderName.textContent = parts.length > 0 ? parts[parts.length - 1] : currentFolder;
    qpFolderName.title       = currentFolder;
  } else {
    qpFolderName.textContent = 'Not selected';
  }
}

// ============================================================
// QUICK-ACCESS PANEL TOGGLE
// ============================================================
function toggleQuickPanel(forceState = null) {
  const shouldOpen = (forceState !== null) ? forceState : !isQuickPanelOpen;

  if (shouldOpen) {
    updateQuickPanelMeta();
    quickPanel.classList.remove('hidden');
    isQuickPanelOpen = true;
    window.api.setWidgetWidth('expanded');
  } else {
    quickPanel.classList.add('hidden');
    isQuickPanelOpen = false;
    window.api.setWidgetWidth('collapsed');
  }
}

btnCloseQuick.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleQuickPanel(false);
});

qpBtnPush.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleQuickPanel(false);
  window.api.openQuickPush();
});

qpBtnDashboard.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleQuickPanel(false);
  window.api.openDashboard();
});

// ============================================================
// SINGLE-CLICK VS DOUBLE-CLICK DISCRIMINATION
// ============================================================
function handleWidgetClick(e) {
  // If clicked directly on close button or push arrow, let their own handlers run
  if (e.target.closest('#btn-hide-widget') || e.target.closest('#btn-push-arrow')) {
    return;
  }

  if (clickTimeout === null) {
    clickTimeout = setTimeout(() => {
      clickTimeout = null;
      // Single-click action: Toggle quick-access panel
      toggleQuickPanel();
    }, CLICK_DELAY);
  }
}

sidebarDock.addEventListener('click', handleWidgetClick);

sidebarDock.addEventListener('dblclick', (e) => {
  // Clear pending single-click
  if (clickTimeout !== null) {
    clearTimeout(clickTimeout);
    clickTimeout = null;
  }

  // Double-click action: Open complete dashboard
  toggleQuickPanel(false);
  window.api.openDashboard();
});

// ============================================================
// BUTTON ACTIONS
// ============================================================

// Click upward arrow (↑): Open quick push interface directly
btnPushArrow.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleQuickPanel(false);
  window.api.openQuickPush();
});

// Click X button: Hide floating widget without terminating application
btnHideWidget.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleQuickPanel(false);
  window.api.hideWidget();
});

// Right-click widget: Open native context menu
sidebarDock.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  e.stopPropagation();
  window.api.showWidgetContextMenu();
});

// ============================================================
// VERTICAL EDGE DRAGGING (Locks to Right Screen Edge)
// ============================================================
let isDraggingVertical = false;
let startScreenY       = 0;
let hasDragged         = false;

function onMouseDown(e) {
  if (e.button !== 0) return; // Left mouse only
  if (e.target.closest('button')) return; // Don't drag when clicking buttons

  isDraggingVertical = true;
  hasDragged         = false;
  startScreenY       = e.screenY;

  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);
}

function onMouseMove(e) {
  if (!isDraggingVertical) return;

  const deltaY = e.screenY - startScreenY;

  if (Math.abs(deltaY) > 2) {
    hasDragged = true;
    window.api.dragWidgetVertical(deltaY);
    startScreenY = e.screenY;
  }
}

function onMouseUp() {
  if (!isDraggingVertical) return;
  isDraggingVertical = false;
  window.removeEventListener('mousemove', onMouseMove);
  window.removeEventListener('mouseup', onMouseUp);
}

sidebarDock.addEventListener('mousedown', onMouseDown);
dragGrip.addEventListener('mousedown', onMouseDown);

// ============================================================
// EVENT LISTENERS FROM MAIN PROCESS
// ============================================================
window.api.onDashboardClosed(async () => {
  await loadStateAndCount();
});

window.api.onRefreshCountRequested(async () => {
  await loadStateAndCount();
});

async function refreshTrackerPill() {
  try {
    const state = await window.api.getTracker();
    updateTrackerPill(state);
  } catch (_) {}
}

function updateTrackerPill(state) {
  if (!qpTrackerPill || !state || !state.summary) return;
  const s = state.summary;
  qpTrackerPill.textContent = `Today: ${s.todayDsaCount}/${s.dailyLimit} • Streak: ${s.currentStreak}d`;
}

window.api.onTrackerUpdated((state) => {
  updateTrackerPill(state);
});

// Start
init();
