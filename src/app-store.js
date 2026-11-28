// ============================================================
// SRC/APP-STORE.JS — Persistent Settings
// ============================================================
// Wraps electron-store to persist user preferences between
// app restarts. All settings are stored in a JSON file at:
//   %APPDATA%\github-pusher\settings.json  (Windows)
//
// STORED VALUES:
//   sidebarY            — vertical pixel coordinate of floating widget
//   selectedRepo        — { owner, name, fullName, defaultBranch }
//   selectedFolder      — string: last used local folder path
//   selectedFiles       — string[]: previously selected file paths
//   recentFolders       — string[]: previously used folders (up to 5)
//   questionExtension   — file extension to count (default: '.cpp')
//   autoLaunch          — boolean: start on Windows login
// ============================================================

'use strict';

const Store = require('electron-store');

class AppStore {
  constructor() {
    this._store = new Store({
      name: 'settings',

      // Default values for first launch
      defaults: {
        selectedRepo:       null,
        selectedFolder:     '',
        selectedFiles:      [],
        recentFolders:      [],
        questionExtension:  '.cpp',
        autoLaunch:         true,
      },
    });
  }

  // ── Core get/set/delete ────────────────────────────────────
  get(key, defaultVal) {
    return this._store.get(key, defaultVal);
  }

  set(key, value) {
    this._store.set(key, value);
  }

  delete(key) {
    this._store.delete(key);
  }

  has(key) {
    return this._store.has(key);
  }

  // ── Recent Folders — maintain a list of up to 5 ───────────
  addRecentFolder(folderPath) {
    if (!folderPath) return;
    let recent = this._store.get('recentFolders', []);

    // Remove duplicates and add new path at the front
    recent = [folderPath, ...recent.filter(f => f !== folderPath)];

    // Keep only the 5 most recent
    this._store.set('recentFolders', recent.slice(0, 5));
  }

  getRecentFolders() {
    return this._store.get('recentFolders', []);
  }
}

module.exports = AppStore;
