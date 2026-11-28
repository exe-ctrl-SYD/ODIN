// Task 2.4: Conservative common-noun plural folding, junk filtering, core head-noun preservation, and idempotent re-ingest.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clusterPersonalNames,
  commonNounIdentityKey,
  entityIdentityKey,
  preferSingularCommonTitle,
  singularizeCommonNounWord,
  uncertainSurfacePairs,
} from '../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  isFurnitureLine,
  isJunkEntityName,
} from '../packages/linguistics/dist/index.js';

test('2.4 conservative common-noun singularization preserves -s/-us/-is words and personal names', () => {
  // Regular common-noun plurals fold cleanly
  assert.equal(singularizeCommonNounWord('muscles'), 'muscle');
  assert.equal(singularizeCommonNounWord('bones'), 'bone');
  assert.equal(singularizeCommonNounWord('kidneys'), 'kidney');
  assert.equal(singularizeCommonNounWord('arteries'), 'artery');
  assert.equal(singularizeCommonNounWord('cavities'), 'cavity');
  assert.equal(singularizeCommonNounWord('branches'), 'branch');
  assert.equal(singularizeCommonNounWord('reflexes'), 'reflex');
  assert.equal(singularizeCommonNounWord('processes'), 'process');
  assert.equal(singularizeCommonNounWord('hearts'), 'heart');
  assert.equal(singularizeCommonNounWord('valves'), 'valve');
  assert.equal(singularizeCommonNounWord('calories'), 'calorie');

  // Singular -s / -us / -is / -ss / -ics words must remain intact
  for (const unchanged of [
    'hippocampus',
    'homeostasis',
    'physics',
    'gas',
    'lens',
    'species',
    'iris',
    'axis',
    'pancreas',
    'diabetes',
    'biceps',
  ]) {
    assert.equal(singularizeCommonNounWord(unchanged), unchanged, `${unchanged} should not be stripped`);
  }

  // Personal names and acronyms are excluded from plural stripping
  assert.equal(commonNounIdentityKey('Rogers', { personal: true }), 'rogers');
  assert.equal(commonNounIdentityKey('Carl Rogers', { sig: 'PER' }), 'carl rogers');
  assert.equal(commonNounIdentityKey('Dantès', { personal: true }), 'dantes');
  assert.equal(commonNounIdentityKey('CNS'), 'cns');
  assert.equal(commonNounIdentityKey('AIDS'), 'aids');

  // Prefer singular common title while respecting personal names
  assert.equal(preferSingularCommonTitle('Muscles', 'Muscle'), 'Muscle');
  assert.equal(preferSingularCommonTitle('Muscle', 'Muscles'), 'Muscle');
  assert.equal(preferSingularCommonTitle('Bones', 'Bone'), 'Bone');

  // clusterPersonalNames folds non-personal singular/plural pairs with singular canonical title
  const clustered = clusterPersonalNames([
    { id: 'm1', name: 'Muscles', sig: 'PHY', neighbours: ['contraction'] },
    { id: 'm2', name: 'Muscle', sig: 'PHY', neighbours: ['contraction'] },
    { id: 'b1', name: 'Bones', sig: 'PHY' },
    { id: 'b2', name: 'Bone', sig: 'PHY' },
    { id: 'k1', name: 'Kidneys', sig: 'PHY' },
    { id: 'k2', name: 'Kidney', sig: 'PHY' },
  ]);
  const byCanon = new Map(clustered.clusters.map((c) => [c.canonical, c]));
  assert.ok(byCanon.has('Muscle'), 'Expected singular Muscle cluster');
  assert.ok(byCanon.get('Muscle').aliases.includes('Muscles'));
  assert.ok(byCanon.get('Muscle').reasons.includes('plural'));
  assert.ok(byCanon.has('Bone'));
  assert.ok(byCanon.get('Bone').aliases.includes('Bones'));
  assert.ok(byCanon.has('Kidney'));
  assert.ok(byCanon.get('Kidney').aliases.includes('Kidneys'));

  // Conflicting context stays separate (never merges across conflicting domains)
  const conflicting = clusterPersonalNames([
    { id: 'r1', name: 'reflection', sig: 'CPT', neighbours: ['mirror', 'lens'] },
    { id: 'r2', name: 'reflections', sig: 'CPT', neighbours: ['memory', 'log'] },
  ]);
  assert.equal(conflicting.clusters.length, 2);

  // Personal singular/plural surface lookalikes stay separate
  const people = clusterPersonalNames([
    { id: 'p1', name: 'Roger', personal: true, sig: 'PER' },
    { id: 'p2', name: 'Rogers', personal: true, sig: 'PER' },
  ]);
  assert.equal(people.clusters.length, 2);

  // uncertainSurfacePairs uses conservative singularization (never 'muscl' or 'hippocampu')
  const pairs = uncertainSurfacePairs(['Muscle', 'Muscles', 'Hippocampus', 'Homeostasis']);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].name, 'Muscle');
  assert.equal(pairs[0].other, 'Muscles');
});

test('2.4 junk filters reject verb/dangling fragments and front-matter credits without dropping valid terms', () => {
  for (const junk of [
    'then chew food',
    'chew food',
    'also digest food',
    'Kidney per',
    'Heart of',
    'Blood and',
    'Photo credit: Textbook Publisher',
    'Image credit',
    'Senior Contributing Authors',
    'Creative Commons Attribution 4.0',
    'ISBN 978-1-938168-13-0',
    'All Rights Reserved',
  ]) {
    assert.equal(isJunkEntityName(junk), true, `Expected junk: "${junk}"`);
  }

  assert.equal(isFurnitureLine('Photo credit: Anatomy Atlas'), true);
  assert.equal(isFurnitureLine('Senior Contributing Authors'), true);

  for (const valid of [
    'active transport',
    'Heart Sounds',
    'CAT scans',
    'Vitamin A',
    'Hippocampus',
    'Sigmund Freud',
    'Heart',
    'Blood',
    'Muscle',
    'Bone',
    'Kidney',
  ]) {
    assert.equal(isJunkEntityName(valid), false, `Expected valid entity: "${valid}"`);
  }

  const noisyProse = [
    'Senior Contributing Authors',
    'Photo credit: Textbook Publisher',
    'Creative Commons Attribution 4.0',
    'Humans chew food before swallowing.',
    'The sentence ends with then chew food and Kidney per in a stray fragment.',
    'Hippocampus supports memory consolidation.',
  ].join('\n');
  const analysis = analyzeProseWithTextacy(noisyProse, { sourceDoc: 'noisy-frontmatter', domainPack: 'science' });
  const names = analysis.entities.map((e) => entityIdentityKey(e.name));
  assert.equal(names.some((n) => n.includes('chew food')), false, names.join(', '));
  assert.equal(names.some((n) => n.includes('kidney per')), false, names.join(', '));
  assert.equal(names.some((n) => n.includes('photo credit') || n.includes('publisher') || n.includes('contributing')), false, names.join(', '));
  assert.equal(names.includes('hippocampus'), true);
});

test('2.4 Observatory ingest folds singular/plural pairs, promotes core Heart/Blood topics, and keeps same-doc re-ingest idempotent', async () => {
  process.env.ODIN_NO_LISTEN = '1';
  const server = await import('../apps/observatory/server.mjs');

  // 1. Singular/plural fixture -> one card per common noun, singular canonical title + scoped plural alias
  server.resetIngestSession();
  const pairsText = [
    'Skeletal Muscle contracts smoothly during locomotion.',
    'Muscles generate force when Muscle fibers shorten during contraction.',
    'Bone supports the skeleton and protects internal organs.',
    'Bones store calcium minerals while Bone marrow forms blood cells.',
    'The Kidney filters wastes from arterial plasma.',
    'Kidneys regulate electrolyte balance across the body.',
  ].join(' ');
  await server.runIngestion(pairsText, { sourceDoc: 'anatomy-pairs', domainPack: 'science' });

  const cards = server.vaultCardTitles();
  const muscleCards = cards.filter((c) => entityIdentityKey(c.title) === 'muscle' || entityIdentityKey(c.title) === 'muscles');
  const boneCards = cards.filter((c) => entityIdentityKey(c.title) === 'bone' || entityIdentityKey(c.title) === 'bones');
  const kidneyCards = cards.filter((c) => entityIdentityKey(c.title) === 'kidney' || entityIdentityKey(c.title) === 'kidneys');

  assert.equal(muscleCards.length, 1, `Expected 1 Muscle card, got: ${muscleCards.map((c) => c.title).join(', ')}`);
  assert.equal(muscleCards[0].title, 'Muscle');
  assert.equal(boneCards.length, 1, `Expected 1 Bone card, got: ${boneCards.map((c) => c.title).join(', ')}`);
  assert.equal(boneCards[0].title, 'Bone');
  assert.equal(kidneyCards.length, 1, `Expected 1 Kidney card, got: ${kidneyCards.map((c) => c.title).join(', ')}`);
  assert.equal(kidneyCards[0].title, 'Kidney');

  const aliases = server.mentionAliases();
  assert.ok(aliases.some((a) => a.targetNuid === muscleCards[0].nuid && entityIdentityKey(a.surface) === 'muscles'));
  assert.ok(aliases.some((a) => a.targetNuid === boneCards[0].nuid && entityIdentityKey(a.surface) === 'bones'));
  assert.ok(aliases.some((a) => a.targetNuid === kidneyCards[0].nuid && entityIdentityKey(a.surface) === 'kidneys'));

  // Conflicting context across documents still stays separate even for singular/plural surfaces
  server.resetIngestSession();
  await server.runIngestion(
    'Reflection controls light beams via a silvered mirror and glass lens at an incidence angle.',
    { sourceDoc: 'optics-doc', domainPack: 'science' },
  );
  await server.runIngestion(
    'Reflections synthesize high-level observations from memory streams to guide agent planning.',
    { sourceDoc: 'memory-doc', domainPack: 'science' },
  );
  const reflectionCards = server.vaultCardTitles().filter(
    (c) => commonNounIdentityKey(c.title, { sig: c.sig }) === 'reflection',
  );
  assert.equal(
    reflectionCards.length,
    2,
    `Conflicting singular/plural contexts must stay separate: ${reflectionCards.map((c) => c.title).join(' | ')}`,
  );

  // 2. 2-paragraph Heart & Blood fixture -> Heart and Blood cards created with real spans; nothing invented when absent
  const noHeartNoBlood = analyzeProseWithTextacy(
    'Cardiac valves open smoothly during ventricular systole.',
    { sourceDoc: 'no-heart-blood', domainPack: 'science' },
  );
  assert.equal(noHeartNoBlood.entities.some((e) => entityIdentityKey(e.name) === 'heart'), false);
  assert.equal(noHeartNoBlood.entities.some((e) => entityIdentityKey(e.name) === 'blood'), false);

  server.resetIngestSession();
  const heartBloodText = [
    'Heart Sounds arise when heart valves close firmly between cardiac chambers. In healthy physiology, the muscular heart pumps oxygenated blood through elastic arteries and veins across systemic circulation.',
    'Blood vessels distribute oxygen, hormones, and nutrients carried inside blood plasma while removing metabolic wastes. Capillary beds connect arterial vessels to venous return toward the right atrium.',
  ].join('\n\n');
  const firstIngest = await server.runIngestion(heartBloodText, {
    sourceDoc: 'anatomy-mini',
    domainPack: 'science',
  });
  const firstCards = server.vaultCardTitles();
  const heartCard = firstCards.find((c) => entityIdentityKey(c.title) === 'heart');
  const bloodCard = firstCards.find((c) => entityIdentityKey(c.title) === 'blood');
  assert.ok(heartCard, `Expected Heart card in: ${firstCards.map((c) => c.title).join(', ')}`);
  assert.ok(bloodCard, `Expected Blood card in: ${firstCards.map((c) => c.title).join(', ')}`);
  assert.ok(Number(heartCard.fields?.source_start ?? -1) >= 0);
  assert.ok(Number(bloodCard.fields?.source_start ?? -1) >= 0);
  assert.ok(firstIngest.createdNuids.length > 0);

  // 3. Re-ingesting the exact same fixture with the same sourceDoc updates instead of duplicating cards
  const secondIngest = await server.runIngestion(heartBloodText, {
    sourceDoc: 'anatomy-mini',
    domainPack: 'science',
  });
  const secondCards = server.vaultCardTitles();
  assert.equal(
    secondCards.length,
    firstCards.length,
    `Re-ingest must not duplicate cards: before=${firstCards.length}, after=${secondCards.length}`,
  );
  assert.equal(secondIngest.createdNuids.length, 0, `Unexpected new cards on re-ingest: ${secondIngest.createdNuids.join(', ')}`);
  assert.ok(secondIngest.updatedNuids.length >= 2);
  const updatedHeart = secondCards.find((c) => entityIdentityKey(c.title) === 'heart');
  assert.ok(Number(updatedHeart.fields?.mention_count ?? 0) >= 2);
});
