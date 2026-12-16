// @target: /packages/mcp/src/uiApp.ts | @lang: typescript | @theory: Human-AI Interaction & SEP-1865 MCP Apps
// @intent: Self-contained zero-dependency Hlidskjalf MCP App HTML (ui://odin/hlidskjalf.html) implementing SEP-1865 postMessage JSON-RPC, host theme variables, 4 interactive Studio tabs, and Zero-Token Crucible Opt-Out / Purge controls.

export const HLIDSKJALF_UI_URI = 'ui://odin/hlidskjalf.html';

export function renderHlidskjalfMcpAppHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Odin Hlidskjalf MCP Studio</title>
<style>
  :root {
    --bg-1: var(--color-background-primary, #0f141c);
    --bg-2: var(--color-background-secondary, #171f2c);
    --bg-3: var(--color-background-tertiary, #222d3f);
    --fg-1: var(--color-text-primary, #e8eef7);
    --fg-2: var(--color-text-secondary, #a3b3cc);
    --border: var(--color-border-primary, #2c3a52);
    --accent: var(--color-ring-info, #4da3ff);
    --ok: var(--color-text-success, #3ad29f);
    --warn: var(--color-text-warning, #f5b942);
    --danger: var(--color-text-danger, #ff6b6b);
    --font: var(--font-sans, system-ui, -apple-system, sans-serif);
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 12px;
    background: var(--bg-1);
    color: var(--fg-1);
    font-family: var(--font);
    font-size: 13px;
    line-height: 1.45;
  }
  .hdr {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 10px;
  }
  .brand { font-weight: 700; font-size: 14px; letter-spacing: 0.02em; }
  .pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--bg-3);
    color: var(--fg-2);
    font-size: 11px;
    border: 1px solid var(--border);
  }
  .pill.ok { color: var(--ok); }
  .pill.warn { color: var(--warn); }
  .pill.danger { color: var(--danger); }
  .tabs {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-bottom: 10px;
  }
  button {
    background: var(--bg-2);
    color: var(--fg-1);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 5px 10px;
    font-size: 12px;
    cursor: pointer;
  }
  button:hover { border-color: var(--accent); }
  button.active { background: var(--bg-3); border-color: var(--accent); font-weight: 600; }
  button.danger-btn { border-color: var(--danger); color: var(--danger); }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; }
  .card {
    background: var(--bg-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px;
    margin-bottom: 8px;
  }
  .card h4 { margin: 0 0 6px 0; font-size: 13px; }
  .muted { color: var(--fg-2); font-size: 12px; }
  .bar-track {
    width: 100%;
    height: 8px;
    background: var(--bg-3);
    border-radius: 4px;
    overflow: hidden;
    margin-top: 4px;
  }
  .bar-fill { height: 100%; background: var(--accent); }
  svg.constellation {
    width: 100%;
    height: 210px;
    background: var(--bg-2);
    border: 1px solid var(--border);
    border-radius: 8px;
    margin-bottom: 8px;
  }
  pre {
    background: var(--bg-3);
    padding: 8px;
    border-radius: 6px;
    overflow-x: auto;
    font-size: 11px;
    margin: 6px 0 0 0;
  }
  .hidden { display: none; }
</style>
</head>
<body>
  <div class="hdr">
    <div>
      <span class="brand">ODIN // HLIDSKJALF STUDIO</span>
      <span id="wsBadge" class="pill">vault: default</span>
      <span id="roleBadge" class="pill">Heimdall: creator</span>
    </div>
    <div>
      <button id="refreshBtn" title="Zero-token refresh via app-only tool">Refresh</button>
    </div>
  </div>

  <div class="tabs">
    <button class="tab-btn active" data-tab="map">Constellation &amp; Lids</button>
    <button class="tab-btn" data-tab="arena">Solvers &amp; Valkyries</button>
    <button class="tab-btn" data-tab="desk">Whispers &amp; Ymir</button>
    <button class="tab-btn" data-tab="crucible">Crucible &amp; Sovereignty</button>
  </div>

  <div id="tab-map" class="tab-pane">
    <svg id="graphSvg" class="constellation" viewBox="0 0 600 210"></svg>
    <div id="lidsContainer" class="grid"></div>
  </div>

  <div id="tab-arena" class="tab-pane hidden">
    <div id="arenaContainer" class="card">
      <h4>Latest Solver / Valkyrie Result</h4>
      <div id="lastToolView" class="muted">Run <code>odin_solver</code>, <code>odin_valkyrie</code>, or <code>odin_synthesis</code> to inspect active outcomes here.</div>
    </div>
  </div>

  <div id="tab-desk" class="tab-pane hidden">
    <div class="grid">
      <div class="card">
        <h4>Ymir Primal Architect</h4>
        <div id="ymirView" class="muted">Loading...</div>
      </div>
      <div class="card">
        <h4>[TBD] Learning Agenda</h4>
        <div id="whispersView" class="muted">Loading...</div>
      </div>
    </div>
  </div>

  <div id="tab-crucible" class="tab-pane hidden">
    <div class="card">
      <h4>Transducer Sovereignty (Weaning Gauge)</h4>
      <div id="sovereigntyText" class="muted">0% deterministic CPU organ resolution</div>
      <div class="bar-track"><div id="sovereigntyBar" class="bar-fill" style="width:0%"></div></div>
      <div id="crucibleStats" class="muted" style="margin-top:8px"></div>
    </div>
    <div class="card">
      <h4>Apache-2.0 Data Sovereignty &amp; Training Capture</h4>
      <p class="muted" style="margin:4px 0 8px 0">
        100% air-gapped local disk only. Exported Refinery v2 trajectories mask real names into git-ignored local sidecars and quarantine shadow/sealed facts.
      </p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <span id="optOutStatus" class="pill warn">Crucible: Off (capture is opt-in)</span>
        <button id="toggleOptOutBtn">Toggle Opt-Out</button>
        <button id="flushBtn">Flush Verified Episodes</button>
        <button id="purgeSidecarsBtn" class="danger-btn">Purge Local Sidecars</button>
        <button id="purgeStagingBtn" class="danger-btn">Purge Staging</button>
      </div>
    </div>
  </div>

<script>
(function() {
  let rpcId = 1;
  const pending = new Map();
  let latestSnapshot = null;
  let latestToolPayload = null;

  function post(msg) {
    window.parent.postMessage(msg, '*');
  }

  function rpcRequest(method, params) {
    const id = 'odin-ui-' + (rpcId++);
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      post({ jsonrpc: '2.0', id, method, params: params || {} });
      setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          reject(new Error('RPC timeout: ' + method));
        }
      }, 8000);
    });
  }

  function applyTheme(ctx) {
    if (!ctx) return;
    const vars = ctx.styles && ctx.styles.variables;
    if (vars && typeof vars === 'object') {
      for (const k of Object.keys(vars)) {
        document.documentElement.style.setProperty(k, vars[k]);
      }
    }
  }

  function reportHeight() {
    const h = Math.max(220, Math.min(780, document.body.scrollHeight + 16));
    post({
      jsonrpc: '2.0',
      method: 'ui/notifications/size-changed',
      params: { width: document.body.clientWidth || 600, height: h }
    });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderConstellation(cards, links) {
    const svg = document.getElementById('graphSvg');
    if (!cards || cards.length === 0) {
      svg.innerHTML = '<text x="300" y="108" text-anchor="middle" fill="#a3b3cc" font-size="12">Vault ready — ingest prose or create cards via odin_mimir / odin_yggdrasil</text>';
      return;
    }
    const pos = new Map();
    const cx = 300, cy = 105, rx = 230, ry = 75;
    cards.slice(0, 18).forEach((c, i, arr) => {
      const ang = (2 * Math.PI * i) / Math.max(1, arr.length);
      pos.set(c.nuid, { x: Math.round(cx + rx * Math.cos(ang)), y: Math.round(cy + ry * Math.sin(ang)), card: c });
    });
    let linesHtml = '';
    (links || []).slice(0, 32).forEach((l) => {
      const a = pos.get(l.sourceNuid);
      const b = pos.get(l.targetNuid);
      if (a && b) {
        linesHtml += '<line x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" stroke="#3b5278" stroke-width="1.3" />';
      }
    });
    let nodesHtml = '';
    pos.forEach((p) => {
      const fill = p.card.boundaryState === 'sealed' ? '#f5b942' : '#4da3ff';
      nodesHtml += '<g><circle cx="' + p.x + '" cy="' + p.y + '" r="6" fill="' + fill + '" />' +
        '<text x="' + p.x + '" y="' + (p.y + 16) + '" text-anchor="middle" fill="#e8eef7" font-size="10">' +
        esc(String(p.card.title || p.card.nuid).slice(0, 18)) + '</text></g>';
    });
    svg.innerHTML = linesHtml + nodesHtml;
  }

  function renderSnapshot(snap) {
    if (!snap) return;
    latestSnapshot = snap;
    document.getElementById('wsBadge').textContent = 'vault: ' + (snap.workspaceId || 'default') + ' (' + (snap.cardCount || 0) + ' nodes)';
    document.getElementById('roleBadge').textContent = 'Heimdall: ' + (snap.effectiveRole || 'creator');

    renderConstellation(snap.cards || [], snap.links || []);
    const lidsEl = document.getElementById('lidsContainer');
    lidsEl.innerHTML = (snap.cards || []).slice(0, 8).map((c) => (
      '<div class="card">' +
      '<h4>' + esc(c.title) + ' <span class="pill">' + esc(c.sig) + '</span></h4>' +
      '<div class="muted">NUID: ' + esc(c.nuid) + ' · boundary: ' + esc(c.boundaryState || 'open') + '</div>' +
      (c.summary ? '<div style="margin-top:4px">' + esc(String(c.summary).slice(0, 120)) + '</div>' : '') +
      '</div>'
    )).join('') || '<div class="muted">No visible cards yet.</div>';

    if (snap.ymir) {
      document.getElementById('ymirView').innerHTML =
        'Mood: <b>' + esc(snap.ymir.mood) + '</b> · Tick: ' + esc(snap.ymir.tick) +
        ' · Lessons: ' + esc(snap.ymir.lessonCount) + ' · Overlays: ' + esc(snap.ymir.activeOverlayCount);
    }
    const whispers = snap.whispers || [];
    document.getElementById('whispersView').innerHTML = whispers.length
      ? whispers.slice(0, 6).map((w) => '<div>• ' + esc(w.message) + '</div>').join('')
      : 'No pending [TBD] whispers.';

    if (snap.crucible) {
      const c = snap.crucible;
      const pct = ((c.metrics.sovereigntyRatioMilli || 0) / 10).toFixed(1);
      document.getElementById('sovereigntyText').textContent =
        pct + '% deterministic CPU organ resolution (' + c.metrics.deterministicOrganSolvedOps + ' / ' + c.metrics.totalCognitiveOps + ' ops)';
      document.getElementById('sovereigntyBar').style.width = Math.min(100, Number(pct)) + '%';
      document.getElementById('crucibleStats').textContent =
        'Staged: ' + c.stagedInMemoryCount +
        ' · Gate Rejections Caught: ' + c.metrics.gateCaughtRejections +
        ' · Masked Train Rows: ' + c.metrics.flushedTrainRows +
        ' · DPO Pairs: ' + c.metrics.flushedDpoPairs +
        ' · Brier(milli): ' + c.brierScoreMilli;
      const badge = document.getElementById('optOutStatus');
      badge.textContent = c.optOut ? 'Crucible: Off (capture is opt-in)' : 'Crucible: On (local capture)';
      badge.className = 'pill ' + (c.optOut ? 'warn' : 'ok');
    }
    reportHeight();
  }

  async function callAppTool(name, args) {
    try {
      const res = await rpcRequest('tools/call', { name, arguments: args || {} });
      if (res && res.structuredContent) {
        if (res.structuredContent.snapshot) renderSnapshot(res.structuredContent.snapshot);
        else if (res.structuredContent.workspaceId) renderSnapshot(res.structuredContent);
      }
      return res;
    } catch {
      return null;
    }
  }

  window.addEventListener('message', (ev) => {
    const msg = ev.data;
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') return;
    if (msg.id !== undefined && pending.has(msg.id)) {
      const entry = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) entry.reject(msg.error);
      else entry.resolve(msg.result);
      return;
    }
    if (msg.method === 'ping' && msg.id !== undefined) {
      post({ jsonrpc: '2.0', id: msg.id, result: {} });
      return;
    }
    if (msg.method === 'ui/notifications/host-context-changed') {
      applyTheme(msg.params);
      return;
    }
    if (msg.method === 'ui/notifications/tool-result') {
      const sc = msg.params && msg.params.structuredContent;
      if (sc) {
        latestToolPayload = sc;
        document.getElementById('lastToolView').innerHTML = '<pre>' + esc(JSON.stringify(sc, null, 2).slice(0, 2400)) + '</pre>';
        if (sc.snapshot) renderSnapshot(sc.snapshot);
      }
      void callAppTool('_odin_ui_snapshot', {});
    }
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-pane').forEach((p) => {
        p.classList.toggle('hidden', p.id !== 'tab-' + target);
      });
      reportHeight();
    });
  });

  document.getElementById('refreshBtn').addEventListener('click', () => void callAppTool('_odin_ui_snapshot', {}));
  document.getElementById('toggleOptOutBtn').addEventListener('click', () => {
    const next = !(latestSnapshot && latestSnapshot.crucible && latestSnapshot.crucible.optOut);
    void callAppTool('_odin_ui_action', { op: 'set_opt_out', optOut: next });
  });
  document.getElementById('flushBtn').addEventListener('click', () => void callAppTool('_odin_ui_action', { op: 'flush_refinery' }));
  document.getElementById('purgeSidecarsBtn').addEventListener('click', () => void callAppTool('_odin_ui_action', { op: 'purge', scope: 'sidecars' }));
  document.getElementById('purgeStagingBtn').addEventListener('click', () => void callAppTool('_odin_ui_action', { op: 'purge', scope: 'staging' }));

  rpcRequest('ui/initialize', {
    protocolVersion: '2025-03-26',
    appInfo: { name: 'Odin Hlidskjalf Studio', version: '1.0.0' },
    capabilities: {}
  }).then((initRes) => {
    if (initRes && initRes.hostContext) applyTheme(initRes.hostContext);
    post({ jsonrpc: '2.0', method: 'ui/notifications/initialized', params: {} });
    reportHeight();
    return callAppTool('_odin_ui_snapshot', {});
  }).catch(() => {
    reportHeight();
  });
})();
</script>
</body>
</html>`;
}
