/**
 * Smart Virtual Queue — Admin Analytics & Simulation
 * Adds: Canvas charts, demo simulation mode, CSV export
 * Include this AFTER app.js in admin.html
 */

'use strict';

// ─── Queue Simulation Engine ──────────────────────────────
const SVQSimulator = {
  _timer: null,
  _running: false,

  DEMO_NAMES: [
    'Aarav','Priya','Rahul','Sneha','Vikram','Ananya','Rohan','Kavya',
    'Arjun','Deepa','Karthik','Meera','John','Sara','Alex','Riya',
    'Dev','Zara','Amit','Nisha','Raj','Pooja','Suresh','Divya',
    'Kiran','Arun','Lakshmi','Mohan','Sonia','Tarun'
  ],

  _randomName() {
    return this.DEMO_NAMES[Math.floor(Math.random() * this.DEMO_NAMES.length)];
  },

  start(onTick) {
    if (this._running) return;
    this._running = true;

    const counters = ['opd-1', 'admin-1', 'print-1'];

    // Seed initial entries
    counters.forEach(id => {
      const count = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < count; i++) {
        QM.joinQueue(id, this._randomName());
      }
      QM.callNext(id);
    });

    let tick = 0;
    this._timer = setInterval(() => {
      tick++;

      counters.forEach(cid => {
        const counter = QM.getQueue(cid);
        if (!counter || counter.status !== 'active') return;

        const stats = QM.getStats(cid);

        // Every ~8s: call next (simulate serving)
        if (tick % 8 === 0 && stats.serving > 0) {
          QM.callNext(cid);
        }

        // Every ~5s: add a new person (random chance)
        if (tick % 5 === 0 && Math.random() > 0.3) {
          QM.joinQueue(cid, this._randomName());
        }

        // Occasionally mark no-show
        if (tick % 15 === 0 && Math.random() > 0.6 && stats.serving > 0) {
          QM.markNoShow(cid);
        }
      });

      if (onTick) onTick(tick);
    }, 2000);
  },

  stop() {
    clearInterval(this._timer);
    this._running = false;
  },

  isRunning() { return this._running; }
};

// ─── CSV Export ───────────────────────────────────────────
const SVQExport = {
  downloadCSV(counterId) {
    const counter = QM.getQueue(counterId);
    if (!counter) return;

    const rows  = [['Token', 'Name', 'Status', 'Join Time', 'Wait (min)']];
    counter.entries.forEach(e => {
      const wait = e.serveTime
        ? Math.round((e.serveTime - e.joinTime) / 60000)
        : '—';
      rows.push([
        e.token,
        e.name,
        e.status,
        new Date(e.joinTime).toLocaleTimeString(),
        wait
      ]);
    });

    const csv  = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `${counter.name.replace(/\s+/g,'-')}-queue-${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
};

// ─── Canvas Chart Renderer ────────────────────────────────
const SVQChart = {
  /**
   * Draw a bar chart on a canvas element.
   * @param {string} canvasId
   * @param {{ label:string, value:number, color:string }[]} data
   * @param {object} opts
   */
  drawBar(canvasId, data, opts = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx    = canvas.getContext('2d');
    const W      = canvas.width;
    const H      = canvas.height;
    const PAD    = { top: 20, right: 16, bottom: 40, left: 40 };
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    ctx.clearRect(0, 0, W, H);

    const textCol  = isDark ? '#AAAAC8' : '#4A4A6A';
    const gridCol  = isDark ? 'rgba(108,99,255,0.1)' : 'rgba(108,99,255,0.08)';

    const maxVal   = Math.max(...data.map(d => d.value), 1);
    const chartW   = W - PAD.left - PAD.right;
    const chartH   = H - PAD.top  - PAD.bottom;
    const barWidth = (chartW / data.length) * 0.6;
    const barGap   = chartW / data.length;

    // Grid lines
    ctx.strokeStyle = gridCol;
    ctx.lineWidth   = 1;
    for (let i = 0; i <= 4; i++) {
      const y = PAD.top + (chartH / 4) * i;
      ctx.beginPath();
      ctx.moveTo(PAD.left, y);
      ctx.lineTo(W - PAD.right, y);
      ctx.stroke();

      // Y labels
      ctx.fillStyle  = textCol;
      ctx.font       = '10px Inter, sans-serif';
      ctx.textAlign  = 'right';
      ctx.fillText(Math.round(maxVal - (maxVal / 4) * i), PAD.left - 6, y + 4);
    }

    // Bars
    data.forEach((d, i) => {
      const barH = (d.value / maxVal) * chartH;
      const x    = PAD.left + i * barGap + (barGap - barWidth) / 2;
      const y    = PAD.top + chartH - barH;

      // Gradient fill
      const grad = ctx.createLinearGradient(x, y, x, y + barH);
      grad.addColorStop(0, d.color || '#6C63FF');
      grad.addColorStop(1, d.color2 || '#00D4AA');
      ctx.fillStyle = grad;

      // Rounded bar
      const r = Math.min(6, barWidth / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + barWidth - r, y);
      ctx.arcTo(x + barWidth, y, x + barWidth, y + r, r);
      ctx.lineTo(x + barWidth, y + barH);
      ctx.lineTo(x, y + barH);
      ctx.arcTo(x, y, x + r, y, r);
      ctx.closePath();
      ctx.fill();

      // Value label on top
      if (d.value > 0) {
        ctx.fillStyle  = isDark ? '#E8E8FF' : '#1A1A2E';
        ctx.font       = 'bold 11px Outfit, sans-serif';
        ctx.textAlign  = 'center';
        ctx.fillText(d.value, x + barWidth / 2, y - 6);
      }

      // X label
      ctx.fillStyle  = textCol;
      ctx.font       = '10px Inter, sans-serif';
      ctx.textAlign  = 'center';
      ctx.fillText(d.label, x + barWidth / 2, H - PAD.bottom + 14);
    });
  },

  /**
   * Draw a donut chart.
   * @param {string} canvasId
   * @param {{ label:string, value:number, color:string }[]} data
   */
  drawDonut(canvasId, data, centerLabel = '') {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx    = canvas.getContext('2d');
    const W      = canvas.width;
    const H      = canvas.height;
    const cx     = W / 2;
    const cy     = H / 2;
    const radius = Math.min(cx, cy) - 16;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    ctx.clearRect(0, 0, W, H);

    const total = data.reduce((s, d) => s + d.value, 0);
    if (total === 0) {
      ctx.fillStyle = isDark ? '#AAAAC8' : '#8888AA';
      ctx.font      = '13px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No data yet', cx, cy + 5);
      return;
    }

    let startAngle = -Math.PI / 2;
    data.forEach(d => {
      if (d.value === 0) return;
      const slice = (d.value / total) * 2 * Math.PI;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, startAngle + slice);
      ctx.closePath();
      ctx.fillStyle = d.color;
      ctx.fill();

      startAngle += slice;
    });

    // Inner hole
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.58, 0, 2 * Math.PI);
    ctx.fillStyle = isDark ? '#1A1A2E' : '#FFFFFF';
    ctx.fill();

    // Center text
    ctx.fillStyle  = isDark ? '#E8E8FF' : '#1A1A2E';
    ctx.font       = `bold 22px Outfit, sans-serif`;
    ctx.textAlign  = 'center';
    ctx.fillText(total, cx, cy + 4);
    ctx.fillStyle  = isDark ? '#AAAAC8' : '#8888AA';
    ctx.font       = '10px Inter, sans-serif';
    ctx.fillText(centerLabel, cx, cy + 18);
  }
};

// ─── Analytics Panel Builder ──────────────────────────────
const SVQAnalytics = {
  /**
   * Render analytics section into a container element.
   * @param {string} containerId
   * @param {string} counterId
   */
  render(containerId, counterId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const counter = QM.getQueue(counterId);
    if (!counter) return;

    const stats   = QM.getStats(counterId);
    const entries = counter.entries;

    // Build chart data
    const barData = [
      { label: 'Waiting',  value: stats.waiting,  color: '#6C63FF', color2: '#8B84FF' },
      { label: 'Serving',  value: stats.serving,  color: '#00D4AA', color2: '#33DDBB' },
      { label: 'Served',   value: stats.served,   color: '#10B981', color2: '#34D399' },
      { label: 'Skipped',  value: stats.skipped,  color: '#F59E0B', color2: '#FCD34D' }
    ];

    const donutData = [
      { label: 'Served',  value: stats.served,  color: '#10B981' },
      { label: 'Skipped', value: stats.skipped, color: '#F59E0B' },
      { label: 'Waiting', value: stats.waiting, color: '#6C63FF' }
    ];

    container.innerHTML = `
      <div style="margin-bottom:var(--sp-6)">
        <div class="h3" style="margin-bottom:var(--sp-2)">📊 Queue Analytics</div>
        <p class="body-sm text-muted">Live breakdown for ${counter.name}</p>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:var(--sp-6);align-items:start">

        <!-- Bar chart -->
        <div class="card" style="padding:var(--sp-5)">
          <div class="h4" style="margin-bottom:var(--sp-4)">Status Breakdown</div>
          <canvas id="barChart-${counterId}" width="320" height="180"
                  style="width:100%;height:auto;display:block"></canvas>
        </div>

        <!-- Donut chart -->
        <div class="card" style="padding:var(--sp-5)">
          <div class="h4" style="margin-bottom:var(--sp-4)">Completion Rate</div>
          <canvas id="donutChart-${counterId}" width="200" height="200"
                  style="width:160px;height:160px;margin:0 auto;display:block"></canvas>
          <!-- Legend -->
          <div style="display:flex;gap:var(--sp-4);justify-content:center;margin-top:var(--sp-4);flex-wrap:wrap">
            ${donutData.map(d => `
              <div style="display:flex;align-items:center;gap:6px;font-size:0.8rem;font-weight:600;color:var(--text-secondary)">
                <span style="width:10px;height:10px;border-radius:50%;background:${d.color};display:block;flex-shrink:0"></span>
                ${d.label} (${d.value})
              </div>`).join('')}
          </div>
        </div>
      </div>

      <!-- Avg wait & throughput -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:var(--sp-4);margin-top:var(--sp-5)">
        <div class="stat-card">
          <div class="stat-icon">⏱️</div>
          <div class="stat-value">${counter.avgWaitMinutes}m</div>
          <div class="stat-label">Avg Wait Time</div>
        </div>
        <div class="stat-card">
          <div class="stat-icon">📈</div>
          <div class="stat-value">${stats.served + stats.skipped}</div>
          <div class="stat-label">Total Processed</div>
        </div>
        <div class="stat-card">
          <div class="stat-icon">✅</div>
          <div class="stat-value">${stats.noShowRate}%</div>
          <div class="stat-label">No-Show Rate</div>
        </div>
        <div class="stat-card">
          <div class="stat-icon">🎫</div>
          <div class="stat-value">${counter.nextToken - 1}</div>
          <div class="stat-label">Tokens Issued</div>
        </div>
      </div>

      <!-- Export -->
      <div style="margin-top:var(--sp-5);display:flex;gap:var(--sp-3)">
        <button class="btn btn-outline btn-sm" onclick="SVQExport.downloadCSV('${counterId}')">
          📥 Export CSV
        </button>
        <a href="poster.html?counter=${counterId}" target="_blank"
           class="btn btn-ghost btn-sm" style="text-decoration:none">
          🖨️ Print Poster
        </a>
      </div>
    `;

    // Draw charts after DOM update
    requestAnimationFrame(() => {
      SVQChart.drawBar(`barChart-${counterId}`, barData);
      SVQChart.drawDonut(`donutChart-${counterId}`, donutData, 'Total');
    });
  }
};
