# 🏥 Smart Virtual Queue

**Eliminate physical waiting lines using QR-based virtual queuing — no app install required.**

A fully functional, privacy-first queue management system for hospitals, offices, OPD counters, admin desks, and print stations.

---

## 🚀 Quick Start

**Option A — Open directly (simplest):**
```
Just double-click index.html to open in your browser!
```

**Option B — Local dev server (recommended for notifications + QR):**
```bash
# Using Python
python -m http.server 8080

# Using Node.js
npx -y serve .

# Then open: http://localhost:8080
```

---

## 📄 Pages

| Page | URL | Description |
|---|---|---|
| 🏠 Home | `index.html` | QR codes for all counters, feature overview |
| 📱 Join | `join.html?counter=opd-1` | Join a queue by scanning/clicking |
| 📊 Status | `status.html?token=<id>&counter=<id>` | Live queue position tracker |
| 📺 Display | `display.html?counter=opd-1` | Public TV/monitor display board |
| 🔐 Admin | `admin.html` | Full admin dashboard |

---

## 🔐 Admin Login

| Field | Value |
|---|---|
| Email | `admin@svq.com` |
| Password | `admin123` |

---

## 🎮 Available Counters

| Counter ID | Name | Department |
|---|---|---|
| `opd-1` | OPD Counter | General OPD |
| `admin-1` | Admin Counter | Administration |
| `print-1` | Print Station | Documents & Printing |

---

## ✨ Features

- **QR Code Join** — Each counter has a unique QR. Scan → enter name → get token instantly.
- **Real-Time Updates** — Uses `localStorage` + `BroadcastChannel` for cross-tab sync.
- **Smart Notifications** — Sound alerts + browser notifications when turn approaches.
- **Auto-Skip** — If user doesn't confirm "I'm Here" within 30s → auto-skip.
- **I'm Here Button** — Presence confirmation tap system instead of BLE proximity.
- **Admin Dashboard** — Call next, mark no-show, pause/resume, view stats, QR management.
- **Dark/Light Mode** — Persistent theme toggle on every page.
- **Privacy First** — Only first name + temporary token stored. No PII, no tracking.
- **Mobile First** — Fully responsive from 320px to 4K TV displays.

---

## 🎨 Design System

| Token | Value |
|---|---|
| Primary | `#6C63FF` (Electric Violet) |
| Secondary | `#00D4AA` (Aqua Teal) |
| Heading Font | Outfit (Google Fonts) |
| Body Font | Inter (Google Fonts) |
| Dark BG | `#0D0D1A` |
| Light BG | `#F0F4FF` |

---

## 🧪 Demo Data

To populate queues with test data, open `index.html` in browser, open DevTools console (`F12`), and paste:

```javascript
// Paste contents of js/seed-demo.js
```

Or add `<script src="js/seed-demo.js"></script>` temporarily to any page.

---

## 🏗 Project Structure

```
smart-virtual-queue/
├── index.html          — Landing page with QR codes
├── join.html           — Join queue flow
├── status.html         — User's live status + I'm Here
├── display.html        — Public display board (TV/monitor)
├── admin.html          — Admin login + dashboard
├── css/
│   └── styles.css      — Full design system
├── js/
│   ├── app.js          — Shared data layer + queue logic
│   └── seed-demo.js    — Demo data seeder
├── sw.js               — Service Worker (offline + push)
└── README.md           — This file
```

---

## 🔧 Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Vanilla HTML5 + CSS3 + JavaScript |
| Real-time | `localStorage` + `BroadcastChannel` API |
| QR Codes | `qrcode-generator` (CDN) |
| Notifications | Web Notifications API + Web Audio API |
| Offline | Service Worker + Cache API |
| Fonts | Google Fonts (Outfit + Inter) |

> **No build step required.** Works directly in the browser. Firebase/Socket.io can be plugged in by replacing the `QueueManager` class in `js/app.js`.

---

## 🔄 Upgrading to Firebase

To replace localStorage with Firebase Realtime Database:
1. Add Firebase CDN scripts
2. In `js/app.js`, replace `this._load()` / `this._save()` calls with Firebase `ref.get()` / `ref.set()`
3. Replace `BroadcastChannel` with Firebase `onValue()` for real-time listeners

---

## 📱 Display Tips

- **Public Display Screen** → Open `display.html?counter=opd-1` on a TV browser, double-click for fullscreen.
- **Multiple Tabs** → Open admin, status, and display in separate tabs — they all sync in real time via BroadcastChannel.
- **Mobile** → Join flow is fully mobile-optimized for phone scanning.
