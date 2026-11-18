// @target: /packages/core/src/rng/seedDerivation.ts [new file] | @lang: typescript | @theory: Information Theory
// @intent: Derive deterministic hierarchical child seeds via djb2 hashing so identical parent seeds and paths yield identical child streams.

/**
 * djb2 hash — converts an arbitrary string to a stable 32-bit unsigned integer.
 */
function djb2(input: string): number {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = (Math.imul(h, 33) ^ input.charCodeAt(i)) >>> 0;
  }
  return h;
}

/**
 * Derives a deterministic child seed from a parent seed and a hierarchical
 * path string (e.g. `"root/5-10"`).
 *
 * The derived seed is returned as a hex string so it is human-readable,
 * copy-pasteable, and usable wherever a seed string is accepted.
 */
export function deriveSeed(parentSeed: string, path: string): string {
  const combined = `${parentSeed}:${path}`;
  const hash = djb2(combined);
  return hash.toString(16).padStart(8, '0');
}

/**
 * Builds the override-dictionary key and derived seed for any path.
 *
 * - `"root"` → uses the global world node and the activeSeed unchanged.
 * - `"root/x-y"` → uses `"root/x-y"` as the override key and a derived seed.
 */
export function resolvePathContext(
  activeSeed: string,
  currentPath: string,
  rootNodeId: string,
): { nodeId: string; seed: string } {
  if (currentPath === 'root') {
    return { nodeId: rootNodeId, seed: activeSeed };
  }
  return {
    nodeId: currentPath,
    seed: deriveSeed(activeSeed, currentPath),
  };
}

/**
 * Parses a meso path like `"root/5-10"` into its tile coordinates.
 * Returns null for paths that are not meso paths.
 */
export function parseMesoPath(path: string): { x: number; y: number } | null {
  const match = /^root\/(\d+)-(\d+)$/.exec(path);
  if (!match) return null;
  return { x: Number(match[1]), y: Number(match[2]) };
}

/**
 * Builds the meso path key for tile at (x, y).
 */
export function mesoPath(x: number, y: number): string {
  return `root/${x}-${y}`;
}
