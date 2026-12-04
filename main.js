// ============================================================
// MAIN.JS — Electron Main Process
// ============================================================
// Floating Desktop Widget + System Tray + Push Manager
//
// ARCHITECTURE:
//   - Single Instance Lock (prevents duplicate processes)
//   - Right-Edge Floating Widget (skipTaskbar: true, alwaysOnTop: true)
//   - Expanded Dashboard Window (skipTaskbar: true, alwaysOnTop: true)
//   - Windows System Tray with 7 quick actions
//   - Right-click Context Menu on floating widget
//   - Silent Windows Startup support
// ============================================================

'use strict';

// Ensure ELECTRON_RUN_AS_NODE does not leak into child processes
delete process.env.ELECTRON_RUN_AS_NODE;

const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  screen,
  shell,
  nativeTheme,
  Tray,
  Menu,
  nativeImage,
} = require('electron');

const path = require('path');
const fs   = require('fs');

// ── Single Instance Lock ──────────────────────────────────────
const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  // Another instance is already running; quit this one
  app.quit();
} else {
  app.on('second-instance', () => {
    // If user launches a second copy, restore and show widget/dashboard
    if (sidebarWindow && !sidebarWindow.isDestroyed()) {
      sidebarWindow.show();
      sidebarWindow.focus();
    } else {
      createSidebarWindow();
    }
  });
}

// Backend services
let AuthManager, GitHubAPI, GitOps, AppStore, StartupManager, TrackerManager;
let store, startupManager, trackerManager;

// Global window and tray references
let sidebarWindow   = null;
let dashboardWindow = null;
let tray            = null;
let isQuitting      = false;

// Width constants for the widget
const WIDGET_COLLAPSED_WIDTH = 72;
const WIDGET_EXPANDED_WIDTH  = 280;
const WIDGET_HEIGHT          = 270;

// ============================================================
// SIDEBAR WINDOW — Floating Desktop Widget on Right Edge
// ============================================================
function createSidebarWindow() {
  if (sidebarWindow && !sidebarWindow.isDestroyed()) {
    sidebarWindow.show();
    sidebarWindow.focus();
    return;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: sw, height: sh } = primaryDisplay.workAreaSize;

  // Restore saved vertical position (default: vertically centered on right edge)
  const defaultY = Math.floor((sh - WIDGET_HEIGHT) / 2);
  const savedY   = store ? store.get('sidebarY', defaultY) : defaultY;
  const clampedY = Math.max(10, Math.min(typeof savedY === 'number' ? savedY : defaultY, sh - WIDGET_HEIGHT - 10));

  // Attached to the RIGHT EDGE
  const rightX = sw - WIDGET_COLLAPSED_WIDTH;

  sidebarWindow = new BrowserWindow({
    width:           WIDGET_COLLAPSED_WIDTH,
    height:          WIDGET_HEIGHT,
    x:               rightX,
    y:               clampedY,
    frame:           false,
    transparent:     true,
    alwaysOnTop:     true,
    skipTaskbar:     true,       // Requirement 4: No Windows taskbar entry
    resizable:       false,
    minimizable:     false,
    maximizable:     false,
    focusable:       true,
    backgroundColor: '#00000000',
    webPreferences: {
      nodeIntegration:  false,
      contextIsolation: true,
      preload:          path.join(__dirname, 'preload.js'),
    },
  });

  sidebarWindow.loadFile(path.join(__dirname, 'renderer', 'sidebar.html'));

  sidebarWindow.on('moved', () => {
    if (!sidebarWindow || sidebarWindow.isDestroyed()) return;
    const [, y] = sidebarWindow.getPosition();
    store.set('sidebarY', y);
  });

  sidebarWindow.on('closed', () => {
    sidebarWindow = null;
  });
}

// ============================================================
// DASHBOARD WINDOW — Expanded Control Center
// ============================================================
function createDashboardWindow(initialSection = null) {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.show();
    dashboardWindow.focus();
    if (initialSection) {
      dashboardWindow.webContents.send('dashboard:focus-section', initialSection);
    }
    return;
  }

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: sw, height: sh } = primaryDisplay.workAreaSize;

  const dashWidth  = 490;
  const dashHeight = 750;

  // Position dashboard adjacent to the right-edge widget
  const [, sbY] = (sidebarWindow && !sidebarWindow.isDestroyed())
    ? sidebarWindow.getPosition()
    : [0, 100];

  const dashX = Math.max(10, sw - WIDGET_COLLAPSED_WIDTH - dashWidth - 10);
  const dashY = Math.max(10, Math.min(sbY, sh - dashHeight - 10));

  dashboardWindow = new BrowserWindow({
    width:           dashWidth,
    height:          dashHeight,
    x:               dashX,
    y:               dashY,
    frame:           false,
    transparent:     false,
    alwaysOnTop:     true,
    skipTaskbar:     true,       // Requirement 4: Keep taskbar uncluttered
    resizable:       false,
    minimizable:     false,
    maximizable:     false,
    backgroundColor: '#0d1117',
    webPreferences: {
      nodeIntegration:  false,
      contextIsolation: true,
      preload:          path.join(__dirname, 'preload.js'),
    },
  });

  dashboardWindow.loadFile(path.join(__dirname, 'renderer', 'dashboard.html'));

  dashboardWindow.webContents.on('did-finish-load', () => {
    if (initialSection && dashboardWindow && !dashboardWindow.isDestroyed()) {
      dashboardWindow.webContents.send('dashboard:focus-section', initialSection);
    }
  });

  dashboardWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      dashboardWindow.destroy();
      dashboardWindow = null;
      if (sidebarWindow && !sidebarWindow.isDestroyed()) {
        sidebarWindow.webContents.send('dashboard:closed');
      }
    }
  });
}

// ============================================================
// SYSTEM TRAY ICON (7 Required Menu Items)
// ============================================================
function createTray() {
  if (tray) return;

  const iconSize = 16;
  const buffer = Buffer.alloc(iconSize * iconSize * 4);
  for (let y = 0; y < iconSize; y++) {
    for (let x = 0; x < iconSize; x++) {
      const idx = (y * iconSize + x) * 4;
      const dx = x - 7.5;
      const dy = y - 7.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= 6.5) {
        buffer[idx]     = 0x3f;
        buffer[idx + 1] = 0xb9;
        buffer[idx + 2] = 0x50;
        buffer[idx + 3] = 0xff;
      }
    }
  }

  const icon = nativeImage.createFromBuffer(buffer, { width: iconSize, height: iconSize });
  tray = new Tray(icon);
  tray.setToolTip('GitHub Push Manager');

  updateTrayMenu();

  // Left click on tray toggles the floating widget or dashboard
  tray.on('click', () => {
    if (sidebarWindow && !sidebarWindow.isDestroyed()) {
      if (sidebarWindow.isVisible()) {
        createDashboardWindow();
      } else {
        sidebarWindow.show();
        sidebarWindow.focus();
      }
    } else {
      createSidebarWindow();
    }
  });
}

function updateTrayMenu() {
  if (!tray) return;

  const startupEnabled = startupManager ? startupManager.isEnabled() : false;
  const isWidgetVisible = sidebarWindow && !sidebarWindow.isDestroyed() && sidebarWindow.isVisible();

  // Exact 7 System Tray Items required by specification:
  // 1. Show Floating Widget
  // 2. Open GitHub Dashboard
  // 3. Quick Push
  // 4. Refresh GitHub Count
  // 5. Settings
  // 6. Launch at Windows Startup
  // 7. Exit Application
  const contextMenu = Menu.buildFromTemplate([
    {
      label: isWidgetVisible ? 'Hide Floating Widget' : 'Show Floating Widget',
      click: () => {
        if (!sidebarWindow || sidebarWindow.isDestroyed()) {
          createSidebarWindow();
        } else if (sidebarWindow.isVisible()) {
          sidebarWindow.hide();
        } else {
          sidebarWindow.show();
          sidebarWindow.focus();
        }
        updateTrayMenu();
      },
    },
    {
      label: 'Open GitHub Dashboard',
      click: () => createDashboardWindow(),
    },
    {
      label: 'Quick Push',
      click: () => createDashboardWindow('section-push'),
    },
    {
      label: 'Refresh GitHub Count',
      click: () => refreshCountEverywhere(),
    },
    {
      label: 'Settings',
      click: () => createDashboardWindow('section-settings'),
    },
    { type: 'separator' },
    {
      label:   'Launch at Windows Startup',
      type:    'checkbox',
      checked: startupEnabled,
      click: (item) => {
        if (item.checked) {
          startupManager.enable();
        } else {
          startupManager.disable();
        }
        updateTrayMenu();
        if (dashboardWindow && !dashboardWindow.isDestroyed()) {
          dashboardWindow.webContents.send('startup:changed', item.checked);
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Exit Application',
      click: () => exitApplicationCleanly(),
    },
  ]);

  tray.setContextMenu(contextMenu);
}

// ============================================================
// WIDGET RIGHT-CLICK CONTEXT MENU (Exact 6 items)
// 1. Open Dashboard
// 2. Quick Push
// 3. Refresh Question Count
// 4. Settings
// 5. Hide Widget
// 6. Exit Application
// ============================================================
function showWidgetContextMenu() {
  if (!sidebarWindow || sidebarWindow.isDestroyed()) return;

  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Dashboard',
      click: () => createDashboardWindow(),
    },
    {
      label: 'Quick Push',
      click: () => createDashboardWindow('section-push'),
    },
    {
      label: 'Refresh Question Count',
      click: () => refreshCountEverywhere(),
    },
    {
      label: 'Settings',
      click: () => createDashboardWindow('section-settings'),
    },
    { type: 'separator' },
    {
      label: 'Hide Widget',
      click: () => {
        if (sidebarWindow && !sidebarWindow.isDestroyed()) {
          sidebarWindow.hide();
          updateTrayMenu();
        }
      },
    },
    { type: 'separator' },
    {
      label: 'Exit Application',
      click: () => exitApplicationCleanly(),
    },
  ]);

  menu.popup({ window: sidebarWindow });
}

// ============================================================
// REFRESH COUNTERS ACROSS ALL WINDOWS
// ============================================================
function refreshCountEverywhere() {
  if (sidebarWindow && !sidebarWindow.isDestroyed()) {
    sidebarWindow.webContents.send('app:refresh-count');
  }
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('app:refresh-count');
  }
}

// ============================================================
// CLEAN APPLICATION EXIT
// ============================================================
function exitApplicationCleanly() {
  isQuitting = true;
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.destroy();
    dashboardWindow = null;
  }
  if (sidebarWindow && !sidebarWindow.isDestroyed()) {
    sidebarWindow.destroy();
    sidebarWindow = null;
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
  app.quit();
}

// ============================================================
// VERTICAL EDGE DRAGGING (Locks to Right Edge)
// ============================================================
function dragWidgetVertically(deltaY) {
  if (!sidebarWindow || sidebarWindow.isDestroyed()) return;

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: sw, height: sh } = primaryDisplay.workAreaSize;

  const [currentWidth, currentHeight] = sidebarWindow.getSize();
  const [, y] = sidebarWindow.getPosition();

  const newY = Math.max(10, Math.min(y + deltaY, sh - currentHeight - 10));
  const rightX = sw - currentWidth;

  sidebarWindow.setPosition(rightX, newY);
  store.set('sidebarY', newY);
}

// ============================================================
// ADJUST WIDGET WIDTH FOR QUICK-ACCESS PANEL
// ============================================================
function setWidgetWidth(newWidth) {
  if (!sidebarWindow || sidebarWindow.isDestroyed()) return;

  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: sw } = primaryDisplay.workAreaSize;

  const [, currentY] = sidebarWindow.getPosition();
  const [, currentHeight] = sidebarWindow.getSize();

  const targetWidth = (newWidth === 'expanded') ? WIDGET_EXPANDED_WIDTH : WIDGET_COLLAPSED_WIDTH;
  const newX = sw - targetWidth;

  sidebarWindow.setBounds({
    x:      newX,
    y:      currentY,
    width:  targetWidth,
    height: currentHeight,
  });
}

// ============================================================
// RECURSIVE FOLDER SCANNER
// ============================================================
const IGNORED_DIRS = new Set([
  '.git',
  '.bin',
  'bin',
  '.vscode',
  '.idea',
  'node_modules',
  'build',
  'dist',
  'out',
  '__pycache__',
]);

const IGNORED_EXTS = new Set([
  '.exe',
  '.o',
  '.obj',
  '.dll',
  '.class',
  '.pdb',
  '.zip',
  '.tar',
  '.gz',
]);

function scanDirectoryFiles(dirPath, rootDir = dirPath, depth = 0) {
  if (depth > 3) return [];
  const results = [];

  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);

      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name.toLowerCase())) {
          results.push(...scanDirectoryFiles(fullPath, rootDir, depth + 1));
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!IGNORED_EXTS.has(ext)) {
          const relPath = path.relative(rootDir, fullPath).replace(/\\/g, '/');
          results.push({
            name:         entry.name,
            relativePath: relPath,
            extension:    ext,
            size:         fs.statSync(fullPath).size,
          });
        }
      }
    }
  } catch (err) {
    console.error(`[Scan] Error reading ${dirPath}:`, err.message);
  }

  return results;
}

// ============================================================
// IPC HANDLERS — Window & Widget Management
// ============================================================
ipcMain.handle('window:open-dashboard', () => {
  createDashboardWindow();
});

ipcMain.handle('window:open-quick-push', () => {
  setWidgetWidth('collapsed');
  createDashboardWindow('section-push');
});

ipcMain.handle('window:open-settings', () => {
  setWidgetWidth('collapsed');
  createDashboardWindow('section-settings');
});

ipcMain.handle('window:close-dashboard', () => {
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.close();
  }
});

ipcMain.handle('widget:hide', () => {
  if (sidebarWindow && !sidebarWindow.isDestroyed()) {
    sidebarWindow.hide();
    updateTrayMenu();
  }
});

ipcMain.handle('widget:show', () => {
  if (!sidebarWindow || sidebarWindow.isDestroyed()) {
    createSidebarWindow();
  } else {
    sidebarWindow.show();
    sidebarWindow.focus();
  }
  updateTrayMenu();
});

ipcMain.handle('widget:context-menu', () => {
  showWidgetContextMenu();
});

ipcMain.handle('widget:drag-vertical', (_, deltaY) => {
  dragWidgetVertically(deltaY);
});

ipcMain.handle('widget:set-width', (_, mode) => {
  setWidgetWidth(mode);
});

ipcMain.handle('app:quit', () => {
  exitApplicationCleanly();
});

// ============================================================
// IPC HANDLERS — Startup Configuration
// ============================================================
ipcMain.handle('startup:get', () => {
  return { enabled: startupManager ? startupManager.isEnabled() : false };
});

ipcMain.handle('startup:set', (_, enabled) => {
  if (!startupManager) return { success: false };
  const res = enabled ? startupManager.enable() : startupManager.disable();
  updateTrayMenu();
  return res;
});

// ============================================================
// IPC HANDLERS — GitHub Authentication
// ============================================================
ipcMain.handle('auth:save', async (_, token) => {
  try {
    AuthManager.saveToken(token);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth:clear', async () => {
  try {
    AuthManager.clearToken();
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('auth:has', () => {
  return AuthManager.hasToken();
});

// ============================================================
// IPC HANDLERS — GitHub API
// ============================================================
ipcMain.handle('github:user', async () => {
  try {
    const token = AuthManager.getToken();
    if (!token) return { success: false, error: 'Not authenticated with GitHub.' };
    const api  = new GitHubAPI(token);
    const user = await api.getUser();
    return { success: true, user };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('github:repos', async () => {
  try {
    const token = AuthManager.getToken();
    if (!token) return { success: false, error: 'Not authenticated with GitHub.' };
    const api   = new GitHubAPI(token);
    const repos = await api.getRepos();
    return { success: true, repos };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('github:count', async (_, owner, repo, ext) => {
  try {
    const token = AuthManager.getToken();
    const api   = new GitHubAPI(token);
    const count = await api.countFiles(owner, repo, ext || '.cpp');
    return { success: true, count };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

ipcMain.handle('github:refresh-count-all', () => {
  refreshCountEverywhere();
  return { success: true };
});

// ============================================================
// IPC HANDLERS — Folder and File Operations
// ============================================================
ipcMain.handle('folder:select', async () => {
  const parent = dashboardWindow || sidebarWindow;
  const result = await dialog.showOpenDialog(parent, {
    properties: ['openDirectory'],
    title:      'Select Your Coding Solutions Folder',
  });

  if (result.canceled || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const selectedPath = result.filePaths[0];
  store.addRecentFolder(selectedPath);
  return { canceled: false, path: selectedPath };
});

ipcMain.handle('folder:scan', async (_, folderPath) => {
  try {
    if (!fs.existsSync(folderPath)) {
      return { success: false, error: 'Folder does not exist.' };
    }

    const files = scanDirectoryFiles(folderPath);

    files.sort((a, b) => {
      const aIsCpp = a.extension === '.cpp';
      const bIsCpp = b.extension === '.cpp';
      if (aIsCpp && !bIsCpp) return -1;
      if (!aIsCpp && bIsCpp) return 1;
      return a.relativePath.localeCompare(b.relativePath);
    });

    return { success: true, files };
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ============================================================
// IPC HANDLERS — Git Operations
// ============================================================
ipcMain.handle('git:check', async (_, repoPath) => {
  try {
    return await GitOps.checkRepo(repoPath);
  } catch (err) {
    return { isRepo: false, error: err.message };
  }
});

ipcMain.handle('git:push', async (_, opts) => {
  try {
    const token = AuthManager.getToken();

    const onProgress = (msg) => {
      if (dashboardWindow && !dashboardWindow.isDestroyed()) {
        dashboardWindow.webContents.send('push:progress', msg);
      }
    };

    const result = await GitOps.pushFiles({ ...opts, token, onProgress });
    if (result && result.success && trackerManager) {
      const repoName = opts.repo ? `${opts.owner}/${opts.repo}` : '';
      const updatedState = trackerManager.recordPush({
        files:    opts.files || [],
        repoName,
        repoPath: opts.repoPath || '',
      });
      broadcastTrackerUpdated(updatedState);
    }
    return result;
  } catch (err) {
    return { success: false, error: err.message };
  }
});

// ============================================================
// IPC HANDLERS — DSA & GitHub Push Tracker
// ============================================================
function broadcastTrackerUpdated(state) {
  const payload = state || (trackerManager ? trackerManager.getTrackerState() : null);
  if (!payload) return;
  if (dashboardWindow && !dashboardWindow.isDestroyed()) {
    dashboardWindow.webContents.send('tracker:updated', payload);
  }
  if (sidebarWindow && !sidebarWindow.isDestroyed()) {
    sidebarWindow.webContents.send('tracker:updated', payload);
  }
}

ipcMain.handle('tracker:get', () => {
  return trackerManager ? trackerManager.getTrackerState() : null;
});

ipcMain.handle('tracker:sync-git', async (_, repoPath, repoName) => {
  if (!trackerManager) return { success: false, error: 'Tracker not initialized' };
  const result = await trackerManager.syncFromGit(repoPath, repoName);
  if (result && result.success) {
    broadcastTrackerUpdated(result.state);
  }
  return result;
});

// ============================================================
// IPC HANDLERS — Persistent Settings Store
// ============================================================
ipcMain.handle('store:get', (_, key, defaultVal) => store.get(key, defaultVal));
ipcMain.handle('store:set', (_, key, value)       => { store.set(key, value); });
ipcMain.handle('store:delete', (_, key)           => { store.delete(key); });
ipcMain.handle('store:getRecentFolders', ()       => store.getRecentFolders());

// ============================================================
// IPC HANDLERS — External Links
// ============================================================
ipcMain.handle('shell:url', (_, url) => shell.openExternal(url));

// ============================================================
// APP LIFECYCLE
// ============================================================
app.whenReady().then(() => {
  nativeTheme.themeSource = 'dark';

  AuthManager    = require('./src/auth');
  GitHubAPI      = require('./src/github-api');
  GitOps         = require('./src/git-ops');
  AppStore       = require('./src/app-store');
  StartupManager = require('./src/startup-manager');
  TrackerManager = require('./src/tracker-manager');

  store          = new AppStore();
  startupManager = new StartupManager(store);
  trackerManager = new TrackerManager(store);

  // Enable automatic startup by default on setup/first-run
  startupManager.initializeDefault();

  // On startup: open ONLY the compact floating widget attached to the right edge
  createSidebarWindow();
  createTray();
});

// Keep running in background when windows are hidden/closed
// NOTE: Electron does NOT pass an event object to this callback.
// Simply not calling app.quit() here is sufficient to keep the tray alive.
app.on('window-all-closed', () => {
  // Do nothing — tray keeps the app alive in the background
});

app.on('before-quit', () => {
  isQuitting = true;
});

app.on('activate', () => {
  if (!sidebarWindow || sidebarWindow.isDestroyed()) {
    createSidebarWindow();
  } else {
    sidebarWindow.show();
  }
});
