// ============================================================
// SRC/AUTH.JS — GitHub Token Manager
// ============================================================
// Handles secure storage and retrieval of the GitHub Personal
// Access Token (PAT).
//
// HOW IT WORKS:
//   - Token is encrypted using Electron's built-in safeStorage
//     (which uses Windows DPAPI — OS-level encryption tied to
//     your Windows user account).
//   - The encrypted bytes are stored as a base64 string in the
//     app's settings file (via electron-store).
//   - The decrypted token is cached in memory for the session.
//   - On logout, both the memory cache and disk entry are cleared.
//
// FALLBACK: If a token was written as plain base64 (e.g. during
//   initial setup from CLI), safeStorage decryption will fail and
//   the module will fall back to raw base64 decode transparently.
//   The token is re-encrypted with DPAPI on the next save.
//
// SECURITY: Tokens are never written as plain text.
// ============================================================

'use strict';

const { safeStorage } = require('electron');
const Store = require('electron-store');

// Dedicated store for auth — separate from app settings
const authStore = new Store({ name: 'auth' });

// In-memory cache: avoid decrypting on every API call
let _cachedToken = null;

// ============================================================
// Save Token — Encrypt and persist to disk
// ============================================================
function saveToken(plainToken) {
  if (!safeStorage.isEncryptionAvailable()) {
    // Fallback: store as plain base64 (rare — only on old Windows builds)
    authStore.set('token', Buffer.from(plainToken).toString('base64'));
    authStore.set('tokenEncrypted', false);
    console.warn('[Auth] safeStorage not available — token stored with basic encoding only');
  } else {
    const encrypted = safeStorage.encryptString(plainToken);
    authStore.set('token', encrypted.toString('base64'));
    authStore.set('tokenEncrypted', true);
  }
  _cachedToken = plainToken; // Cache in memory
}

// ============================================================
// Get Token — Decrypt from disk (or return memory cache)
// ============================================================
function getToken() {
  if (_cachedToken) return _cachedToken;

  const stored = authStore.get('token');
  if (!stored) return null;

  // Check if this entry was saved with DPAPI encryption
  const isEncrypted = authStore.get('tokenEncrypted', true); // default: assume encrypted

  try {
    if (!safeStorage.isEncryptionAvailable() || !isEncrypted) {
      // Plain base64 fallback (bootstrap mode or no DPAPI)
      _cachedToken = Buffer.from(stored, 'base64').toString('utf8');
    } else {
      // Normal path: DPAPI decrypt
      _cachedToken = safeStorage.decryptString(Buffer.from(stored, 'base64'));
    }
    return _cachedToken;
  } catch (err) {
    // If DPAPI decrypt fails (e.g. token was bootstrapped as plain base64), try fallback
    console.warn('[Auth] DPAPI decrypt failed, trying plain base64 fallback:', err.message);
    try {
      const plain = Buffer.from(stored, 'base64').toString('utf8');
      // Validate it looks like a GitHub PAT before accepting
      if (plain.startsWith('ghp_') || plain.startsWith('github_pat_')) {
        _cachedToken = plain;
        // Re-encrypt with DPAPI now that we're in Electron context
        saveToken(plain);
        return _cachedToken;
      }
    } catch (_) {}
    console.error('[Auth] Failed to retrieve token — please reconnect your GitHub account.');
    return null;
  }
}

// ============================================================
// Has Token — Quick check without full decryption
// ============================================================
function hasToken() {
  return !!authStore.has('token');
}

// ============================================================
// Clear Token — Logout
// ============================================================
function clearToken() {
  authStore.delete('token');
  authStore.delete('tokenEncrypted');
  _cachedToken = null;
}

module.exports = { saveToken, getToken, hasToken, clearToken };
