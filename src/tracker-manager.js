// ============================================================
// SRC/TRACKER-MANAGER.JS — Daily DSA & GitHub Push Tracker
// ============================================================
// Tracks daily GitHub pushes, 2-per-day DSA quota, missed days,
// active streak, and full timeline in persistent AppStore.
// ============================================================

'use strict';

const path      = require('path');
const simpleGit = require('simple-git');

const START_DATE  = '2026-11-04';
const DAILY_LIMIT = 2;

// Seeded historical timeline (2026-11-04 to 2026-12-03)
const SEED_DAYS = {
  '2026-11-04': { status: 'pushed', dsaFiles: ['Bubble sort.cpp', 'Quick sort.cpp'], projectPushes: [] },
  '2026-11-05': { status: 'pushed', dsaFiles: ['Count number of odd digit.cpp', 'LargestSum.cpp'], projectPushes: [] },
  '2026-11-06': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-07': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-08': { status: 'pushed', dsaFiles: ['Leaders in a array.cpp', 'GCD of 2 numbers.cpp'], projectPushes: [] },
  '2026-11-09': { status: 'pushed', dsaFiles: ['1614. Maximum Nesting Depth of the Parentheses.cpp', '1021. Remove Outermost Parentheses.cpp'], projectPushes: [] },
  '2026-11-10': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-11': { status: 'pushed', dsaFiles: ['704. Binary Search.cpp'], projectPushes: [] },
  '2026-11-12': { status: 'pushed', dsaFiles: ['Lower Bound.cpp', 'Upper Bound.cpp'], projectPushes: [] },
  '2026-11-13': { status: 'pushed', dsaFiles: ['Floor and Ceil in Sorted Array.cpp', '34. Find First and Last Position of Element in Sorted Array.cpp'], projectPushes: [] },
  '2026-11-14': { status: 'pushed', dsaFiles: ['1781. Sum of Beauty of All Substrings.cpp', 'Count Substrings (Brute Force).cpp'], projectPushes: [] },
  '2026-11-15': { status: 'pushed', dsaFiles: ['128. Longest Consecutive Sequence.cpp'], projectPushes: [] },
  '2026-11-16': { status: 'pushed', dsaFiles: ['560. Subarray Sum Equals K (Optimized).cpp', '560. Subarray Sum Equals K (Brute Force).cpp'], projectPushes: [] },
  '2026-11-17': { status: 'pushed', dsaFiles: ['27. Remove Element.cpp', '66. Plus One.cpp'], projectPushes: [] },
  '2026-11-18': { status: 'pushed', dsaFiles: ['Merge sort.cpp', '344. Reverse String (Two Pointer).cpp'], projectPushes: [] },
  '2026-11-19': { status: 'pushed', dsaFiles: ['344. Reverse String (Recursion).cpp', '509. Fibonacci Number.cpp', '509. Fibonacci Number (Iterative).cpp'], projectPushes: [] },
  '2026-11-20': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-21': { status: 'pushed', dsaFiles: ['Factorial of a Number (Recursion).cpp'], projectPushes: [] },
  '2026-11-22': { status: 'pushed', dsaFiles: ['88. Merge Sorted Array.cpp', '152. Maximum Product Subarray (Brute Force).cpp'], projectPushes: [] },
  '2026-11-23': { status: 'pushed', dsaFiles: ['414. Third Maximum Number.cpp', '819. Most Common Word.cpp'], projectPushes: [] },
  '2026-11-24': { status: 'pushed', dsaFiles: ['152. Maximum Product Subarray (Optimized).cpp', '217. Contains Duplicate.cpp'], projectPushes: [] },
  '2026-11-25': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-26': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-27': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-28': { status: 'pushed', dsaFiles: [], projectPushes: ['github-pusher (Initial commit)'] },
  '2026-11-29': { status: 'missed', dsaFiles: [], projectPushes: [] },
  '2026-11-30': { status: 'pushed', dsaFiles: ['33. Search in Rotated Sorted Array.cpp', '81. Search in Rotated Sorted Array II.cpp'], projectPushes: ['RedOps (scratch/clean_app.js)', 'Sentinel AI (scratch/clean_sentinel.js)'] },
  '2026-12-01': { status: 'pushed', dsaFiles: ['540. Single Element in a Sorted Array.cpp', '153. Find Minimum in Rotated Sorted Array.cpp'], projectPushes: [] },
  '2026-12-02': { status: 'pushed', dsaFiles: ['69. Sqrt(x) (Optimized).cpp', '69. Sqrt(x) (Brute Force).cpp'], projectPushes: [] },
  '2026-12-03': { status: 'pushed', dsaFiles: ['1283. Find the Smallest Divisor Given a Threshold.cpp', '1482. Minimum Number of Days to Make m Bouquets.cpp'], projectPushes: [] },
};

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(dateStr, delta) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return getLocalDateKey(dt);
}

class TrackerManager {
  constructor(store) {
    this._store = store;
    this._ensureInitialized();
  }

  _ensureInitialized() {
    const existing = this._store.get('dsaTracker', null);
    if (!existing || !existing.days) {
      this._store.set('dsaTracker', {
        startDate:  START_DATE,
        dailyLimit: DAILY_LIMIT,
        days:       JSON.parse(JSON.stringify(SEED_DAYS)),
      });
    }
    this._backfillMissedDays();
  }

  _backfillMissedDays() {
    const data = this._store.get('dsaTracker');
    const todayKey = getLocalDateKey();
    let cursor = data.startDate || START_DATE;
    let changed = false;

    while (cursor < todayKey) {
      if (!data.days[cursor]) {
        data.days[cursor] = { status: 'missed', dsaFiles: [], projectPushes: [] };
        changed = true;
      }
      cursor = addDays(cursor, 1);
    }

    if (!data.days[todayKey]) {
      data.days[todayKey] = { status: 'pending', dsaFiles: [], projectPushes: [] };
      changed = true;
    }

    if (changed) {
      this._store.set('dsaTracker', data);
    }
    return data;
  }

  getTrackerState() {
    const data = this._backfillMissedDays();
    const todayKey = getLocalDateKey();
    const dates = Object.keys(data.days).sort();

    let daysPushed = 0;
    let missedDaysCount = 0;
    let totalDsaFiles = 0;
    const missedDays = [];
    const timeline = [];

    for (const date of dates) {
      const entry = data.days[date];
      const dsaCount = (entry.dsaFiles || []).length;
      const projCount = (entry.projectPushes || []).length;

      totalDsaFiles += dsaCount;
      if (entry.status === 'pushed') {
        daysPushed++;
      } else if (entry.status === 'missed') {
        missedDaysCount++;
        missedDays.push({ date });
      }

      timeline.push({
        date,
        status:        entry.status,
        dsaFiles:      entry.dsaFiles || [],
        projectPushes: entry.projectPushes || [],
        dsaCount,
        projectCount:  projCount,
      });
    }

    // Current streak: consecutive pushed days ending today (or yesterday if today is pending)
    let currentStreak = 0;
    let checkDate = todayKey;
    if (data.days[todayKey] && data.days[todayKey].status === 'pending') {
      checkDate = addDays(todayKey, -1);
    }
    while (data.days[checkDate] && data.days[checkDate].status === 'pushed') {
      currentStreak++;
      checkDate = addDays(checkDate, -1);
    }

    const todayEntry = data.days[todayKey] || { status: 'pending', dsaFiles: [], projectPushes: [] };

    return {
      summary: {
        startDate:         data.startDate || START_DATE,
        dailyLimit:        data.dailyLimit || DAILY_LIMIT,
        totalCalendarDays: dates.length,
        daysPushed,
        missedDaysCount,
        totalDsaFiles,
        currentStreak,
        todayKey,
        todayDsaCount:     (todayEntry.dsaFiles || []).length,
        todayProjectCount: (todayEntry.projectPushes || []).length,
        todayStatus:       todayEntry.status,
      },
      timeline:   timeline.reverse(),   // Newest first
      missedDays: missedDays.reverse(), // Newest first
    };
  }

  recordPush({ files = [], repoName = '', repoPath = '' }) {
    const data = this._backfillMissedDays();
    const todayKey = getLocalDateKey();

    if (!data.days[todayKey]) {
      data.days[todayKey] = { status: 'pending', dsaFiles: [], projectPushes: [] };
    }

    const entry = data.days[todayKey];
    const isDsaTarget = /dsa/i.test(repoName) || /dsa/i.test(repoPath);

    for (const file of files) {
      const baseName = path.basename(file);
      if (isDsaTarget) {
        if (!entry.dsaFiles.includes(baseName)) {
          entry.dsaFiles.push(baseName);
        }
      } else {
        const label = repoName ? `${repoName} (${baseName})` : baseName;
        if (!entry.projectPushes.includes(label)) {
          entry.projectPushes.push(label);
        }
      }
    }

    if (entry.dsaFiles.length > 0 || entry.projectPushes.length > 0) {
      entry.status = 'pushed';
    }

    this._store.set('dsaTracker', data);
    return this.getTrackerState();
  }

  async syncFromGit(repoPath, repoName = '') {
    if (!repoPath) return { success: false, error: 'No local folder selected.' };

    try {
      const git = simpleGit(repoPath);
      const isRepo = await git.checkIsRepo();
      if (!isRepo) return { success: false, error: 'Selected folder is not a Git repository.' };

      const rawLog = await git.raw([
        'log',
        '--since=2026-11-04',
        '--name-only',
        '--date=short',
        '--pretty=format:__COMMIT__%ad',
      ]);

      const data = this._backfillMissedDays();
      const isDsaTarget = /dsa/i.test(repoName) || /dsa/i.test(repoPath);
      let currentDate = null;
      let addedCount = 0;

      for (const rawLine of rawLog.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;

        if (line.startsWith('__COMMIT__')) {
          currentDate = line.slice('__COMMIT__'.length).trim();
          if (currentDate >= (data.startDate || START_DATE)) {
            if (!data.days[currentDate]) {
              data.days[currentDate] = { status: 'pending', dsaFiles: [], projectPushes: [] };
            }
          } else {
            currentDate = null;
          }
        } else if (currentDate) {
          const baseName = path.basename(line);
          const entry = data.days[currentDate];
          if (isDsaTarget) {
            if (!entry.dsaFiles.includes(baseName)) {
              entry.dsaFiles.push(baseName);
              addedCount++;
            }
          } else {
            const label = repoName ? `${repoName} (${baseName})` : baseName;
            if (!entry.projectPushes.includes(label)) {
              entry.projectPushes.push(label);
              addedCount++;
            }
          }
          entry.status = 'pushed';
        }
      }

      this._store.set('dsaTracker', data);
      return {
        success: true,
        addedCount,
        state: this.getTrackerState(),
      };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
}

module.exports = TrackerManager;
