// @target: /packages/linguistics/src/localModelBridge.ts [new file] | @lang: typescript | @theory: Distributed Systems & Security
// @intent: Provide an optional strictly loopback-only (127.0.0.1 / localhost) local SLM connector with deterministic Tracery offline fallback.

import { synthesizeGroundedResponse, type GroundedSynthesisInput } from './traceryEngine';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * Verifies an endpoint URL points exclusively to local loopback, keeping Odin 100% air-gapped.
 */
export function isLoopbackEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface LocalModelSynthesisRequest extends GroundedSynthesisInput {
  useLoopbackModel?: boolean;
  endpointUrl?: string;
  modelName?: string;
  systemContract?: string;
}

export interface LocalModelSynthesisResult {
  mode: 'offline-tracery' | 'loopback-slm';
  prose: string;
  endpoint?: string;
  fallbackReason?: string;
  usedSymbols: string[];
}

export async function generateGroundedOrLoopback(
  req: LocalModelSynthesisRequest,
): Promise<LocalModelSynthesisResult> {
  const traceryResult = synthesizeGroundedResponse(req);

  if (!req.useLoopbackModel || !req.endpointUrl) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
    };
  }

  if (!isLoopbackEndpoint(req.endpointUrl)) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
      fallbackReason: 'Blocked non-loopback endpoint (Odin air-gap policy permits 127.0.0.1/localhost only).',
    };
  }

  try {
    const res = await fetch(req.endpointUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: req.modelName ?? 'llama3.2:1b',
        stream: false,
        system: req.systemContract ?? 'Chronicler bound strictly to @LORE_CONTEXT 1 facts and plan outcomes.',
        prompt: `${req.loreContextText}\n\n#VERIFIED_PLAN: ${(req.planSteps ?? []).join(' -> ')}\n#SEEDED_DRAFT: ${traceryResult.text}\nRewrite in one tight sentence preserving exact facts:`,
      }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const payload = (await res.json()) as { response?: string; text?: string };
    const prose = String(payload.response ?? payload.text ?? '').trim();
    if (!prose) {
      throw new Error('Empty loopback model response');
    }
    return {
      mode: 'loopback-slm',
      prose,
      endpoint: req.endpointUrl,
      usedSymbols: traceryResult.usedSymbols,
    };
  } catch (err) {
    return {
      mode: 'offline-tracery',
      prose: traceryResult.text,
      usedSymbols: traceryResult.usedSymbols,
      fallbackReason: `Loopback SLM unavailable (${err instanceof Error ? err.message : String(err)}); used deterministic Tracery fallback.`,
    };
  }
}
