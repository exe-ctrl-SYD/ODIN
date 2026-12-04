import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyEdgeVerbToAxis,
  createBlankYggdrasilLexicon,
  createEngine,
  extractNonTaxonomicRelationMentions,
  reconcileCanon,
} from '../packages/core/dist/index.js';
import { analyzeProseWithTextacy } from '../packages/linguistics/dist/index.js';

test('Domain-general relationship extraction covers equipment, architecture, biology, and avoids false partitive heads', () => {
  const resArmor = analyzeProseWithTextacy(
    'A breastplate is a piece of armor worn on the chest, made of steel, that protects the wearer.',
  );
  const predsArmor = resArmor.svoTriples.map((t) => `${t.subject.toLowerCase()}>>${t.predicate}>>${t.object.toLowerCase()}`);
  assert.ok(predsArmor.some((p) => p.includes('breastplate>>is_a>>armor')), `Expected is_a armor, got: ${predsArmor.join(', ')}`);
  assert.ok(!predsArmor.some((p) => p.endsWith('>>piece')), `Must not emit is_a piece: ${predsArmor.join(', ')}`);
  assert.ok(predsArmor.some((p) => p.includes('>>worn_on>>chest')), `Expected worn_on chest, got: ${predsArmor.join(', ')}`);
  assert.ok(predsArmor.some((p) => p.includes('>>made_of>>steel')), `Expected made_of steel, got: ${predsArmor.join(', ')}`);
  assert.ok(predsArmor.some((p) => p.includes('>>protects>>wearer')), `Expected protects wearer, got: ${predsArmor.join(', ')}`);

  const resFortress = analyzeProseWithTextacy(
    'The Bastille is a fortress located in Paris, crafted from limestone, commanded by Launay.',
  );
  const predsFortress = resFortress.svoTriples.map((t) => `${t.subject.toLowerCase()}>>${t.predicate}>>${t.object.toLowerCase()}`);
  assert.ok(predsFortress.some((p) => p.includes('>>is_a>>fortress')), predsFortress.join(', '));
  assert.ok(predsFortress.some((p) => p.includes('>>located_in>>paris')), predsFortress.join(', '));
  assert.ok(predsFortress.some((p) => p.includes('>>made_of>>limestone')), predsFortress.join(', '));
  assert.ok(predsFortress.some((p) => p.includes('>>controlled_by>>launay')), predsFortress.join(', '));

  const resBio = analyzeProseWithTextacy(
    'A pacemaker is a medical device implanted in the torso, powered by a battery, that regulates heart rhythm.',
  );
  const predsBio = resBio.svoTriples.map((t) => `${t.subject.toLowerCase()}>>${t.predicate}>>${t.object.toLowerCase()}`);
  assert.ok(predsBio.some((p) => p.includes('>>located_in>>torso')), predsBio.join(', '));
  assert.ok(predsBio.some((p) => p.includes('>>powered_by>>battery')), predsBio.join(', '));
  assert.ok(predsBio.some((p) => p.includes('>>regulates>>heart rhythm')), predsBio.join(', '));
});

test('classifyEdgeVerbToAxis classifies expanded domain-general relationship verbs across all axes', () => {
  assert.equal(classifyEdgeVerbToAxis('worn_on'), 'spatial');
  assert.equal(classifyEdgeVerbToAxis('located_in'), 'spatial');
  assert.equal(classifyEdgeVerbToAxis('attached_to'), 'spatial');
  assert.equal(classifyEdgeVerbToAxis('is_a'), 'taxonomic');
  assert.equal(classifyEdgeVerbToAxis('subclass_of'), 'taxonomic');
  assert.equal(classifyEdgeVerbToAxis('made_of'), 'compositional');
  assert.equal(classifyEdgeVerbToAxis('crafted_from'), 'compositional');
  assert.equal(classifyEdgeVerbToAxis('owned_by'), 'compositional');
  assert.equal(classifyEdgeVerbToAxis('authored_by'), 'scope');
  assert.equal(classifyEdgeVerbToAxis('affiliated_with'), 'scope');
  assert.equal(classifyEdgeVerbToAxis('powered_by'), 'causal');
  assert.equal(classifyEdgeVerbToAxis('protects'), 'causal');
  assert.equal(classifyEdgeVerbToAxis('precedes'), 'causal');
  assert.equal(classifyEdgeVerbToAxis('supports'), 'associative');
});

test('canonReconciler emits auto_link relationship proposals instead of falsely reparenting breastplate under chest or steel', () => {
  const lex = createBlankYggdrasilLexicon();
  lex.commitLexicalProposal({
    targetSynsetId: 'chest.n.01',
    lemma: 'chest',
    pos: 'NOUN',
    sig: 'LOC',
    hypernymId: 'entity.n.01',
    gloss: 'The upper front torso.',
    materializeMeronymStubs: false,
    overwrite: true,
  });
  lex.commitLexicalProposal({
    targetSynsetId: 'steel.n.01',
    lemma: 'steel',
    pos: 'NOUN',
    sig: 'FLO',
    hypernymId: 'entity.n.01',
    gloss: 'Hard metal alloy of iron and carbon.',
    materializeMeronymStubs: false,
    overwrite: true,
  });
  lex.commitLexicalProposal({
    targetSynsetId: 'breastplate.n.01',
    lemma: 'breastplate',
    pos: 'NOUN',
    sig: 'REL',
    hypernymId: 'entity.n.01',
    gloss: 'A piece of armor worn on the chest, made of steel, that protects the wearer.',
    materializeMeronymStubs: false,
    overwrite: true,
  });

  const mentions = extractNonTaxonomicRelationMentions(
    'A piece of armor worn on the chest, made of steel, that protects the wearer.',
  );
  assert.ok(mentions.some((m) => m.relationshipType === 'worn_on' && m.targetPhrase.toLowerCase() === 'chest'));
  assert.ok(mentions.some((m) => m.relationshipType === 'made_of' && m.targetPhrase.toLowerCase() === 'steel'));

  const eng = createEngine();
  eng.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CONCEPT:breastplate.01',
      title: 'breastplate',
      sig: 'REL',
      type: 'REL',
      content: 'A piece of armor worn on the chest, made of steel, that protects the wearer.',
      fields: { cpt_synset_id: 'breastplate.n.01' },
    },
  });
  eng.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CONCEPT:chest.01',
      title: 'chest',
      sig: 'LOC',
      type: 'LOC',
      content: 'Upper front torso.',
      fields: { cpt_synset_id: 'chest.n.01' },
    },
  });
  eng.commands.card.create({
    actor: 'creator:odin',
    card: {
      nuid: 'CONCEPT:steel.01',
      title: 'steel',
      sig: 'FLO',
      type: 'FLO',
      content: 'Hard metal alloy.',
      fields: { cpt_synset_id: 'steel.n.01' },
    },
  });

  const world = eng.store.getWorld('default');
  const report = reconcileCanon({
    cards: Array.from(world.cards.values()),
    links: world.links,
    lexicon: lex,
  });

  const falseReparent = report.proposals.find(
    (p) =>
      p.kind === 'reparent_synset' &&
      p.targetSynsetId === 'breastplate.n.01' &&
      (p.payload.nextHypernymId === 'chest.n.01' || p.payload.nextHypernymId === 'steel.n.01'),
  );
  assert.equal(falseReparent, undefined, 'breastplate must NOT be reparented under chest or steel');

  assert.ok(
    report.proposals.some(
      (p) =>
        p.kind === 'auto_link' &&
        p.payload.link?.sourceNuid === 'CONCEPT:breastplate.01' &&
        p.payload.link?.targetNuid === 'CONCEPT:chest.01' &&
        p.payload.link?.relationshipType === 'worn_on' &&
        p.payload.link?.axis === 'spatial',
    ),
    'Expected auto_link breastplate >>worn_on>> chest',
  );
  assert.ok(
    report.proposals.some(
      (p) =>
        p.kind === 'auto_link' &&
        p.payload.link?.sourceNuid === 'CONCEPT:breastplate.01' &&
        p.payload.link?.targetNuid === 'CONCEPT:steel.01' &&
        p.payload.link?.relationshipType === 'made_of' &&
        p.payload.link?.axis === 'compositional',
    ),
    'Expected auto_link breastplate >>made_of>> steel',
  );
});
