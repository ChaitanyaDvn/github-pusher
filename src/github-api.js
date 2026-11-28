// ============================================================
// SRC/GITHUB-API.JS — GitHub API Wrapper
// ============================================================
// Wraps @octokit/rest to provide clean, purpose-built methods
// for the operations this app needs:
//
//   getUser()           — fetch authenticated user profile
//   getRepos()          — list all user repositories
//   countFiles()        — count files by extension in a repo
//
// All methods return plain JavaScript objects (not Octokit
// response objects) so the renderer can receive them via IPC.
//
// AUTHENTICATION: Uses a GitHub Personal Access Token (PAT)
// passed in the constructor. If no token is provided, public
// repo operations (like countFiles) still work unauthenticated.
// ============================================================

'use strict';

const { Octokit } = require('@octokit/rest');

class GitHubAPI {
  // ──────────────────────────────────────────────────────────
  // Constructor — initialize Octokit with or without PAT
  // ──────────────────────────────────────────────────────────
  constructor(token) {
    const options = {
      userAgent: 'github-pusher-desktop/1.0.0',
    };
    if (token && typeof token === 'string' && token.trim().length > 0) {
      options.auth = token.trim();
    }
    this._octokit = new Octokit(options);
  }

  // ──────────────────────────────────────────────────────────
  // getUser — Fetch the authenticated user's profile
  // Returns: { login, name, avatar_url, public_repos, html_url }
  // ──────────────────────────────────────────────────────────
  async getUser() {
    const { data } = await this._octokit.rest.users.getAuthenticated();
    return {
      login:        data.login,
      name:         data.name || data.login,
      avatar_url:   data.avatar_url,
      public_repos: data.public_repos,
      html_url:     data.html_url,
    };
  }

  // ──────────────────────────────────────────────────────────
  // getRepos — List all repositories for the authenticated user
  // Returns: Array of { owner, name, fullName, private, description, url }
  // Fetches up to 300 repos across multiple pages.
  // ──────────────────────────────────────────────────────────
  async getRepos() {
    const repos = [];
    let page = 1;

    while (true) {
      const { data } = await this._octokit.rest.repos.listForAuthenticatedUser({
        per_page: 100,
        page,
        sort:      'updated',
        direction: 'desc',
      });

      if (data.length === 0) break;

      for (const r of data) {
        repos.push({
          owner:         r.owner.login,
          name:          r.name,
          fullName:      r.full_name,
          private:       r.private,
          description:   r.description || '',
          url:           r.html_url,
          defaultBranch: r.default_branch || 'main',
        });
      }

      if (data.length < 100) break; // Last page
      page++;
    }

    return repos;
  }

  // ──────────────────────────────────────────────────────────
  // countFiles — Count files with a given extension in a repo
  // Uses the Git Trees API (recursive) for a full, accurate count.
  // This counts actual uploaded question files rather than Git
  // commits and avoids counting duplicate questions.
  //
  // Returns: number (count of unique matching files)
  // ──────────────────────────────────────────────────────────
  async countFiles(owner, repo, extension = '.cpp') {
    try {
      // Get the full recursive tree of the default branch (HEAD)
      const { data } = await this._octokit.rest.git.getTree({
        owner,
        repo,
        tree_sha:  'HEAD',
        recursive: '1',    // '1' = include all subdirectories
      });

      if (!data || !data.tree) {
        return 0;
      }

      const targetExt = extension.toLowerCase();

      // Count only 'blob' (file) entries that end with target extension
      const matchingFiles = data.tree.filter(item => {
        if (item.type !== 'blob' || !item.path) return false;
        return item.path.toLowerCase().endsWith(targetExt);
      });

      return matchingFiles.length;
    } catch (err) {
      // If the repo is empty or git tree is not found, return 0
      if (err.status === 409 || err.status === 404) {
        return 0;
      }
      throw err;
    }
  }
}

module.exports = GitHubAPI;
