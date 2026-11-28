// ============================================================
// SRC/GIT-OPS.JS — Git Operations
// ============================================================
// Wraps simple-git to perform real Git operations on the local
// repository selected by the user.
//
// OPERATIONS:
//   checkRepo(path)   — verify a folder is a git repo and parse remote info
//   pushFiles(opts)   — stage selected files, commit, check conflicts, and push
//
// PUSH SAFETY:
//   1. Runs git reset first so only user-selected files are staged
//   2. Stages ONLY the files the user checked
//   3. Creates a commit with the user's message
//   4. Fetches remote to check for conflicts before pushing
//   5. Pushes to GitHub and reports real-time progress
//   6. Never overwrites or deletes unrelated repository files
// ============================================================

'use strict';

const simpleGit = require('simple-git');
const path      = require('path');

// ============================================================
// checkRepo — Verify a folder is a git repository
// Returns: { isRepo, branch, remote, remoteUrl, owner?, repo?, error? }
// ============================================================
async function checkRepo(repoPath) {
  try {
    const git = simpleGit(repoPath);
    const isRepo = await git.checkIsRepo();

    if (!isRepo) {
      return { isRepo: false };
    }

    // Get current branch name
    const status = await git.status();
    const branch = status.current || 'main';

    // Get remote information (usually 'origin')
    let remote    = 'origin';
    let remoteUrl = '';
    let owner     = '';
    let repo      = '';

    try {
      const remotes = await git.getRemotes(true);
      if (remotes.length > 0) {
        remote    = remotes[0].name;
        remoteUrl = remotes[0].refs.fetch || remotes[0].refs.push || '';

        // Parse owner and repo from GitHub URL
        // Example: https://github.com/ChaitanyaDvn/Dsa-Placement.git
        // or: git@github.com:ChaitanyaDvn/Dsa-Placement.git
        const match = remoteUrl.match(/github\.com[/:]([^/]+)\/([^/.]+)(?:\.git)?/i);
        if (match) {
          owner = match[1];
          repo  = match[2];
        }
      }
    } catch (_) {
      // Remote fetch failed — non-fatal
    }

    return {
      isRepo: true,
      branch,
      remote,
      remoteUrl,
      owner,
      repo,
    };
  } catch (err) {
    return { isRepo: false, error: err.message };
  }
}

// ============================================================
// pushFiles — Stage, commit, conflict-check, and push
//
// opts = {
//   repoPath:      string   — absolute path to local git repo
//   files:         string[] — relative file paths from repo root
//   commitMessage: string   — user's commit message
//   owner:         string   — GitHub repository owner
//   repo:          string   — GitHub repository name
//   token:         string?  — optional GitHub PAT for HTTPS push
//   onProgress:    function — callback(message: string)
// }
// ============================================================
async function pushFiles({ repoPath, files, commitMessage, owner, repo, token, onProgress }) {
  const progress = (msg) => {
    console.log('[GitOps]', msg);
    if (typeof onProgress === 'function') {
      try { onProgress(msg); } catch (_) {}
    }
  };

  try {
    // ── 1. Validate inputs ──────────────────────────────────
    if (!repoPath) {
      return { success: false, error: 'No local folder selected.' };
    }
    if (!files || files.length === 0) {
      return { success: false, error: 'No files selected to push.' };
    }
    if (!commitMessage || commitMessage.trim().length === 0) {
      return { success: false, error: 'Please enter a commit message.' };
    }

    const git = simpleGit(repoPath);

    // ── 2. Confirm repository ───────────────────────────────
    progress('Verifying local git repository...');
    const isRepo = await git.checkIsRepo();
    if (!isRepo) {
      return {
        success: false,
        error: `"${repoPath}" is not a git repository. Please initialize it with "git init" first.`,
      };
    }

    // ── 3. Branch detection ─────────────────────────────────
    const status = await git.status();
    const branch = status.current || 'main';
    progress(`Current branch: ${branch}`);

    // ── 4. Unstage any previous staged changes ──────────────
    // Ensures ONLY the files chosen by the user in this session are committed.
    try {
      await git.reset();
    } catch (_) {}

    // ── 5. Stage only selected files ────────────────────────
    progress(`Staging ${files.length} selected file(s)...`);
    for (const file of files) {
      const normalizedPath = file.replace(/\\/g, '/');
      await git.add(normalizedPath);
      progress(`  + ${normalizedPath}`);
    }

    // ── 6. Check staged status ──────────────────────────────
    const statusAfterAdd = await git.status();
    const stagedCount = statusAfterAdd.staged.length
      + statusAfterAdd.created.length
      + statusAfterAdd.modified.length;

    if (stagedCount === 0) {
      return {
        success: false,
        error: 'No changes detected in selected files. They may already be committed and up to date.',
      };
    }

    // ── 7. Commit changes ───────────────────────────────────
    progress('Creating Git commit...');
    const trimmedMessage = commitMessage.trim();
    await git.commit(trimmedMessage);
    progress(`Committed: "${trimmedMessage}"`);

    // ── 8. Determine remote target ──────────────────────────
    let remoteTarget = 'origin';
    if (token && token.trim().length > 0 && owner && repo) {
      // Authenticated push URL using the secure PAT
      remoteTarget = `https://oauth2:${token.trim()}@github.com/${owner}/${repo}.git`;
    } else {
      // Fallback to configured origin remote (uses Git Credential Manager)
      const remotes = await git.getRemotes(true);
      const origin = remotes.find(r => r.name === 'origin');
      if (origin) {
        remoteTarget = 'origin';
      } else if (owner && repo) {
        remoteTarget = `https://github.com/${owner}/${repo}.git`;
      }
    }

    // ── 9. Conflict Check ───────────────────────────────────
    progress('Checking remote for conflicts...');
    try {
      await git.fetch(remoteTarget, branch);
      const postFetchStatus = await git.status();
      if (postFetchStatus.behind > 0) {
        return {
          success: false,
          error: `Remote has ${postFetchStatus.behind} newer commit(s). Please pull latest changes first to prevent conflicts.`,
        };
      }
    } catch (fetchErr) {
      // If branch doesn't exist yet on remote, fetch might fail safely
      progress('Preparing branch push...');
    }

    // ── 10. Push to GitHub ──────────────────────────────────
    progress(`Pushing branch "${branch}" to GitHub...`);
    await git.push(remoteTarget, branch, ['-u']);
    progress('Push completed successfully!');

    return {
      success:        true,
      message:        `Successfully pushed ${files.length} file(s) to ${owner ? `${owner}/${repo}` : 'GitHub'} (${branch})`,
      filesCommitted: files.length,
    };

  } catch (err) {
    let friendlyError = err.message || 'Push failed due to an unknown error.';

    if (friendlyError.includes('non-fast-forward') || friendlyError.includes('fetch first') || friendlyError.includes('rejected')) {
      friendlyError = 'Push rejected by GitHub: remote contains commits you do not have locally. Run "git pull" first.';
    } else if (friendlyError.includes('Authentication failed') || friendlyError.includes('403') || friendlyError.includes('Invalid username or password')) {
      friendlyError = 'GitHub authentication failed. Please check or reconnect your GitHub account token.';
    } else if (friendlyError.includes('Could not resolve host') || friendlyError.includes('ENOTFOUND') || friendlyError.includes('ETIMEDOUT')) {
      friendlyError = 'Network error: could not connect to GitHub. Please check your internet connection.';
    } else if (friendlyError.includes('Repository not found') || friendlyError.includes('404')) {
      friendlyError = `Repository not found (${owner}/${repo}). Make sure the repo exists and you have write permissions.`;
    }

    console.error('[GitOps] Push error:', err.message);
    return { success: false, error: friendlyError };
  }
}

module.exports = { checkRepo, pushFiles };
