// @target: /apps/observatory/app.js [new file] | @lang: javascript | @theory: User Interface & Observability
// @intent: Client controller for Odin Dev Observatory, Yggdrasil Document Uploader, Core Workbench, and AI-Ready Error Reporter.

let appState = null;
let activeWorkspace = 'brain';
let activeTab = 'brain';
let selectedNode = 'norn';

const yggQueue = [];
let yggQueueSeq = 0;
let yggDraftPlan = null;
let yggLastCommit = null;
let selectedBenchmarkIdx = 0;
let expandAllBenchmarkProofs = false;

const wbState = {
  search: '',
  sigFilter: 'ALL',
  selectedNuid: null,
  detail: null,
  isNewCard: false,
  draftFields: [],
  draftCard: null,
};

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
  } catch {}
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
    res = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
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
    // Refresh error counter & error list in background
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
      .catch(() => {});
    const wrapped = new Error(errMsg);
    wrapped.handledByObservatory = true;
    throw wrapped;
  }

  return data;
}

// ── Navigation & Workspace Switching ─────────────────────────────────────────

function switchWorkspace(name) {
  activeWorkspace = name;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.getAttribute('data-workspace') === name);
  });
  document.querySelectorAll('.workspace').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `ws-${name}`);
  });
  if (appState) {
    renderActiveWorkspace();
  }
}

document.querySelectorAll('.nav-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchWorkspace(btn.getAttribute('data-workspace'));
  });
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

function animateStagePulses(stage) {
  if (stage === 'yggdrasil-planned' || stage === 'yggdrasil-committed') {
    spawnPulse('axon-yggdrasil-textacy', '#14b8a6');
    setTimeout(() => spawnPulse('axon-textacy-muninn', '#22d3ee'), 180);
    setTimeout(() => spawnPulse('axon-muninn-huginn', '#10b981'), 340);
    if (stage === 'yggdrasil-committed') {
      setTimeout(() => spawnPulse('axon-core-journal', '#10b981'), 500);
    }
  } else if (stage === 'ingested') {
    spawnPulse('axon-textacy-muninn', '#22d3ee');
    setTimeout(() => spawnPulse('axon-muninn-huginn', '#10b981'), 220);
  } else if (stage === 'swarmed') {
    spawnPulse('axon-huginn-drives', '#a78bfa');
    spawnPulse('axon-huginn-norn', '#f5b841');
    setTimeout(() => {
      spawnPulse('axon-norn-alpha', '#ef4444');
      spawnPulse('axon-norn-beta', '#22d3ee');
      spawnPulse('axon-norn-gamma', '#f5b841');
      spawnPulse('axon-norn-tracery', '#f5b841');
    }, 250);
  } else if (stage === 'merged' || stage === 'undone') {
    spawnPulse('axon-winner-core', '#f5b841');
    setTimeout(() => spawnPulse('axon-core-journal', '#10b981'), 240);
  }
}

function renderTopMetrics(st) {
  document.getElementById('metric-cards').textContent = `Cards: ${st.systemHealth?.totalCards ?? st.cards?.length ?? 0}`;
  document.getElementById('metric-links').textContent = `Links: ${st.systemHealth?.totalLinks ?? st.links?.length ?? 0}`;
  document.getElementById('metric-tick').textContent = `Tick: ${st.tick}`;
  document.getElementById('metric-hash').textContent = `Canon: ${st.canonicalHash.slice(0, 8)}`;

  if (st.compression) {
    document.getElementById('metric-compression').textContent =
      `Tokens: ${st.compression.loreScriptTokens} vs ${st.compression.rawTokens} (-${st.compression.tokenSavingsPct}%)`;
  } else {
    document.getElementById('metric-compression').textContent = 'Tokens: --';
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

  const yggBatches = st.yggdrasilHistory?.length ?? 0;
  const totalCards = st.cards?.length ?? 0;
  document.getElementById('sub-yggdrasil').textContent = `${yggBatches} batch / ${totalCards} cards`;

  if (st.compression) {
    document.getElementById('sub-muninn').textContent = `-${st.compression.tokenSavingsPct}% tokens`;
  } else {
    document.getElementById('sub-muninn').textContent = 'idle';
  }

  if (st.textacy) {
    document.getElementById('sub-textacy').textContent = `${st.textacy.entities.length} SIGs / ${st.textacy.svoTriples.length} SVO`;
  } else {
    document.getElementById('sub-textacy').textContent = '0 SIGs / 0 SVO';
  }

  const huginnBadge = document.getElementById('huginn-status');
  if (!st.observerView.allowed) {
    huginnBadge.className = 'pill crimson';
    huginnBadge.textContent = `Huginn Blocked (${st.observerView.observer})`;
    document.getElementById('sub-huginn').textContent = 'FAIL-CLOSED LOCKED';
    document.querySelector('[data-node="huginn"] .node-ring').setAttribute('stroke', '#ef4444');
  } else if (st.observerView.secretVisible) {
    huginnBadge.className = 'pill safe';
    huginnBadge.textContent = 'Huginn Secrets: Author Clearance';
    document.getElementById('sub-huginn').textContent = 'Full Author View';
    document.querySelector('[data-node="huginn"] .node-ring').setAttribute('stroke', '#10b981');
  } else {
    huginnBadge.className = 'pill cyan';
    huginnBadge.textContent = 'Huginn Filtered: Secrets Stripped';
    document.getElementById('sub-huginn').textContent = 'Secrets Stripped';
    document.querySelector('[data-node="huginn"] .node-ring').setAttribute('stroke', '#22d3ee');
  }

  const weightsJson = st.observerView.focalFields?.odin_drive_weights_json;
  if (weightsJson) {
    try {
      const w = JSON.parse(weightsJson);
      document.getElementById('sub-drives').textContent = `S:${w.safety ?? '-'} C:${w.curiosity ?? '-'}`;
    } catch {}
  }

  document.getElementById('sub-journal').textContent = `seq:${st.journalCount} (${st.journalValid ? 'VALID' : 'ERR'})`;

  const axonIds = [
    'axon-yggdrasil-textacy',
    'axon-textacy-muninn',
    'axon-muninn-huginn',
    'axon-huginn-drives',
    'axon-huginn-norn',
    'axon-drives-norn',
    'axon-norn-alpha',
    'axon-norn-beta',
    'axon-norn-gamma',
    'axon-winner-core',
    'axon-norn-tracery',
    'axon-core-journal',
  ];
  axonIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.className.baseVal = 'axon';
  });

  if (st.stage !== 'idle') {
    if (st.stage.startsWith('yggdrasil') || yggBatches > 0) {
      document.getElementById('axon-yggdrasil-textacy').classList.add('active-teal');
    }
    document.getElementById('axon-textacy-muninn').classList.add('active-cyan');
    document.getElementById('axon-muninn-huginn').classList.add(st.observerView.allowed ? 'active-emerald' : 'failed');
    document.getElementById('axon-core-journal').classList.add('active-emerald');
  }

  const branchMap = st.swarm?.branches ?? [];
  const winIdx = branchMap.findIndex((b) => b.branchId === st.swarm?.winnerBranchId);
  const winnerAxonEl = document.getElementById('axon-winner-core');
  if (winnerAxonEl) {
    const winnerPaths = [
      'M 790 155 C 690 220, 560 280, 485 385',
      'M 790 295 C 680 340, 550 355, 485 385',
      'M 790 435 C 680 505, 535 450, 485 385',
    ];
    winnerAxonEl.setAttribute('d', winnerPaths[winIdx >= 0 ? winIdx : 2]);
  }
  const bAxons = ['axon-norn-alpha', 'axon-norn-beta', 'axon-norn-gamma'];
  for (let i = 0; i < 3; i += 1) {
    const titleEl = document.getElementById(`b${i}-title`);
    const subEl = document.getElementById(`b${i}-sub`);
    const rect = document.querySelector(`#node-branch-${i} .node-ring`);
    const b = branchMap[i];
    if (!b) {
      titleEl.textContent = `SPECULATIVE ${String.fromCharCode(65 + i)}`;
      subEl.textContent = 'Ready to fork';
      rect.setAttribute('stroke', '#334155');
    } else {
      titleEl.textContent = b.branchId.toUpperCase();
      subEl.textContent = `${b.score.totalScore}/100 • ${b.score.verdict.replace('_', ' ')}`;
      const isWinner = b.branchId === st.swarm.winnerBranchId;
      const ax = document.getElementById(bAxons[i]);
      if (b.score.verdict === 'failed') {
        rect.setAttribute('stroke', '#ef4444');
        ax.classList.add('failed');
      } else if (isWinner) {
        rect.setAttribute('stroke', '#f5b841');
        ax.classList.add('active-gold');
      } else {
        rect.setAttribute('stroke', '#22d3ee');
        ax.classList.add('active-cyan');
      }
    }
  }

  if (st.swarm?.winnerBranchId) {
    document.getElementById('axon-huginn-drives').classList.add('active-cyan');
    document.getElementById('axon-huginn-norn').classList.add('active-gold');
    document.getElementById('axon-norn-tracery').classList.add('active-gold');
    if (st.stage === 'merged') {
      document.getElementById('axon-winner-core').classList.add('active-gold');
    }
  }

  const voiceEl = document.getElementById('voice-output');
  if (st.lastSynthesis?.prose) {
    const msg = `[${st.lastSynthesis.mode}] ${st.lastSynthesis.prose}`;
    voiceEl.textContent = msg;
    voiceEl.title = `${msg} (Click to expand/collapse)`;
  } else if (voiceEl) {
    voiceEl.textContent = 'Tracery Voice idle — click "Deploy Sub-Agents" or "Synthesize" to generate grounded output.';
    voiceEl.title = '';
    voiceEl.classList.remove('expanded');
  }
}

function renderInspector(st) {
  const container = document.getElementById('inspector-scroll');

  if (activeTab === 'trace') {
    const items = st.pipelineTrace ?? [];
    container.innerHTML = items.length === 0
      ? '<div class="telemetry-block muted">No pipeline trace events yet.</div>'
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
        <div class="telemetry-title"><span>Token Compression Proof</span><span class="badge-ok">${c ? '-' + c.tokenSavingsPct + '% tokens' : '--'}</span></div>
        <div class="kv-row"><span>Raw Prose Tokens / Bytes</span><span>${c?.rawTokens ?? 0} tok / ${c?.rawBytes ?? 0} B</span></div>
        <div class="kv-row"><span>LoreScript Compressed</span><span>${c?.loreScriptTokens ?? 0} tok / ${c?.loreScriptBytes ?? 0} B</span></div>
        <div class="kv-row"><span>Huginn @LORE_CONTEXT 1</span><span>${c?.loreContextTokens ?? 0} tok (${st.observerView.allowed ? 'Allowed' : 'Blocked'})</span></div>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Huginn Epistemic @LORE_CONTEXT 1</span><span class="${st.observerView.secretVisible ? 'badge-warn' : 'badge-ok'}">${st.observerView.secretVisible ? 'SECRET VISIBLE' : 'SECRET STRIPPED'}</span></div>
        <pre class="code">${escapeHtml(st.observerView.loreContextText || '(Fail-closed: observer has no epistemic link to this node)')}</pre>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>LoreScript IR (From Textacy)</span><span></span></div>
        <pre class="code">${escapeHtml(st.textacy?.loreScriptContext || '')}</pre>
      </div>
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

  // Default tab: Brain Inspector
  let html = '';
  if (selectedNode === 'yggdrasil') {
    const lp = st.lastYggdrasilPlan;
    html = `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>YGGDRASIL IMPORT TREE</span><span class="badge-ok">${st.yggdrasilHistory?.length ?? 0} batches</span></div>
        <div class="kv-row"><span>Last Dry-Run Plan</span><span>${lp ? `${lp.cardCount} cards, ${lp.linkCount} links` : 'None yet'}</span></div>
        <div class="kv-row"><span>Collisions / TBDs</span><span>${lp ? `${lp.collisionCount} / ${lp.tbdCount}` : '--'}</span></div>
        <div style="margin-top:8px;"><button class="teal sm" id="insp-open-ygg">Open Yggdrasil Import Wizard →</button></div>
      </div>
    `;
    container.innerHTML = html;
    document.getElementById('insp-open-ygg')?.addEventListener('click', () => switchWorkspace('yggdrasil'));
    return;
  }

  if (selectedNode.startsWith('branch-') && st.swarm?.branches) {
    const idx = Number(selectedNode.split('-')[1]);
    const b = st.swarm.branches[idx];
    if (b) {
      const badgeClass = b.score.verdict === 'overwhelming_success' ? 'badge-ok' : b.score.verdict === 'failed' ? 'badge-fail' : 'badge-warn';
      html += `
        <div class="telemetry-block">
          <div class="telemetry-title"><span>${escapeHtml(b.name)}</span><span class="${badgeClass}">${b.score.totalScore}/100 (${escapeHtml(b.score.verdict)})</span></div>
          <div class="kv-row"><span>Drive / Goal</span><span>${escapeHtml(b.selectedDriveId ?? 'none')} → ${escapeHtml(b.selectedGoalId ?? 'none')}</span></div>
          <div class="kv-row"><span>Norn GOAP Chain</span><span>${escapeHtml(b.planSteps.join(' -> ') || '(Blocked)')}</span></div>
          <div class="kv-row"><span>Scores (G / S / E)</span><span>${b.score.goalScore} / ${b.score.safetyScore} / ${b.score.efficiencyScore}</span></div>
          <pre class="code" style="margin-top:8px; color:#94a3b8;">${escapeHtml(b.score.reasons.join('\n'))}</pre>
        </div>
        <div class="telemetry-block">
          <div class="telemetry-title"><span>Speculative Diffs on Branch</span><span>${b.changes.length} commits</span></div>
          <pre class="code">${escapeHtml(JSON.stringify(b.changes.flatMap((c) => c.fieldDiffs), null, 2))}</pre>
        </div>
      `;
    }
  }

  if (!html) {
    const entitiesSummary = (st.textacy?.entities ?? [])
      .map((e) => `${e.name} -> @${e.sig} (${Math.round(e.confidence * 100)}%)`)
      .join('\n');
    const winner = st.swarm?.branches?.find((b) => b.branchId === st.swarm?.winnerBranchId);
    html += `
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Region: ${escapeHtml(selectedNode.toUpperCase())}</span><span class="badge-ok">Stage: ${escapeHtml(st.stage)}</span></div>
        <div class="kv-row"><span>Focal Entity</span><span>${escapeHtml(st.scenario.focalNuid)}</span></div>
        <div class="kv-row"><span>Swarm Canon Safety</span><span>${st.swarm ? (st.swarm.mainCanonHashBefore === st.swarm.mainCanonHashAfter ? '0 Pollution' : 'Merged') : 'Idle'}</span></div>
        <div class="kv-row"><span>Winning Branch</span><span>${winner ? `${escapeHtml(winner.branchId)} (${winner.score.totalScore}/100)` : 'Run swarm to compare'}</span></div>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Textacy + 80-SIG Utility Classifier</span><span></span></div>
        <pre class="code">${escapeHtml(entitiesSummary || 'No entities ingested')}</pre>
      </div>
      <div class="telemetry-block">
        <div class="telemetry-title"><span>Core Odin Parameters (Visible to Observer)</span><span></span></div>
        <pre class="code">${escapeHtml(JSON.stringify(st.observerView.focalFields, null, 2))}</pre>
      </div>
    `;
  }
  container.innerHTML = html;
}

// ── Workspace 2: Yggdrasil Document Import Wizard ────────────────────────────

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error(`Failed reading file ${file.name}`));
    reader.readAsDataURL(file);
  });
}

async function queueBrowserFiles(fileList) {
  for (const file of Array.from(fileList)) {
    const lower = file.name.toLowerCase();
    yggQueueSeq += 1;
    if (lower.endsWith('.md') || lower.endsWith('.markdown') || lower.endsWith('.txt')) {
      const text = await file.text();
      yggQueue.push({
        id: `qf-${yggQueueSeq}`,
        name: file.name,
        size: file.size,
        format: lower.endsWith('.txt') ? 'txt' : 'md',
        text,
      });
    } else {
      const contentBase64 = await readFileAsBase64(file);
      yggQueue.push({
        id: `qf-${yggQueueSeq}`,
        name: file.name,
        size: file.size,
        format: lower.endsWith('.pdf') ? 'pdf' : 'other',
        contentBase64,
      });
    }
  }
  renderYggQueue();
}

function renderYggQueue() {
  const listEl = document.getElementById('ygg-queue-list');
  const countEl = document.getElementById('ygg-queue-count');
  const planBtn = document.getElementById('ygg-btn-plan');
  if (planBtn) planBtn.disabled = yggQueue.length === 0;
  countEl.textContent = `${yggQueue.length} file${yggQueue.length === 1 ? '' : 's'}`;
  if (yggQueue.length === 0) {
    listEl.innerHTML = '<div class="muted" style="font-size:11.5px;">No files queued yet. Drop .md, .txt, or .pdf above or load samples.</div>';
    return;
  }
  listEl.innerHTML = yggQueue.map((item) => `
    <div class="file-queue-item">
      <div style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
        <span class="pill teal" style="padding:1px 6px; font-size:10px;">.${escapeHtml(item.format)}</span>
        <span style="margin-left:5px;">${escapeHtml(item.name)}</span>
        <span class="muted" style="font-size:10px;">(${Math.max(1, Math.round(item.size / 1024))} KB)</span>
      </div>
      <button class="sm crimson" data-remove-file="${escapeHtml(item.id)}">Remove</button>
    </div>
  `).join('');
  listEl.querySelectorAll('[data-remove-file]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-remove-file');
      const idx = yggQueue.findIndex((f) => f.id === id);
      if (idx >= 0) yggQueue.splice(idx, 1);
      renderYggQueue();
    });
  });
}

function renderYggdrasilWorkspace(st) {
  renderYggQueue();
  const commitBtn = document.getElementById('ygg-btn-commit');
  const checkedCount = yggDraftPlan ? yggDraftPlan.editableCards.filter((c) => c.include).length : 0;
  commitBtn.disabled = !yggDraftPlan || checkedCount === 0;
  commitBtn.textContent = checkedCount > 0 ? `2. Commit ${checkedCount} Checked Card${checkedCount === 1 ? '' : 's'} to Core` : '2. Commit Checked Cards to Core';

  const pane = document.getElementById('ygg-results-pane');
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
            ? `Committed ${c.importedNuids.length} card(s) directly in Discovery mode. Click any NUID below to inspect it in Core Workbench:`
            : `Staged ${c.proposals.length} proposal(s) in Outline mode. Approve them in Core Workbench -> Pending Proposals.`}
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">${linksList || '<span class="muted">See Pending Proposals in Core Workbench.</span>'}</div>
      </div>
    `);
  }

  if (!yggDraftPlan) {
    chunks.push(`
      <div class="panel-card">
        <div class="panel-title">Ready to Plan a Yggdrasil Import</div>
        <p class="muted" style="margin:0;">
          1. Drop <strong>.md</strong>, <strong>.txt</strong>, or <strong>.pdf</strong> documents in the left panel (or click <strong>Load Sample Docs</strong>).<br/>
          2. Click <strong>1. Dry-Run Plan (0 Writes)</strong> to extract entities, classify 80-SIG types, detect collisions &amp; <code>[TBD]</code> gaps without touching your world.<br/>
          3. Edit titles/types or uncheck cards, then click <strong>2. Commit Checked Cards to Core</strong>.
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
    chunks.push(`
      <div class="panel-card">
        <div class="panel-header">
          <span class="panel-title">Proposed Cards Preview (Editable Before Commit)</span>
          <div class="row">
            <button class="sm" id="ygg-check-all">Check All</button>
            <button class="sm" id="ygg-uncheck-all">Uncheck All</button>
          </div>
        </div>
        ${editableCards.length === 0 ? '<div class="muted">No cards extracted from these files.</div>' : `
          <table class="ygg-table">
            <thead>
              <tr><th style="width:32px;">Use</th><th>Title</th><th style="width:155px;">SIG</th><th>NUID</th><th>Diagnostics</th></tr>
            </thead>
            <tbody>
              ${editableCards.map((c, idx) => `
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
            <div class="telemetry-title"><span>Proposed SVO Relationships (${plan.links.length})</span><span></span></div>
            <div style="display:flex; flex-direction:column; gap:4px;">
              ${plan.links.map((l) => `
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
                <td>${h.undone ? '<span class="muted">Undone</span>' : h.applied ? `<button class="crimson sm" data-undo-batch="${escapeHtml(h.batchId)}">Undo Batch</button>` : '<span class="muted">Review in Workbench</span>'}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      `}
    </div>
  `);

  pane.innerHTML = chunks.join('');

  pane.querySelectorAll('[data-jump-card]').forEach((el) => {
    el.addEventListener('click', () => {
      openCardInWorkbench(el.getAttribute('data-jump-card'));
    });
  });

  document.getElementById('ygg-undo-last-commit')?.addEventListener('click', async () => {
    if (!yggLastCommit?.commit?.batchId) return;
    await undoBatchById(yggLastCommit.commit.batchId);
  });

  pane.querySelectorAll('[data-undo-batch]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await undoBatchById(btn.getAttribute('data-undo-batch'));
    });
  });

  document.getElementById('ygg-check-all')?.addEventListener('click', () => {
    if (!yggDraftPlan) return;
    yggDraftPlan.editableCards.forEach((c) => { c.include = true; });
    renderYggdrasilWorkspace(appState);
  });
  document.getElementById('ygg-uncheck-all')?.addEventListener('click', () => {
    if (!yggDraftPlan) return;
    yggDraftPlan.editableCards.forEach((c) => { c.include = false; });
    renderYggdrasilWorkspace(appState);
  });

  pane.querySelectorAll('[data-ygg-chk]').forEach((chk) => {
    chk.addEventListener('change', () => {
      const idx = Number(chk.getAttribute('data-ygg-chk'));
      if (yggDraftPlan?.editableCards[idx]) {
        yggDraftPlan.editableCards[idx].include = chk.checked;
        renderYggdrasilWorkspace(appState);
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

// ── Workspace 3: Stripped-Down Core Workbench ────────────────────────────────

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
    wbState.draftFields = [];
    wbState.draftCard = null;
    renderWorkbenchEditor(appState);
    return;
  }
  try {
    const detail = await api(`/api/core/card?nuid=${encodeURIComponent(nuid)}`, 'GET');
    wbState.detail = detail;
    wbState.isNewCard = false;
    wbState.draftCard = null;
    wbState.draftFields = Object.entries(detail.card.fields ?? {}).map(([key, value]) => ({
      key,
      value: typeof value === 'string' ? value : JSON.stringify(value),
    }));
    renderWorkbenchEditor(appState);
  } catch {
    wbState.detail = null;
    wbState.draftFields = [];
    wbState.draftCard = null;
    renderWorkbenchEditor(appState);
  }
}

function captureWorkbenchFormDraft() {
  const titleEl = document.getElementById('wb-edit-title');
  const sigEl = document.getElementById('wb-edit-sig');
  const nuidEl = document.getElementById('wb-edit-nuid');
  const tagsEl = document.getElementById('wb-edit-tags');
  const contentEl = document.getElementById('wb-edit-content');
  if (!titleEl || !sigEl) return;
  wbState.draftCard = {
    title: titleEl.value,
    sig: sigEl.value,
    nuid: nuidEl ? nuidEl.value : '',
    tags: tagsEl
      ? tagsEl.value.split(',').map((t) => t.trim()).filter(Boolean)
      : [],
    content: contentEl ? contentEl.value : '',
  };
}

function renderWorkbenchWorkspace(st) {
  // 1. Left column: SIG chips + filtered card list
  const quickSigs = ['ALL', 'CHA', 'LOC', 'ITM', 'FAC', 'LOR', 'EVN', 'NPC', 'QST'];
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

  const q = wbState.search.trim().toLowerCase();
  const filteredCards = (st.cards ?? []).filter((c) => {
    if (wbState.sigFilter !== 'ALL' && c.sig !== wbState.sigFilter) return false;
    if (!q) return true;
    return (
      c.nuid.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.sig.toLowerCase().includes(q) ||
      c.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  document.getElementById('wb-card-count').textContent = `${filteredCards.length}/${(st.cards ?? []).length}`;
  const listEl = document.getElementById('wb-card-list');
  listEl.innerHTML = filteredCards.length === 0
    ? '<div class="muted">No visible cards match your filter or current Huginn lens.</div>'
    : filteredCards.map((c) => `
      <div class="card-list-item ${wbState.selectedNuid === c.nuid && !wbState.isNewCard ? 'selected' : ''}" data-wb-nuid="${escapeHtml(c.nuid)}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:12px; color:#f8fafc;">${escapeHtml(c.title)}</strong>
          <span class="pill" style="padding:1px 6px; font-size:10px;">${escapeHtml(c.sig)}</span>
        </div>
        <div style="display:flex; justify-content:space-between; font-family:var(--mono); font-size:10px; color:var(--muted);">
          <span>${escapeHtml(c.nuid)}</span>
          <span>${c.hasTbd ? '<span class="badge-warn">[TBD]</span>' : `v${c.version}`}</span>
        </div>
      </div>
    `).join('');

  listEl.querySelectorAll('[data-wb-nuid]').forEach((item) => {
    item.addEventListener('click', () => {
      const nuid = item.getAttribute('data-wb-nuid');
      wbState.selectedNuid = nuid;
      wbState.isNewCard = false;
      renderWorkbenchWorkspace(appState);
      loadSelectedCardDetail(nuid);
    });
  });

  // Auto-select first card if none selected
  if (!wbState.isNewCard && !wbState.selectedNuid && filteredCards.length > 0) {
    wbState.selectedNuid = filteredCards[0].nuid;
    loadSelectedCardDetail(wbState.selectedNuid);
  } else {
    renderWorkbenchEditor(st);
  }

  // 3. Right column: World Settings, Proposals, TBD Frontier
  document.getElementById('wb-authoring-mode').value = st.worldSettings?.authoringMode ?? 'discovery';
  document.getElementById('wb-shadow-enabled').checked = Boolean(st.worldSettings?.shadowEnabled);
  document.getElementById('wb-time-mode').value = st.worldSettings?.timeMode ?? 'step';

  const pendingProposals = (st.proposals ?? []).filter((p) => p.status === 'pending');
  document.getElementById('wb-proposals-count').textContent = String(pendingProposals.length);
  const propList = document.getElementById('wb-proposals-list');
  propList.innerHTML = pendingProposals.length === 0
    ? '<div class="muted" style="font-size:11.5px;">No pending proposals. Switch Authoring Mode to Outline to test proposal staging.</div>'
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

function renderWorkbenchEditor(st) {
  const editor = document.getElementById('wb-card-editor');
  if (!st) return;

  if (!wbState.isNewCard && !wbState.detail) {
    editor.innerHTML = `
      <div class="panel-card">
        <div class="panel-title">Core Card Inspector</div>
        <p class="muted" style="margin:0;">Select any card on the left or click <strong>+ New</strong> to author a card directly inside <code>@workspace/core</code>.</p>
      </div>
    `;
    return;
  }

  const baseCard = wbState.isNewCard
    ? { nuid: '', title: '', sig: 'CHA', tags: [], content: '', version: 0 }
    : wbState.detail.card;
  const card = wbState.draftCard ? { ...baseCard, ...wbState.draftCard } : baseCard;

  const sigOpts = (st.availableSigs ?? []).map((s) =>
    `<option value="${escapeHtml(s.sig)}" ${s.sig === card.sig ? 'selected' : ''}>${escapeHtml(s.sig)} — ${escapeHtml(s.label)}</option>`
  ).join('');

  const linkTargets = (st.cards ?? [])
    .filter((c) => c.nuid !== card.nuid)
    .map((c) => `<option value="${escapeHtml(c.nuid)}">${escapeHtml(c.title)} (${escapeHtml(c.nuid)})</option>`)
    .join('');

  const fieldRowsHtml = wbState.draftFields.map((f, idx) => {
    const isTbd = /^\[(?:TBD|To Be Determined)(?::[^\]]*)?\]$/i.test(String(f.value).trim());
    const isSecret = /secret|shadow|intimacy|sex_/i.test(f.key);
    return `
      <div class="field-row ${isTbd ? 'is-tbd' : ''} ${isSecret ? 'is-secret' : ''}">
        <input type="text" data-fld-key="${idx}" value="${escapeHtml(f.key)}" placeholder="field_key" />
        <input type="text" data-fld-val="${idx}" value="${escapeHtml(f.value)}" placeholder="value or [TBD: question?]" />
        <div class="row" style="gap:4px;">
          <button class="sm" data-fld-tbd="${idx}" title="Set to [TBD]">TBD</button>
          <button class="crimson sm" data-fld-del="${idx}">×</button>
        </div>
      </div>
    `;
  }).join('');

  const componentsList = wbState.detail?.components?.componentIds ?? [];
  const linksList = wbState.detail?.links ?? [];
  const loreCtxText = wbState.detail?.loreContext?.allowed
    ? wbState.detail.loreContext.text
    : '(Blocked by Huginn for current observer lens)';

  editor.innerHTML = `
    <div class="panel-card">
      <div class="panel-header">
        <span class="panel-title">${wbState.isNewCard ? 'Create New Core Card' : `Editing ${escapeHtml(card.title)}`}</span>
        <div class="row">
          ${wbState.isNewCard ? '' : `<span class="pill">v${card.version}</span><button id="wb-delete-card" class="crimson sm">Soft Delete</button>`}
          <button id="wb-save-card" class="gold">${st.worldSettings?.authoringMode === 'outline' ? 'Propose Write (Outline)' : 'Save to Core'}</button>
        </div>
      </div>

      <div class="form-grid-2">
        <div>
          <label class="field-label" for="wb-edit-title">Title</label>
          <input id="wb-edit-title" type="text" value="${escapeHtml(card.title)}" style="width:100%;" placeholder="Entity title..." />
        </div>
        <div>
          <label class="field-label" for="wb-edit-sig">101-SIG Type</label>
          <select id="wb-edit-sig" style="width:100%;">${sigOpts}</select>
        </div>
      </div>

      <div class="form-grid-2">
        <div>
          <label class="field-label" for="wb-edit-nuid">NUID ${wbState.isNewCard ? '(leave blank to auto-allocate)' : '(immutable)'}</label>
          <input id="wb-edit-nuid" type="text" value="${escapeHtml(card.nuid)}" ${wbState.isNewCard ? '' : 'readonly'} style="width:100%; opacity:${wbState.isNewCard ? '1' : '0.75'};" placeholder="ODIN-CHA-NAME-FE-SYD" />
        </div>
        <div>
          <label class="field-label" for="wb-edit-tags">Tags (comma separated)</label>
          <input id="wb-edit-tags" type="text" value="${escapeHtml((card.tags ?? []).join(', '))}" style="width:100%;" placeholder="tag1, tag2" />
        </div>
      </div>

      <div>
        <label class="field-label" for="wb-edit-content">Narrative / Content</label>
        <textarea id="wb-edit-content" rows="3" placeholder="Card lore or description...">${escapeHtml(card.content ?? '')}</textarea>
      </div>

      <div>
        <div class="telemetry-title">
          <span>Structured Fields (${wbState.draftFields.length})</span>
          <button id="wb-add-field" class="sm teal">+ Add Field</button>
        </div>
        <div id="wb-fields-container" style="display:flex; flex-direction:column; gap:6px;">
          ${fieldRowsHtml || '<div class="muted" style="font-size:11px;">No fields yet. Click + Add Field.</div>'}
        </div>
      </div>
    </div>

    ${wbState.isNewCard ? '' : `
      <div class="panel-card">
        <div class="telemetry-title"><span>Derived ECS Components (${componentsList.length})</span><span>Template: ${escapeHtml(card.templateId ?? wbState.detail?.template?.id ?? 'auto')}</span></div>
        <div style="display:flex; flex-wrap:wrap; gap:6px;">
          ${componentsList.map((cid) => `<span class="pill cyan">${escapeHtml(cid)}</span>`).join('') || '<span class="muted">None</span>'}
        </div>
      </div>

      <div class="panel-card">
        <div class="telemetry-title"><span>Connected Links (${linksList.length})</span><span>Graph Topology</span></div>
        <div style="display:flex; flex-direction:column; gap:4px;">
          ${linksList.map((l) => `
            <div class="kv-row">
              <span>${escapeHtml(l.sourceNuid)} —[<strong>${escapeHtml(l.relationshipType)}</strong>]→ ${escapeHtml(l.targetNuid)}</span>
              <span class="muted">${l.isSecret ? 'SECRET' : l.isBidirectional ? 'bidirectional' : 'forward'}</span>
            </div>
          `).join('') || '<div class="muted" style="font-size:11px;">No links attached yet.</div>'}
        </div>
        <div class="row" style="margin-top:6px;">
          <select id="wb-link-target" style="flex:1;" ${linkTargets ? '' : 'disabled'}>${linkTargets || '<option value="">No other visible cards</option>'}</select>
          <input id="wb-link-rel" type="text" value="ALLY_OF" placeholder="RELATION_TYPE" style="width:150px;" />
          <button id="wb-add-link" class="primary sm" ${linkTargets ? '' : 'disabled'}>+ Add Link</button>
        </div>
      </div>

      <div class="panel-card">
        <div class="telemetry-title">
          <span>Live Huginn @LORE_CONTEXT 1 Preview</span>
          <span class="pill">${escapeHtml(st.observerView.observer)}</span>
        </div>
        <pre class="code">${escapeHtml(loreCtxText)}</pre>
      </div>
    `}
  `;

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

  document.getElementById('wb-add-field')?.addEventListener('click', () => {
    captureWorkbenchFormDraft();
    wbState.draftFields.push({ key: `custom_field_${wbState.draftFields.length + 1}`, value: '' });
    renderWorkbenchEditor(appState);
  });

  document.getElementById('wb-save-card')?.addEventListener('click', async () => {
    const title = document.getElementById('wb-edit-title').value.trim();
    const sig = document.getElementById('wb-edit-sig').value;
    const nuid = document.getElementById('wb-edit-nuid').value.trim();
    const tags = document.getElementById('wb-edit-tags').value;
    const content = document.getElementById('wb-edit-content').value;
    const fields = {};
    for (const row of wbState.draftFields) {
      const k = row.key.trim();
      if (k) fields[k] = row.value;
    }

    const res = await api('/api/core/card', 'POST', { nuid, title, sig, tags, content, fields, replaceFields: true });
    wbState.draftCard = null;
    if (res.result?.applied) {
      showToast('Card Saved', 'ok', `${res.result.card.title} (${res.result.card.nuid})`);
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
    if (res.state) applyState(res.state);
  });

  document.getElementById('wb-add-link')?.addEventListener('click', async () => {
    const targetNuid = document.getElementById('wb-link-target').value;
    const relationshipType = document.getElementById('wb-link-rel').value.trim();
    if (!targetNuid) return;
    const res = await api('/api/core/link', 'POST', {
      sourceNuid: card.nuid,
      targetNuid,
      relationshipType,
    });
    showToast('Link Created', 'ok', `${card.nuid} -> ${targetNuid}`);
    if (res.state) applyState(res.state);
    await loadSelectedCardDetail(card.nuid);
  });
}

// ── Workspace 4: System Monitor & AI Error Reporter ──────────────────────────

function renderMonitorWorkspace(st) {
  const h = st.systemHealth ?? {};
  const memPct = Math.min(100, Math.round(((h.heapUsedMB ?? 0) / (h.heapCapMB ?? 96)) * 100));
  const errCounts = st.errorCounts ?? { error: 0, warn: 0 };

  document.getElementById('mon-health-grid').innerHTML = `
    <div class="health-card">
      <div class="telemetry-title"><span>Node Heap Memory</span><span>${memPct}%</span></div>
      <div class="health-value">${h.heapUsedMB ?? 0} / ${h.heapCapMB ?? 96} MB</div>
      <div class="muted">RSS: ${h.rssMB ?? 0} MB • Uptime: ${h.uptimeSec ?? 0}s</div>
      <div class="bar-track"><div class="bar-fill" style="width:${memPct}%; background:${memPct > 80 ? 'var(--crimson)' : 'var(--cyan)'};"></div></div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Journal Hash Chain</span><span class="${h.journalValid ? 'badge-ok' : 'badge-fail'}">${h.journalValid ? 'VALID' : 'BROKEN'}</span></div>
      <div class="health-value">${h.journalCount ?? 0} Events</div>
      <div class="muted">Canon: ${escapeHtml((st.canonicalHash ?? '').slice(0, 14))}...</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>World Scale</span><span>Tick ${st.tick}</span></div>
      <div class="health-value">${h.totalCards ?? 0} Cards</div>
      <div class="muted">${h.totalLinks ?? 0} Links • ${h.pendingProposals ?? 0} Proposals • ${h.tbdCount ?? 0} TBDs</div>
    </div>
    <div class="health-card">
      <div class="telemetry-title"><span>Captured Diagnostics</span><span>JSONL Logged</span></div>
      <div class="health-value" style="color:${errCounts.error > 0 ? '#fca5a5' : '#6ee7b7'};">${errCounts.error} Errors</div>
      <div class="muted">${errCounts.warn} Warnings • Saved to data/odin-error-log.jsonl</div>
    </div>
  `;

  // Self-test results
  const stBody = document.getElementById('mon-selftest-body');
  const failCopyBtn = document.getElementById('mon-copy-fail-ai');
  const stRes = st.lastSelfTest;
  if (!stRes) {
    failCopyBtn.style.display = 'none';
    stBody.innerHTML = '<div class="muted">Click <strong>Run Core Self-Tests</strong> to verify all 5 Core pillars in ~20ms.</div>';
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

  // Error console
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
  const pane = document.getElementById('gw-results-pane');
  const trajPill = document.getElementById('gw-traj-count');
  const exportBtn = document.getElementById('gw-btn-export-jsonl');
  const cnt = st.trainingTrajectoryCount ?? 0;
  if (trajPill) {
    trajPill.textContent = `${cnt} trajector${cnt === 1 ? 'y' : 'ies'}`;
  }
  if (exportBtn) {
    exportBtn.disabled = cnt === 0;
  }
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
          Click <strong>Run Multi-Scale Benchmark</strong> on the left to evaluate 4k → 128k/256k token directed graph reasoning tasks (Parents &amp; exact-depth BFS with few-shot decoys), or run a 16k sample / custom prompt to inspect the LoreScript <code>@QUERY</code>, <code>Final Answer: [...]</code>, and Huginn proof subgraph.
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
    rawSub = bm.rawLmBaseline
      ? 'Sent directly to LLM (No offload)'
      : `Max task (${maxRow?.scale ?? 'max'}) bypassed LM window`;
    lmTok = maxRow?.lmInputTokens ?? 0;
    lmSub = bm.rawLmBaseline
      ? 'Full raw prompt in LLM window'
      : bm.cognitiveLoop
        ? 'Cumulative LM context across turns'
        : 'Max task query tokens';
    savedValNum = bm.meanContextReductionPct;
    savedPct = `${bm.meanContextReductionPct.toFixed(2)}%`;
    savedSub = bm.rawLmBaseline ? '0% offloaded (LLM ran alone)' : `Mean across ${bm.tasks} tasks`;
    graphScale = maxRow ? `${maxRow.nodeCount}V / ${maxRow.edgeCount}E` : '--';
    graphSub = `Max scale (${maxRow?.scale ?? 'max'}) Huginn index`;
    timeHeapLabel = 'Peak V8 Heap (96 MB cap)';
    timeHeap = `${bm.peakHeapMB} MB peak`;
    timeHeapSub = `Heap now: ${st.systemHealth?.heapUsedMB ?? '--'} MB`;
  }

  let alertBanner = '';
  if (!showSingle && bm?.rawLmBaseline) {
    alertBanner = `
      <div class="gw-alert-banner warn">
        <strong>Raw LLM Baseline Active (LLM Alone • No Huginn Offload):</strong> The full raw graph prompt (${Number(rawTok).toLocaleString()} max tokens) was pushed directly into the LLM attention window. Token savings = <code>0.00%</code>.
      </div>
    `;
  } else if (!showSingle && bm?.usedLoopbackRequest) {
    if ((bm.cognitiveFailedCount ?? 0) > 0) {
      alertBanner = `
        <div class="gw-alert-banner fail">
          <strong>Closed-Loop Cognitive Failures (${bm.cognitiveFailedCount}/${bm.tasks}):</strong> ${escapeHtml(bm.firstFallbackReason || 'Cognitive loop did not complete Final Answer: [...].')}
        </div>
      `;
    } else if ((bm.strictFailedCount ?? 0) > 0) {
      alertBanner = `
        <div class="gw-alert-banner fail">
          <strong>Strict LM-Only Failures (${bm.strictFailedCount}/${bm.tasks}):</strong> ${escapeHtml(bm.firstFallbackReason || 'Loopback tiny LM did not return valid @QUERY syntax.')}
        </div>
      `;
    } else if ((bm.fallbackCount ?? 0) > 0) {
      alertBanner = `
        <div class="gw-alert-banner warn">
          <strong>Loopback Fallback Notice (${bm.fallbackCount}/${bm.tasks} used deterministic-parser):</strong> ${escapeHtml(bm.firstFallbackReason || 'Local loopback server was unreachable; deterministic LoreScript parser handled the queries.')}
        </div>
      `;
    } else if ((bm.cognitiveLoopCount ?? 0) === bm.tasks && bm.tasks > 0) {
      alertBanner = `
        <div class="gw-alert-banner ok">
          <strong>Verified Closed-Loop Cognitive Run (${bm.cognitiveLoopCount}/${bm.tasks}):</strong> Your local LM queried Huginn mid-thought via <code>@QUERY</code>, read compact memory injections, and authored every <code>Final Answer: [...]</code> itself.
        </div>
      `;
    } else if ((bm.loopbackCount ?? 0) === bm.tasks && bm.tasks > 0) {
      alertBanner = `
        <div class="gw-alert-banner ok">
          <strong>Verified Live Loopback Tiny-LM Run (${bm.loopbackCount}/${bm.tasks}):</strong> Every query was compiled by your local LM in <code>loopback-slm</code> mode with zero fallbacks${bm.paraphraseQuery ? ' (Paraphrased Anti-Regex English)' : ''}.
        </div>
      `;
    }
  }

  const savedColor = savedValNum === 0 ? 'var(--crimson)' : 'var(--gold)';
  let html = `
    ${alertBanner}
    <div class="gw-kpi-grid">
      <div class="health-card">
        <div class="muted">${showSingle ? 'Task Set F1' : 'Benchmark Macro F1'}</div>
        <div class="health-value" style="color:${f1Val === '0.0000' ? 'var(--crimson)' : 'var(--emerald)'};">${escapeHtml(f1Val)}</div>
        <div class="muted">${escapeHtml(f1Sub)}</div>
      </div>
      <div class="health-card">
        <div class="muted">${showSingle ? 'Raw Graph Prompt Tokens' : 'Max-Scale Raw Tokens'}</div>
        <div class="health-value">${Number(rawTok).toLocaleString()}</div>
        <div class="muted">${escapeHtml(rawSub)}</div>
      </div>
      <div class="health-card">
        <div class="muted">${showSingle ? 'Tiny LM Context Tokens' : 'Max-Scale LM Tokens'}</div>
        <div class="health-value" style="color:var(--cyan);">${Number(lmTok).toLocaleString()}</div>
        <div class="muted">${escapeHtml(lmSub)}</div>
      </div>
      <div class="health-card">
        <div class="muted">${showSingle ? 'Context Eliminated' : 'Mean Context Eliminated'}</div>
        <div class="health-value" style="color:${savedColor};">${escapeHtml(savedPct)}</div>
        <div class="muted">${escapeHtml(savedSub)}</div>
      </div>
      <div class="health-card">
        <div class="muted">Graph Scale (Nodes / Edges)</div>
        <div class="health-value">${escapeHtml(graphScale)}</div>
        <div class="muted">${escapeHtml(graphSub)}</div>
      </div>
      <div class="health-card">
        <div class="muted">${escapeHtml(timeHeapLabel)}</div>
        <div class="health-value">${escapeHtml(timeHeap)}</div>
        <div class="muted">${escapeHtml(timeHeapSub)}</div>
      </div>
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
        <div class="muted" style="font-size:11px; margin-bottom:6px;">
          Click any test row below to inspect Odin’s exact LM thought/reply, compiled <code>@QUERY</code>, predicted vs. expected nodes, and Huginn proof subgraph.
        </div>
        <div style="overflow-x:auto;">
          <table class="ygg-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Op</th>
                <th>Mode</th>
                <th>Nodes</th>
                <th>Edges</th>
                <th>Raw Tok</th>
                <th>LM Tok</th>
                <th>Saved %</th>
                <th>F1</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              ${bm.rows.map((r, idx) => {
                const isInspected = expandAllBenchmarkProofs || idx === safeIdx;
                return `
                  <tr class="gw-row-clickable ${!expandAllBenchmarkProofs && idx === safeIdx ? 'gw-row-selected' : ''}" data-bm-idx="${idx}" title="Click to inspect full proof and LM thought for ${escapeHtml(r.taskId)}">
                    <td><span class="gw-proof-badge">${isInspected ? '▾' : '▸'}</span><strong>${escapeHtml(r.taskId)}</strong></td>
                    <td><code>${escapeHtml(r.op)}</code></td>
                    <td><span class="pill ${r.mode === 'cognitive-loop' ? 'safe' : r.mode === 'loopback-slm' ? 'gold' : r.mode === 'strict-lm-failed' || r.mode === 'cognitive-loop-failed' || r.mode === 'raw-lm-baseline' ? 'crimson' : 'cyan'}" style="padding:1px 6px; font-size:10px;">${escapeHtml(r.mode)}</span></td>
                    <td>${r.nodeCount}</td>
                    <td>${r.edgeCount}</td>
                    <td>${Number(r.rawPromptTokens).toLocaleString()}</td>
                    <td>${r.lmInputTokens}</td>
                    <td style="color:${r.contextReductionPct === 0 ? 'var(--crimson)' : 'var(--gold)'};">${r.contextReductionPct.toFixed(2)}%</td>
                    <td class="${r.f1 >= 0.999 ? 'badge-ok' : r.f1 === 0 ? 'badge-fail' : 'badge-warn'}">${r.f1.toFixed(3)}</td>
                    <td>${r.timingMs.toFixed(1)} ms</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (expandAllBenchmarkProofs) {
      html += `<div class="gw-proof-stack">${bm.rows.map((r, i) => renderGraphWalkProofCard(r, `Proof #${i + 1}: ${r.taskId}`)).join('')}</div>`;
    } else {
      html += renderGraphWalkProofCard(
        bm.rows[safeIdx],
        `Task Proof & LM Thought: ${bm.rows[safeIdx].taskId} (Click any row above to switch)`,
      );
    }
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

function renderActiveWorkspace() {
  if (!appState) return;
  if (activeWorkspace === 'brain') {
    renderGraph(appState);
    renderInspector(appState);
  } else if (activeWorkspace === 'yggdrasil') {
    renderTopMetrics(appState);
    renderYggdrasilWorkspace(appState);
  } else if (activeWorkspace === 'workbench') {
    renderTopMetrics(appState);
    renderWorkbenchWorkspace(appState);
  } else if (activeWorkspace === 'graphwalks') {
    renderTopMetrics(appState);
    renderGraphWalksWorkspace(appState);
  } else if (activeWorkspace === 'monitor') {
    renderTopMetrics(appState);
    renderMonitorWorkspace(appState);
  }
}

function applyState(st, animate = false) {
  appState = st;
  if (document.activeElement !== document.getElementById('raw-input')) {
    document.getElementById('raw-input').value = st.rawText || '';
  }
  document.getElementById('scenario-select').value = st.scenario.id;
  renderGraph(st);
  renderInspector(st);
  if (activeWorkspace !== 'brain') {
    renderActiveWorkspace();
  }
  if (animate) animateStagePulses(st.stage);
}

// Brain Visualizer Listeners
document.querySelectorAll('.cortex-node').forEach((node) => {
  node.addEventListener('click', () => {
    document.querySelectorAll('.cortex-node').forEach((n) => n.classList.remove('selected'));
    node.classList.add('selected');
    selectedNode = node.getAttribute('data-node');
    if (appState) renderInspector(appState);
  });
});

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
  }
});

async function resetOdinToBaseline({
  scenarioId = 'ops',
  resetLens = true,
  clearErrors = true,
  clearErrorLogFile = true,
  toastTitle = 'Odin Reset to Default Baseline',
} = {}) {
  if (resetLens) {
    const obsSel = document.getElementById('observer-select');
    if (obsSel) obsSel.value = 'creator:odin|creator';
  }
  wbState.search = '';
  wbState.sigFilter = 'ALL';
  wbState.selectedNuid = null;
  wbState.detail = null;
  wbState.isNewCard = false;
  wbState.draftFields = [];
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

  const gwRawPrompt = document.getElementById('gw-raw-prompt');
  if (gwRawPrompt) gwRawPrompt.value = '';
  const gwTruthNodes = document.getElementById('gw-truth-nodes');
  if (gwTruthNodes) gwTruthNodes.value = '';
  const monUserNote = document.getElementById('mon-user-note');
  if (monUserNote) monUserNote.value = '';

  selectedNode = 'norn';
  document.querySelectorAll('.cortex-node').forEach((n) => {
    n.classList.toggle('selected', n.getAttribute('data-node') === 'norn');
  });

  const st = await api('/api/reset', 'POST', {
    scenarioId,
    clearErrors,
    clearErrorLogFile,
  });
  applyState(st, true);
  showToast(
    toastTitle,
    'ok',
    `Baseline: ${st.scenario.id} • Canon ${st.canonicalHash.slice(0, 8)} • Tick ${st.tick} • ${st.cards.length} Cards • 0 Trajectories`,
  );
  return st;
}

document.getElementById('scenario-select').addEventListener('change', (e) =>
  resetOdinToBaseline({
    scenarioId: e.target.value,
    resetLens: false,
    clearErrors: false,
    clearErrorLogFile: false,
    toastTitle: 'Scenario Loaded',
  }),
);

document.getElementById('btn-reset').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Resetting...', () =>
    resetOdinToBaseline({
      scenarioId: document.getElementById('scenario-select').value,
      toastTitle: 'World Reset to Baseline',
    }),
  ),
);

document.getElementById('btn-global-reset')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Resetting...', () =>
    resetOdinToBaseline({
      scenarioId: 'ops',
      toastTitle: 'Factory Default Restored',
    }),
  ),
);

document.getElementById('btn-ingest').addEventListener('click', async () => {
  const rawText = document.getElementById('raw-input').value;
  applyState(await api('/api/ingest', 'POST', { rawText }), true);
});

document.getElementById('btn-swarm').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Forking Swarm...', async () => {
    const st = await api('/api/swarm', 'POST', { seed: 42 });
    const winIdx = st.swarm?.branches?.findIndex((b) => b.branchId === st.swarm?.winnerBranchId) ?? -1;
    selectedNode = `branch-${winIdx >= 0 ? winIdx : 0}`;
    document.querySelectorAll('.cortex-node').forEach((n) => {
      n.classList.toggle('selected', n.getAttribute('data-node') === selectedNode);
    });
    applyState(st, true);
  }),
);

document.getElementById('voice-output')?.addEventListener('click', (e) => {
  e.currentTarget.classList.toggle('expanded');
});

document.getElementById('btn-cherry').addEventListener('click', async () => {
  const st = await api('/api/cherry-pick', 'POST', { adaptParameters: true });
  applyState(st, true);
});

document.getElementById('btn-undo').addEventListener('click', async () => {
  applyState(await api('/api/undo', 'POST', {}), true);
});

document.getElementById('btn-resynth').addEventListener('click', async () => {
  applyState(await api('/api/synthesize', 'POST', { seed: Math.floor(Math.random() * 1000) }), false);
});

// Yggdrasil Listeners
const dropzone = document.getElementById('ygg-dropzone');
const fileInput = document.getElementById('ygg-file-input');

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});
dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('dragover');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
dropzone.addEventListener('drop', async (e) => {
  e.preventDefault();
  dropzone.classList.remove('dragover');
  if (e.dataTransfer?.files?.length) {
    await queueBrowserFiles(e.dataTransfer.files);
  }
});
fileInput.addEventListener('change', async () => {
  if (fileInput.files?.length) {
    await queueBrowserFiles(fileInput.files);
    fileInput.value = '';
  }
});

document.getElementById('ygg-toggle-paste').addEventListener('click', () => {
  const box = document.getElementById('ygg-paste-box');
  box.style.display = box.style.display === 'none' ? 'flex' : 'none';
});

document.getElementById('ygg-paste-add').addEventListener('click', () => {
  const name = document.getElementById('ygg-paste-name').value.trim() || 'quick-note.md';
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

document.getElementById('ygg-load-samples').addEventListener('click', () => {
  yggQueueSeq += 1;
  yggQueue.push({
    id: `qf-${yggQueueSeq}`,
    name: 'ember-lighthouse-warden.md',
    size: 290,
    format: 'md',
    text: [
      '---',
      'title: Warden Sorin',
      'sig: CHA',
      'cha_role: Storm Beacon Keeper',
      'cha_secret_oath: "[TBD: Which sunken vessel did Sorin swear to protect?]"',
      '---',
      'Guards the prism tower above Grey Shoals against raiders.',
    ].join('\n'),
  });
  yggQueueSeq += 1;
  yggQueue.push({
    id: `qf-${yggQueueSeq}`,
    name: 'grey-shoals-chronicle.txt',
    size: 320,
    format: 'txt',
    text:
      'Captain Mirek commanded the Brass Lantern Guild across Grey Shoals Harbor while Scholar Talia studied the Sunstone Astrolabe inside the Tidal Observatory.',
  });
  renderYggQueue();
  showToast('Sample Docs Queued', 'ok', 'Click "1. Dry-Run Plan (0 Writes)" to inspect.');
});

document.getElementById('ygg-btn-plan').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Planning Dry-Run...', async () => {
    const extractWithTextacy = document.getElementById('ygg-parse-mode').value === 'auto';
    const worldCode = document.getElementById('ygg-world-code').value.trim() || 'ODIN';
    const creatorCode = document.getElementById('ygg-creator-code').value.trim() || 'SYD';
    const filesPayload = yggQueue.map((f) => ({
      name: f.name,
      ...(f.text !== undefined ? { text: f.text } : {}),
      ...(f.contentBase64 !== undefined ? { contentBase64: f.contentBase64 } : {}),
    }));

    const data = await api('/api/yggdrasil/plan', 'POST', {
      files: filesPayload,
      extractWithTextacy,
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

document.getElementById('ygg-btn-commit').addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Committing...', async () => {
    if (!yggDraftPlan) return;
    const selectedCards = yggDraftPlan.editableCards
      .filter((c) => c.include)
      .map(({ include, collision, tbdCount, ...card }) => card);
    const mode = document.getElementById('ygg-commit-mode').value;
    const fileNames = yggQueue.map((f) => f.name);

    const data = await api('/api/yggdrasil/commit', 'POST', {
      cards: selectedCards,
      links: yggDraftPlan.plan.links,
      mode,
      fileNames,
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

document.getElementById('wb-new-card-btn').addEventListener('click', () => {
  wbState.isNewCard = true;
  wbState.selectedNuid = null;
  wbState.detail = null;
  wbState.draftCard = null;
  wbState.draftFields = [{ key: 'cha_role', value: '[TBD: Describe role]' }];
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

// GraphWalks Lab & Training Refinery Listeners
function getGraphWalksLoopbackOpts() {
  const rawLmBaseline = Boolean(document.getElementById('gw-raw-baseline')?.checked);
  const cognitiveLoop = !rawLmBaseline && Boolean(document.getElementById('gw-cognitive-loop')?.checked);
  return {
    useLoopbackModel:
      Boolean(document.getElementById('gw-use-loopback')?.checked) || rawLmBaseline || cognitiveLoop,
    strictLmOnly: Boolean(document.getElementById('gw-strict-lm')?.checked),
    rawLmBaseline,
    cognitiveLoop,
    apiFormat: document.getElementById('gw-api-format')?.value || 'ollama',
    endpointUrl: document.getElementById('gw-endpoint-url')?.value?.trim() || '',
    modelName: document.getElementById('gw-model-name')?.value?.trim() || 'qwen2.5:0.5b',
  };
}

function enableClosedLoopUi() {
  const cogChk = document.getElementById('gw-cognitive-loop');
  const loopbackChk = document.getElementById('gw-use-loopback');
  const rawChk = document.getElementById('gw-raw-baseline');
  if (cogChk) cogChk.checked = true;
  if (loopbackChk) loopbackChk.checked = true;
  if (rawChk) rawChk.checked = false;
}

document.getElementById('gw-cognitive-loop')?.addEventListener('change', (e) => {
  if (e.target.checked) {
    enableClosedLoopUi();
  }
});

document.getElementById('gw-raw-baseline')?.addEventListener('change', (e) => {
  const loopbackChk = document.getElementById('gw-use-loopback');
  const cogChk = document.getElementById('gw-cognitive-loop');
  if (e.target.checked) {
    if (loopbackChk) loopbackChk.checked = true;
    if (cogChk) cogChk.checked = false;
  }
});

document.getElementById('gw-max-scale')?.addEventListener('change', (e) => {
  if (e.target.value === 'compound-128k') {
    enableClosedLoopUi();
  }
});

document.getElementById('gw-api-format')?.addEventListener('change', (e) => {
  const urlInp = document.getElementById('gw-endpoint-url');
  if (!urlInp) return;
  const cur = urlInp.value.trim();
  const ollamaDef = 'http://127.0.0.1:11434/api/generate';
  const openaiDef = 'http://127.0.0.1:11434/v1/chat/completions';
  if (e.target.value === 'openai-compat' && (!cur || cur === ollamaDef)) {
    urlInp.value = openaiDef;
  } else if (e.target.value === 'ollama' && (!cur || cur === openaiDef)) {
    urlInp.value = ollamaDef;
  }
});

document.getElementById('gw-btn-probe')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Testing...', async () => {
    const endpointUrl = document.getElementById('gw-endpoint-url')?.value?.trim() || '';
    const apiFormat = document.getElementById('gw-api-format')?.value || 'ollama';
    const data = await api('/api/graphwalks/probe', 'POST', { endpointUrl, apiFormat });
    const probe = data.probe;
    const pill = document.getElementById('gw-probe-status');
    const sel = document.getElementById('gw-detected-models');
    const modelInp = document.getElementById('gw-model-name');

    if (probe.reachable) {
      if (pill) {
        pill.className = 'pill safe';
        pill.textContent = `Connected (${probe.models.length} model${probe.models.length === 1 ? '' : 's'}, ${probe.latencyMs}ms)`;
      }
      if (sel && probe.models.length > 0) {
        sel.style.display = 'block';
        sel.innerHTML = probe.models
          .map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`)
          .join('');
        if (modelInp && !probe.models.includes(modelInp.value.trim())) {
          modelInp.value = probe.models[0];
        } else if (modelInp) {
          sel.value = modelInp.value.trim();
        }
      } else if (sel) {
        sel.style.display = 'none';
      }
      showToast(
        'Loopback Endpoint Connected',
        'ok',
        probe.models.length > 0 ? `Models: ${probe.models.join(', ')}` : 'Connected, but no models pulled yet (run e.g. ollama pull qwen2.5:0.5b).',
      );
    } else {
      if (pill) {
        pill.className = 'pill crimson';
        pill.textContent = 'Offline / Unreachable';
      }
      if (sel) sel.style.display = 'none';
      showToast('Loopback Endpoint Offline', 'error', probe.error || `Could not reach ${endpointUrl}`);
    }
  }),
);

document.getElementById('gw-detected-models')?.addEventListener('change', (e) => {
  const modelInp = document.getElementById('gw-model-name');
  if (modelInp && e.target.value) modelInp.value = e.target.value;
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
    if ((bm.cognitiveFailedCount ?? 0) > 0) {
      showToast(
        'Closed-Loop Cognitive Failures',
        'error',
        `${bm.cognitiveFailedCount}/${bm.tasks} failed • Macro F1: ${bm.macroF1.toFixed(4)}`,
      );
    } else if (bm.strictFailedCount > 0) {
      showToast(
        'Strict LM-Only Failures',
        'error',
        `${bm.strictFailedCount}/${bm.tasks} failed • Macro F1: ${bm.macroF1.toFixed(4)}`,
      );
    } else if (bm.usedLoopbackRequest && bm.fallbackCount > 0) {
      showToast(
        'Benchmark Used Fallback Parser',
        'warn',
        `${bm.fallbackCount}/${bm.tasks} fell back to deterministic-parser (Loopback unreachable)`,
      );
    } else {
      showToast(
        'GraphWalks Benchmark Complete',
        'ok',
        `Macro F1: ${bm.macroF1.toFixed(4)} • Saved: ${bm.meanContextReductionPct.toFixed(2)}%`,
      );
    }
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
    const failed = r.mode === 'strict-lm-failed' || r.mode === 'cognitive-loop-failed';
    showToast(
      r.mode === 'cognitive-loop-failed'
        ? 'Cognitive Loop Failed'
        : r.mode === 'strict-lm-failed'
          ? 'Strict LM Evaluation Failed'
          : 'GraphWalk Executed',
      failed ? 'error' : r.fallbackReason ? 'warn' : 'ok',
      `${r.mode} • ${r.answerNodes.length} nodes • -${r.contextReductionPct.toFixed(2)}% tokens`,
    );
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
    showToast('No Trajectories Yet', 'warn', 'Run a Swarm or GraphWalk first before exporting JSONL.');
    return;
  }
  window.location.href = '/api/training/export';
});

document.getElementById('gw-btn-clear-baseline')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Resetting...', () =>
    resetOdinToBaseline({
      scenarioId: document.getElementById('scenario-select')?.value || 'ops',
      toastTitle: 'Baseline Memory Cleared',
    }),
  ),
);

// Monitor & AI Error Reporter Listeners
document.getElementById('mon-refresh')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Refreshing...', async () => {
    applyState(await api('/api/state'));
    showToast('Telemetry Refreshed', 'ok');
  }),
);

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
  showToast(ok ? 'Failure Report Copied' : 'Copy Failed', ok ? 'ok' : 'error', 'Includes self-test failure trace & world state.');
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

// ── Phase 12: Hlidskjalf Chat, File Loader, Valkyrie Fork, Manual Gauntlet & Test Runner ──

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
    try {
      const vst = await api('/api/vault/status');
      const vEl = document.getElementById('metric-vault');
      if (vEl && vst) {
        vEl.textContent = vst.exists ? `Vault: ${vst.cards} Saved` : 'Vault: Session';
        vEl.className = `pill ${vst.exists ? 'safe' : 'cyan'}`;
      }
    } catch {
      // non-fatal
    }
    const grid = document.getElementById('mon-pantheon-grid');
    if (grid && Array.isArray(data.pantheon)) {
      grid.innerHTML = data.pantheon
        .map(
          (p) => `
          <div class="health-card">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong style="color:var(--gold);">${escapeHtml(p.norseName)}</strong>
              <span class="pill" style="font-size:10px;">${escapeHtml(p.technicalName)}</span>
            </div>
            <div class="muted" style="font-size:11px; margin-top:4px;"><em>${escapeHtml(p.meaning)}</em> — ${escapeHtml(p.role)}</div>
          </div>`,
        )
        .join('');
    }
  } catch {
    // non-fatal
  }
}

function appendChatBubble(roleLabel, bodyText, metaHtml = '') {
  const box = document.getElementById('chat-messages');
  if (!box) return;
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
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result ?? '');
      const comma = str.indexOf(',');
      resolve(comma >= 0 ? str.slice(comma + 1) : str);
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read failed'));
    reader.readAsDataURL(file);
  });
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
    for (const f of files) {
      const isPdf = f.name.toLowerCase().endsWith('.pdf');
      if (isPdf) {
        payloadFiles.push({ name: f.name, contentBase64: await readFileAsBase64(f) });
      } else {
        payloadFiles.push({ name: f.name, text: await f.text() });
      }
    }
    const { observer, role } = getObserverParams();
    const deepLmExtract = Boolean(document.getElementById('chat-deep-lm-extract')?.checked);
    const loopbackUrl = document.getElementById('chat-loopback-url')?.value?.trim() || '';
    const model = document.getElementById('chat-loopback-model')?.value?.trim() || 'qwen2.5:1.5b';
    const res = await api('/api/files/load', 'POST', { files: payloadFiles, observer, role, deepLmExtract, loopbackUrl, model });
    if (res.state) applyState(res.state);
    refreshPantheonAndHeap();
    const summaryEl = document.getElementById('chat-loaded-files-summary');
    if (summaryEl) {
      summaryEl.innerHTML = (res.loadedFiles ?? [])
        .map(
          (lf) =>
            `<div>✔ <strong>${escapeHtml(lf.name)}</strong> → <code>${escapeHtml(lf.nuid)}</code> (${lf.edgesExtracted} edges, ${lf.factsExtracted} facts, ${lf.tbdKeys.length} TBD)</div>`,
        )
        .join('');
    }
    showToast(`Loaded ${res.loadedFiles?.length ?? 0} file(s) into Odin`, 'ok', `Batch ${res.batchId}`);
  }),
);

async function sendOdinChatMessage() {
  const input = document.getElementById('chat-input');
  const message = String(input?.value ?? '').trim();
  if (!message) return;
  input.value = '';
  appendChatBubble('You', message);
  const { observer, role } = getObserverParams();
  const loopbackUrl = document.getElementById('chat-loopback-url')?.value?.trim() || '';
  const model = document.getElementById('chat-loopback-model')?.value?.trim() || 'qwen2.5:1.5b';
  const autoLearn = Boolean(document.getElementById('chat-auto-learn')?.checked);
  const res = await api('/api/chat', 'POST', { message, observer, role, loopbackUrl, model, autoLearn });
  const badges = `<span class="pill" style="font-size:10px;">${escapeHtml(res.mode)} • ${res.latencyMs} ms • ${res.heapUsedMb} MB</span>`;
  let replyText = res.reply || '(empty reply)';
  if (res.semanticHits?.length) {
    const topHits = res.semanticHits.slice(0, 3).map((h) => `${h.title} (${h.scoreMilli}/1000)`).join(', ');
    replyText += `\n\n[Semantic Recall] ${topHits}`;
  }
  if (res.learnedConcept) {
    replyText += `\n[Yggdrasil Self-Teaching] "${res.learnedConcept.term}" -> ${res.learnedConcept.status}${res.learnedConcept.hypernym ? ` (hypernym: ${res.learnedConcept.hypernym})` : ''}`;
  }
  if (res.loreScriptResult) {
    replyText += `\n[LoreScript v${res.loreScriptResult.version}] ${JSON.stringify(res.loreScriptResult)}`;
  }
  if (res.interceptedQueries?.length) {
    replyText += `\n\n[Intercepted Huginn Queries]\n${JSON.stringify(res.interceptedQueries, null, 2)}`;
  }
  appendChatBubble('Odin', replyText, badges);
  refreshPantheonAndHeap();
}

document.getElementById('chat-btn-send')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Thinking...', sendOdinChatMessage),
);
document.getElementById('chat-input')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    document.getElementById('chat-btn-send')?.click();
  }
});
document.getElementById('chat-btn-clear')?.addEventListener('click', () => {
  const box = document.getElementById('chat-messages');
  if (box) box.innerHTML = '';
});

document.getElementById('chat-btn-valkyrie-fork')?.addEventListener('click', (e) =>
  withButtonLoading(e.currentTarget, 'Running Valkyrie Fork...', async () => {
    const { observer, role } = getObserverParams();
    const goalSummary = document.getElementById('fork-goal-input')?.value?.trim() || undefined;
    const res = await api('/api/valkyrie/fork', 'POST', { observer, role, goalSummary });
    if (res.state) applyState(res.state);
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
      loopbackUrl: document.getElementById('gauntlet-loopback')?.value?.trim() || '',
      model: document.getElementById('gauntlet-model')?.value?.trim() || 'qwen2.5:0.5b',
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
document.getElementById('mon-run-odin-tests')?.addEventListener('click', (e) =>
  runMonitorVerificationTarget(e.currentTarget, 'odin', 'Running Odin Suite...'),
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
    '@ACT:scan_inputs "Scan Inputs" {',
    '  domain: cognitive',
    '  cost: 1',
    '  pre: inputs_ready',
    '  eff: set scan_done = true',
    '}',
    '@ACT:emit_summary "Emit Summary" {',
    '  domain: cognitive',
    '  cost: 1',
    '  pre: scan_done',
    '  eff: set goal_complete = true',
    '}',
    '@TASK:analyze_topic "Analyze Topic" {',
    '  domain: cognitive',
    '}',
    '@METHOD:m_analyze {',
    '  task: analyze_topic',
    '  priority: 10',
    '  subtasks: [scan_inputs, emit_summary]',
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
    '  hypernym: dog',
    '  gloss: "A ruby-seeded fruit added directly to Yggdrasil via LoreScript v5.0."',
    '  meronyms: [rind, aril, membrane]',
    '}',
    '[[pomegranate]] >>compositional:has_part>> [[aril]]',
    '@QUERY:recall(query: "payments gateway stall", topK: 3)',
  ].join('\n');
});

document.getElementById('ls-preset-fork')?.addEventListener('click', () => {
  const el = document.getElementById('ls-lab-input');
  if (!el) return;
  el.value = [
    '---',
    'lorescript: "5.0"',
    '---',
    '@FORK:ops_audit "Verify Ops Coordinator safely" {',
    '  focal: "ODIN-CHA-INCOPS-FE-SYD"',
    '  scope: "ODIN-CHA-INCOPS-FE-SYD"',
    '  goal: "Stabilize routing without touching cha_secret_vault_key"',
    '  max_rounds: 3',
    '  forbidden: [cha_secret_vault_key]',
    '  valkyries: [skuld, eir, sigrun]',
    '  auto_merge: true',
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
    const res = await api('/api/lorescript/run', 'POST', { source, saveAsSkill, skillTitle, observer, role });
    if (res.state) applyState(res.state);
    refreshPantheonAndHeap();
    const out = document.getElementById('ls-lab-output');
    if (out) {
      out.style.display = 'block';
      out.textContent = JSON.stringify(
        {
          ok: res.ok,
          version: res.version,
          conceptsCommitted: res.conceptsCommitted?.map((c) => c.conceptId),
          edgesAdded: res.edgesAdded,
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
      `concepts=${res.conceptsCommitted?.length ?? 0}, edges=${res.edgesAdded ?? 0}, refinery=${res.refineryCount ?? 0}`,
    );
  }),
);

// Boot
api('/api/state').then((st) => {
  applyState(st, true);
  refreshPantheonAndHeap();
});
