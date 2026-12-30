// @target: /packages/mcp/src/resources.ts | @lang: typescript | @theory: Virtual URI Addressing & Heimdall Access Control
// @intent: Expose Heimdall-gated odin:// resources (vault summary, card lids/boxes, learning agenda, active tasks, journal changes, live GBNF grammars, Crucible sovereignty) and ui://odin/hlidskjalf.html.

import {
  LORESCRIPT_V5_GBNF_GRAMMAR,
  RUNE_V5_GBNF_GRAMMAR,
  buildOpCallGbnfGrammar,
  isTaskCardRecord,
  normalizeTaskCardView,
} from '@workspace/core';
import { CARTRIDGE_KERNEL_ROOT_NUID } from '@workspace/core-store-json';
import { ROOT_ANCHOR_NUID, type OdinMcpSession } from './headlessSession';
import type {
  McpResourceDefinition,
  McpResourceReadResult,
  McpResourceTemplateDefinition,
} from './protocol';
import { resolveEffectiveObserver } from './security';
import { HLIDSKJALF_UI_URI, renderHlidskjalfMcpAppHtml } from './uiApp';

export function listOdinMcpResources(): readonly McpResourceDefinition[] {
  return [
    {
      uri: HLIDSKJALF_UI_URI,
      name: 'Odin Hlidskjalf Studio UI',
      description: 'Interactive 4-tab Hlidskjalf Constellation, Solver Arena, Whisper Desk, and Crucible Sovereignty HUD.',
      mimeType: 'text/html;profile=mcp-app',
      _meta: {
        ui: { prefersBorder: true },
      },
    },
    {
      uri: 'odin://vault/summary',
      name: 'Odin Vault Summary',
      description: 'Active workspace manifest, visible node/edge counts, Heimdall clearance ceiling, and mounted cartridges.',
      mimeType: 'application/json',
    },
    {
      uri: 'odin://agenda/unknowns',
      name: 'Yggdrasil Learning Agenda & [TBD] Frontier',
      description: 'Pending [TBD] unknowns and Yggdrasil lexical/concept whispers.',
      mimeType: 'application/json',
    },
    {
      uri: 'odin://tasks/active',
      name: 'Active Norn Tasks',
      description: 'Active Norn GOAP / HTN task cards and step progress.',
      mimeType: 'application/json',
    },
    {
      uri: 'odin://jobs/active',
      name: 'Active Background MCP Jobs',
      description: 'Queued, running, and recently completed background Valkyrie Tournament & Crucible Sleep jobs.',
      mimeType: 'application/json',
    },
    {
      uri: 'odin://changes/recent',
      name: 'Recent Mimir Canon Changes',
      description: 'Recent undoable batchId / changeId journal entries.',
      mimeType: 'application/json',
    },
    {
      uri: 'odin://grammar/rune.gbnf',
      name: 'Rune v5 GBNF Grammar',
      description: 'llama.cpp-compatible GBNF grammar constraining local SLM generation to valid Rune v5.',
      mimeType: 'text/plain',
    },
    {
      uri: 'odin://grammar/lorescript.gbnf',
      name: 'Rune v5 GBNF Grammar (Legacy Alias)',
      description: 'Compatibility alias for odin://grammar/rune.gbnf.',
      mimeType: 'text/plain',
    },
    {
      uri: 'odin://grammar/opcall.gbnf',
      name: 'Entity-Grounded OpCall GBNF Grammar',
      description: 'Dynamic GBNF grammar populated with the active vault’s visible entity titles/NUIDs for hallucination-free SLM tool calls.',
      mimeType: 'text/plain',
    },
    {
      uri: 'odin://crucible/sovereignty',
      name: 'Crucible Sovereignty & Calibration HUD',
      description: 'Transducer Weaning Gauge, Rune Descent Brier/ECE calibration, and Apache-2.0 opt-out status.',
      mimeType: 'application/json',
    },
  ];
}

export function listOdinMcpResourceTemplates(): readonly McpResourceTemplateDefinition[] {
  return [
    {
      uriTemplate: 'odin://card/{nuid}/lid',
      name: 'Card Lid (5-Pillar CognitiveNodeView)',
      description: 'Compact 5-pillar Lid summary and directional links for a card without opening raw Box prose.',
      mimeType: 'application/json',
    },
    {
      uriTemplate: 'odin://card/{nuid}/box',
      name: 'Card Box (Prose & Rune)',
      description: 'Full Box prose and executable Rune source (enforces Heimdall downward seal inheritance).',
      mimeType: 'text/plain',
    },
  ];
}

export function readOdinMcpResource(
  session: OdinMcpSession,
  uri: string,
): McpResourceReadResult | null {
  if (uri === HLIDSKJALF_UI_URI) {
    return {
      uri: HLIDSKJALF_UI_URI,
      mimeType: 'text/html;profile=mcp-app',
      text: renderHlidskjalfMcpAppHtml(),
      _meta: {
        ui: { prefersBorder: true },
      },
    };
  }

  const eff = resolveEffectiveObserver(session.security);
  const engine = session.getEngine();
  const world = session.getWorld();
  const worldId = session.getWorldId();

  if (uri === 'odin://vault/summary') {
    const visibleCards = engine.queries.card
      .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
      .filter((c) => c.nuid !== ROOT_ANCHOR_NUID);
    const cartridgeLidsCount = session.getCartridgeLidsCount();
    const payload = {
      workspaceId: session.getActiveWorkspaceId(),
      manifest: session.getWorkspaceManifest(),
      mode: session.mode,
      observer: eff.observer,
      role: eff.role,
      readOnly: session.security.readOnly,
      profile: session.security.profile,
      visibleCardCount: visibleCards.length,
      totalLinkCount: world.links.length,
      visibleTbdCount: session.countVisibleTbds(eff.observer, eff.role),
      tick: world.tick,
      mountedCartridges: session.getMountedCartridges().list(),
      cartridgeLidsCount,
      ...(cartridgeLidsCount > 0 ? { cartridgeRootNuid: CARTRIDGE_KERNEL_ROOT_NUID } : {}),
    };
    return { uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) };
  }

  if (uri === 'odin://agenda/unknowns') {
    const whispers = [...world.whispers.values()].filter((w) => {
      if (w.dismissed) return false;
      if (eff.actingForCreator) return true;
      if (!w.targetNuid) return true;
      return Boolean(session.findVisibleCardByRef(w.targetNuid, eff.observer, eff.role));
    });
    const frontier = engine.queries.tbd.frontier({
      worldId,
      observer: eff.observer,
      role: eff.role,
      actingForCreator: eff.actingForCreator,
    });
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify({ whispers, tbdFrontier: frontier }, null, 2),
    };
  }

  if (uri === 'odin://tasks/active') {
    const tasks = engine.queries.card
      .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
      .filter((c) => isTaskCardRecord(c))
      .map((t) => normalizeTaskCardView(t));
    return { uri, mimeType: 'application/json', text: JSON.stringify({ tasks }, null, 2) };
  }

  if (uri === 'odin://jobs/active') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify({ jobs: session.jobs.listJobs() }, null, 2),
    };
  }

  if (uri === 'odin://changes/recent') {
    const changes = engine.queries.changes
      .list({
        worldId,
        observer: eff.observer,
        role: eff.role,
        actingForCreator: eff.actingForCreator,
      })
      .slice(-25);
    return { uri, mimeType: 'application/json', text: JSON.stringify({ changes }, null, 2) };
  }

  if (uri === 'odin://grammar/rune.gbnf') {
    return { uri, mimeType: 'text/plain', text: RUNE_V5_GBNF_GRAMMAR };
  }

  if (uri === 'odin://grammar/lorescript.gbnf') {
    return { uri, mimeType: 'text/plain', text: LORESCRIPT_V5_GBNF_GRAMMAR };
  }

  if (uri === 'odin://grammar/opcall.gbnf') {
    const candidates = engine.queries.card
      .list({ worldId, observer: eff.observer, role: eff.role, actingForCreator: eff.actingForCreator })
      .filter((c) => c.nuid !== ROOT_ANCHOR_NUID)
      .map((c) => c.title);
    return { uri, mimeType: 'text/plain', text: buildOpCallGbnfGrammar(candidates) };
  }

  if (uri === 'odin://crucible/sovereignty') {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(session.crucible.getSovereigntySnapshot(), null, 2),
    };
  }

  const lidMatch = /^odin:\/\/card\/([^/]+)\/lid$/.exec(uri);
  if (lidMatch) {
    const ref = decodeURIComponent(lidMatch[1]);
    const card = session.findVisibleCardByRef(ref, eff.observer, eff.role);
    if (!card) return null;
    const lid = session.extractCardLid(card, eff.observer, eff.role);
    if (!lid) return null;
    const isSealedToNonCreator =
      eff.role !== 'creator' && (lid.boundary.state === 'sealed' || lid.boundary.state === 'isolated');
    const fieldsObj =
      !isSealedToNonCreator && card.fields && typeof card.fields === 'object'
        ? (card.fields as Record<string, unknown>)
        : undefined;
    let ports =
      fieldsObj?.ports && typeof fieldsObj.ports === 'object' ? fieldsObj.ports : undefined;
    let folders: readonly unknown[] | undefined = Array.isArray(fieldsObj?.folders)
      ? fieldsObj.folders
      : undefined;
    if (
      !ports &&
      fieldsObj?.derived_cartridge_lid === true &&
      fieldsObj?.lid_level === 'L1' &&
      typeof fieldsObj?.subsystem_id === 'string'
    ) {
      const hdr = session.getCartridgeShelf()?.loadLidHeader(fieldsObj.subsystem_id);
      if (hdr) {
        ports = {
          exportedKsyms: hdr.exportedKsyms,
          consumedKsyms: hdr.consumedKsyms,
          kconfigSymbols: hdr.kconfigSymbols,
          syscalls: hdr.syscalls,
          uapiEndpoints: hdr.uapiEndpoints,
          opsTables: hdr.opsTables,
        };
        folders = hdr.folders;
      }
    }
    const answerLabel =
      typeof fieldsObj?.cartridge_answer_label === 'string'
        ? fieldsObj.cartridge_answer_label
        : undefined;
    const cartridgeSubsystemId =
      typeof fieldsObj?.cartridge_subsystem_id === 'string'
        ? fieldsObj.cartridge_subsystem_id
        : undefined;
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        {
          nuid: card.nuid,
          title: card.title,
          sig: card.sig,
          ...(answerLabel ? { answerLabel } : {}),
          ...(cartridgeSubsystemId ? { cartridgeSubsystemId } : {}),
          ...(ports ? { ports } : {}),
          ...(folders ? { folders } : {}),
          lid,
        },
        null,
        2,
      ),
    };
  }

  const boxMatch = /^odin:\/\/card\/([^/]+)\/box$/.exec(uri);
  if (boxMatch) {
    const ref = decodeURIComponent(boxMatch[1]);
    const card = session.findVisibleCardByRef(ref, eff.observer, eff.role);
    if (!card) return null;
    const bState = card.boundary?.state ?? 'open';
    const clearance = card.boundary?.clearance ?? 'public';
    if (
      eff.role !== 'creator' &&
      (bState === 'sealed' ||
        bState === 'isolated' ||
        clearance === 'author-only' ||
        clearance === 'hidden')
    ) {
      return null;
    }
    return {
      uri,
      mimeType: 'text/plain',
      text: session.readCardBoxContent(card, eff.observer, eff.role),
    };
  }

  return null;
}
