# 🚀 GitHub Pusher — Floating Desktop Widget & System Tray Manager

A lightweight, always-visible Windows floating desktop application built with **Electron** and **Node.js** designed to make selecting and pushing DSA problem solutions to GitHub seamless and effortless.

---

## 🌟 Floating Desktop Widget & System Tray Architecture

### 1. Right-Edge Floating Desktop Widget
- **Right Screen Edge Dock**: Positioned along the **right edge** of your Windows desktop with smooth vertical edge dragging.
- **Always-on-top**: Pinned above your coding windows (VS Code, browser, terminal) so it is always accessible.
- **Zero Taskbar Clutter**: Runs with `skipTaskbar: true` — does not create an entry in your Windows taskbar.
- **Widget Visual Elements**:
  - **GitHub logo** at the top
  - Small **close (×) button** to hide the widget without terminating the app
  - **Total DSA questions pushed** counter
  - Small **DSA** label
  - **Upward arrow push button (↑)** at the bottom

### 2. Widget Interactions
- **Single-Click**: Opens a quick-access panel showing current repository, question count, and quick push actions.
- **Double-Click**: Expands into the complete GitHub Push Manager dashboard.
- **Upward Arrow (↑)**: Immediately opens the quick push interface with your repository, folder, and file checklist.
- **Close (×) Button**: Hides the widget to the background (accessible anytime via System Tray).
- **Right-Click Context Menu**:
  1. Open Dashboard
  2. Quick Push
  3. Refresh Question Count
  4. Settings
  5. Hide Widget
  6. Exit Application

### 3. Windows System Tray Integration
Right-clicking the GitHub tray icon displays:
1. **Show Floating Widget** (or Hide Floating Widget)
2. **Open GitHub Dashboard**
3. **Quick Push**
4. **Refresh GitHub Count**
5. **Settings**
6. **Launch at Windows Startup** (toggle checkbox)
7. **Exit Application**

### 4. Background & Single-Instance Reliability
- **Single-Instance Guard**: Prevents duplicate processes from launching. Launching a second copy restores the existing widget.
- **Background Persistence**: Closing the dashboard with `X` or minimizing it keeps the floating widget and system tray active.
- **Windows Startup**: Automatically launches directly into the compact floating widget on Windows login without any black console windows.

---

## 📁 Project Architecture & Clean File Structure

```
c:\Users\cmrdh\Desktop\Projects\github pusher\
├── main.js                  # Electron main process (single-instance, right-edge widget, tray, IPC)
├── preload.js               # Secure IPC bridge (context-isolated window.api)
├── package.json             # App metadata & dependencies
├── run.bat                  # One-click Windows launch script
├── README.md                # Full documentation & setup guide
│
├── src/                     # Modular backend services
│   ├── auth.js              # Token encryption & storage using Windows DPAPI safeStorage
│   ├── github-api.js        # Octokit client for profile, repo list, and file counting
│   ├── git-ops.js           # Real Git operations (soft-reset, selective staging, conflict check, push)
│   ├── app-store.js         # Persistent store (last repo, recent folders, widget coordinates)
│   └── startup-manager.js   # Windows Startup manager (silent VBScript runner + login items)
│
└── renderer/                # User interface
    ├── sidebar.html         # Right-edge widget markup with quick-access flyout
    ├── sidebar.css          # Glassmorphism dark theme styling & animations
    ├── sidebar.js           # Single/double click logic, vertical drag, context menu trigger
    ├── dashboard.html       # Full expanded dashboard markup
    ├── dashboard.css        # Modern GitHub dark theme styling
    └── dashboard.js         # Dashboard state management, file picker, push controller
```

---

## ⚡ How to Run

Double-click the batch launcher:
```cmd
run.bat
```
Or start via terminal:
```bash
cd "c:\Users\cmrdh\Desktop\Projects\github pusher"
npm start
```
