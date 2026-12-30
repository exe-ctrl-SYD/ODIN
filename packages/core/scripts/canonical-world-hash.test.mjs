// SPDX-License-Identifier: Apache-2.0
// @target: /packages/core/scripts/canonical-world-hash.test.mjs | @lang: javascript | @theory: Cryptography & Event Sourcing
// @intent: Verify incremental SHA-256 matches FIPS vectors and that streamed computeCanonicalWorldHash stays byte-identical to sha256Hex(serializeCanonicalActiveWorldState(...)).

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeCanonicalScopedWorldHash,
  computeCanonicalWorldHash,
  createEmptyWorldState,
  createSha256Hasher,
  serializeCanonicalActiveWorldState,
  sha256Hex,
} from '../dist/index.js';

function oldCanonicalHash(state) {
  return sha256Hex(serializeCanonicalActiveWorldState(state));
}

function makeCard(nuid, extras = {}) {
  return {
    id: nuid,
    nuid,
    title: extras.title ?? nuid,
    type: extras.type ?? 'CPT',
    sig: extras.sig ?? 'CPT',
    tags: extras.tags ?? ['hash'],
    content: extras.content ?? `Body for ${nuid}`,
    fields: extras.fields ?? {},
    version: extras.version ?? 1,
    ...extras,
  };
}

test('incremental SHA-256 matches FIPS 180-4 and NIST vectors', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
  assert.equal(
    sha256Hex('abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu'),
    'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1',
  );

  const millionA = 'a'.repeat(1_000_000);
  assert.equal(sha256Hex(millionA), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');

  const chunked = createSha256Hasher();
  chunked.update('a'.repeat(333_333));
  chunked.update('a'.repeat(333_333));
  chunked.update('a'.repeat(333_334));
  assert.equal(chunked.digestHex(), 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
});

test('incremental SHA-256 preserves UTF-8 across chunk and surrogate boundaries', () => {
  const samples = [
    'İstanbul ıslak ığdır',
    'emoji 😀🔒 and mixed İ/ı',
    'plain ASCII then 漢字',
    '\uD800 unpaired high',
    'unpaired low \uDC00 tail',
  ];
  for (const sample of samples) {
    const oneShot = sha256Hex(sample);
    const hasher = createSha256Hasher();
    for (let i = 0; i < sample.length; i += 1) {
      hasher.update(sample[i]);
    }
    assert.equal(hasher.digestHex(), oneShot, `chunked mismatch for ${JSON.stringify(sample)}`);
  }

  const emoji = '😀';
  assert.equal(emoji.length, 2);
  const split = createSha256Hasher();
  split.update(emoji[0]);
  split.update(emoji[1]);
  assert.equal(split.digestHex(), sha256Hex(emoji));
});

test('computeCanonicalWorldHash matches serializeCanonicalActiveWorldState across worlds', () => {
  const empty = createEmptyWorldState('empty');
  assert.equal(computeCanonicalWorldHash(empty), oldCanonicalHash(empty));

  const unicode = createEmptyWorldState('unicode-tr');
  unicode.cards.set(
    'ODIN-CPT-TR',
    makeCard('ODIN-CPT-TR', {
      title: 'İstanbul kaydı',
      content: 'Türkçe İ/ı ve emoji 😀 kilitli kutu.',
      tags: ['ığdır', 'İ'],
      fields: { note: 'ıslak zemin', mark: 'İ' },
    }),
  );
  unicode.cards.set(
    'ODIN-CPT-EMOJI',
    makeCard('ODIN-CPT-EMOJI', {
      title: 'Seal 🔒',
      content: 'Boundary digest with 😀',
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 0,
        causalPermMilli: 0,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'author-only',
        shadowGated: true,
        summaryDigest: 'İçerik gizli 😀',
      },
    }),
  );
  unicode.links.push({
    id: 'lnk-emoji',
    sourceNuid: 'ODIN-CPT-TR',
    targetNuid: 'ODIN-CPT-EMOJI',
    relationshipType: 'contains',
    direction: 'forward',
    axis: 'spatial',
    weightMilli: 700,
  });
  unicode.intents.set('ODIN-CPT-TR', 'audit-İ');
  unicode.epistemicEvents.push({
    id: 'ep-1',
    kind: 'observed',
    observer: 'creator:syd',
    subjectNuid: 'ODIN-CPT-TR',
    tick: 1,
    fact: 'İ görüldü',
  });
  unicode.memories.push({
    id: 'mem-1',
    observer: 'creator:syd',
    summary: 'Hatıra 😀',
    sourceFacts: ['İ/ı'],
    tick: 1,
    salienceMilli: 500,
  });
  unicode.nuidAliases.set('ALIAS-İ', {
    aliasNuid: 'ALIAS-İ',
    targetNuid: 'ODIN-CPT-TR',
    componentId: 'core',
    mark: 'FE',
    surface: 'İstanbul',
  });
  assert.equal(computeCanonicalWorldHash(unicode), oldCanonicalHash(unicode));

  const sealed = createEmptyWorldState('sealed');
  sealed.settings.maxPersonaMode = 'discovery';
  sealed.settings.shadowEnabled = true;
  sealed.settings.shadowPurpose = 'İnceleme';
  sealed.cards.set(
    'BOX-OPEN',
    makeCard('BOX-OPEN', {
      title: 'Open box',
      boundary: {
        state: 'open',
        epistemicPermMilli: 1000,
        causalPermMilli: 1000,
        kineticPermMilli: 1000,
        physicalPermMilli: 1000,
      },
    }),
  );
  sealed.cards.set(
    'BOX-SEALED',
    makeCard('BOX-SEALED', {
      title: 'Sealed box',
      content: 'secret İ payload',
      fieldMeta: {
        secret: { visibility: 'author-only', linksTo: ['BOX-OPEN'] },
        skipMe: null,
      },
      selfUnawareFields: ['secret'],
      utilities: { curiosity: 400 },
      boundary: {
        state: 'sealed',
        epistemicPermMilli: 100,
        causalPermMilli: 50,
        kineticPermMilli: 0,
        physicalPermMilli: 0,
        clearance: 'hidden',
        summaryDigest: 'masked',
      },
    }),
  );
  sealed.cards.set('BOX-DELETED', makeCard('BOX-DELETED', { deleted: true, title: 'gone' }));
  sealed.links.push(
    {
      id: 'lnk-b',
      sourceNuid: 'BOX-OPEN',
      targetNuid: 'BOX-SEALED',
      relationshipType: 'guards',
      isSecret: true,
    },
    {
      id: 'lnk-a',
      sourceNuid: 'BOX-SEALED',
      targetNuid: 'BOX-DELETED',
      relationshipType: 'tombstone',
    },
  );
  assert.equal(computeCanonicalWorldHash(sealed), oldCanonicalHash(sealed));

  const engineWorld = createEmptyWorldState('default');
  for (let i = 0; i < 32; i += 1) {
    const nuid = `N${String(i).padStart(2, '0')}`;
    engineWorld.cards.set(nuid, makeCard(nuid, { content: i === 7 ? 'İstanbul 😀' : `card ${i}` }));
  }
  assert.equal(computeCanonicalWorldHash(engineWorld), oldCanonicalHash(engineWorld));

  const scoped = createEmptyWorldState('scoped');
  scoped.cards.set('ROOT', makeCard('ROOT', { title: 'Root' }));
  scoped.cards.set('CHILD', makeCard('CHILD', { title: 'Child', parentPlaceNuid: 'ROOT' }));
  scoped.cards.set('OUT', makeCard('OUT', { title: 'Outside' }));
  const scopeNuids = new Set(['ROOT', 'CHILD']);
  const scopedBefore = computeCanonicalScopedWorldHash(scoped, scopeNuids);
  scoped.cards.get('OUT').fields.status = 'changed';
  assert.equal(computeCanonicalScopedWorldHash(scoped, scopeNuids), scopedBefore);
  scoped.cards.get('CHILD').fields.status = 'changed';
  assert.notEqual(computeCanonicalScopedWorldHash(scoped, scopeNuids), scopedBefore);
});
