// @target: /scripts/wave-c-card-slimming-1to1.test.mjs [new file] | @lang: javascript | @theory: Wave C Card Slimming, 1:1 Storage & Component Ownership
// @intent: Verify C1 (compact persisted card envelope omitting redundant id/type/summaryDigest/echoed content), C2 (zero double-dump between state.facts and core.Custom + lazy summaryDigest), C3 (shared compactCardCodec across vault.json and Urðarbrunnr ROM shards), legacy v1 migration, Heimdall sealed boundary preservation, and dual-locale byte parity under 96 MB heap.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  createEngine,
  defaultPermsForBoundaryState,
  extractCognitiveNode,
} from '../packages/core/dist/index.js';
import {
  CARD_ENVELOPE_VERSION,
  SealShardedRomReader,
  compactCardForPersistence,
  compileSubsystemCartridge,
  hydratePersistedCard,
  loadWorldVaultFromDisk,
  saveWorldVaultToDisk,
} from '../packages/core-store-json/dist/index.js';
import { persistVorIndexToVault } from './index-self-vault.mjs';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const storePkgUrl = pathToFileURL(path.join(rootDir, 'packages/core-store-json/dist/index.js')).href;

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

test('Wave C1 & C3: vault.json and ROM shards share compact card envelope (no dup id/type/summaryDigest/TEC echo) and hydrate losslessly', () => {
  const repo = makeTempDir('odin-wc-repo-');
  const dataDir = makeTempDir('odin-wc-data-');
  const cartOut = makeTempDir('odin-wc-cart-');
  try {
    writeFile(
      path.join(repo, 'src/alpha.ts'),
      [
        '// @intent: Alpha service module for Wave C verification.',
        '/** Adds two numbers deterministically. */',
        'export function alphaAdd(a: number, b: number): number {',
        '  return helperDouble(a) + b;',
        '}',
        'export function helperDouble(x: number): number { return x * 2; }',
      ].join('\n'),
    );
    writeFile(
      path.join(repo, 'src/secret_mod.ts'),
      'export function secretTokenFn(): string { return "top-secret"; }\n',
    );

    const saved = persistVorIndexToVault({
      repoRoot: repo,
      dataDir,
      workspaceId: 'wavec',
      scope: 'wavec',
      includeRoots: ['src'],
    });
    assert.equal(saved.ok, true);

    // Inspect raw vault.json on disk (bypassing hydration!)
    const rawVault = JSON.parse(fs.readFileSync(saved.vaultPath, 'utf8'));
    assert.equal(rawVault.version, 1, 'keep vault version=1 for backward compatibility');
    assert.equal(rawVault.cardEnvelopeVersion, CARD_ENVELOPE_VERSION);
    assert.ok(rawVault.cards.length >= 3);

    for (const rawCard of rawVault.cards) {
      assert.equal(rawCard.id, undefined, `expected redundant id omitted on ${rawCard.nuid}`);
      assert.equal(rawCard.type, undefined, `expected redundant type omitted on ${rawCard.nuid}`);
      if (rawCard.boundary && rawCard.boundary.state === 'open') {
        assert.equal(
          rawCard.boundary.summaryDigest,
          undefined,
          `expected duplicate open summaryDigest omitted on ${rawCard.nuid}`,
        );
        assert.equal(rawCard.boundary.epistemicPermMilli, undefined);
        assert.equal(rawCard.boundary.clearance, undefined);
      }
      if (rawCard.sig === 'TEC' && !rawCard.fields?.contentRef) {
        assert.equal(
          rawCard.content,
          undefined,
          `expected echoed TEC content omitted on ${rawCard.nuid}`,
        );
      }
    }

    // Hydrated loadWorldVaultFromDisk restores id, type, perms, summaryDigest, and synthesized content
    const hydrated = loadWorldVaultFromDisk(saved.vaultPath);
    assert.ok(hydrated);
    const alphaTec = hydrated.cards.find((c) => c.sig === 'TEC' && c.fields?.symbol_name === 'alphaAdd');
    assert.ok(alphaTec);
    assert.equal(alphaTec.id, alphaTec.nuid);
    assert.equal(alphaTec.type, 'TEC');
    assert.equal(alphaTec.boundary.epistemicPermMilli, 1000);
    assert.equal(alphaTec.boundary.clearance, 'public');
    assert.equal(alphaTec.boundary.summaryDigest, alphaTec.fields.summary.slice(0, 220));
    assert.match(alphaTec.content, /function alphaAdd at src\/alpha\.ts:/);

    // C3: Cartridge ROM uses the exact same compactCardCodec and preserves sealed summaryDigest
    const cart = compileSubsystemCartridge({
      repoRoot: repo,
      subsystemId: 'src',
      outDir: cartOut,
      includeRoots: ['src'],
      sealedPaths: ['src/secret_mod.ts'],
    });
    assert.equal(cart.ok, true);
    const reader = new SealShardedRomReader(cart.romDir, 'creator');
    try {
      const modCard = reader.readCardByNuid(
        hydrated.cards.find((c) => c.sig === 'MOD' && c.fields?.file_path === 'src/alpha.ts')?.nuid ?? '',
      );
      if (modCard) {
        assert.equal(modCard.id, modCard.nuid);
        assert.equal(modCard.type, 'MOD');
      }
      const pubReader = new SealShardedRomReader(cart.romDir, 'external');
      try {
        const chunkIds = reader.listChunkIds();
        const secretChunk = chunkIds.find((id) => id.startsWith('secret:'));
        assert.ok(secretChunk, 'expected secret chunk for sealed file');
        const secretCards = reader.readChunkCards(secretChunk);
        assert.ok(secretCards.length >= 1);
        for (const sc of secretCards) {
          assert.equal(sc.boundary.state, 'sealed');
          assert.equal(sc.boundary.clearance, 'author-only');
          assert.match(String(sc.boundary.summaryDigest), /^Sealed /);
          // Also check direct compactCardForPersistence preserves sealed boundary verbatim
          const compacted = compactCardForPersistence(sc);
          assert.equal(compacted.boundary.summaryDigest, sc.boundary.summaryDigest);
          assert.equal(compacted.boundary.clearance, 'author-only');
        }
        assert.equal(pubReader.listChunkIds().some((id) => id.startsWith('secret:')), false);
      } finally {
        pubReader.close();
      }
    } finally {
      reader.close();
    }
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(cartOut, { recursive: true, force: true });
  }
});

test('Wave C1 migration: legacy v1 vault with dup id/type/summaryDigest and inline content upgrades losslessly', () => {
  const dir = makeTempDir('odin-wc-mig-');
  try {
    const vaultPath = path.join(dir, 'vault.json');
    const legacyVault = {
      version: 1,
      savedAt: '2026-01-01T00:00:00.000Z',
      worldId: 'default',
      tick: 3,
      settings: {},
      cards: [
        {
          id: 'ODIN-DOC-LEGACY',
          nuid: 'ODIN-DOC-LEGACY',
          version: 1,
          title: 'Legacy Prose Note',
          sig: 'DOC',
          type: 'DOC',
          tags: ['note'],
          content: 'Verbatim human prose that must never be dropped.',
          fields: { summary: 'Legacy Prose Note summary.' },
          boundary: {
            state: 'open',
            ...defaultPermsForBoundaryState('open'),
            clearance: 'public',
            summaryDigest: 'Legacy Prose Note summary.',
          },
        },
        {
          id: 'ODIN-TEC-SPILLED',
          nuid: 'ODIN-TEC-SPILLED',
          version: 1,
          title: 'Spilled Ref Card',
          sig: 'TEC',
          type: 'TEC',
          tags: [],
          content: '',
          fields: {
            summary: 'Spilled summary',
            contentRef: 'odrerir:ODIN-TEC-SPILLED:900:0',
            symbol_name: 'spilledFn',
            symbol_kind: 'function',
            span: 'src/a.ts:1-10',
          },
        },
      ],
      links: [],
      epistemicEvents: [],
      memories: [],
    };
    fs.writeFileSync(vaultPath, JSON.stringify(legacyVault, null, 2), 'utf8');

    const loaded = loadWorldVaultFromDisk(vaultPath);
    assert.ok(loaded);
    assert.equal(loaded.cards.length, 2);
    const prose = loaded.cards.find((c) => c.nuid === 'ODIN-DOC-LEGACY');
    assert.equal(prose.content, 'Verbatim human prose that must never be dropped.');
    const spilled = loaded.cards.find((c) => c.nuid === 'ODIN-TEC-SPILLED');
    assert.equal(spilled.content, '', 'contentRef-spilled card must keep empty content for blob hydration');

    // Re-save upgrades atomically to Wave C compact envelope
    const eng = createEngine();
    const w = eng.store.getWorld('default');
    for (const c of loaded.cards) w.cards.set(c.nuid, c);
    saveWorldVaultToDisk(vaultPath, w);
    const upgradedRaw = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
    assert.equal(upgradedRaw.cardEnvelopeVersion, CARD_ENVELOPE_VERSION);
    const rawProse = upgradedRaw.cards.find((c) => c.nuid === 'ODIN-DOC-LEGACY');
    assert.equal(rawProse.id, undefined);
    assert.equal(rawProse.type, undefined);
    assert.equal(rawProse.content, 'Verbatim human prose that must never be dropped.');
    assert.equal(rawProse.boundary.summaryDigest, undefined);

    // Direct hydratePersistedCard round-trip with omitted content & contentRef
    const hSpilled = hydratePersistedCard({
      nuid: 'ODIN-X',
      sig: 'MOD',
      fields: { contentRef: 'odrerir:ODIN-X:700:0', file_path: 'a.ts', line_count: 50 },
    });
    assert.equal(hSpilled.content, '');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Wave C2: extractCognitiveNode stops double-dumping state.facts into core.Custom and derives summaryDigest lazily', () => {
  const pureTec = {
    id: 'ODIN-TEC-PURE',
    nuid: 'ODIN-TEC-PURE',
    version: 1,
    title: 'pureFn',
    sig: 'TEC',
    type: 'TEC',
    tags: [],
    content: '',
    fields: {
      file_path: 'src/math.ts',
      symbol_name: 'pureFn',
      symbol_kind: 'function',
      span: 'src/math.ts:1-5',
      summary: 'Pure deterministic helper function.',
      signature: 'export function pureFn(x: number): number',
    },
    boundary: {
      state: 'open',
      ...defaultPermsForBoundaryState('open'),
      clearance: 'public',
    },
  };
  const pureNode = extractCognitiveNode(pureTec);
  assert.equal(pureNode.state.facts.file_path, 'src/math.ts');
  assert.equal(pureNode.state.facts.summary, 'Pure deterministic helper function.');
  assert.equal(pureNode.boundary.summaryDigest, 'Pure deterministic helper function.');
  assert.equal(
    pureNode.facets?.components?.['core.Custom'],
    undefined,
    'pure TEC card with no extension keys must not emit core.Custom double-dump',
  );

  const extTec = {
    ...pureTec,
    nuid: 'ODIN-TEC-EXT',
    id: 'ODIN-TEC-EXT',
    fields: {
      ...pureTec.fields,
      tec_x_custom: 'ext-value',
    },
  };
  const extNode = extractCognitiveNode(extTec);
  assert.equal(extNode.state.facts.tec_x_custom, undefined, 'extension key belongs strictly to core.Custom');
  assert.equal(extNode.facets?.components?.['core.Custom']?.tec_x_custom, 'ext-value');
  for (const key of Object.keys(extNode.facets?.components?.['core.Custom'] ?? {})) {
    assert.equal(
      Object.prototype.hasOwnProperty.call(extNode.state.facts, key),
      false,
      `key "${key}" must not appear in both state.facts and core.Custom`,
    );
  }

  // Sealed cards must NEVER derive summaryDigest from fields.summary
  const sealedCard = {
    ...pureTec,
    nuid: 'ODIN-TEC-SEALED',
    id: 'ODIN-TEC-SEALED',
    fields: { ...pureTec.fields, summary: 'SECRET_DO_NOT_LEAK' },
    boundary: {
      state: 'sealed',
      ...defaultPermsForBoundaryState('sealed'),
      clearance: 'author-only',
      summaryDigest: 'Sealed symbol',
    },
  };
  const sealedNode = extractCognitiveNode(sealedCard);
  assert.equal(sealedNode.boundary.summaryDigest, 'Sealed symbol');
});

test('Wave C dual-locale byte parity (LC_ALL=C vs tr_TR.UTF-8) on compact vault.json and ROM shards', () => {
  const repo = makeTempDir('odin-wc-loc-repo-');
  const outC = makeTempDir('odin-wc-loc-c-');
  const outTr = makeTempDir('odin-wc-loc-tr-');
  try {
    writeFile(
      path.join(repo, 'src/Index_Item.ts'),
      'export function InitItem(id: string): string { return id; }\n',
    );
    const run = (locale, outDir) => {
      const script = `
        import fs from 'node:fs';
        import path from 'node:path';
        import { compileSubsystemCartridge, compactCardForPersistence } from ${JSON.stringify(storePkgUrl)};
        const r = compileSubsystemCartridge({
          repoRoot: ${JSON.stringify(repo)},
          subsystemId: 'src',
          outDir: ${JSON.stringify(outDir)},
          includeRoots: ['src'],
        });
        const pubBin = fs.readFileSync(path.join(r.romDir, 'public.bin'));
        const cat = fs.readFileSync(r.catalogPath);
        process.stdout.write(JSON.stringify({
          pubBytes: pubBin.length,
          catBytes: cat.length,
          sample: compactCardForPersistence({
            id: 'N1', nuid: 'N1', sig: 'TEC', type: 'TEC', title: 'InitItem', version: 1, content: '', tags: [],
            fields: { summary: 'Item init', symbol_name: 'InitItem', symbol_kind: 'function', span: 'a.ts:1-1' },
            boundary: { state: 'open', epistemicPermMilli: 1000, causalPermMilli: 1000, kineticPermMilli: 1000, physicalPermMilli: 1000, clearance: 'public', summaryDigest: 'Item init' },
          }),
        }));
      `;
      return execFileSync(
        process.execPath,
        ['--max-old-space-size=96', '--max-semi-space-size=2', '--input-type=module', '-e', script],
        { encoding: 'utf8', env: { ...process.env, LC_ALL: locale, LANG: locale } },
      );
    };
    const cOut = run('C', outC);
    const trOut = run('tr_TR.UTF-8', outTr);
    assert.equal(trOut, cOut);
    assert.ok(
      fs.readFileSync(path.join(outC, 'src', 'public.bin')).equals(
        fs.readFileSync(path.join(outTr, 'src', 'public.bin')),
      ),
    );
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(outC, { recursive: true, force: true });
    fs.rmSync(outTr, { recursive: true, force: true });
  }
});
