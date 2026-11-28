// ============================================================
// SRC/STARTUP-MANAGER.JS — Windows Automatic Startup Manager
// ============================================================
// Uses Electron's built-in Windows startup integration:
//   app.setLoginItemSettings()
//
// DESIGN:
//   - Single startup mechanism (no VBScript, no watchdogs, no extra processes)
//   - Safely wraps paths in double quotes to prevent spaces from breaking execution
//   - Handles both development (unpacked) and production (packaged) modes
//   - Cleans up legacy VBScript startup entries safely
// ============================================================

'use strict';

const fs = require('fs');
const path = require('path');
const { app } = require('electron');

class StartupManager {
  constructor(store) {
    this.store = store;

    // Legacy VBScript path to remove if found
    this.legacyVbsPath = path.join(
      process.env.APPDATA || '',
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Startup',
      'GitHubPusher.vbs'
    );

    // Clean up any stale legacy VBScript startup file
    this.cleanLegacyEntries();
  }

  // ──────────────────────────────────────────────────────────
  // cleanLegacyEntries — Removes obsolete startup files
  // ──────────────────────────────────────────────────────────
  cleanLegacyEntries() {
    try {
      if (fs.existsSync(this.legacyVbsPath)) {
        fs.unlinkSync(this.legacyVbsPath);
        console.log('[StartupManager] Removed legacy VBScript startup file.');
      }
    } catch (err) {
      console.warn('[StartupManager] Could not delete legacy VBScript:', err.message);
    }
  }

  // ──────────────────────────────────────────────────────────
  // getLoginConfig — Generates safe arguments for setLoginItemSettings
  // Note: Electron documentation for Windows states:
  // "Take care to wrap paths in quotes."
  // ──────────────────────────────────────────────────────────
  getLoginConfig(openAtLogin) {
    const isPackaged = app.isPackaged;
    const execPath = process.execPath;
    const appPath = app.getAppPath();

    if (!isPackaged) {
      // In development: electron.exe requires the app directory as an argument.
      // Both the executable path and app path are wrapped in quotes for spaces.
      return {
        openAtLogin: !!openAtLogin,
        path: `"${execPath}"`,
        args: [`"${appPath}"`],
      };
    }

    // In packaged app: process.execPath is the application executable.
    return {
      openAtLogin: !!openAtLogin,
      path: `"${execPath}"`,
      args: [],
    };
  }

  // ──────────────────────────────────────────────────────────
  // isEnabled — Returns whether startup launch is active
  // ──────────────────────────────────────────────────────────
  isEnabled() {
    try {
      const config = this.getLoginConfig(false);
      const settings = app.getLoginItemSettings({
        path: config.path,
        args: config.args,
      });
      return settings.openAtLogin;
    } catch (_) {
      return this.store.get('autoLaunch', true);
    }
  }

  // ──────────────────────────────────────────────────────────
  // enable — Registers the app to start on Windows login
  // ──────────────────────────────────────────────────────────
  enable() {
    try {
      this.cleanLegacyEntries();
      const config = this.getLoginConfig(true);
      app.setLoginItemSettings(config);
      this.store.set('autoLaunch', true);
      console.log('[StartupManager] Enabled automatic startup via app.setLoginItemSettings()');
      return { success: true };
    } catch (err) {
      console.error('[StartupManager] Failed to enable startup:', err.message);
      return { success: false, error: err.message };
    }
  }

  // ──────────────────────────────────────────────────────────
  // disable — Unregisters automatic startup
  // ──────────────────────────────────────────────────────────
  disable() {
    try {
      this.cleanLegacyEntries();
      const config = this.getLoginConfig(false);
      app.setLoginItemSettings(config);
      this.store.set('autoLaunch', false);
      console.log('[StartupManager] Disabled automatic startup.');
      return { success: true };
    } catch (err) {
      console.error('[StartupManager] Failed to disable startup:', err.message);
      return { success: false, error: err.message };
    }
  }

  // ──────────────────────────────────────────────────────────
  // initializeDefault — Synchronizes startup setting on app launch
  // ──────────────────────────────────────────────────────────
  initializeDefault() {
    this.cleanLegacyEntries();
    const shouldBeEnabled = this.store.get('autoLaunch', true);
    if (shouldBeEnabled) {
      this.enable();
    } else {
      this.disable();
    }
  }
}

module.exports = StartupManager;
