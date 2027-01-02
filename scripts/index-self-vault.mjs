// @target: /scripts/index-self-vault.mjs | @lang: javascript | @theory: Self-Referential Neuro-Symbolic Indexing
// @intent: Repeatable, non-destructive, 96 MB-safe indexer that populates a persistent ODIN vault with the architecture spine, AST-Ear code graph, and heading-split core docs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  createEngine,
  defaultPermsForBoundaryState,
  resolveDeterministicParentContainerId,
} from '../packages/core/dist/index.js';
import {
  DEFAULT_VOR_MAX_FILES,
  HARD_VOR_MAX_FILES,
  OdrerirBlobStore,
  analyzeCrossServiceSeams,
  indexRepositoryWithVor,
  loadWorkspaceManifest,
  loadWorldVaultFromDisk,
  normalizeRepoScope,
  resolveWorkspacePaths,
  saveWorkspaceManifest,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import {
  LEGACY_ROOT_ANCHOR_NUID,
  ROOT_ANCHOR_NUID,
  acquireWorkspaceLockfile,
  splitMarkdownByHeadings,
} from '../packages/mcp/dist/index.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function isIdentCharCode(code) {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    code === 95 ||
    code === 36
  );
}

const LINK_STRING_POOL = new Map();
function internLinkStr(value) {
  if (typeof value !== 'string') return value;
  const hit = LINK_STRING_POOL.get(value);
  if (hit !== undefined) return hit;
  if (LINK_STRING_POOL.size < 64) LINK_STRING_POOL.set(value, value);
  return value;
}

function internLinkFields(link) {
  if (!link) return link;
  link.relationshipType = internLinkStr(link.relationshipType);
  link.direction = internLinkStr(link.direction);
  if (link.axis !== undefined) link.axis = internLinkStr(link.axis);
  return link;
}

/**
 * Emits lightweight cross-module `references` links for uniquely named exported
 * symbols (length >= 6) via single-pass char-code scanning (no `.split('\n')` or
 * global `.match(/.../g)` arrays under the 96 MB heap budget).
 */
function emitExportedSymbolReferenceLinks(world, repoRoot, { maxRefsPerFile = 64 } = {}) {
  const uniqueExports = new Map();
  const ambiguousNames = new Set();
  for (const card of world.cards.values()) {
    if (!card || card.deleted || card.sig !== 'TEC') continue;
    if (card.boundary?.state === 'sealed' || card.boundary?.state === 'isolated') continue;
    if (card.fields?.exported !== true) continue;
    const symName = typeof card.fields?.symbol_name === 'string' ? card.fields.symbol_name.trim() : '';
    const symPath = typeof card.fields?.file_path === 'string' ? card.fields.file_path : '';
    if (symName.length < 6 || !symPath || ambiguousNames.has(symName)) continue;
    if (uniqueExports.has(symName)) {
      uniqueExports.delete(symName);
      ambiguousNames.add(symName);
    } else {
      uniqueExports.set(symName, { symNuid: card.nuid, filePath: symPath });
    }
  }
  if (uniqueExports.size === 0) return 0;

  let added = 0;
  for (const card of world.cards.values()) {
    if (!card || card.deleted || card.sig !== 'MOD') continue;
    if (card.boundary?.state === 'sealed' || card.boundary?.state === 'isolated') continue;
    const relPath = typeof card.fields?.file_path === 'string' ? card.fields.file_path : '';
    if (!relPath) continue;
    const absPath = path.join(repoRoot, relPath);
    if (!fs.existsSync(absPath)) continue;
    let src = '';
    try {
      const stat = fs.statSync(absPath);
      if (!stat.isFile() || stat.size > 512 * 1024) continue;
      src = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }

    const seenTargets = new Set();
    let fileRefs = 0;
    const len = src.length;
    let i = 0;
    while (i < len && fileRefs < maxRefsPerFile) {
      const code = src.charCodeAt(i);
      if (!isIdentCharCode(code) || (code >= 48 && code <= 57)) {
        i += 1;
        continue;
      }
      const start = i;
      i += 1;
      while (i < len && isIdentCharCode(src.charCodeAt(i))) {
        i += 1;
      }
      const idLen = i - start;
      if (idLen < 6) continue;
      const ident = src.slice(start, i);
      const target = uniqueExports.get(ident);
      if (!target || target.filePath === relPath || seenTargets.has(target.symNuid)) continue;
      seenTargets.add(target.symNuid);
      world.links.push({
        id: `ref-${slugToken(relPath)}-${slugToken(ident)}`,
        sourceNuid: card.nuid,
        targetNuid: target.symNuid,
        relationshipType: internLinkStr('references'),
        direction: internLinkStr('forward'),
        axis: internLinkStr('causal'),
        weightMilli: 650,
      });
      fileRefs += 1;
      added += 1;
    }
  }
  uniqueExports.clear();
  ambiguousNames.clear();
  return added;
}

/**
 * Assigns deterministic non-null `parentContainerId` (and `fields.parent_container_id`)
 * on every non-deleted card while preserving `parentPlaceNuid` untouched.
 */
function assignDeterministicContainerParents(world, vaultId, options = {}) {
  const explicitOwners = options.explicitOwners;
  for (const card of world.cards.values()) {
    if (!card || card.deleted) continue;
    let parentId = null;
    if (card.nuid === ROOT_ANCHOR_NUID) {
      parentId = vaultId;
    } else if (explicitOwners && explicitOwners.has(card.nuid)) {
      parentId = explicitOwners.get(card.nuid);
    } else if (card.parentPlaceNuid) {
      parentId = card.parentPlaceNuid;
    } else if (card.parentContainerId && world.cards.has(card.parentContainerId)) {
      parentId = card.parentContainerId;
    } else {
      parentId = resolveDeterministicParentContainerId(card, vaultId) ?? vaultId;
    }
    if (!parentId || parentId === card.nuid) {
      parentId = vaultId;
    }
    card.parentContainerId = parentId;
    if (!card.fields) card.fields = {};
    card.fields.parent_container_id = parentId;
  }
}

function attachDocTargetParents(docSpec, i, secNuid, rootSectionNuid, explicitOwners) {
  explicitOwners.set(
    secNuid,
    i === 0 ? (docSpec.targets[0] ?? ROOT_ANCHOR_NUID) : (rootSectionNuid ?? ROOT_ANCHOR_NUID),
  );
}
const AUTO_TAG = 'self-vault-auto';
const AST_TAG = 'ast-ear';

const SRC_ONLY_INCLUDE_ROOTS = [
  'packages/core/src',
  'packages/core-store-json/src',
  'packages/play/src',
  'packages/linguistics/src',
  'packages/swarm/src',
  'packages/mcp/src',
  'apps/observatory',
];

const ARCHITECTURE_NODES = [
  {
    nuid: 'ODIN-SYS-PKG_CORE',
    title: '@workspace/core',
    tags: ['package', 'pure'],
    summary: 'Pure deterministic cognitive engine, FactArena, BeliefLedger, Rune/LoreScript compiler, Norn GOAP, and Heimdall boundaries.',
    entrypoints: ['packages/core/src/index.ts'],
  },
  {
    nuid: 'ODIN-SYS-PKG_STORE',
    title: '@workspace/core-store-json',
    tags: ['package', 'persistence'],
    summary: 'Mimir JSON vault persistence, OdrerirBlobStore, AST-Ear indexer, odinDoctor, and ROM vault support.',
    entrypoints: ['packages/core-store-json/src/index.ts'],
  },
  {
    nuid: 'ODIN-SYS-PKG_PLAY',
    title: '@workspace/play',
    tags: ['package', 'runtime'],
    summary: 'Lightweight play/runtime package layered on @workspace/core.',
    entrypoints: ['packages/play/src/index.ts'],
  },
  {
    nuid: 'ODIN-SYS-PKG_LINGUISTICS',
    title: '@workspace/linguistics',
    tags: ['package', 'nlp'],
    summary: 'Textacy NLP prose engine, Int8 GeriFrekiIndex, seeded Tracery, and loopback LM bridge.',
    entrypoints: ['packages/linguistics/src/index.ts'],
  },
  {
    nuid: 'ODIN-SYS-PKG_SWARM',
    title: '@workspace/swarm',
    tags: ['package', 'swarm'],
    summary: '6-Valkyrie speculative branching, Freya arbiter, and verified SFT/DPO trajectory export.',
    entrypoints: ['packages/swarm/src/index.ts'],
  },
  {
    nuid: 'ODIN-SYS-PKG_MCP',
    title: '@workspace/mcp',
    tags: ['package', 'mcp'],
    summary: 'Dual-intent MCP server hosting Pantheon tools, stdio CLI, Streamable HTTP bridge, and Crucible.',
    entrypoints: ['packages/mcp/src/index.ts', 'packages/mcp/src/cli.ts'],
  },
  {
    nuid: 'ODIN-SYS-APP_OBSERVATORY',
    title: 'Hlidskjalf Observatory',
    tags: ['app', 'observatory'],
    summary: 'Local HTTP server, web UI, REST v1 sidecar, and live /mcp endpoint.',
    entrypoints: ['apps/observatory/server.mjs'],
  },
];

const ARCHITECTURE_DEPS = [
  ['ODIN-SYS-PKG_STORE', 'ODIN-SYS-PKG_CORE'],
  ['ODIN-SYS-PKG_PLAY', 'ODIN-SYS-PKG_CORE'],
  ['ODIN-SYS-PKG_LINGUISTICS', 'ODIN-SYS-PKG_CORE'],
  ['ODIN-SYS-PKG_SWARM', 'ODIN-SYS-PKG_CORE'],
  ['ODIN-SYS-PKG_SWARM', 'ODIN-SYS-PKG_LINGUISTICS'],
  ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_CORE'],
  ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_STORE'],
  ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_LINGUISTICS'],
  ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_SWARM'],
  ['ODIN-SYS-APP_OBSERVATORY', 'ODIN-SYS-PKG_MCP'],
  ['ODIN-SYS-APP_OBSERVATORY', 'ODIN-SYS-PKG_STORE'],
  ['ODIN-SYS-APP_OBSERVATORY', 'ODIN-SYS-PKG_CORE'],
];

const DENYLIST_SEGMENTS = [
  'ODIN-sealed',
  'blackboard.md',
  'tests/three-pigs/key.md',
  'practice-world/key.md',
  'held-back.md',
  'cains-jawbone.txt',
];

function isDenylistedDocPath(relPath) {
  const norm = String(relPath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  const lower = norm.toLowerCase();
  for (const entry of DENYLIST_SEGMENTS) {
    const entryLower = entry.toLowerCase();
    if (
      lower === entryLower ||
      lower.endsWith(`/${entryLower}`) ||
      lower.includes(`/${entryLower}/`) ||
      lower.startsWith(`${entryLower}/`)
    ) {
      return true;
    }
  }
  return false;
}

const MODULE_OWNER_RULES = [
  ['packages/core/src/', 'ODIN-SYS-PKG_CORE'],
  ['packages/core-store-json/src/', 'ODIN-SYS-PKG_STORE'],
  ['packages/play/src/', 'ODIN-SYS-PKG_PLAY'],
  ['packages/linguistics/src/', 'ODIN-SYS-PKG_LINGUISTICS'],
  ['packages/swarm/src/', 'ODIN-SYS-PKG_SWARM'],
  ['packages/mcp/src/', 'ODIN-SYS-PKG_MCP'],
  ['apps/observatory/', 'ODIN-SYS-APP_OBSERVATORY'],
];

function resolveModuleOwnerNuid(filePath) {
  const norm = String(filePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '');
  for (const [prefix, ownerNuid] of MODULE_OWNER_RULES) {
    if (norm.startsWith(prefix)) return ownerNuid;
  }
  return ROOT_ANCHOR_NUID;
}

const CURATED_DOCS = [
  { relPath: '.agents/skills/devils-advocate-audit/SKILL.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_MCP'] },
  { relPath: '.agents/skills/odin-build-and-graphwalks/SKILL.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-APP_OBSERVATORY'] },
  { relPath: '.agents/skills/odin-sidecar/SKILL.md', targets: ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-APP_OBSERVATORY'] },
  { relPath: '.github/ISSUE_TEMPLATE/feature_request.md', targets: ['ODIN-SYS-PKG_CORE'] },
  { relPath: 'AGENTS.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_SWARM'] },
  { relPath: 'README.md', targets: ['ODIN-SYS-APP_OBSERVATORY', 'ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_MCP'] },
  { relPath: 'docs/AGENT_SETUP.md', targets: ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-APP_OBSERVATORY'] },
  { relPath: 'docs/LORESCRIPT.md', targets: ['ODIN-SYS-PKG_CORE'] },
  { relPath: 'docs/LORESCRIPT_AI_CONTRACT.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_MCP'] },
  { relPath: 'docs/ODIN_AI_OPERATOR_GUIDE.md', targets: ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_CORE'] },
  { relPath: 'docs/ODIN_MCP_VOID_RND_REPORT.md', targets: ['ODIN-SYS-PKG_MCP', 'ODIN-SYS-PKG_CORE'] },
  { relPath: 'docs/ODIN_STANDALONE_AI_RND.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_LINGUISTICS'] },
  { relPath: 'docs/ODIN_TECHNICAL_REPORT.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_STORE', 'ODIN-SYS-PKG_MCP'] },
  { relPath: 'docs/PHASE2_MODULE_DISPOSITION.md', targets: ['ODIN-SYS-PKG_CORE'] },
  { relPath: 'docs/README.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_MCP', 'ODIN-SYS-APP_OBSERVATORY'] },
  { relPath: 'docs/TEST_GATE_MANIFEST.md', targets: ['ODIN-SYS-PKG_CORE', 'ODIN-SYS-PKG_MCP'] },
  { relPath: 'packages/core/src/cards/lore-templates/REPORT.md', targets: ['ODIN-SYS-PKG_CORE'] },
  { relPath: 'packages/core/src/cards/lore-templates/templates.md', targets: ['ODIN-SYS-PKG_CORE'] },
];

function parseFlags(argv) {
  let dataDir = process.env.ODIN_DATA_DIR || path.join(REPO_ROOT, 'data');
  let workspaceId = 'default';
  let fresh = false;
  let noScripts = false;
  let includeTests = false;
  let json = false;

  const unknownFlags = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--data-dir' && next) {
      dataDir = next;
      i += 1;
    } else if (arg.startsWith('--data-dir=')) {
      dataDir = arg.slice('--data-dir='.length);
    } else if (arg === '--workspace' && next) {
      workspaceId = next;
      i += 1;
    } else if (arg.startsWith('--workspace=')) {
      workspaceId = arg.slice('--workspace='.length);
    } else if (arg === '--fresh') {
      fresh = true;
    } else if (arg === '--no-scripts') {
      noScripts = true;
    } else if (arg === '--include-tests') {
      includeTests = true;
    } else if (arg === '--json') {
      json = true;
    } else if (arg.startsWith('--')) {
      unknownFlags.push(arg);
    }
  }
  if (unknownFlags.length > 0) {
    console.error(
      `Error: Unknown flag(s): ${unknownFlags.join(', ')}. Valid flags: --data-dir, --workspace, --fresh, --no-scripts, --include-tests, --json`,
    );
    process.exit(1);
  }

  return { dataDir: path.resolve(dataDir), workspaceId, fresh, noScripts, includeTests, json };
}

function slugToken(raw) {
  return (
    String(raw ?? '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 44) || 'DOC'
  );
}

function openBoundary() {
  return {
    state: 'open',
    ...defaultPermsForBoundaryState('open'),
    clearance: 'public',
  };
}

/** Single-pass summary extractor skipping blanks, headings, rules, and fenced code blocks. */
function extractSectionSummary(text, fallback) {
  const len = text.length;
  let pos = 0;
  let fenceChar = 0;
  let fenceLen = 0;

  while (pos < len) {
    const nl = text.indexOf('\n', pos);
    const lineEnd = nl === -1 ? len : nl;
    const rawEnd = lineEnd > pos && text.charCodeAt(lineEnd - 1) === 13 ? lineEnd - 1 : lineEnd;
    const trimmed = text.slice(pos, rawEnd).trim();

    if (trimmed.length >= 3) {
      const ch = trimmed.charCodeAt(0);
      if (ch === 96 || ch === 126) {
        let run = 0;
        while (run < trimmed.length && trimmed.charCodeAt(run) === ch) run += 1;
        if (run >= 3) {
          if (fenceChar === 0) {
            fenceChar = ch;
            fenceLen = run;
          } else if (ch === fenceChar && run >= fenceLen) {
            fenceChar = 0;
            fenceLen = 0;
          }
          if (nl === -1) break;
          pos = nl + 1;
          continue;
        }
      }
    }

    if (
      fenceChar === 0 &&
      trimmed.length > 0 &&
      !trimmed.startsWith('#') &&
      !trimmed.startsWith('---') &&
      !trimmed.startsWith('|---') &&
      !trimmed.startsWith('<!--')
    ) {
      return trimmed.replace(/^\s*[-*+]\s+/, '').slice(0, 200);
    }

    if (nl === -1) break;
    pos = nl + 1;
  }

  return String(fallback ?? '').slice(0, 200);
}

function coalesceDocChunks(chunks, maxSections) {
  if (!Array.isArray(chunks) || chunks.length <= maxSections) return chunks;
  const bucketSize = Math.ceil(chunks.length / maxSections);
  const out = [];
  for (let i = 0; i < chunks.length; i += bucketSize) {
    const slice = chunks.slice(i, i + bucketSize);
    const first = slice[0];
    const last = slice[slice.length - 1];
    out.push({
      heading: first.heading,
      text: slice.map((c) => c.text).join('\n\n'),
      sourceStart: first.sourceStart,
      sourceEnd: last.sourceEnd,
    });
  }
  return out;
}

function isAutoManagedCard(card) {
  const tags = Array.isArray(card?.tags) ? card.tags : [];
  return tags.includes(AUTO_TAG) || tags.includes(AST_TAG);
}

function isAutoManagedLink(link) {
  const id = String(link?.id ?? '');
  return id.startsWith('ast-') || id.startsWith('self-');
}

function ensureRootAnchor(world) {
  if (!world.cards.has(ROOT_ANCHOR_NUID)) {
    world.cards.set(ROOT_ANCHOR_NUID, {
      id: ROOT_ANCHOR_NUID,
      nuid: ROOT_ANCHOR_NUID,
      version: 1,
      title: 'Yggdrasil Root Anchor',
      sig: 'RUNE',
      type: 'RUNE',
      templateId: 'odin-rune',
      content: '// Odin Canonical Root',
      tags: ['system-root'],
      fields: { summary: 'Canonical root anchor of the Odin knowledge vault.' },
    });
  }
}

function loadPreservedVaultState(vaultPath) {
  if (!fs.existsSync(vaultPath)) return null;
  const priorVault = loadWorldVaultFromDisk(vaultPath);
  if (!priorVault) return null;

  const remap = (id) => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
  const aliases = [];
  for (const alias of priorVault.nuidAliases ?? []) {
    if (!alias?.aliasNuid || !alias?.targetNuid) continue;
    aliases.push([alias.aliasNuid, { ...alias, targetNuid: remap(alias.targetNuid) }]);
  }

  const cards = [];
  for (const card of priorVault.cards ?? []) {
    if (!card || !card.nuid) continue;
    const nuid = remap(card.nuid);
    if (nuid === ROOT_ANCHOR_NUID || isAutoManagedCard(card)) continue;
    cards.push([nuid, { ...card, id: nuid, nuid }]);
  }

  const links = [];
  for (const link of priorVault.links ?? []) {
    if (!link || isAutoManagedLink(link)) continue;
    links.push({
      ...link,
      sourceNuid: remap(link.sourceNuid),
      targetNuid: remap(link.targetNuid),
    });
  }

  const epistemicEvents = [];
  for (const ev of priorVault.epistemicEvents ?? []) {
    if (!ev) continue;
    epistemicEvents.push({
      ...ev,
      subjectNuid: remap(ev.subjectNuid),
      observerNuid: remap(ev.observerNuid),
    });
  }

  const whispers = [];
  for (const dId of priorVault.dismissedWhisperIds ?? []) {
    if (dId) {
      whispers.push([
        dId,
        {
          id: dId,
          message: '[DISMISSED]',
          actor: 'yggdrasil:dismissed-tombstone',
          tick: priorVault.tick ?? 0,
          dismissed: true,
        },
      ]);
    }
  }
  for (const w of priorVault.whispers ?? []) {
    if (!w?.id || typeof w.message !== 'string') continue;
    whispers.push([
      w.id,
      {
        ...w,
        ...(w.targetNuid ? { targetNuid: remap(w.targetNuid) } : {}),
      },
    ]);
  }

  return {
    aliases,
    cards,
    links,
    epistemicEvents,
    memories: Array.isArray(priorVault.memories) ? [...priorVault.memories] : [],
    whispers,
    recentChanges: (priorVault.recentChanges ?? []).filter((chg) => Boolean(chg?.changeId)),
    tick: typeof priorVault.tick === 'number' ? priorVault.tick : undefined,
    settings: priorVault.settings,
  };
}

function main() {
  const t0 = performance.now();
  const flags = parseFlags(process.argv.slice(2));
  const wsPaths = resolveWorkspacePaths(flags.dataDir, flags.workspaceId);
  fs.mkdirSync(wsPaths.dir, { recursive: true });

  const lock = acquireWorkspaceLockfile(wsPaths.dir);
  try {
    const engine = createEngine();
    const world = engine.store.getWorld('default');
    const existingManifest = loadWorkspaceManifest(wsPaths.manifestPath);
    let preservedUserCards = 0;

    if (!flags.fresh) {
      let preserved = loadPreservedVaultState(wsPaths.vaultPath);
      if (preserved) {
        for (const [k, v] of preserved.aliases) world.nuidAliases.set(k, v);
        for (const [k, v] of preserved.cards) {
          world.cards.set(k, v);
          preservedUserCards += 1;
        }
        for (const l of preserved.links) world.links.push(l);
        for (const ev of preserved.epistemicEvents) world.epistemicEvents.push(ev);
        for (const mem of preserved.memories) world.memories.push(mem);
        for (const [k, v] of preserved.whispers) world.whispers.set(k, v);
        for (const chg of preserved.recentChanges) world.changes.push(chg);
        if (preserved.tick !== undefined) world.tick = preserved.tick;
        if (preserved.settings) world.settings = preserved.settings;
      }
      preserved = null;
    }

    ensureRootAnchor(world);
    const explicitOwners = new Map();

    // Layer 1: Architecture spine
    for (const node of ARCHITECTURE_NODES) {
      explicitOwners.set(node.nuid, ROOT_ANCHOR_NUID);
      const tags = Array.from(new Set([AUTO_TAG, ...node.tags]));
      world.cards.set(node.nuid, {
        id: node.nuid,
        nuid: node.nuid,
        version: 1,
        title: node.title,
        sig: 'SYS',
        type: 'SYS',
        tags,
        content: `${node.title}\n\n${node.summary}\nEntrypoints: ${node.entrypoints.join(', ')}`,
        fields: {
          summary: node.summary,
          entrypoints: node.entrypoints.join(', '),
        },
        boundary: openBoundary(node.summary),
      });
      world.links.push({
        id: `self-root-${node.nuid}`,
        sourceNuid: ROOT_ANCHOR_NUID,
        targetNuid: node.nuid,
        relationshipType: 'anchors',
        direction: 'forward',
        axis: 'compositional',
        weightMilli: 1000,
      });
    }

    for (const [src, tgt] of ARCHITECTURE_DEPS) {
      world.links.push({
        id: `self-dep-${src}-${tgt}`,
        sourceNuid: src,
        targetNuid: tgt,
        relationshipType: 'depends_on',
        direction: 'forward',
        axis: 'compositional',
        weightMilli: 1000,
      });
    }

    // Layer 2: Full AST-Ear code graph (release astRes immediately after copying into world)
    let fileCount = 0;
    let symbolCount = 0;
    const fileNuidByPath = new Map();
    {
      const astRes = indexRepositoryWithVor({
        repoRoot: REPO_ROOT,
        includeTests: flags.includeTests,
        skipEngine: true,
        skipFilesSummary: true,
        skipArena: true,
        skipLinksArray: true,
        onLink: (link) => {
          world.links.push(internLinkFields(link));
        },
        ...(flags.noScripts ? { includeRoots: SRC_ONLY_INCLUDE_ROOTS } : {}),
      });
      fileCount = astRes.fileCount;
      symbolCount = astRes.symbolCount;

      for (const card of astRes.cards) {
        if (!Array.isArray(card.tags)) card.tags = [];
        if (!card.tags.includes(AUTO_TAG)) card.tags.push(AUTO_TAG);
        const summary =
          card.fields?.summary ||
          card.boundary?.summaryDigest ||
          String(card.content ?? '').slice(0, 180);
        if (!card.fields) card.fields = {};
        card.fields.summary = String(summary);
        world.cards.set(card.nuid, card);
        if (card.sig === 'MOD' && typeof card.fields.file_path === 'string') {
          fileNuidByPath.set(card.fields.file_path, card.nuid);
        }
      }
      astRes.cards.length = 0;
    }

    let attachedModules = 0;
    for (const [filePath, targetNuid] of fileNuidByPath.entries()) {
      const ownerNuid = resolveModuleOwnerNuid(filePath);
      explicitOwners.set(targetNuid, ownerNuid);
      world.links.push({
        id: `self-mod-${ownerNuid}-${slugToken(filePath)}`,
        sourceNuid: ownerNuid,
        targetNuid,
        relationshipType: 'contains',
        direction: 'forward',
        axis: 'compositional',
        weightMilli: 900,
      });
      attachedModules += 1;
    }

    for (const node of ARCHITECTURE_NODES) {
      for (const ep of node.entrypoints) {
        const targetNuid = fileNuidByPath.get(ep);
        if (!targetNuid) continue;
        world.links.push({
          id: `self-entry-${node.nuid}-${slugToken(ep)}`,
          sourceNuid: node.nuid,
          targetNuid,
          relationshipType: 'contains',
          direction: 'forward',
          axis: 'compositional',
          weightMilli: 950,
        });
      }
    }

    // Layer 3: Core docs (heading-split verbatim Box cards with pre-read denylist guard)
    let docFileCount = 0;
    let docSectionCount = 0;
    for (const docSpec of CURATED_DOCS) {
      if (isDenylistedDocPath(docSpec.relPath)) {
        throw new Error(`Refusing to read denylisted doc path: ${docSpec.relPath}`);
      }
      const absPath = path.join(REPO_ROOT, docSpec.relPath);
      if (!fs.existsSync(absPath)) continue;
      const rawText = fs.readFileSync(absPath, 'utf8');
      const rawChunks = splitMarkdownByHeadings(rawText);
      const maxSections = rawText.length > 256_000 ? 16 : 64;
      const chunks = coalesceDocChunks(rawChunks, maxSections);
      if (chunks.length === 0) continue;

      docFileCount += 1;
      const docSlug = slugToken(docSpec.relPath);
      let rootSectionNuid = null;

      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        const secNuid = `ODIN-DOC-SELF_${docSlug}_${i}`;
        const title = chunk.heading ? `${docSpec.relPath} — ${chunk.heading}` : docSpec.relPath;
        const summary = extractSectionSummary(chunk.text, chunk.heading || docSpec.relPath);
        world.cards.set(secNuid, {
          id: secNuid,
          nuid: secNuid,
          version: 1,
          title,
          sig: 'DOC',
          type: 'DOC',
          tags: [AUTO_TAG, 'odin-doc', 'passage'],
          content: chunk.text,
          fields: {
            summary,
            file_path: docSpec.relPath,
            source_title: docSpec.relPath,
            ...(chunk.heading ? { section_heading: chunk.heading } : {}),
            source_start: chunk.sourceStart,
            source_end: chunk.sourceEnd,
          },
          boundary: openBoundary(summary),
        });
        docSectionCount += 1;

        for (const tgtNuid of docSpec.targets) {
          world.links.push({
            id: `self-doc-${docSlug}-${i}-${tgtNuid}`,
            sourceNuid: secNuid,
            targetNuid: tgtNuid,
            relationshipType: 'documents',
            direction: 'forward',
            axis: 'semantic',
            weightMilli: 850,
          });
        }

        if (i === 0) {
          rootSectionNuid = secNuid;
        } else if (rootSectionNuid) {
          world.links.push({
            id: `self-doc-part-${docSlug}-${i}`,
            sourceNuid: secNuid,
            targetNuid: rootSectionNuid,
            relationshipType: 'part_of',
            direction: 'forward',
            axis: 'compositional',
            weightMilli: 800,
          });
        }
        attachDocTargetParents(docSpec, i, secNuid, rootSectionNuid, explicitOwners);
      }
    }

    assignDeterministicContainerParents(world, `vault:${wsPaths.id}`, { explicitOwners });
    explicitOwners.clear();
    const callSiteRefLinksAdded = emitExportedSymbolReferenceLinks(world, REPO_ROOT);

    // Deduplicate links by (sourceNuid, targetNuid, relationshipType) and drop dangling links
    let duplicateLinksDropped = 0;
    let danglingLinksDropped = 0;
    fileNuidByPath.clear();
    {
      const validNuids = new Set();
      for (const [nuid, card] of world.cards.entries()) {
        if (card && !card.deleted) validNuids.add(nuid);
      }
      const seenBySource = new Map();
      let writeIdx = 0;
      for (let i = 0; i < world.links.length; i += 1) {
        const link = world.links[i];
        if (!link || !validNuids.has(link.sourceNuid) || !validNuids.has(link.targetNuid)) {
          danglingLinksDropped += 1;
          continue;
        }
        let byTarget = seenBySource.get(link.sourceNuid);
        if (!byTarget) {
          byTarget = new Map();
          seenBySource.set(link.sourceNuid, byTarget);
        }
        let relSet = byTarget.get(link.targetNuid);
        if (!relSet) {
          relSet = new Set();
          byTarget.set(link.targetNuid, relSet);
        }
        if (relSet.has(link.relationshipType)) {
          duplicateLinksDropped += 1;
          continue;
        }
        relSet.add(link.relationshipType);
        world.links[writeIdx] = link;
        writeIdx += 1;
      }
      world.links.length = writeIdx;
      validNuids.clear();
      seenBySource.clear();
    }

    // Spill large card bodies into OdrerirBlobStore without duplicate writes
    let spilledBodies = 0;
    let blobCompacted = false;
    let blobPruned = 0;
    let blobStats;
    {
      const blobStore = new OdrerirBlobStore(path.join(wsPaths.dir, 'odin-card-bodies.blobs.jsonl'), {
        lruMaxEntries: 8,
        lruMaxBytes: 16 * 1024,
      });
      const liveSpilledNuids = new Set();
      for (const card of world.cards.values()) {
        if (!card || card.deleted) continue;
        if (typeof card.content === 'string' && card.content.length >= blobStore.thresholdChars) {
          liveSpilledNuids.add(card.nuid);
          const res = blobStore.spillIfChanged(card.nuid, card.content);
          if (res.spilled) spilledBodies += 1;
          if (!card.fields) card.fields = {};
          card.fields.contentRef = res.meta.contentRef;
          card.content = '';
        } else if (typeof card.fields?.contentRef === 'string' && blobStore.has(card.nuid)) {
          liveSpilledNuids.add(card.nuid);
        }
      }
      const preCompactStats = blobStore.getStats();
      if (preCompactStats.staleEntries > 0 || preCompactStats.indexedCount > liveSpilledNuids.size) {
        const compacted = blobStore.compact({ liveNuids: liveSpilledNuids });
        blobCompacted = true;
        blobPruned = compacted.prunedCount;
        for (const nuid of liveSpilledNuids) {
          const card = world.cards.get(nuid);
          const meta = blobStore.getMeta(nuid);
          if (card && meta) {
            if (!card.fields) card.fields = {};
            card.fields.contentRef = meta.contentRef;
          }
        }
      }
      blobStats = blobStore.getStats();
    }

    // Persist vault and manifest
    saveWorldVaultToDisk(wsPaths.vaultPath, world);
    const nowIso = new Date().toISOString();
    saveWorkspaceManifest(wsPaths.manifestPath, {
      version: 1,
      id: wsPaths.id,
      name: existingManifest?.name ?? 'ODIN Self-Vault',
      subject: existingManifest?.subject ?? 'ODIN Codebase AST-Ear Graph & Architecture Docs',
      templateId: existingManifest?.templateId ?? 'blank',
      lexiconMode: existingManifest?.lexiconMode ?? 'seeded-9pos',
      createdAt: existingManifest?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });

    const vaultKB = Math.round(fs.statSync(wsPaths.vaultPath).size / 1024);
    const elapsedMs = Math.round(performance.now() - t0);
    const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;

    const result = {
      ok: true,
      workspaceId: wsPaths.id,
      vaultPath: wsPaths.vaultPath,
      includeTests: flags.includeTests,
      fileCount,
      symbolCount,
      docFileCount,
      docSectionCount,
      attachedModules,
      duplicateLinksDropped,
      danglingLinksDropped,
      preservedUserCards,
      spilledBodies,
      blobCompacted,
      blobPruned,
      blobStats,
      totalCards: world.cards.size,
      totalLinks: world.links.length,
      vaultKB,
      elapsedMs,
      heapUsedMb,
    };

    if (flags.json) {
      console.log(JSON.stringify(result));
    } else {
      console.log(`ODIN self-vault indexed: ${result.vaultPath}`);
      console.log(
        `  files=${result.fileCount} symbols=${result.symbolCount} docs=${result.docFileCount} (${result.docSectionCount} sections) includeTests=${result.includeTests} preservedUserCards=${result.preservedUserCards}`,
      );
      console.log(
        `  totalCards=${result.totalCards} totalLinks=${result.totalLinks} attachedModules=${result.attachedModules} dupLinksDropped=${result.duplicateLinksDropped} danglingDropped=${result.danglingLinksDropped}`,
      );
      console.log(
        `  spilledBodies=${result.spilledBodies} blobIndexed=${result.blobStats.indexedCount} blobStale=${result.blobStats.staleEntries} blobPruned=${result.blobPruned} vaultKB=${result.vaultKB} elapsedMs=${result.elapsedMs} heapUsedMb=${result.heapUsedMb}`,
      );
    }
  } finally {
    lock.release();
  }
}

export function persistVorIndexToVault(options) {
  const t0 = performance.now();
  const repoRoot = path.resolve(options.repoRoot);
  const dataDir = path.resolve(options.dataDir);
  const workspaceId = String(options.workspaceId || 'default').trim();
  const rawScope = typeof options.scope === 'string' ? options.scope.trim() : '';
  const normScope = rawScope ? normalizeRepoScope(rawScope) : '';
  const scopeSlug = normScope ? slugToken(normScope).toLowerCase() : '';
  const scopeTag = normScope ? `scope:${normScope}` : '';
  const rawBox = typeof options.serviceBox === 'string' ? options.serviceBox.trim() : '';
  const normBox = rawBox ? normalizeRepoScope(rawBox) : '';
  const includeTests = options.includeTests !== false;
  const includeDocs = Boolean(options.includeDocs);
  const maxFiles = options.maxFiles !== undefined && Number.isFinite(options.maxFiles)
    ? Math.max(1, Math.min(HARD_VOR_MAX_FILES, Math.trunc(options.maxFiles)))
    : DEFAULT_VOR_MAX_FILES;
  const fresh = Boolean(options.fresh);
  const includeRoots = Array.isArray(options.includeRoots) && options.includeRoots.length > 0
    ? options.includeRoots
    : undefined;
  const includeExcludedDirs = Array.isArray(options.includeExcludedDirs) && options.includeExcludedDirs.length > 0
    ? options.includeExcludedDirs
    : undefined;
  const followIncludes = Boolean(options.followIncludes);
  const includeSearchPaths = Array.isArray(options.includeSearchPaths) && options.includeSearchPaths.length > 0
    ? options.includeSearchPaths
    : undefined;

  const isTargetScopeCard = (card) => {
    if (!normScope && !scopeTag) return false;
    if (normScope && card?.fields?.repo_scope === normScope) return true;
    const tags = Array.isArray(card?.tags) ? card.tags : [];
    return Boolean(scopeTag && tags.includes(scopeTag));
  };
  const isTargetScopeLink = (link) => {
    if (!scopeSlug) return false;
    const id = String(link?.id ?? '');
    return id.startsWith(`${scopeSlug.toUpperCase()}-ast-`) || id.startsWith(`${slugToken(normScope)}-ast-`);
  };

  const wsPaths = resolveWorkspacePaths(dataDir, workspaceId);
  fs.mkdirSync(wsPaths.dir, { recursive: true });

  const lock = acquireWorkspaceLockfile(wsPaths.dir);
  try {
    const engine = createEngine();
    const world = engine.store.getWorld('default');
    const existingManifest = loadWorkspaceManifest(wsPaths.manifestPath);

    if (fs.existsSync(wsPaths.vaultPath) && (!fresh || Boolean(rawScope))) {
      const priorVault = loadWorldVaultFromDisk(wsPaths.vaultPath);
      if (priorVault) {
        const remap = (id) => (id === LEGACY_ROOT_ANCHOR_NUID ? ROOT_ANCHOR_NUID : id);
        for (const alias of priorVault.nuidAliases ?? []) {
          if (!alias?.aliasNuid || !alias?.targetNuid) continue;
          world.nuidAliases.set(alias.aliasNuid, { ...alias, targetNuid: remap(alias.targetNuid) });
        }
        const removedNuids = new Set();
        for (const card of priorVault.cards ?? []) {
          if (!card || !card.nuid) continue;
          const nuid = remap(card.nuid);
          if (nuid === ROOT_ANCHOR_NUID) continue;
          if (fresh && rawScope && isTargetScopeCard(card)) {
            removedNuids.add(nuid);
            continue;
          }
          if (rawScope && isTargetScopeCard(card)) {
            removedNuids.add(nuid);
            continue;
          }
          world.cards.set(nuid, { ...card, id: nuid, nuid });
        }
        for (const link of priorVault.links ?? []) {
          if (!link) continue;
          if (String(link.id ?? '').startsWith('seam-')) continue;
          const src = remap(link.sourceNuid);
          const dst = remap(link.targetNuid);
          if (rawScope && (isTargetScopeLink(link) || removedNuids.has(src) || removedNuids.has(dst))) {
            continue;
          }
          world.links.push({ ...link, sourceNuid: src, targetNuid: dst });
        }
        for (const ev of priorVault.epistemicEvents ?? []) {
          if (!ev) continue;
          world.epistemicEvents.push({
            ...ev,
            subjectNuid: remap(ev.subjectNuid),
            observerNuid: remap(ev.observerNuid),
          });
        }
        for (const mem of priorVault.memories ?? []) world.memories.push(mem);
        for (const dId of priorVault.dismissedWhisperIds ?? []) {
          if (dId) {
            world.whispers.set(dId, {
              id: dId,
              message: '[DISMISSED]',
              actor: 'yggdrasil:dismissed-tombstone',
              tick: priorVault.tick ?? 0,
              dismissed: true,
            });
          }
        }
        for (const w of priorVault.whispers ?? []) {
          if (!w?.id || typeof w.message !== 'string') continue;
          world.whispers.set(w.id, {
            ...w,
            ...(w.targetNuid ? { targetNuid: remap(w.targetNuid) } : {}),
          });
        }
        for (const chg of priorVault.recentChanges ?? []) {
          if (chg?.changeId) world.changes.push(chg);
        }
        if (typeof priorVault.tick === 'number') world.tick = priorVault.tick;
        if (priorVault.settings) world.settings = priorVault.settings;
      }
    }

    ensureRootAnchor(world);

    let fileCount = 0;
    let symbolCount = 0;
    let docFileCount = 0;
    let docSectionCount = 0;
    let linkCount = 0;
    let arenaFactCount = 0;
    let resolvedRoots = [];
    let truncatedByCap = false;
    let skippedSecretFilesCount = 0;
    let skippedExcludedDirs = [];
    let emptyScanHint;
    {
      const astRes = indexRepositoryWithVor({
        repoRoot,
        includeTests,
        ...(includeDocs ? { includeDocs: true } : {}),
        maxFiles,
        skipEngine: true,
        skipFilesSummary: true,
        skipLinksArray: true,
        onLink: (link) => {
          world.links.push(internLinkFields(link));
        },
        ...(includeRoots ? { includeRoots } : {}),
        ...(includeExcludedDirs ? { includeExcludedDirs } : {}),
        ...(followIncludes ? { followIncludes: true } : {}),
        ...(includeSearchPaths ? { includeSearchPaths } : {}),
        ...(rawScope ? { scope: rawScope } : {}),
        ...(rawBox ? { serviceBox: rawBox } : {}),
      });
      fileCount = astRes.fileCount;
      symbolCount = astRes.symbolCount;
      docFileCount = astRes.docFileCount ?? 0;
      docSectionCount = astRes.docSectionCount ?? 0;
      linkCount = astRes.linkCount;
      arenaFactCount = astRes.arenaFactCount;
      resolvedRoots = [...astRes.includeRoots];
      truncatedByCap = Boolean(astRes.truncatedByCap);
      skippedSecretFilesCount = astRes.skippedSecretFilesCount ?? 0;
      skippedExcludedDirs = [...(astRes.skippedExcludedDirs ?? [])];
      emptyScanHint = astRes.emptyScanHint;

      for (const card of astRes.cards) {
        const summary =
          card.fields?.summary ||
          card.boundary?.summaryDigest ||
          String(card.content ?? '').slice(0, 180);
        if (!card.fields) card.fields = {};
        card.fields.summary = String(summary);
        world.cards.set(card.nuid, card);
      }
      astRes.cards.length = 0;
    }

    // Recompute cross-service seam links across all scopes in the vault
    const seamReport = analyzeCrossServiceSeams(world);
    for (const seamLink of seamReport.crossServiceLinks) {
      world.links.push(seamLink);
    }

    assignDeterministicContainerParents(world, `vault:${wsPaths.id}`);
    emitExportedSymbolReferenceLinks(world, repoRoot);

    // Deduplicate links and drop dangling edges
    const seenLinkKeys = new Set();
    let writeIdx = 0;
    for (let i = 0; i < world.links.length; i += 1) {
      const l = world.links[i];
      if (!l || !world.cards.has(l.sourceNuid) || !world.cards.has(l.targetNuid)) continue;
      const key = `${l.sourceNuid}|${l.targetNuid}|${l.relationshipType}|${l.direction}|${l.axis ?? ''}`;
      if (seenLinkKeys.has(key)) continue;
      seenLinkKeys.add(key);
      world.links[writeIdx++] = l;
    }
    world.links.length = writeIdx;

    // Spill large card bodies into OdrerirBlobStore without duplicate writes
    let spilledBodies = 0;
    {
      const blobStore = new OdrerirBlobStore(path.join(wsPaths.dir, 'odin-card-bodies.blobs.jsonl'), {
        lruMaxEntries: 8,
        lruMaxBytes: 16 * 1024,
      });
      const liveSpilledNuids = new Set();
      for (const card of world.cards.values()) {
        if (!card || card.deleted) continue;
        if (typeof card.content === 'string' && card.content.length >= blobStore.thresholdChars) {
          liveSpilledNuids.add(card.nuid);
          const res = blobStore.spillIfChanged(card.nuid, card.content);
          if (res.spilled) spilledBodies += 1;
          if (!card.fields) card.fields = {};
          card.fields.contentRef = res.meta.contentRef;
          card.content = '';
        } else if (typeof card.fields?.contentRef === 'string' && blobStore.has(card.nuid)) {
          liveSpilledNuids.add(card.nuid);
        }
      }
      const preCompactStats = blobStore.getStats();
      if (preCompactStats.staleEntries > 0 || preCompactStats.indexedCount > liveSpilledNuids.size) {
        blobStore.compact({ liveNuids: liveSpilledNuids });
        for (const nuid of liveSpilledNuids) {
          const card = world.cards.get(nuid);
          const meta = blobStore.getMeta(nuid);
          if (card && meta) {
            if (!card.fields) card.fields = {};
            card.fields.contentRef = meta.contentRef;
          }
        }
      }
    }

    saveWorldVaultToDisk(wsPaths.vaultPath, world);
    const nowIso = new Date().toISOString();
    const label = rawScope || path.basename(repoRoot);
    saveWorkspaceManifest(wsPaths.manifestPath, {
      version: 1,
      id: wsPaths.id,
      name: existingManifest?.name ?? options.vaultName ?? `ODIN Repo Vault (${label})`,
      subject: existingManifest?.subject ?? options.vaultSubject ?? `Vor Code Graph (${label})`,
      templateId: existingManifest?.templateId ?? 'blank',
      lexiconMode: existingManifest?.lexiconMode ?? 'seeded-9pos',
      createdAt: existingManifest?.createdAt ?? nowIso,
      updatedAt: nowIso,
    });

    const vaultKB = Math.round(fs.statSync(wsPaths.vaultPath).size / 1024);
    const elapsedMs = Math.round(performance.now() - t0);
    const heapUsedMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 10) / 10;

    return {
      ok: true,
      dryRun: false,
      repoRoot,
      workspaceId: wsPaths.id,
      vaultPath: wsPaths.vaultPath,
      scope: rawScope || null,
      serviceBox: rawBox || null,
      includeRoots: resolvedRoots,
      includeTests,
      maxFiles,
      truncatedByCap,
      fileCount,
      symbolCount,
      ...(includeDocs ? { includeDocs: true, docFileCount, docSectionCount } : {}),
      linkCount,
      arenaFactCount,
      totalCards: world.cards.size,
      totalLinks: world.links.length,
      skippedSecretFilesCount,
      skippedExcludedDirs,
      ...(emptyScanHint ? { emptyScanHint } : {}),
      seamSummary: seamReport.summary,
      spilledBodies,
      vaultKB,
      elapsedMs,
      heapUsedMb,
    };
  } finally {
    lock.release();
  }
}

const isDirectEntry =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectEntry) {
  main();
}
