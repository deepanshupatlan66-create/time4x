/**
 * Smart Virtual Queue — Shared Data Layer (app.js)
 * ─────────────────────────────────────────────────
 * Uses localStorage for persistence + BroadcastChannel for
 * real-time cross-tab sync (simulates WebSocket/Firebase).
 *
 * DATA SCHEMA:
 * ─────────────
 * localStorage['svq_queues'] = {
 *   [counterId]: {
 *     id:             string,
 *     name:           string,
 *     department:     string,
 *     icon:           string,
 *     status:         'active' | 'paused' | 'closed',
 *     currentServing: number,   // token number now serving
 *     nextToken:      number,   // next token to assign
 *     avgWaitMinutes: number,
 *     servedCount:    number,
 *     skippedCount:   number,
 *     entries:        Entry[]
 *   }
 * }
 *
 * Entry: {
 *   id:          string  (UUID),
 *   name:        string  (first name only),
 *   token:       number,
 *   joinTime:    number  (ms timestamp),
 *   status:      'waiting' | 'serving' | 'served' | 'skipped',
 *   serveTime:   number | null,
 *   deadline:    number | null  (auto-skip deadline, ms timestamp),
 * }
 */

'use strict';

// ─── Constants ───────────────────────────────────────────
const SVQ_KEY      = 'svq_queues';
const SVQ_CHANNEL  = 'svq_realtime';
const SKIP_TIMEOUT = 30; // seconds before auto-skip
const AUTO_SKIP_INTERVAL = 1000; // check every second

// ─── Default Counter Config ───────────────────────────────
const DEFAULT_COUNTERS = [
  {
    id: 'opd-1',
    name: 'OPD Counter',
    department: 'General OPD',
    icon: '🏥',
    status: 'active',
    currentServing: 0,
    nextToken: 1,
    avgWaitMinutes: 5,
    servedCount: 0,
    skippedCount: 0,
    entries: []
  },
  {
    id: 'admin-1',
    name: 'Admin Counter',
    department: 'Administration',
    icon: '🏢',
    status: 'active',
    currentServing: 0,
    nextToken: 1,
    avgWaitMinutes: 4,
    servedCount: 0,
    skippedCount: 0,
    entries: []
  },
  {
    id: 'print-1',
    name: 'Print Station',
    department: 'Documents & Printing',
    icon: '🖨️',
    status: 'active',
    currentServing: 0,
    nextToken: 1,
    avgWaitMinutes: 3,
    servedCount: 0,
    skippedCount: 0,
    entries: []
  }
];

// ─── Queue Manager Class ──────────────────────────────────
class QueueManager {
  constructor() {
    /** @type {BroadcastChannel|null} */
    this.channel    = null;
    this._listeners = [];
    this._skipTimer = null;

    // Init BroadcastChannel (cross-tab real-time sync)
    try {
      this.channel = new BroadcastChannel(SVQ_CHANNEL);
      this.channel.onmessage = (e) => this._notifyListeners(e.data);
    } catch (err) {
      console.warn('[SVQ] BroadcastChannel not supported — single-tab only.');
    }

    // Initialize storage with defaults if empty
    this._initStorage();

    // Start auto-skip watcher
    this._startAutoSkipWatcher();
  }

  // ── Storage Init ──────────────────────────────────────
  _initStorage() {
    if (!localStorage.getItem(SVQ_KEY)) {
      const counters = {};
      DEFAULT_COUNTERS.forEach(c => { counters[c.id] = { ...c }; });
      this._save(counters);
    }
  }

  _load() {
    try {
      return JSON.parse(localStorage.getItem(SVQ_KEY)) || {};
    } catch { return {}; }
  }

  _save(data) {
    localStorage.setItem(SVQ_KEY, JSON.stringify(data));
  }

  // ── Broadcast ─────────────────────────────────────────
  _broadcast(event, payload = {}) {
    const msg = { event, payload, ts: Date.now() };
    if (this.channel) this.channel.postMessage(msg);
    this._notifyListeners(msg);
  }

  _notifyListeners(msg) {
    this._listeners.forEach(fn => {
      try { fn(msg); } catch (e) { console.error('[SVQ] Listener error:', e); }
    });
  }

  /**
   * Subscribe to queue changes.
   * @param {Function} callback - Called with { event, payload, ts }
   * @returns {Function} Unsubscribe function
   */
  subscribe(callback) {
    this._listeners.push(callback);
    return () => {
      this._listeners = this._listeners.filter(fn => fn !== callback);
    };
  }

  // ── Queue Reads ───────────────────────────────────────

  /** Get all counters as an object map */
  getQueues() { return this._load(); }

  /** Get a single counter by ID */
  getQueue(counterId) {
    const q = this._load();
    return q[counterId] || null;
  }

  /** Get waiting entries for a counter (sorted by token) */
  getWaitingEntries(counterId) {
    const counter = this.getQueue(counterId);
    if (!counter) return [];
    return counter.entries
      .filter(e => e.status === 'waiting' || e.status === 'serving')
      .sort((a, b) => a.token - b.token);
  }

  /** Get stats for a counter */
  getStats(counterId) {
    const counter = this.getQueue(counterId);
    if (!counter) return null;
    const waiting  = counter.entries.filter(e => e.status === 'waiting').length;
    const serving  = counter.entries.filter(e => e.status === 'serving').length;
    const served   = counter.entries.filter(e => e.status === 'served').length;
    const skipped  = counter.entries.filter(e => e.status === 'skipped').length;
    const noShowRate = (served + skipped) > 0
      ? Math.round((skipped / (served + skipped)) * 100) : 0;
    return {
      waiting,
      serving,
      served,
      skipped,
      noShowRate,
      avgWait: counter.avgWaitMinutes,
      currentServing: counter.currentServing,
      status: counter.status
    };
  }

  // ── Queue Writes ──────────────────────────────────────

  /**
   * Join a queue.
   * @param {string} counterId
   * @param {string} name - First name only
   * @returns {{ entry: Entry, position: number, etaMinutes: number }|null}
   */
  joinQueue(counterId, name) {
    const queues = this._load();
    const counter = queues[counterId];
    if (!counter) return null;
    if (counter.status !== 'active') return null;

    const entry = {
      id:        this._uuid(),
      name:      name.trim().split(' ')[0], // first name only
      token:     counter.nextToken,
      joinTime:  Date.now(),
      status:    'waiting',
      serveTime: null,
      deadline:  null
    };

    counter.entries.push(entry);
    counter.nextToken++;

    // Recalculate avg wait
    const waitingCount = counter.entries.filter(e => e.status === 'waiting').length;
    counter.avgWaitMinutes = Math.max(2, Math.round(waitingCount * 3 + Math.random()));

    queues[counterId] = counter;
    this._save(queues);

    const position  = counter.entries.filter(e =>
      (e.status === 'waiting' || e.status === 'serving') && e.token <= entry.token
    ).length;
    const etaMinutes = Math.max(1, (position - 1) * counter.avgWaitMinutes);

    this._broadcast('queue_joined', {
      counterId,
      entry,
      position,
      etaMinutes,
      queueLength: waitingCount
    });

    // Store session token in sessionStorage for this user
    this._saveSession(entry.id, counterId, entry.token);

    return { entry, position, etaMinutes };
  }

  /**
   * Admin: call the next person in queue.
   * @param {string} counterId
   * @returns {Entry|null} - The newly serving entry
   */
  callNext(counterId) {
    const queues = this._load();
    const counter = queues[counterId];
    if (!counter) return null;

    // Mark current serving as served
    const currentServingEntry = counter.entries.find(e => e.status === 'serving');
    if (currentServingEntry) {
      currentServingEntry.status    = 'served';
      currentServingEntry.serveTime = Date.now();
      counter.servedCount++;
      this._updateAvgWait(counter, currentServingEntry);
    }

    // Get next waiting entry
    const nextEntry = counter.entries
      .filter(e => e.status === 'waiting')
      .sort((a, b) => a.token - b.token)[0];

    if (!nextEntry) {
      counter.currentServing = 0;
      queues[counterId] = counter;
      this._save(queues);
      this._broadcast('queue_empty', { counterId });
      return null;
    }

    // Set deadline for auto-skip
    nextEntry.status   = 'serving';
    nextEntry.deadline = Date.now() + SKIP_TIMEOUT * 1000;
    counter.currentServing = nextEntry.token;

    queues[counterId] = counter;
    this._save(queues);
    this._broadcast('next_called', { counterId, entry: nextEntry, currentServing: nextEntry.token });

    return nextEntry;
  }

  /**
   * Admin: manually mark current serving entry as no-show.
   * @param {string} counterId
   */
  markNoShow(counterId) {
    const queues = this._load();
    const counter = queues[counterId];
    if (!counter) return;

    const serving = counter.entries.find(e => e.status === 'serving');
    if (serving) {
      serving.status    = 'skipped';
      serving.serveTime = Date.now();
      counter.skippedCount++;
    }

    queues[counterId] = counter;
    this._save(queues);
    this._broadcast('no_show', { counterId, entry: serving });

    // Auto call next
    return this.callNext(counterId);
  }

  /**
   * User: confirm "I'm Here" (reset auto-skip deadline).
   * @param {string} tokenId - entry ID
   */
  confirmPresence(tokenId) {
    const queues = this._load();
    let found = null;
    let foundCounterId = null;

    for (const [cid, counter] of Object.entries(queues)) {
      const entry = counter.entries.find(e => e.id === tokenId);
      if (entry && entry.status === 'serving') {
        entry.deadline = Date.now() + SKIP_TIMEOUT * 1000;
        queues[cid] = counter;
        found = entry;
        foundCounterId = cid;
        break;
      }
    }

    if (found) {
      this._save(queues);
      this._broadcast('presence_confirmed', { tokenId, counterId: foundCounterId });
    }
    return found;
  }

  /**
   * Admin: toggle queue pause/resume.
   * @param {string} counterId
   */
  togglePause(counterId) {
    const queues = this._load();
    const counter = queues[counterId];
    if (!counter) return;

    counter.status = counter.status === 'paused' ? 'active' : 'paused';
    queues[counterId] = counter;
    this._save(queues);
    this._broadcast('queue_status_changed', { counterId, status: counter.status });
    return counter.status;
  }

  /**
   * Admin: close/reset a queue (clear all entries).
   * @param {string} counterId
   */
  closeQueue(counterId) {
    const queues = this._load();
    const counter = queues[counterId];
    if (!counter) return;

    // Archive stats, reset queue
    counter.entries        = [];
    counter.currentServing = 0;
    counter.nextToken      = 1;
    counter.status         = 'active';
    counter.servedCount    = 0;
    counter.skippedCount   = 0;

    queues[counterId] = counter;
    this._save(queues);
    this._broadcast('queue_closed', { counterId });
  }

  /**
   * Get a queue entry by its unique ID.
   * @param {string} entryId
   */
  getEntry(entryId) {
    const queues = this._load();
    for (const [cid, counter] of Object.entries(queues)) {
      const entry = counter.entries.find(e => e.id === entryId);
      if (entry) return { entry, counter, counterId: cid };
    }
    return null;
  }

  /**
   * Get position of an entry in queue.
   * @param {string} entryId
   */
  getPosition(entryId) {
    const result = this.getEntry(entryId);
    if (!result) return null;

    const { entry, counter } = result;
    if (entry.status === 'served' || entry.status === 'skipped') {
      return { position: 0, status: entry.status };
    }
    if (entry.status === 'serving') {
      return { position: 1, status: 'serving', deadline: entry.deadline };
    }

    const ahead = counter.entries.filter(e =>
      (e.status === 'waiting' || e.status === 'serving') && e.token < entry.token
    ).length;

    const position  = ahead + 1;
    const etaMinutes = Math.max(1, ahead * (counter.avgWaitMinutes || 3));

    return { position, etaMinutes, status: 'waiting', token: entry.token };
  }

  // ── Session Helpers ───────────────────────────────────
  _saveSession(entryId, counterId, token) {
    sessionStorage.setItem('svq_my_token', JSON.stringify({ entryId, counterId, token, ts: Date.now() }));
  }

  getMySession() {
    try {
      return JSON.parse(sessionStorage.getItem('svq_my_token'));
    } catch { return null; }
  }

  clearSession() {
    sessionStorage.removeItem('svq_my_token');
  }

  // ── Admin Auth (simple demo) ───────────────────────────
  adminLogin(password) {
    const ADMIN_PASS = 'admin123'; // demo password
    if (password === ADMIN_PASS) {
      sessionStorage.setItem('svq_admin', '1');
      return true;
    }
    return false;
  }

  adminLogout() {
    sessionStorage.removeItem('svq_admin');
  }

  isAdmin() {
    return sessionStorage.getItem('svq_admin') === '1';
  }

  // ── Auto-Skip Watcher ─────────────────────────────────
  _startAutoSkipWatcher() {
    this._skipTimer = setInterval(() => {
      const queues  = this._load();
      let changed   = false;

      for (const [cid, counter] of Object.entries(queues)) {
        const serving = counter.entries.find(e => e.status === 'serving');
        if (serving && serving.deadline && Date.now() > serving.deadline) {
          // Auto-skip this entry
          serving.status    = 'skipped';
          serving.serveTime = Date.now();
          counter.skippedCount++;
          changed = true;

          // Get next
          const next = counter.entries
            .filter(e => e.status === 'waiting')
            .sort((a, b) => a.token - b.token)[0];

          if (next) {
            next.status   = 'serving';
            next.deadline = Date.now() + SKIP_TIMEOUT * 1000;
            counter.currentServing = next.token;
            this._broadcast('auto_skip', { counterId: cid, skipped: serving, next });
          } else {
            counter.currentServing = 0;
            this._broadcast('auto_skip', { counterId: cid, skipped: serving, next: null });
          }

          queues[cid] = counter;
        }
      }

      if (changed) this._save(queues);
    }, AUTO_SKIP_INTERVAL);
  }

  // ── Avg Wait Recalculation ────────────────────────────
  _updateAvgWait(counter, servedEntry) {
    if (!servedEntry.serveTime || !servedEntry.joinTime) return;
    const waitMs = servedEntry.serveTime - servedEntry.joinTime;
    const waitMin = Math.round(waitMs / 60000);
    // Exponential moving average
    counter.avgWaitMinutes = Math.round(
      counter.avgWaitMinutes * 0.7 + waitMin * 0.3
    );
  }

  // ── UUID Helper ───────────────────────────────────────
  _uuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }
}

// ─── Notification Helpers ─────────────────────────────────
const SVQNotifications = {
  /** Play a sound alert using Web Audio API */
  playBeep(type = 'alert') {
    try {
      const ctx  = new (window.AudioContext || window.webkitAudioContext)();
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'ready') {
        osc.frequency.setValueAtTime(523, ctx.currentTime);   // C5
        osc.frequency.setValueAtTime(659, ctx.currentTime + 0.15); // E5
        osc.frequency.setValueAtTime(784, ctx.currentTime + 0.3);  // G5
        gain.gain.setValueAtTime(0.4, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.6);
      } else if (type === 'now') {
        // Urgency chord
        [523, 659, 784, 1047].forEach((freq, i) => {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          o.connect(g); g.connect(ctx.destination);
          o.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.08);
          g.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
          o.start(ctx.currentTime + i * 0.08);
          o.stop(ctx.currentTime + 0.9);
        });
      } else {
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        gain.gain.setValueAtTime(0.3, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.3);
      }
    } catch (e) { /* AudioContext blocked by browser policy */ }
  },

  /** Request browser notification permission */
  async requestPermission() {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    const result = await Notification.requestPermission();
    return result === 'granted';
  },

  /** Show a browser notification */
  show(title, body, icon = '🏥') {
    if (Notification.permission === 'granted') {
      new Notification(title, { body, icon: 'data:image/svg+xml,...' });
    }
  }
};

// ─── Toast Notification System ────────────────────────────
const SVQToast = {
  _container: null,

  _getContainer() {
    if (!this._container) {
      this._container = document.createElement('div');
      this._container.className = 'toast-container';
      this._container.id = 'toast-container';
      document.body.appendChild(this._container);
    }
    return this._container;
  },

  show(message, type = 'info', duration = 4000) {
    const container = this._getContainer();
    const icons = { info: 'ℹ️', success: '✅', warning: '⚠️', danger: '❌', primary: '🔔' };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span style="font-size:1.2rem">${icons[type] || 'ℹ️'}</span>
      <span style="flex:1;font-size:0.9rem;font-weight:500;color:var(--text-primary)">${message}</span>
      <button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;color:var(--text-muted);font-size:1rem;padding:0;line-height:1">×</button>
    `;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('leaving');
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },

  success(msg, dur) { this.show(msg, 'success', dur); },
  warning(msg, dur) { this.show(msg, 'warning', dur); },
  danger(msg, dur)  { this.show(msg, 'danger',  dur); },
  info(msg, dur)    { this.show(msg, 'info',    dur); },
  primary(msg, dur) { this.show(msg, 'primary', dur); }
};

// ─── Theme Manager ────────────────────────────────────────
const SVQTheme = {
  current() {
    return localStorage.getItem('svq_theme') || 'dark';
  },
  apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('svq_theme', theme);
  },
  toggle() {
    const next = this.current() === 'dark' ? 'light' : 'dark';
    this.apply(next);
    return next;
  },
  init() {
    this.apply(this.current());
  }
};

// ─── Utility Helpers ──────────────────────────────────────
const SVQUtils = {
  /** Format timestamp to "X min ago" or "HH:MM" */
  timeAgo(ts) {
    const diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) return 'just now';
    if (diff < 3600) return `${Math.floor(diff/60)}m ago`;
    return new Date(ts).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
  },

  /** Format wait time nicely */
  formatWait(minutes) {
    if (minutes <= 0)  return 'Now';
    if (minutes === 1) return '~1 min';
    if (minutes < 60)  return `~${minutes} mins`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `~${h}h ${m > 0 ? m+'m' : ''}`;
  },

  /** Generate URL for joining a counter */
  joinUrl(counterId) {
    const base = window.location.origin + window.location.pathname.replace(/[^/]*$/, '');
    return `${base}join.html?counter=${counterId}`;
  },

  /** Generate URL for public display */
  displayUrl(counterId) {
    const base = window.location.origin + window.location.pathname.replace(/[^/]*$/, '');
    return `${base}display.html?counter=${counterId}`;
  },

  /** Get URL query param */
  getParam(key) {
    return new URLSearchParams(window.location.search).get(key);
  },

  /** Navigate to page */
  goto(page, params = {}) {
    const qs = new URLSearchParams(params).toString();
    window.location.href = page + (qs ? '?' + qs : '');
  },

  /** Format token number with leading zeros */
  formatToken(n) {
    return String(n).padStart(3, '0');
  }
};

// ─── Global instance (shared across pages) ────────────────
const QM = new QueueManager();

// Auto-init theme on load
if (typeof document !== 'undefined') {
  SVQTheme.init();
}

// ─── QR Code Generator ────────────────────────────────────
// Uses a simple inline SVG-based QR (full lib loaded per page)
const SVQQr = {
  /**
   * Render a QR code into a container element.
   * Uses qrcode-generator library (loaded via CDN in each page).
   */
  render(containerId, url, size = 180) {
    const el = document.getElementById(containerId);
    if (!el) return;

    // Use qrcode library if available, else show URL as fallback
    if (typeof qrcode !== 'undefined') {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      el.innerHTML = qr.createImgTag(Math.floor(size / 21), size);
      const img = el.querySelector('img');
      if (img) {
        img.style.width  = size + 'px';
        img.style.height = size + 'px';
        img.style.borderRadius = '4px';
      }
    } else {
      // Fallback: show the URL text
      el.innerHTML = `
        <div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;
          background:#f8f8f8;border-radius:8px;padding:12px;text-align:center;font-size:0.7rem;color:#333;
          word-break:break-all;line-height:1.4">
          ${url}
        </div>`;
    }
  }
};

console.log('[SVQ] App core loaded — QueueManager ready.');
