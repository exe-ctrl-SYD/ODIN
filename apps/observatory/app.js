// @target: /apps/observatory/app.js [modified] | @lang: javascript | @theory: User Interface & Observability
// @intent: Client controller for Odin Hlidskjalf Knowledge Studio, Yggdrasil Lexicon & Import Studio, Box & Lid Workbench, Training Refinery, and AI Diagnostics.

let appState = null;
let activeWorkspace = 'kmap';
let activeYggSub = 'lexicon';
let activeTab = 'kmap';
let selectedNode = 'norn';

const yggQueue = [];
let yggQueueSeq = 0;
let yggDraftPlan = null;
let yggLastCommit = null;
let selectedBenchmarkIdx = 0;
let expandAllBenchmarkProofs = false;

const lexiconState = {
  synsets: [],
  total: 0,
  matched: 0,
  selectedId: 'plant.n.01',
  inspectData: null,
};

let wbTemplatesCache = [];
const wbState = {
  search: '',
  sigFilter: 'ALL',
  selectedNuid: null,
  detail: null,
  cognitiveNode: null,
  cognitiveZoom: 1,
  isNewCard: false,
  draftFields: [],
  draftFieldMeta: {},
  draftBoundary: null,
  draftCard: null,
};

const LM_STORAGE_KEY = 'odin_loopback_config_v1';
const CHAT_MODE_STORAGE_KEY = 'odin.observatory.chatBackendMode.v1';
const CHAT_BACKEND_META = {
  'odin-plus-ai': {
    label: 'Odin (Core + LM)',
    pillText: 'BACKEND: ODIN (CORE + LM)',
    pillClass: 'pill cyan',
    desc: 'Odin (Core + LM): Unified Odin Core + Local LM — auto-learns unknown words into Yggdrasil, carries multi-turn context, and grounds answers strictly in canon.',
    placeholder: 'Talk to Odin naturally — ask about your vault, follow up in context, or use unknown words to auto-learn them...',
  },
  'odin-direct': {
    label: 'Odin • Direct Offline',
    pillText: 'BACKEND: ODIN DIRECT (OFFLINE)',
    pillClass: 'pill safe',
    desc: 'Odin Direct (Offline): 100% deterministic Yggdrasil + Textacy + Tracery + Huginn (zero external LM calls).',
    placeholder: 'Ask Odin offline, type "teach <word> is a <hypernym>: <definition>", @QUERY:lid <title>, or multi-sentence prose...',
  },
  'lm-first': {
    label: 'LM-First (Odin Audit)',
    pillText: 'BACKEND: LM-FIRST (AUDIT)',
    pillClass: 'pill gold',
    desc: 'LM-First (Audit): Prompts your local LM directly first without Odin grounding, then shows Odin Direct comparison & term verification below.',
    placeholder: 'Prompt the local LM directly first to compare raw LM output vs Odin side-by-side...',
  },
};
let chatBackendMode = (() => {
  try {
    const saved = localStorage.getItem(CHAT_MODE_STORAGE_KEY);
    if (saved && CHAT_BACKEND_META[saved]) return saved;
  } catch {
    // ignore storage access issues
  }
  return 'odin-plus-ai';
})();
let lastChatUserMessage = '';
let chatSendInFlight = false;

function populateDynamicSigSelects(availableSigs) {
  if (!Array.isArray(availableSigs) || availableSigs.length === 0) return;
  const targets = [
    { id: 'ygg-lex-sig', defaultVal: 'ALL', defaultLabel: 'All SIGs' },
    { id: 'ygg-teach-sig', defaultVal: 'AUTO', defaultLabel: 'AUTO — Inherit Parent / Auto-Classify' },
    { id: 'chat-teach-sig', defaultVal: 'AUTO', defaultLabel: 'AUTO (Inherit / Classify)' },
  ];
  for (const cfg of targets) {
    const sel = document.getElementById(cfg.id);
    if (!sel) continue;
    const prev = sel.value || cfg.defaultVal;
    const opts = [
      `<option value="${escapeHtml(cfg.defaultVal)}">${escapeHtml(cfg.defaultLabel)}</option>`,
      ...availableSigs.map(
        (s) => `<option value="${escapeHtml(s.sig)}">${escapeHtml(s.sig)} — ${escapeHtml(s.label)}</option>`,
      ),
    ];
    sel.innerHTML = opts.join('');
    if (Array.from(sel.options).some((o) => o.value === prev)) {
      sel.value = prev;
    } else {
      sel.value = cfg.defaultVal;
    }
  }
}

const hasExplicitSavedLmConfig = (() => {
  try {
    return Boolean(localStorage.getItem(LM_STORAGE_KEY));
  } catch {
    return false;
  }
})();
const loopbackConfig = (() => {
  const defaults = {
    useLoopback: false,
    apiFormat: 'ollama',
    endpointUrl: 'http://127.0.0.1:11434/api/generate',
    modelName: 'qwen2.5:0.5b',
    detectedModels: [],
    connected: false,
    probeStatusText: 'Offline / Not tested',
  };
  try {
    const saved = localStorage.getItem(LM_STORAGE_KEY);
    if (saved) return { ...defaults, ...JSON.parse(saved) };
  } catch {
    // ignore storage access issues
  }
  return defaults;
})();

async function autoDetectLoopbackLm() {
  try {
    const data = await fetch('/api/graphwalks/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpointUrl: loopbackConfig.endpointUrl,
        apiFormat: loopbackConfig.apiFormat,
      }),
    }).then((r) => r.json());
    const probe = data?.probe;
    if (probe?.reachable) {
      loopbackConfig.connected = true;
      loopbackConfig.detectedModels = probe.models ?? [];
      loopbackConfig.probeStatusText = `Connected (${probe.models.length} model${probe.models.length === 1 ? '' : 's'}, ${probe.latencyMs}ms)`;
      if (probe.models.length > 0 && !probe.models.includes(loopbackConfig.modelName)) {
        loopbackConfig.modelName = probe.models[0];
      }
      if (!hasExplicitSavedLmConfig || loopbackConfig.useLoopback) {
        loopbackConfig.useLoopback = true;
      }
      syncLoopbackControlsToDom();
    }
  } catch {
    // Silent best-effort auto-detection on startup
  }
}

function saveLoopbackConfig() {
  try {
    localStorage.setItem(
      LM_STORAGE_KEY,
      JSON.stringify({
        useLoopback: loopbackConfig.useLoopback,
        apiFormat: loopbackConfig.apiFormat,
        endpointUrl: loopbackConfig.endpointUrl,
        modelName: loopbackConfig.modelName,
      }),
    );
  } catch {
    // ignore
  }
}

function syncLoopbackControlsToDom() {
  const topPill = document.getElementById('metric-lm');
  if (topPill) {
    if (loopbackConfig.useLoopback) {
      topPill.textContent = `LM: ${loopbackConfig.modelName || 'Local'}`;
      topPill.className = `pill ${loopbackConfig.connected ? 'safe' : 'gold'} clickable`;
    } else {
      topPill.textContent = 'LM: Offline';
      topPill.className = 'pill clickable';
    }
  }

  const chatSum = document.getElementById('chat-lm-summary');
  if (chatSum) {
    chatSum.innerHTML = loopbackConfig.useLoopback
      ? `Loopback LM: <strong>${escapeHtml(loopbackConfig.modelName)}</strong> @ <code>${escapeHtml(loopbackConfig.endpointUrl)}</code>`
      : 'Loopback LM: <strong>Offline</strong> (using 100% deterministic Odin grounding)';
  }

  const pairs = [
    ['lm-use-loopback', 'gw-use-loopback'],
    ['lm-api-format', 'gw-api-format'],
    ['lm-endpoint-url', 'gw-endpoint-url'],
    ['lm-model-name', 'gw-model-name'],
  ];
  for (const [idA, idB] of pairs) {
    const elA = document.getElementById(idA);
    const elB = document.getElementById(idB);
    if (idA.endsWith('use-loopback')) {
      if (elA) elA.checked = loopbackConfig.useLoopback;
      if (elB) elB.checked = loopbackConfig.useLoopback;
    } else if (idA.endsWith('api-format')) {
      if (elA) elA.value = loopbackConfig.apiFormat;
      if (elB) elB.value = loopbackConfig.apiFormat;
    } else if (idA.endsWith('endpoint-url')) {
      if (elA && document.activeElement !== elA) elA.value = loopbackConfig.endpointUrl;
      if (elB && document.activeElement !== elB) elB.value = loopbackConfig.endpointUrl;
    } else if (idA.endsWith('model-name')) {
      if (elA && document.activeElement !== elA) elA.value = loopbackConfig.modelName;
      if (elB && document.activeElement !== elB) elB.value = loopbackConfig.modelName;
    }
  }

  const statusIds = ['lm-probe-status', 'gw-probe-status'];
  for (const sid of statusIds) {
    const el = document.getElementById(sid);
    if (el) {
      el.textContent = loopbackConfig.probeStatusText;
      el.className = `pill ${loopbackConfig.connected ? 'safe' : ''}`;
    }
  }

  const modelSelIds = ['lm-detected-models', 'gw-detected-models'];
  for (const mid of modelSelIds) {
    const sel = document.getElementById(mid);
    if (!sel) continue;
    if (loopbackConfig.detectedModels.length > 0) {
      sel.style.display = 'block';
      sel.innerHTML = loopbackConfig.detectedModels
        .map((m) => `<option value="${escapeHtml(m)}" ${m === loopbackConfig.modelName ? 'selected' : ''}>${escapeHtml(m)}</option>`)
        .join('');
    } else {
      sel.style.display = 'none';
    }
  }
  syncChatBackendModeUi();
}

async function withButtonLoading(btnOrId, loadingText, fn) {
  const btn = typeof btnOrId === 'string' ? document.getElementById(btnOrId) : btnOrId;
  if (!btn) return fn();
  const prevText = btn.textContent;
  const wasDisabled = btn.disabled;
  btn.disabled = true;
  btn.classList.add('is-loading');
  btn.textContent = loadingText;
  try {
    return await fn();
  } finally {
    btn.classList.remove('is-loading');
    btn.textContent = prevText;
    btn.disabled = wasDisabled;
  }
}

// ── Utilities & Error Capture ────────────────────────────────────────────────

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getObserverParams() {
  const val = document.getElementById('observer-select').value;
  const [observer, role] = val.split('|');
  return { observer, role };
}

function showToast(message, kind = 'info', detail = '', actionLabel = '', onAction = null) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `
    <div style="display:flex; justify-content:space-between; gap:8px; align-items:flex-start;">
      <strong style="color:${kind === 'error' ? '#fca5a5' : kind === 'ok' ? '#6ee7b7' : '#fde68a'};">${escapeHtml(message)}</strong>
      <button class="sm" style="padding:2px 6px;" data-close="1">×</button>
    </div>
    ${detail ? `<div class="muted" style="font-size:11px;">${escapeHtml(detail)}</div>` : ''}
    ${actionLabel ? `<div><span class="clickable-link" data-action="1">${escapeHtml(actionLabel)}</span></div>` : ''}
  `;
  el.querySelector('[data-close="1"]')?.addEventListener('click', () => el.remove());
  if (actionLabel && typeof onAction === 'function') {
    el.querySelector('[data-action="1"]')?.addEventListener('click', () => {
      onAction();
      el.remove();
    });
  }
  stack.appendChild(el);
  setTimeout(() => {
    if (el.isConnected) el.remove();
  }, kind === 'error' ? 9000 : 4500);
}

async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      const b64 = comma >= 0 ? result.slice(comma + 1) : result;
      if (file.size > 0 && !b64) {
        reject(new Error(`Browser could not base64-encode ${file.name} (${file.size} bytes).`));
        return;
      }
      resolve(b64);
    };
    reader.onerror = () => reject(reader.error || new Error(`Failed reading file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function uploadBinaryFile(file) {
  if (!file || file.size === 0) {
    throw new Error(`"${file?.name || 'file'}" is 0 bytes on disk (check if it is an un-downloaded cloud placeholder).`);
  }
  const res = await fetch('/api/uploads/binary', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-Odin-Request': '1',
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    // ignore non-JSON body
  }
  if (!res.ok) {
    const msg = data.error || `Binary upload failed (HTTP ${res.status})`;
    const err = new Error(msg);
    if (data.plainEnglish) err.plainEnglish = data.plainEnglish;
    if (data.suggestion) err.suggestion = data.suggestion;
    throw err;
  }
  return data;
}

let reportingClientError = false;
async function reportClientError(payload) {
  if (reportingClientError) return;
  reportingClientError = true;
  try {
    await fetch('/api/errors/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // ignore recursive network failure
  } finally {
    reportingClientError = false;
  }
}

window.addEventListener('error', (ev) => {
  const msg = ev.message || 'Uncaught frontend error';
  reportClientError({
    severity: 'error',
    source: 'ui:window.onerror',
    message: msg,
    stack: ev.error?.stack ?? `${ev.filename}:${ev.lineno}:${ev.colno}`,
  });
  showToast('UI Error Captured', 'error', msg, 'Inspect / Copy for AI', () => switchWorkspace('monitor'));
});

window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason;
  if (reason && reason.handledByObservatory) return;
  const msg = reason instanceof Error ? reason.message : String(reason ?? 'Unhandled promise rejection');
  reportClientError({
    severity: 'error',
    source: 'ui:unhandledrejection',
    message: msg,
    stack: reason instanceof Error ? reason.stack : undefined,
  });
  showToast('Async Error Captured', 'error', msg, 'Inspect / Copy for AI', () => switchWorkspace('monitor'));
});

async function api(path, method = 'GET', body = null) {
  const { observer, role } = getObserverParams();
  const sep = path.includes('?') ? '&' : '?';
  const url =
    method === 'GET' || method === 'DELETE'
      ? `${path}${sep}observer=${encodeURIComponent(observer)}&role=${encodeURIComponent(role)}`
      : path;

  let res;
  try {
    const reqHeaders = { 'X-Odin-Request': '1' };
    if (body) reqHeaders['Content-Type'] = 'application/json';
    res = await fetch(url, {
      method,
      headers: reqHeaders,
      body: body ? JSON.stringify({ ...body, observer, role }) : undefined,
    });
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : String(networkErr);
    await reportClientError({
      severity: 'error',
      source: 'ui:fetch',
      route: `${method} ${path}`,
      message: `Network request failed: ${msg}`,
    });
    showToast('Server Connection Error', 'error', msg, 'Inspect / Copy for AI', () => switchWorkspace('monitor'));
    const wrapped = new Error(msg);
    wrapped.handledByObservatory = true;
    throw wrapped;
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = { error: `HTTP ${res.status} (${res.statusText})` };
  }

  if (!res.ok || data?.error) {
    const errMsg = data?.error || `HTTP ${res.status}`;
    const plain = data?.plainEnglish || errMsg;
    showToast(
      `Error (${res.status})`,
      'error',
      plain,
      'Inspect / Copy for AI',
      () => switchWorkspace('monitor'),
    );
    fetch('/api/errors')
      .then((r) => r.json())
      .then((errPayload) => {
        if (appState) {
          appState.errorCounts = errPayload.counts;
          appState.recentErrors = errPayload.entries.slice(0, 20);
          renderTopMetrics(appState);
          if (activeWorkspace === 'monitor') renderMonitorWorkspace(appState);
        }
      })
      .catch(() => { });
    const wrapped = new Error(errMsg);
    wrapped.handledByObservatory = true;
    throw wrapped;
  }

  return data;
}

// State Hydration Helpers (Light + Full)
let appStateNeedsRefresh = false;

function applyLightweightIngestSummary(compact) {
  if (!compact || typeof compact !== 'object') return;
  appStateNeedsRefresh = true;
  const totalCards = compact.systemHealth?.totalCards ?? compact.vaultStatus?.cards;
  const totalLinks = compact.systemHealth?.totalLinks ?? compact.vaultStatus?.links;
  if (totalCards !== undefined) {
    const cEl = document.getElementById('metric-cards');
    if (cEl) cEl.textContent = `Cards: ${totalCards}`;
  }
  if (totalLinks !== undefined) {
    const lEl = document.getElementById('metric-links');
    if (lEl) lEl.textContent = `Links: ${totalLinks}`;
  }
  if (compact.tick !== undefined) {
    const tEl = document.getElementById('metric-tick');
    if (tEl) tEl.textContent = `Tick: ${compact.tick}`;
  }
  if (compact.canonicalHash) {
    const hEl = document.getElementById('metric-hash');
    if (hEl) hEl.textContent = `Canon: ${String(compact.canonicalHash).slice(0, 8)}`;
  }
  const vEl = document.getElementById('metric-vault');
  if (vEl && compact.vaultStatus) {
    const wsName = compact.activeWorkspace?.name || 'Default Canon Vault';
    vEl.textContent = `Vault: ${wsName} (${compact.vaultStatus.cards})`;
    vEl.className = `pill ${compact.vaultStatus.exists ? 'safe' : 'cyan'} clickable`;
  }
  if (compact.compression) {
    const mcEl = document.getElementById('metric-compression');
    if (mcEl) {
      mcEl.textContent = `Tokens: ${compact.compression.loreScriptTokens} vs ${compact.compression.rawTokens} (-${compact.compression.tokenSavingsPct}%)`;
    }
  }
  if (appState) {
    if (compact.canonicalHash) appState.canonicalHash = compact.canonicalHash;
    if (compact.tick !== undefined) appState.tick = compact.tick;
    if (compact.stage) appState.stage = compact.stage;
    if (compact.compression) appState.compression = compact.compression;
    if (compact.vaultStatus) appState.vaultStatus = compact.vaultStatus;
  }
}

// ── Navigation & Workspace Switching ─────────────────────────────────────────

function switchWorkspace(name) {
  activeWorkspace = name;
  const advWorkspaces = ['brain', 'graphwalks', 'monitor'];
  document.querySelectorAll('.nav-tab[data-workspace]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-workspace') === name);
  });
  const advBtn = document.getElementById('btn-nav-advanced');
  if (advBtn) {
    advBtn.classList.toggle('active', advWorkspaces.includes(name));
    advBtn.setAttribute('aria-expanded', 'false');
  }
  const advMenu = document.getElementById('nav-advanced-menu');
  if (advMenu) advMenu.style.display = 'none';
  document.querySelectorAll('.workspace').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `ws-${name}`);
  });
  if (appStateNeedsRefresh && name !== 'kmap') {
    appStateNeedsRefresh = false;
    api('/api/state')
      .then((st) => applyState(st, false))
      .catch(() => { });
    return;
  }
  if (appState) {
    renderActiveWorkspace();
  }
}

document.querySelectorAll('.nav-tab[data-workspace]').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchWorkspace(btn.getAttribute('data-workspace'));
  });
});

document.getElementById('btn-nav-advanced')?.addEventListener('click', (ev) => {
  ev.stopPropagation();
  const menu = document.getElementById('nav-advanced-menu');
  const btn = ev.currentTarget;
  if (!menu) return;
  const opening = menu.style.display === 'none' || menu.style.display === '';
  menu.style.display = opening ? 'flex' : 'none';
  btn?.setAttribute('aria-expanded', opening ? 'true' : 'false');
});

document.addEventListener('click', (ev) => {
  const menu = document.getElementById('nav-advanced-menu');
  const group = ev.target?.closest?.('.nav-advanced-group');
  if (menu && !group && menu.style.display !== 'none') {
    menu.style.display = 'none';
    document.getElementById('btn-nav-advanced')?.setAttribute('aria-expanded', 'false');
  }
});

document.getElementById('kmap-btn-goto-chat')?.addEventListener('click', () => {
  switchWorkspace('chat');
});

document.getElementById('metric-telemetry')?.addEventListener('click', () => {
  switchWorkspace('monitor');
  setTimeout(() => {
    document.getElementById('mon-telemetry-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    refreshLiveTelemetry();
  }, 40);
});

document.getElementById('metric-errors').addEventListener('click', () => {
  switchWorkspace('monitor');
});

// ── Brain Stage Pulses & Graph Rendering ─────────────────────────────────────

function spawnPulse(axonId, color) {
  const pathEl = document.getElementById(axonId);
  const layer = document.getElementById('pulses-layer');
  if (!pathEl || !layer || typeof pathEl.getTotalLength !== 'function') return;
  const len = pathEl.getTotalLength();
  const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  dot.setAttribute('r', '5');
  dot.setAttribute('fill', color);
  dot.setAttribute('filter', 'url(#glow)');
  layer.appendChild(dot);

  const start = performance.now();
  const duration = 620;
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const pt = pathEl.getPointAtLength(t * len);
    dot.setAttribute('cx', pt.x);
    dot.setAttribute('cy', pt.y);
    dot.setAttribute('opacity', String(1 - t * 0.2));
    if (t < 1) {
      requestAnimationFrame(frame);
    } else {
      dot.remove();
    }
  }
  requestAnimationFrame(frame);
}

const ymirPanelCache = {
  loading: false,
  fetchedAt: 0,
  state: null,
  queue: null,
  thoughts: null,
  lastFeedback: null,
};

const cortexPanelCache = {
  loading: false,
  fetchedAt: 0,
  state: null,
  audit: null,
  lastDecision: null,
  lastVerify: null,
};

function focusBrainOrganTab(tabName, nodeName = null) {
  if (nodeName) {
    selectedNode = nodeName;
    document.querySelectorAll('.cortex-node').forEach((n) => {
      n.classList.toggle('selected', n.getAttribute('data-node') === nodeName);
    });
  }
  activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.getAttribute('data-tab') === tabName);
  });
  if (appState) renderInspector(appState);
}

async function refreshYmirInspectorData(force = false) {
  if (ymirPanelCache.loading) return;
  if (!force && Date.now() - ymirPanelCache.fetchedAt < 2000 && ymirPanelCache.state) return;
  ymirPanelCache.loading = true;
  try {
    const [sRes, qRes, tRes] = await Promise.all([
      api('/api/ymir/state', 'GET'),
      api('/api/ymir/queue', 'GET'),
      api('/api/ymir/thoughts?limit=40', 'GET'),
    ]);
    ymirPanelCache.state = sRes;
    ymirPanelCache.queue = qRes;
    ymirPanelCache.thoughts = tRes;
    ymirPanelCache.fetchedAt = Date.now();
  } catch {
    // non-fatal
  } finally {
    ymirPanelCache.loading = false;
  }
  if (appState && (activeTab === 'ymir' || selectedNode === 'ymir' || activeWorkspace === 'yggdrasil')) {
    renderInspector(appState);
    if (activeWorkspace === 'yggdrasil' && appState.whispers) {
      renderYmirWhisperStrip(appState);
    }
  }
}

async function refreshCortexInspectorData(force = false) {
  if (cortexPanelCache.loading) return;
  if (!force && Date.now() - cortexPanelCache.fetchedAt < 2000 && cortexPanelCache.state) return;
  cortexPanelCache.loading = true;
  try {
    const [sRes, aRes] = await Promise.all([
      api('/api/cortex/state', 'GET'),
      api('/api/cortex/audit', 'GET'),
    ]);
    cortexPanelCache.state = sRes;
    cortexPanelCache.audit = aRes;
    cortexPanelCache.fetchedAt = Date.now();
  } catch {
    // non-fatal
  } finally {
    cortexPanelCache.loading = false;
  }
  if (appState && (activeTab === 'cortex' || selectedNode === 'cortex')) {
    renderInspector(appState);
  }
}

function animateStagePulses(stage) {
  if (stage === 'yggdrasil-planned' || stage === 'yggdrasil-committed') {
    spawnPulse('axon-yggdrasil-textacy', '#14b8a6');
    setTimeout(() => spawnPulse('axon-textacy-muninn', '#22d3ee'), 180);
    setTimeout(() => spawnPulse('axon-muninn-huginn', '#10b981'), 340);
    setTimeout(() => spawnPulse('axon-muninn-cortex', '#22d3ee'), 380);
    if (stage === 'yggdrasil-committed') {
      setTimeout(() => spawnPulse('axon-core-journal', '#10b981'), 500);
      setTimeout(() => spawnPulse('axon-cortex-journal', '#10b981'), 540);
    }
  } else if (stage === 'ingested') {
    spawnPulse('axon-textacy-muninn', '#22d3ee');
    setTimeout(() => spawnPulse('axon-muninn-huginn', '#10b981'), 220);
    setTimeout(() => spawnPulse('axon-muninn-cortex', '#22d3ee'), 260);
  } else if (stage === 'swarmed' || stage === 'valkyrie_fork') {
    spawnPulse('axon-huginn-drives', '#a78bfa');
    spawnPulse('axon-huginn-ymir', '#a78bfa');
    spawnPulse('axon-huginn-norn', '#f5b841');
    setTimeout(() => {
      spawnPulse('axon-ymir-promises', '#f5b841');
      spawnPulse('axon-norn-alpha', '#ef4444');
      spawnPulse('axon-norn-beta', '#22d3ee');
      spawnPulse('axon-norn-gamma', '#f5b841');
      spawnPulse('axon-norn-tracery', '#f5b841');
    }, 250);
  } else if (stage === 'merged' || stage === 'undone' || stage === 'executed') {
    spawnPulse('axon-winner-core', '#f5b841');
    setTimeout(() => spawnPulse('axon-core-journal', '#10b981'), 240);
    setTimeout(() => spawnPulse('axon-cortex-journal', '#10b981'), 280);
  }
}

function populateFocalCardSelect(selectEl, cards, preferredNuid) {
  if (!selectEl) return;
  const current = selectEl.value;
  const list = Array.isArray(cards) ? cards : [];
  if (list.length === 0) {
    if (selectEl.dataset.optHash !== 'empty') {
      selectEl.innerHTML = '<option value="">No visible cards in vault</option>';
      selectEl.dataset.optHash = 'empty';
    }
    return;
  }
  const currentCard = current ? list.find((c) => c.nuid === current) : null;
  const preferredCard = preferredNuid ? list.find((c) => c.nuid === preferredNuid) : null;
  const targetVal = currentCard?.nuid ?? preferredCard?.nuid ?? list[0].nuid;
  const SELECT_CAP = 250;
  let bounded;
  if (list.length <= SELECT_CAP) {
    bounded = list;
  } else {
    bounded = [];
    const seen = new Set();
    for (const pinned of [currentCard, preferredCard]) {
      if (pinned && !seen.has(pinned.nuid)) {
        seen.add(pinned.nuid);
        bounded.push(pinned);
      }
    }
    for (const c of list) {
      if (bounded.length >= SELECT_CAP) break;
      if (!seen.has(c.nuid)) {
        seen.add(c.nuid);
        bounded.push(c);
      }
    }
  }
  const optHash = `${list.length}:${bounded.map((c) => c.nuid).join('|')}`;
  if (selectEl.dataset.optHash !== optHash) {
    selectEl.innerHTML = bounded
      .map((c) => `<option value="${escapeHtml(c.nuid)}">${escapeHtml(c.title)} [${escapeHtml(c.sig)}] (${escapeHtml(c.nuid)})</option>`)
      .join('');
    selectEl.dataset.optHash = optHash;
  }
  selectEl.value = targetVal;
}

function computeHeapDisplay(heapUsedMB, heapCapMB) {
  const used = Number.isFinite(Number(heapUsedMB)) ? Number(heapUsedMB) : 0;
  const cap = Number.isFinite(Number(heapCapMB)) && Number(heapCapMB) > 0 ? Math.round(Number(heapCapMB)) : null;
  const pct = cap ? Math.min(100, Math.round((used / cap) * 100)) : 0;
  const pillClass = !cap ? 'safe' : pct >= 90 ? 'crimson' : pct >= 80 ? 'gold' : 'safe';
  const barColor = !cap ? 'var(--cyan)' : pct >= 90 ? 'var(--crimson)' : pct >= 80 ? 'var(--gold)' : 'var(--cyan)';
  const badgeText = cap ? `Heap: ${used} / ${cap} MB` : `Heap: ${used} MB`;
  const valueText = cap ? `${used} / ${cap} MB` : `${used} MB`;
  return { used, cap, pct, pillClass, barColor, badgeText, valueText };
}

function renderTopMetrics(st) {
  const totalCardNum = st.totalVisibleCards ?? st.systemHealth?.totalCards ?? st.vaultStatus?.cards ?? st.cards?.length ?? 0;
  const totalLinkNum = st.totalVisibleLinks ?? st.systemHealth?.totalLinks ?? st.vaultStatus?.links ?? st.links?.length ?? 0;
  document.getElementById('metric-cards').textContent = `Cards: ${totalCardNum}`;
  document.getElementById('metric-links').textContent = `Links: ${totalLinkNum}`;
  document.getElementById('metric-tick').textContent = `Tick: ${st.tick}`;
  document.getElementById('metric-hash').textContent = `Canon: ${st.canonicalHash.slice(0, 8)}`;

  if (st.systemHealth?.heapUsedMB !== undefined) {
    const heapEl = document.getElementById('metric-heap');
    if (heapEl) {
      const hd = computeHeapDisplay(st.systemHealth.heapUsedMB, st.systemHealth.heapCapMB);
      heapEl.textContent = hd.badgeText;
      heapEl.className = `pill ${hd.pillClass}`;
    }
  }

  const vEl = document.getElementById('metric-vault');
  if (vEl && st.vaultStatus) {
    const wsName = st.activeWorkspace?.name || 'Default Canon Vault';
    vEl.textContent = `Vault: ${wsName} (${st.vaultStatus.cards})`;
    vEl.className = `pill ${st.vaultStatus.exists ? 'safe' : 'cyan'} clickable`;
  }
  const wsActivePill = document.getElementById('ws-active-pill');
  if (wsActivePill && st.activeWorkspace) {
    wsActivePill.textContent = `Active: ${st.activeWorkspace.name} [${st.activeWorkspace.id}]`;
  }

  const refEl = document.getElementById('metric-refinery');
  if (refEl && st.vaultStatus) {
    refEl.textContent = `Refinery: ${st.vaultStatus.refineryCount} SFT`;
  }

  const whCount = Array.isArray(st.whispers) ? st.whispers.length : (st.systemHealth?.activeWhispers ?? 0);
  const wr = st.whisperRunner;
  const whBtn = document.getElementById('metric-whispers');
  if (whBtn) {
    whBtn.textContent = wr?.running
      ? `Whispers: ${whCount} (${wr.processedInRun}/${wr.maxPerRun} Auto)`
      : `Whispers: ${whCount}`;
    whBtn.className = `pill ${wr?.running ? 'whisper-active' : whCount > 0 ? 'gold' : ''} clickable`;
  }
  const chatWhSum = document.getElementById('chat-whisper-summary');
  if (chatWhSum) {
    const stagedCnt = wr?.stagedCount ?? 0;
    chatWhSum.textContent = `Whispers: ${whCount} active${stagedCnt ? ` (${stagedCnt} staged)` : ''} • Auto: ${wr?.running ? `Running (${wr.processedInRun}/${wr.maxPerRun})` : 'Off'}`;
  }

  if (st.compression) {
    document.getElementById('metric-compression').textContent =
      `Tokens: ${st.compression.loreScriptTokens} vs ${st.compression.rawTokens} (-${st.compression.tokenSavingsPct}%)`;
  } else {
    document.getElementById('metric-compression').textContent = `Synsets: ${st.vaultStatus?.yggdrasilSynsets ?? '--'}`;
  }

  const errBtn = document.getElementById('metric-errors');
  const errCount = st.errorCounts?.error ?? 0;
  const warnCount = st.errorCounts?.warn ?? 0;
  if (errCount > 0) {
    errBtn.className = 'pill crimson clickable pulse';
    errBtn.textContent = `${errCount} Error${errCount === 1 ? '' : 's'}`;
  } else if (warnCount > 0) {
    errBtn.className = 'pill warn clickable';
    errBtn.textContent = `${warnCount} Warn`;
  } else {
    errBtn.className = 'pill safe clickable';
    errBtn.textContent = '0 Errors';
  }
}

function renderGraph(st) {
  renderTopMetrics(st);
  populateFocalCardSelect(document.getElementById('brain-focal-select'), st.cards, st.scenario?.focalNuid);

  const synCount = st.vaultStatus?.yggdrasilSynsets ?? 0;
  const totalCards = st.totalVisibleCards ?? st.vaultStatus?.cards ?? st.cards?.length ?? 0;
  document.getElementById('sub-yggdrasil').textContent = `${synCount} syn • ${totalCards} cards`;

  const sigTypes = Object.keys(st.sigDistribution ?? {}).length;
  const svoCount = st.textacy?.svoTriples?.length ?? 0;
  document.getElementById('sub-textacy').textContent = `${sigTypes} SIGs • ${svoCount} SVO`;

  const indexed = st.vaultStatus?.semanticIndexedCards ?? totalCards;
  document.getElementById('sub-muninn').textContent = st.compression
    ? `${indexed} idx • -${st.compression.tokenSavingsPct}%`
    : `${indexed} indexed`;

  const huginnBadge = document.getElementById('huginn-status');
  const sealedCount = st.observerView?.sealedNodeCount ?? 0;
  if (!st.observerView.allowed) {
    huginnBadge.className = 'pill crimson';
    huginnBadge.textContent = `Huginn Blocked (${st.observerView.observer})`;
    document.getElementById('sub-huginn').textContent = 'FAIL-CLOSED';
    document.querySelector('[data-node="huginn"] .node-ring')?.setAttribute('stroke', '#ef4444');
  } else if (st.observerView.secretVisible) {
    huginnBadge.className = 'pill safe';
    huginnBadge.textContent = `Huginn: Author (${sealedCount} sealed)`;
    document.getElementById('sub-huginn').textContent = `${sealedCount} sealed • Author`;
    document.querySelector('[data-node="huginn"] .node-ring')?.setAttribute('stroke', '#10b981');
  } else {
    huginnBadge.className = 'pill cyan';
    huginnBadge.textContent = 'Huginn Filtered: Secrets Stripped';
    document.getElementById('sub-huginn').textContent = 'Filtered Lens';
    document.querySelector('[data-node="huginn"] .node-ring')?.setAttribute('stroke', '#22d3ee');
  }

  const organs = st.cognitiveOrgans ?? {};
  const ymir = organs.ymir ?? {};
  const cortex = organs.cortex ?? {};
  const rsp = organs.rsp ?? {};
  const promiseBook = organs.promiseBook ?? {};

  const subDrivesEl = document.getElementById('sub-drives');
  if (subDrivesEl) {
    const tbdCnt = (st.cards ?? []).filter((c) => c.hasTbd).length;
    subDrivesEl.textContent = `RSP:${rsp.stressMilli ?? 0} • ${tbdCnt} TBD`;
  }

  const subYmirEl = document.getElementById('sub-ymir');
  if (subYmirEl) {
    const used = ymir.proposalsUsed ?? 0;
    const budget = ymir.proposalBudget ?? 3;
    subYmirEl.textContent = `${ymir.mood ?? 'Idle'} • ${used}/${budget} • ${ymir.mode ?? 'propose_only'}`;
  }
  const ymirHudPill = document.getElementById('ymir-hud-pill');
  if (ymirHudPill) {
    const pend = ymir.overlayCounts?.pending ?? 0;
    ymirHudPill.textContent = `Ymir: ${ymir.mood ?? 'Idle'} • ${ymir.mode ?? 'propose_only'}${pend ? ` (${pend} staged)` : ''}`;
  }

  const subCortexEl = document.getElementById('sub-cortex');
  if (subCortexEl) {
    subCortexEl.textContent = `${cortex.fitCount ?? 0} fit • ${cortex.caseCount ?? 0} cases • ${cortex.sproutCount ?? 0}/6 spr`;
  }
  const cortexHudPill = document.getElementById('cortex-hud-pill');
  if (cortexHudPill) {
    cortexHudPill.textContent = `Cortex: ${cortex.fitCount ?? 0} fit • ${cortex.sproutCount ?? 0}/${promiseBook.maxSprouts ?? 6} sprouts${cortex.frozen ? ' (FROZEN)' : ''}`;
    cortexHudPill.className = `pill ${cortex.frozen ? 'warn' : 'cyan'} clickable`;
  }

  const subPromisesEl = document.getElementById('sub-promises');
  if (subPromisesEl) {
    subPromisesEl.textContent = `Share≤${promiseBook.maxWantShareMilli ?? 300} • Spr≤${promiseBook.maxSprouts ?? 6}`;
  }

  const skillCount = (st.cards ?? []).filter((c) => c.sig === 'SKL').length;
  document.getElementById('sub-norn').textContent = `12 @ACT • ${skillCount} SKL`;
  document.getElementById('sub-refinery').textContent = `${st.vaultStatus?.refineryCount ?? 0} SFT/DPO`;
  document.getElementById('sub-journal').textContent = `seq:${st.journalCount} (${st.journalValid ? 'VALID' : 'ERR'})`;

  const axonIds = [
    'axon-yggdrasil-textacy',
    'axon-textacy-muninn',
    'axon-muninn-huginn',
    'axon-muninn-cortex',
    'axon-huginn-cortex',
    'axon-huginn-ymir',
    'axon-ymir-promises',
    'axon-promises-norn',
    'axon-huginn-drives',
    'axon-huginn-norn',
    'axon-drives-norn',
    'axon-cortex-norn',
    'axon-norn-alpha',
    'axon-norn-beta',
    'axon-norn-gamma',
    'axon-winner-core',
    'axon-norn-tracery',
    'axon-cortex-journal',
    'axon-core-journal',
  ];
  axonIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.className.baseVal = 'axon';
  });

  if (totalCards > 1 || st.stage !== 'idle') {
    document.getElementById('axon-yggdrasil-textacy')?.classList.add('active-teal');
    document.getElementById('axon-textacy-muninn')?.classList.add('active-cyan');
    document.getElementById('axon-muninn-huginn')?.classList.add(st.observerView.allowed ? 'active-emerald' : 'failed');
    document.getElementById('axon-muninn-cortex')?.classList.add('active-cyan');
    document.getElementById('axon-huginn-cortex')?.classList.add(st.observerView.allowed ? 'active-emerald' : 'failed');
    document.getElementById('axon-core-journal')?.classList.add('active-emerald');
  }
  if ((ymir.mood && ymir.mood !== 'Idle') || (ymir.thoughtCount ?? 0) > 0) {
    document.getElementById('axon-huginn-ymir')?.classList.add('active-violet');
    document.getElementById('axon-ymir-promises')?.classList.add('active-gold');
    document.getElementById('axon-promises-norn')?.classList.add('active-gold');
  }
  if ((cortex.fitCount ?? 0) > 0 || (cortex.caseCount ?? 0) > 0 || (cortex.ramRingCount ?? 0) > 0) {
    document.getElementById('axon-cortex-norn')?.classList.add('active-cyan');
    document.getElementById('axon-cortex-journal')?.classList.add('active-emerald');
  }

  const forkLastRound = st.lastFork?.rounds?.[st.lastFork.rounds.length - 1];
  const branchMap = st.swarm?.branches ?? forkLastRound?.branches ?? [];
  const winIdx = branchMap.findIndex((b) => b.branchId === st.swarm?.winnerBranchId);
  const winnerAxonEl = document.getElementById('axon-winner-core');
  if (winnerAxonEl) {
    const winnerPaths = [
      'M 855 175 C 745 255, 595 365, 505 510',
      'M 855 325 C 745 385, 600 445, 505 510',
      'M 855 475 C 725 565, 565 545, 505 510',
    ];
    winnerAxonEl.setAttribute('d', winnerPaths[winIdx >= 0 ? winIdx : 1]);
  }
  const defaultTitles = ['SKULD • EXPLORE', 'EIR • REPAIR', 'SIGRÚN • VERIFY'];
  const bAxons = ['axon-norn-alpha', 'axon-norn-beta', 'axon-norn-gamma'];
  for (let i = 0; i < 3; i += 1) {
    const titleEl = document.getElementById(`b${i}-title`);
    const subEl = document.getElementById(`b${i}-sub`);
    const rect = document.querySelector(`#node-branch-${i} .node-ring`);
    const b = branchMap[i];
    if (!b) {
      titleEl.textContent = defaultTitles[i];
      subEl.textContent = 'Ready';
      rect?.setAttribute('stroke', '#334155');
    } else {
      titleEl.textContent = b.branchId.toUpperCase().slice(0, 18);
      subEl.textContent = `${b.score.totalScore}/100 • ${b.score.verdict.replace('_', ' ')}`;
      const isWinner = b.branchId === st.swarm?.winnerBranchId;
      const ax = document.getElementById(bAxons[i]);
      if (b.score.verdict === 'failed') {
        rect?.setAttribute('stroke', '#ef4444');
        ax?.classList.add('failed');
      } else if (isWinner || b.score.totalScore >= 80) {
        rect?.setAttribute('stroke', '#f5b841');
        ax?.classList.add('active-gold');
      } else {
        rect?.setAttribute('stroke', '#22d3ee');
        ax?.classList.add('active-cyan');
      }
    }
  }

  if (branchMap.length > 0) {
    document.getElementById('axon-huginn-drives')?.classList.add('active-cyan');
    document.getElementById('axon-huginn-norn')?.classList.add('active-gold');
    document.getElementById('axon-norn-tracery')?.classList.add('active-gold');
    if (st.stage === 'merged' || st.lastFork?.canonicalized) {
      document.getElementById('axon-winner-core')?.classList.add('active-gold');
    }
  }

  const voiceEl = document.getElementById('voice-output');
  if (st.lastSynthesis?.prose) {
    const msg = `[${st.lastSynthesis.mode}] ${st.lastSynthesis.prose}`;
    voiceEl.textContent = msg;
    voiceEl.title = `${msg} (Click to expand/collapse)`;
  } else if (voiceEl) {
    const vStat = st.vaultStatus;
    voiceEl.textContent = `Vault: ${totalCards} card(s), ${st.links?.length ?? 0} link(s), ${synCount} Yggdrasil synsets, ${vStat?.refineryCount ?? 0} Refinery SFT records (${vStat?.exists ? 'Saved on disk' : 'Session only'}).`;
    voiceEl.title = '';
    voiceEl.classList.remove('expanded');
  }
}

function renderYmirOrganPanel(container, st) {
  if (!ymirPanelCache.state && !ymirPanelCache.loading) {
    refreshYmirInspectorData(true);
  }
  const snap = ymirPanelCache.state?.snapshot ?? st.cognitiveOrgans?.ymir ?? {};
  const cal = ymirPanelCache.state?.calibration ?? st.cognitiveOrgans?.ymir?.calibration ?? {};
  const overlay = ymirPanelCache.state?.overlay ?? [];
  const appliedDirs = ymirPanelCache.state?.appliedDirectives ?? st.cognitiveOrgans?.appliedDirectives ?? [];
  const effDirs = ymirPanelCache.state?.effectiveDirectives ?? st.cognitiveOrgans?.effectiveDirectives ?? null;
  const yQueue = ymirPanelCache.queue?.ymirQueue ?? [];
  const mainYmirCount = ymirPanelCache.queue?.mainWhisperYmirItems?.length ?? 0;
  const thoughts = (ymirPanelCache.thoughts?.thoughtLog ?? []).slice(-10).reverse();
  const diary = (ymirPanelCache.thoughts?.lessonDiary ?? []).slice(-6).reverse();
  const fb = ymirPanelCache.lastFeedback;

  container.innerHTML = `
    <div class="telemetry-block">
      <div class="telemetry-title">
        <span>YMIR ORGAN • DUAL-QUEUE ARCHITECT</span>
        <span class="pill violet">${escapeHtml(snap.mood ?? 'Idle')}</span>
      </div>
      <div class="organ-kpi-grid">
        <div class="organ-kpi"><div class="organ-kpi-label">Mode</div><div class="organ-kpi-val">${escapeHtml(snap.mode ?? 'propose_only')}</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">Proposals Used</div><div class="organ-kpi-val">${snap.proposalsUsed ?? 0} / ${snap.proposalBudget ?? 3}</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">ECE / Gap Drive</div><div class="organ-kpi-val">${cal.eceMilli ?? 0}m / ${cal.gapDriveMilli ?? 0}m</div></div>
      </div>
      ${effDirs ? `
      <div class="row" style="gap:4px; flex-wrap:wrap; margin-top:6px;">
        <span class="pill cyan" style="font-size:9.5px;">TBD Sink=${effDirs.rumorTbdSinkMilli}m</span>
        <span class="pill gold" style="font-size:9.5px;">ConfCap=${effDirs.confidenceCapMilli}m</span>
        <span class="pill teal" style="font-size:9.5px;">MaxShare=${effDirs.maxFocusShareMilli}m</span>
        <span class="pill" style="font-size:9.5px;">Applied=${appliedDirs.length}</span>
      </div>` : ''}
      <div class="organ-mini-btn-row" style="margin-top:8px;">
        <button id="ymir-btn-mode-propose" class="sm ${snap.mode === 'propose_only' ? 'cyan' : ''}" type="button">Propose Only</button>
        <button id="ymir-btn-mode-auto" class="sm ${snap.mode === 'auto' ? 'emerald' : ''}" type="button">Auto Mode</button>
        <button id="ymir-btn-tick" class="sm violet" type="button">Step Mood FSM</button>
        <button id="ymir-btn-refresh" class="sm" type="button">Refresh</button>
      </div>
      <div class="muted" style="font-size:10.5px; margin-top:6px;">
        Dual Queue: <strong>${yQueue.length}</strong> in Ymir Queue • <strong>${mainYmirCount}</strong> in Main [YMIR] Whisper Feed
      </div>
      ${fb ? `<div style="margin-top:6px; padding:6px 8px; border-radius:6px; font-size:11px; border:1px solid ${fb.ok ? 'rgba(16,185,129,0.45)' : 'rgba(239,68,68,0.5)'}; background:${fb.ok ? 'rgba(16,185,129,0.1)' : 'rgba(127,29,29,0.22)'};">${escapeHtml(fb.message)}</div>` : ''}
    </div>

    <div class="telemetry-block">
      <div class="telemetry-title"><span>SANDBOX LORESCRIPT v5.0 PROPOSAL</span><span>Promise Book Verified</span></div>
      <textarea id="ymir-draft-input" rows="3" placeholder="---\nlorescript: &quot;5.0&quot;\n---\n$RumorTbdSink = [200]"></textarea>
      <div class="organ-mini-btn-row" style="margin-top:6px;">
        <button id="ymir-btn-propose" class="sm gold" type="button">Test in Sandbox &amp; Queue</button>
        <button id="ymir-btn-fill-illegal" class="sm crimson" type="button" title="Test Promise Book brake against illegal $MaxWantShare=[900]">Test Promise Brake (422)</button>
      </div>
    </div>

    <div class="telemetry-block">
      <div class="telemetry-title"><span>VERSIONED OVERLAY CANDIDATES</span><span>${overlay.length} total</span></div>
      ${overlay.length === 0 ? '<div class="muted" style="font-size:11px;">No Ymir overlay drafts evaluated yet. Click Step Mood FSM or Test in Sandbox.</div>' : overlay.slice(-5).reverse().map((ov) => `
        <div class="kv-row" style="flex-direction:column; align-items:stretch; gap:4px; padding:6px 0;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>v${ov.version} • ${escapeHtml(ov.proposalId)}</strong>
            <span class="pill ${ov.approvalState === 'approved' ? 'safe' : ov.approvalState === 'dismissed' ? 'crimson' : 'gold'}" style="font-size:9.5px;">${escapeHtml(ov.approvalState)}</span>
          </div>
          <div class="muted" style="font-size:10.5px;">want=${escapeHtml(ov.wantId)} • share=${ov.attentionShareMilli}m • trace=${escapeHtml(ov.traceRef)}</div>
          ${ov.draftLoreScript ? `<details style="margin-top:2px;"><summary class="muted" style="font-size:10px; cursor:pointer;">LoreScript Draft</summary><pre class="code" style="font-size:10px; max-height:90px; overflow:auto; margin-top:4px;">${escapeHtml(ov.draftLoreScript)}</pre></details>` : ''}
          ${ov.approvalState === 'pending' ? `
            <div class="row" style="gap:6px;">
              <button type="button" class="sm emerald" data-ymir-approve="${ov.version}">Approve</button>
              <button type="button" class="sm crimson" data-ymir-dismiss="${ov.version}">Dismiss</button>
            </div>
          ` : ''}
        </div>
      `).join('')}
    </div>

    <div class="telemetry-block">
      <div class="telemetry-title"><span>OBSERVABLE THOUGHT STREAM &amp; DIARY</span><span>${thoughts.length} thoughts • ${diary.length} lessons</span></div>
      <pre class="code" style="max-height:140px; overflow:auto;">${escapeHtml(thoughts.map((t) => `#${t.seq} [t${t.tick} ${t.moodBefore ?? 'Idle'}->${t.moodAfter ?? 'Idle'}] (${t.phase ?? 'step'}/${t.guard ?? 'ok'}): ${t.summary ?? ''}`).join('\n') || 'No thoughts logged yet.')}</pre>
      ${diary.length > 0 ? `<pre class="code" style="margin-top:6px; color:#fca5a5; max-height:95px; overflow:auto;">${escapeHtml(diary.map((l) => `[${l.category}] (${l.wantId ?? 'want'}): ${l.reason ?? ''}`).join('\n'))}</pre>` : ''}
    </div>
  `;

  document.getElementById('ymir-btn-refresh')?.addEventListener('click', () => refreshYmirInspectorData(true));
  document.getElementById('ymir-btn-mode-propose')?.addEventListener('click', async () => {
    await api('/api/ymir/mode', 'POST', { mode: 'propose_only' });
    ymirPanelCache.lastFeedback = { ok: true, message: 'Switched Ymir mode to propose_only (dual-queue staging).' };
    applyState(await api('/api/state'));
    refreshYmirInspectorData(true);
  });
  document.getElementById('ymir-btn-mode-auto')?.addEventListener('click', async () => {
    await api('/api/ymir/mode', 'POST', { mode: 'auto' });
    ymirPanelCache.lastFeedback = { ok: true, message: 'Switched Ymir mode to auto (auto_active + mirrored Whisper).' };
    applyState(await api('/api/state'));
    refreshYmirInspectorData(true);
  });
  document.getElementById('ymir-btn-tick')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const res = await api('/api/ymir/tick', 'POST', { resetBudget: true });
      ymirPanelCache.lastFeedback = {
        ok: true,
        message: `Mood: ${res.step?.moodBefore} -> ${res.step?.moodAfter} (drive=${res.step?.selection?.selectedDrive ?? 'none'}).`,
      };
      applyState(await api('/api/state'), true);
      window.OdinKnowledgeMap?.emitThinkingPulse?.('ymir');
      await refreshYmirInspectorData(true);
    } finally {
      btn.disabled = false;
    }
  });
  document.getElementById('ymir-btn-fill-illegal')?.addEventListener('click', () => {
    const el = document.getElementById('ymir-draft-input');
    if (el) el.value = '---\nlorescript: "5.0"\n---\n$MaxWantShare = [900]\n';
  });
  document.getElementById('ymir-btn-propose')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const draftLoreScript =
      document.getElementById('ymir-draft-input')?.value?.trim() ||
      '---\nlorescript: "5.0"\n---\n$RumorTbdSink = [200]\n';
    btn.disabled = true;
    try {
      const resp = await fetch('/api/ymir/propose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draftLoreScript,
          wantId: 'calibration_gap',
          traceRef: 'ui:inspector',
          resetBudget: true,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        ymirPanelCache.lastFeedback = {
          ok: false,
          message: `Blocked (${resp.status}): ${json.reason || json.blocker || 'Rejected by Promise Book / Ymir Sandbox'}`,
        };
      } else {
        ymirPanelCache.lastFeedback = {
          ok: true,
          message: `Staged v${json.overlayEntry?.version ?? '?'} in both Ymir & Main Whisper queues.`,
        };
      }
      applyState(await api('/api/state'));
      window.OdinKnowledgeMap?.emitThinkingPulse?.('ymir');
      await refreshYmirInspectorData(true);
    } finally {
      btn.disabled = false;
    }
  });
  container.querySelectorAll('[data-ymir-approve]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const version = Number(btn.getAttribute('data-ymir-approve'));
      await api('/api/ymir/approve', 'POST', { version });
      ymirPanelCache.lastFeedback = { ok: true, message: `Approved Ymir overlay v${version}.` };
      applyState(await api('/api/state'));
      refreshYmirInspectorData(true);
    });
  });
  container.querySelectorAll('[data-ymir-dismiss]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const version = Number(btn.getAttribute('data-ymir-dismiss'));
      await api('/api/ymir/dismiss', 'POST', { version, reason: 'Dismissed in Brain Inspector' });
      ymirPanelCache.lastFeedback = { ok: true, message: `Dismissed Ymir overlay v${version}.` };
      applyState(await api('/api/state'));
      refreshYmirInspectorData(true);
    });
  });
}

function renderCortexGarPanel(container, st) {
  if (!cortexPanelCache.state && !cortexPanelCache.loading) {
    refreshCortexInspectorData(true);
  }
  const tel = cortexPanelCache.state?.telemetry ?? st.cognitiveOrgans?.cortex ?? {};
  const auditDiskLines = cortexPanelCache.state?.auditDiskLines ?? st.cognitiveOrgans?.cortex?.auditDiskLines ?? 0;
  const ring = (cortexPanelCache.audit?.ringEvents ?? []).slice(-10).reverse();
  const lastDec = cortexPanelCache.lastDecision;
  const lastVer = cortexPanelCache.lastVerify;
  const defaultSeed = st.scenario?.focalTitle || 'Odin Core';

  container.innerHTML = `
    <div class="telemetry-block">
      <div class="telemetry-title">
        <span>SITUATIONAL CORTEX • GAR ENGINE</span>
        <span class="pill ${tel.frozen ? 'warn' : 'cyan'}">${tel.frozen ? 'FROZEN' : `Day ${tel.day ?? 0}`}</span>
      </div>
      <div class="organ-kpi-grid">
        <div class="organ-kpi"><div class="organ-kpi-label">Fit Notes</div><div class="organ-kpi-val">${tel.fitCount ?? 0} / 2000</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">Cases / Contexts</div><div class="organ-kpi-val">${tel.caseCount ?? 0} / ${tel.contextCount ?? 0}</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">Overlay Sprouts</div><div class="organ-kpi-val">${tel.sproutCount ?? 0} / 6</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">Heb Overlay</div><div class="organ-kpi-val">${tel.overlayCount ?? 0} (Dorm:${tel.dormantCount ?? 0})</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">RAM Ring / 256</div><div class="organ-kpi-val">${tel.ramRingCount ?? 0}</div></div>
        <div class="organ-kpi"><div class="organ-kpi-label">Disk JSONL</div><div class="organ-kpi-val">${auditDiskLines} lines</div></div>
      </div>
      <div class="organ-mini-btn-row" style="margin-top:8px;">
        <button id="cortex-btn-toggle-freeze" class="sm ${tel.frozen ? 'emerald' : 'warn'}" type="button">${tel.frozen ? 'Unfreeze Learning' : 'Freeze Learning'}</button>
        <button id="cortex-btn-refresh" class="sm" type="button">Refresh Audit</button>
        <span class="muted" style="font-size:10px;">Hash: <code>${escapeHtml(tel.stateHash ?? '--------')}</code></span>
      </div>
    </div>

    <div class="telemetry-block">
      <div class="telemetry-title"><span>REAL-GRAPH GAR DECISION (5-STAGE LOOP)</span><span>OOD + Secrecy Gated</span></div>
      <div class="muted" style="font-size:10.5px; margin-bottom:6px;">Runs Guess → Huginn Crawl → Tier 1/3 Ask Ladder → Muninn Prune → Judge without touching canon <code>weightMilli</code>.</div>
      <label class="field-label" for="cortex-seeds-input">Seeds (comma-separated card titles)</label>
      <input id="cortex-seeds-input" type="text" value="${escapeHtml(defaultSeed)}" style="width:100%; margin-bottom:5px;" />
      <label class="field-label" for="cortex-clues-input">Visible Clues (tag=weight, optional)</label>
      <input id="cortex-clues-input" type="text" placeholder="e.g. smells_foul=900, iron_grate=800" style="width:100%; margin-bottom:5px;" />
      <label class="field-label" for="cortex-outcomes-input">Optional Outcome Keys (comma-separated)</label>
      <input id="cortex-outcomes-input" type="text" placeholder="Leave blank for @ACT / outcome tags" style="width:100%; margin-bottom:6px;" />
      <button id="cortex-btn-decide" class="sm cyan" type="button" style="width:100%;">Run Real-Graph GAR Decision</button>
      ${lastDec ? `
        <div style="margin-top:8px; font-size:11px; border-top:1px solid rgba(148,163,184,0.16); padding-top:6px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong>Pick: <code>${escapeHtml(lastDec.pick ?? 'none')}</code></strong>
            <span class="pill ${lastDec.isNovelOod ? 'gold' : 'safe'}" style="font-size:9.5px;">${lastDec.isNovelOod ? 'OOD NOVEL' : 'IN-DIST'}</span>
          </div>
          <div class="muted" style="font-size:10.5px; margin-top:2px;">Visited: ${lastDec.stats?.visitedNodes ?? 0} • Desk: ${lastDec.stats?.deskSize ?? 0} • Blocked by Secrecy: ${lastDec.stats?.blockedBySecrecy ?? 0}</div>
          ${lastDec.receipt ? `<div style="margin-top:4px;"><strong>Cycle-Free Receipt:</strong> <code>${escapeHtml(lastDec.receipt)}</code></div>` : ''}
          ${lastDec.pendingWhisperAsk ? `<div style="margin-top:4px; color:#67e8f9;"><strong>[GAR_ASK] Staged Whisper:</strong> ${escapeHtml(lastDec.pendingWhisperAsk.question)}</div>` : ''}
          ${(lastDec.ranked ?? []).length > 0 ? `<pre class="code" style="margin-top:5px; max-height:95px; overflow:auto;">${escapeHtml(lastDec.ranked.slice(0, 4).map((r) => `${r.outcomeKey}: total=${r.totalScoreMilli} (act=${r.actMilli}, clue=${r.clueSupMilli}, case=${r.caseSupMilli}, unified=${r.unifiedClueEvMilli})${r.ruledOut ? ' [NOT HERE]' : ''}`).join('\n'))}</pre>` : ''}
        </div>
      ` : ''}
    </div>

    <div class="telemetry-block">
      <div class="telemetry-title"><span>HARD-VERIFIER SLEEP CONSOLIDATION</span><span>dryRun / Live Overlay</span></div>
      <div class="form-grid-2" style="gap:6px;">
        <input id="cortex-ver-pred" type="text" value="${escapeHtml(lastDec?.pick ? 'ui-gar-last' : '')}" placeholder="Prediction ID" />
        <input id="cortex-ver-truth" type="text" value="${escapeHtml(lastDec?.pick ?? '')}" placeholder="Truth Outcome" />
      </div>
      <div class="organ-mini-btn-row" style="margin-top:6px;">
        <button id="cortex-btn-verify-dry" class="sm gold" type="button">Dry-Run Verify</button>
        <button id="cortex-btn-verify-live" class="sm emerald" type="button">Consolidate Live Overlay</button>
      </div>
      ${lastVer ? `<div class="muted" style="font-size:10.5px; margin-top:5px;">Last Verify (${lastVer.dryRun ? 'dryRun' : 'live'}): fitNotes=${lastVer.fitNotesCount}, sprouts=${lastVer.sproutsCreatedCount}, hash=${escapeHtml(lastVer.stateHash)}</div>` : ''}
    </div>

    <div class="telemetry-block">
      <div class="telemetry-title"><span>BOUNDED AUDIT RING LOG</span><span>${ring.length} shown • ${auditDiskLines} on disk</span></div>
      <pre class="code" style="max-height:130px; overflow:auto;">${escapeHtml(ring.map((e) => `#${e.seq} [d${e.day}] ${e.type} ${JSON.stringify(e.payload)}`).join('\n') || 'No Cortex events yet.')}</pre>
    </div>
  `;

  document.getElementById('cortex-btn-refresh')?.addEventListener('click', () => refreshCortexInspectorData(true));
  document.getElementById('cortex-btn-toggle-freeze')?.addEventListener('click', async () => {
    await api('/api/cortex/verify', 'POST', { freeze: !tel.frozen, reveals: [] });
    applyState(await api('/api/state'));
    refreshCortexInspectorData(true);
  });
  document.getElementById('cortex-btn-decide')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const { observer, role } = getObserverParams();
      const seeds = (document.getElementById('cortex-seeds-input')?.value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const cluesRaw = document.getElementById('cortex-clues-input')?.value || '';
      const clues = {};
      for (const pair of cluesRaw.split(',')) {
        const clean = pair.trim();
        if (!clean) continue;
        const eq = clean.indexOf('=');
        if (eq > 0) {
          clues[clean.slice(0, eq).trim()] = Number(clean.slice(eq + 1).trim()) || 900;
        } else {
          clues[clean] = 900;
        }
      }
      const outcomeKeys = (document.getElementById('cortex-outcomes-input')?.value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api('/api/cortex/decide', 'POST', {
        predictionId: 'ui-gar-last',
        seeds,
        clues,
        observer,
        role,
        ...(outcomeKeys.length > 0 ? { outcomeKeys } : {}),
      });
      cortexPanelCache.lastDecision = res.decision;
      applyState(await api('/api/state'), true);
      window.OdinKnowledgeMap?.emitThinkingPulse?.('gar', {
        nodeId: res.decision?.pickNuid || undefined,
        title: res.decision?.pickTitle || res.decision?.pick || undefined,
      });
      await refreshCortexInspectorData(true);
      showToast('GAR Decision Complete', 'ok', `Pick: ${res.decision?.pick ?? 'none'}${res.decision?.pendingWhisperAsk ? ' (+ [GAR_ASK] whisper staged)' : ''}`);
    } finally {
      btn.disabled = false;
    }
  });
  const runVerify = async (dryRun) => {
    const predictionId = document.getElementById('cortex-ver-pred')?.value?.trim() || 'ui-gar-last';
    const truthOutcome = document.getElementById('cortex-ver-truth')?.value?.trim() || '';
    const res = await api('/api/cortex/verify', 'POST', {
      dryRun,
      reveals: truthOutcome
        ? [{ predictionId, truthOutcome, hardVerifier: 'sealed_key', verifierRef: 'ui:verify' }]
        : [],
    });
    cortexPanelCache.lastVerify = res.summary;
    applyState(await api('/api/state'));
    window.OdinKnowledgeMap?.emitThinkingPulse?.('cortex', { title: truthOutcome || undefined });
    await refreshCortexInspectorData(true);
  };
  document.getElementById('cortex-btn-verify-dry')?.addEventListener('click', () => runVerify(true));
  document.getElementById('cortex-btn-verify-live')?.addEventListener('click', () => runVerify(false));
}

function renderInspector(st) {
  const container = document.getElementById('inspector-scroll');

  if (activeTab === 'ymir' || (activeTab === 'brain' && selectedNode === 'ymir')) {
    renderYmirOrganPanel(container, st);
    return;
  }

  if (activeTab === 'cortex' || (activeTab === 'brain' && selectedNode === 'cortex')) {
    renderCortexGarPanel(container, st);
    return;
  }

  if (activeTab === 'trace') {
    const items = st.pipelineTrace ?? [];
    container.innerHTML = items.length === 0
      ? '<div class="telemetry-block muted">No pipeline trace events yet. Ingest text, teach a concept, or load a file.</div>'
      : items.map((tr) => `
        <div class="telemetry-block">
          <div class="telemetry-title">
            <span style="color:var(--cyan);">${escapeHtml(tr.module)}</span>
            <span>${escapeHtml(tr.stage)} • ${escapeHtml(tr.timestamp.slice(11, 19))}</span>
          </div>
          <div style="font-size:12px; color:var(--text);">${escapeHtml(tr.summary)}</div>
        </div>
      `).join('');
    return;
  }

  if (activeTab === 'context') {
    const c = st.compression;
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Muninn Context Metrics</span><span class="badge-ok">${c ? '-' + c.tokenSavingsPct + '% tokens' : `${st.vaultStatus?.semanticIndexedCards ?? 0} indexed`}</span></div>
        <div class="kv-row"><span>Focal Entity</span><span>${escapeHtml(st.scenario.focalNuid)}</span></div>
        <div class="kv-row"><span>Semantic Index Entries</span><span>${st.vaultStatus?.semanticIndexedCards ?? 0}</span></div>
        ${c ? `<div class="kv-row"><span>Last Ingest Compression</span><span>${c.loreScriptTokens} vs ${c.rawTokens} tok (-${c.tokenSavingsPct}%)</span></div>` : ''}
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Huginn Epistemic @LORE_CONTEXT 1</span><span class="${st.observerView.secretVisible ? 'badge-warn' : 'badge-ok'}">${st.observerView.allowed ? (st.observerView.secretVisible ? 'AUTHOR CLEARANCE' : 'FILTERED') : 'BLOCKED'}</span></div>
        <pre class="code">${escapeHtml(st.observerView.loreContextText || '(Fail-closed: observer has no epistemic clearance on this node)')}</pre>
      </div>
      ${st.textacy?.loreScriptContext ? `
        <div class="telemetry-block">
          <div class="telemetry-title"><span>Last Textacy LoreScript IR</span><span></span></div>
          <pre class="code">${escapeHtml(st.textacy.loreScriptContext)}</pre>
        </div>` : ''}
    `;
    return;
  }

  if (activeTab === 'journal') {
    const rows = (st.journalTail ?? []).slice().reverse().map((ev) => `
      <div class="kv-row">
        <span>#${ev.seq} ${escapeHtml(ev.type)}</span>
        <span style="color:var(--gold)">t${ev.tick} • ${escapeHtml(ev.hash)}</span>
      </div>
    `).join('');
    const changesHtml = (st.changes ?? []).slice(0, 8).map((chg) => `
      <div class="kv-row">
        <span style="opacity:${chg.status === 'undone' ? '0.5' : '1'};">${escapeHtml(chg.command)} (${escapeHtml(chg.batchId)})</span>
        <span>${chg.status === 'active' ? `<button class="sm" data-undo-target="${escapeHtml(chg.changeId)}">Undo</button>` : '<span class="muted">undone</span>'}</span>
      </div>
    `).join('');

    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Cryptographic Hash Chain</span><span class="${st.journalValid ? 'badge-ok' : 'badge-fail'}">${st.journalValid ? 'VERIFIED' : 'INVALID'}</span></div>
        <div class="kv-row"><span>Canonical Hash</span><span>${escapeHtml(st.canonicalHash.slice(0, 18))}...</span></div>
        <div class="kv-row"><span>Runtime Hash</span><span>${escapeHtml(st.runtimeHash.slice(0, 18))}...</span></div>
        <div class="kv-row"><span>Active Merge Batches</span><span>${st.mergedBatches.length}</span></div>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Recent Change Batches</span><span>${(st.changes ?? []).length}</span></div>
        ${changesHtml || '<div class="muted">No changes recorded yet.</div>'}
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Recent Journal Envelopes</span><span>${st.journalCount} total</span></div>
        ${rows}
      </div>
    `;
    container.querySelectorAll('[data-undo-target]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const targetId = btn.getAttribute('data-undo-target');
        const res = await api('/api/core/undo', 'POST', { targetId, cascade: true });
        if (res.state) applyState(res.state, true);
      });
    });
    return;
  }

  // Brain Organ Inspector
  if (selectedNode === 'promises') {
    const pb = st.cognitiveOrgans?.promiseBook ?? {};
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>IMMUTABLE PROMISE BOOK v5.1</span><span class="pill gold">FROZEN BRAKES</span></div>
        <div class="kv-row"><span>$MaxWantShare (Ymir Share Cap)</span><span>${pb.maxWantShareMilli ?? 300} milli (30%)</span></div>
        <div class="kv-row"><span>$ProposalBudget / Sleep Cycle</span><span>${pb.proposalBudget ?? 3}</span></div>
        <div class="kv-row"><span>$MaxHabitStep (Concept Overlay)</span><span>&plusmn;${pb.maxHabitStepMilli ?? 10} milli</span></div>
        <div class="kv-row"><span>$FitCap / $FitStep (Situational)</span><span>&plusmn;${pb.fitCapMilli ?? 200} / &plusmn;${pb.fitStepMilli ?? 20} milli</span></div>
        <div class="kv-row"><span>$HebbCeiling (Homeostatic Co-fire)</span><span>${pb.hebbCeilingMilli ?? 100} milli</span></div>
        <div class="kv-row"><span>$MaxSprouts / $MaxCtx / $MaxFit</span><span>${pb.maxSprouts ?? 6} / ${pb.maxContexts ?? 64} / ${pb.maxFitEntries ?? 2000}</span></div>
        <div class="kv-row"><span>Canon &amp; link weightMilli Guard</span><span class="badge-ok">FORBIDDEN (${pb.forbidCanonDirectWrite !== false ? 'LOCKED' : 'OPEN'})</span></div>
        <div class="muted" style="font-size:11px; margin-top:6px;">Uses Kleene 3-valued logic so <code>[TBD]</code> propagates as UNKNOWN and tampered drafts fail closed with HTTP 422.</div>
      </div>
    `;
    return;
  }

  if (selectedNode === 'drives') {
    const rsp = st.cognitiveOrgans?.rsp ?? {};
    const cal = st.cognitiveOrgans?.ymir?.calibration ?? {};
    const tbdCount = (st.cards ?? []).filter((c) => c.hasTbd).length;
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>WORKING DESK v5 &amp; RSP MEDIUM</span><span class="pill violet">INTEGER ATTN</span></div>
        <div class="kv-row"><span>RSP Equilibrium Stress</span><span>${rsp.stressMilli ?? 0} milli (${escapeHtml(rsp.dominantTag ?? 'neutral')})</span></div>
        <div class="kv-row"><span>Attention Math</span><span>isqrt / intCosineMilli / fxSoftmaxMilli</span></div>
        <div class="kv-row"><span>[TBD] Frontier Cards</span><span>${tbdCount} (${st.tbdFrontier?.length ?? 0} slots)</span></div>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>RUNE DESCENT CALIBRATION TALLY</span><span class="pill cyan">ECE + BRIER</span></div>
        <div class="kv-row"><span>Verified Samples</span><span>${cal.totalSamples ?? 0}</span></div>
        <div class="kv-row"><span>Brier / ECE Score</span><span>${cal.brierMilli ?? 0}m / ${cal.eceMilli ?? 0}m</span></div>
        <div class="kv-row"><span>Ymir calibration_gap Drive</span><span>${cal.gapDriveMilli ?? 0} milli</span></div>
        <div class="kv-row"><span>Trace Reason</span><span><code>${escapeHtml(cal.traceReason || 'none')}</code></span></div>
      </div>
    `;
    return;
  }

  if (selectedNode === 'yggdrasil') {
    const lp = st.lastYggdrasilPlan;
    const gate = st.cognitiveOrgans?.sleepImmuneGate ?? {};
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>YGGDRASIL LEXICON &amp; IMPORT</span><span class="badge-ok">${st.vaultStatus?.yggdrasilSynsets ?? 0} synsets</span></div>
        <div class="kv-row"><span>Domain Pack / Lexicon Mode</span><span>${escapeHtml(gate.domainPack ?? 'general')} / ${escapeHtml(gate.lexiconMode ?? 'seeded-9pos')}</span></div>
        <div class="kv-row"><span>Vault Cards</span><span>${st.cards?.length ?? 0}</span></div>
        <div class="kv-row"><span>Concept Cards (CONCEPT:*)</span><span>${(st.cards ?? []).filter((c) => c.nuid.startsWith('CONCEPT:')).length}</span></div>
        <div class="kv-row"><span>Last Document Import Plan</span><span>${lp ? `${lp.cardCount} cards, ${lp.linkCount} links` : 'None yet'}</span></div>
        <div class="row" style="margin-top:8px;">
          <button class="teal sm" id="insp-open-ygg-lex">Teach Concepts</button>
          <button class="sm" id="insp-open-ygg-imp">Document Import</button>
        </div>
      </div>
    `;
    document.getElementById('insp-open-ygg-lex')?.addEventListener('click', () => {
      switchYggSubtab('lexicon');
      switchWorkspace('yggdrasil');
    });
    document.getElementById('insp-open-ygg-imp')?.addEventListener('click', () => {
      switchYggSubtab('import');
      switchWorkspace('yggdrasil');
    });
    return;
  }

  if (selectedNode === 'textacy') {
    const sigLines = Object.entries(st.sigDistribution ?? {})
      .sort((a, b) => b[1] - a[1])
      .map(([sig, count]) => `${sig}: ${count} card(s)`)
      .join('\n');
    const entLines = (st.textacy?.entities ?? [])
      .map((e) => `${e.name} -> @${e.sig} (${Math.round(e.confidence * 100)}%)`)
      .join('\n');
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>TEXTACY &amp; 102-SIG DISTRIBUTION (RUNE + 101 Catalog)</span><span>${st.cards?.length ?? 0} cards</span></div>
        <pre class="code">${escapeHtml(sigLines || 'No cards in vault')}</pre>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Last Prose Extraction</span><span>${st.textacy?.svoTriples?.length ?? 0} SVO</span></div>
        <pre class="code">${escapeHtml(entLines || 'Paste prose above and click Ingest Knowledge.')}</pre>
      </div>
    `;
    return;
  }

  if (selectedNode === 'muninn') {
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>MUNINN SEMANTIC MEMORY</span><span>${st.vaultStatus?.semanticIndexedCards ?? 0} indexed</span></div>
        <div class="kv-row"><span>256-dim Int8 Quantized Cards</span><span>${st.vaultStatus?.semanticIndexedCards ?? 0}</span></div>
        <div class="kv-row"><span>Focal Node</span><span>${escapeHtml(st.scenario.focalNuid)}</span></div>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Focal @LORE_CONTEXT 1 Horizon</span><span></span></div>
        <pre class="code">${escapeHtml(st.observerView.loreContextText || '(No visible context)')}</pre>
      </div>
    `;
    return;
  }

  if (selectedNode === 'huginn') {
    const sealedCards = (st.cards ?? []).filter((c) => c.boundaryState === 'sealed' || c.boundaryState === 'isolated');
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>HUGINN &amp; HEIMDALL GATE</span><span class="badge-ok">${escapeHtml(st.observerView.observer)}</span></div>
        <div class="kv-row"><span>Observer Clearance</span><span>${st.observerView.allowed ? 'Allowed' : 'Fail-Closed Blocked'}</span></div>
        <div class="kv-row"><span>Sealed / Isolated Containers</span><span>${sealedCards.length}</span></div>
        <div class="kv-row"><span>Hidden / Author-Only Fields</span><span>${st.observerView.hiddenFieldKeysCount ?? 0}</span></div>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Protected Containers</span><span></span></div>
        <pre class="code">${escapeHtml(sealedCards.map((c) => `${c.nuid} (${c.title}) [${c.boundaryState}]`).join('\n') || 'None sealed yet. Set Boundaries in Box & Lid Core.')}</pre>
      </div>
    `;
    return;
  }

  if (selectedNode === 'refinery') {
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>SFT / DPO TRAINING REFINERY</span><span class="badge-ok">${st.vaultStatus?.refineryCount ?? 0} records</span></div>
        <div class="kv-row"><span>Disk JSONL Records</span><span>${st.vaultStatus?.refineryCount ?? 0}</span></div>
        <div class="kv-row"><span>Session Trajectories</span><span>${st.trainingTrajectoryCount ?? 0}</span></div>
        <div class="row" style="margin-top:8px;">
          <a href="/api/refinery/download" class="pill gold" style="text-decoration:none;">Download JSONL</a>
          <button class="sm primary" id="insp-open-refinery">Open Refinery Monitor</button>
        </div>
      </div>
    `;
    document.getElementById('insp-open-refinery')?.addEventListener('click', () => switchWorkspace('monitor'));
    return;
  }

  if (selectedNode === 'journal') {
    const gate = st.cognitiveOrgans?.sleepImmuneGate ?? {};
    container.innerHTML = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>MIMIR &amp; ANTI-SPIRAL SLEEP GATE</span><span class="${st.journalValid ? 'badge-ok' : 'badge-fail'}">${st.journalValid ? 'VALID' : 'ERR'}</span></div>
        <div class="kv-row"><span>Canonical Hash</span><span>${escapeHtml(st.canonicalHash.slice(0, 18))}...</span></div>
        <div class="kv-row"><span>Journal Envelopes</span><span>${st.journalCount}</span></div>
        <div class="kv-row"><span>Model / Whisper Quarantine</span><span class="badge-ok">${gate.quarantineModelArtifacts !== false ? 'ACTIVE' : 'OFF'}</span></div>
        <div class="kv-row"><span>Separate Ingest vs Sleep Slots</span><span class="badge-ok">${gate.separateSleepRevisions !== false ? 'ENFORCED' : 'OFF'}</span></div>
        <div class="kv-row"><span>Vault Saved on Disk</span><span>${st.vaultStatus?.exists ? 'Yes' : 'Session Only'}</span></div>
      </div>
    `;
    return;
  }

  if (selectedNode.startsWith('branch-')) {
    const forkLastRound = st.lastFork?.rounds?.[st.lastFork.rounds.length - 1];
    const branches = st.swarm?.branches ?? forkLastRound?.branches ?? [];
    const idx = Number(selectedNode.split('-')[1]);
    const b = branches[idx];
    if (b) {
      const badgeClass = b.score.verdict === 'overwhelming_success' ? 'badge-ok' : b.score.verdict === 'failed' ? 'badge-fail' : 'badge-warn';
      container.innerHTML = `
        <div class="telemetry-block">
          <div class="telemetry-title"><span>${escapeHtml(b.name)}</span><span class="${badgeClass}">${b.score.totalScore}/100 (${escapeHtml(b.score.verdict)})</span></div>
          <div class="kv-row"><span>Actor</span><span>${escapeHtml(b.actor)}</span></div>
          <div class="kv-row"><span>Scores (G / S / E)</span><span>${b.score.goalScore} / ${b.score.safetyScore} / ${b.score.efficiencyScore}</span></div>
          <pre class="code" style="margin-top:8px; color:#94a3b8;">${escapeHtml((b.score.reasons ?? []).join('\n'))}</pre>
        </div>
        ${b.changes ? `
          <div class="telemetry-block">
            <div class="telemetry-title"><span>Speculative Field Diffs</span><span>${b.changes.length} commits</span></div>
            <pre class="code">${escapeHtml(JSON.stringify(b.changes.flatMap((c) => c.fieldDiffs), null, 2))}</pre>
          </div>` : ''}
      `;
      return;
    }
  }

let lastNornPlanView = null;
let lastNornActionsView = null;

function renderNornLearningInspectorBlock() {
  const plan = lastNornPlanView;
  const summary = plan?.workingMemorySummary ?? null;
  const steps = plan?.result?.plannedSteps ?? [];
  const gaps = plan?.gaps ?? null;
  const missingList = gaps?.missingTemplateFields ?? [];
  const unlinkedList = gaps?.unlinkedMentions ?? [];
  const learnActions = Array.isArray(lastNornActionsView)
    ? lastNornActionsView.filter((a) => Array.isArray(a.tags) && a.tags.includes('learn'))
    : [];
  const exec = plan?.execution ?? (plan?.executed !== undefined ? plan : null);
  const matchedAff = plan?.matchedCardAffordance ?? exec?.matchedCardAffordance ?? null;
  const cardAffs = Array.isArray(plan?.cardAffordances) ? plan.cardAffordances : [];

  return `
    <div class="telemetry-block" id="norn-learning-panel">
      <div class="telemetry-title">
        <span>Norn Learning Planner (Loop F)</span>
        <span class="${plan?.learningNeeded ? 'pill gold' : 'pill safe'}" style="font-size:10px;">
          ${plan ? (plan.learningNeeded ? `${summary?.totalLearningGaps ?? 0} Gap(s)` : 'Clean Vault') : 'Idle'}
        </span>
      </div>
      <div class="row" style="gap:6px; flex-wrap:wrap; margin:6px 0;">
        <button id="btn-norn-ask-learn" class="sm gold" type="button">Ask Norn: What Should We Learn?</button>
        <button id="btn-norn-run-step" class="sm cyan" type="button">Run 1 Staged Learning Step</button>
      </div>
      ${summary ? `
        <div class="kv-row"><span>Working Memory</span><span>${escapeHtml(summary.topGapSummary)}</span></div>
        <div class="kv-row"><span>Missing Fields / Unlinked / Low Conf / Staged</span><span>${summary.missingFieldCount + summary.explicitTbdCount} / ${summary.unlinkedMentionCount} / ${summary.lowConfidenceFactCount} / ${summary.stagedProposalsCount}</span></div>
      ` : '<div class="muted" style="font-size:11px;">Click "Ask Norn" to scan real vault gaps &amp; plan the next staged learning step.</div>'}
      ${matchedAff ? `
        <div style="margin-top:6px; padding:5px 7px; border-radius:6px; background:rgba(245,158,11,0.08); border:1px solid rgba(245,158,11,0.28); font-size:11px;">
          <strong>Card Action (${escapeHtml(matchedAff.objectTitle)})</strong>: ${escapeHtml(matchedAff.label)} <code>[${escapeHtml(matchedAff.kind)}]</code>
        </div>
      ` : ''}
      ${cardAffs.length > 0 ? `
        <div style="margin-top:6px;">
          <div class="muted" style="font-size:10.5px; margin-bottom:2px;">Card Smart-Object Affordances (${cardAffs.length}):</div>
          ${cardAffs.slice(0, 4).map((a) => `<div style="font-size:11px;">• <strong>${escapeHtml(a.objectTitle)}</strong>: ${escapeHtml(a.label)} <code>(${escapeHtml(a.kind)})</code></div>`).join('')}
        </div>
      ` : ''}
      ${steps.length > 0 ? `
        <div style="margin-top:6px;">
          <div class="muted" style="font-size:10.5px; margin-bottom:2px;">Planned Goal: ${escapeHtml(plan?.result?.selectedGoal?.label || 'Norn Learning')}</div>
          ${steps.map((s, idx) => `<div style="font-size:11px;">${idx + 1}. <strong>${escapeHtml(s.label)}</strong> <code>(${escapeHtml(s.id)})</code></div>`).join('')}
        </div>
      ` : ''}
      ${unlinkedList.length > 0 || missingList.length > 0 ? `
        <div style="margin-top:6px; font-size:11px;">
          ${unlinkedList.slice(0, 3).map((u) => `<div>• Unlinked: <code>[[${escapeHtml(u.targetRef)}]]</code> on ${escapeHtml(u.sourceTitle)}</div>`).join('')}
          ${missingList.slice(0, 3).map((m) => `<div>• Missing: <strong>${escapeHtml(m.fieldLabel)}</strong> on ${escapeHtml(m.cardTitle)}</div>`).join('')}
        </div>
      ` : ''}
      ${exec && exec.executed ? `
        <div style="margin-top:6px; padding:5px 7px; border-radius:6px; background:rgba(34,211,238,0.08); border:1px solid rgba(34,211,238,0.28); font-size:11px;">
          <strong>Staged (${escapeHtml(exec.actionId)})</strong>: ${escapeHtml(exec.reason || '')} <span class="muted">(stage-for-review • canon unchanged)</span>
        </div>
      ` : ''}
      ${learnActions.length > 0 ? `
        <div style="margin-top:6px;">
          <div class="muted" style="font-size:10.5px; margin-bottom:2px;">Action Registry Track Record (Auto-Recorded):</div>
          ${learnActions.map((a) => `
            <div class="kv-row" style="font-size:10.5px;">
              <span><code>${escapeHtml(a.id)}</code></span>
              <span>ok=${a.successCount} fail=${a.failureCount} cost=${a.reliability?.effectiveCost ?? a.cost}</span>
            </div>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function bindNornLearningButtons(st) {
  document.getElementById('btn-norn-ask-learn')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const { observer, role } = getObserverParams();
      const [planRes, actRes] = await Promise.all([
        api('/api/norn/plan', 'POST', { observer, role }),
        api('/api/actions', 'GET'),
      ]);
      lastNornPlanView = planRes;
      lastNornActionsView = actRes.actions ?? [];
      renderInspector(appState ?? st);
      showToast(
        'Norn Learning Plan Ready',
        planRes.learningNeeded ? 'ok' : 'info',
        planRes.workingMemorySummary?.topGapSummary || 'Evaluated vault working memory.',
      );
    } finally {
      btn.disabled = false;
    }
  });
  document.getElementById('btn-norn-run-step')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      const { observer, role } = getObserverParams();
      const res = await api('/api/norn/learn', 'POST', { observer, role });
      lastNornPlanView = {
        ...res,
        result: res.plan,
        learningNeeded: Boolean(res.executed),
        execution: res,
      };
      lastNornActionsView = res.actions ?? lastNornActionsView;
      if (Array.isArray(res.whispers) && appState) {
        appState.whispers = res.whispers;
        renderTopMetrics(appState);
      }
      renderInspector(appState ?? st);
      showToast(
        res.executed ? `Norn Staged: ${res.actionId}` : 'Nothing Staged',
        res.executed ? 'ok' : 'info',
        res.reason || 'Vault has no open learning gaps.',
      );
    } finally {
      btn.disabled = false;
    }
  });
}

  // Default: Norn / Core Drives / Focal Overview
  const skillCards = (st.cards ?? []).filter((c) => c.sig === 'SKL');
  const winner = st.swarm?.branches?.find((b) => b.branchId === st.swarm?.winnerBranchId);
  container.innerHTML = `
    <div class="telemetry-block">
      <div class="telemetry-title"><span>Region: ${escapeHtml(selectedNode.toUpperCase())}</span><span class="badge-ok">${st.cards?.length ?? 0} Cards</span></div>
      <div class="kv-row"><span>Focal Card</span><span>${escapeHtml(st.scenario.focalTitle)} (${escapeHtml(st.scenario.focalNuid)})</span></div>
      <div class="kv-row"><span>Skill (SKL) Cards</span><span>${skillCards.length}</span></div>
      <div class="kv-row"><span>Open [TBD] Items</span><span>${st.tbdFrontier?.length ?? 0}</span></div>
      <div class="kv-row"><span>Last Swarm Winner</span><span>${winner ? `${escapeHtml(winner.branchId)} (${winner.score.totalScore}/100)` : 'Idle'}</span></div>
    </div>
    <div class="telemetry-block">
      <div class="telemetry-title"><span>NORN 12 OFFICIAL SMART ACTIONS (@ACT)</span><span class="pill gold">$MaxDepth=4</span></div>
      <div class="muted" style="font-size:11px;">Gather-time Huginn secrecy, fail-closed <code>[TBD]</code> / low RSP energy checks, and Situational Fit + non-destructive <code>&quot;not here&quot;</code> tiering.</div>
      <div class="organ-mini-btn-row" style="margin-top:6px;">
        <button id="insp-open-ymir-tab" type="button" class="sm violet">Open Ymir</button>
        <button id="insp-open-cortex-tab" type="button" class="sm cyan">Open Cortex/GAR</button>
      </div>
    </div>
    ${renderNornLearningInspectorBlock()}
    <div class="telemetry-block">
      <div class="telemetry-title"><span>Skill Cards &amp; Thinking Trees (SKL)</span><span></span></div>
      <pre class="code">${escapeHtml(skillCards.map((s) => `${s.title} (${s.nuid})`).join('\n') || 'No SKL cards saved yet. Build one in Chat & Files -> LoreScript v5.1 Lab.')}</pre>
    </div>
    <div class="telemetry-block">
      <div class="telemetry-title"><span>Focal Card Visible Fields (${escapeHtml(st.observerView.observer)})</span><span></span></div>
      <pre class="code">${escapeHtml(JSON.stringify(st.observerView.focalFields, null, 2))}</pre>
    </div>
  `;
  document.getElementById('insp-open-ymir-tab')?.addEventListener('click', () => focusBrainOrganTab('ymir', 'ymir'));
  document.getElementById('insp-open-cortex-tab')?.addEventListener('click', () => focusBrainOrganTab('cortex', 'cortex'));
  bindNornLearningButtons(st);
}

// ── Workspace 2: Chat, Files & LoreScript v5.0 ───────────────────────────────

function syncChatBackendModeUi() {
  const meta = CHAT_BACKEND_META[chatBackendMode] || CHAT_BACKEND_META['odin-direct'];
  document.querySelectorAll('[data-chat-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-chat-mode') === chatBackendMode);
  });
  const descEl = document.getElementById('chat-backend-desc');
  if (descEl) {
    descEl.textContent =
      chatBackendMode === 'odin-direct'
        ? meta.desc
        : `${meta.desc} (${loopbackConfig.modelName || 'qwen2.5:0.5b'} @ ${loopbackConfig.endpointUrl})`;
  }
  const pillEl = document.getElementById('chat-backend-pill');
  if (pillEl) {
    pillEl.textContent = meta.pillText;
    pillEl.className = meta.pillClass;
    pillEl.style.fontSize = '10.5px';
  }
  const inp = document.getElementById('chat-input');
  if (inp) inp.placeholder = meta.placeholder;
}

function setChatBackendMode(nextMode) {
  if (!CHAT_BACKEND_META[nextMode]) return;
  chatBackendMode = nextMode;
  try {
    localStorage.setItem(CHAT_MODE_STORAGE_KEY, nextMode);
  } catch {
    // ignore
  }
  syncChatBackendModeUi();
}

let refreshTaskAutonomyBar = null;

function ensureTaskAutonomyBar() {
  const host = document.getElementById('chat-whisper-summary')?.parentElement;
  if (!host) return;
  let bar = document.getElementById('odin-task-autonomy-bar');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'odin-task-autonomy-bar';
    bar.style.cssText = 'margin-top:8px; padding-top:8px; border-top:1px solid rgba(255,255,255,0.08); display:flex; flex-direction:column; gap:6px;';
    bar.innerHTML = `
      <div id="odin-task-live-summary" class="muted" style="font-size:11px;">Tasks: checking...</div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button id="chat-btn-step-task" type="button" class="sm teal" style="flex:1;">Step Active Task</button>
        <button id="chat-btn-org-sources" type="button" class="sm gold" style="flex:1;">Organize Sources</button>
      </div>
      <details style="font-size:11px;">
        <summary style="cursor:pointer; color:var(--accent-cyan);">Autonomy & LM Backboard Settings</summary>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px; margin-top:6px;">
          <label>Asserted %<input id="auto-asserted-pct" type="number" min="10" max="100" value="60" style="width:100%;" /></label>
          <label>Provisional %<input id="auto-provisional-pct" type="number" min="5" max="100" value="35" style="width:100%;" /></label>
          <label>LM Cap/Task<input id="auto-lm-cap" type="number" min="0" max="200" value="25" style="width:100%;" /></label>
          <label style="display:flex; align-items:center; gap:4px;"><input id="auto-passive-lm" type="checkbox" checked /> Passive LM</label>
          <label style="display:flex; align-items:center; gap:4px; grid-column:span 2;"><input id="auto-cross-box" type="checkbox" checked /> Cross-Box Bridges</label>
          <label style="display:flex; align-items:center; gap:4px; grid-column:span 2;"><input id="auto-run-tasks" type="checkbox" /> Auto-run active tasks (stage proposals only)</label>
        </div>
        <button id="chat-btn-save-autonomy" type="button" class="sm" style="margin-top:6px; width:100%;">Save Autonomy Settings</button>
      </details>
    `;
    host.appendChild(bar);

    document.getElementById('chat-btn-step-task')?.addEventListener('click', async () => {
      const btn = document.getElementById('chat-btn-step-task');
      await withButtonLoading(btn, 'Stepping...', async () => {
        const list = await api('/api/tasks', 'GET');
        const active = (list.tasks ?? []).find((t) => ['running', 'planned', 'paused', 'needs_input'].includes(t.status));
        if (!active) {
          showToast('Tasks', 'warn', 'No active task card. Assign one in chat first.');
          return;
        }
        const { observer, role } = getObserverParams();
        const res = await api(`/api/tasks/${encodeURIComponent(active.nuid)}/step`, 'POST', { observer, role });
        if (res.state) applyState(res.state, true);
        await refreshTaskAutonomyBar();
        showToast('Task Step', res.ok ? 'ok' : 'warn', res.task?.findingsSummary || res.executedStep || 'Stepped');
      });
    });

    document.getElementById('chat-btn-org-sources')?.addEventListener('click', async () => {
      const btn = document.getElementById('chat-btn-org-sources');
      await withButtonLoading(btn, 'Boxing...', async () => {
        const { observer, role } = getObserverParams();
        const res = await api('/api/vault/organize-sources', 'POST', { observer, role });
        if (res.state) applyState(res.state, true);
        showToast('Source Boxes', 'ok', `Boxed ${res.cardsBoxed ?? 0} card(s) into ${(res.boxes ?? []).length} box(es).`);
      });
    });

    document.getElementById('chat-btn-save-autonomy')?.addEventListener('click', async () => {
      const btn = document.getElementById('chat-btn-save-autonomy');
      await withButtonLoading(btn, 'Saving...', async () => {
        const assertedPct = Number(document.getElementById('auto-asserted-pct')?.value ?? 60);
        const provPct = Number(document.getElementById('auto-provisional-pct')?.value ?? 35);
        const cap = Number(document.getElementById('auto-lm-cap')?.value ?? 25);
        const passive = Boolean(document.getElementById('auto-passive-lm')?.checked);
        const crossBox = Boolean(document.getElementById('auto-cross-box')?.checked);
        const autoRunTasks = Boolean(document.getElementById('auto-run-tasks')?.checked);
        const res = await api('/api/settings/autonomy', 'POST', {
          autoCommitAssertedMilli: Math.round(assertedPct * 10),
          autoCommitProvisionalMilli: Math.round(provPct * 10),
          passiveLmCapPerTask: cap,
          passiveLmEnabled: passive,
          crossBoxBridgesEnabled: crossBox,
          autoRunTasks,
        });
        await refreshTaskAutonomyBar();
        showToast('Autonomy Settings', 'ok', `Saved (asserted>=${Math.round((res.settings?.autoCommitAssertedMilli ?? 600) / 10)}%, autoRun=${res.settings?.autoRunTasks ? 'on' : 'off'})`);
      });
    });
  }

  refreshTaskAutonomyBar = async () => {
    try {
      const [tRes, sRes] = await Promise.all([api('/api/tasks', 'GET'), api('/api/settings/autonomy', 'GET')]);
      const tasks = tRes.tasks ?? [];
      const st = sRes.settings;
      const autoOn = Boolean(st?.autoRunTasks);
      const sumEl = document.getElementById('odin-task-live-summary');
      if (sumEl) {
        if (tasks.length === 0) {
          sumEl.textContent = 'Tasks: none yet (say "your task is to ..." in chat)';
        } else {
          const top = tasks[0];
          const reason = top.blockReason
            ? top.blockReason
            : (top.status === 'running' && !autoOn ? 'Waiting for auto-run toggle or manual Step' : '');
          const updatedTag = top.updatedAt ? ` · ${String(top.updatedAt).slice(11, 19)}` : '';
          sumEl.textContent =
            `Task: ${top.status} (${top.stepIndex}/${top.steps.length}: ${top.currentStep}, slices=${top.slicesRun ?? 0}${updatedTag}) — ${top.goal.slice(0, 38)}` +
            (reason ? ` [${reason}]` : '');
        }
      }
      if (st) {
        const aEl = document.getElementById('auto-asserted-pct');
        const pEl = document.getElementById('auto-provisional-pct');
        const cEl = document.getElementById('auto-lm-cap');
        const lEl = document.getElementById('auto-passive-lm');
        const bEl = document.getElementById('auto-cross-box');
        const rEl = document.getElementById('auto-run-tasks');
        if (aEl && document.activeElement !== aEl) aEl.value = String(Math.round(st.autoCommitAssertedMilli / 10));
        if (pEl && document.activeElement !== pEl) pEl.value = String(Math.round(st.autoCommitProvisionalMilli / 10));
        if (cEl && document.activeElement !== cEl) cEl.value = String(st.passiveLmCapPerTask);
        if (lEl) lEl.checked = Boolean(st.passiveLmEnabled);
        if (bEl) bEl.checked = Boolean(st.crossBoxBridgesEnabled);
        if (rEl) rEl.checked = Boolean(st.autoRunTasks);
      }
    } catch { /* ignore background panel errors */ }
  };
  refreshTaskAutonomyBar();
}

function renderChatWorkspace(st) {
  syncLoopbackControlsToDom();
  syncChatBackendModeUi();
  ensureTaskAutonomyBar();
  const forkSel = document.getElementById('fork-focal-select');
  populateFocalCardSelect(forkSel, st.cards, st.scenario?.focalNuid);
  autoPopulateForkForbidden(st);
}

async function autoPopulateForkForbidden(st) {
  const focalNuid = document.getElementById('fork-focal-select')?.value;
  const forbEl = document.getElementById('fork-forbidden-input');
  if (!focalNuid || !forbEl || forbEl.dataset.userEdited === '1' || forbEl.dataset.lastFocalNuid === focalNuid) return;
  forbEl.dataset.lastFocalNuid = focalNuid;
  try {
    const detail = await api(`/api/core/card?nuid=${encodeURIComponent(focalNuid)}`, 'GET');
    const hidden = [];
    for (const [k, meta] of Object.entries(detail.card?.fieldMeta ?? {})) {
      if (meta?.visibility === 'hidden' || meta?.visibility === 'author-only') hidden.push(k);
    }
    forbEl.value = hidden.join(', ');
  } catch {
    forbEl.dataset.lastFocalNuid = '';
  }
}

// ── Workspace 3: Yggdrasil Lexicon Studio & Document Import Wizard ───────────

function switchYggSubtab(sub) {
  activeYggSub = sub === 'import' ? 'import' : sub === 'whispers' ? 'whispers' : 'lexicon';
  document.querySelectorAll('[data-ygg-sub]').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-ygg-sub') === activeYggSub);
  });
  const lexPane = document.getElementById('ygg-pane-lexicon');
  const whPane = document.getElementById('ygg-pane-whispers');
  const impPane = document.getElementById('ygg-pane-import');
  if (lexPane) lexPane.style.display = activeYggSub === 'lexicon' ? 'grid' : 'none';
  if (whPane) whPane.style.display = activeYggSub === 'whispers' ? 'grid' : 'none';
  if (impPane) impPane.style.display = activeYggSub === 'import' ? 'grid' : 'none';

  if (activeYggSub === 'lexicon') {
    loadLexiconList();
  } else if (activeYggSub === 'whispers') {
    loadWhispersPane();
  } else {
    renderYggdrasilImportPane(appState);
  }
}

async function loadLexiconList() {
  const q = document.getElementById('ygg-lex-search')?.value?.trim() || '';
  const pos = document.getElementById('ygg-lex-pos')?.value || 'ALL';
  const sig = document.getElementById('ygg-lex-sig')?.value || 'ALL';
  const status = document.getElementById('ygg-lex-status')?.value || 'all';
  const params = new URLSearchParams({ q, pos, sig, status, limit: '250' });
  const data = await api(`/api/lexicon?${params.toString()}`, 'GET');
  lexiconState.synsets = data.synsets ?? [];
  lexiconState.total = data.total ?? 0;
  lexiconState.matched = data.matched ?? 0;

  const countEl = document.getElementById('ygg-lex-count');
  if (countEl) countEl.textContent = `${lexiconState.matched}/${lexiconState.total}`;

  const dl = document.getElementById('ygg-hypernym-list');
  if (dl && dl.options.length === 0 && !q) {
    dl.innerHTML = lexiconState.synsets
      .slice(0, 150)
      .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.lemma)} (${escapeHtml(s.pos)}) — ${escapeHtml(s.gloss.slice(0, 50))}</option>`)
      .join('');
  }

  const listEl = document.getElementById('ygg-lex-list');
  if (listEl) {
    listEl.innerHTML =
      lexiconState.synsets.length === 0
        ? '<div class="muted" style="font-size:11px;">No synsets match your filter. Use Teach Concept below to add it!</div>'
        : lexiconState.synsets
          .map(
            (s) => `
          <div class="card-list-item ${lexiconState.selectedId === s.id ? 'selected' : ''}" data-lex-id="${escapeHtml(s.id)}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
              <strong style="font-size:12px;">${escapeHtml(s.lemma)}</strong>
              <span class="row" style="gap:4px;">
                <span class="pill gold" style="padding:1px 5px; font-size:10px;">${escapeHtml(s.sig || 'CPT')}</span>
                <span class="pill ${s.status === 'verified' ? 'safe' : ''}" style="padding:1px 6px; font-size:10px;">${escapeHtml(s.pos)} • ${escapeHtml(s.status)}</span>
              </span>
            </div>
            <div class="muted" style="font-family:var(--mono); font-size:10px;">${escapeHtml(s.conceptId)} • is_a: ${escapeHtml(s.hypernymId || 'root')}</div>
          </div>`,
          )
          .join('');
    listEl.querySelectorAll('[data-lex-id]').forEach((row) => {
      row.addEventListener('click', () => inspectLexiconConcept(row.getAttribute('data-lex-id')));
    });
  }

  if (lexiconState.selectedId) {
    if (!lexiconState.inspectData || lexiconState.inspectData.synset?.id !== lexiconState.selectedId) {
      await inspectLexiconConcept(lexiconState.selectedId);
    }
  } else if (lexiconState.synsets[0]) {
    await inspectLexiconConcept(lexiconState.synsets[0].id);
  }
}

async function inspectLexiconConcept(idOrWord) {
  if (!idOrWord) return;
  lexiconState.selectedId = idOrWord;
  try {
    const data = await api(`/api/lexicon/inspect?id=${encodeURIComponent(idOrWord)}`, 'GET');
    lexiconState.inspectData = data;
    document.querySelectorAll('[data-lex-id]').forEach((row) => {
      row.classList.toggle('selected', row.getAttribute('data-lex-id') === data.synset?.id);
    });
    renderLexiconInspector(data);
  } catch {
    renderLexiconInspector(null);
  }
}

function renderLexiconInspector(data) {
  const pane = document.getElementById('ygg-lex-inspector');
  if (!pane) return;
  if (!data || !data.synset) {
    pane.innerHTML = '<div class="panel-card"><div class="panel-title">Select a Yggdrasil Concept</div><p class="muted">Click any synset on the left to inspect its taxonomic chain, meronyms, and LoreScript v5.0 definition.</p></div>';
    return;
  }
  const s = data.synset;
  const chainPills = (data.hypernymChain ?? [])
    .map((h) => `<span class="pill cyan clickable" data-jump-synset="${escapeHtml(h.id)}">${escapeHtml(h.lemma)} (${escapeHtml(h.id)})</span>`)
    .join(' → ');
  const hyponymPills = (data.descendantHyponyms ?? [])
    .slice(0, 30)
    .map((hid) => `<span class="pill teal clickable" data-jump-synset="${escapeHtml(hid)}">${escapeHtml(hid)}</span>`)
    .join(' ');

  pane.innerHTML = `
    <div class="panel-card">
      <div class="panel-header">
        <div>
          <span class="panel-title" style="font-size:15px;">${escapeHtml(s.lemma)}</span>
          <span class="pill gold" style="margin-left:8px;">${escapeHtml(data.conceptId)}</span>
        </div>
        <div class="row" style="gap:6px; align-items:center;">
          <span class="pill ${s.status === 'verified' ? 'safe' : ''}">${escapeHtml(s.pos)} • ${escapeHtml(s.sig)} • ${escapeHtml(s.status)}</span>
          <button id="ygg-insp-edit" class="sm">Edit in Form</button>
          <button id="ygg-insp-relearn" class="sm cyan">Re-Learn via LM</button>
          ${!['entity.n.01', 'act.v.01', 'state_property.a.01'].includes(s.id) ? '<button id="ygg-insp-delete" class="sm crimson">Delete</button>' : ''}
        </div>
      </div>
      <div style="font-size:13px; color:#f1f5f9;">${escapeHtml(s.gloss)}</div>
      <div class="kv-row"><span>Synset ID</span><span>${escapeHtml(s.id)}</span></div>
      <div class="kv-row"><span>Resolved SIG &amp; Phylum</span><span>${escapeHtml(data.wordProfile?.sig ?? s.sig)}${data.wordProfile?.category ? ` (${escapeHtml(data.wordProfile.category)})` : ''}</span></div>
      <div class="kv-row"><span>Inflections</span><span>${escapeHtml((s.inflections ?? []).join(', ') || 'none')}</span></div>
      <div class="kv-row"><span>Inherited Meronyms (Parts)</span><span>${escapeHtml((data.inheritedMeronyms ?? []).join(', ') || 'none')}</span></div>
      <div class="kv-row"><span>Synonyms</span><span>${escapeHtml((s.synonyms ?? []).join(', ') || 'none')}</span></div>
      <div class="kv-row"><span>Tags</span><span>${escapeHtml((s.tags ?? []).join(', ') || 'none')}</span></div>
    </div>

    ${data.traceryPreview ? `
    <div class="panel-card">
      <div class="panel-title">Live Tracery Lexical Pools (<code>#lex:&lt;target&gt;.&lt;rel&gt;#</code>)</div>
      <div class="kv-row"><span><code>${escapeHtml(data.traceryPreview.glossRule)}</code></span><span>${escapeHtml(data.traceryPreview.glossExpanded)}</span></div>
      <div class="kv-row"><span><code>${escapeHtml(data.traceryPreview.sigRule)}</code></span><span>${escapeHtml(data.traceryPreview.sigExpanded)}</span></div>
      <div class="kv-row"><span><code>${escapeHtml(data.traceryPreview.posRule)}</code></span><span>${escapeHtml(data.traceryPreview.posExpanded)}</span></div>
      <div class="kv-row"><span><code>${escapeHtml(data.traceryPreview.inflectionRule)}</code></span><span>${escapeHtml(data.traceryPreview.inflectionExpanded)}</span></div>
    </div>` : ''}

    <div class="panel-card">
      <div class="panel-title">Taxonomic Chain (Yggdrasil <code>&gt;&gt;taxonomic:is_a&gt;&gt;</code>)</div>
      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">${chainPills || '<span class="muted">Root synset</span>'}</div>
      ${hyponymPills ? `<div style="margin-top:8px;"><div class="telemetry-title"><span>Descendant Hyponyms (${data.descendantHyponyms.length})</span><span></span></div><div style="display:flex; flex-wrap:wrap; gap:6px;">${hyponymPills}</div></div>` : ''}
    </div>

    <div class="panel-card">
      <div class="panel-header">
        <span class="panel-title">Executable LoreScript v5.0 Representation</span>
        <div class="row">
          <button id="ygg-insp-copy-ls" class="sm">Copy LoreScript</button>
          <button id="ygg-insp-send-lab" class="sm teal">Open in LoreScript Lab →</button>
        </div>
      </div>
      <pre class="code telemetry-block">${escapeHtml(data.loreScript || '')}</pre>
      ${data.cognitiveNode ? `<details><summary>Inspect 5-Pillar UCS Cognitive Node JSON</summary><pre class="code telemetry-block" style="margin-top:6px;">${escapeHtml(JSON.stringify(data.cognitiveNode, null, 2))}</pre></details>` : ''}
    </div>
  `;

  pane.querySelectorAll('[data-jump-synset]').forEach((el) => {
    el.addEventListener('click', () => inspectLexiconConcept(el.getAttribute('data-jump-synset')));
  });
  document.getElementById('ygg-insp-edit')?.addEventListener('click', () => {
    const lemEl = document.getElementById('ygg-teach-lemma');
    const posEl = document.getElementById('ygg-teach-pos');
    const hypEl = document.getElementById('ygg-teach-hypernym');
    const sigEl = document.getElementById('ygg-teach-sig');
    const gloEl = document.getElementById('ygg-teach-gloss');
    const merEl = document.getElementById('ygg-teach-meronyms');
    const synEl = document.getElementById('ygg-teach-synonyms');
    const tagEl = document.getElementById('ygg-teach-tags');
    if (lemEl) lemEl.value = s.lemma || '';
    if (posEl) posEl.value = s.pos || 'NOUN';
    if (hypEl) hypEl.value = s.hypernymId || '';
    if (sigEl && Array.from(sigEl.options).some((o) => o.value === (s.sig || 'AUTO'))) sigEl.value = s.sig || 'AUTO';
    if (gloEl) gloEl.value = s.gloss || '';
    if (merEl) merEl.value = (s.meronymPartIds ?? []).map((pid) => pid.replace(/\.(?:[nvrapcdi]|prn)\..*$/, '')).join(', ');
    if (synEl) synEl.value = (s.synonyms ?? []).join(', ');
    if (tagEl) tagEl.value = (s.tags ?? []).join(', ');
    gloEl?.focus();
    showToast('Loaded into Edit Form', 'info', 'Save via Verify & Commit to overwrite this concept.');
  });
  document.getElementById('ygg-insp-relearn')?.addEventListener('click', (e) =>
    withButtonLoading(e.currentTarget, 'Re-Learning...', async () => {
      const materializeCard = Boolean(document.getElementById('ygg-teach-materialize')?.checked);
      const res = await api('/api/learn-concept', 'POST', {
        term: s.lemma,
        forceRefresh: true,
        loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
        apiFormat: loopbackConfig.apiFormat,
        model: loopbackConfig.modelName,
        materializeCard,
      });
      const lr = res.learned ?? {};
      if (res.state) applyState(res.state, lr.status === 'learned_and_committed');
      await loadLexiconList();
      await inspectLexiconConcept(lr.synsetId || s.id);
      showToast(
        `Re-Learned "${s.lemma}": ${lr.status || 'done'}`,
        lr.status === 'learned_and_committed' ? 'ok' : 'warn',
        lr.errorReason || lr.hypernym || '',
      );
    }),
  );
  document.getElementById('ygg-insp-delete')?.addEventListener('click', async () => {
    if (!window.confirm(`Delete concept "${s.lemma}" (${s.id}) from Yggdrasil?`)) return;
    const res = await api(`/api/lexicon?id=${encodeURIComponent(s.id)}`, 'DELETE');
    lexiconState.selectedId = null;
    lexiconState.inspectData = null;
    if (res.state) applyState(res.state, true);
    await loadLexiconList();
    showToast('Concept Deleted', 'info', `${s.lemma} (${s.id}) removed.`);
  });
  document.getElementById('ygg-insp-copy-ls')?.addEventListener('click', async () => {
    const ok = await copyToClipboard(data.loreScript || '');
    showToast(ok ? 'Copied LoreScript' : 'Copy Failed', ok ? 'ok' : 'error');
  });
  document.getElementById('ygg-insp-send-lab')?.addEventListener('click', () => {
    const lab = document.getElementById('ls-lab-input');
    if (lab) lab.value = `---\nlorescript: "5.0"\n---\n${data.loreScript || ''}`;
    switchWorkspace('chat');
    showToast('Loaded into LoreScript v5.0 Lab', 'ok');
  });
}

async function queueBrowserFiles(fileList) {
  for (const file of Array.from(fileList)) {
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf');
    const isTextLike = lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt');
    if (isTextLike && file.size <= 2 * 1024 * 1024) {
      yggQueueSeq += 1;
      const text = await file.text();
      yggQueue.push({
        id: `qf-${yggQueueSeq}`,
        name: file.name,
        size: file.size,
        format: lower.endsWith('.txt') ? 'txt' : 'md',
        text,
      });
    } else {
      if (file.size >= 5 * 1024 * 1024) {
        showToast(
          'Streaming Local Upload',
          'info',
          `Staging ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB) directly as binary...`,
        );
      }
      try {
        const uploaded = await uploadBinaryFile(file);
        yggQueueSeq += 1;
        yggQueue.push({
          id: `qf-${yggQueueSeq}`,
          name: file.name,
          size: uploaded.byteLength ?? file.size,
          format: isPdf ? 'pdf' : (uploaded.format || 'other'),
          uploadId: uploaded.uploadId,
        });
      } catch (err) {
        const detail = err?.plainEnglish || err?.message || String(err);
        showToast(`Could Not Queue ${file.name}`, 'error', detail);
      }
    }
  }
  renderYggQueue();
}

function renderYggQueue() {
  const listEl = document.getElementById('ygg-queue-list');
  const countEl = document.getElementById('ygg-queue-count');
  const planBtn = document.getElementById('ygg-btn-plan');
  if (planBtn) planBtn.disabled = yggQueue.length === 0;
  if (countEl) countEl.textContent = `${yggQueue.length} file${yggQueue.length === 1 ? '' : 's'}`;
  if (!listEl) return;
  if (yggQueue.length === 0) {
    listEl.innerHTML = '<div class="muted" style="font-size:11.5px;">No files queued yet. Drop .md, .txt, or .pdf above or paste a note.</div>';
    return;
  }
  listEl.innerHTML = yggQueue.map((item) => {
    const sizeLabel = item.size >= 1024 * 1024
      ? `${(item.size / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(item.size / 1024))} KB`;
    return `
    <div class="file-queue-item">
      <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
        <span class="pill teal" style="padding:1px 6px; font-size:10px;">.${escapeHtml(item.format)}</span>
        <span style="margin-left:5px;">${escapeHtml(item.name)}</span>
        <span class="muted" style="font-size:10px;">(${sizeLabel})</span>
      </div>
      <button class="sm crimson" data-remove-file="${escapeHtml(item.id)}">Remove</button>
    </div>
  `;
  }).join('');
  listEl.querySelectorAll('[data-remove-file]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-remove-file');
      const idx = yggQueue.findIndex((f) => f.id === id);
      if (idx >= 0) {
        const [removed] = yggQueue.splice(idx, 1);
        if (removed?.uploadId) {
          fetch(`/api/uploads/binary?id=${encodeURIComponent(removed.uploadId)}`, { method: 'DELETE' }).catch(() => { });
        }
      }
      renderYggQueue();
    });
  });
}

function renderYggdrasilImportPane(st) {
  renderYggQueue();
  const commitBtn = document.getElementById('ygg-btn-commit');
  const checkedCount = yggDraftPlan ? yggDraftPlan.editableCards.filter((c) => c.include).length : 0;
  if (commitBtn) {
    commitBtn.disabled = !yggDraftPlan || checkedCount === 0;
    commitBtn.textContent = checkedCount > 0 ? `2. Commit ${checkedCount} Checked Card${checkedCount === 1 ? '' : 's'} to Core` : '2. Commit Checked Cards to Core';
  }

  const pane = document.getElementById('ygg-results-pane');
  if (!pane || !st) return;
  const chunks = [];

  if (yggLastCommit) {
    const c = yggLastCommit.commit;
    const linksList = c.importedNuids.map((nuid) =>
      `<span class="pill cyan clickable" data-jump-card="${escapeHtml(nuid)}">${escapeHtml(nuid)}</span>`
    ).join(' ');
    chunks.push(`
      <div class="panel-card" style="border-color:rgba(16,185,129,0.5); background:rgba(16,185,129,0.06);">
        <div class="panel-header">
          <span class="panel-title" style="color:#6ee7b7;">Yggdrasil Commit Complete (${escapeHtml(c.wizard)})</span>
          <div class="row">
            <span class="pill safe">Batch: ${escapeHtml(c.batchId)}</span>
            <button class="crimson sm" id="ygg-undo-last-commit">Undo Batch</button>
          </div>
        </div>
        <div class="muted">
          ${c.applied
        ? `Committed ${c.importedNuids.length} card(s) directly in Discovery mode. Click any NUID below to inspect it in Box &amp; Lid Core:`
        : `Staged ${c.proposals.length} proposal(s) in Outline mode. Approve them in Box &amp; Lid Core -> Pending Proposals.`}
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">${linksList || '<span class="muted">See Pending Proposals in Box &amp; Lid Core.</span>'}</div>
      </div>
    `);
  }

  if (!yggDraftPlan) {
    chunks.push(`
      <div class="panel-card">
        <div class="panel-title">Ready to Plan a Document Import</div>
        <p class="muted" style="margin:0;">
          1. Drop <strong>.md</strong>, <strong>.txt</strong>, or <strong>.pdf</strong> documents in the left panel or click <strong>+ Add Pasted Note</strong>.<br/>
          2. Click <strong>1. Dry-Run Plan (0 Writes)</strong> to extract entities, classify 101-SIG types, detect collisions &amp; <code>[TBD]</code> gaps without mutating your vault.<br/>
          3. Review/edit extracted cards, then click <strong>2. Commit Checked Cards to Core</strong> to save them permanently.
        </p>
      </div>
    `);
  } else {
    const { plan, fileReports, canonHashUnchanged, editableCards } = yggDraftPlan;

    chunks.push(`
      <div class="panel-card">
        <div class="panel-header">
          <span class="panel-title">Step 1: Extraction &amp; Dry-Run Plan (${escapeHtml(plan.wizard)})</span>
          <div class="row">
            <span class="pill ${canonHashUnchanged ? 'safe' : 'crimson'}">${canonHashUnchanged ? '0 Writes • Canon Hash Unchanged' : 'Hash Changed!'}</span>
            <span class="pill ${plan.valid ? 'safe' : 'crimson'}">${plan.valid ? 'Plan Valid' : `${plan.errors.length} Plan Error(s)`}</span>
          </div>
        </div>
        <div class="row" style="flex-wrap:wrap;">
          <span class="pill teal">Proposed Cards: ${editableCards.length}</span>
          <span class="pill cyan">Proposed Links: ${plan.links.length}</span>
          <span class="pill ${plan.collisions.length ? 'warn' : 'safe'}">Collisions: ${plan.collisions.length}</span>
          <span class="pill ${plan.tbdGaps.length ? 'gold' : 'safe'}">TBD Gaps: ${plan.tbdGaps.length}</span>
        </div>
        ${plan.errors.length ? `<div class="error-card"><strong>Plan Errors:</strong><pre class="code">${escapeHtml(plan.errors.join('\n'))}</pre></div>` : ''}
      </div>
    `);

    chunks.push(`
      <div class="panel-card">
        <div class="panel-title">Document Extraction Reports (${fileReports.length})</div>
        <table class="ygg-table">
          <thead>
            <tr><th>File</th><th>Format</th><th>Status</th><th>Mode</th><th>Entities</th><th>Notes / Errors</th></tr>
          </thead>
          <tbody>
            ${fileReports.map((fr) => `
              <tr>
                <td style="font-family:var(--mono);">${escapeHtml(fr.name)}</td>
                <td><span class="pill" style="padding:1px 6px;">.${escapeHtml(fr.format)}</span></td>
                <td>${fr.ok ? `<span class="badge-ok">OK (${fr.pageCount}p, ${fr.charCount} chars)</span>` : `<span class="badge-fail">FAILED</span>`}</td>
                <td style="font-family:var(--mono); font-size:11px;">${escapeHtml(fr.modeUsed)}</td>
                <td>${fr.extractedEntityCount}</td>
                <td>
                  ${fr.errors?.length ? `<span class="badge-fail">${escapeHtml(fr.errors.join('; '))}</span>` : ''}
                  ${fr.warnings?.length ? `<span class="badge-warn">${escapeHtml(fr.warnings.join('; '))}</span>` : ''}
                  ${!fr.errors?.length && !fr.warnings?.length ? `<span class="muted">${escapeHtml((fr.textPreview || '').slice(0, 90))}...</span>` : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `);

    const sigOptions = (st.availableSigs ?? []).map((s) => `<option value="${escapeHtml(s.sig)}">${escapeHtml(s.sig)} — ${escapeHtml(s.label)}</option>`).join('');
    const YGG_CARD_PREVIEW_CAP = 150;
    const YGG_LINK_PREVIEW_CAP = 100;
    const previewCards = editableCards.slice(0, YGG_CARD_PREVIEW_CAP);
    const previewLinks = plan.links.slice(0, YGG_LINK_PREVIEW_CAP);
    chunks.push(`
      <div class="panel-card">
        <div class="panel-header">
          <span class="panel-title">Proposed Cards Preview (Editable Before Commit)</span>
          <div class="row">
            <button class="sm" id="ygg-check-all">Check All</button>
            <button class="sm" id="ygg-uncheck-all">Uncheck All</button>
          </div>
        </div>
        ${editableCards.length > YGG_CARD_PREVIEW_CAP ? `<div class="muted" style="margin-bottom:6px; font-size:11px;">Showing first ${YGG_CARD_PREVIEW_CAP} of ${editableCards.length} proposed cards — Check All / Uncheck All and Commit apply to all ${editableCards.length} cards.</div>` : ''}
        ${editableCards.length === 0 ? '<div class="muted">No cards extracted from these files.</div>' : `
          <table class="ygg-table">
            <thead>
              <tr><th style="width:32px;">Use</th><th>Title</th><th style="width:155px;">SIG</th><th>NUID</th><th>Diagnostics</th></tr>
            </thead>
            <tbody>
              ${previewCards.map((c, idx) => `
                <tr>
                  <td><input type="checkbox" data-ygg-chk="${idx}" ${c.include ? 'checked' : ''} /></td>
                  <td><input type="text" data-ygg-title="${idx}" value="${escapeHtml(c.title)}" /></td>
                  <td>
                    <select data-ygg-sig="${idx}">
                      ${sigOptions.replace(`value="${escapeHtml(c.sig)}"`, `value="${escapeHtml(c.sig)}" selected`)}
                    </select>
                  </td>
                  <td style="font-family:var(--mono); font-size:10.5px;">${escapeHtml(c.nuid)}</td>
                  <td>
                    ${c.collision ? `<span class="pill warn" style="padding:1px 6px;">${escapeHtml(c.collision.reason)}</span>` : '<span class="pill safe" style="padding:1px 6px;">new</span>'}
                    ${c.tbdCount > 0 ? `<span class="pill gold" style="padding:1px 6px;">${c.tbdCount} TBD</span>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `}
        ${plan.links.length > 0 ? `
          <div style="margin-top:8px;">
            <div class="telemetry-title"><span>Proposed SVO Relationships (${plan.links.length}${plan.links.length > YGG_LINK_PREVIEW_CAP ? `, showing first ${YGG_LINK_PREVIEW_CAP}` : ''})</span><span></span></div>
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${previewLinks.map((l) => `
                <div class="kv-row">
                  <span>${escapeHtml(l.sourceNuid)} —[<strong>${escapeHtml(l.relationshipType)}</strong>]→ ${escapeHtml(l.targetNuid)}</span>
                  <span class="muted">${escapeHtml(l.id)}</span>
                </div>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `);
  }

  const history = st.yggdrasilHistory ?? [];
  chunks.push(`
    <div class="panel-card">
      <div class="panel-header">
        <span class="panel-title">Recent Yggdrasil Import Batches</span>
        <span class="pill">${history.length}</span>
      </div>
      ${history.length === 0 ? '<div class="muted">No Yggdrasil batches committed in this session yet.</div>' : `
        <table class="ygg-table">
          <thead><tr><th>Batch ID</th><th>Mode</th><th>Files</th><th>Cards / Proposals</th><th>Action</th></tr></thead>
          <tbody>
            ${history.map((h) => `
              <tr>
                <td style="font-family:var(--mono);">${escapeHtml(h.batchId)}</td>
                <td>${escapeHtml(h.mode)}</td>
                <td class="muted">${escapeHtml((h.fileNames ?? []).join(', ') || 'manual')}</td>
                <td>${h.applied ? `${h.importedNuids.length} cards` : `${h.proposalCount} proposals`}</td>
                <td>${h.undone ? '<span class="muted">Undone</span>' : h.applied ? `<button class="crimson sm" data-undo-batch="${escapeHtml(h.batchId)}">Undo Batch</button>` : '<span class="muted">Review in Box &amp; Lid</span>'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>
  `);

  pane.innerHTML = chunks.join('');

  pane.querySelectorAll('[data-jump-card]').forEach((el) => {
    el.addEventListener('click', () => openCardInWorkbench(el.getAttribute('data-jump-card')));
  });

  document.getElementById('ygg-undo-last-commit')?.addEventListener('click', async () => {
    if (!yggLastCommit?.commit?.batchId) return;
    await undoBatchById(yggLastCommit.commit.batchId);
  });

  pane.querySelectorAll('[data-undo-batch]').forEach((btn) => {
    btn.addEventListener('click', async () => undoBatchById(btn.getAttribute('data-undo-batch')));
  });

  document.getElementById('ygg-check-all')?.addEventListener('click', () => {
    if (!yggDraftPlan) return;
    yggDraftPlan.editableCards.forEach((c) => { c.include = true; });
    renderYggdrasilImportPane(appState);
  });
  document.getElementById('ygg-uncheck-all')?.addEventListener('click', () => {
    if (!yggDraftPlan) return;
    yggDraftPlan.editableCards.forEach((c) => { c.include = false; });
    renderYggdrasilImportPane(appState);
  });

  pane.querySelectorAll('[data-ygg-chk]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const idx = Number(chk.getAttribute('data-ygg-chk'));
      if (yggDraftPlan?.editableCards[idx]) {
        yggDraftPlan.editableCards[idx].include = chk.checked;
      }
    });
  });
  pane.querySelectorAll('[data-ygg-title]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const idx = Number(inp.getAttribute('data-ygg-title'));
      if (yggDraftPlan?.editableCards[idx]) yggDraftPlan.editableCards[idx].title = inp.value;
    });
  });
  pane.querySelectorAll('[data-ygg-sig]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.getAttribute('data-ygg-sig'));
      if (yggDraftPlan?.editableCards[idx]) {
        yggDraftPlan.editableCards[idx].sig = sel.value;
        yggDraftPlan.editableCards[idx].type = sel.value;
      }
    });
  });
}

async function undoBatchById(batchId) {
  const res = await api('/api/core/undo', 'POST', { targetId: batchId, cascade: true });
  if (res.result?.ok) {
    showToast('Batch Undone', 'ok', `Restored world prior to batch ${batchId}.`);
    if (yggLastCommit?.commit?.batchId === batchId) yggLastCommit = null;
  }
  if (res.state) applyState(res.state, true);
}

// ── Workspace 4: Box & Lid Core Workbench ────────────────────────────────────

async function ensureWbTemplatesLoaded() {
  if (wbTemplatesCache.length > 0) return wbTemplatesCache;
  try {
    const res = await api('/api/core/templates', 'GET');
    wbTemplatesCache = res.templates ?? [];
  } catch {
    wbTemplatesCache = [];
  }
  return wbTemplatesCache;
}

async function openCardInWorkbench(nuid) {
  wbState.selectedNuid = nuid;
  wbState.isNewCard = false;
  wbState.draftCard = null;
  switchWorkspace('workbench');
  await loadSelectedCardDetail(nuid);
}

async function loadSelectedCardDetail(nuid) {
  if (!nuid) {
    wbState.detail = null;
    wbState.cognitiveNode = null;
    wbState.draftFields = [];
    wbState.draftFieldMeta = {};
    wbState.draftBoundary = null;
    wbState.draftCard = null;
    renderWorkbenchEditor(appState);
    return;
  }
  try {
    await ensureWbTemplatesLoaded();
    const [detail, cog] = await Promise.all([
      api(`/api/core/card?nuid=${encodeURIComponent(nuid)}`, 'GET'),
      api(`/api/core/cognitive-node?nuid=${encodeURIComponent(nuid)}&zoom=${wbState.cognitiveZoom}`, 'GET').catch(() => null),
    ]);
    wbState.detail = detail;
    wbState.cognitiveNode = cog;
    wbState.isNewCard = false;
    wbState.draftCard = null;
    wbState.draftFieldMeta = { ...(detail.card.fieldMeta ?? {}) };
    wbState.draftBoundary = detail.card.boundary ? { ...detail.card.boundary } : { state: 'open', clearance: 'public', summaryDigest: detail.card.title };
    wbState.draftFields = Object.entries(detail.card.fields ?? {}).map(([key, value]) => ({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
      visibility: wbState.draftFieldMeta[key]?.visibility ?? 'public',
    }));
    renderWorkbenchEditor(appState);
  } catch {
    wbState.detail = null;
    wbState.cognitiveNode = null;
    wbState.draftFields = [];
    wbState.draftFieldMeta = {};
    wbState.draftBoundary = null;
    wbState.draftCard = null;
    renderWorkbenchEditor(appState);
  }
}

function captureWorkbenchFormDraft() {
  const titleEl = document.getElementById('wb-edit-title');
  const sigEl = document.getElementById('wb-edit-sig');
  const tplEl = document.getElementById('wb-edit-template');
  const nuidEl = document.getElementById('wb-edit-nuid');
  const tagsEl = document.getElementById('wb-edit-tags');
  const contentEl = document.getElementById('wb-edit-content');
  const bStateEl = document.getElementById('wb-bnd-state');
  const bClearEl = document.getElementById('wb-bnd-clearance');
  const bDigestEl = document.getElementById('wb-bnd-digest');
  if (!titleEl || !sigEl) return;
  wbState.draftCard = {
    title: titleEl.value,
    sig: sigEl.value,
    templateId: tplEl ? tplEl.value : '',
    nuid: nuidEl ? nuidEl.value : '',
    tags: tagsEl
      ? tagsEl.value.split(',').map((t) => t.trim()).filter(Boolean)
      : [],
    content: contentEl ? contentEl.value : '',
  };
  if (bStateEl) {
    wbState.draftBoundary = {
      ...(wbState.draftBoundary ?? {}),
      state: bStateEl.value,
      clearance: bClearEl?.value || 'public',
      summaryDigest: bDigestEl?.value || '',
    };
  }
}

function renderWorkbenchWorkspace(st) {
  const quickSigs = ['ALL', 'RUNE', 'CPT', 'MOD', 'REF', 'ORG', 'PRJ', 'PER', 'TEC', 'CUI', 'VEH', 'SKL', 'CHA', 'LOC', 'LOR', 'EVN'];
  const chipsEl = document.getElementById('wb-sig-chips');
  chipsEl.innerHTML = quickSigs.map((s) =>
    `<button class="sig-chip ${wbState.sigFilter === s ? 'active' : ''}" data-wb-sig="${s}">${s}</button>`
  ).join('');
  chipsEl.querySelectorAll('[data-wb-sig]').forEach((btn) => {
    btn.addEventListener('click', () => {
      wbState.sigFilter = btn.getAttribute('data-wb-sig');
      renderWorkbenchWorkspace(appState);
    });
  });

  const totalCardCount = st.totalVisibleCards ?? st.vaultStatus?.cards ?? st.cards?.length ?? 0;
  const q = wbState.search.trim().toLowerCase();
  const useRemotePaged = Boolean(st.cardsTruncated) && Array.isArray(wbState.pagedCards);
  const sourceCards = useRemotePaged ? wbState.pagedCards : (st.cards ?? []);
  const filteredCards = sourceCards.filter((c) => {
    if (wbState.sigFilter !== 'ALL' && c.sig !== wbState.sigFilter) return false;
    if (!q) return true;
    return (
      c.nuid.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.sig.toLowerCase().includes(q) ||
      c.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  if (st.cardsTruncated && wbState.lastRemoteKey !== `${wbState.sigFilter}::${q}::${st.canonicalHash}`) {
    loadWorkbenchPagedCards(st);
  }

  const matchedDisplay = useRemotePaged ? (wbState.remoteMatched ?? filteredCards.length) : filteredCards.length;
  document.getElementById('wb-card-count').textContent = `${matchedDisplay}/${totalCardCount}`;
  const listEl = document.getElementById('wb-card-list');
  const WB_LIST_CAP = 200;
  let visibleWbCards = filteredCards.slice(0, WB_LIST_CAP);
  if (wbState.selectedNuid && !wbState.isNewCard && !visibleWbCards.some((c) => c.nuid === wbState.selectedNuid)) {
    const selCard = filteredCards.find((c) => c.nuid === wbState.selectedNuid);
    if (selCard) visibleWbCards = [selCard, ...visibleWbCards.slice(0, WB_LIST_CAP - 1)];
  }
  const truncatedNotice =
    filteredCards.length > WB_LIST_CAP
      ? `<div class="muted" style="padding:6px 4px; font-size:11px;">Showing ${visibleWbCards.length} of ${filteredCards.length} matching cards — refine search or SIG filter to narrow.</div>`
      : '';
  listEl.innerHTML = filteredCards.length === 0
    ? '<div class="muted">No visible cards match your filter or current Huginn lens.</div>'
    : visibleWbCards.map((c) => `
      <div class="card-list-item ${wbState.selectedNuid === c.nuid && !wbState.isNewCard ? 'selected' : ''}" data-wb-nuid="${escapeHtml(c.nuid)}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:12px; color:#f8fafc;">${escapeHtml(c.title)}</strong>
          <span class="pill" style="padding:1px 6px; font-size:10px;">${escapeHtml(c.sig)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; font-family:var(--mono); font-size:10px; color:var(--muted);">
          <span>${escapeHtml(c.nuid)}</span>
          <span>${c.boundaryState && c.boundaryState !== 'open' ? `[${escapeHtml(c.boundaryState)}] ` : ''}${c.hasTbd ? '<span class="badge-warn">[TBD]</span>' : `v${c.version}`}</span>
        </div>
      </div>
    `).join('') + truncatedNotice;

  listEl.onclick = (ev) => {
    const item = ev.target.closest?.('[data-wb-nuid]');
    if (!item) return;
    const nuid = item.getAttribute('data-wb-nuid');
    wbState.selectedNuid = nuid;
    wbState.isNewCard = false;
    renderWorkbenchWorkspace(appState);
    loadSelectedCardDetail(nuid);
  };

  if (!wbState.isNewCard && !wbState.selectedNuid && filteredCards.length > 0) {
    wbState.selectedNuid = filteredCards[0].nuid;
    loadSelectedCardDetail(wbState.selectedNuid);
  } else {
    renderWorkbenchEditor(st);
  }

  document.getElementById('wb-authoring-mode').value = st.worldSettings?.authoringMode ?? 'discovery';
  document.getElementById('wb-shadow-enabled').checked = Boolean(st.worldSettings?.shadowEnabled);
  document.getElementById('wb-time-mode').value = st.worldSettings?.timeMode ?? 'step';

  const pendingProposals = (st.proposals ?? []).filter((p) => p.status === 'pending');
  document.getElementById('wb-proposals-count').textContent = String(pendingProposals.length);
  const propList = document.getElementById('wb-proposals-list');
  propList.innerHTML = pendingProposals.length === 0
    ? '<div class="muted" style="font-size:11.5px;">No pending proposals. Switch Authoring Mode to Outline to stage edits for approval.</div>'
    : pendingProposals.map((p) => `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>${escapeHtml(p.kind)} • ${escapeHtml(p.sig)}</span><span>t${p.tick}</span></div>
        <div style="font-weight:700; font-size:12px;">${escapeHtml(p.title)}</div>
        <div class="muted" style="font-family:var(--mono); font-size:10.5px;">${escapeHtml(p.targetNuid)} by ${escapeHtml(p.actor)}</div>
        <div class="row" style="margin-top:6px;">
          <button class="emerald sm" style="flex:1;" data-prop-approve="${escapeHtml(p.id)}">Approve</button>
          <button class="crimson sm" style="flex:1;" data-prop-reject="${escapeHtml(p.id)}">Reject</button>
        </div>
      </div>
    `).join('');

  propList.querySelectorAll('[data-prop-approve]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await api('/api/core/proposal/decide', 'POST', { proposalId: btn.getAttribute('data-prop-approve'), decision: 'approve' });
      showToast('Proposal Approved', 'ok');
      if (res.state) applyState(res.state);
    });
  });
  propList.querySelectorAll('[data-prop-reject]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await api('/api/core/proposal/decide', 'POST', { proposalId: btn.getAttribute('data-prop-reject'), decision: 'reject' });
      showToast('Proposal Rejected', 'info');
      if (res.state) applyState(res.state);
    });
  });

  const tbds = st.tbdFrontier ?? [];
  document.getElementById('wb-tbd-count').textContent = String(tbds.length);
  const tbdList = document.getElementById('wb-tbd-list');
  tbdList.innerHTML = tbds.length === 0
    ? '<div class="muted" style="font-size:11.5px;">Zero open [TBD] gaps in visible canon.</div>'
    : tbds.map((g) => `
      <div class="card-list-item" data-tbd-nuid="${escapeHtml(g.nuid)}">
        <div style="font-family:var(--mono); font-size:10.5px; color:var(--gold);">${escapeHtml(g.nuid)} • ${escapeHtml(g.field)}</div>
        <div class="muted" style="font-size:11px;">${escapeHtml(g.question || g.reason)}</div>
      </div>
    `).join('');

  tbdList.querySelectorAll('[data-tbd-nuid]').forEach((el) => {
    el.addEventListener('click', () => openCardInWorkbench(el.getAttribute('data-tbd-nuid')));
  });
}

async function refreshColdStorageList() {
  const listEl = document.getElementById('wb-cold-list');
  const countEl = document.getElementById('wb-cold-count');
  if (!listEl) return;
  try {
    const res = await api('/api/cold-storage?limit=50', 'GET');
    const hits = Array.isArray(res.hits) ? res.hits : [];
    if (countEl) countEl.textContent = String(hits.length);
    if (hits.length === 0) {
      listEl.innerHTML = '<div class="muted" style="font-size:11px;">Zero cards in cold storage.</div>';
      return;
    }
    listEl.innerHTML = hits.map((h) => `
      <div class="telemetry-block" style="padding:6px 8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:11.5px;">${escapeHtml(h.title || h.nuid)}</strong>
          <button type="button" class="sm emerald" data-cold-revive="${escapeHtml(h.nuid)}">Revive</button>
        </div>
        <div class="muted" style="font-family:var(--mono); font-size:10px;">${escapeHtml(h.nuid)} • ${escapeHtml(h.coldReason || 'archived')}</div>
      </div>
    `).join('');
    listEl.querySelectorAll('[data-cold-revive]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nuid = btn.getAttribute('data-cold-revive');
        const rev = await api('/api/cold-storage/revive', 'POST', { nuid });
        if (rev.state) applyState(rev.state, true);
        await refreshColdStorageList();
        showToast('Revived from Cold Storage', 'ok', nuid);
      });
    });
  } catch (err) {
    listEl.innerHTML = `<div class="muted" style="font-size:11px;">Cold storage scan failed: ${escapeHtml(err instanceof Error ? err.message : String(err))}</div>`;
  }
}

document.getElementById('wb-cold-refresh')?.addEventListener('click', () => refreshColdStorageList());

function renderWorkbenchEditor(st) {
  const editor = document.getElementById('wb-card-editor');
  if (!st || !editor) return;

  if (!wbState.isNewCard && !wbState.detail) {
    editor.innerHTML = `
      <div class="panel-card">
        <div class="panel-title">Box &amp; Lid Cognitive Editor</div>
        <p class="muted" style="margin:0;">Select any card on the left or click <strong>+ New</strong> to author a Box (Markdown + LoreScript v5.0 + structured fields) and inspect its live 5-pillar UCS Lid.</p>
      </div>
    `;
    return;
  }

  const baseCard = wbState.isNewCard
    ? { nuid: '', title: '', sig: 'CPT', templateId: '', tags: [], content: '', version: 0 }
    : wbState.detail.card;
  const card = wbState.draftCard ? { ...baseCard, ...wbState.draftCard } : baseCard;
  const bnd = wbState.draftBoundary ?? card.boundary ?? { state: 'open', clearance: 'public', summaryDigest: card.title };

  const sigOpts = (st.availableSigs ?? []).map((s) =>
    `<option value="${escapeHtml(s.sig)}" ${s.sig === card.sig ? 'selected' : ''}>${escapeHtml(s.sig)} — ${escapeHtml(s.label)}</option>`
  ).join('');

  const curTplId = card.templateId ?? wbState.detail?.template?.id ?? '';
  const tplOpts = [
    `<option value="">Auto / Default for SIG (${escapeHtml(card.sig)})</option>`,
    ...wbTemplatesCache.map(
      (t) => `<option value="${escapeHtml(t.id)}" ${t.id === curTplId ? 'selected' : ''}>${escapeHtml(t.title)} [${escapeHtml(t.sig || 'COMP')}] (${t.fieldCount} fields)</option>`,
    ),
  ].join('');

  const linkTargets = (st.cards ?? [])
    .filter((c) => c.nuid !== card.nuid)
    .slice(0, 250)
    .map((c) => `<option value="${escapeHtml(c.nuid)}">${escapeHtml(c.title)} [${escapeHtml(c.sig)}] (${escapeHtml(c.nuid)})</option>`)
    .join('');

  const visOptions = ['public', 'known-to-related', 'hidden', 'author-only'];
  const fieldRowsHtml = wbState.draftFields.map((f, idx) => {
    const isTbd = /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]$/i.test(String(f.value).trim());
    const vis = f.visibility || 'public';
    const isSecret = vis === 'hidden' || vis === 'author-only' || /secret|shadow/i.test(f.key);
    const linksToHint = wbState.draftFieldMeta?.[f.key]?.linksTo;
    const linksHintHtml = Array.isArray(linksToHint) && linksToHint.length > 0
      ? `<span class="muted" style="font-size:10px; font-family:var(--mono);">links_to: ${escapeHtml(linksToHint.join(', '))}</span>`
      : '';
    return `
      <div class="field-row with-meta ${isTbd ? 'is-tbd' : ''} ${isSecret ? 'is-secret' : ''}">
        <div style="display:flex; flex-direction:column; gap:2px;">
          <input type="text" data-fld-key="${idx}" value="${escapeHtml(f.key)}" placeholder="field_key" />
          ${linksHintHtml}
        </div>
        <input type="text" data-fld-val="${idx}" value="${escapeHtml(f.value)}" placeholder="value or [TBD: question?]" />
        <select data-fld-vis="${idx}" title="Heimdall Field Visibility">
          ${visOptions.map((v) => `<option value="${v}" ${vis === v ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
        <div class="row" style="gap:4px;">
          <button class="sm" data-fld-tbd="${idx}" title="Set to [TBD]">TBD</button>
          <button class="crimson sm" data-fld-del="${idx}">×</button>
        </div>
      </div>
    `;
  }).join('');

  const linksList = wbState.detail?.links ?? [];
  const tplVal = wbState.detail?.templateValidation;
  const entryFlags = wbState.detail?.entryFlags ?? [];
  const attachableComponents = wbState.detail?.attachableComponents ?? [];
  const linkValidation = wbState.detail?.linkValidation ?? [];
  const linkWarnByTarget = new Map(linkValidation.filter((lv) => !lv.ok).map((lv) => [lv.targetNuid, lv.warning]));
  const cogNode = wbState.cognitiveNode?.node;
  const cogHorizon = wbState.cognitiveNode?.horizon;

  const ucsHtml = !wbState.isNewCard && cogNode ? `
    <div class="panel-card">
      <div class="panel-header">
        <div>
          <span class="panel-title">The Lid — Live 5-Pillar UCS Projection (<code>CognitiveNodeView</code>)</span>
          <div class="muted" style="font-size:11px;">Phylum: <code>${escapeHtml(cogNode.identity.phylum)}</code> • Epistemic: <strong>${escapeHtml(cogNode.kinetics.epistemicStatus)}</strong></div>
        </div>
        <div class="row">
          ${[0, 1, 2].map((z) => `<button class="sm ${wbState.cognitiveZoom === z ? 'gold' : ''}" data-ucs-zoom="${z}">Zoom ${z}</button>`).join('')}
        </div>
      </div>
      <div class="ucs-pillar-grid">
        <div class="ucs-pillar-card">
          <div class="telemetry-title"><span>1. Identity</span><span>${escapeHtml(cogNode.identity.authority)}</span></div>
          <div style="font-size:11px; font-family:var(--mono);">${escapeHtml(cogNode.identity.nuid)} • ${escapeHtml(cogNode.identity.sig)}</div>
          <div class="muted" style="font-size:11px;">Checksum: ${escapeHtml(cogNode.identity.checksum)}</div>
        </div>
        <div class="ucs-pillar-card">
          <div class="telemetry-title"><span>2. State</span><span>${Object.keys(cogNode.state.facts ?? {}).length} facts • ${cogNode.state.unresolvedTbd?.length ?? 0} TBD</span></div>
          <div class="muted" style="font-size:11px;">Tasks: ${escapeHtml((cogNode.state.openTasks ?? []).join(', ') || 'none')}</div>
          <div class="muted" style="font-size:11px;">Gauges: ${escapeHtml((cogNode.state.gauges ?? []).map((g) => `${g.label}=${g.current}/${g.ceiling}`).join(', ') || 'none')}</div>
        </div>
        <div class="ucs-pillar-card">
          <div class="telemetry-title"><span>3. Boundary (Heimdall)</span><span class="pill" style="padding:1px 6px; font-size:10px;">${escapeHtml(cogNode.boundary.state)}</span></div>
          <div class="muted" style="font-size:11px;">Clearance: ${escapeHtml(cogNode.boundary.clearance)} • Rolled TBD: ${cogNode.boundary.rolledUpTbdCount} • Risk: ${cogNode.boundary.rolledUpRiskMilli}/1000</div>
          <div class="muted" style="font-size:10.5px;">Perms (E/C/K/P): ${cogNode.boundary.epistemicPermMilli}/${cogNode.boundary.causalPermMilli}/${cogNode.boundary.kineticPermMilli}/${cogNode.boundary.physicalPermMilli}</div>
        </div>
        <div class="ucs-pillar-card">
          <div class="telemetry-title"><span>4. Topology &amp; 5. Kinetics</span><span>${cogNode.topology.lateralEdges?.length ?? 0} lateral edges</span></div>
          <div class="muted" style="font-size:11px;">Parents: ${escapeHtml(JSON.stringify(cogNode.topology.parentsByAxis))}</div>
          <div class="muted" style="font-size:11px;">Uncertainty: ${cogNode.kinetics.influence.tbdUncertaintyMilli} • Salience: ${cogNode.kinetics.influence.salienceMilli}</div>
        </div>
      </div>
      <details>
        <summary>Fractal Horizon @LORE_CONTEXT Preview (Zoom ${wbState.cognitiveZoom})</summary>
        <pre class="code telemetry-block" style="margin-top:6px;">${escapeHtml(cogHorizon?.text || '(No horizon text available for this observer lens)')}</pre>
      </details>
    </div>
  ` : '';

  editor.innerHTML = `
    <div class="panel-card">
      <div class="panel-header">
        <span class="panel-title">${wbState.isNewCard ? 'Create New Box Card' : `The Box — ${escapeHtml(card.title)}`}</span>
        <div class="row" style="gap:6px; flex-wrap:wrap;">
          ${wbState.isNewCard ? '' : `<span class="pill">v${card.version}</span><button id="wb-scan-sig-whispers" class="sm teal" title="Raise Whispers from this card's missing SIG template questions">Scan Missing SIG Questions</button><button id="wb-delete-card" class="crimson sm">Soft Delete</button>`}
          <button id="wb-save-card" class="gold">${st.worldSettings?.authoringMode === 'outline' ? 'Propose Write (Outline)' : 'Save to Vault'}</button>
        </div>
      </div>

      <div class="form-grid-2">
        <div>
          <label class="field-label" for="wb-edit-title">Title</label>
          <input id="wb-edit-title" type="text" value="${escapeHtml(card.title)}" style="width:100%;" placeholder="Node title..." />
        </div>
        <div>
          <label class="field-label" for="wb-edit-sig">101-SIG Type</label>
          <select id="wb-edit-sig" style="width:100%;">${sigOpts}</select>
        </div>
      </div>

      <div class="row">
        <div style="flex:1;">
          <label class="field-label" for="wb-edit-template">Lore Template (${wbTemplatesCache.length} available)</label>
          <select id="wb-edit-template" style="width:100%;">${tplOpts}</select>
        </div>
        <button id="wb-apply-template" class="sm teal" style="align-self:flex-end;">Apply Template Fields</button>
      </div>
      ${entryFlags.length ? `<div class="row" style="gap:6px; flex-wrap:wrap;"><span class="muted" style="font-size:11px;">Entry Flags:</span>${entryFlags.map((fl) => `<span class="pill gold" style="padding:1px 6px; font-size:10px;">${escapeHtml(fl)}</span>`).join('')}</div>` : ''}
      ${attachableComponents.length ? `<div class="row" style="gap:6px; flex-wrap:wrap; align-items:center;"><span class="muted" style="font-size:11px;">Attach Components:</span>${attachableComponents.map((comp) => `<button class="sm" data-apply-comp="${escapeHtml(comp.id)}">+ ${escapeHtml(comp.title)}</button>`).join('')}</div>` : ''}
      ${tplVal && tplVal.issues?.length ? `<div class="muted" style="font-size:11px; color:var(--gold);">Template notices: ${escapeHtml(tplVal.issues.map((i) => i.message).slice(0, 3).join(' | '))}</div>` : ''}

      <div class="form-grid-2">
        <div>
          <label class="field-label" for="wb-edit-nuid">NUID ${wbState.isNewCard ? '(blank = auto, or type CONCEPT:name.01)' : '(immutable)'}</label>
          <input id="wb-edit-nuid" type="text" value="${escapeHtml(card.nuid)}" ${wbState.isNewCard ? '' : 'readonly'} style="width:100%; opacity:${wbState.isNewCard ? '1' : '0.75'};" placeholder="Auto or CONCEPT:word.01" />
        </div>
        <div>
          <label class="field-label" for="wb-edit-tags">Tags (comma separated)</label>
          <input id="wb-edit-tags" type="text" value="${escapeHtml((card.tags ?? []).join(', '))}" style="width:100%;" placeholder="tag1, tag2" />
        </div>
      </div>

      <div>
        <div class="telemetry-title">
          <span>Card Content (Prose &amp; Executable LoreScript v5.0 Source)</span>
          <div class="row">
            <button id="wb-lore-validate" class="sm">Validate LoreScript</button>
            <button id="wb-lore-run" class="sm emerald">Execute LoreScript</button>
          </div>
        </div>
        <textarea id="wb-edit-content" rows="4" placeholder="Write prose, typed edges ([[A]] >>causal:triggers>> [[B]]), @CONCEPT, @ACT, @TASK...">${escapeHtml(card.content ?? '')}</textarea>
        <pre id="wb-lore-check-output" class="code telemetry-block" style="display:none; margin-top:6px; font-size:11px;"></pre>
      </div>

      <div>
        <div class="telemetry-title">
          <span>Structured Fields (${wbState.draftFields.length}) — with Heimdall Visibility</span>
          <button id="wb-add-field" class="sm teal">+ Add Field</button>
        </div>
        <div id="wb-fields-container" style="display:flex; flex-direction:column; gap:6px;">
          ${fieldRowsHtml || '<div class="muted" style="font-size:11px;">No fields yet. Click + Add Field or Apply Template Fields.</div>'}
        </div>
      </div>

      <div class="telemetry-block">
        <div class="telemetry-title"><span>Heimdall Containment Boundary</span><span>Masks internal TBDs/secrets when sealed</span></div>
        <div class="form-grid-2">
          <div>
            <label class="field-label" for="wb-bnd-state">Boundary State</label>
            <select id="wb-bnd-state" style="width:100%;">
              ${['open', 'sealed', 'isolated', 'breached', 'abstract'].map((s) => `<option value="${s}" ${bnd.state === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label" for="wb-bnd-clearance">Clearance</label>
            <select id="wb-bnd-clearance" style="width:100%;">
              ${visOptions.map((c) => `<option value="${c}" ${bnd.clearance === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </div>
        </div>
        <div style="margin-top:6px;">
          <label class="field-label" for="wb-bnd-digest">Boundary Summary Digest (Safe summary shown above seal)</label>
          <input id="wb-bnd-digest" type="text" value="${escapeHtml(bnd.summaryDigest ?? '')}" style="width:100%;" placeholder="Short summary exposed when sealed" />
        </div>
      </div>
    </div>

    ${ucsHtml}

    ${wbState.isNewCard ? '' : `
      <div class="panel-card">
        <div class="telemetry-title"><span>Connected Links (${linksList.length})</span><span>Typed Directional Knowledge Graph</span></div>
        <div style="display:flex; flex-direction:column; gap:4px;">
          ${linksList.map((l) => {
    const dir = l.direction ?? (l.isBidirectional ? 'bidirectional' : 'forward');
    const arrow = dir === 'reverse' ? '<<' : dir === 'bidirectional' ? '<< >>' : '>>';
    const otherNuid = l.sourceNuid === card.nuid ? l.targetNuid : l.sourceNuid;
    const warnMsg = linkWarnByTarget.get(otherNuid);
    return `
            <div class="kv-row">
              <span>${escapeHtml(l.sourceNuid)} <code>${arrow}${escapeHtml(l.axis ?? 'associative')}:${escapeHtml(l.relationshipType)}${arrow}</code> ${escapeHtml(l.targetNuid)}${warnMsg ? ` <span class="pill warn" style="padding:1px 5px; font-size:9.5px;" title="${escapeHtml(warnMsg)}">links_to mismatch</span>` : ''}</span>
              <div class="row" style="gap:6px;">
                <span class="muted">${l.isSecret ? 'SECRET' : dir}</span>
                ${l.id ? `<button class="sm crimson" data-del-link="${escapeHtml(l.id)}" title="Delete link">×</button>` : ''}
              </div>
            </div>`;
  }).join('') || '<div class="muted" style="font-size:11px;">No links attached yet.</div>'}
        </div>
        <div class="form-grid-2" style="margin-top:6px;">
          <select id="wb-link-target" ${linkTargets ? '' : 'disabled'}>${linkTargets || '<option value="">No other visible cards</option>'}</select>
          <input id="wb-link-rel" type="text" value="relates_to" placeholder="relation (e.g. causes, part_of)" />
        </div>
        <div class="row" style="margin-top:4px; flex-wrap:wrap;">
          <select id="wb-link-dir" style="width:140px;">
            <option value="forward">forward (&gt;&gt;)</option>
            <option value="reverse">reverse (&lt;&lt;)</option>
            <option value="bidirectional">bidirectional (&lt;&lt; &gt;&gt;)</option>
          </select>
          <select id="wb-link-axis" style="width:140px;">
            <option value="associative">associative</option>
            <option value="causal">causal</option>
            <option value="taxonomic">taxonomic</option>
            <option value="compositional">compositional</option>
            <option value="spatial">spatial</option>
            <option value="scope">scope</option>
          </select>
          <label style="font-size:11px;"><input id="wb-link-secret" type="checkbox" /> Secret</label>
          <button id="wb-add-link" class="primary sm" ${linkTargets ? '' : 'disabled'}>+ Add Link</button>
        </div>
      </div>
      <div id="wb-extra-intel" class="wb-section" style="margin-top:8px;">
        <div class="wb-section-title"><span>BeliefLedger Provenance &amp; Tag-Attached Smart Actions</span></div>
        <div id="wb-beliefs-box" class="muted" style="font-size:11px;">Loading beliefs...</div>
        <div id="wb-tag-actions-box" class="muted" style="font-size:11px; margin-top:6px;">Loading tag behaviors...</div>
      </div>
    `}
  `;

  if (!wbState.isNewCard && card?.title) {
    (async () => {
      try {
        const bRes = await api(`/api/core/beliefs?entity=${encodeURIComponent(card.title)}`, 'GET');
        const bBox = document.getElementById('wb-beliefs-box');
        if (bBox) {
          const beliefs = bRes.beliefs ?? [];
          bBox.innerHTML = beliefs.length === 0
            ? '<span class="muted">No BeliefLedger provenance entries recorded for this entity yet.</span>'
            : beliefs.slice(0, 6).map((b) => `<div class="kv-row"><span><strong>${escapeHtml(b.key)}</strong> = ${escapeHtml(String(b.value ?? '[TBD]'))}</span><span class="pill" style="font-size:9.5px;">${escapeHtml(b.bestTier || b.sourceTier || 'report')} · ${b.confidenceMilli ?? 0}m · ${b.independentSourceCount ?? 1} src</span></div>`).join('');
        }
      } catch {}
      try {
        const cardTags = Array.isArray(card.tags) ? card.tags : [];
        const tRes = await api(`/api/tags/behaviors?tags=${encodeURIComponent(cardTags.join(','))}`, 'GET');
        const tBox = document.getElementById('wb-tag-actions-box');
        if (tBox) {
          const acts = tRes.actions ?? [];
          if (acts.length === 0) {
            tBox.innerHTML = '<span class="muted">No dynamic tag behaviors attached (try tags like #archer, #researcher, #engineer, #guard, #medic, #powered).</span>';
          } else {
            tBox.innerHTML = `
              <div class="row" style="gap:4px; flex-wrap:wrap; margin-bottom:6px;">
                ${acts.map((a) => `<span class="pill teal" style="font-size:10px;" title="${escapeHtml(a.description)}">${escapeHtml(a.actionId)} (${escapeHtml(a.label)})</span>`).join('')}
              </div>
              <div class="row" style="gap:6px; align-items:center;">
                <button id="wb-btn-test-bt" type="button" class="sm violet">Evaluate Behavior Tree</button>
                <span id="wb-bt-result" class="muted" style="font-size:10.5px;"></span>
              </div>
            `;
            document.getElementById('wb-btn-test-bt')?.addEventListener('click', async () => {
              const tickRes = await api('/api/tags/behaviors/tick', 'POST', {
                tags: cardTags,
                context: { ammo: 5, distance: 15, has_los: true, source_count: 2 },
              });
              const outEl = document.getElementById('wb-bt-result');
              if (outEl && tickRes.result) {
                outEl.textContent = tickRes.result.selectedActionId
                  ? `Selected: ${tickRes.result.selectedActionId} (${tickRes.result.selectedLabel}) via ${tickRes.result.selectedTag}`
                  : 'No BT branch matched';
              }
            });
          }
        }
      } catch {}
    })();
  }

  editor.querySelectorAll('[data-fld-key]').forEach((inp) => {
    inp.addEventListener('input', () => {
      wbState.draftFields[Number(inp.getAttribute('data-fld-key'))].key = inp.value;
    });
  });
  editor.querySelectorAll('[data-fld-val]').forEach((inp) => {
    inp.addEventListener('input', () => {
      wbState.draftFields[Number(inp.getAttribute('data-fld-val'))].value = inp.value;
    });
  });
  editor.querySelectorAll('[data-fld-vis]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.getAttribute('data-fld-vis'));
      wbState.draftFields[idx].visibility = sel.value;
    });
  });
  editor.querySelectorAll('[data-fld-tbd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      captureWorkbenchFormDraft();
      const idx = Number(btn.getAttribute('data-fld-tbd'));
      wbState.draftFields[idx].value = '[TBD: Fill in detail]';
      renderWorkbenchEditor(appState);
    });
  });
  editor.querySelectorAll('[data-fld-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      captureWorkbenchFormDraft();
      wbState.draftFields.splice(Number(btn.getAttribute('data-fld-del')), 1);
      renderWorkbenchEditor(appState);
    });
  });

  editor.querySelectorAll('[data-ucs-zoom]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      wbState.cognitiveZoom = Number(btn.getAttribute('data-ucs-zoom') || 1);
      if (card.nuid) await loadSelectedCardDetail(card.nuid);
    });
  });

  editor.querySelectorAll('[data-del-link]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const linkId = btn.getAttribute('data-del-link');
      const res = await api(`/api/core/link?id=${encodeURIComponent(linkId)}`, 'DELETE');
      showToast('Link Removed', 'info', linkId);
      if (res.state) applyState(res.state);
      if (card.nuid) await loadSelectedCardDetail(card.nuid);
    });
  });

  document.getElementById('wb-add-field')?.addEventListener('click', () => {
    captureWorkbenchFormDraft();
    wbState.draftFields.push({ key: `field_${wbState.draftFields.length + 1}`, value: '', visibility: 'public' });
    renderWorkbenchEditor(appState);
  });

  document.getElementById('wb-apply-template')?.addEventListener('click', async () => {
    captureWorkbenchFormDraft();
    const tplId = document.getElementById('wb-edit-template')?.value || '';
    const sig = document.getElementById('wb-edit-sig')?.value || 'CPT';
    const data = await api(`/api/core/template?${tplId ? `id=${encodeURIComponent(tplId)}` : `sig=${encodeURIComponent(sig)}`}`, 'GET');
    const tpl = data.template;
    if (!tpl) return;
    const existingKeys = new Set(wbState.draftFields.map((f) => f.key));
    let added = 0;
    for (const sec of tpl.sections ?? []) {
      for (const fld of sec.fields ?? []) {
        if (!existingKeys.has(fld.key)) {
          wbState.draftFields.push({
            key: fld.key,
            value: `[TBD: ${fld.question || fld.label || fld.key}]`,
            visibility: fld.visibility ?? 'public',
          });
          existingKeys.add(fld.key);
          added += 1;
        }
      }
    }
    if (wbState.draftCard) wbState.draftCard.templateId = tpl.id;
    showToast('Template Applied', 'ok', `${tpl.title}: added ${added} structured field(s)`);
    renderWorkbenchEditor(appState);
  });

  editor.querySelectorAll('[data-apply-comp]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      captureWorkbenchFormDraft();
      const compId = btn.getAttribute('data-apply-comp');
      const data = await api(`/api/core/template?id=${encodeURIComponent(compId)}`, 'GET');
      const comp = data.template;
      if (!comp) return;
      const existingKeys = new Set(wbState.draftFields.map((f) => f.key));
      let added = 0;
      for (const sec of comp.sections ?? []) {
        for (const fld of sec.fields ?? []) {
          const key = fld.key || fld.path || fld.id;
          if (!key || existingKeys.has(key)) continue;
          const isShad = comp.content_flag === 'shadow' || sec.content_flag === 'shadow' || fld.content_flag === 'shadow';
          wbState.draftFields.push({
            key,
            value: `[TBD: ${fld.questions?.[0] || fld.label || key}]`,
            visibility: isShad ? 'hidden' : 'public',
          });
          existingKeys.add(key);
          added += 1;
        }
      }
      showToast('Component Attached', 'ok', `${comp.title}: added ${added} field(s)`);
      renderWorkbenchEditor(appState);
    });
  });

  document.getElementById('wb-lore-validate')?.addEventListener('click', async () => {
    const source = document.getElementById('wb-edit-content')?.value || '';
    const out = document.getElementById('wb-lore-check-output');
    const res = await api('/api/core/card/lore-check', 'POST', { source });
    if (out) {
      out.style.display = 'block';
      out.textContent = JSON.stringify(res, null, 2);
    }
  });

  document.getElementById('wb-lore-run')?.addEventListener('click', async () => {
    const source = document.getElementById('wb-edit-content')?.value?.trim() || '';
    if (!source) {
      showToast('Card content is empty', 'info');
      return;
    }
    const res = await api('/api/lorescript/run', 'POST', { source, apply: true });
    if (res.state) applyState(res.state, true);
    const out = document.getElementById('wb-lore-check-output');
    if (out) {
      out.style.display = 'block';
      out.textContent = JSON.stringify(
        { ok: res.ok, version: res.version, persistedEdges: res.persistedEdges, conceptsCommitted: res.conceptsCommitted?.length, htnPlan: res.htnPlan },
        null,
        2,
      );
    }
    if (card.nuid) await loadSelectedCardDetail(card.nuid);
    showToast('Executed Card LoreScript', res.ok ? 'ok' : 'error', `edges=${res.persistedEdges}, concepts=${res.conceptsCommitted?.length ?? 0}`);
  });

  document.getElementById('wb-scan-sig-whispers')?.addEventListener('click', (e) =>
    withButtonLoading(e.currentTarget, 'Scanning SIG Qs...', async () => {
      if (!card.nuid) return;
      const { observer, role } = getObserverParams();
      const res = await api('/api/whispers/scan', 'POST', {
        targetNuid: card.nuid,
        sources: ['missing_sig_fields', 'unlinked_mentions'],
        maxPerCard: 6,
        observer,
        role,
      });
      if (res.state) applyState(res.state);
      switchWorkspace('yggdrasil');
      switchYggSubtab('whispers');
      const filterEl = document.getElementById('wh-filter');
      if (filterEl) filterEl.value = 'all';
      renderWhispersPane(res);
      showToast(
        `Scanned "${card.title}" SIG Template`,
        'ok',
        `${res.addedCount} new question whisper(s) raised.`,
      );
    }),
  );

  document.getElementById('wb-save-card')?.addEventListener('click', async () => {
    const title = document.getElementById('wb-edit-title').value.trim();
    const sig = document.getElementById('wb-edit-sig').value;
    const templateId = document.getElementById('wb-edit-template')?.value || undefined;
    const nuid = document.getElementById('wb-edit-nuid').value.trim();
    const tags = document.getElementById('wb-edit-tags').value;
    const content = document.getElementById('wb-edit-content').value;
    const fields = {};
    const fieldMeta = {};
    for (const row of wbState.draftFields) {
      const k = row.key.trim();
      if (k) {
        fields[k] = row.value;
        fieldMeta[k] = {
          ...(wbState.draftFieldMeta[k] ?? {}),
          visibility: row.visibility || 'public',
        };
      }
    }
    const boundary = {
      state: document.getElementById('wb-bnd-state')?.value || 'open',
      clearance: document.getElementById('wb-bnd-clearance')?.value || 'public',
      summaryDigest: document.getElementById('wb-bnd-digest')?.value || title,
    };

    const res = await api('/api/core/card', 'POST', {
      nuid,
      title,
      sig,
      templateId,
      tags,
      content,
      fields,
      fieldMeta,
      boundary,
      replaceFields: true,
    });
    wbState.draftCard = null;
    if (res.result?.applied) {
      showToast('Card Saved to Vault', 'ok', `${res.result.card.title} (${res.result.card.nuid})`);
      wbState.selectedNuid = res.result.card.nuid;
      wbState.isNewCard = false;
    } else {
      showToast('Proposal Queued (Outline Mode)', 'info', `Review and approve "${title}" in Pending Proposals.`);
    }
    if (res.state) applyState(res.state);
    if (wbState.selectedNuid && !wbState.isNewCard) await loadSelectedCardDetail(wbState.selectedNuid);
  });

  document.getElementById('wb-delete-card')?.addEventListener('click', async () => {
    if (!card.nuid) return;
    const res = await api(`/api/core/card?nuid=${encodeURIComponent(card.nuid)}`, 'DELETE');
    showToast('Card Soft-Deleted', 'info', card.nuid);
    wbState.selectedNuid = null;
    wbState.detail = null;
    wbState.cognitiveNode = null;
    if (res.state) applyState(res.state);
  });

  document.getElementById('wb-add-link')?.addEventListener('click', async () => {
    const targetNuid = document.getElementById('wb-link-target').value;
    const relationshipType = document.getElementById('wb-link-rel').value.trim();
    const direction = document.getElementById('wb-link-dir').value;
    const axis = document.getElementById('wb-link-axis').value;
    const isSecret = Boolean(document.getElementById('wb-link-secret')?.checked);
    if (!targetNuid) return;
    const res = await api('/api/core/link', 'POST', {
      sourceNuid: card.nuid,
      targetNuid,
      relationshipType,
      direction,
      axis,
      isSecret,
    });
    showToast('Link Created', 'ok', `${card.nuid} -> ${targetNuid}`);
    if (res.state) applyState(res.state);
    await loadSelectedCardDetail(card.nuid);
  });
}

// ── Workspace 5: GraphWalks Lab & Benchmarks ─────────────────────────────────

function renderGraphWalkProofCard(entry, headingTitle) {
  const isFailed = entry.mode === 'strict-lm-failed' || entry.mode === 'cognitive-loop-failed';
  const modePillClass =
    entry.mode === 'cognitive-loop'
      ? 'safe'
      : entry.mode === 'loopback-slm'
        ? 'gold'
        : isFailed || entry.mode === 'raw-lm-baseline'
          ? 'crimson'
          : 'safe';
  const hasEvalObj = Boolean(entry.evaluation);
  const precision = hasEvalObj ? entry.evaluation.precision : entry.precision;
  const recall = hasEvalObj ? entry.evaluation.recall : entry.recall;
  const f1 = hasEvalObj ? entry.evaluation.f1 : entry.f1;
  const hasScore = typeof f1 === 'number';
  const ansCount = Array.isArray(entry.answerNodes) ? entry.answerNodes.length : (entry.answerCount ?? 0);
  const truthCount =
    typeof entry.truthCount === 'number'
      ? entry.truthCount
      : entry.evaluation?.truthCount ?? null;
  const hasCogTurns = Array.isArray(entry.cognitiveTurns) && entry.cognitiveTurns.length > 0;
  const hallucinatedNodes = Array.isArray(entry.hallucinatedNodes) ? entry.hallucinatedNodes : [];
  const hallucinatedCount = hallucinatedNodes.length;
  const groundedPct = typeof entry.groundedPct === 'number' ? entry.groundedPct : 100;
  const thoughtText = entry.rawModelReply
    ? entry.rawModelReply
    : entry.mode === 'deterministic-parser'
      ? '(Deterministic offline LoreScript parser — no LM invoked)'
      : '(No raw LM reply captured)';

  const step2Html = hasCogTurns
    ? `
      <div class="telemetry-block">
        <div class="telemetry-title">
          <span>Step 2 — Interleaved Cognitive Stream (LM Mind ↔ Huginn Memory Injection)</span>
          <span>${entry.cognitiveTurns.length} turn(s) • ${entry.totalHuginnRecalls ?? 0} Huginn recall(s)</span>
        </div>
        <div class="gw-cog-stream">
          ${entry.cognitiveTurns.map((t) => `
            <div class="gw-cog-turn">
              <div class="gw-cog-lm">
                <div class="gw-cog-meta">
                  <span>Turn ${t.turn} — LM Mind (${t.lmInputTokens} in / ${t.lmOutputTokens} out tok)</span>
                  <span>${t.emittedFinalAnswer ? 'FINAL ANSWER AUTHORED' : t.recalls?.length ? `${t.recalls.length} @QUERY recall(s)` : 'THOUGHT'}</span>
                </div>
                <pre class="code">${escapeHtml(t.lmThoughtAndReply || '')}</pre>
              </div>
              ${t.huginnInjectionText ? `
                <div class="gw-cog-huginn">
                  <div class="gw-cog-meta">
                    <span>Turn ${t.turn} — Huginn Recalled Memory</span>
                    <span>${(t.recalls ?? []).reduce((s, r) => s + (r.exploredNodes || 0), 0)} explored</span>
                  </div>
                  <pre class="code">${escapeHtml(t.huginnInjectionText)}</pre>
                </div>
              ` : ''}
            </div>
          `).join('')}
        </div>
      </div>
    `
    : `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Step 2 — LM Raw Thought / Reply (${entry.lmOutputTokens ?? 0} tok) → Compiled LoreScript @QUERY</span><span></span></div>
        <pre class="code">${escapeHtml(thoughtText)}\n\n→ Compiled: ${escapeHtml(entry.loreScriptQuery || '(uncompiled)')}</pre>
      </div>
    `;

  const step3Title = hasCogTurns
    ? 'Step 3 — LM’s Own Final Answer vs. Ground Truth (Graded strictly on LM output)'
    : 'Step 3 — Verified Answer vs. Ground Truth';
  const auditSuffix = hasCogTurns
    ? `\nGroundedness: ${groundedPct.toFixed(2)}% | Hallucinated nodes: ${hallucinatedCount > 0 ? hallucinatedNodes.join(', ') : 'none'}`
    : '';

  return `
    <div class="panel-card">
      <div class="panel-header">
        <span class="panel-title">${escapeHtml(headingTitle)}</span>
        <div class="row" style="gap:6px; align-items:center;">
          ${hasCogTurns ? `<span class="pill ${hallucinatedCount === 0 ? 'safe' : 'crimson'}">${hallucinatedCount === 0 ? `Grounded ${groundedPct}%` : `${hallucinatedCount} hallucinated`}</span>` : ''}
          ${hasScore ? `<span class="${f1 >= 0.999 ? 'badge-ok' : 'badge-fail'}">P=${precision.toFixed(3)} R=${recall.toFixed(3)} F1=${f1.toFixed(4)}</span>` : ''}
          <span class="pill ${modePillClass}">${escapeHtml(entry.mode)}</span>
        </div>
      </div>
      <div class="muted" style="font-size:11px; margin-bottom:6px;">
        ${Number(entry.fewShotSkippedChars ?? 0).toLocaleString()} decoy chars stripped • ${Number(entry.rawPromptTokens ?? 0).toLocaleString()} → ${entry.lmInputTokens ?? 0} LM tok • ${(entry.contextReductionPct ?? 0).toFixed(2)}% saved • ${Number(entry.timingMs ?? 0).toFixed(1)} ms${hasCogTurns ? ` • ${entry.cognitiveTurns.length} turns • ${entry.totalHuginnRecalls ?? 0} Huginn recalls` : ''}
      </div>
      ${entry.fallbackReason ? `<div class="gw-alert-banner ${isFailed ? 'fail' : 'warn'}">${escapeHtml(entry.fallbackReason)}</div>` : ''}
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Step 1 — Question Sent to LM (${entry.lmInputTokens ?? 0} LM tok across turns; graph edges offloaded)</span><span></span></div>
        <pre class="code">${escapeHtml(entry.queryText || '(empty query)')}</pre>
      </div>
      ${step2Html}
      <div class="telemetry-block">
        <div class="telemetry-title"><span>${step3Title}</span><span>Predicted ${ansCount}${truthCount !== null ? ` / Expected ${truthCount}` : ''}</span></div>
        <pre class="code" style="color:${(hasScore && f1 === 0) || isFailed ? '#fca5a5' : '#6ee7b7'};">Predicted (${ansCount} nodes): ${escapeHtml(entry.finalAnswerLine || 'Final Answer: []')}${entry.groundTruthLine ? `\nExpected  (${truthCount ?? '?'} nodes): ${escapeHtml(entry.groundTruthLine)}` : ''}${escapeHtml(auditSuffix)}</pre>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Step 4 — Huginn Directed Proof Subgraph</span><span>${entry.exploredNodes ?? 0} nodes touched</span></div>
        <pre class="code">${escapeHtml(entry.loreScriptProof || '# No proof subgraph')}</pre>
      </div>
    </div>
  `;
}

function renderGraphWalksWorkspace(st) {
  syncLoopbackControlsToDom();
  const pane = document.getElementById('gw-results-pane');
  const trajPill = document.getElementById('gw-traj-count');
  const exportBtn = document.getElementById('gw-btn-export-jsonl');
  const cnt = st.trainingTrajectoryCount ?? 0;
  if (trajPill) trajPill.textContent = `${cnt} trajector${cnt === 1 ? 'y' : 'ies'}`;
  if (exportBtn) exportBtn.disabled = cnt === 0;
  if (!pane) return;

  const bm = st.lastBenchmark;
  const run = st.lastGraphWalk;
  const showSingle = st.lastGraphWalkView === 'single' && Boolean(run);

  if (!bm && !run) {
    pane.innerHTML = `
      <div class="panel-card">
        <div class="panel-header">
          <span class="panel-title">Odin Neuro-Cognitive Contextual LM (NCCLM) — GraphWalks Lab</span>
          <span class="pill gold">Zero-Window Graph Traversal</span>
        </div>
        <p class="muted" style="margin:0;">
          Use <strong>Run Multi-Scale Benchmark</strong> on the left to evaluate 4k → 128k/256k token directed graph reasoning tasks, or run a single 16k/custom prompt to inspect the LoreScript <code>@QUERY</code>, <code>Final Answer: [...]</code>, and Huginn proof subgraph.
        </p>
      </div>
    `;
    return;
  }

  let f1Val = '--';
  let f1Sub = '';
  let rawTok = 0;
  let rawSub = 'Bypassed LM attention window';
  let lmTok = 0;
  let lmSub = 'Query translation only';
  let savedPct = '--';
  let savedSub = 'Token reduction vs raw prompt';
  let graphScale = '--';
  let graphSub = '';
  let timeHeapLabel = 'Execution Latency';
  let timeHeap = '--';
  let timeHeapSub = '';
  let savedValNum = null;

  if (showSingle) {
    f1Val = run.evaluation ? run.evaluation.f1.toFixed(4) : 'N/A';
    f1Sub = run.evaluation ? `${run.mode} • ${run.answerNodes.length} ans` : `${run.mode} (no ground truth)`;
    rawTok = run.rawPromptTokens;
    lmTok = run.lmInputTokens;
    savedValNum = run.contextReductionPct;
    savedPct = `${run.contextReductionPct.toFixed(2)}%`;
    if (run.mode === 'raw-lm-baseline') {
      rawSub = 'Sent directly to LLM (No offload)';
      lmSub = 'Full raw prompt in LLM window';
      savedSub = '0% offloaded (LLM ran alone)';
    } else if (run.contextReductionPct === 0) {
      savedSub = '0% credited (task failed / F1 = 0)';
    }
    graphScale = `${run.nodeCount}V / ${run.edgeCount}E`;
    graphSub = `${run.fewShotSkippedChars} decoy chars stripped`;
    timeHeap = `${run.timingMs.toFixed(1)} ms`;
    timeHeapSub = `${run.exploredNodes} nodes explored`;
  } else if (bm) {
    const maxRow = bm.rows?.[bm.rows.length - 1];
    f1Val = bm.macroF1.toFixed(4);
    f1Sub = `${bm.tasks} tasks • ${bm.cognitiveLoopCount ? `${bm.cognitiveLoopCount} cognitive / ` : ''}${bm.loopbackCount ?? 0} LM / ${bm.fallbackCount ?? 0} parser / ${(bm.strictFailedCount ?? 0) + (bm.cognitiveFailedCount ?? 0)} failed${bm.rawBaselineCount ? ` / ${bm.rawBaselineCount} raw-LLM` : ''}`;
    rawTok = maxRow?.rawPromptTokens ?? 0;
    rawSub = bm.rawLmBaseline ? 'Sent directly to LLM (No offload)' : `Max task (${maxRow?.scale ?? 'max'}) bypassed LM window`;
    lmTok = maxRow?.lmInputTokens ?? 0;
    lmSub = bm.rawLmBaseline ? 'Full raw prompt in LLM window' : bm.cognitiveLoop ? 'Cumulative LM context across turns' : 'Max task query tokens';
    savedValNum = bm.meanContextReductionPct;
    savedPct = `${bm.meanContextReductionPct.toFixed(2)}%`;
    savedSub = bm.rawLmBaseline ? '0% offloaded (LLM ran alone)' : `Mean across ${bm.tasks} tasks`;
    graphScale = maxRow ? `${maxRow.nodeCount}V / ${maxRow.edgeCount}E` : '--';
    graphSub = `Max scale (${maxRow?.scale ?? 'max'}) Huginn index`;
    const liveCap = st.systemHealth?.heapCapMB;
    timeHeapLabel = liveCap ? `Peak V8 Heap (${liveCap} MB cap)` : 'Peak V8 Heap';
    timeHeap = `${bm.peakHeapMB} MB peak`;
    timeHeapSub = `Heap now: ${st.systemHealth?.heapUsedMB ?? '--'} MB`;
  }

  let alertBanner = '';
  if (!showSingle && bm?.rawLmBaseline) {
    alertBanner = `<div class="gw-alert-banner warn"><strong>Raw LLM Baseline Active:</strong> Full raw graph pushed directly to LLM window. Token savings = <code>0.00%</code>.</div>`;
  } else if (!showSingle && bm?.usedLoopbackRequest) {
    if ((bm.cognitiveFailedCount ?? 0) > 0) {
      alertBanner = `<div class="gw-alert-banner fail"><strong>Closed-Loop Cognitive Failures (${bm.cognitiveFailedCount}/${bm.tasks}):</strong> ${escapeHtml(bm.firstFallbackReason || 'Cognitive loop failed.')}</div>`;
    } else if ((bm.strictFailedCount ?? 0) > 0) {
      alertBanner = `<div class="gw-alert-banner fail"><strong>Strict LM-Only Failures (${bm.strictFailedCount}/${bm.tasks}):</strong> ${escapeHtml(bm.firstFallbackReason || 'Loopback tiny LM failed.')}</div>`;
    } else if ((bm.fallbackCount ?? 0) > 0) {
      alertBanner = `<div class="gw-alert-banner warn"><strong>Loopback Fallback (${bm.fallbackCount}/${bm.tasks}):</strong> ${escapeHtml(bm.firstFallbackReason || 'Fell back to deterministic parser.')}</div>`;
    } else if ((bm.cognitiveLoopCount ?? 0) === bm.tasks && bm.tasks > 0) {
      alertBanner = `<div class="gw-alert-banner ok"><strong>Verified Closed-Loop Cognitive Run (${bm.cognitiveLoopCount}/${bm.tasks}):</strong> LM queried Huginn mid-thought via <code>@QUERY</code>.</div>`;
    } else if ((bm.loopbackCount ?? 0) === bm.tasks && bm.tasks > 0) {
      alertBanner = `<div class="gw-alert-banner ok"><strong>Verified Live Loopback Run (${bm.loopbackCount}/${bm.tasks})</strong></div>`;
    }
  }

  const savedColor = savedValNum === 0 ? 'var(--crimson)' : 'var(--gold)';
  let html = `
    ${alertBanner}
    <div class="gw-kpi-grid">
      <div class="health-card"><div class="muted">${showSingle ? 'Task Set F1' : 'Benchmark Macro F1'}</div><div class="health-value" style="color:${f1Val === '0.0000' ? 'var(--crimson)' : 'var(--emerald)'};">${escapeHtml(f1Val)}</div><div class="muted">${escapeHtml(f1Sub)}</div></div>
      <div class="health-card"><div class="muted">${showSingle ? 'Raw Graph Prompt Tokens' : 'Max-Scale Raw Tokens'}</div><div class="health-value">${Number(rawTok).toLocaleString()}</div><div class="muted">${escapeHtml(rawSub)}</div></div>
      <div class="health-card"><div class="muted">${showSingle ? 'Tiny LM Context Tokens' : 'Max-Scale LM Tokens'}</div><div class="health-value" style="color:var(--cyan);">${Number(lmTok).toLocaleString()}</div><div class="muted">${escapeHtml(lmSub)}</div></div>
      <div class="health-card"><div class="muted">${showSingle ? 'Context Eliminated' : 'Mean Context Eliminated'}</div><div class="health-value" style="color:${savedColor};">${escapeHtml(savedPct)}</div><div class="muted">${escapeHtml(savedSub)}</div></div>
      <div class="health-card"><div class="muted">Graph Scale (Nodes / Edges)</div><div class="health-value">${escapeHtml(graphScale)}</div><div class="muted">${escapeHtml(graphSub)}</div></div>
      <div class="health-card"><div class="muted">${escapeHtml(timeHeapLabel)}</div><div class="health-value">${escapeHtml(timeHeap)}</div><div class="muted">${escapeHtml(timeHeapSub)}</div></div>
    </div>
  `;

  if (bm?.rows?.length) {
    const safeIdx = Math.max(0, Math.min(selectedBenchmarkIdx, bm.rows.length - 1));
    selectedBenchmarkIdx = safeIdx;
    html += `
      <div class="panel-card">
        <div class="panel-header">
          <span class="panel-title">Multi-Scale Benchmark Results (${escapeHtml(bm.ranAt.slice(11, 19))} UTC)</span>
          <div class="row" style="gap:8px; align-items:center;">
            <span class="${bm.macroF1 >= 0.999 ? 'badge-ok' : 'badge-warn'}">Macro F1: ${bm.macroF1.toFixed(4)} • Mean Saved: ${bm.meanContextReductionPct.toFixed(2)}%</span>
            <button id="gw-toggle-all-proofs" class="sm ${expandAllBenchmarkProofs ? 'gold' : ''}">${expandAllBenchmarkProofs ? 'Show Selected Row Only' : `Expand All Proofs (${bm.rows.length})`}</button>
          </div>
        </div>
        <div style="overflow-x:auto;">
          <table class="ygg-table">
            <thead><tr><th>Task</th><th>Op</th><th>Mode</th><th>Nodes</th><th>Edges</th><th>Raw Tok</th><th>LM Tok</th><th>Saved %</th><th>F1</th><th>Time</th></tr></thead>
            <tbody>
              ${bm.rows.map((r, idx) => {
      const isInspected = expandAllBenchmarkProofs || idx === safeIdx;
      return `
                  <tr class="gw-row-clickable ${!expandAllBenchmarkProofs && idx === safeIdx ? 'gw-row-selected' : ''}" data-bm-idx="${idx}">
                    <td><span class="gw-proof-badge">${isInspected ? '▾' : '▸'}</span><strong>${escapeHtml(r.taskId)}</strong></td>
                    <td><code>${escapeHtml(r.op)}</code></td>
                    <td><span class="pill ${r.mode === 'cognitive-loop' ? 'safe' : r.mode === 'loopback-slm' ? 'gold' : 'cyan'}" style="padding:1px 6px; font-size:10px;">${escapeHtml(r.mode)}</span></td>
                    <td>${r.nodeCount}</td><td>${r.edgeCount}</td><td>${Number(r.rawPromptTokens).toLocaleString()}</td><td>${r.lmInputTokens}</td>
                    <td style="color:${r.contextReductionPct === 0 ? 'var(--crimson)' : 'var(--gold)'};">${r.contextReductionPct.toFixed(2)}%</td>
                    <td class="${r.f1 >= 0.999 ? 'badge-ok' : 'badge-fail'}">${r.f1.toFixed(3)}</td>
                    <td>${r.timingMs.toFixed(1)} ms</td>
                  </tr>`;
    }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    html += expandAllBenchmarkProofs
      ? `<div class="gw-proof-stack">${bm.rows.map((r, i) => renderGraphWalkProofCard(r, `Proof #${i + 1}: ${r.taskId}`)).join('')}</div>`
      : renderGraphWalkProofCard(bm.rows[safeIdx], `Task Proof & LM Thought: ${bm.rows[safeIdx].taskId}`);
  }

  if (run) {
    html += renderGraphWalkProofCard(run, `Latest Single Execution: ${run.taskId}`);
  }

  pane.innerHTML = html;

  document.getElementById('gw-toggle-all-proofs')?.addEventListener('click', () => {
    expandAllBenchmarkProofs = !expandAllBenchmarkProofs;
    if (appState) renderGraphWalksWorkspace(appState);
  });
  pane.querySelectorAll('tr[data-bm-idx]').forEach((tr) => {
    tr.addEventListener('click', () => {
      const idx = Number.parseInt(tr.getAttribute('data-bm-idx') || '0', 10);
      selectedBenchmarkIdx = Number.isFinite(idx) ? idx : 0;
      expandAllBenchmarkProofs = false;
      if (appState) renderGraphWalksWorkspace(appState);
    });
  });
}

// ── Workspace 6: Vault, Refinery & Verification Monitor ──────────────────────

async function refreshRefineryPreview() {
  const body = document.getElementById('mon-refinery-body');
  if (!body) return;
  try {
    const [vst, refData] = await Promise.all([api('/api/vault/status', 'GET'), api('/api/refinery/preview', 'GET')]);
    const bySource = Object.entries(refData.bySource ?? {})
      .map(([k, v]) => `<span class="pill cyan">${escapeHtml(k)}: ${v}</span>`)
      .join(' ');
    const rows = (refData.recentRecords ?? [])
      .map(
        (r) => `
      <div class="telemetry-block" style="padding:8px 10px;">
        <div class="telemetry-title"><span>${escapeHtml(r.source ?? 'sft')} • ${escapeHtml(r.format ?? 'sft')}</span><span>${escapeHtml(r.id ?? '')}</span></div>
        <div style="font-size:11.5px; color:#f8fafc;"><strong>Prompt:</strong> ${escapeHtml(r.prompt ?? '')}</div>
        <pre class="code" style="margin-top:4px; color:#94a3b8;">${escapeHtml(String(r.chosen ?? '').slice(0, 280))}</pre>
      </div>`,
      )
      .join('');
    body.innerHTML = `
      <div class="row" style="flex-wrap:wrap;">
        <span class="pill ${vst.exists ? 'safe' : 'warn'}">${vst.exists ? 'Vault Saved on Disk' : 'Vault Not Yet Saved to Disk'} (${vst.cards} cards, ${vst.links} links)</span>
        <span class="pill teal">Yggdrasil Synsets: ${vst.yggdrasilSynsets}</span>
        <span class="pill gold">Refinery Total: ${refData.totalCount} (Disk SFT: ${refData.diskCount} • Session Swarm/GW: ${refData.sessionCount})</span>
      </div>
      ${bySource ? `<div class="row" style="flex-wrap:wrap;">${bySource}</div>` : ''}
      ${rows || '<div class="muted">No SFT refinery records persisted yet. Teach concepts in Yggdrasil or run LoreScript programs to accumulate training data.</div>'}
    `;
  } catch {
    body.innerHTML = '<div class="muted">Unable to load refinery preview.</div>';
  }
}

function renderMonitorWorkspace(st) {
  const h = st.systemHealth ?? {};
  const hd = computeHeapDisplay(h.heapUsedMB ?? 0, h.heapCapMB);
  const memPct = hd.pct;
  const errCounts = st.errorCounts ?? { error: 0, warn: 0 };

  const organs = st.cognitiveOrgans ?? {};
  const ymir = organs.ymir ?? {};
  const cortex = organs.cortex ?? {};
  const rsp = organs.rsp ?? {};
  const promiseBook = organs.promiseBook ?? {};
  const cal = ymir.calibration ?? {};

  document.getElementById('mon-health-grid').innerHTML = `
    <div class="health-card">
      <div class="telemetry-title"><span>Node Heap Memory</span><span>${hd.cap ? `${memPct}%` : '--'}</span></div>
      <div class="health-value">${hd.valueText}</div>
      <div class="muted">RSS: ${h.rssMB ?? 0} MB • Uptime: ${h.uptimeSec ?? 0}s</div>
      <div class="bar-track"><div class="bar-fill" style="width:${memPct}%; background:${hd.barColor};"></div></div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Journal Hash Chain</span><span class="${h.journalValid ? 'badge-ok' : 'badge-fail'}">${h.journalValid ? 'VALID' : 'BROKEN'}</span></div>
      <div class="health-value">${h.journalCount ?? 0} Events</div>
      <div class="muted">Canon: ${escapeHtml((st.canonicalHash ?? '').slice(0, 14))}...</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Vault Scale</span><span>Tick ${st.tick}</span></div>
      <div class="health-value">${h.totalCards ?? 0} Cards</div>
      <div class="muted">${h.totalLinks ?? 0} Links • ${h.yggdrasilSynsets ?? 0} Synsets • ${h.tbdCount ?? 0} TBDs</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Captured Diagnostics</span><span>JSONL Logged</span></div>
      <div class="health-value" style="color:${errCounts.error > 0 ? '#fca5a5' : '#6ee7b7'};">${errCounts.error} Errors</div>
      <div class="muted">${errCounts.warn} Warnings • Saved to data/odin-error-log.jsonl</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Ymir Organ &amp; Calibration</span><span class="pill violet" style="font-size:9.5px;">${escapeHtml(ymir.mode ?? 'propose_only')}</span></div>
      <div class="health-value">${escapeHtml(ymir.mood ?? 'Idle')} (${ymir.proposalsUsed ?? 0}/${ymir.proposalBudget ?? 3})</div>
      <div class="muted">Pending: ${ymir.overlayCounts?.pending ?? 0} • ECE: ${cal.eceMilli ?? 0}m • Gap: ${cal.gapDriveMilli ?? 0}m</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Situational Cortex &amp; GAR</span><span class="pill ${cortex.frozen ? 'warn' : 'cyan'}" style="font-size:9.5px;">${cortex.frozen ? 'FROZEN' : `Day ${cortex.day ?? 0}`}</span></div>
      <div class="health-value">${cortex.fitCount ?? 0} Fit • ${cortex.caseCount ?? 0} Cases</div>
      <div class="muted">Sprouts: ${cortex.sproutCount ?? 0}/${promiseBook.maxSprouts ?? 6} • Ring: ${cortex.ramRingCount ?? 0}/256 • Disk: ${cortex.auditDiskLines ?? 0} lines</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Desk v5 / RSP &amp; Promise Book</span><span class="pill gold" style="font-size:9.5px;">v5.1 Lock</span></div>
      <div class="health-value">RSP ${rsp.stressMilli ?? 0} (${escapeHtml(rsp.dominantTag ?? 'neutral')})</div>
      <div class="muted">Heb≤${promiseBook.hebbCeilingMilli ?? 100} • Fit≤${promiseBook.fitCapMilli ?? 200} • Pack: ${escapeHtml(organs.sleepImmuneGate?.domainPack ?? 'general')}</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Urðarbrunnr ROM Vault</span><span class="pill cyan" style="font-size:9.5px;">${st.romVault?.mounted ? 'ROM+WAL' : 'RAM'}</span></div>
      <div class="health-value">${st.romVault?.mounted ? 'Mounted' : 'Session RAM'}</div>
      <div class="muted">Shards: ${(st.romVault?.openedShards ?? []).length} • Beacons: ${st.romVault?.beaconCount ?? 0} • Zero secret leak</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>MCP Server (/mcp)</span><span class="pill safe" style="font-size:9.5px;">LOOPBACK</span></div>
      <div class="health-value" id="mon-health-mcp-value">Active</div>
      <div class="muted" id="mon-health-mcp-sub">Click Test Live MCP below to verify</div>
    </div>
  `;

  refreshRefineryPreview();
  refreshLiveTelemetry();
  refreshRomAndMcpCard();

  const stBody = document.getElementById('mon-selftest-body');
  const failCopyBtn = document.getElementById('mon-copy-fail-ai');
  const stRes = st.lastSelfTest;
  if (!stRes) {
    failCopyBtn.style.display = 'none';
    stBody.innerHTML = '<div class="muted">Click <strong>Run Core Self-Tests</strong> to verify all 6 Core pillars (including Phase 7 Organs) in ~20ms.</div>';
  } else {
    failCopyBtn.style.display = stRes.failed > 0 ? 'inline-block' : 'none';
    stBody.innerHTML = `
      <div class="kv-row">
        <span>Last Run (${escapeHtml(stRes.ranAt.slice(11, 19))})</span>
        <span class="${stRes.ok ? 'badge-ok' : 'badge-fail'}">${stRes.passed}/${stRes.total} Passed (${stRes.durationMs} ms)</span>
      </div>
      ${stRes.checks.map((c) => `
        <div class="check-row">
          <div>
            <div style="font-weight:700; font-size:12px;">${c.ok ? '<span class="badge-ok">PASS</span>' : '<span class="badge-fail">FAIL</span>'} ${escapeHtml(c.name)}</div>
            <div class="muted" style="font-size:11px;">${escapeHtml(c.detail)}</div>
          </div>
          <span class="pill" style="font-size:10px;">${c.durationMs} ms</span>
        </div>
      `).join('')}
    `;
  }

  const errors = st.recentErrors ?? [];
  const listEl = document.getElementById('mon-errors-list');
  if (errors.length === 0) {
    listEl.innerHTML = '<div class="muted">No errors or warnings captured in this session. You are clean!</div>';
  } else {
    listEl.innerHTML = errors.map((err, idx) => `
      <div class="error-card ${escapeHtml(err.severity)}">
        <div class="panel-header">
          <div class="row">
            <span class="pill ${err.severity === 'warn' ? 'warn' : 'crimson'}">${escapeHtml(err.severity.toUpperCase())} • ${escapeHtml(err.source)}</span>
            <span class="muted" style="font-family:var(--mono); font-size:11px;">${escapeHtml(err.timestamp)}</span>
            ${err.route ? `<span class="pill">${escapeHtml(err.route)}</span>` : ''}
          </div>
          <button class="sm gold" data-copy-single-err="${idx}">Copy for Coding AI</button>
        </div>
        <div style="font-size:12.5px; color:#f8fafc;"><strong>What happened:</strong> ${escapeHtml(err.plainEnglish)}</div>
        <div class="muted"><strong>Suggested fix:</strong> ${escapeHtml(err.suggestion)}</div>
        <details>
          <summary>Technical details (${escapeHtml(err.message)})</summary>
          <pre class="code" style="margin-top:6px;">${escapeHtml(JSON.stringify({ id: err.id, code: err.code, statusCode: err.statusCode, message: err.message, context: err.context }, null, 2))}${err.stack ? '\n\n' + escapeHtml(err.stack) : ''}</pre>
        </details>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-copy-single-err]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const err = errors[Number(btn.getAttribute('data-copy-single-err'))];
        const md = [
          `# Odin Error Report (${err.id})`,
          `- **Time:** ${err.timestamp}`,
          `- **Severity:** ${err.severity.toUpperCase()}`,
          `- **Source:** ${err.source}${err.route ? ` (${err.route})` : ''}`,
          `- **Plain English:** ${err.plainEnglish}`,
          `- **Exact Message:** \`${err.message}\``,
          err.context ? `\n**Context:**\n\`\`\`json\n${JSON.stringify(err.context, null, 2)}\n\`\`\`` : '',
          err.stack ? `\n**Stack Trace:**\n\`\`\`\n${err.stack}\n\`\`\`` : '',
        ].filter(Boolean).join('\n');
        const ok = await copyToClipboard(md);
        showToast(ok ? 'Copied Error Report' : 'Copy Failed', ok ? 'ok' : 'error', 'Paste directly into your coding AI chat.');
      });
    });
  }
}

// ── State Application & Event Wiring ─────────────────────────────────────────

function renderActiveWorkspace() {
  if (!appState) return;
  renderTopMetrics(appState);
  if (activeWorkspace === 'brain') {
    renderGraph(appState);
    renderInspector(appState);
  } else if (activeWorkspace === 'chat') {
    renderChatWorkspace(appState);
  } else if (activeWorkspace === 'yggdrasil') {
    switchYggSubtab(activeYggSub);
  } else if (activeWorkspace === 'kmap') {
    renderKmapCardsBrowser(appState);
    window.OdinKnowledgeMap?.onActivate?.(appState);
  } else if (activeWorkspace === 'workbench') {
    renderWorkbenchWorkspace(appState);
  } else if (activeWorkspace === 'graphwalks') {
    renderGraphWalksWorkspace(appState);
  } else if (activeWorkspace === 'monitor') {
    renderMonitorWorkspace(appState);
  }
}

function applyState(st, animate = false) {
  appState = st;
  populateDynamicSigSelects(st.availableSigs);
  if (document.activeElement !== document.getElementById('raw-input') && st.rawText) {
    document.getElementById('raw-input').value = st.rawText;
  }
  renderActiveWorkspace();
  if (animate) animateStagePulses(st.stage);
}

const kmapCardsBrowserState = {
  search: '',
  offset: 0,
  limit: 30,
  cards: [],
  matched: 0,
  total: 0,
  hasMore: false,
  reqSeq: 0,
  lastKey: '',
};
let kmapSearchTimer = null;

async function fetchPagedVaultCards({ q = '', sig = 'ALL', offset = 0, limit = 30 } = {}) {
  const { observer, role } = getObserverParams();
  const params = new URLSearchParams({
    observer,
    role,
    offset: String(offset),
    limit: String(limit),
  });
  if (q) params.set('q', q);
  if (sig && sig !== 'ALL') params.set('sig', sig);
  return api(`/api/cards?${params.toString()}`, 'GET');
}

function drawKmapQuickCardsList() {
  const listEl = document.getElementById('kmap-cards-list');
  const countEl = document.getElementById('kmap-cards-count');
  const moreBtn = document.getElementById('kmap-cards-more');
  if (!listEl) return;
  if (countEl) {
    countEl.textContent = kmapCardsBrowserState.search
      ? `${kmapCardsBrowserState.matched}/${kmapCardsBrowserState.total}`
      : String(kmapCardsBrowserState.total);
  }
  if (moreBtn) {
    moreBtn.style.display = kmapCardsBrowserState.hasMore ? 'inline-block' : 'none';
  }
  if (kmapCardsBrowserState.cards.length === 0) {
    listEl.innerHTML = '<div class="muted" style="font-size:11px;">No cards match search.</div>';
    return;
  }
  listEl.innerHTML = kmapCardsBrowserState.cards
    .map(
      (c) => `
      <div class="kmap-quick-card-row" data-kmap-card-nuid="${escapeHtml(c.nuid)}" title="${escapeHtml(c.contentPreview || c.title)}">
        <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"><strong>${escapeHtml(c.title)}</strong></span>
        <span class="pill" style="padding:1px 6px; font-size:9.5px;">${escapeHtml(c.sig)}</span>
      </div>`,
    )
    .join('');
}

async function renderKmapCardsBrowser(st, { append = false } = {}) {
  const listEl = document.getElementById('kmap-cards-list');
  if (!listEl || !st) return;
  const q = kmapCardsBrowserState.search.trim();
  const stateKey = `${st.canonicalHash}::${q}::${append ? kmapCardsBrowserState.offset : 0}`;
  if (!append && kmapCardsBrowserState.lastKey === stateKey && kmapCardsBrowserState.cards.length > 0) {
    drawKmapQuickCardsList();
    return;
  }
  if (!st.cardsTruncated && !append) {
    const qLow = q.toLowerCase();
    const all = st.cards ?? [];
    const filtered = qLow
      ? all.filter((c) => c.title.toLowerCase().includes(qLow) || c.nuid.toLowerCase().includes(qLow) || c.sig.toLowerCase().includes(qLow))
      : all;
    kmapCardsBrowserState.total = all.length;
    kmapCardsBrowserState.matched = filtered.length;
    kmapCardsBrowserState.cards = filtered.slice(0, kmapCardsBrowserState.limit);
    kmapCardsBrowserState.hasMore = filtered.length > kmapCardsBrowserState.limit;
    kmapCardsBrowserState.lastKey = stateKey;
    drawKmapQuickCardsList();
    return;
  }
  const reqId = ++kmapCardsBrowserState.reqSeq;
  try {
    const res = await fetchPagedVaultCards({
      q,
      offset: append ? kmapCardsBrowserState.offset : 0,
      limit: kmapCardsBrowserState.limit,
    });
    if (reqId !== kmapCardsBrowserState.reqSeq) return;
    kmapCardsBrowserState.total = res.total ?? (st.totalVisibleCards ?? 0);
    kmapCardsBrowserState.matched = res.matched ?? 0;
    kmapCardsBrowserState.hasMore = Boolean(res.hasMore);
    kmapCardsBrowserState.cards = append
      ? [...kmapCardsBrowserState.cards, ...(res.cards ?? [])]
      : (res.cards ?? []);
    kmapCardsBrowserState.lastKey = stateKey;
    drawKmapQuickCardsList();
  } catch {
    // non-fatal quick card list fallback
  }
}

document.getElementById('kmap-cards-list')?.addEventListener('click', (ev) => {
  const row = ev.target?.closest?.('[data-kmap-card-nuid]');
  if (!row) return;
  const nuid = row.getAttribute('data-kmap-card-nuid');
  if (nuid) openCardInWorkbench(nuid);
});

document.getElementById('kmap-cards-search')?.addEventListener('input', (ev) => {
  kmapCardsBrowserState.search = ev.target.value;
  kmapCardsBrowserState.offset = 0;
  kmapCardsBrowserState.lastKey = '';
  clearTimeout(kmapSearchTimer);
  kmapSearchTimer = setTimeout(() => {
    if (appState) renderKmapCardsBrowser(appState, { append: false });
  }, 150);
});

document.getElementById('kmap-cards-more')?.addEventListener('click', () => {
  kmapCardsBrowserState.offset = kmapCardsBrowserState.cards.length;
  if (appState) renderKmapCardsBrowser(appState, { append: true });
});

let wbRemoteSeq = 0;
async function loadWorkbenchPagedCards(st) {
  if (!st) return;
  const q = wbState.search.trim();
  const key = `${wbState.sigFilter}::${q}::${st.canonicalHash}`;
  wbState.lastRemoteKey = key;
  const seq = ++wbRemoteSeq;
  try {
    const res = await fetchPagedVaultCards({ q, sig: wbState.sigFilter, offset: 0, limit: 150 });
    if (seq !== wbRemoteSeq) return;
    wbState.pagedCards = res.cards ?? [];
    wbState.remoteMatched = res.matched ?? wbState.pagedCards.length;
    if (activeWorkspace === 'workbench') renderWorkbenchWorkspace(appState);
  } catch {
    // ignore transient errors
  }
}

// Shared Topbar, Workspace Manager & Loopback LM Connector Listeners
let workspaceDrawerState = { workspaces: [], templates: [], loaded: false };

function renderWorkspaceManagerDrawer(data) {
  if (data) {
    workspaceDrawerState = {
      workspaces: data.workspaces ?? [],
      templates: data.templates ?? [],
      loaded: true,
    };
  }
  const selEl = document.getElementById('ws-select-list');
  if (selEl && workspaceDrawerState.workspaces.length > 0) {
    const activeId = appState?.activeWorkspace?.id || 'default';
    selEl.innerHTML = workspaceDrawerState.workspaces
      .map(
        (w) =>
          `<option value="${escapeHtml(w.id)}" ${w.id === activeId ? 'selected' : ''}>${escapeHtml(w.name)} (${w.cardCount} cards · ${w.synsetCount} synsets)${w.isDefault ? ' [Default]' : ''}</option>`,
      )
      .join('');
  }
  const tplEl = document.getElementById('ws-new-template');
  if (tplEl && workspaceDrawerState.templates.length > 0) {
    const prev = tplEl.value || 'blank';
    tplEl.innerHTML = workspaceDrawerState.templates
      .map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`)
      .join('');
    if (workspaceDrawerState.templates.some((t) => t.id === prev)) tplEl.value = prev;
  }
}

async function refreshWorkspacesDrawer() {
  try {
    const [wsData, cartData] = await Promise.all([
      api('/api/workspaces', 'GET'),
      api('/api/cartridges', 'GET'),
    ]);
    renderWorkspaceManagerDrawer(wsData);
    renderKnowledgeCartridgesBar(cartData);
  } catch {
    // ignore transient fetch errors
  }
}

let cartridgeDrawerState = { cartridges: [], mounted: [] };

function renderKnowledgeCartridgesBar(data) {
  if (data) {
    cartridgeDrawerState = {
      cartridges: data.cartridges ?? [],
      mounted: data.mounted ?? [],
    };
  }
  const selEl = document.getElementById('cart-select-list');
  const mountedIds = new Set((cartridgeDrawerState.mounted ?? []).map((m) => m.id));
  if (selEl) {
    const prev = selEl.value;
    if (cartridgeDrawerState.cartridges.length === 0) {
      selEl.innerHTML = '<option value="">No saved cartridges yet</option>';
    } else {
      selEl.innerHTML = cartridgeDrawerState.cartridges
        .map(
          (c) =>
            `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} · ${escapeHtml(c.license)} (${c.stats?.cardCount ?? 0} cards)${mountedIds.has(c.id) ? ' [Mounted]' : ''}</option>`,
        )
        .join('');
      if (cartridgeDrawerState.cartridges.some((c) => c.id === prev)) {
        selEl.value = prev;
      }
    }
  }
  const pillsEl = document.getElementById('cart-mounted-pills');
  if (pillsEl) {
    const mountedList = cartridgeDrawerState.mounted ?? [];
    pillsEl.innerHTML = mountedList.length === 0
      ? '<span style="font-size:11px; color:var(--muted);">No packs mounted</span>'
      : mountedList
          .map(
            (m) =>
              `<span class="pill safe" style="font-size:10px;" title="License: ${escapeHtml(m.license)}${m.credits ? ' | Credits: ' + escapeHtml(m.credits) : ''}">${escapeHtml(m.name)} (${escapeHtml(m.license)})</span>`,
          )
          .join('');
  }
}

document.getElementById('cart-btn-save')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Saving...', async () => {
    const name = document.getElementById('cart-save-name')?.value?.trim() || '';
    const license = document.getElementById('cart-save-license')?.value?.trim() || '';
    const credits = document.getElementById('cart-save-credits')?.value?.trim() || '';
    if (!name || !license) {
      showToast('Name & License Required', 'info', 'Every knowledge cartridge must declare a license (e.g. CC-BY-4.0).');
      return;
    }
    const res = await api('/api/cartridges/save', 'POST', { name, license, credits });
    renderKnowledgeCartridgesBar(res);
    document.getElementById('cart-save-name').value = '';
    showToast('Knowledge Cartridge Saved', 'ok', `${res.manifest?.name} (${res.manifest?.license})`);
  }),
);

document.getElementById('cart-btn-mount')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Mounting...', async () => {
    const cartridgeId = document.getElementById('cart-select-list')?.value || '';
    if (!cartridgeId) {
      showToast('Select a Cartridge First', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/cartridges/mount', 'POST', { cartridgeId, observer, role });
    await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
    if (res.state) applyState(res.state, true);
    renderKnowledgeCartridgesBar(res);
    showToast(
      'Knowledge Cartridge Mounted',
      'ok',
      `+${res.mount?.mountedCards ?? 0} cards · overlaps=${res.mount?.overlapCount ?? 0}`,
    );
  }),
);

document.getElementById('cart-btn-unmount')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Unmounting...', async () => {
    const cartridgeId =
      document.getElementById('cart-select-list')?.value ||
      cartridgeDrawerState.mounted?.[0]?.id ||
      '';
    if (!cartridgeId) {
      showToast('Select a Mounted Cartridge', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/cartridges/unmount', 'POST', { cartridgeId, observer, role });
    await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
    if (res.state) applyState(res.state, true);
    renderKnowledgeCartridgesBar(res);
    showToast('Knowledge Cartridge Unmounted', 'info', `-${res.unmount?.removedCards ?? 0} cards`);
  }),
);

document.getElementById('cart-btn-delete')?.addEventListener('click', (e) => {
  const cartridgeId = document.getElementById('cart-select-list')?.value || '';
  if (!cartridgeId) {
    showToast('Select a Cartridge First', 'info');
    return;
  }
  if (!window.confirm(`Delete knowledge cartridge "${cartridgeId}" from disk?`)) return;
  return withButtonLoading(e.currentTarget, 'Deleting...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/cartridges/delete', 'POST', { cartridgeId, observer, role });
    await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
    if (res.state) applyState(res.state, true);
    renderKnowledgeCartridgesBar(res);
    showToast('Knowledge Cartridge Deleted', 'info', cartridgeId);
  });
});

document.getElementById('metric-vault')?.addEventListener('click', () => {
  const drawer = document.getElementById('workspace-manager-drawer');
  if (drawer) {
    const opening = drawer.style.display === 'none';
    drawer.style.display = opening ? 'block' : 'none';
    if (opening) refreshWorkspacesDrawer();
  }
});

document.getElementById('ws-btn-close')?.addEventListener('click', () => {
  const drawer = document.getElementById('workspace-manager-drawer');
  if (drawer) drawer.style.display = 'none';
});

document.getElementById('ws-btn-save')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Saving...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/workspaces/save', 'POST', { observer, role });
    if (res.state) applyState(res.state);
    renderWorkspaceManagerDrawer(res);
    showToast('Workspace Saved', 'ok', `${res.workspace?.name || 'Active'} saved to disk.`);
  }),
);

document.getElementById('ws-btn-save-as')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Cloning...', async () => {
    const saveAsName = document.getElementById('ws-save-as-name')?.value?.trim() || '';
    if (!saveAsName) {
      showToast('Enter a Name for Save As', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/workspaces/save', 'POST', { saveAsName, observer, role });
    if (res.state) applyState(res.state);
    renderWorkspaceManagerDrawer(res);
    document.getElementById('ws-save-as-name').value = '';
    showToast('Workspace Saved As New Copy', 'ok', `${res.workspace?.name} (${res.workspace?.id})`);
  }),
);

document.getElementById('ws-btn-load')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Loading...', async () => {
    const workspaceId = document.getElementById('ws-select-list')?.value || 'default';
    const { observer, role } = getObserverParams();
    const res = await api('/api/workspaces/load', 'POST', { workspaceId, observer, role });
    await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
    if (res.state) applyState(res.state, true);
    renderWorkspaceManagerDrawer(res);
    await loadChatHistory();
    if (activeWorkspace === 'yggdrasil') await loadLexiconList();
    showToast('Workspace Loaded', 'ok', `${res.workspace?.name || workspaceId}`);
  }),
);

document.getElementById('ws-btn-delete')?.addEventListener('click', (e) => {
  const workspaceId = document.getElementById('ws-select-list')?.value || '';
  if (!workspaceId || workspaceId === 'default') {
    showToast('Default Workspace Protected', 'info', 'The default canon vault cannot be deleted.');
    return;
  }
  if (!window.confirm(`Delete fractal workspace "${workspaceId}" from disk?`)) return;
  return withButtonLoading(e.currentTarget, 'Deleting...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/workspaces/delete', 'POST', { workspaceId, observer, role });
    await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
    if (res.state) applyState(res.state, true);
    renderWorkspaceManagerDrawer(res);
    await loadChatHistory();
    if (activeWorkspace === 'yggdrasil') await loadLexiconList();
    showToast('Workspace Deleted', 'info', workspaceId);
  });
});

document.getElementById('ws-btn-create')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Creating...', async () => {
    const name = document.getElementById('ws-new-name')?.value?.trim() || '';
    const subject = document.getElementById('ws-new-subject')?.value?.trim() || '';
    const templateId = document.getElementById('ws-new-template')?.value || 'blank';
    const lexiconMode = document.getElementById('ws-new-lexicon-mode')?.value || 'seeded-9pos';
    if (!name) {
      showToast('Enter a Subject Name', 'info', 'Give the new workspace a subject or title.');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/workspaces/new', 'POST', {
      name,
      subject,
      templateId,
      lexiconMode,
      observer,
      role,
    });
    await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
    if (res.state) applyState(res.state, true);
    renderWorkspaceManagerDrawer(res);
    await loadChatHistory();
    document.getElementById('ws-new-name').value = '';
    document.getElementById('ws-new-subject').value = '';
    if (activeWorkspace === 'yggdrasil') await loadLexiconList();
    showToast('New Subject Workspace Ready', 'ok', `${res.workspace?.name} (${res.workspace?.templateId})`);
  }),
);

document.getElementById('metric-lm')?.addEventListener('click', () => {
  const drawer = document.getElementById('lm-connector-drawer');
  if (drawer) {
    drawer.style.display = drawer.style.display === 'none' ? 'block' : 'none';
    syncLoopbackControlsToDom();
  }
});

document.getElementById('lm-btn-close')?.addEventListener('click', () => {
  const drawer = document.getElementById('lm-connector-drawer');
  if (drawer) drawer.style.display = 'none';
});

async function refreshOdinsNotesDrawer() {
  try {
    const res = await api('/api/notes-drawer', 'GET');
    const pill = document.getElementById('metric-odins-notes');
    if (pill) pill.textContent = `Odin's notes: ${res.totalCount ?? 0}`;
    const onlinePill = document.getElementById('metric-online-switch');
    if (onlinePill) onlinePill.textContent = res.onlineResearchEnabled ? 'Online: ON' : 'Online: OFF';
    const renderList = (id, items) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (!Array.isArray(items) || items.length === 0) {
        el.innerHTML = '<span class="muted">None</span>';
        return;
      }
      el.innerHTML = items
        .map((it) => `<div><span class="prov-badge">[PROV]</span> ${escapeHtml(String(it.label ?? it.title ?? it.id ?? ''))}</div>`)
        .join('');
    };
    renderList('notes-stack-studying', res.studying);
    renderList('notes-stack-want', res.wantToCheck);
    renderList('notes-stack-rules', res.proposedRules);
  } catch {
    // ignore transient drawer refresh errors
  }
}

document.getElementById('metric-odins-notes')?.addEventListener('click', async () => {
  const drawer = document.getElementById('odins-notes-drawer');
  if (!drawer) return;
  const open = drawer.style.display === 'none';
  drawer.style.display = open ? 'block' : 'none';
  if (open) await refreshOdinsNotesDrawer();
});

document.getElementById('odins-notes-close')?.addEventListener('click', () => {
  const drawer = document.getElementById('odins-notes-drawer');
  if (drawer) drawer.style.display = 'none';
});

document.getElementById('metric-online-switch')?.addEventListener('click', async () => {
  const btn = document.getElementById('metric-online-switch');
  const currentlyOn = btn && btn.textContent.includes('ON');
  const nextEnabled = !currentlyOn;
  if (nextEnabled) {
    const ok = typeof window !== 'undefined' && typeof window.confirm === 'function'
      ? window.confirm('Enable Online web research access? Remote fetches remain quarantined as [PROV] until corroborated.')
      : false;
    if (!ok) return;
  }
  const res = await api('/api/research/online-switch', 'POST', {
    enabled: nextEnabled,
    ...(nextEnabled ? { confirmed: true } : {}),
  });
  if (btn) btn.textContent = res.onlineResearchEnabled ? 'Online: ON' : 'Online: OFF';
});

document.getElementById('chat-btn-open-lm')?.addEventListener('click', () => {
  const drawer = document.getElementById('lm-connector-drawer');
  if (drawer) {
    drawer.style.display = 'block';
    syncLoopbackControlsToDom();
  }
});

document.getElementById('metric-whispers')?.addEventListener('click', () => {
  switchYggSubtab('whispers');
  switchWorkspace('yggdrasil');
});

document.getElementById('chat-btn-open-whispers')?.addEventListener('click', () => {
  switchYggSubtab('whispers');
  switchWorkspace('yggdrasil');
});

document.getElementById('chat-btn-run-1-whisper')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Asking LM...', async () => {
    const whData = await api('/api/whispers', 'GET');
    const nextW = (whData.whispers ?? []).find((w) => w.kind === 'lexical_gap' && !w.stagedProposal) ?? (whData.whispers ?? []).find((w) => !w.stagedProposal);
    if (!nextW) {
      showToast('No Pending Whispers', 'info', 'Chat, ingest text, or queue words first.');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/whispers/resolve', 'POST', {
      whisperId: nextW.id,
      approvalMode: document.getElementById('wh-approval-mode')?.value || 'stage-review',
      loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
      apiFormat: loopbackConfig.apiFormat,
      model: loopbackConfig.modelName,
      observer,
      role,
    });
    if (res.state) applyState(res.state, true);
    const first = res.results?.[0];
    if (first?.ok) {
      showToast(`Whisper "${first.term || nextW.id}": ${first.status}`, 'ok', first.status === 'staged_for_review' ? 'Review in Odin Whispers tab' : '');
    } else {
      showToast('Whisper Resolve Failed', 'warn', first?.error || 'Could not resolve whisper');
    }
  }),
);

async function probeSharedLoopbackLm(btn) {
  return withButtonLoading(btn, 'Testing...', async () => {
    const data = await api('/api/graphwalks/probe', 'POST', {
      endpointUrl: loopbackConfig.endpointUrl,
      apiFormat: loopbackConfig.apiFormat,
    });
    const probe = data.probe;
    if (probe.reachable) {
      loopbackConfig.connected = true;
      loopbackConfig.useLoopback = true;
      loopbackConfig.detectedModels = probe.models ?? [];
      loopbackConfig.probeStatusText = `Connected (${probe.models.length} model${probe.models.length === 1 ? '' : 's'}, ${probe.latencyMs}ms)`;
      if (probe.models.length > 0 && !probe.models.includes(loopbackConfig.modelName)) {
        loopbackConfig.modelName = probe.models[0];
      }
      saveLoopbackConfig();
      syncLoopbackControlsToDom();
      showToast('Loopback LM Connected & Active', 'ok', `${loopbackConfig.modelName} (${probe.models.join(', ')})`);
    } else {
      loopbackConfig.connected = false;
      loopbackConfig.detectedModels = [];
      loopbackConfig.probeStatusText = 'Offline / Unreachable';
      syncLoopbackControlsToDom();
      showToast('Loopback LM Offline', 'error', probe.error || `Could not reach ${loopbackConfig.endpointUrl}`);
    }
  });
}

function bindSharedLmInputPair(chkIdA, chkIdB, fmtIdA, fmtIdB, urlIdA, urlIdB, modIdA, modIdB, selIdA, selIdB) {
  [chkIdA, chkIdB].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      loopbackConfig.useLoopback = Boolean(e.target.checked);
      saveLoopbackConfig();
      syncLoopbackControlsToDom();
    });
  });
  [fmtIdA, fmtIdB].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      loopbackConfig.apiFormat = e.target.value;
      const ollamaDef = 'http://127.0.0.1:11434/api/generate';
      const openaiDef = 'http://127.0.0.1:11434/v1/chat/completions';
      if (loopbackConfig.apiFormat === 'openai-compat' && (!loopbackConfig.endpointUrl || loopbackConfig.endpointUrl === ollamaDef)) {
        loopbackConfig.endpointUrl = openaiDef;
      } else if (loopbackConfig.apiFormat === 'ollama' && (!loopbackConfig.endpointUrl || loopbackConfig.endpointUrl === openaiDef)) {
        loopbackConfig.endpointUrl = ollamaDef;
      }
      saveLoopbackConfig();
      syncLoopbackControlsToDom();
    });
  });
  [urlIdA, urlIdB].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      loopbackConfig.endpointUrl = e.target.value.trim();
      saveLoopbackConfig();
      syncLoopbackControlsToDom();
    });
  });
  [modIdA, modIdB].forEach((id) => {
    document.getElementById(id)?.addEventListener('input', (e) => {
      loopbackConfig.modelName = e.target.value.trim();
      saveLoopbackConfig();
      syncLoopbackControlsToDom();
    });
  });
  [selIdA, selIdB].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      if (e.target.value) {
        loopbackConfig.modelName = e.target.value;
        saveLoopbackConfig();
        syncLoopbackControlsToDom();
      }
    });
  });
}

bindSharedLmInputPair(
  'lm-use-loopback', 'gw-use-loopback',
  'lm-api-format', 'gw-api-format',
  'lm-endpoint-url', 'gw-endpoint-url',
  'lm-model-name', 'gw-model-name',
  'lm-detected-models', 'gw-detected-models',
);

document.getElementById('lm-btn-probe')?.addEventListener('click', (e) => probeSharedLoopbackLm(e.currentTarget));
document.getElementById('gw-btn-probe')?.addEventListener('click', (e) => probeSharedLoopbackLm(e.currentTarget));

// Brain Visualizer Listeners
document.querySelectorAll('.cortex-node').forEach((node) => {
  node.addEventListener('click', () => {
    const nodeName = node.getAttribute('data-node');
    if (nodeName === 'ymir') {
      focusBrainOrganTab('ymir', 'ymir');
      return;
    }
    if (nodeName === 'cortex') {
      focusBrainOrganTab('cortex', 'cortex');
      return;
    }
    focusBrainOrganTab('brain', nodeName);
  });
});

document.getElementById('ymir-hud-pill')?.addEventListener('click', () => focusBrainOrganTab('ymir', 'ymir'));
document.getElementById('cortex-hud-pill')?.addEventListener('click', () => focusBrainOrganTab('cortex', 'cortex'));

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeTab = btn.getAttribute('data-tab');
    if (appState) renderInspector(appState);
  });
});

document.getElementById('observer-select').addEventListener('change', async () => {
  applyState(await api('/api/state'));
  if (activeWorkspace === 'workbench' && wbState.selectedNuid) {
    loadSelectedCardDetail(wbState.selectedNuid);
  } else if (activeWorkspace === 'kmap') {
    window.OdinKnowledgeMap?.refresh?.();
  }
});

async function resetOdinToCleanVault({ clearPersonalVault = false, clearErrors = true } = {}) {
  wbState.search = '';
  wbState.sigFilter = 'ALL';
  wbState.selectedNuid = null;
  wbState.detail = null;
  wbState.cognitiveNode = null;
  wbState.isNewCard = false;
  wbState.draftFields = [];
  wbState.draftFieldMeta = {};
  wbState.draftBoundary = null;
  wbState.draftCard = null;
  const wbSearch = document.getElementById('wb-search');
  if (wbSearch) wbSearch.value = '';

  yggQueue.length = 0;
  yggQueueSeq = 0;
  yggDraftPlan = null;
  yggLastCommit = null;
  selectedBenchmarkIdx = 0;
  expandAllBenchmarkProofs = false;
  renderYggQueue();

  const rawInp = document.getElementById('raw-input');
  if (rawInp) rawInp.value = '';
  const st = await api('/api/reset', 'POST', {
    clearErrors,
    clearErrorLogFile: clearErrors,
    clearPersonalVault,
  });
  await window.OdinKnowledgeMap?.resetForWorkspaceChange?.();
  applyState(st, true);
  showToast('Clean Odin Vault Ready', 'ok', `Canon ${st.canonicalHash.slice(0, 8)} • ${st.cards.length} Root Card`);
  return st;
}

document.getElementById('btn-global-reset')?.addEventListener('click', (e) => {
  if (!window.confirm('Start a clean empty vault with 1 Odin Core root card?')) return;
  const clearDisk = window.confirm('Also remove saved data/odin-personal-vault.json from disk? Click Cancel to keep disk backup.');
  withButtonLoading(e.currentTarget, 'Resetting...', () => resetOdinToCleanVault({ clearPersonalVault: clearDisk }));
});

document.getElementById('btn-save-vault')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Saving...', async () => {
    const res = await api('/api/vault/save', 'POST', {});
    if (res.state) applyState(res.state);
    showToast('Vault Saved', 'ok', `${res.cards} cards, ${res.links} links saved.`);
  }),
);

document.getElementById('btn-ingest').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Ingesting...', async () => {
    const rawText = document.getElementById('raw-input').value.trim();
    if (!rawText) {
      showToast('Enter text or LoreScript v5.0 to ingest', 'info');
      return;
    }
    const focalNuid = document.getElementById('brain-focal-select')?.value || undefined;
    switchWorkspace('kmap');
    window.OdinKnowledgeMap?.beginLiveIngest?.({ label: 'Ingesting text...' });
    let progressTimer = setInterval(async () => {
      try {
        const pRes = await api('/api/ingest/progress', 'GET');
        if (pRes?.progress?.active) {
          window.OdinKnowledgeMap?.beginLiveIngest?.({
            label: `Ingesting ${pRes.progress.sourceDoc || 'text'}: ${pRes.progress.cardsAdded}c / ${pRes.progress.linksAdded}l...`,
          });
        }
      } catch {}
    }, 500);
    try {
      const res = await api('/api/ingest', 'POST', { rawText, focalNuid, lightweight: true });
      if (res.lightweight) {
        applyLightweightIngestSummary(res);
      } else {
        applyState(res, true);
      }
      window.OdinKnowledgeMap?.endLiveIngest?.({
        completed: !res.ingestResult?.stopped,
        stopped: Boolean(res.ingestResult?.stopped),
        rolledBack: Boolean(res.ingestResult?.rolledBack),
        ingestResult: res.ingestResult,
      });
      if (res.ingestResult?.stopped) {
        showToast(
          'Ingest Stopped',
          'warn',
          res.ingestResult.rolledBack ? 'Stopped early. Partial batch rolled back cleanly.' : 'Stopped early.',
        );
        return;
      }
      showToast('Knowledge Ingested', 'ok', `${res.ingestResult?.createdNuids?.length ?? 0} new cards, ${res.ingestResult?.linkedSvoCount ?? 0} SVO links`);
    } catch (err) {
      window.OdinKnowledgeMap?.endLiveIngest?.({ stopped: true, rolledBack: false });
      throw err;
    } finally {
      clearInterval(progressTimer);
    }
  }),
);

document.getElementById('btn-swarm').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Evaluating...', async () => {
    const focalNuid = document.getElementById('brain-focal-select')?.value || undefined;
    const st = await api('/api/swarm', 'POST', { focalNuid, seed: 42 });
    const winIdx = st.swarm?.branches?.findIndex((b) => b.branchId === st.swarm?.winnerBranchId) ?? -1;
    selectedNode = `branch-${winIdx >= 0 ? winIdx : 0}`;
    document.querySelectorAll('.cortex-node').forEach((n) => {
      n.classList.toggle('selected', n.getAttribute('data-node') === selectedNode);
    });
    applyState(st, true);
    window.OdinKnowledgeMap?.emitThinkingPulse?.('valkyrie', { nodeId: focalNuid });
  }),
);

document.getElementById('voice-output')?.addEventListener('click', (e) => {
  e.currentTarget.classList.toggle('expanded');
});

document.getElementById('btn-cherry').addEventListener('click', async () => {
  const st = await api('/api/cherry-pick', 'POST', { adaptParameters: true });
  applyState(st, true);
  window.OdinKnowledgeMap?.emitThinkingPulse?.('valkyrie');
});

document.getElementById('btn-undo').addEventListener('click', async () => {
  applyState(await api('/api/undo', 'POST', {}), true);
});

document.getElementById('btn-resynth').addEventListener('click', async () => {
  const focalNuid = document.getElementById('brain-focal-select')?.value || undefined;
  applyState(
    await api('/api/synthesize', 'POST', {
      focalNuid,
      seed: Math.floor(Math.random() * 1000),
      useLoopbackModel: loopbackConfig.useLoopback,
      endpointUrl: loopbackConfig.endpointUrl,
      modelName: loopbackConfig.modelName,
    }),
    false,
  );
});

// Yggdrasil Subtab & Concept Teacher Listeners
document.querySelectorAll('[data-ygg-sub]').forEach((btn) => {
  btn.addEventListener('click', () => switchYggSubtab(btn.getAttribute('data-ygg-sub')));
});

document.getElementById('ygg-lex-search')?.addEventListener('input', () => loadLexiconList());
document.getElementById('ygg-lex-pos')?.addEventListener('change', () => loadLexiconList());
document.getElementById('ygg-lex-sig')?.addEventListener('change', () => loadLexiconList());
document.getElementById('ygg-lex-status')?.addEventListener('change', () => loadLexiconList());

document.getElementById('ygg-btn-gap')?.addEventListener('click', async () => {
  const term = document.getElementById('ygg-gap-term')?.value?.trim() || '';
  if (!term) {
    showToast('Enter a word to check', 'info');
    return;
  }
  const res = await api('/api/lexicon/gap', 'POST', { term });
  const out = document.getElementById('ygg-gap-output');
  if (out) {
    if (res.known) {
      out.innerHTML = `<span class="badge-ok">Known in Yggdrasil:</span> ${res.existingSynsets.map((s) => `<span class="clickable-link" data-jump-syn="${escapeHtml(s.id)}">${escapeHtml(s.conceptId)}</span>`).join(', ')}`;
      out.querySelectorAll('[data-jump-syn]').forEach((el) => {
        el.addEventListener('click', () => inspectLexiconConcept(el.getAttribute('data-jump-syn')));
      });
    } else if (res.gap) {
      const qs = (res.gap.tbdQuestions ?? []).join(' • ');
      out.innerHTML = `<span class="badge-warn">Lexical Gap Detected:</span> ${escapeHtml(qs)}`;
      const lemInp = document.getElementById('ygg-teach-lemma');
      if (lemInp && !lemInp.value.trim()) lemInp.value = term;
    }
  }
});

document.getElementById('ygg-btn-lm-learn')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Asking LM...', async () => {
    const term = document.getElementById('ygg-gap-term')?.value?.trim() || '';
    if (!term) {
      showToast('Enter a word to learn', 'info');
      return;
    }
    const materializeCard = Boolean(document.getElementById('ygg-teach-materialize')?.checked);
    const res = await api('/api/learn-concept', 'POST', {
      term,
      loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
      apiFormat: loopbackConfig.apiFormat,
      model: loopbackConfig.modelName,
      materializeCard,
    });
    const lr = res.learned ?? {};
    const out = document.getElementById('ygg-gap-output');
    if (out) {
      if (lr.status === 'learned_and_committed') {
        const parts = Array.isArray(lr.meronyms) && lr.meronyms.length ? ` • parts: ${lr.meronyms.join(', ')}` : '';
        out.innerHTML =
          `<span class="badge-ok">Learned &amp; Committed</span> (${escapeHtml(lr.mode)})<br/>` +
          `<strong>${escapeHtml(res.conceptId || term)}</strong> — ${escapeHtml(lr.definition || '')}<br/>` +
          `<span class="muted">is_a: ${escapeHtml(lr.hypernym || 'entity')}${escapeHtml(parts)}${res.cardNuid ? ` • Vault card: ${escapeHtml(res.cardNuid)}` : ''}</span>`;
      } else if (lr.status === 'already_known') {
        out.innerHTML =
          `<div class="row" style="justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">` +
          `<span><span class="badge-ok">Already Known</span>: <strong>${escapeHtml(lr.synsetId || term)}</strong></span>` +
          `<button id="ygg-gap-force-relearn" class="sm cyan">Re-Learn &amp; Overwrite via LM</button>` +
          `</div>`;
        document.getElementById('ygg-gap-force-relearn')?.addEventListener('click', (ev) =>
          withButtonLoading(ev.currentTarget, 'Re-Learning...', async () => {
            const reRes = await api('/api/learn-concept', 'POST', {
              term,
              forceRefresh: true,
              loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
              apiFormat: loopbackConfig.apiFormat,
              model: loopbackConfig.modelName,
              materializeCard,
            });
            const reLr = reRes.learned ?? {};
            if (reLr.status === 'learned_and_committed') {
              const parts = Array.isArray(reLr.meronyms) && reLr.meronyms.length ? ` • parts: ${reLr.meronyms.join(', ')}` : '';
              out.innerHTML =
                `<span class="badge-ok">Re-Learned &amp; Overwritten</span> (${escapeHtml(reLr.mode)})<br/>` +
                `<strong>${escapeHtml(reRes.conceptId || term)}</strong> — ${escapeHtml(reLr.definition || '')}<br/>` +
                `<span class="muted">is_a: ${escapeHtml(reLr.hypernym || 'entity')}${escapeHtml(parts)}${reRes.cardNuid ? ` • Vault card: ${escapeHtml(reRes.cardNuid)}` : ''}</span>`;
            } else {
              const reason = reLr.errorReason || (reLr.violations ?? []).join('; ') || 'Local LM failed to overwrite.';
              out.innerHTML = `<span class="badge-warn">${escapeHtml(reLr.status || 'failed')}</span>: ${escapeHtml(reason)}`;
            }
            if (reRes.state) applyState(reRes.state, reLr.status === 'learned_and_committed');
            await loadLexiconList();
            if (reLr.synsetId) await inspectLexiconConcept(reLr.synsetId);
            showToast(
              `Concept "${term}": ${reLr.status || 'updated'}`,
              reLr.status === 'learned_and_committed' ? 'ok' : 'warn',
              reLr.errorReason || reLr.hypernym || '',
            );
          }),
        );
      } else {
        const reason = lr.errorReason || (lr.violations ?? []).join('; ') || 'Local LM unreachable or did not return valid JSON.';
        out.innerHTML = `<span class="badge-warn">${escapeHtml(lr.status)}</span>: ${escapeHtml(reason)} — fill the form below to teach manually.`;
        const lemInp = document.getElementById('ygg-teach-lemma');
        if (lemInp) lemInp.value = term;
      }
    }
    if (res.state) applyState(res.state, lr.status === 'learned_and_committed');
    await loadLexiconList();
    if (lr.synsetId) await inspectLexiconConcept(lr.synsetId);
    showToast(
      `Concept "${term}": ${lr.status}`,
      lr.status === 'learned_and_committed' || lr.status === 'already_known' ? 'ok' : 'warn',
      lr.errorReason || lr.hypernym || '',
    );
  }),
);

document.getElementById('ygg-btn-commit-concept')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Verifying...', async () => {
    const lemma = document.getElementById('ygg-teach-lemma')?.value?.trim() || '';
    const pos = document.getElementById('ygg-teach-pos')?.value || 'NOUN';
    const sig = document.getElementById('ygg-teach-sig')?.value || 'AUTO';
    const hypernymId = document.getElementById('ygg-teach-hypernym')?.value?.trim() || '';
    const gloss = document.getElementById('ygg-teach-gloss')?.value?.trim() || '';
    const meronymParts = document.getElementById('ygg-teach-meronyms')?.value || '';
    const synonyms = document.getElementById('ygg-teach-synonyms')?.value || '';
    const tags = document.getElementById('ygg-teach-tags')?.value || '';
    const materializeCard = Boolean(document.getElementById('ygg-teach-materialize')?.checked);

    const res = await api('/api/lexicon/commit', 'POST', {
      lemma,
      pos,
      sig,
      hypernymId,
      gloss,
      meronymParts,
      synonyms,
      tags,
      materializeCard,
      overwrite: false,
    });
    if (res.state) applyState(res.state, true);
    document.getElementById('ygg-teach-lemma').value = '';
    document.getElementById('ygg-teach-gloss').value = '';
    document.getElementById('ygg-teach-meronyms').value = '';
    document.getElementById('ygg-teach-synonyms').value = '';
    const sigSel = document.getElementById('ygg-teach-sig');
    if (sigSel) sigSel.value = 'AUTO';
    await loadLexiconList();
    if (res.synset?.id) await inspectLexiconConcept(res.synset.id);
    showToast('Concept Committed to Yggdrasil', 'ok', `${res.conceptId} [${res.synset?.sig ?? sig}]${res.cardNuid ? ` + Vault card ${res.cardNuid}` : ''}`);
  }),
);

async function runLinguisticLabAnalysis() {
  const out = document.getElementById('ygg-lab-output');
  const text = document.getElementById('ygg-lab-input')?.value?.trim() || '';
  if (!text) {
    if (out) out.innerHTML = '<span class="badge-warn">Enter a sentence or prose snippet first.</span>';
    return;
  }
  const includeInterjection = Boolean(document.getElementById('ygg-lab-intj')?.checked);
  const includeContrast = Boolean(document.getElementById('ygg-lab-contrast')?.checked);
  const data = await api('/api/linguistics/lab', 'POST', {
    text,
    includeInterjection,
    includeContrast,
    seed: 42,
  });
  if (!out) return;

  const tokenHtml = (data.tokens ?? [])
    .slice(0, 48)
    .map(
      (t) =>
        `<span class="pill ${t.fromYggdrasil ? 'safe' : ''}" title="${escapeHtml(t.lemma)} (${escapeHtml(t.synsetId || 'ungrounded')})" style="font-size:10px; padding:1px 5px;">${escapeHtml(t.text)} <strong style="color:var(--gold);">${escapeHtml(t.pos === 'ADP' ? 'PREP' : t.pos)}</strong></span>`,
    )
    .join(' ');

  const affHtml = (data.affinityScores ?? [])
    .slice(0, 4)
    .map((a) => {
      const words = (a.contributors ?? []).slice(0, 4).map((w) => `${w.token}(+${w.weight.toFixed(2)})`).join(', ');
      const negs = (a.antonymPenalties ?? []).slice(0, 2).map((n) => `${n.token}(-${n.weight.toFixed(2)} vs ${n.opposes})`).join(', ');
      return `<div class="kv-row"><span><strong>${escapeHtml(a.sig)}</strong> net=${a.score.toFixed(2)} (dir=${a.directScore.toFixed(2)}, nb=${a.neighborScore.toFixed(2)}, neg=${a.antonymPenalty.toFixed(2)})</span><span class="muted">${escapeHtml(words || 'neighbor spill')}${negs ? ` | <span style="color:#f87171;">antonym: ${escapeHtml(negs)}</span>` : ''}</span></div>`;
    })
    .join('');

  const slotHtml = (data.scoredSentence?.slotDecisions ?? [])
    .slice(0, 12)
    .map((d) => `<span class="pill" style="font-size:10px;">${escapeHtml(d.slot)}[${escapeHtml(d.pos === 'ADP' ? 'PREP' : d.pos)}]=<strong>${escapeHtml(d.chosen)}</strong>(${d.score.toFixed(1)})</span>`)
    .join(' ');

  const cov = data.lexicalCoverage ?? { groundedTokens: 0, contentTokens: 0, ratio: 0 };
  out.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:6px;">
      <div style="font-size:11px;"><strong>9-POS Tokens</strong> (Yggdrasil Coverage: ${cov.groundedTokens}/${cov.contentTokens} = ${Math.round((cov.ratio || 0) * 100)}%):</div>
      <div style="display:flex; flex-wrap:wrap; gap:4px;">${tokenHtml}</div>
      ${affHtml ? `<div><strong style="font-size:11px;">Empirical Word→SIG Affinities (Classification: ${escapeHtml(data.classification?.sig || 'CPT')}):</strong>${affHtml}</div>` : ''}
      ${data.scoredSentence?.text ? `<div><strong style="font-size:11px;">Scored Tracery Synthesis:</strong> <span style="color:#e2e8f0;">${escapeHtml(data.scoredSentence.text)}</span></div><div style="display:flex; flex-wrap:wrap; gap:4px;">${slotHtml}</div>` : ''}
    </div>
  `;
}

document.getElementById('ygg-btn-lab-run')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Scoring...', () => runLinguisticLabAnalysis()),
);

// Yggdrasil Document Import Listeners
const dropzone = document.getElementById('ygg-dropzone');
const fileInput = document.getElementById('ygg-file-input');

dropzone?.addEventListener('click', () => fileInput.click());
dropzone?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});
dropzone?.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});
dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone?.addEventListener('drop', async (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  if (e.dataTransfer?.files?.length) {
    await queueBrowserFiles(e.dataTransfer.files);
  }
});
fileInput?.addEventListener('change', async () => {
  if (fileInput.files?.length) {
    await queueBrowserFiles(fileInput.files);
    fileInput.value = '';
  }
});

document.getElementById('ygg-toggle-paste')?.addEventListener('click', () => {
  const box = document.getElementById('ygg-paste-box');
  box.style.display = box.style.display === 'none' ? 'flex' : 'none';
});

document.getElementById('ygg-paste-add')?.addEventListener('click', () => {
  const name = document.getElementById('ygg-paste-name').value.trim() || 'note.md';
  const text = document.getElementById('ygg-paste-content').value;
  if (!text.trim()) {
    showToast('Empty Note', 'warn', 'Paste some Markdown or prose text first.');
    return;
  }
  yggQueueSeq += 1;
  yggQueue.push({
    id: `qf-${yggQueueSeq}`,
    name,
    size: text.length,
    format: name.toLowerCase().endsWith('.txt') ? 'txt' : 'md',
    text,
  });
  document.getElementById('ygg-paste-content').value = '';
  document.getElementById('ygg-paste-box').style.display = 'none';
  renderYggQueue();
});

document.getElementById('ygg-btn-plan')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Planning Dry-Run...', async () => {
    const extractWithSaga = document.getElementById('ygg-parse-mode').value === 'auto';
    const worldCode = document.getElementById('ygg-world-code').value.trim() || 'ODIN';
    const creatorCode = document.getElementById('ygg-creator-code').value.trim() || 'SYD';
    const filesPayload = yggQueue.map((f) => ({
      name: f.name,
      ...(f.text !== undefined ? { text: f.text } : {}),
      ...(f.contentBase64 !== undefined ? { contentBase64: f.contentBase64 } : {}),
      ...(f.uploadId !== undefined ? { uploadId: f.uploadId } : {}),
    }));

    const data = await api('/api/yggdrasil/plan', 'POST', {
      files: filesPayload,
      extractWithSaga,
      worldCode,
      creatorCode,
    });

    const collisionMap = new Map(data.plan.collisions.map((c) => [c.incomingNuid, c]));
    const tbdCounts = new Map();
    for (const g of data.plan.tbdGaps) {
      tbdCounts.set(g.nuid, (tbdCounts.get(g.nuid) ?? 0) + 1);
    }

    yggDraftPlan = {
      plan: data.plan,
      fileReports: data.fileReports,
      canonHashUnchanged: data.canonHashUnchanged,
      editableCards: data.plan.cards.map((c) => ({
        ...c,
        include: true,
        collision: collisionMap.get(c.nuid) ?? null,
        tbdCount: tbdCounts.get(c.nuid) ?? 0,
      })),
    };
    yggLastCommit = null;
    applyState(data.state, true);
    showToast('Dry-Run Plan Ready', 'ok', `${yggDraftPlan.editableCards.length} cards, 0 writes.`);
  }),
);

document.getElementById('ygg-btn-commit')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Committing...', async () => {
    if (!yggDraftPlan) return;
    const selectedCards = yggDraftPlan.editableCards
      .filter((c) => c.include)
      .map(({ include, collision, tbdCount, ...card }) => card);
    const mode = document.getElementById('ygg-commit-mode').value;
    const fileNames = yggQueue.map((f) => f.name);
    const uploadIds = yggQueue.map((f) => f.uploadId).filter(Boolean);

    const data = await api('/api/yggdrasil/commit', 'POST', {
      cards: selectedCards,
      links: yggDraftPlan.plan.links,
      mode,
      fileNames,
      uploadIds,
    });

    yggLastCommit = { commit: data.commit, fileNames };
    yggDraftPlan = null;
    yggQueue.length = 0;
    applyState(data.state, true);
    showToast('Yggdrasil Commit Complete', 'ok', `Batch ${data.commit.batchId}`);
  }),
);

// Workbench Listeners
document.getElementById('wb-search').addEventListener('input', (e) => {
  wbState.search = e.target.value;
  if (appState) renderWorkbenchWorkspace(appState);
});

document.getElementById('wb-new-card-btn').addEventListener('click', async () => {
  await ensureWbTemplatesLoaded();
  wbState.isNewCard = true;
  wbState.selectedNuid = null;
  wbState.detail = null;
  wbState.cognitiveNode = null;
  wbState.draftCard = null;
  wbState.draftFieldMeta = {};
  wbState.draftBoundary = { state: 'open', clearance: 'public', summaryDigest: '' };
  wbState.draftFields = [{ key: 'summary', value: '[TBD: Summarize this node]', visibility: 'public' }];
  renderWorkbenchWorkspace(appState);
});

document.getElementById('wb-authoring-mode').addEventListener('change', async (e) => {
  const res = await api('/api/core/settings', 'POST', { settings: { authoringMode: e.target.value } });
  showToast('Authoring Mode Updated', 'ok', e.target.value);
  if (res.state) applyState(res.state);
});

document.getElementById('wb-shadow-enabled').addEventListener('change', async (e) => {
  const res = await api('/api/core/settings', 'POST', { settings: { shadowEnabled: e.target.checked } });
  showToast('Shadow Policy Updated', 'ok', e.target.checked ? 'Enabled' : 'Disabled');
  wbTemplatesCache = [];
  if (res.state) applyState(res.state);
});

document.getElementById('wb-time-mode').addEventListener('change', async (e) => {
  const res = await api('/api/core/settings', 'POST', { settings: { timeMode: e.target.value } });
  if (res.state) applyState(res.state);
});

document.getElementById('wb-tick-btn').addEventListener('click', async () => {
  const res = await api('/api/core/tick', 'POST', { ticks: 1 });
  showToast('Tick Advanced', 'ok', `t${res.result.fromTick} → t${res.result.toTick}`);
  if (res.state) applyState(res.state);
});

document.getElementById('wb-export-btn').addEventListener('click', () => {
  window.location.href = '/api/core/export';
});

document.getElementById('wb-import-btn')?.addEventListener('click', () => {
  document.getElementById('wb-import-file')?.click();
});

document.getElementById('wb-import-file')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  try {
    const raw = await file.text();
    const snapshot = JSON.parse(raw);
    const merge = window.confirm('Click OK to REPLACE current in-memory vault with this snapshot, or Cancel to MERGE into your existing cards.') ? false : true;
    const res = await api('/api/vault/import', 'POST', { snapshot, merge });
    if (res.state) applyState(res.state, true);
    showToast('Vault Imported', 'ok', `${res.importedCards} card(s), ${res.importedLinks} link(s) ${res.merged ? 'merged' : 'restored'}.`);
  } catch (err) {
    showToast('Import Failed', 'error', err instanceof Error ? err.message : String(err));
  }
});

// GraphWalks Lab & Benchmarks Listeners
function getGraphWalksLoopbackOpts() {
  const rawLmBaseline = Boolean(document.getElementById('gw-raw-baseline')?.checked);
  const cognitiveLoop = !rawLmBaseline && Boolean(document.getElementById('gw-cognitive-loop')?.checked);
  return {
    useLoopbackModel: loopbackConfig.useLoopback || rawLmBaseline || cognitiveLoop,
    strictLmOnly: Boolean(document.getElementById('gw-strict-lm')?.checked),
    rawLmBaseline,
    cognitiveLoop,
    apiFormat: loopbackConfig.apiFormat,
    endpointUrl: loopbackConfig.endpointUrl,
    modelName: loopbackConfig.modelName || 'qwen2.5:0.5b',
  };
}

function enableClosedLoopUi() {
  const cogChk = document.getElementById('gw-cognitive-loop');
  const rawChk = document.getElementById('gw-raw-baseline');
  if (cogChk) cogChk.checked = true;
  if (rawChk) rawChk.checked = false;
  loopbackConfig.useLoopback = true;
  saveLoopbackConfig();
  syncLoopbackControlsToDom();
}

document.getElementById('gw-cognitive-loop')?.addEventListener('change', (e) => {
  if (e.target.checked) enableClosedLoopUi();
});

document.getElementById('gw-raw-baseline')?.addEventListener('change', (e) => {
  const cogChk = document.getElementById('gw-cognitive-loop');
  if (e.target.checked) {
    if (cogChk) cogChk.checked = false;
    loopbackConfig.useLoopback = true;
    saveLoopbackConfig();
    syncLoopbackControlsToDom();
  }
});

document.getElementById('gw-max-scale')?.addEventListener('change', (e) => {
  if (e.target.value === 'compound-128k') enableClosedLoopUi();
});

document.getElementById('gw-btn-benchmark')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Benchmark...', async () => {
    const maxScale = document.getElementById('gw-max-scale')?.value || '128k';
    const paraphraseQuery = Boolean(document.getElementById('gw-paraphrase')?.checked);
    const res = await api('/api/graphwalks/benchmark', 'POST', {
      maxScale,
      paraphraseQuery,
      ...getGraphWalksLoopbackOpts(),
    });
    selectedBenchmarkIdx = 0;
    if (res.state) applyState(res.state);
    const bm = res.benchmark;
    showToast('GraphWalks Benchmark Complete', bm.macroF1 >= 0.999 ? 'ok' : 'warn', `Macro F1: ${bm.macroF1.toFixed(4)} • Saved: ${bm.meanContextReductionPct.toFixed(2)}%`);
  }),
);

async function runSingleGraphWalk(btn, samplePreset = null) {
  return withButtonLoading(btn, 'Running...', async () => {
    const rawPrompt = samplePreset ? '' : document.getElementById('gw-raw-prompt')?.value || '';
    const truthRaw = samplePreset ? '' : document.getElementById('gw-truth-nodes')?.value || '';
    const groundTruthNodes = truthRaw.trim()
      ? truthRaw.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const res = await api('/api/graphwalks/run', 'POST', {
      samplePreset,
      rawPrompt,
      groundTruthNodes,
      ...getGraphWalksLoopbackOpts(),
    });
    if (res.state) applyState(res.state);
    const r = res.result;
    showToast('GraphWalk Executed', r.mode.includes('failed') ? 'error' : 'ok', `${r.mode} • ${r.answerNodes.length} nodes • -${r.contextReductionPct.toFixed(2)}% tokens`);
  });
}

document.getElementById('gw-btn-run')?.addEventListener('click', (e) => runSingleGraphWalk(e.currentTarget, null));
document.getElementById('gw-load-bfs')?.addEventListener('click', (e) => runSingleGraphWalk(e.currentTarget, 'bfs-16k'));
document.getElementById('gw-load-parents')?.addEventListener('click', (e) => runSingleGraphWalk(e.currentTarget, 'parents-16k'));
document.getElementById('gw-load-paraphrase')?.addEventListener('click', (e) => runSingleGraphWalk(e.currentTarget, 'paraphrase-16k'));
document.getElementById('gw-load-common-parents')?.addEventListener('click', (e) => {
  enableClosedLoopUi();
  return runSingleGraphWalk(e.currentTarget, 'common-parents-16k');
});
document.getElementById('gw-load-grandparents')?.addEventListener('click', (e) => {
  enableClosedLoopUi();
  return runSingleGraphWalk(e.currentTarget, 'grandparents-16k');
});
document.getElementById('gw-btn-export-jsonl')?.addEventListener('click', () => {
  if ((appState?.trainingTrajectoryCount ?? 0) === 0) {
    showToast('No Session Trajectories Yet', 'warn', 'Run a Swarm or GraphWalk first before exporting JSONL.');
    return;
  }
  window.location.href = '/api/training/export';
});
document.getElementById('gw-btn-clear-baseline')?.addEventListener('click', (e) => {
  if (!window.confirm('Reset in-memory session vault?')) return;
  withButtonLoading(e.currentTarget, 'Resetting...', () => resetOdinToCleanVault({ clearPersonalVault: false }));
});

// Monitor, Vault & Refinery Listeners
document.getElementById('mon-refresh')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Refreshing...', async () => {
    applyState(await api('/api/state'));
    showToast('Telemetry Refreshed', 'ok');
  }),
);

document.getElementById('mon-vault-save')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Saving...', async () => {
    const res = await api('/api/vault/save', 'POST', {});
    if (res.state) applyState(res.state);
    await refreshRefineryPreview();
    showToast('Vault & Lexicon Persisted', 'ok', `${res.cards} cards, ${res.links} links`);
  }),
);

document.getElementById('mon-refinery-refresh')?.addEventListener('click', () => refreshRefineryPreview());

document.getElementById('mon-refinery-clear')?.addEventListener('click', async () => {
  if (!window.confirm('Clear Refinery trajectories? Click OK to confirm.')) return;
  const clearDisk = window.confirm('Also erase saved data/odin-training-refinery.jsonl from disk?');
  const res = await api('/api/refinery/clear', 'POST', { clearDisk });
  if (res.state) applyState(res.state);
  await refreshRefineryPreview();
  showToast('Refinery Cleared', 'info');
});

document.getElementById('mon-run-selftest').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Self-Tests...', async () => {
    const data = await api('/api/diagnostics/selftest', 'POST', {});
    applyState(data.state);
    showToast(
      data.result.ok ? 'All Core Self-Tests Passed' : 'Self-Test Failures Detected',
      data.result.ok ? 'ok' : 'error',
      `${data.result.passed}/${data.result.total} passed in ${data.result.durationMs} ms`,
    );
  }),
);

async function fetchAiReportMarkdown() {
  const userNote = document.getElementById('mon-user-note').value;
  const res = await api('/api/diagnostics/ai-report', 'POST', { userNote });
  return res.markdown;
}

document.getElementById('mon-copy-ai-report').addEventListener('click', async () => {
  const md = await fetchAiReportMarkdown();
  const ok = await copyToClipboard(md);
  showToast(ok ? 'Report Copied for Coding AI' : 'Copy Failed', ok ? 'ok' : 'error', 'Paste directly into your AI assistant.');
});

document.getElementById('mon-copy-fail-ai').addEventListener('click', async () => {
  const md = await fetchAiReportMarkdown();
  const ok = await copyToClipboard(md);
  showToast(ok ? 'Failure Report Copied' : 'Copy Failed', ok ? 'ok' : 'error');
});

document.getElementById('mon-download-ai-report').addEventListener('click', () => {
  const note = encodeURIComponent(document.getElementById('mon-user-note').value || '');
  window.location.href = `/api/diagnostics/ai-report?download=1&note=${note}`;
});

document.getElementById('mon-preview-ai-btn').addEventListener('click', async () => {
  const pre = document.getElementById('mon-ai-preview');
  if (pre.style.display === 'block') {
    pre.style.display = 'none';
    return;
  }
  pre.textContent = await fetchAiReportMarkdown();
  pre.style.display = 'block';
});

document.getElementById('mon-clear-errors').addEventListener('click', async () => {
  const res = await api('/api/errors/clear', 'POST', {});
  if (res.state) applyState(res.state);
  showToast('Error Log Cleared', 'info');
});

// ── Chat, File Loader, Valkyrie Fork & LoreScript v5.0 Lab Listeners ─────────

async function refreshPantheonAndHeap() {
  try {
    const data = await api('/api/core/pantheon');
    const heapEl = document.getElementById('metric-heap');
    if (heapEl && data.heap) {
      heapEl.textContent = `Heap: ${data.heap.heapUsedMb} / ${data.heap.capMb} MB`;
      heapEl.className = `pill ${data.heap.heapUsedMb > 80 ? 'crimson' : data.heap.heapUsedMb > 60 ? 'gold' : 'safe'}`;
    }
    const refEl = document.getElementById('metric-refinery');
    if (refEl && typeof data.refineryCount === 'number') {
      refEl.textContent = `Refinery: ${data.refineryCount} SFT`;
    }
    const telEl = document.getElementById('metric-telemetry');
    if (telEl && typeof data.mcpTotalCalls === 'number') {
      telEl.textContent = `Telemetry: ${data.mcpTotalCalls} MCP`;
    }
    const grid = document.getElementById('mon-pantheon-grid');
    if (grid && Array.isArray(data.pantheon)) {
      grid.innerHTML = data.pantheon
        .map(
          (p) => {
            const status = p.status || (p.norseName === 'Hlidskjalf' ? 'opt-in' : 'live');
            const statusClass = status === 'opt-in' ? 'cyan' : 'safe';
            return `
          <div class="health-card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="color:var(--gold);">${escapeHtml(p.norseName)}</strong>
              <span class="pill ${statusClass}" style="font-size:9.5px;">${escapeHtml(status)}</span>
            </div>
            <div class="row" style="gap:4px; margin-top:4px; flex-wrap:wrap;">
              <span class="pill" style="font-size:10px;">${escapeHtml(p.technicalName)}</span>
              ${p.asciiAlias ? `<span class="pill gold" style="font-size:9.5px;">alias: ${escapeHtml(p.asciiAlias)}</span>` : ''}
            </div>
            <div class="muted" style="font-size:11px; margin-top:4px;"><em>${escapeHtml(p.meaning)}</em> — ${escapeHtml(p.role)}</div>
          </div>`;
          },
        )
        .join('');
    }
  } catch {
    // non-fatal
  }
}

function appendChatBubble(roleLabel, bodyText, metaHtml = '', extraEl = null) {
  const box = document.getElementById('chat-messages');
  if (!box) return null;
  const el = document.createElement('div');
  const isUser = roleLabel === 'You';
  el.style.cssText = `padding:10px 12px; border-radius:8px; border:1px solid ${isUser ? 'rgba(34,211,238,0.35)' : 'rgba(245,184,65,0.35)'}; background:${isUser ? 'rgba(14,26,38,0.75)' : 'rgba(20,18,12,0.75)'};`;
  el.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
      <strong style="color:${isUser ? 'var(--cyan)' : 'var(--gold)'}; font-size:12px;">${escapeHtml(roleLabel)}</strong>
      ${metaHtml}
    </div>
    <div style="white-space:pre-wrap; font-size:12.5px; line-height:1.45;">${escapeHtml(bodyText)}</div>
  `;
  if (extraEl) el.appendChild(extraEl);
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
  return el;
}

async function loadChatHistory() {
  const box = document.getElementById('chat-messages');
  if (!box) return;
  try {
    const data = await api('/api/chat/history', 'GET');
    box.innerHTML = '';
    lastChatUserMessage = '';
    const turns = Array.isArray(data?.turns) ? data.turns : [];
    for (const turn of turns) {
      if (turn.role === 'user') {
        lastChatUserMessage = turn.text;
        appendChatBubble('You', turn.text);
      } else {
        const meta = CHAT_BACKEND_META[turn.mode] || CHAT_BACKEND_META['odin-plus-ai'] || CHAT_BACKEND_META['odin-direct'];
        const bits = [];
        if (turn.mode) bits.push(escapeHtml(turn.mode));
        if (turn.intent) bits.push(escapeHtml(turn.intent));
        if (Array.isArray(turn.autoLearned) && turn.autoLearned.length > 0) {
          bits.push(`learned: ${escapeHtml(turn.autoLearned.join(', '))}`);
        }
        const badge = bits.length > 0 ? `<span class="pill" style="font-size:10px;">${bits.join(' • ')}</span>` : '';
        appendChatBubble(meta.label, turn.text || '', badge);
      }
    }
  } catch {
    // non-fatal on startup
  }
}

document.getElementById('chat-btn-load-files')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Loading Files...', async () => {
    const input = document.getElementById('chat-file-input');
    const files = Array.from(input?.files ?? []);
    if (files.length === 0) {
      showToast('Select one or more files first', 'info');
      return;
    }
    const payloadFiles = [];
    const textExts = ['.md', '.markdown', '.txt', '.json', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.csv', '.py', '.rs', '.go', '.sql', '.yaml', '.yml', '.toml'];
    for (const f of files) {
      const lower = f.name.toLowerCase();
      const isTextLike = textExts.some((ext) => lower.endsWith(ext));
      if (isTextLike && f.size <= 2 * 1024 * 1024) {
        payloadFiles.push({ name: f.name, text: await f.text() });
      } else {
        const uploaded = await uploadBinaryFile(f);
        payloadFiles.push({ name: f.name, uploadId: uploaded.uploadId });
      }
    }
    const { observer, role } = getObserverParams();
    const deepLmExtract = Boolean(document.getElementById('chat-deep-lm-extract')?.checked);
    switchWorkspace('kmap');
    window.OdinKnowledgeMap?.beginLiveIngest?.({ label: `Loading ${payloadFiles.length} file(s)...` });
    let progressTimer = setInterval(async () => {
      try {
        const pRes = await api('/api/ingest/progress', 'GET');
        if (pRes?.progress?.active) {
          window.OdinKnowledgeMap?.beginLiveIngest?.({ label: `Loading files: ${pRes.progress.cardsAdded}c / ${pRes.progress.linksAdded}l...` });
        }
      } catch {}
    }, 500);
    let res;
    try {
      res = await api('/api/files/load', 'POST', {
        files: payloadFiles,
        observer,
        role,
        deepLmExtract,
        lightweight: true,
        loopbackUrl: loopbackConfig.useLoopback ? loopbackConfig.endpointUrl : '',
        apiFormat: loopbackConfig.apiFormat,
        model: loopbackConfig.modelName,
      });
    } catch (err) {
      window.OdinKnowledgeMap?.endLiveIngest?.({ stopped: true, rolledBack: false });
      throw err;
    } finally {
      clearInterval(progressTimer);
    }
    if (res.state) applyState(res.state);
    else if (res.compactState) applyLightweightIngestSummary(res.compactState);
    window.OdinKnowledgeMap?.endLiveIngest?.({
      completed: !res.stopped,
      stopped: Boolean(res.stopped),
      rolledBack: false,
    });
    refreshPantheonAndHeap();
    const summaryEl = document.getElementById('chat-loaded-files-summary');
    if (summaryEl) {
      summaryEl.innerHTML = (res.loadedFiles ?? [])
        .map((lf) =>
          lf.ok === false
            ? `<div style="color:#fca5a5;">✖ <strong>${escapeHtml(lf.name)}</strong>: ${escapeHtml((lf.errors ?? ['Failed']).join('; '))}</div>`
            : `<div>✔ <strong>${escapeHtml(lf.name)}</strong> <span class="pill gold" style="padding:0 5px; font-size:10px;">${escapeHtml(lf.sig || 'REF')}</span> → <span class="clickable-link" data-chat-open="${escapeHtml(lf.nuid)}">${escapeHtml(lf.nuid)}</span> (${lf.edgesPersisted ?? lf.edgesExtracted} edges, ${lf.entitiesCreated ?? 0} entities, ${lf.factsExtracted} facts, ${lf.tbdKeys?.length ?? 0} TBD)</div>`,
        )
        .join('');
      summaryEl.querySelectorAll('[data-chat-open]').forEach((el) => {
        el.addEventListener('click', () => openCardInWorkbench(el.getAttribute('data-chat-open')));
      });
    }
    showToast(`Processed ${res.loadedFiles?.length ?? 0} file(s)`, 'ok', `Batch ${res.batchId}`);
  }),
);

function openChatTeachDrawer(term = '', contextGloss = '') {
  const drawer = document.getElementById('chat-teach-drawer');
  if (!drawer) return;
  drawer.style.display = 'block';
  const dl = document.getElementById('ygg-hypernym-list');
  if (dl && dl.options.length === 0) {
    api('/api/lexicon?limit=150', 'GET')
      .then((data) => {
        if (dl.options.length === 0 && Array.isArray(data?.synsets)) {
          dl.innerHTML = data.synsets
            .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.lemma)} (${escapeHtml(s.pos)}) — ${escapeHtml(s.gloss.slice(0, 50))}</option>`)
            .join('');
        }
      })
      .catch(() => { });
  }
  const lemEl = document.getElementById('chat-teach-lemma');
  const hypEl = document.getElementById('chat-teach-hypernym');
  const gloEl = document.getElementById('chat-teach-gloss');
  const sigEl = document.getElementById('chat-teach-sig');
  if (lemEl && term) lemEl.value = term;
  if (sigEl && !sigEl.value) sigEl.value = 'AUTO';
  if (hypEl && !hypEl.value.trim()) hypEl.value = 'entity';
  if (gloEl && contextGloss && !gloEl.value.trim()) gloEl.value = contextGloss;
  if (term && gloEl) gloEl.focus();
  else lemEl?.focus();
}

function buildChatMessageExtras(res) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex; flex-direction:column; gap:6px; margin-top:8px;';

  const tel = res.odinTelemetry ?? {};
  const chipsRow = document.createElement('div');
  chipsRow.style.cssText = 'display:flex; flex-wrap:wrap; gap:5px; align-items:center;';

  if (res.toolResult) {
    const toolPill = document.createElement('span');
    toolPill.className = `pill ${res.toolResult.ok === false ? 'warn' : 'gold'}`;
    toolPill.style.fontSize = '10px';
    toolPill.textContent = `Tool: ${res.toolResult.tool}${res.toolResult.mutated ? ' (applied)' : ''}`;
    if (res.toolResult.summary) toolPill.title = res.toolResult.summary;
    chipsRow.appendChild(toolPill);
    if (res.toolResult.cardNuid) {
      const openToolCard = document.createElement('span');
      openToolCard.className = 'pill cyan clickable';
      openToolCard.style.fontSize = '10px';
      openToolCard.textContent = `Open ${res.toolResult.cardNuid}`;
      openToolCard.addEventListener('click', () => openCardInWorkbench(res.toolResult.cardNuid));
      chipsRow.appendChild(openToolCard);
    }
    if (res.toolResult.mutated && res.toolResult.batchId) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'sm warn';
      undoBtn.style.fontSize = '10px';
      undoBtn.textContent = 'Undo Tool Action';
      undoBtn.addEventListener('click', () =>
        withButtonLoading(undoBtn, 'Undoing...', async () => {
          const { observer, role } = getObserverParams();
          const st = await api('/api/undo', 'POST', { batchId: res.toolResult.batchId, observer, role });
          applyState(st, true);
          undoBtn.disabled = true;
          undoBtn.textContent = 'Undone';
          showToast('Tool Batch Undone', 'ok', res.toolResult.batchId);
        }),
      );
      chipsRow.appendChild(undoBtn);
    }
    if (res.toolResult.tool === 'concept_proposals' && (res.toolResult.data?.staged?.length ?? 0) > 0) {
      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'sm';
      applyBtn.style.fontSize = '10px';
      applyBtn.textContent = 'Apply Concepts';
      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'sm warn';
      dismissBtn.style.fontSize = '10px';
      dismissBtn.textContent = 'Dismiss';
      applyBtn.addEventListener('click', () =>
        withButtonLoading(applyBtn, 'Applying...', async () => {
          const { observer, role } = getObserverParams();
          const out = await api('/api/concepts/apply', 'POST', { observer, role });
          applyBtn.disabled = true;
          dismissBtn.disabled = true;
          applyBtn.textContent = out.applied?.length ? `Applied ${out.applied.length}` : 'Nothing applied';
          showToast('Concepts', out.applied?.length ? 'ok' : 'warn', out.applied?.map((a) => a.phrase).join(', ') || 'No proposals could be applied');
        }),
      );
      dismissBtn.addEventListener('click', () =>
        withButtonLoading(dismissBtn, 'Dismissing...', async () => {
          await api('/api/concepts/dismiss', 'POST', {});
          applyBtn.disabled = true;
          dismissBtn.disabled = true;
          dismissBtn.textContent = 'Dismissed';
        }),
      );
      chipsRow.appendChild(applyBtn);
      chipsRow.appendChild(dismissBtn);
    }
    if (
      ['task_create', 'task_status', 'task_step', 'task_control'].includes(res.toolResult.tool) &&
      res.toolResult.data?.task?.nuid
    ) {
      const task = res.toolResult.data.task;
      const stepBtn = document.createElement('button');
      stepBtn.type = 'button';
      stepBtn.className = 'sm teal';
      stepBtn.style.fontSize = '10px';
      stepBtn.textContent = 'Step Task';
      stepBtn.addEventListener('click', () =>
        withButtonLoading(stepBtn, 'Stepping...', async () => {
          const { observer, role } = getObserverParams();
          const out = await api(`/api/tasks/${encodeURIComponent(task.nuid)}/step`, 'POST', {
            observer,
            role,
            loopbackUrl: loopbackConfig.useLoopback ? loopbackConfig.endpointUrl : '',
            model: loopbackConfig.modelName || 'qwen2.5:0.5b',
            apiFormat: loopbackConfig.apiFormat || 'ollama',
          });
          if (out.state) applyState(out.state, true);
          refreshTaskAutonomyBar?.();
          showToast('Task Step', out.ok ? 'ok' : 'warn', out.task?.findingsSummary || out.executedStep || 'Stepped');
        }),
      );
      chipsRow.appendChild(stepBtn);

      if (task.status !== 'completed' && task.status !== 'cancelled') {
        const ctrlAction = task.status === 'paused' ? 'resume' : 'pause';
        const ctrlBtn = document.createElement('button');
        ctrlBtn.type = 'button';
        ctrlBtn.className = 'sm';
        ctrlBtn.style.fontSize = '10px';
        ctrlBtn.textContent = task.status === 'paused' ? 'Resume Task' : 'Pause Task';
        ctrlBtn.addEventListener('click', () =>
          withButtonLoading(ctrlBtn, 'Updating...', async () => {
            const { observer, role } = getObserverParams();
            const out = await api(`/api/tasks/${encodeURIComponent(task.nuid)}/${ctrlAction}`, 'POST', { observer, role });
            if (out.state) applyState(out.state, true);
            refreshTaskAutonomyBar?.();
            ctrlBtn.textContent = out.task?.status === 'paused' ? 'Resume Task' : 'Pause Task';
          }),
        );
        chipsRow.appendChild(ctrlBtn);
      }

      if ((task.stagedLowConf?.length ?? 0) > 0) {
        const apprBtn = document.createElement('button');
        apprBtn.type = 'button';
        apprBtn.className = 'sm gold';
        apprBtn.style.fontSize = '10px';
        apprBtn.textContent = `Approve Low-Conf (${task.stagedLowConf.length})`;
        const dismBtn = document.createElement('button');
        dismBtn.type = 'button';
        dismBtn.className = 'sm warn';
        dismBtn.style.fontSize = '10px';
        dismBtn.textContent = 'Dismiss Staged';
        apprBtn.addEventListener('click', () =>
          withButtonLoading(apprBtn, 'Approving...', async () => {
            const { observer, role } = getObserverParams();
            const out = await api(`/api/tasks/${encodeURIComponent(task.nuid)}/approve`, 'POST', { observer, role });
            if (out.state) applyState(out.state, true);
            apprBtn.disabled = true;
            dismBtn.disabled = true;
            apprBtn.textContent = `Approved (${out.applied ?? 0})`;
            refreshTaskAutonomyBar?.();
          }),
        );
        dismBtn.addEventListener('click', () =>
          withButtonLoading(dismBtn, 'Dismissing...', async () => {
            const { observer, role } = getObserverParams();
            const out = await api(`/api/tasks/${encodeURIComponent(task.nuid)}/dismiss`, 'POST', { observer, role });
            if (out.state) applyState(out.state, true);
            apprBtn.disabled = true;
            dismBtn.disabled = true;
            dismBtn.textContent = 'Dismissed';
            refreshTaskAutonomyBar?.();
          }),
        );
        chipsRow.appendChild(apprBtn);
        chipsRow.appendChild(dismBtn);
      }
    }
  }
  if (Array.isArray(res.curiosityQuestions) && res.curiosityQuestions.length > 0) {
    for (const cq of res.curiosityQuestions.slice(0, 2)) {
      const qBtn = document.createElement('button');
      qBtn.type = 'button';
      qBtn.className = 'sm gold';
      qBtn.style.fontSize = '10px';
      qBtn.title = `${cq.cardTitle}.${cq.fieldLabel}: ${cq.question}`;
      qBtn.textContent = `Ask (${cq.cardTitle}.${cq.fieldLabel}): ${String(cq.question || '').slice(0, 44)}`;
      qBtn.addEventListener('click', () => openCardInWorkbench(cq.cardNuid));
      chipsRow.appendChild(qBtn);
    }
  }
  for (const learned of (res.autoLearnedConcepts ?? [])) {
    const sp = document.createElement('span');
    sp.className = `pill safe${learned.cardNuid ? ' clickable' : ''}`;
    sp.style.fontSize = '10px';
    sp.textContent = `Learned "${learned.term}" [${learned.pos} • is_a: ${learned.hypernym}]`;
    if (learned.definition) sp.title = learned.definition;
    if (learned.cardNuid) {
      sp.addEventListener('click', () => openCardInWorkbench(learned.cardNuid));
    }
    chipsRow.appendChild(sp);
  }
  for (const cc of (res.contextacyCompounds ?? [])) {
    const sp = document.createElement('span');
    sp.className = `pill teal${cc.cardNuid ? ' clickable' : ''}`;
    sp.style.fontSize = '10px';
    sp.textContent = cc.newlyFormed
      ? `CONtextacy: "${cc.phrase}" [${cc.components.join(' + ')} → is_a: ${cc.hypernym}]`
      : `CONtextacy: "${cc.phrase}" [known]`;
    if (cc.definition) sp.title = cc.definition;
    if (cc.cardNuid) {
      sp.addEventListener('click', () => openCardInWorkbench(cc.cardNuid));
    }
    chipsRow.appendChild(sp);
  }
  const failedAutoLearn = (res.autoLearnAttempts ?? []).filter(
    (a) => a.status !== 'learned_and_committed' && a.status !== 'already_known',
  );
  for (const att of failedAutoLearn.slice(0, 3)) {
    const note = document.createElement('span');
    note.className = 'pill warn';
    note.style.fontSize = '10px';
    note.textContent = `Auto-learn "${att.term}": ${att.status}`;
    if (att.errorReason || att.violations?.length) {
      note.title = att.errorReason || att.violations.join('; ');
    }
    chipsRow.appendChild(note);
  }
  for (const ent of (tel.detectedEntities ?? []).slice(0, 6)) {
    const sp = document.createElement('span');
    sp.className = 'pill teal';
    sp.style.fontSize = '10px';
    sp.textContent = `${ent.name} [${ent.sig}]`;
    chipsRow.appendChild(sp);
  }
  for (const h of (res.semanticHits ?? []).slice(0, 4)) {
    const btn = document.createElement('span');
    btn.className = 'pill cyan clickable';
    btn.style.fontSize = '10px';
    btn.textContent = `${h.title} (${h.scoreMilli}/1000)`;
    btn.addEventListener('click', () => openCardInWorkbench(h.nuid));
    chipsRow.appendChild(btn);
  }
  for (const gapWord of (tel.lexicalGaps ?? []).slice(0, 5)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sm gold';
    btn.style.fontSize = '10px';
    btn.textContent = `+ Teach "${gapWord}"`;
    btn.addEventListener('click', () => openChatTeachDrawer(gapWord));
    chipsRow.appendChild(btn);
  }
  if (chipsRow.childNodes.length > 0) wrap.appendChild(chipsRow);

  if (res.odinComparison) {
    const cmp = document.createElement('div');
    cmp.className = 'chat-comparison-box';
    const groundedStr = (res.odinComparison.groundedTermsInLmReply ?? [])
      .map((s) => `${s.lemma} [${s.sig}]`)
      .join(', ') || 'none';
    const unverified = res.odinComparison.unverifiedTermsInLmReply ?? [];
    cmp.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <strong style="color:#6ee7b7;">Odin Direct Comparison &amp; Symbolic Audit</strong>
        <span class="pill safe" style="font-size:10px;">Grounded in LM reply: ${escapeHtml(groundedStr)}</span>
      </div>
      <div style="white-space:pre-wrap; color:#d1fae5; line-height:1.4;">${escapeHtml(res.odinComparison.reply || '')}</div>
    `;
    if (unverified.length > 0) {
      const gapBar = document.createElement('div');
      gapBar.style.cssText = 'display:flex; flex-wrap:wrap; gap:5px; align-items:center; margin-top:6px;';
      const lbl = document.createElement('span');
      lbl.className = 'muted';
      lbl.style.fontSize = '10px';
      lbl.textContent = 'Unverified terms in LM output:';
      gapBar.appendChild(lbl);
      for (const gw of unverified) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sm gold';
        b.style.fontSize = '10px';
        b.textContent = `+ Teach "${gw}"`;
        b.addEventListener('click', () => openChatTeachDrawer(gw));
        gapBar.appendChild(b);
      }
      cmp.appendChild(gapBar);
    }
    wrap.appendChild(cmp);
  }

  if (res.evidencePacket) {
    const pkt = res.evidencePacket;
    const ver = res.answerVerification;
    const pktDet = document.createElement('details');
    pktDet.className = 'chat-telemetry-details evidence-packet-drawer';
    const verLabel = ver?.abstainRecommended
      ? 'Abstained / Grounded Fallback'
      : ver?.ok
        ? 'Citations Verified'
        : 'Grounded Packet';
    pktDet.innerHTML = `
      <summary style="cursor:pointer;">Evidence Packet (${pkt.estimatedTokens ?? 0}/${pkt.tokenBudget ?? 600} tok • ${pkt.facts?.length ?? 0} facts · ${pkt.spans?.length ?? 0} spans · ${escapeHtml(verLabel)})</summary>
      <div style="margin-top:6px; display:flex; flex-direction:column; gap:4px; font-size:11px;">
        ${(pkt.facts ?? []).slice(0, 8).map((f) => `<div><code>${escapeHtml(f.line)}</code></div>`).join('') || '<div class="muted">No graph facts in packet.</div>'}
        ${(pkt.gaps ?? []).length > 0 ? `<div class="muted"><strong>Gaps:</strong> ${escapeHtml(pkt.gaps.join(' | '))}</div>` : ''}
      </div>
    `;
    wrap.appendChild(pktDet);
  }

  const posTags = tel.posTags ?? [];
  const corefs = tel.coreferences ?? [];
  const svos = tel.svoTriples ?? [];
  const yggHits = tel.yggdrasilHits ?? [];
  if (posTags.length > 0 || corefs.length > 0 || svos.length > 0 || yggHits.length > 0) {
    const details = document.createElement('details');
    details.className = 'chat-telemetry-details';
    const summary = document.createElement('summary');
    summary.textContent = `Odin Cognitive Telemetry (${posTags.length} POS tokens · ${yggHits.length} Yggdrasil hits · ${corefs.length} corefs · ${svos.length} SVO triples)`;
    details.appendChild(summary);

    if (posTags.length > 0) {
      const posDiv = document.createElement('div');
      posDiv.style.marginTop = '6px';
      posDiv.innerHTML = posTags
        .map((t) => `<span class="pos-chip ${t.fromYggdrasil ? 'ygg' : ''}" title="${t.fromYggdrasil ? 'Yggdrasil verified POS' : 'Morphological/heuristic POS'}">${escapeHtml(t.text)}/${escapeHtml(t.pos)}</span>`)
        .join('');
      details.appendChild(posDiv);
    }
    if (corefs.length > 0) {
      const corefDiv = document.createElement('div');
      corefDiv.style.marginTop = '6px';
      corefDiv.innerHTML = corefs
        .map((c) => `<div><span class="pill cyan" style="padding:0 5px; font-size:10px;">S${c.sentenceIndex + 1} Coref → ${escapeHtml(c.resolvedEntity)}</span> <span class="muted">${escapeHtml(c.sentencePreview)}</span></div>`)
        .join('');
      details.appendChild(corefDiv);
    }
    if (svos.length > 0) {
      const svoDiv = document.createElement('div');
      svoDiv.style.marginTop = '6px';
      svoDiv.innerHTML = svos
        .map((s) => `<div style="font-family:var(--mono); font-size:10px;">(${escapeHtml(s.subject)}) —[${escapeHtml(s.predicate)}]→ (${escapeHtml(s.object)})</div>`)
        .join('');
      details.appendChild(svoDiv);
    }
    wrap.appendChild(details);
  }

  return wrap.childNodes.length > 0 ? wrap : null;
}

async function sendOdinChatMessage(explicitMessage) {
  if (chatSendInFlight) return;
  const input = document.getElementById('chat-input');
  const message = String(explicitMessage ?? input?.value ?? '').trim();
  if (!message) return;
  chatSendInFlight = true;
  if (!explicitMessage && input) input.value = '';
  lastChatUserMessage = message;
  appendChatBubble('You', message);
  const thinkingEl = appendChatBubble('Odin', 'Thinking...', '<span class="pill cyan" style="font-size:10px;">processing</span>');
  try {
    const { observer, role } = getObserverParams();
    const autoLearn = Boolean(document.getElementById('chat-auto-learn')?.checked);
    const effectiveLoopbackUrl =
      chatBackendMode === 'odin-direct'
        ? ''
        : (loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate');
    const res = await api('/api/chat', 'POST', {
      message,
      backendMode: chatBackendMode,
      useLoopbackModel: chatBackendMode !== 'odin-direct',
      observer,
      role,
      loopbackUrl: effectiveLoopbackUrl,
      apiFormat: loopbackConfig.apiFormat,
      model: loopbackConfig.modelName,
      autoLearn,
    });
    thinkingEl?.remove();
    if (res.state) applyState(res.state);
    const meta = CHAT_BACKEND_META[res.backendMode] || CHAT_BACKEND_META[chatBackendMode] || CHAT_BACKEND_META['odin-plus-ai'];
    const fallbackBadge = res.fallbackReason
      ? ` <span class="pill warn" style="font-size:10px;" title="${escapeHtml(res.fallbackReason)}">Fallback: ${escapeHtml(res.fallbackReason.slice(0, 40))}</span>`
      : '';
    const intentBadge = res.intent ? ` • ${escapeHtml(res.intent)}` : '';
    const badges = `<span class="pill" style="font-size:10px;">${escapeHtml(res.mode)}${intentBadge} • ${res.latencyMs} ms • ${res.heapUsedMb} MB</span>${fallbackBadge}`;
    const extraEl = buildChatMessageExtras(res);
    appendChatBubble(meta.label, res.reply || '(empty reply)', badges, extraEl);
    if (res.manualTeachPrompt?.term) {
      openChatTeachDrawer(res.manualTeachPrompt.term);
    }
    refreshPantheonAndHeap();
  } catch (err) {
    thinkingEl?.remove();
    appendChatBubble(
      'Odin • Error',
      `Failed to send message: ${err instanceof Error ? err.message : String(err)}`,
      '<span class="pill crimson" style="font-size:10px;">request failed</span>',
    );
  } finally {
    chatSendInFlight = false;
  }
}

document.querySelectorAll('[data-chat-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    setChatBackendMode(btn.getAttribute('data-chat-mode'));
  });
});

document.getElementById('chat-btn-toggle-teach')?.addEventListener('click', () => {
  const drawer = document.getElementById('chat-teach-drawer');
  if (!drawer) return;
  if (drawer.style.display === 'none') openChatTeachDrawer();
  else drawer.style.display = 'none';
});

document.getElementById('chat-teach-close')?.addEventListener('click', () => {
  const drawer = document.getElementById('chat-teach-drawer');
  if (drawer) drawer.style.display = 'none';
});

document.getElementById('chat-teach-commit')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Teaching Odin...', async () => {
    const lemma = document.getElementById('chat-teach-lemma')?.value?.trim() || '';
    const pos = document.getElementById('chat-teach-pos')?.value || 'NOUN';
    const sig = document.getElementById('chat-teach-sig')?.value || 'AUTO';
    const hypernymId = document.getElementById('chat-teach-hypernym')?.value?.trim() || 'entity';
    const gloss = document.getElementById('chat-teach-gloss')?.value?.trim() || '';
    const meronymParts = document.getElementById('chat-teach-parts')?.value || '';
    if (!lemma || !gloss) {
      showToast('Word and Definition Required', 'info', 'Enter both a lemma and its factual definition.');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/lexicon/commit', 'POST', {
      lemma,
      pos,
      sig,
      hypernymId,
      gloss,
      meronymParts,
      materializeCard: true,
      overwrite: false,
      observer,
      role,
    });
    if (res.state) applyState(res.state, true);
    refreshPantheonAndHeap();
    if (activeWorkspace === 'yggdrasil' && activeYggSub === 'lexicon') await loadLexiconList();

    const extra = document.createElement('div');
    extra.style.cssText = 'display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;';
    if (res.cardNuid) {
      const openBtn = document.createElement('span');
      openBtn.className = 'pill cyan clickable';
      openBtn.style.fontSize = '10px';
      openBtn.textContent = `Open ${res.cardNuid} in Workbench`;
      openBtn.addEventListener('click', () => openCardInWorkbench(res.cardNuid));
      extra.appendChild(openBtn);
    }
    if (lastChatUserMessage) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'sm emerald';
      retryBtn.style.fontSize = '10px';
      retryBtn.textContent = 'Re-run last message with Odin →';
      retryBtn.addEventListener('click', () => sendOdinChatMessage(lastChatUserMessage));
      extra.appendChild(retryBtn);
    }
    appendChatBubble(
      'Odin • Concept Learned',
      `Committed ${res.conceptId} (${res.synset?.pos ?? pos} • SIG=${res.synset?.sig ?? sig}, is_a=${res.synset?.hypernymId ?? hypernymId})\nGloss: ${gloss}`,
      '<span class="pill safe" style="font-size:10px;">direct-teach • 0 LM calls</span>',
      extra,
    );
    document.getElementById('chat-teach-lemma').value = '';
    document.getElementById('chat-teach-gloss').value = '';
    document.getElementById('chat-teach-parts').value = '';
    const drawer = document.getElementById('chat-teach-drawer');
    if (drawer) drawer.style.display = 'none';
    showToast('Taught Odin Directly', 'ok', `${res.conceptId} [${res.synset?.sig ?? sig}]`);
  }),
);

document.getElementById('chat-teach-ask-lm')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Asking Local AI...', async () => {
    const term = document.getElementById('chat-teach-lemma')?.value?.trim() || '';
    if (!term) {
      showToast('Enter a word first', 'info');
      return;
    }
    const glossHint = document.getElementById('chat-teach-gloss')?.value?.trim() || '';
    const res = await api('/api/learn-concept', 'POST', {
      term,
      contextProse: glossHint || lastChatUserMessage || undefined,
      forceRefresh: true,
      loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
      apiFormat: loopbackConfig.apiFormat,
      model: loopbackConfig.modelName,
      materializeCard: true,
    });
    const lr = res.learned ?? {};
    if (res.state) applyState(res.state, lr.status === 'learned_and_committed');
    refreshPantheonAndHeap();
    appendChatBubble(
      'Odin + AI • Concept Learning',
      lr.status === 'learned_and_committed'
        ? `Learned ${res.conceptId} (${res.synset?.pos ?? 'NOUN'} • SIG=${res.synset?.sig ?? lr.sig ?? 'CPT'}, is_a=${res.synset?.hypernymId ?? lr.hypernym}): ${lr.definition}`
        : `Learning status for "${term}": ${lr.status} (${lr.errorReason || (lr.violations ?? []).join('; ') || 'failed'})`,
      `<span class="pill cyan" style="font-size:10px;">${escapeHtml(lr.mode || 'loopback')}</span>`,
    );
    if (lr.status === 'learned_and_committed') {
      const drawer = document.getElementById('chat-teach-drawer');
      if (drawer) drawer.style.display = 'none';
    }
    showToast(`LM Teach "${term}": ${lr.status}`, lr.status === 'learned_and_committed' ? 'ok' : 'warn');
  }),
);

document.getElementById('chat-btn-send')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Thinking...', () => sendOdinChatMessage()),
);
document.getElementById('chat-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    document.getElementById('chat-btn-send')?.click();
  }
});
document.getElementById('chat-btn-clear')?.addEventListener('click', async () => {
  const box = document.getElementById('chat-messages');
  if (box) box.innerHTML = '';
  lastChatUserMessage = '';
  try {
    await api('/api/chat/clear', 'POST', {});
  } catch {
    // non-fatal
  }
});

document.getElementById('fork-focal-select')?.addEventListener('change', () => {
  const forbEl = document.getElementById('fork-forbidden-input');
  if (forbEl) forbEl.dataset.userEdited = '0';
  if (appState) autoPopulateForkForbidden(appState);
});
document.getElementById('fork-forbidden-input')?.addEventListener('input', (e) => {
  e.target.dataset.userEdited = '1';
});

document.getElementById('chat-btn-valkyrie-fork')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Valkyrie Fork...', async () => {
    const { observer, role } = getObserverParams();
    const focalNuid = document.getElementById('fork-focal-select')?.value || undefined;
    const goalSummary = document.getElementById('fork-goal-input')?.value?.trim() || undefined;
    const forbiddenFields = document.getElementById('fork-forbidden-input')?.value || '';
    const writesRaw = document.getElementById('fork-writes-input')?.value || '';
    const proposedWrites = {};
    for (const line of writesRaw.split(/\r?\n/)) {
      const m = /^([^=:]+?)\s*[=:]\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      const k = m[1].trim();
      const vRaw = m[2].trim();
      if (vRaw === 'true') proposedWrites[k] = true;
      else if (vRaw === 'false') proposedWrites[k] = false;
      else if (/^-?\d+(\.\d+)?$/.test(vRaw)) proposedWrites[k] = Number(vRaw);
      else proposedWrites[k] = vRaw;
    }

    const res = await api('/api/valkyrie/fork', 'POST', {
      observer,
      role,
      focalNuid,
      goalSummary,
      forbiddenFields,
      proposedWrites,
    });
    if (res.state) applyState(res.state, true);
    refreshPantheonAndHeap();
    const out = document.getElementById('chat-fork-output');
    if (out) {
      out.style.display = 'block';
      out.textContent = JSON.stringify(res.fork, null, 2);
    }
    showToast(
      `Valkyrie Fork: ${res.fork.verdict}`,
      res.fork.verdict === 'passed' ? 'ok' : 'info',
      `${res.fork.roundsExecuted} round(s) • pivots=${res.fork.finalHoldover.pivotsTaken} • ${res.fork.terminalReinforcement}`,
    );
  }),
);

document.getElementById('gauntlet-btn-run')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Gauntlet...', async () => {
    const payload = {
      suite: document.getElementById('gauntlet-suite')?.value || 'zebralogic',
      limit: Number(document.getElementById('gauntlet-limit')?.value || 2),
      loopbackUrl: loopbackConfig.useLoopback ? loopbackConfig.endpointUrl : '',
      model: loopbackConfig.modelName || 'qwen2.5:0.5b',
      atomic: Boolean(document.getElementById('gauntlet-atomic')?.checked),
      compareBaseline: Boolean(document.getElementById('gauntlet-baseline')?.checked),
      cognitiveLoop: Boolean(document.getElementById('gauntlet-loop')?.checked),
      showWork: Boolean(document.getElementById('gauntlet-work')?.checked),
    };
    const res = await api('/api/gauntlet/run', 'POST', payload);
    const pane = document.getElementById('gw-results-pane');
    if (pane) {
      pane.innerHTML = `
        <div class="panel-card">
          <div class="panel-header">
            <span class="panel-title">Manual Gauntlet Output — ${escapeHtml(res.suite)} (limit ${res.limit})</span>
            <span class="pill ${res.ok ? 'safe' : 'crimson'}">${res.ok ? 'COMPLETED' : 'FAILED'} • ${res.durationMs} ms</span>
          </div>
          <pre class="code telemetry-block" style="max-height:560px; overflow:auto; font-size:11.5px;">${escapeHtml(res.rawOutput)}</pre>
        </div>
      `;
    }
    refreshPantheonAndHeap();
    showToast('Manual Gauntlet Finished', res.ok ? 'ok' : 'error', `${res.suite} in ${res.durationMs} ms`);
  }),
);

async function runMonitorVerificationTarget(btn, target, loadingLabel) {
  return withButtonLoading(btn, loadingLabel, async () => {
    const res = await api('/api/diagnostics/run-tests', 'POST', { target });
    const out = document.getElementById('mon-test-runner-output');
    if (out) {
      const rows = (res.tests ?? [])
        .map(
          (t) =>
            `<div style="font-size:12px; color:${t.ok ? '#6ee7b7' : '#fca5a5'};">${t.ok ? '✔' : '✖'} ${escapeHtml(t.label)}</div>`,
        )
        .join('');
      out.innerHTML = `
        <div class="pill ${res.ok ? 'safe' : 'crimson'}" style="align-self:flex-start;">
          ${escapeHtml(target.toUpperCase())}: ${res.ok ? 'PASS' : 'FAIL'} (${res.passed} pass / ${res.failed} fail • ${res.durationMs} ms)
        </div>
        ${rows || `<pre class="code telemetry-block" style="max-height:220px; overflow:auto;">${escapeHtml(res.rawOutput)}</pre>`}
      `;
    }
    refreshPantheonAndHeap();
    showToast(`${target} verification ${res.ok ? 'passed' : 'failed'}`, res.ok ? 'ok' : 'error', `${res.durationMs} ms`);
  });
}

document.getElementById('mon-run-purity')?.addEventListener('click', (e) =>
  runMonitorVerificationTarget(e.currentTarget, 'purity', 'Checking Purity...'),
);
document.getElementById('mon-run-core-tests')?.addEventListener('click', (e) =>
  runMonitorVerificationTarget(e.currentTarget, 'core', 'Running Core Tests...'),
);
document.getElementById('mon-run-phase7-tests')?.addEventListener('click', (e) =>
  runMonitorVerificationTarget(e.currentTarget, 'phase7', 'Running Phase 7 Tests...'),
);
document.getElementById('mon-run-odin-tests')?.addEventListener('click', (e) =>
  runMonitorVerificationTarget(e.currentTarget, 'odin', 'Running Odin Suite...'),
);

let activeTelemetryFilter = 'all';
let lastTelemetrySnapshot = null;

async function refreshLiveTelemetry(filterOverride) {
  if (filterOverride) activeTelemetryFilter = filterOverride;
  const body = document.getElementById('mon-telemetry-body');
  if (!body) return;
  try {
    const data = await api(`/api/telemetry/live?filter=${encodeURIComponent(activeTelemetryFilter)}`);
    lastTelemetrySnapshot = data;
    const k = data.kpis ?? {};
    const telPill = document.getElementById('metric-telemetry');
    if (telPill) {
      telPill.textContent = `Telemetry: ${k.mcpTotalCalls ?? 0} MCP`;
    }
    const lidTotal = (k.mcpLidContextCalls ?? 0) + (k.mcpOpenBoxCalls ?? 0);
    const lidPct = lidTotal > 0 ? Math.round(((k.mcpLidContextCalls ?? 0) / lidTotal) * 100) : 100;
    const rows = (data.events ?? []).slice(0, 35).map((ev) => {
      const badgeCls = ev.source === 'mcp' ? 'cyan' : (ev.source === 'lm' ? 'gold' : (ev.source === 'errors' ? 'crimson' : 'safe'));
      return `
        <div class="check-row" style="align-items:flex-start;">
          <div style="min-width:0; flex:1;">
            <div style="font-size:11.5px; display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <span class="pill ${badgeCls}" style="font-size:9.5px;">${escapeHtml(ev.source.toUpperCase())}</span>
              <strong>${escapeHtml(ev.system)}</strong>
              <span class="muted">${escapeHtml(ev.stage)}</span>
            </div>
            <div class="muted" style="font-size:11px; word-break:break-word; margin-top:2px;">${escapeHtml(ev.summary)}</div>
          </div>
          <span class="muted" style="font-family:var(--mono); font-size:10px; white-space:nowrap;">${escapeHtml(String(ev.timestamp ?? '').slice(11, 19))}</span>
        </div>`;
    }).join('');
    body.innerHTML = `
      <div class="health-grid">
        <div class="health-card"><div class="telemetry-title"><span>MCP Tool Calls</span><span>${k.mcpErrorCalls ?? 0} err</span></div><div class="health-value">${k.mcpTotalCalls ?? 0}</div><div class="muted">Real @workspace/mcp calls</div></div>
        <div class="health-card"><div class="telemetry-title"><span>Box &amp; Lid Discipline</span><span>${lidPct}% Lid-first</span></div><div class="health-value">${k.mcpLidContextCalls ?? 0} / ${k.mcpOpenBoxCalls ?? 0}</div><div class="muted">Lid+Context vs raw Box opens</div></div>
        <div class="health-card"><div class="telemetry-title"><span>LM Transducer Calls</span><span>Logged</span></div><div class="health-value">${k.lmTotalCalls ?? 0}</div><div class="muted">Sleep events: ${k.sleepEventsCount ?? 0}</div></div>
        <div class="health-card"><div class="telemetry-title"><span>Errors / Warnings</span><span>Live</span></div><div class="health-value" style="color:${(k.errorCount ?? 0) > 0 ? '#fca5a5' : '#6ee7b7'};">${k.errorCount ?? 0} / ${k.warnCount ?? 0}</div><div class="muted">Trace ring: ${k.pipelineTraceCount ?? 0}</div></div>
      </div>
      <div style="display:flex; flex-direction:column; gap:5px; max-height:260px; overflow-y:auto;">
        ${rows || '<div class="muted" style="font-size:11.5px;">No events match this filter yet. Run <strong>Test Live MCP (/mcp)</strong> or interact with Odin to record live telemetry.</div>'}
      </div>`;
  } catch (err) {
    body.innerHTML = `<div class="muted" style="font-size:11.5px;">Failed to load live telemetry: ${escapeHtml(err?.message || err)}</div>`;
  }
}

async function refreshRomAndMcpCard(extraHtml = '') {
  const body = document.getElementById('mon-rom-mcp-body');
  if (!body) return;
  try {
    const [mcp, rom] = await Promise.all([api('/api/mcp/status'), api('/api/rom/status')]);
    const valEl = document.getElementById('mon-health-mcp-value');
    const subEl = document.getElementById('mon-health-mcp-sub');
    if (valEl) valEl.textContent = `${mcp.stats?.totalCalls ?? 0} Calls`;
    if (subEl) subEl.textContent = `${mcp.activeSessions ?? 0} active session(s) • profile=${mcp.profile}`;
    const snippet = JSON.stringify(mcp.configSnippet ?? { mcpServers: { odin: { url: 'http://127.0.0.1:3100/mcp' } } }, null, 2);
    body.dataset.mcpSnippet = snippet;
    body.innerHTML = `
      <div class="health-grid">
        <div class="health-card"><div class="telemetry-title"><span>MCP Endpoint</span><span>${escapeHtml(mcp.profile || 'lite')}</span></div><div class="health-value">${escapeHtml(mcp.endpoint || '/mcp')}</div><div class="muted">Sessions: ${mcp.activeSessions ?? 0}/${mcp.maxSessions ?? 32} • Tools: ${mcp.availableToolCount ?? 11}</div></div>
        <div class="health-card"><div class="telemetry-title"><span>ROM Mode</span><span>${escapeHtml(rom.romMode || 'ram')}</span></div><div class="health-value">${rom.mounted ? 'ROM+WAL' : 'Session RAM'}</div><div class="muted">Shards: ${(rom.openedShards ?? []).join(', ') || 'none'} • Beacons: ${rom.beaconCount ?? 0} • Heat: ${rom.meanHeatMilli ?? 0}</div></div>
      </div>
      <details>
        <summary style="cursor:pointer; font-size:11.5px;">Client MCP Config (Cursor / Claude / VS Code)</summary>
        <pre class="code telemetry-block" style="margin-top:6px;">${escapeHtml(snippet)}</pre>
      </details>
      ${extraHtml}`;
  } catch (err) {
    body.innerHTML = `<div class="muted" style="font-size:11.5px;">Unable to read MCP/ROM status: ${escapeHtml(err?.message || err)}</div>`;
  }
}

document.getElementById('mon-tel-refresh')?.addEventListener('click', () => refreshLiveTelemetry());
document.getElementById('mon-tel-copy')?.addEventListener('click', async () => {
  const md = [
    '# Odin Live Telemetry Report',
    '```json',
    JSON.stringify(lastTelemetrySnapshot ?? {}, null, 2),
    '```',
  ].join('\n');
  const ok = await copyToClipboard(md);
  showToast(ok ? 'Copied Telemetry Report' : 'Copy Failed', ok ? 'ok' : 'error');
});
document.querySelectorAll('#mon-tel-filters [data-tel-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#mon-tel-filters [data-tel-filter]').forEach((b) => b.classList.remove('primary'));
    btn.classList.add('primary');
    refreshLiveTelemetry(btn.getAttribute('data-tel-filter') || 'all');
  });
});

document.getElementById('mon-copy-mcp-config')?.addEventListener('click', async () => {
  const body = document.getElementById('mon-rom-mcp-body');
  const snippet = body?.dataset?.mcpSnippet || JSON.stringify({ mcpServers: { odin: { url: 'http://127.0.0.1:3100/mcp' } } }, null, 2);
  const ok = await copyToClipboard(snippet);
  showToast(ok ? 'Copied MCP Config' : 'Copy Failed', ok ? 'ok' : 'error');
});

document.getElementById('mon-run-mcp-selftest')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Testing /mcp...', async () => {
    const res = await api('/api/mcp/selftest', 'POST', {});
    const rows = (res.checks ?? []).map((c) => `
      <div class="check-row">
        <div><strong>${c.ok ? '<span class="badge-ok">PASS</span>' : '<span class="badge-fail">FAIL</span>'} ${escapeHtml(c.name)}</strong> <span class="muted">${escapeHtml(c.detail)}</span></div>
        <span class="pill" style="font-size:10px;">${c.durationMs} ms</span>
      </div>`).join('');
    await refreshRomAndMcpCard(`<div class="pill ${res.ok ? 'safe' : 'crimson'}" style="align-self:flex-start;">Live MCP Self-Test: ${res.ok ? 'PASS' : 'FAIL'} (${res.durationMs} ms • ${res.visibleTools?.length ?? 0} visible tools)</div>${rows}`);
    await refreshLiveTelemetry();
    showToast(`Live MCP Self-Test ${res.ok ? 'Passed' : 'Failed'}`, res.ok ? 'ok' : 'error', `${res.checks?.length ?? 0} JSON-RPC checks`);
  }),
);

document.getElementById('mon-run-snapshot-diff')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Comparing...', async () => {
    const res = await api('/api/vault/snapshot-diff', 'POST', {});
    const d = res.diff ?? {};
    const html = `<div class="check-row"><div><strong>SHA-256 Snapshot Diff:</strong> ${d.equal ? '<span class="badge-ok">IDENTICAL</span>' : '<span class="pill warn">CHANGED</span>'} — shards modified=${d.shards?.modified?.length ?? 0}, deltas modified=${d.deltaEntries?.modified?.length ?? 0}</div><span class="pill" style="font-size:10px;">${escapeHtml(String(res.afterHash ?? '').slice(0, 12))}</span></div>`;
    await refreshRomAndMcpCard(html);
  }),
);

document.getElementById('mon-run-doctor')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Doctor...', async () => {
    const res = await api('/api/doctor');
    const r = res.report ?? {};
    const out = document.getElementById('mon-doctor-proof-body');
    if (out) {
      out.innerHTML = `
        <div class="pill ${r.ok ? 'safe' : 'crimson'}" style="align-self:flex-start;">odin doctor: ${r.ok ? 'HEALTHY' : 'ISSUE'} • ${r.heapUsedMb}/${r.heapLimitMb} MB (${r.heapHeadroomMb} MB headroom)</div>
        ${(r.checks ?? []).map((c) => `<div class="check-row"><div><strong>${c.ok ? '<span class="badge-ok">PASS</span>' : '<span class="badge-fail">FAIL</span>'} ${escapeHtml(c.id)}</strong><div class="muted" style="font-size:11px;">${escapeHtml(c.detail)}</div></div></div>`).join('')}`;
    }
    showToast(`odin doctor: ${r.ok ? 'HEALTHY' : 'ISSUE'}`, r.ok ? 'ok' : 'error', `${r.heapHeadroomMb} MB free`);
  }),
);

document.getElementById('mon-run-phase7-probe')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Probing Organs...', async () => {
    const res = await api('/api/organs/phase7-probe');
    const p = res.probe ?? {};
    const out = document.getElementById('mon-doctor-proof-body');
    if (out) {
      out.innerHTML = `
        <div class="pill ${p.ok ? 'safe' : 'crimson'}" style="align-self:flex-start;">Phase 7 Organ Probe: ${p.ok ? 'ALL PASS' : 'CHECK'}</div>
        <div class="check-row"><div><strong>Forseti</strong> CMI Dedup</div><span class="${p.cmiSuppressedDuplicate ? 'badge-ok' : 'badge-fail'}">${p.cmiSuppressedDuplicate ? 'PASS' : 'FAIL'}</span></div>
        <div class="check-row"><div><strong>Bifröst</strong> Optics TIR Echo Detection</div><span class="${p.tirDetected ? 'badge-ok' : 'badge-fail'}">${p.tirDetected ? 'PASS' : 'FAIL'}</span></div>
        <div class="check-row"><div><strong>Sköll &amp; Hati</strong> SIS Brake Halt</div><span class="${p.sisBrakeHalted ? 'badge-ok' : 'badge-fail'}">${p.sisBrakeHalted ? 'PASS' : 'FAIL'}</span></div>
        <div class="check-row"><div><strong>Niflheim</strong> Echo State Relevance Cooling</div><span class="${p.coolingReducedHeat ? 'badge-ok' : 'badge-fail'}">${p.coolingReducedHeat ? 'PASS' : 'FAIL'}</span></div>`;
    }
  }),
);

document.getElementById('mon-run-proof-demo')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Proof Demo...', async () => {
    const res = await api('/api/proof-demo/run', 'POST', {});
    const s = res.scorecard ?? {};
    const out = document.getElementById('mon-doctor-proof-body');
    if (out) {
      out.innerHTML = `
        <div class="pill ${s.odinPassed === s.totalCapabilities ? 'safe' : 'warn'}" style="align-self:flex-start;">Proof Demo: ${s.odinPassed}/${s.totalCapabilities} Passed • ${s.tokenReductionPct}% token reduction • ${s.heapUsedMb}/${s.heapLimitMb} MB</div>
        ${(s.capabilities ?? []).map((c) => `<div class="check-row"><div><strong>${c.odinPassed ? '<span class="badge-ok">PASS</span>' : '<span class="badge-fail">FAIL</span>'} ${escapeHtml(c.label)}</strong><div class="muted" style="font-size:11px;">${escapeHtml(c.detail)}</div></div><span class="pill" style="font-size:10px;">-${c.tokenReductionPct}% tok</span></div>`).join('')}`;
    }
    refreshLiveTelemetry();
  }),
);

// LoreScript v5.0 Thinking Tree & Skill Lab listeners
document.getElementById('ls-preset-tree')?.addEventListener('click', () => {
  const el = document.getElementById('ls-lab-input');
  if (!el) return;
  el.value = [
    '---',
    'lorescript: "5.0"',
    'world: ODIN',
    '---',
    '$Confidence = [850]',
    '[[Odin Core]] >>causal:executes>> [[Analyze Topic Skill]]',
    '@ACT:gather_context "Gather Context" {',
    '  domain: cognitive',
    '  cost: 1',
    '  eff: set context_gathered = true',
    '}',
    '@ACT:synthesize_finding "Synthesize Finding" {',
    '  domain: cognitive',
    '  cost: 1',
    '  pre: context_gathered == true',
    '  eff: set goal_complete = true',
    '}',
    '@TASK:analyze_topic "Analyze Topic" {',
    '  domain: cognitive',
    '}',
    '@METHOD:m_analyze {',
    '  task: analyze_topic',
    '  priority: 10',
    '  subtasks: [gather_context, synthesize_finding]',
    '}',
  ].join('\n');
});

document.getElementById('ls-preset-concept')?.addEventListener('click', () => {
  const el = document.getElementById('ls-lab-input');
  if (!el) return;
  el.value = [
    '---',
    'lorescript: "5.0"',
    '---',
    '@CONCEPT:pomegranate {',
    '  pos: noun',
    '  sig: FLO',
    '  hypernym: plant',
    '  gloss: "A ruby-seeded botanical fruit added directly to Yggdrasil via LoreScript v5.0."',
    '  meronyms: [rind, aril, seed]',
    '}',
    '[[pomegranate]] >>compositional:has_part>> [[aril]]',
    '@QUERY:recall(query: "plant", topK: 3)',
  ].join('\n');
});

document.getElementById('ls-preset-fork')?.addEventListener('click', () => {
  const el = document.getElementById('ls-lab-input');
  if (!el) return;
  const targetFocal =
    document.getElementById('fork-focal-select')?.value ||
    appState?.scenario?.focalNuid ||
    'ODIN-RUNE-ROOT-FE-SYD';
  el.value = [
    '---',
    'lorescript: "5.0"',
    '---',
    `@FORK:vault_audit "Verify ${targetFocal} safely" {`,
    `  focal: "${targetFocal}"`,
    `  scope: "${targetFocal}"`,
    '  goal: "Verify target invariants without exposing restricted fields"',
    '  max_rounds: 3',
    '  forbidden: [secret_key]',
    '  valkyries: [skuld, eir, sigrun]',
    '  auto_merge: true',
    '}',
  ].join('\n');
});

document.getElementById('ls-preset-v51')?.addEventListener('click', () => {
  const el = document.getElementById('ls-lab-input');
  if (!el) return;
  el.value = [
    '---',
    'lorescript: "5.1"',
    '---',
    '$MaxWantShare = [300]',
    '$FitCap = [200]',
    '$Confidence = [900]',
    '$ConfidenceRoot = {isqrt($Confidence * 1000)}',
    '[[Odin Core]] >>epistemic:verifies>> [[Promise Book Guard]]',
    '@ACT:inspect_gap "Inspect Gap Safely" {',
    '  cost: 1',
    '  ease: curiosity 250',
    '  preconditions: [vault_ready]',
    '  effects: [gap_reviewed]',
    '}',
  ].join('\n');
});

document.getElementById('ls-lab-run')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Compiling...', async () => {
    const source = document.getElementById('ls-lab-input')?.value?.trim() || '';
    if (!source) {
      showToast('Enter or choose a LoreScript v5.0 snippet first', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const saveAsSkill = Boolean(document.getElementById('ls-save-skill')?.checked);
    const skillTitle = document.getElementById('ls-skill-title')?.value?.trim() || undefined;
    const res = await api('/api/lorescript/run', 'POST', { source, saveAsSkill, skillTitle, observer, role, apply: true });
    if (res.state) applyState(res.state, true);
    refreshPantheonAndHeap();

    const linksBox = document.getElementById('ls-lab-links');
    if (linksBox) {
      const created = [...(res.createdCardNuids ?? [])];
      if (res.savedSkillNuid && !created.includes(res.savedSkillNuid)) created.unshift(res.savedSkillNuid);
      linksBox.innerHTML = created
        .map((nuid) => `<span class="pill cyan clickable" data-ls-open="${escapeHtml(nuid)}">${escapeHtml(nuid)}</span>`)
        .join('');
      linksBox.querySelectorAll('[data-ls-open]').forEach((el) => {
        el.addEventListener('click', () => openCardInWorkbench(el.getAttribute('data-ls-open')));
      });
    }

    const out = document.getElementById('ls-lab-output');
    if (out) {
      out.style.display = 'block';
      out.textContent = JSON.stringify(
        {
          ok: res.ok,
          version: res.version,
          conceptsCommitted: res.conceptsCommitted?.map((c) => c.conceptId),
          persistedEdges: res.persistedEdges,
          createdCardNuids: res.createdCardNuids,
          htnPlan: res.htnPlan?.ok ? res.htnPlan.plan?.steps : res.htnPlan?.reason,
          recallResults: res.recallResults,
          forkResults: res.forkResults,
          savedSkillNuid: res.savedSkillNuid,
          actionsCompiled: res.actionsCompiled,
          ruleset: res.ruleset,
          diagnosticsCount: res.diagnostics?.length ?? 0,
        },
        null,
        2,
      );
    }
    showToast(
      `LoreScript v${res.version} executed`,
      res.ok ? 'ok' : 'error',
      `concepts=${res.conceptsCommitted?.length ?? 0}, edges=${res.persistedEdges ?? 0}, refinery=${res.refineryCount ?? 0}`,
    );
  }),
);

// ── Odin Whispers & Paced Auto-Learner Controller ────────────────────────────
let whisperPollTimer = null;

function stopWhisperPolling() {
  if (whisperPollTimer) {
    clearInterval(whisperPollTimer);
    whisperPollTimer = null;
  }
}

function ensureWhisperPollingIfRunning(runner) {
  if (runner?.running) {
    if (!whisperPollTimer) {
      whisperPollTimer = setInterval(async () => {
        try {
          const data = await api('/api/whispers', 'GET');
          if (activeWorkspace === 'yggdrasil' && activeYggSub === 'whispers') {
            renderWhispersPane(data);
          }
          if (!data.runner?.running) {
            stopWhisperPolling();
            const st = await api('/api/state', 'GET');
            applyState(st, false);
          }
        } catch {
          stopWhisperPolling();
        }
      }, 2500);
    }
  } else {
    stopWhisperPolling();
  }
}

async function loadWhispersPane() {
  try {
    const [whData, sleepData] = await Promise.all([
      api('/api/whispers', 'GET'),
      api('/api/sleep-cycle/status', 'GET').catch(() => null),
    ]);
    renderWhispersPane(whData);
    if (sleepData?.reconcile) renderReconciliationPane(sleepData.reconcile);
    if (sleepData?.status) renderSleepCyclePane(sleepData.status);
  } catch (err) {
    showToast('Failed to Load Whispers', 'error', err.message);
  }
}

function renderYmirWhisperStrip(st) {
  const stripEl = document.getElementById('wh-ymir-strip');
  if (!stripEl) return;
  const ymir = st?.cognitiveOrgans?.ymir ?? ymirPanelCache.state?.snapshot ?? null;
  if (!ymir) {
    stripEl.innerHTML = '<div class="muted" style="font-size:11px;">Ymir Organ dual-queue ready.</div>';
    return;
  }
  const cal = ymir.calibration ?? {};
  const pend = ymir.overlayCounts?.pending ?? 0;
  stripEl.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
      <div class="row" style="gap:6px; align-items:center; flex-wrap:wrap;">
        <span class="panel-title">Ymir Dual-Queue &amp; Autonomy</span>
        <span class="pill violet" style="font-size:10px;">Mood: ${escapeHtml(ymir.mood ?? 'Idle')}</span>
        <span class="pill cyan" style="font-size:10px;">Mode: ${escapeHtml(ymir.mode ?? 'propose_only')}</span>
        <span class="pill gold" style="font-size:10px;">Overlay Pending: ${pend} • Budget: ${ymir.proposalsUsed ?? 0}/${ymir.proposalBudget ?? 3}</span>
        <span class="pill" style="font-size:10px;">ECE Gap Drive: ${cal.gapDriveMilli ?? 0}m</span>
      </div>
      <div class="row" style="gap:6px; flex-wrap:wrap;">
        <button type="button" class="sm ${ymir.mode === 'propose_only' ? 'cyan' : ''}" id="wh-ymir-propose-btn">Propose Only</button>
        <button type="button" class="sm ${ymir.mode === 'auto' ? 'emerald' : ''}" id="wh-ymir-auto-btn">Auto</button>
        <button type="button" class="sm violet" id="wh-ymir-open-btn">Open Ymir Inspector →</button>
      </div>
    </div>
  `;
  document.getElementById('wh-ymir-propose-btn')?.addEventListener('click', async () => {
    await api('/api/ymir/mode', 'POST', { mode: 'propose_only' });
    applyState(await api('/api/state'));
    loadWhispersPane();
  });
  document.getElementById('wh-ymir-auto-btn')?.addEventListener('click', async () => {
    await api('/api/ymir/mode', 'POST', { mode: 'auto' });
    applyState(await api('/api/state'));
    loadWhispersPane();
  });
  document.getElementById('wh-ymir-open-btn')?.addEventListener('click', () => {
    switchWorkspace('brain');
    focusBrainOrganTab('ymir', 'ymir');
  });
}

function renderWhispersPane(data) {
  if (appState) renderYmirWhisperStrip(appState);
  const whispers = data?.whispers ?? [];
  const runner = data?.runner ?? {};
  const gq = runner.groupedQueue ?? null;
  const lmMutex = runner.lmMutex ?? null;
  ensureWhisperPollingIfRunning(runner);
  if (gq && lastSleepStatus) {
    lastSleepStatus.whisperQueue = {
      ...(lastSleepStatus.whisperQueue ?? {}),
      queuedCount: gq.queuedCount,
      stagedCount: gq.stagedCount,
      deferredCount: gq.deferredCount,
      nextWhisper: gq.mainQueuePreview?.[0] ?? null,
    };
    renderSleepCyclePane(lastSleepStatus);
  }

  const cntEl = document.getElementById('wh-active-count');
  if (cntEl) {
    const qCnt = gq?.queuedCount ?? whispers.length;
    const stCnt = runner.stagedCount ?? gq?.stagedCount ?? 0;
    const defCnt = gq?.deferredCount ?? 0;
    cntEl.textContent = `${whispers.length} total (${qCnt} queued · ${stCnt} staged${defCnt > 0 ? ` · ${defCnt} deferred` : ''})`;
  }

  const mutexPill = document.getElementById('wh-lm-mutex-pill');
  if (mutexPill) {
    if (lmMutex?.inFlight) {
      mutexPill.textContent = `LM Lock: Busy (${lmMutex.activeLabel || lmMutex.activeSource || '1 active'}${lmMutex.queueDepth > 0 ? ` • ${lmMutex.queueDepth} waiting` : ''})`;
      mutexPill.className = 'pill cyan';
    } else {
      mutexPill.textContent = `LM Lock: Idle (single-flight${lmMutex?.totalCompleted ? ` • ${lmMutex.totalCompleted} done` : ''})`;
      mutexPill.className = 'pill safe';
    }
  }

  const resetDefBtn = document.getElementById('wh-btn-reset-deferred');
  if (resetDefBtn) {
    const defCnt = gq?.deferredCount ?? 0;
    resetDefBtn.style.display = defCnt > 0 ? 'inline-flex' : 'none';
    resetDefBtn.textContent = `Re-Queue Deferred (${defCnt})`;
  }

  const statusPill = document.getElementById('wh-runner-status');
  if (statusPill) {
    statusPill.textContent = runner.running
      ? `Running ${runner.processedInRun}/${runner.maxPerRun}${runner.currentTerm ? ` • ${runner.currentTerm}` : ''}`
      : runner.inFlight
        ? `Busy: ${runner.currentTerm || 'LM'}`
        : 'Idle';
    statusPill.className = `pill ${runner.running ? 'whisper-active' : runner.inFlight ? 'cyan' : 'safe'}`;
  }

  const startBtn = document.getElementById('wh-btn-auto-start');
  const stopBtn = document.getElementById('wh-btn-auto-stop');
  if (startBtn) startBtn.disabled = Boolean(runner.running);
  if (stopBtn) stopBtn.disabled = !runner.running;

  const safetyEl = document.getElementById('wh-safety-bar');
  if (safetyEl) {
    const parts = [
      `Heap: ${runner.heapUsedMb ?? '--'}/${runner.heapGuardMb ?? 76} MB guard`,
      `Cooldown: >= 1500 ms`,
      `Global LM Single-Flight Mutex`,
    ];
    if (runner.pauseReason) parts.push(`Note: ${runner.pauseReason}`);
    safetyEl.textContent = parts.join(' • ');
  }

  const filterVal = document.getElementById('wh-filter')?.value || 'all';

  // Render the 5 Whisper Group Feeder Cards
  const feedersEl = document.getElementById('wh-group-feeders');
  if (feedersEl && gq?.groups) {
    feedersEl.innerHTML = gq.groups
      .map((g) => {
        const isFocused = filterVal === g.key;
        return `
          <div class="telemetry-block" style="padding:7px 9px; border:1px solid ${isFocused ? 'rgba(34,211,238,0.65)' : 'rgba(148,163,184,0.16)'}; opacity:${g.enabled ? '1' : '0.58'};">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
              <label style="display:flex; align-items:center; gap:5px; font-size:11.5px; font-weight:700; cursor:pointer;">
                <input type="checkbox" data-wh-group-toggle="${escapeHtml(g.key)}" ${g.enabled ? 'checked' : ''} title="Feed this group into the Main Linear Queue" />
                <span class="pill ${escapeHtml(g.color)}" style="font-size:9.5px; padding:1px 6px;">#${g.order}</span>
                <span>${escapeHtml(g.shortLabel)}</span>
              </label>
              <button type="button" class="sm" style="padding:1px 6px; font-size:9.5px;" data-wh-group-top="${escapeHtml(g.key)}" title="Move this group to #1 feeder priority">↑ Top</button>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-top:5px; font-size:10.5px;">
              <span class="muted">${g.queuedCount} queued · ${g.stagedCount} staged${g.deferredCount > 0 ? ` · ${g.deferredCount} def` : ''}</span>
              <button type="button" class="sm ${isFocused ? 'cyan' : ''}" style="padding:1px 6px; font-size:9.5px;" data-wh-group-filter="${escapeHtml(g.key)}">${isFocused ? 'Showing' : 'View'}</button>
            </div>
          </div>
        `;
      })
      .join('');

    feedersEl.querySelectorAll('[data-wh-group-toggle]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const groupKey = cb.getAttribute('data-wh-group-toggle');
        const { observer, role } = getObserverParams();
        const res = await api('/api/whispers/queue', 'POST', {
          action: 'toggle_group',
          groupKey,
          enabled: cb.checked,
          observer,
          role,
        });
        renderWhispersPane(res);
      });
    });

    feedersEl.querySelectorAll('[data-wh-group-top]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const groupKey = btn.getAttribute('data-wh-group-top');
        const { observer, role } = getObserverParams();
        const res = await api('/api/whispers/queue', 'POST', {
          action: 'prioritize_group',
          groupKey,
          observer,
          role,
        });
        renderWhispersPane(res);
        showToast('Group Prioritized to #1 Feeder', 'info', groupKey);
      });
    });

    feedersEl.querySelectorAll('[data-wh-group-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const groupKey = btn.getAttribute('data-wh-group-filter');
        const sel = document.getElementById('wh-filter');
        if (sel) {
          sel.value = sel.value === groupKey ? 'all' : groupKey;
          loadWhispersPane();
        }
      });
    });
  }

  // Render the Main Linear Execution Queue Strip (#1 -> #2 -> #3...)
  const stripEl = document.getElementById('wh-linear-queue-strip');
  if (stripEl) {
    const preview = gq?.mainQueuePreview ?? [];
    if (preview.length === 0) {
      stripEl.innerHTML = `<div class="muted" style="font-size:11px;"><strong>Main Linear Feed:</strong> Queue empty (${gq?.stagedCount ?? 0} staged for review${gq?.deferredCount ? `, ${gq.deferredCount} in deferred quarantine` : ''}).</div>`;
    } else {
      const chipsHtml = preview
        .slice(0, 10)
        .map(
          (item, idx) => `
          <span class="pill ${idx === 0 ? 'emerald' : item.groupColor || 'cyan'}" style="font-size:10px;" title="${escapeHtml(item.groupLabel)}: ${escapeHtml(item.question || item.label)}">
            <strong>#${item.queuePosition}${idx === 0 ? ' NEXT' : ''}</strong> ${escapeHtml(String(item.label).slice(0, 26))}
          </span>`,
        )
        .join('<span class="muted" style="font-size:10px;">→</span>');
      const moreCnt = Math.max(0, (gq?.queuedCount ?? preview.length) - 10);
      stripEl.innerHTML = `
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <strong style="font-size:11px; color:#5eead4;">Main Linear Queue (${gq?.queuedCount ?? preview.length}):</strong>
          ${chipsHtml}
          ${moreCnt > 0 ? `<span class="muted" style="font-size:10.5px;">+${moreCnt} more</span>` : ''}
        </div>
      `;
    }
  }

  const queuePosMap = new Map((gq?.mainQueuePreview ?? []).map((x) => [x.id, x.queuePosition]));
  if (gq?.mainQueueIds) {
    gq.mainQueueIds.forEach((id, idx) => queuePosMap.set(id, idx + 1));
  }

  const filtered = whispers.filter((w) => {
    if (filterVal === 'staged') return Boolean(w.stagedProposal);
    if (filterVal === 'deferred') return !w.stagedProposal && Boolean(w.attemptInfo);
    if (filterVal === 'sig_questions') return w.kind === 'missing_sig_field' || w.kind === 'tbd_field';
    if (filterVal === 'fact_check') return w.kind === 'contradiction' || Boolean(w.stagedProposal?.factCheckStatus);
    if (filterVal === 'ymir_proposal') return w.kind === 'ymir_proposal' || w.source === 'ymir';
    if (filterVal === 'gar_ask') return w.kind === 'gar_ask' || w.source === 'gar';
    if (filterVal !== 'all') return w.kind === filterVal || w.groupKey === filterVal;
    return true;
  });

  // Sort in exact linear queue order first, then staged, then deferred
  filtered.sort((a, b) => {
    const posA = queuePosMap.get(a.id) ?? (a.stagedProposal ? 10_000 : 20_000);
    const posB = queuePosMap.get(b.id) ?? (b.stagedProposal ? 10_000 : 20_000);
    return posA - posB;
  });

  const listEl = document.getElementById('wh-list');
  if (!listEl) return;
  if (filtered.length === 0) {
    listEl.innerHTML =
      '<div class="muted" style="font-size:12px;">No whispers in this view. Click "Run Epistemic Self-Scan", open a card and click "Scan Missing SIG Questions", chat with Odin, or paste words on the left.</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((w) => {
      const staged = w.stagedProposal;
      const p = staged?.proposal;
      const kindBadge =
        w.kind === 'ymir_proposal'
          ? '<span class="pill violet" style="font-size:10px;">YMIR</span>'
          : w.kind === 'gar_ask'
            ? '<span class="pill cyan" style="font-size:10px;">GAR ASK</span>'
            : w.kind === 'missing_sig_field'
              ? '<span class="pill gold" style="font-size:10px;">SIG Q</span>'
          : w.kind === 'lexical_gap'
            ? '<span class="pill cyan" style="font-size:10px;">LEX GAP</span>'
            : w.kind === 'synset_enrichment'
              ? '<span class="pill teal" style="font-size:10px;">SYNSET</span>'
              : w.kind === 'unlinked_mention'
                ? '<span class="pill safe" style="font-size:10px;">UNLINKED</span>'
                : w.kind === 'contradiction'
                  ? '<span class="pill crimson" style="font-size:10px;">CONFLICT</span>'
                  : w.kind === 'tbd_field'
                    ? '<span class="pill gold" style="font-size:10px;">TBD FIELD</span>'
                    : '<span class="pill" style="font-size:10px;">WHISPER</span>';

      const heading =
        w.kind === 'missing_sig_field' || w.kind === 'tbd_field'
          ? `${w.targetTitle || w.targetNuid || 'Card'} → ${w.fieldLabel || w.field}`
          : w.kind === 'synset_enrichment'
            ? `${w.term || w.synsetId} (${w.field})`
            : w.kind === 'unlinked_mention'
              ? `[[${w.targetRef || w.term}]]`
              : w.term || (w.targetTitle ? `${w.targetTitle}.${w.field}` : w.id);

      const chips = [];
      const qPos = queuePosMap.get(w.id);
      if (qPos !== undefined) {
        chips.unshift(`<span class="pill ${qPos === 1 ? 'emerald' : 'cyan'}" style="font-size:9.5px;">Queue #${qPos}${qPos === 1 ? ' (UP NEXT)' : ''}</span>`);
      } else if (!staged && w.attemptInfo) {
        chips.unshift(`<span class="pill warn" style="font-size:9.5px;" title="${escapeHtml(w.attemptInfo.error || w.attemptInfo.status)}">Deferred (${escapeHtml(w.attemptInfo.status)})</span>`);
      }
      if ((w.templateTitle || w.templateId) && (w.kind === 'missing_sig_field' || w.kind === 'tbd_field')) {
        chips.push(`<span class="pill" style="font-size:9.5px;">${escapeHtml(w.templateTitle || w.templateId)} [${escapeHtml(w.cardSig || 'CARD')}]</span>`);
      }
      if (w.frequency > 0) {
        chips.push(`<span class="pill cyan" style="font-size:9.5px;">${w.frequency}× in ${escapeHtml(w.source || 'seeds')}</span>`);
      }
      if (w.synsetId && w.kind === 'synset_enrichment') {
        chips.push(`<span class="pill" style="font-size:9.5px;">${escapeHtml(w.synsetPos || 'NOUN')} • ${escapeHtml(w.synsetSig || 'CPT')}</span>`);
      }
      if (w.linksTo?.length) {
        chips.push(`<span class="pill gold" style="font-size:9.5px;">links_to: ${escapeHtml(w.linksTo.join(', '))}</span>`);
      }
      if (w.kind === 'unlinked_mention' && w.depth > 0) {
        chips.push(`<span class="pill" style="font-size:9.5px;">depth=${w.depth}</span>`);
      }

      let stagedHtml = '';
      if (staged && staged.kind === 'lexical_gap' && p) {
        stagedHtml = `
            <div class="whisper-staged-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="color:#67e8f9;">Staged LM Proposal (${escapeHtml(staged.model || 'slm')})</strong>
                <span class="pill gold" style="font-size:10px;">${escapeHtml(p.pos)} • ${escapeHtml(p.sig)} • is_a: ${escapeHtml(p.hypernym)}</span>
              </div>
              <div>${escapeHtml(p.definition)}</div>
              ${p.meronyms?.length ? `<div class="muted" style="font-size:10.5px;">Parts: ${escapeHtml(p.meronyms.join(', '))}</div>` : ''}
              <div class="row" style="gap:6px; margin-top:4px;">
                <button type="button" class="sm emerald" data-wh-approve="${escapeHtml(w.id)}">✓ Approve &amp; Commit</button>
                <button type="button" class="sm crimson" data-wh-reject="${escapeHtml(w.id)}">✖ Reject</button>
              </div>
            </div>`;
      } else if (staged && (staged.kind === 'missing_sig_field' || staged.kind === 'tbd_field') && p) {
        const linkedStr = (p.linkedTargets ?? []).join(', ');
        stagedHtml = `
            <div class="whisper-staged-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="color:#67e8f9;">Suggested Fill: <code>${escapeHtml(p.fieldLabel || p.field)}</code></strong>
                <span class="pill gold" style="font-size:10px;">${escapeHtml(p.targetTitle || p.targetNuid)}${p.templateId ? ` • ${escapeHtml(p.templateId)}` : ''}</span>
              </div>
              <input type="text" class="whisper-edit-input" data-wh-edit-val="${escapeHtml(w.id)}" value="${escapeHtml(p.suggestedValue)}" />
              ${linkedStr ? `<div class="muted" style="font-size:10.5px;">Linked targets (depth-1 follow-up if new): <strong>${escapeHtml(linkedStr)}</strong></div>` : ''}
              ${p.reasoning ? `<div class="muted" style="font-size:10.5px;">${escapeHtml(p.reasoning)}</div>` : ''}
              <div class="row" style="gap:6px; margin-top:4px;">
                <button type="button" class="sm emerald" data-wh-approve="${escapeHtml(w.id)}">✓ Apply to Card</button>
                <button type="button" class="sm crimson" data-wh-reject="${escapeHtml(w.id)}">✖ Reject</button>
              </div>
            </div>`;
      } else if (staged && staged.kind === 'synset_enrichment' && p) {
        stagedHtml = `
            <div class="whisper-staged-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="color:#67e8f9;">Synset Enrichment (${escapeHtml(p.synsetId)})</strong>
                <span class="pill teal" style="font-size:10px;">${escapeHtml(p.pos)} • ${escapeHtml(p.sig)} • ${escapeHtml(p.field)}</span>
              </div>
              ${p.definition ? `<div>${escapeHtml(p.definition)}</div>` : ''}
              ${p.meronyms?.length ? `<div class="muted" style="font-size:10.5px;">Meronyms: ${escapeHtml(p.meronyms.join(', '))}</div>` : ''}
              ${p.preconditions?.length ? `<div class="muted" style="font-size:10.5px;">Preconditions: ${escapeHtml(p.preconditions.join(', '))}</div>` : ''}
              ${p.effects?.length ? `<div class="muted" style="font-size:10.5px;">Effects: ${escapeHtml(p.effects.join(', '))}</div>` : ''}
              <div class="row" style="gap:6px; margin-top:4px;">
                <button type="button" class="sm emerald" data-wh-approve="${escapeHtml(w.id)}">✓ Commit Synset</button>
                <button type="button" class="sm crimson" data-wh-reject="${escapeHtml(w.id)}">✖ Reject</button>
              </div>
            </div>`;
      } else if (staged && staged.kind === 'unlinked_mention' && p) {
        stagedHtml = `
            <div class="whisper-staged-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="color:#67e8f9;">Create Card &amp; Link [[${escapeHtml(p.title)}]]</strong>
                <span class="pill gold" style="font-size:10px;">SIG=${escapeHtml(p.sig)} • rel=${escapeHtml(p.relationVerb)}</span>
              </div>
              <div>${escapeHtml(p.summary)}</div>
              <div class="row" style="gap:6px; margin-top:4px;">
                <button type="button" class="sm emerald" data-wh-approve="${escapeHtml(w.id)}">✓ Create Card &amp; Link</button>
                <button type="button" class="sm crimson" data-wh-reject="${escapeHtml(w.id)}">✖ Reject</button>
              </div>
            </div>`;
      } else if (staged && staged.kind === 'contradiction' && p) {
        stagedHtml = `
            <div class="whisper-staged-box">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="color:#67e8f9;">Contradiction Resolution (${escapeHtml(p.targetTitle || p.targetNuid)})</strong>
                <span class="pill gold" style="font-size:10px;">${escapeHtml(p.prevSig || 'CPT')} → ${escapeHtml(p.recommendedSig || 'CPT')}</span>
              </div>
              <div>${escapeHtml(p.resolutionNote || '')}</div>
              <div class="row" style="gap:6px; margin-top:4px;">
                <button type="button" class="sm emerald" data-wh-approve="${escapeHtml(w.id)}">✓ Apply Resolution</button>
                <button type="button" class="sm crimson" data-wh-reject="${escapeHtml(w.id)}">✖ Reject</button>
              </div>
            </div>`;
      }
      if (staged?.factCheckStatus && stagedHtml) {
        const fcCol =
          staged.factCheckStatus === 'contradiction'
            ? '#f87171'
            : staged.factCheckStatus === 'bad_hypernym'
              ? '#fbbf24'
              : '#5eead4';
        const fcLbl =
          staged.factCheckStatus === 'contradiction'
            ? 'FACT-CHECK CONTRADICTION'
            : staged.factCheckStatus === 'bad_hypernym'
              ? 'BAD HYPERNYM DETECTED'
              : 'ALREADY RESOLVED IN CANON';
        const fcNotes = escapeHtml((staged.factCheckNotes ?? []).join(' | '));
        stagedHtml += `<div style="margin-top:4px; padding:4px 8px; border-left:3px solid ${fcCol}; font-size:10.5px; color:${fcCol}; background:rgba(15,23,42,0.55);"><strong>${fcLbl}:</strong> ${fcNotes}</div>`;
      }

      return `
        <div class="whisper-card ${staged ? 'has-staged' : ''}" data-whisper-card="${escapeHtml(w.id)}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <label style="display:flex; align-items:center; gap:7px; cursor:pointer; font-weight:700; font-size:12.5px;">
              <input type="checkbox" class="wh-check" value="${escapeHtml(w.id)}" />
              ${kindBadge}
              <span>${escapeHtml(heading)}</span>
            </label>
            <div class="row" style="gap:5px; flex-wrap:wrap;">
              ${!staged ? `<button type="button" class="sm" data-wh-pin="${escapeHtml(w.id)}" title="Move this whisper to #1 in the Main Linear Queue">↑ #1</button>` : ''}
              ${!staged ? `<button type="button" class="sm cyan" data-wh-ask="${escapeHtml(w.id)}">Ask LM</button>` : ''}
              ${w.kind === 'lexical_gap' ? `<button type="button" class="sm" data-wh-teach="${escapeHtml(w.id)}">Teach Manually</button>` : w.targetNuid ? `<button type="button" class="sm" data-wh-open-card="${escapeHtml(w.targetNuid)}">Open Card</button>` : ''}
              <button type="button" class="sm crimson" data-wh-dismiss="${escapeHtml(w.id)}">Dismiss</button>
            </div>
          </div>
          ${chips.length > 0 ? `<div class="whisper-meta-chips">${chips.join('')}</div>` : ''}
          ${w.question ? `<div class="muted" style="font-size:11.5px;">${escapeHtml(w.question)}</div>` : ''}
          ${w.examples?.length ? `<div class="muted" style="font-size:10.5px;">Examples: ${escapeHtml(w.examples.slice(0, 2).join(' | '))}</div>` : ''}
          ${w.contextProse ? `<div class="muted" style="font-size:11px; font-style:italic;">Context: "${escapeHtml(w.contextProse)}"</div>` : ''}
          ${stagedHtml}
        </div>`;
    })
    .join('');

  listEl.querySelectorAll('[data-wh-pin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const wid = btn.getAttribute('data-wh-pin');
      const { observer, role } = getObserverParams();
      const res = await api('/api/whispers/queue', 'POST', {
        action: 'pin_whisper',
        whisperId: wid,
        observer,
        role,
      });
      renderWhispersPane(res);
      showToast('Pinned to #1 in Main Linear Queue', 'ok', wid);
    });
  });

  listEl.querySelectorAll('[data-wh-ask]').forEach((btn) => {
    btn.addEventListener('click', (e) =>
      withButtonLoading(e.currentTarget, 'Asking LM...', async () => {
        const wid = btn.getAttribute('data-wh-ask');
        const { observer, role } = getObserverParams();
        const res = await api('/api/whispers/resolve', 'POST', {
          whisperId: wid,
          approvalMode: document.getElementById('wh-approval-mode')?.value || 'stage-review',
          loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
          apiFormat: loopbackConfig.apiFormat,
          model: loopbackConfig.modelName,
          observer,
          role,
        });
        if (res.state) applyState(res.state, true);
        renderWhispersPane(res);
        const r0 = res.results?.[0];
        if (!r0?.ok) showToast('LM Rejected / Failed', 'warn', r0?.error || 'Could not resolve');
      }),
    );
  });

  listEl.querySelectorAll('[data-wh-teach]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const wid = btn.getAttribute('data-wh-teach');
      const item = whispers.find((x) => x.id === wid);
      if (!item) return;
      switchYggSubtab('lexicon');
      const lemEl = document.getElementById('ygg-teach-lemma');
      const gloEl = document.getElementById('ygg-teach-gloss');
      if (lemEl) lemEl.value = item.term || '';
      if (gloEl) {
        gloEl.value = '';
        gloEl.focus();
      }
      showToast('Ready to Teach Manually', 'info', `Define "${item.term}" below to resolve whisper.`);
    });
  });

  listEl.querySelectorAll('[data-wh-open-card]').forEach((btn) => {
    btn.addEventListener('click', () => openCardInWorkbench(btn.getAttribute('data-wh-open-card')));
  });

  listEl.querySelectorAll('[data-wh-dismiss]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const wid = btn.getAttribute('data-wh-dismiss');
      const { observer, role } = getObserverParams();
      const res = await api('/api/whispers/dismiss', 'POST', { whisperId: wid, observer, role });
      if (res.state) applyState(res.state);
      renderWhispersPane(res);
    });
  });

  listEl.querySelectorAll('[data-wh-approve]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const wid = btn.getAttribute('data-wh-approve');
      const { observer, role } = getObserverParams();
      const editInput = listEl.querySelector(`[data-wh-edit-val="${CSS.escape(wid)}"]`);
      const override = editInput ? { suggestedValue: editInput.value.trim() } : undefined;
      const res = await api('/api/whispers/approve', 'POST', {
        whisperId: wid,
        action: 'approve',
        ...(override ? { override } : {}),
        observer,
        role,
      });
      if (res.state) applyState(res.state, true);
      renderWhispersPane(res);
      showToast('Whisper Approved & Committed', 'ok', `${res.approved?.length ?? 0} applied`);
    });
  });

  listEl.querySelectorAll('[data-wh-reject]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const wid = btn.getAttribute('data-wh-reject');
      const { observer, role } = getObserverParams();
      const res = await api('/api/whispers/approve', 'POST', { whisperId: wid, action: 'reject', observer, role });
      renderWhispersPane(res);
    });
  });
}

document.getElementById('wh-filter')?.addEventListener('change', () => loadWhispersPane());

document.getElementById('wh-btn-reset-deferred')?.addEventListener('click', async () => {
  const { observer, role } = getObserverParams();
  const res = await api('/api/whispers/queue', 'POST', {
    action: 'reset_deferred',
    observer,
    role,
  });
  renderWhispersPane(res);
  showToast('Deferred Whispers Re-Queued', 'ok', 'Returned to Main Linear Queue.');
});

document.getElementById('wh-btn-scan-vault')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Scanning...', async () => {
    const { observer, role } = getObserverParams();
    const sources = [];
    if (document.getElementById('wh-scan-sig-fields')?.checked) sources.push('missing_sig_fields');
    if (document.getElementById('wh-scan-seed-glosses')?.checked) sources.push('seeded_gloss_gaps');
    if (document.getElementById('wh-scan-synset-stubs')?.checked) sources.push('synset_stubs');
    if (document.getElementById('wh-scan-unlinked')?.checked) sources.push('unlinked_mentions', 'vault_prose');
    if (sources.length === 0) {
      showToast('Select at least one scan source', 'info');
      return;
    }
    const maxPerCard = Number(document.getElementById('wh-scan-max-per-card')?.value || 4);
    const res = await api('/api/whispers/scan', 'POST', { sources, maxPerCard, observer, role });
    if (res.state) applyState(res.state);
    renderWhispersPane(res);
    const bd = res.breakdown ?? {};
    showToast(
      'Epistemic Self-Scan Complete',
      'ok',
      `Added ${res.addedCount}: SIG Q=${bd.missingSigFields ?? 0}, Lex=${bd.lexicalGaps ?? 0}, Syn=${bd.synsetGaps ?? 0}, Unlinked=${bd.unlinkedMentions ?? 0}`,
    );
  }),
);

document.getElementById('wh-btn-queue-words')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Queueing...', async () => {
    const raw = document.getElementById('wh-wordlist-input')?.value?.trim() || '';
    if (!raw) {
      showToast('Enter words or prose first', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const isProse = /[.!?]\s+\S/.test(raw) || (raw.includes(' ') && !raw.includes(',') && !raw.includes('\n'));
    const payload = isProse ? { text: raw, observer, role } : { terms: raw, observer, role };
    const res = await api('/api/whispers/scan', 'POST', payload);
    if (res.state) applyState(res.state);
    renderWhispersPane(res);
    document.getElementById('wh-wordlist-input').value = '';
    showToast('Whispers Queued', 'ok', `${res.addedCount} new whisper(s) added.`);
  }),
);

document.getElementById('wh-btn-resolve-selected')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Resolving...', async () => {
    const checked = Array.from(document.querySelectorAll('#wh-list .wh-check:checked')).map((el) => el.value);
    if (checked.length === 0) {
      showToast('Check one or more whispers first', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/whispers/resolve', 'POST', {
      whisperIds: checked,
      cooldownMs: Number(document.getElementById('wh-cooldown')?.value || 3500),
      approvalMode: document.getElementById('wh-approval-mode')?.value || 'stage-review',
      loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
      apiFormat: loopbackConfig.apiFormat,
      model: loopbackConfig.modelName,
      observer,
      role,
    });
    if (res.state) applyState(res.state, true);
    renderWhispersPane(res);
    const okCount = (res.results ?? []).filter((r) => r.ok).length;
    showToast('Batch Resolve Finished', okCount > 0 ? 'ok' : 'warn', `${okCount}/${res.results?.length ?? 0} resolved.`);
  }),
);

document.getElementById('wh-btn-approve-all')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Approving...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/whispers/approve', 'POST', { approveAll: true, action: 'approve', observer, role });
    if (res.state) applyState(res.state, true);
    renderWhispersPane(res);
    showToast('Approved Staged Proposals', res.ok ? 'ok' : 'warn', `${res.approved?.length ?? 0} committed.`);
  }),
);

document.getElementById('wh-btn-dismiss-selected')?.addEventListener('click', async () => {
  const checked = Array.from(document.querySelectorAll('#wh-list .wh-check:checked')).map((el) => el.value);
  if (checked.length === 0) {
    showToast('Check one or more whispers first', 'info');
    return;
  }
  const { observer, role } = getObserverParams();
  const res = await api('/api/whispers/dismiss', 'POST', { whisperIds: checked, observer, role });
  if (res.state) applyState(res.state);
  renderWhispersPane(res);
});

document.getElementById('wh-btn-auto-start')?.addEventListener('click', async () => {
  const res = await api('/api/whispers/auto', 'POST', {
    action: 'start',
    cooldownMs: Number(document.getElementById('wh-cooldown')?.value || 3500),
    maxPerRun: Number(document.getElementById('wh-max-run')?.value || 5),
    approvalMode: document.getElementById('wh-approval-mode')?.value || 'stage-review',
    kindFilter: document.getElementById('wh-kind-filter')?.value || 'all',
    loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
    apiFormat: loopbackConfig.apiFormat,
    model: loopbackConfig.modelName,
  });
  renderWhispersPane(res);
  showToast('Paced Whisper Auto-Learner Started', 'ok', `${res.runner?.cooldownMs} ms cooldown • max ${res.runner?.maxPerRun}`);
});

document.getElementById('wh-btn-auto-stop')?.addEventListener('click', async () => {
  const res = await api('/api/whispers/auto', 'POST', { action: 'stop' });
  stopWhisperPolling();
  renderWhispersPane(res);
  showToast('Whisper Auto-Learner Stopped', 'info');
});

// ── Mimir Canon Reconciliation & Overnight Sleep Cycle Controllers ──────────
let lastReconcileData = { proposals: [], summary: null, canUndo: false };
let lastSleepStatus = null;
let sleepPollTimer = null;

function stopSleepPolling() {
  if (sleepPollTimer) {
    clearInterval(sleepPollTimer);
    sleepPollTimer = null;
  }
}

function renderReconciliationPane(data) {
  if (data) lastReconcileData = data;
  const d = lastReconcileData ?? { proposals: [], summary: null };
  const proposals = d.proposals ?? [];
  const sum = d.summary ?? { total: proposals.length, highConfidence: 0, contradictions: 0 };

  const pillEl = document.getElementById('rec-summary-pill');
  if (pillEl) {
    pillEl.textContent = `${sum.total ?? proposals.length} proposals (${sum.highConfidence ?? 0} high${sum.contradictions ? ` · ${sum.contradictions} conflict` : ''})`;
    pillEl.className = `pill ${sum.contradictions > 0 ? 'warn' : proposals.length > 0 ? 'cyan' : 'safe'}`;
  }

  const undoBtn = document.getElementById('rec-btn-undo');
  if (undoBtn) undoBtn.disabled = !d.canUndo;

  const filterVal = document.getElementById('rec-kind-filter')?.value || 'all';
  const filtered = proposals.filter((p) => filterVal === 'all' || p.kind === filterVal);

  const listEl = document.getElementById('rec-list');
  if (!listEl) return;
  if (filtered.length === 0) {
    listEl.innerHTML =
      '<div class="muted" style="font-size:11.5px;">No reconciliation proposals in this filter. Click <strong>Fact-Check &amp; Scan Canon</strong> to check cards, synsets &amp; staged whispers.</div>';
    return;
  }

  listEl.innerHTML = filtered
    .map((p) => {
      const kindCls =
        p.kind === 'contradiction_flag'
          ? 'crimson'
          : p.kind === 'auto_link'
            ? 'emerald'
            : p.kind === 'reclassify_sig' || p.kind === 'reparent_synset'
              ? 'gold'
              : p.kind === 'prune_stub'
                ? 'warn'
                : 'cyan';
      const pct = Math.round((p.confidence || 0) * 100);
      const isContra = p.kind === 'contradiction_flag';
      return `
        <div class="whisper-card" style="padding:8px 10px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
            <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-size:12px; font-weight:600;">
              ${!isContra ? `<input type="checkbox" class="rec-check" value="${escapeHtml(p.id)}" ${p.tier === 'high' ? 'checked' : ''} />` : ''}
              <span class="pill ${kindCls}" style="font-size:9.5px;">${escapeHtml(p.kind.replace(/_/g, ' '))}</span>
              <span>${escapeHtml(p.summary)}</span>
            </label>
            <div class="row" style="gap:5px; flex-wrap:wrap;">
              <span class="pill ${p.tier === 'high' ? 'safe' : 'gold'}" style="font-size:9.5px;">${pct}% (${escapeHtml(p.tier)})</span>
              ${!isContra ? `<button type="button" class="sm emerald" data-rec-apply="${escapeHtml(p.id)}">Apply</button>` : ''}
              ${p.kind === 'reparent_synset' ? `<button type="button" class="sm cyan" data-rec-verify-reparent="${escapeHtml(p.id)}">Verify w/ LM</button>` : ''}
              ${p.kind === 'reclassify_sig' && p.targetCardNuid ? `<button type="button" class="sm" data-rec-lock-sig="${escapeHtml(p.targetCardNuid)}" data-rec-id="${escapeHtml(p.id)}" title="Keep current SIG and ignore future re-SIG proposals">Pin SIG</button>` : ''}
              <button type="button" class="sm crimson" data-rec-dismiss="${escapeHtml(p.id)}">Dismiss</button>
            </div>
          </div>
          ${p.evidence?.length ? `<div class="muted" style="font-size:10.5px; margin-top:4px;">${escapeHtml(p.evidence.join(' · '))}</div>` : ''}
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-rec-apply]').forEach((btn) => {
    btn.addEventListener('click', (e) =>
      withButtonLoading(e.currentTarget, 'Applying...', async () => {
        const id = btn.getAttribute('data-rec-apply');
        const { observer, role } = getObserverParams();
        const res = await api('/api/reconcile/apply', 'POST', { proposalIds: [id], observer, role });
        if (res.state) applyState(res.state, true);
        renderReconciliationPane(res);
        if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
        if (activeWorkspace === 'kmap') window.OdinKnowledgeMap?.refresh?.();
        showToast('Applied Reconciliation Proposal', 'ok', `${res.applied?.length ?? 0} applied`);
      }),
    );
  });

  listEl.querySelectorAll('[data-rec-lock-sig]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nuid = btn.getAttribute('data-rec-lock-sig');
      const pid = btn.getAttribute('data-rec-id');
      const { observer, role } = getObserverParams();
      const res = await api('/api/reconcile/dismiss', 'POST', { lockSigNuid: nuid, proposalIds: [pid], observer, role });
      if (res.state) applyState(res.state);
      renderReconciliationPane(res);
      showToast('SIG Pinned on Card', 'info', nuid);
    });
  });

  listEl.querySelectorAll('[data-rec-dismiss]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-rec-dismiss');
      const { observer, role } = getObserverParams();
      const res = await api('/api/reconcile/dismiss', 'POST', { proposalIds: [id], observer, role });
      if (res.state) applyState(res.state);
      renderReconciliationPane(res);
    });
  });

  listEl.querySelectorAll('[data-rec-verify-reparent]').forEach((btn) => {
    btn.addEventListener('click', (e) =>
      withButtonLoading(e.currentTarget, 'Verifying...', async () => {
        const proposalId = btn.getAttribute('data-rec-verify-reparent');
        const { observer, role } = getObserverParams();
        const res = await api('/api/reconcile/verify-reparent', 'POST', { proposalId, observer, role });
        if (res.state) applyState(res.state, true);
        renderReconciliationPane(res);
        showToast('Reparent Verification', res.decision === 'APPROVE' ? 'ok' : 'info', res.reason || res.decision || 'Done');
      }),
    );
  });
}

function readSleepConfigFromDom() {
  return {
    commitPolicy: document.getElementById('sleep-commit-policy')?.value || 'stage-review',
    cooldownMs: Number(document.getElementById('sleep-cooldown')?.value || 6000),
    maxCycles: Number(document.getElementById('sleep-max-cycles')?.value || 40),
    caps: {
      maxTotalCards: Number(document.getElementById('sleep-cap-cards')?.value || 50000),
      maxTotalSynsets: Number(document.getElementById('sleep-cap-synsets')?.value || 50000),
      maxTotalLinks: Number(document.getElementById('sleep-cap-links')?.value || 200000),
      heapGuardMb: Number(document.getElementById('sleep-cap-heap')?.value || 512),
    },
    useLoopbackLm: Boolean(document.getElementById('sleep-use-lm')?.checked),
    loopbackUrl: loopbackConfig.endpointUrl || 'http://127.0.0.1:11434/api/generate',
    apiFormat: loopbackConfig.apiFormat,
    model: loopbackConfig.modelName,
  };
}

let sleepHeapInputSynced = false;
let lastPolledSleepCycles = -1;
let lastPolledSleepMutations = -1;
let lastSleepKmapRefreshMs = 0;
let lastSleepStateRefreshMs = 0;

function ensureSleepPollingIfRunning(status) {
  if (status?.running) {
    if (!sleepPollTimer) {
      lastPolledSleepCycles = Number(status.stats?.cyclesRun ?? 0);
      lastPolledSleepMutations =
        Number(status.stats?.whispersPromoted ?? 0) +
        Number(status.stats?.reconciliationsApplied ?? 0) +
        Number(status.stats?.linksAdded ?? 0) +
        Number(status.stats?.cardsDiscovered ?? 0) +
        Number(status.stats?.tbdsSettled ?? 0);
      sleepPollTimer = setInterval(async () => {
        try {
          const data = await api('/api/sleep-cycle/status', 'GET');
          if (data.status) renderSleepCyclePane(data.status);
          if (data.reconcile) renderReconciliationPane(data.reconcile);
          if (data.whispers && activeWorkspace === 'yggdrasil' && activeYggSub === 'whispers') {
            renderWhispersPane({ whispers: data.whispers, runner: data.runner });
          }
          const nowMs = Date.now();
          const curCycles = Number(data.status?.stats?.cyclesRun ?? 0);
          const curMut =
            Number(data.status?.stats?.whispersPromoted ?? 0) +
            Number(data.status?.stats?.reconciliationsApplied ?? 0) +
            Number(data.status?.stats?.linksAdded ?? 0) +
            Number(data.status?.stats?.cardsDiscovered ?? 0) +
            Number(data.status?.stats?.tbdsSettled ?? 0);
          if (curCycles !== lastPolledSleepCycles) {
            lastPolledSleepCycles = curCycles;
            if (activeWorkspace === 'kmap' && nowMs - lastSleepKmapRefreshMs >= 15_000) {
              lastSleepKmapRefreshMs = nowMs;
              window.OdinKnowledgeMap?.refresh?.();
            }
          }
          if (curMut !== lastPolledSleepMutations && data.status?.running && nowMs - lastSleepStateRefreshMs >= 15_000) {
            lastPolledSleepMutations = curMut;
            lastSleepStateRefreshMs = nowMs;
            const st = await api('/api/state', 'GET');
            applyState(st, false);
          }
          if (!data.status?.running) {
            stopSleepPolling();
            const st = await api('/api/state', 'GET');
            applyState(st, false);
            if (activeWorkspace === 'kmap') {
              window.OdinKnowledgeMap?.refresh?.();
            }
          }
        } catch {
          stopSleepPolling();
        }
      }, 6000);
    }
  } else {
    stopSleepPolling();
  }
}

function renderSleepCyclePane(status) {
  if (!status) return;
  lastSleepStatus = status;
  if (!sleepHeapInputSynced && Number.isFinite(status.caps?.heapGuardMb)) {
    const heapInp = document.getElementById('sleep-cap-heap');
    if (heapInp && document.activeElement !== heapInp) {
      heapInp.value = String(status.caps.heapGuardMb);
      sleepHeapInputSynced = true;
    }
  }
  ensureSleepPollingIfRunning(status);
  const stPill = document.getElementById('sleep-runner-status');
  if (stPill) {
    const ds = String(status.displayState || 'idle');
    stPill.textContent = status.running
      ? `Sleeping ${status.stats?.cyclesRun ?? 0}/${status.maxCycles}`
      : status.inFlight
        ? 'Running Step...'
        : ds === 'waiting_on_model'
          ? 'Waiting on model'
          : ds === 'capped'
            ? 'Capped'
            : ds.charAt(0).toUpperCase() + ds.slice(1);
    stPill.className = `pill ${status.running ? 'whisper-active' : ds === 'capped' || ds === 'waiting_on_model' || status.capStatus?.anyGrowthCapHit ? 'warn' : 'safe'}`;
  }

  const startBtn = document.getElementById('sleep-btn-start');
  const stopBtn = document.getElementById('sleep-btn-stop');
  if (startBtn) startBtn.disabled = Boolean(status.running);
  if (stopBtn) stopBtn.disabled = !status.running;

  const usageEl = document.getElementById('sleep-usage-bar');
  if (usageEl) {
    const db = status.dbUsage ?? {};
    const caps = status.caps ?? {};
    const st = status.stats ?? {};
    const wq = status.whisperQueue ?? {};
    const nextStr = wq.nextWhisper
      ? ` • #1 NEXT: <strong>${escapeHtml(String(wq.nextWhisper.label).slice(0, 26))}</strong> [${escapeHtml(wq.nextWhisper.groupLabel || wq.nextWhisper.kind)}]`
      : '';
    const taskSum = status.activeTaskSummary;
    const taskLine = taskSum
      ? `<br>Active Task: <strong>${escapeHtml(taskSum.title)}</strong> [${escapeHtml(taskSum.status)}] · step ${taskSum.stepIndex}/${taskSum.totalSteps} (${escapeHtml(taskSum.currentStep)}) · slices=${taskSum.slicesRun}${taskSum.topConfidenceMilli > 0 ? ` · topConf=${taskSum.topConfidenceMilli}/1000` : ''}${taskSum.stagedLowConfCount > 0 ? ` · staged=${taskSum.stagedLowConfCount}` : ''}`
      : '';
    usageEl.innerHTML = [
      `DB: ${db.cards ?? 0}/${caps.maxTotalCards ?? 50000}c · ${db.synsets ?? 0}/${caps.maxTotalSynsets ?? 50000}s · ${db.links ?? 0}/${caps.maxTotalLinks ?? 200000}l · ${db.heapUsedMb ?? '--'}/${caps.heapGuardMb ?? 72}MB`,
      status.displayReason ? `<br>State: <strong>${escapeHtml(status.displayState || 'idle')}</strong> — ${escapeHtml(status.displayReason)}` : '',
      `<br>Main Queue: <strong>${wq.queuedCount ?? 0}</strong> queued${nextStr} · ${wq.stagedCount ?? 0} staged · ${wq.deferredCount ?? 0} deferred`,
      taskLine,
      st.cyclesRun > 0
        ? `<br>Cycles=${st.cyclesRun}, QueueLM=${st.whispersResolved ?? 0}${st.whispersPromoted ? ` (promoted=${st.whispersPromoted})` : ''}${st.whispersDeferred ? `, Deferred=${st.whispersDeferred}` : ''}, Applied=${st.reconciliationsApplied} (links=${st.linksAdded}, reparent=${st.reparentsApplied}, reSIG=${st.sigsUpdated}), StaleDismissed=${st.whispersDismissedStale}, New=${st.newWhispersDiscovered}, Conflicts=${st.contradictionsFlagged}`
        : '',
      st.lastWhisperLabel ? `<br>Last Queue Item: <code>${escapeHtml(st.lastWhisperLabel)}</code>` : '',
      st.lastTaskStep ? `<br>Last Task Step: <code>${escapeHtml(st.lastTaskStep.nuid)}</code> (${st.lastTaskStep.stepIndex}/${st.lastTaskStep.totalSteps} ${escapeHtml(st.lastTaskStep.currentStep)})` : '',
      st.stopReason ? `<br><strong>Stop note:</strong> ${escapeHtml(st.stopReason)}` : '',
      (() => {
        const org = appState?.cognitiveOrgans;
        if (!org) return '';
        const hCount = org.habitOverlay?.conceptCount ?? 0;
        const ex = org.extrapolation ?? {};
        const dec = org.episodicDecay;
        const rsp = org.salienceAttention;
        return `<br><span class="muted">Learning Loop: Habits=${hCount} · Extrapolation=${ex.open ?? 0} open/${ex.confirmed ?? 0} ok/${ex.refuted ?? 0} refuted${dec ? ` · Decay=${dec.archivedIds?.length ?? 0} archived` : ''}${rsp ? ` · AttnTemp=${rsp.ambientEnergyMilli}m/Ea=${rsp.activationEnergyMilli}m` : ''}</span>` +
          `<div class="row" style="gap:6px; margin-top:6px; flex-wrap:wrap;">` +
          `<button id="sleep-btn-compounding" type="button" class="sm teal">Measure Compounding</button>` +
          `<button id="sleep-btn-scan-concepts" type="button" class="sm gold">Scan Concepts &amp; Source Boxes</button>` +
          `</div>`;
      })(),
    ].join('');
    document.getElementById('sleep-btn-compounding')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const focal = appState?.cards?.[0]?.title || 'Odin';
        const cRes = await api('/api/sleep-cycle/compounding', 'POST', {
          questions: [{ query: focal, expected: focal }],
        });
        showToast('Sleep Compounding', 'ok', `Accuracy=${Math.round((cRes.accuracy ?? 0) * 100)}% · TBDs=${cRes.tbdCount ?? 0}`);
      } catch (err) {
        showToast('Compounding Check', 'warn', err instanceof Error ? err.message : String(err));
      } finally {
        btn.disabled = false;
      }
    });
    document.getElementById('sleep-btn-scan-concepts')?.addEventListener('click', async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const [sbRes, stgRes, scanRes] = await Promise.all([
          api('/api/vault/source-boxes', 'GET'),
          api('/api/concepts/staged', 'GET'),
          api('/api/concepts/scan', 'POST', {}),
        ]);
        showToast(
          'Source Boxes & Concepts',
          'ok',
          `SourceBoxes=${sbRes.sourceBoxes?.length ?? 0} · Staged=${stgRes.staged?.length ?? 0} · Scanned=${scanRes.staged?.length ?? 0}`,
        );
      } catch (err) {
        showToast('Concept Scan', 'warn', err instanceof Error ? err.message : String(err));
      } finally {
        btn.disabled = false;
      }
    });
  }
}

document.getElementById('rec-kind-filter')?.addEventListener('change', () => renderReconciliationPane());

document.getElementById('rec-btn-scan')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Scanning...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/reconcile/scan', 'POST', { observer, role });
    renderReconciliationPane(res);
    if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
    showToast(
      'Canon Fact-Check Complete',
      res.summary?.contradictions > 0 ? 'warn' : 'ok',
      `${res.proposals?.length ?? 0} proposal(s) found (${res.summary?.highConfidence ?? 0} high confidence).`,
    );
  }),
);

document.getElementById('rec-btn-apply-sel')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Applying...', async () => {
    const ids = Array.from(document.querySelectorAll('#rec-list .rec-check:checked')).map((el) => el.value);
    if (ids.length === 0) {
      showToast('Select one or more proposals first', 'info');
      return;
    }
    const { observer, role } = getObserverParams();
    const res = await api('/api/reconcile/apply', 'POST', { proposalIds: ids, observer, role });
    if (res.state) applyState(res.state, true);
    renderReconciliationPane(res);
    if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
    showToast('Applied Selected Proposals', 'ok', `${res.applied?.length ?? 0} applied in undoable batch ${res.batchId || ''}`);
  }),
);

document.getElementById('rec-btn-apply-hi')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Applying...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/reconcile/apply', 'POST', { applyHighConfidence: true, minConfidence: 0.85, observer, role });
    if (res.state) applyState(res.state, true);
    renderReconciliationPane(res);
    if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
    showToast(
      'High-Confidence Proposals Applied',
      res.applied?.length > 0 ? 'ok' : 'info',
      `${res.applied?.length ?? 0} applied${res.batchId ? ` (batch ${res.batchId})` : ''}.`,
    );
  }),
);

document.getElementById('rec-btn-undo')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Undoing...', async () => {
    const { observer, role } = getObserverParams();
    const res = await api('/api/reconcile/undo', 'POST', { observer, role });
    if (res.state) applyState(res.state, true);
    renderReconciliationPane(res);
    if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
    showToast('Reconciliation Undone', 'info', `Restored batch ${res.undoneBatchId || ''}.`);
  }),
);

document.getElementById('sleep-btn-step')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Stepping...', async () => {
    const { observer, role } = getObserverParams();
    const cfg = readSleepConfigFromDom();
    const res = await api('/api/sleep-cycle', 'POST', { action: 'step', ...cfg, observer, role });
    if (res.state) applyState(res.state, true);
    window.OdinKnowledgeMap?.emitThinkingPulse?.('sleep');
    if (res.reconcile) renderReconciliationPane(res.reconcile);
    if (res.status) renderSleepCyclePane(res.status);
    if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
    const qNote = res.dequeuedWhisper ? `, queue#1=${res.dequeuedWhisper.label} (${res.dequeuedWhisper.status})` : '';
    const ds = res.displayState || (res.progressed ? 'progressed' : 'idle');
    const toastKind = ds === 'capped' || ds === 'waiting_on_model' ? 'warn' : ds === 'idle' ? 'info' : 'ok';
    showToast(
      `Sleep Cycle #${res.cycle ?? 1}: ${ds}`,
      toastKind,
      `${res.displayReason || ''}${qNote}`,
    );
  }),
);

document.getElementById('sleep-btn-start')?.addEventListener('click', async () => {
  const cfg = readSleepConfigFromDom();
  const res = await api('/api/sleep-cycle', 'POST', { action: 'start', ...cfg });
  if (res.status) renderSleepCyclePane(res.status);
  if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
  showToast('Closed-Loop Sleep Cycle Started', 'ok', `Running on Main Whisper Queue • policy=${cfg.commitPolicy}, maxCycles=${cfg.maxCycles}`);
});

document.getElementById('sleep-btn-stop')?.addEventListener('click', async () => {
  const res = await api('/api/sleep-cycle', 'POST', { action: 'stop' });
  stopSleepPolling();
  if (res.status) renderSleepCyclePane(res.status);
  if (res.whispers) renderWhispersPane({ whispers: res.whispers, runner: res.runner });
  showToast('Sleep Cycle Stopped', 'info');
});

let lastSleepTelemetry = null;

function renderSleepTelemetryPanel(tel) {
  if (!tel) return;
  lastSleepTelemetry = tel;
  const panel = document.getElementById('sleep-telemetry-panel');
  const body = document.getElementById('sleep-telemetry-body');
  const pill = document.getElementById('sleep-tel-summary-pill');
  if (!panel || !body) return;

  const tm = tel.transducerMetrics ?? {};
  const cq = tel.canonQuality ?? {};
  if (pill) {
    const passStr = tm.acceptanceRatePct !== null && tm.acceptanceRatePct !== undefined ? ` • Pass ${tm.acceptanceRatePct}%` : '';
    pill.textContent = `${tel.totalEventsLogged ?? 0} logged events • Avg ${tm.avgLatencyMs ?? 0}ms (P95 ${tm.p95LatencyMs ?? 0}ms)${passStr}`;
  }

  const paretoPills = (tel.rejectionPareto ?? [])
    .map((p) => `<span class="pill crimson" style="font-size:10px;">${escapeHtml(p.category)}: ${p.count}</span>`)
    .join(' ');
  const sigPills = Object.entries(cq.cardSigDistribution ?? {})
    .map(([k, v]) => `<span class="pill cyan" style="font-size:10px;">${escapeHtml(k)}: ${v}</span>`)
    .join(' ');
  const verbPills = Object.entries(cq.linkVerbDistribution ?? {})
    .map(([k, v]) => `<span class="pill teal" style="font-size:10px;">${escapeHtml(k)}: ${v}</span>`)
    .join(' ');

  const recentCalls = (tel.recentTransducerEvents ?? []).slice(0, 10);
  const deferredRows = (tel.liveDeferredItems ?? []).slice(0, 10);
  const sysCountsPills = Object.entries(tel.systemActionCounts ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `<span class="pill cyan" style="font-size:10px;">${escapeHtml(k)}: ${v}</span>`)
    .join(' ');
  const goapPlanRows = (tel.recentGoapPlans ?? []).slice(0, 8);
  const sysEvents = (tel.recentSystemEvents ?? []).slice(0, 20);

  body.innerHTML = `
    <div class="row" style="gap:6px; flex-wrap:wrap;">
      <span class="pill safe">Cards: ${cq.cards ?? 0}</span>
      <span class="pill teal">Synsets: ${cq.totalSynsets ?? 0} (${cq.verifiedLearnedCount ?? 0} learned · ${cq.autoHypernymStubCount ?? 0} stubs)</span>
      <span class="pill gold">Refinery SFT: ${cq.refineryTotal ?? 0}</span>
      <span class="pill ${cq.corruptedGlossCards?.length ? 'crimson' : 'safe'}">Corrupted Glosses: ${cq.corruptedGlossCards?.length ?? 0}</span>
      <span class="pill ${cq.templateDriftConceptCards?.length ? 'warn' : 'safe'}">Template Drift: ${cq.templateDriftConceptCards?.length ?? 0}</span>
    </div>
    <div>
      <div class="field-label">All-Systems Observed Actions</div>
      <div class="row" style="gap:5px; flex-wrap:wrap; margin-top:3px;">${sysCountsPills || '<span class="muted">No system events yet</span>'}</div>
    </div>
    ${goapPlanRows.length > 0
      ? `<details open>
            <summary style="font-size:11.5px; font-weight:700; cursor:pointer;">STRIPS / GOAP Plans (${goapPlanRows.length})</summary>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              ${goapPlanRows
        .map(
          (gp) => `<div class="telemetry-block" style="padding:6px 8px; font-size:11px;">
                    <strong>${escapeHtml(gp.system)}</strong> <span class="pill gold" style="font-size:9.5px;">${escapeHtml(gp.goalId || 'goal')}</span>
                    <span class="muted">${escapeHtml((gp.timestamp || '').slice(11, 19))}</span>
                    <div class="muted" style="margin-top:2px; font-family:var(--mono); font-size:10px;">${escapeHtml((gp.steps ?? []).join(' -> ') || 'idle')}</div>
                  </div>`,
        )
        .join('')}
            </div>
          </details>`
      : ''
    }
    ${sysEvents.length > 0
      ? `<details open>
            <summary style="font-size:11.5px; font-weight:700; cursor:pointer;">All-Systems Action Feed (${sysEvents.length} recent)</summary>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px; max-height:220px; overflow-y:auto;">
              ${sysEvents
        .map(
          (ev) => `<div class="telemetry-block" style="padding:5px 8px; font-size:11px;">
                    <div class="row" style="justify-content:space-between;">
                      <span><span class="pill teal" style="font-size:9.5px;">${escapeHtml(ev.system)}</span> <strong>${escapeHtml(ev.stage || ev.eventType)}</strong></span>
                      <span class="muted">${escapeHtml((ev.timestamp || '').slice(11, 19))}${ev.durationMs !== null && ev.durationMs !== undefined ? ` · ${ev.durationMs}ms` : ''}</span>
                    </div>
                    <div class="muted" style="margin-top:2px;">${escapeHtml(ev.summary || '')}</div>
                  </div>`,
        )
        .join('')}
            </div>
          </details>`
      : ''
    }
    <div>
      <div class="field-label">Card SIG Distribution</div>
      <div class="row" style="gap:5px; flex-wrap:wrap; margin-top:3px;">${sigPills || '<span class="muted">None</span>'}</div>
    </div>
    <div>
      <div class="field-label">Semantic Link Axis &amp; Verb Distribution</div>
      <div class="row" style="gap:5px; flex-wrap:wrap; margin-top:3px;">${verbPills || '<span class="muted">No links yet</span>'}</div>
    </div>
    <div>
      <div class="field-label">Verifier Rejection &amp; Quarantine Pareto Breakdown</div>
      <div class="row" style="gap:5px; flex-wrap:wrap; margin-top:3px;">${paretoPills || '<span class="pill safe" style="font-size:10px;">0 active rejections</span>'}</div>
    </div>
    ${deferredRows.length > 0
      ? `<details open>
            <summary style="font-size:11.5px; font-weight:700; cursor:pointer;">Quarantined / Flagged Whispers (${deferredRows.length})</summary>
            <div style="display:flex; flex-direction:column; gap:4px; margin-top:6px;">
              ${deferredRows
        .map(
          (d) => `<div class="telemetry-block" style="padding:6px 8px; font-size:11px;">
                    <strong>${escapeHtml(d.term)}</strong> <span class="pill crimson" style="font-size:9.5px;">${escapeHtml(d.bucket)}</span>
                    <span class="muted">(${escapeHtml(d.whisperId)})</span>
                    <div class="muted" style="margin-top:2px;">${escapeHtml(d.error)}</div>
                  </div>`,
        )
        .join('')}
            </div>
          </details>`
      : ''
    }
    ${recentCalls.length > 0
      ? `<details>
            <summary style="font-size:11.5px; font-weight:700; cursor:pointer;">Recent 0.5B Transducer Prompt &amp; Raw Output Traces (${recentCalls.length})</summary>
            <div style="display:flex; flex-direction:column; gap:6px; margin-top:6px;">
              ${recentCalls
        .map(
          (ev) => `<div class="telemetry-block" style="padding:6px 8px; font-size:11px;">
                    <div class="row" style="justify-content:space-between;">
                      <span><strong>${escapeHtml(ev.target)}</strong> <span class="pill ${ev.outcome === 'accepted' || ev.outcome === 'staged' ? 'safe' : 'crimson'}" style="font-size:9.5px;">${escapeHtml(ev.outcome)}${ev.rejectionCategory ? ` · ${escapeHtml(ev.rejectionCategory)}` : ''}</span></span>
                      <span class="muted">${ev.latencyMs ?? 0} ms • ${escapeHtml((ev.timestamp || '').slice(11, 19))}</span>
                    </div>
                    ${ev.errorReason ? `<div style="color:#fca5a5; margin-top:2px;">${escapeHtml(ev.errorReason)}</div>` : ''}
                    <div class="muted" style="margin-top:3px; font-family:var(--mono); font-size:10px;">Raw LM: ${escapeHtml(String(ev.rawResponse || '').slice(0, 220))}</div>
                  </div>`,
        )
        .join('')}
            </div>
          </details>`
      : ''
    }
  `;
}

async function loadSleepTelemetry({ showPanel = true } = {}) {
  const res = await api('/api/sleep-cycle/telemetry', 'GET');
  const panel = document.getElementById('sleep-telemetry-panel');
  if (showPanel && panel) panel.style.display = 'block';
  if (res.telemetry) renderSleepTelemetryPanel(res.telemetry);
  return res.telemetry;
}

document.getElementById('sleep-btn-telemetry')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Analyzing...', async () => {
    await loadSleepTelemetry({ showPanel: true });
  }),
);

document.getElementById('sleep-tel-refresh')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Refreshing...', async () => {
    await loadSleepTelemetry({ showPanel: true });
  }),
);

async function copySleepTelemetryMarkdown() {
  const tel = lastSleepTelemetry || (await loadSleepTelemetry({ showPanel: true }));
  if (!tel?.markdownReport) return;
  const ok = await copyToClipboard(tel.markdownReport);
  showToast(ok ? 'Copied Sleep Tuning Report' : 'Copy Failed', ok ? 'ok' : 'error', 'Ready to paste for analysis.');
}

document.getElementById('sleep-btn-copy-telemetry')?.addEventListener('click', copySleepTelemetryMarkdown);
document.getElementById('sleep-tel-copy')?.addEventListener('click', copySleepTelemetryMarkdown);

document.getElementById('sleep-tel-clear')?.addEventListener('click', async () => {
  const res = await api('/api/sleep-cycle/telemetry/clear', 'POST', { clearDisk: true });
  if (res.telemetry) renderSleepTelemetryPanel(res.telemetry);
  showToast('Sleep Telemetry Cleared', 'info');
});

document.getElementById('sleep-tel-close')?.addEventListener('click', () => {
  const panel = document.getElementById('sleep-telemetry-panel');
  if (panel) panel.style.display = 'none';
});

// Boot
window.OdinObservatory = {
  getObserverParams,
  switchWorkspace,
  switchYggSubtab,
  openCardInWorkbench,
  inspectLexiconConcept,
  loadWhispersPane,
  applyState,
  showToast,
};

syncLoopbackControlsToDom();
syncChatBackendModeUi();
autoDetectLoopbackLm();
api('/api/state').then((st) => {
  applyState(st, true);
  refreshPantheonAndHeap();
  loadChatHistory();
});

// ── Live Progress Stream & Cooperative Stop ──────────────────────────────────
let lastProgressWasActive = false;
let progressHideTimer = null;

function formatJobPhaseLabel(phase) {
  const map = {
    reading_text: 'Reading Text',
    reading_files: 'Reading Files',
    creating_cards: 'Creating Cards',
    linking_ideas: 'Linking Ideas',
    sleep_hygiene: 'Sleep Hygiene',
    sleep_consolidate: 'Consolidating',
    sleep_whisper_queue: 'Checking Whispers',
    sleep_discovery: 'Discovering Links',
    sleep_synthesis: 'Synthesizing',
    completed: 'Complete',
    stopped: 'Stopped',
    failed: 'Failed',
    idle: 'Idle',
  };
  return map[phase] || String(phase || 'Working');
}

function formatJobByteCount(bytes) {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function renderJobProgress(job) {
  const bar = document.getElementById('global-job-progress-bar');
  if (!bar || !job) return;
  const phaseEl = document.getElementById('job-progress-phase');
  const countsEl = document.getElementById('job-progress-counts');
  const msgEl = document.getElementById('job-progress-message');
  const fillEl = document.getElementById('job-progress-fill');
  const stopBtn = document.getElementById('btn-stop-active-job');

  const filesDone = Number(job.filesDone) || 0;
  const totalFiles = Number(job.totalFiles) || 0;
  const bytesDone = Number(job.bytesDone) || 0;
  const totalBytes = Number(job.totalBytes) || 0;
  const filePart = totalFiles > 0 ? `Files: ${filesDone}/${totalFiles} • ` : '';
  const bytePart = totalBytes > 0 ? `Bytes: ${formatJobByteCount(bytesDone)}/${formatJobByteCount(totalBytes)} • ` : '';

  if (job.active) {
    if (progressHideTimer) {
      clearTimeout(progressHideTimer);
      progressHideTimer = null;
    }
    lastProgressWasActive = true;
    bar.style.display = 'flex';
    if (phaseEl) {
      phaseEl.textContent = job.stopRequested ? 'Stopping...' : formatJobPhaseLabel(job.phase);
      phaseEl.className = `pill ${job.stopRequested ? 'warn' : 'cyan'}`;
    }
    const elapsedSec = ((Number(job.elapsedMs) || 0) / 1000).toFixed(1);
    const chunkPart = job.totalChunks > 0 ? ` • Chunks: ${job.chunksDone}/${job.totalChunks}` : '';
    if (countsEl) {
      countsEl.textContent = `${filePart}${bytePart}Cards: ${job.cardsSoFar ?? 0} • Links: ${job.linksSoFar ?? 0}${chunkPart} • Elapsed: ${elapsedSec}s`;
    }
    if (msgEl) msgEl.textContent = job.message || '';
    if (fillEl) {
      if (totalBytes > 0) {
        const pct = Math.max(5, Math.min(100, Math.round((bytesDone / totalBytes) * 100)));
        fillEl.classList.remove('indeterminate');
        fillEl.style.width = `${pct}%`;
      } else if (totalFiles > 0) {
        const pct = Math.max(5, Math.min(100, Math.round((filesDone / totalFiles) * 100)));
        fillEl.classList.remove('indeterminate');
        fillEl.style.width = `${pct}%`;
      } else if (job.totalChunks > 0) {
        const pct = Math.max(5, Math.min(100, Math.round((job.chunksDone / job.totalChunks) * 100)));
        fillEl.classList.remove('indeterminate');
        fillEl.style.width = `${pct}%`;
      } else {
        fillEl.classList.add('indeterminate');
      }
    }
    if (stopBtn) {
      stopBtn.disabled = Boolean(job.stopRequested);
      stopBtn.textContent = job.stopRequested ? 'Stopping...' : 'Stop';
    }
    return;
  }

  if (lastProgressWasActive) {
    lastProgressWasActive = false;
    if (phaseEl) {
      phaseEl.textContent = formatJobPhaseLabel(job.phase);
      phaseEl.className = `pill ${job.phase === 'stopped' ? 'warn' : job.phase === 'failed' ? 'crimson' : 'safe'}`;
    }
    if (msgEl) msgEl.textContent = job.message || '';
    if (fillEl) {
      fillEl.classList.remove('indeterminate');
      fillEl.style.width = '100%';
    }
    if (stopBtn) {
      stopBtn.disabled = true;
      stopBtn.textContent = 'Stop';
    }
    progressHideTimer = setTimeout(() => {
      bar.style.display = 'none';
      progressHideTimer = null;
    }, 2200);
    if (job.phase === 'stopped') {
      api('/api/state').then((st) => applyState(st, false)).catch(() => { });
    }
  } else {
    bar.style.display = 'none';
  }
}

async function requestStopRunningJobFromUi(triggerBtn = null) {
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = 'Stopping...';
  }
  try {
    const res = await api('/api/jobs/stop', 'POST', {});
    if (res.job) renderJobProgress(res.job);
    showToast('Stopping Active Job', 'warn', 'Waiting for current chunk to finish and roll back cleanly...');
  } catch {
    // Error toast is handled by api()
  }
}

document.getElementById('btn-watch-live-map')?.addEventListener('click', () => {
  switchWorkspace('kmap');
  window.OdinKnowledgeMap?.beginLiveIngest?.({ label: 'Live Knowledge Map' });
});

document.getElementById('btn-stop-active-job')?.addEventListener('click', () => {
  requestStopRunningJobFromUi(document.getElementById('btn-stop-active-job'));
});

document.getElementById('kmap-live-stop-btn')?.addEventListener('click', () => {
  requestStopRunningJobFromUi(document.getElementById('kmap-live-stop-btn'));
});

if (typeof EventSource !== 'undefined') {
  const progressSource = new EventSource('/api/progress');
  progressSource.onmessage = (event) => {
    try {
      const snapshot = JSON.parse(event.data);
      renderJobProgress(snapshot);
      if (snapshot.type === 'graph_batch') {
        window.OdinKnowledgeMap?.appendLiveGraphBatch?.(snapshot);
      } else if (snapshot.active && (snapshot.kind === 'ingest' || snapshot.kind === 'files')) {
        window.OdinKnowledgeMap?.updateLiveIngestStatus?.(snapshot);
      } else if (!snapshot.active && (snapshot.phase === 'completed' || snapshot.phase === 'stopped' || snapshot.phase === 'failed')) {
        window.OdinKnowledgeMap?.endLiveIngest?.(snapshot);
      }
    } catch {
      // ignore malformed keep-alive/frame
    }
  };
}
