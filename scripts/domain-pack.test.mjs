import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANONICAL_CATEGORIES,
  CognitiveOntologyRegistry,
  RESEARCH_SCIENCE_PACK,
  SCIENCE_CATEGORIES,
  classifyEntitySig,
  getCategoryForSig,
  resolveDomainPack,
} from '../packages/core/dist/index.js';
import {
  analyzeProseWithTextacy,
  chooseIngestSig,
} from '../packages/linguistics/dist/index.js';

test('2.3 CognitiveOntologyPack science schema extends existing pack API without removing world categories', () => {
  assert.ok(RESEARCH_SCIENCE_PACK.categorySchema);
  assert.deepEqual([...RESEARCH_SCIENCE_PACK.categorySchema.categories], [...SCIENCE_CATEGORIES]);
  assert.deepEqual([...SCIENCE_CATEGORIES], [
    'Concept',
    'Structure',
    'Process',
    'Substance',
    'Condition',
    'Person',
    'Place',
    'Organization',
  ]);

  const registry = new CognitiveOntologyRegistry({ extraPacks: [RESEARCH_SCIENCE_PACK] });
  const schema = registry.getCategorySchema('science');
  assert.ok(schema);
  assert.equal(schema.defaultCategory, 'Concept');
  assert.equal(registry.auditOntology().brokenReferenceCount, 0);

  // World-building categories stay intact
  assert.ok(CANONICAL_CATEGORIES.includes('Magic & Supernatural Systems'));
  assert.ok(CANONICAL_CATEGORIES.includes('Game Design (TTRPG)'));
  assert.equal(getCategoryForSig('SPL'), 'Magic & Items');

  // Science categories map cleanly
  assert.equal(getCategoryForSig('PHY', { domainPack: 'science' }), 'Structure');
  assert.equal(getCategoryForSig('BIO', { domainPack: 'science' }), 'Process');
  assert.equal(getCategoryForSig('ITM', { domainPack: 'science' }), 'Substance');
  assert.equal(getCategoryForSig('CND', { domainPack: 'science' }), 'Condition');
  assert.equal(getCategoryForSig('PER', { domainPack: 'science' }), 'Person');
  assert.equal(getCategoryForSig('LOC', { domainPack: 'science' }), 'Place');
  assert.equal(getCategoryForSig('ORG', { domainPack: 'science' }), 'Organization');
  assert.equal(getCategoryForSig('CPT', { domainPack: 'science' }), 'Concept');
});

test('2.3 Science prose classifies Heart Sounds, CAT scans, and active transport into science categories, never Person/Fauna/Vehicle', () => {
  const heart = classifyEntitySig({
    title: 'Heart Sounds',
    body: 'Heart Sounds are caused by valves closing inside the heart.',
    domainPack: 'science',
  });
  assert.equal(heart.category, 'Process');
  assert.notEqual(heart.sig, 'PER');
  assert.notEqual(heart.sig, 'CHA');

  const catScan = classifyEntitySig({
    title: 'CAT scans',
    body: 'CAT scans image tissue using focused X-ray beams.',
    domainPack: 'science',
  });
  assert.equal(catScan.category, 'Process');
  assert.notEqual(catScan.sig, 'FAU');

  const activeTransport = classifyEntitySig({
    title: 'active transport',
    body: 'Active transport moves ions across cell membranes using ATP.',
    domainPack: 'science',
  });
  assert.equal(activeTransport.category, 'Process');
  assert.notEqual(activeTransport.sig, 'VEH');

  const valves = classifyEntitySig({ title: 'valves', body: 'Valves regulate blood flow.', domainPack: 'science' });
  assert.equal(valves.category, 'Structure');

  const tissue = classifyEntitySig({ title: 'tissue', body: 'Epithelial tissue lines cavities.', domainPack: 'science' });
  assert.equal(tissue.category, 'Structure');

  const ions = classifyEntitySig({ title: 'ions', body: 'Sodium ions cross channels.', domainPack: 'science' });
  assert.equal(ions.category, 'Substance');

  const hypertension = classifyEntitySig({ title: 'Hypertension', body: 'Hypertension elevates blood pressure.', domainPack: 'science' });
  assert.equal(hypertension.category, 'Condition');

  const who = classifyEntitySig({ title: 'World Health Organization', body: 'Global public health agency.', domainPack: 'science' });
  assert.equal(who.category, 'Organization');

  const pavlov = classifyEntitySig({ title: 'Ivan Pavlov', body: 'Ivan Pavlov studied classical conditioning.', domainPack: 'science' });
  assert.equal(pavlov.sig, 'PER');
  assert.equal(pavlov.category, 'Person');

  // Science Person tightening: real people yes, scientific phrases/honorific words no
  assert.equal(chooseIngestSig('Ivan Pavlov', 'Ivan Pavlov studied digestive reflexes.', { domainPack: 'science' }), 'PER');
  assert.equal(chooseIngestSig('Dr. Rosalind Franklin', 'Dr. Rosalind Franklin captured X-ray diffraction.', { domainPack: 'science' }), 'PER');
  assert.notEqual(chooseIngestSig('Heart Sounds', 'Heart Sounds are caused by valves.', { domainPack: 'science' }), 'PER');
  assert.notEqual(chooseIngestSig('High Pressure', 'High Pressure affects arterial walls.', { domainPack: 'science' }), 'PER');
  assert.notEqual(chooseIngestSig('Sister Chromatid', 'Sister Chromatid separates during mitosis.', { domainPack: 'science' }), 'PER');

  // Default mode retains backwards compatibility for Hippocampus lexicalConceptMode test while blocking acronyms/vehicles
  assert.equal(chooseIngestSig('Hippocampus', 'The hippocampus supports memory.'), 'CPT');
  assert.notEqual(chooseIngestSig('CAT scans', 'CAT scans image tissue.'), 'FAU');
  assert.notEqual(chooseIngestSig('active transport', 'Active transport moves ions.'), 'VEH');
});

test('2.3 Textacy science extraction vs world-building extraction', () => {
  const sciProse = [
    'Heart Sounds are caused by valves.',
    'CAT scans image tissue.',
    'Clinicians use CAT scans for tissue imaging.',
    'Active transport moves ions across membranes.',
    'Ivan Pavlov studied classical conditioning in dogs.',
  ].join(' ');
  const sciAnalysis = analyzeProseWithTextacy(sciProse, { domainPack: 'science', sourceDoc: 'biology-notes' });

  const findEnt = (needle) => sciAnalysis.entities.find((e) => e.name.toLowerCase() === needle.toLowerCase());
  const heartEnt = findEnt('Heart Sounds');
  const catEnt = sciAnalysis.entities.find((e) => /cat\s+scans/i.test(e.name));
  const transportEnt = findEnt('Active transport');
  const pavlovEnt = findEnt('Ivan Pavlov');

  assert.ok(heartEnt);
  assert.ok(['Process', 'Structure', 'Concept'].includes(heartEnt.category));
  assert.notEqual(heartEnt.sig, 'PER');
  assert.notEqual(heartEnt.sig, 'CHA');

  assert.ok(catEnt);
  assert.ok(['Process', 'Concept', 'Structure'].includes(catEnt.category));
  assert.notEqual(catEnt.sig, 'FAU');

  assert.ok(transportEnt);
  assert.ok(['Process', 'Concept'].includes(transportEnt.category));
  assert.notEqual(transportEnt.sig, 'VEH');

  assert.ok(pavlovEnt);
  assert.equal(pavlovEnt.sig, 'PER');
  assert.equal(pavlovEnt.category, 'Person');

  // World-building mode keeps world categories intact
  const worldAnalysis = analyzeProseWithTextacy(
    'Lord Malakor forged the Obsidian Blade inside Shadow Keep.',
    { domainPack: 'world', sourceDoc: 'campaign-bible' },
  );
  const keep = worldAnalysis.entities.find((e) => /Shadow Keep/i.test(e.name));
  assert.ok(keep);
  assert.equal(keep.category, 'Locations');
});

test('2.3 resolveDomainPack and Observatory server.mjs science ingest integration', async () => {
  assert.equal(resolveDomainPack({ domainPack: 'science', templateId: 'worldbuilding-canon' }), 'science');
  assert.equal(resolveDomainPack({ domainPack: 'world', templateId: 'general-research' }), 'world');
  assert.equal(resolveDomainPack({ templateId: 'natural-sciences' }), 'science');
  assert.equal(resolveDomainPack({ templateId: 'general-research' }), 'science');
  assert.equal(resolveDomainPack({ templateId: 'worldbuilding-canon' }), 'world');
  assert.equal(resolveDomainPack({ sourceDoc: 'anatomy-lecture.txt' }), 'science');

  process.env.ODIN_NO_LISTEN = '1';
  const server = await import('../apps/observatory/server.mjs');
  server.resetIngestSession();
  const res = await server.runIngestion(
    'Heart Sounds are caused by valves. Doctors ordered CAT scans for tissue imaging. Active transport moves ions. Ivan Pavlov studied conditioning.',
    { sourceDoc: 'science-fixture', domainPack: 'science' },
  );
  assert.equal(res.domainPack, 'science');
  const cards = server.vaultCardTitles();
  const heart = cards.find((c) => /^heart sounds$/i.test(c.title));
  const cat = cards.find((c) => /cat\s+scans/i.test(c.title));
  const transport = cards.find((c) => /^active transport$/i.test(c.title));
  const pavlov = cards.find((c) => /^ivan pavlov$/i.test(c.title));

  assert.ok(heart && heart.sig !== 'PER' && heart.sig !== 'CHA');
  assert.equal(heart.fields?.domain_pack, 'science');
  assert.ok(['Process', 'Structure', 'Concept'].includes(heart.fields?.domain_category));

  assert.ok(cat && cat.sig !== 'FAU');
  assert.equal(cat.fields?.domain_category, 'Process');

  assert.ok(transport && transport.sig !== 'VEH');
  assert.equal(transport.fields?.domain_category, 'Process');

  assert.ok(pavlov && pavlov.sig === 'PER');
  assert.equal(pavlov.fields?.domain_category, 'Person');
});
