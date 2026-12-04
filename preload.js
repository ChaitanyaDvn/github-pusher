// ============================================================
// PRELOAD.JS — Secure IPC Bridge
// ============================================================

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {

  // ── Window & Widget Controls ──────────────────────────────
  openDashboard:          ()                => ipcRenderer.invoke('window:open-dashboard'),
  openQuickPush:          ()                => ipcRenderer.invoke('window:open-quick-push'),
  openSettings:           ()                => ipcRenderer.invoke('window:open-settings'),
  closeDashboard:         ()                => ipcRenderer.invoke('window:close-dashboard'),
  hideWidget:             ()                => ipcRenderer.invoke('widget:hide'),
  showWidget:             ()                => ipcRenderer.invoke('widget:show'),
  showWidgetContextMenu:  ()                => ipcRenderer.invoke('widget:context-menu'),
  dragWidgetVertical:     (deltaY)          => ipcRenderer.invoke('widget:drag-vertical', deltaY),
  setWidgetWidth:         (mode)            => ipcRenderer.invoke('widget:set-width', mode),
  quitApp:                ()                => ipcRenderer.invoke('app:quit'),

  // ── Windows Startup ───────────────────────────────────────
  getStartupSetting:      ()                => ipcRenderer.invoke('startup:get'),
  setStartupSetting:      (enabled)         => ipcRenderer.invoke('startup:set', enabled),

  // ── GitHub Authentication ──────────────────────────────────
  saveToken:              (token)           => ipcRenderer.invoke('auth:save', token),
  clearToken:             ()                => ipcRenderer.invoke('auth:clear'),
  hasToken:               ()                => ipcRenderer.invoke('auth:has'),

  // ── GitHub API ────────────────────────────────────────────
  getUser:                ()                => ipcRenderer.invoke('github:user'),
  getRepos:               ()                => ipcRenderer.invoke('github:repos'),
  countFiles:             (owner, repo, ext)=> ipcRenderer.invoke('github:count', owner, repo, ext),
  refreshCountAll:        ()                => ipcRenderer.invoke('github:refresh-count-all'),

  // ── Folder & File Operations ──────────────────────────────
  selectFolder:           ()                => ipcRenderer.invoke('folder:select'),
  scanFolder:             (folderPath)      => ipcRenderer.invoke('folder:scan', folderPath),

  // ── Git Operations ────────────────────────────────────────
  checkRepo:              (repoPath)        => ipcRenderer.invoke('git:check', repoPath),
  pushFiles:              (opts)            => ipcRenderer.invoke('git:push', opts),

  // ── DSA & Push Tracker ────────────────────────────────────
  getTracker:             ()                => ipcRenderer.invoke('tracker:get'),
  syncTrackerFromGit:     (repoPath, repo)  => ipcRenderer.invoke('tracker:sync-git', repoPath, repo),

  // ── Persistent Settings ───────────────────────────────────
  storeGet:               (key, def)        => ipcRenderer.invoke('store:get', key, def),
  storeSet:               (key, value)      => ipcRenderer.invoke('store:set', key, value),
  storeDelete:            (key)             => ipcRenderer.invoke('store:delete', key),
  getRecentFolders:       ()                => ipcRenderer.invoke('store:getRecentFolders'),

  // ── Shell ─────────────────────────────────────────────────
  openURL:                (url)             => ipcRenderer.invoke('shell:url', url),

  // ── Event Listeners (main -> renderer) ────────────────────
  onPushProgress: (callback) => {
    ipcRenderer.on('push:progress', (_, message) => callback(message));
  },

  onDashboardClosed: (callback) => {
    ipcRenderer.on('dashboard:closed', () => callback());
  },

  onStartupChanged: (callback) => {
    ipcRenderer.on('startup:changed', (_, val) => callback(val));
  },

  onFocusSection: (callback) => {
    ipcRenderer.on('dashboard:focus-section', (_, sec) => callback(sec));
  },

  onRefreshCountRequested: (callback) => {
    ipcRenderer.on('app:refresh-count', () => callback());
  },

  onTrackerUpdated: (callback) => {
    ipcRenderer.on('tracker:updated', (_, state) => callback(state));
  },

  removeAllListeners: (channel) => {
    ipcRenderer.removeAllListeners(channel);
  },
});
