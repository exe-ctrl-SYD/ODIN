// @target: /packages/core-store-json/src/myceliumNetwork.ts [new file] | @lang: typescript | @theory: Decentralized Resource Allocation & Trust-Weighted Routing
// @intent: Opt-in Phase 7C Mycelium shard trust and verification-bandwidth ledger (Norse codename: **Ratatoskr**) keyed by RomShardName alongside beaconsByShard, borrowing SlimeMoldChunkPager heat/eviction signals and CartridgeConsole, logging only Heimdall-cleared transfer summaries through FoundryJsonlLogger.

import { compareCodeUnit } from '@workspace/core';
import {
  type CartridgeConsole,
  type Lod2Beacon,
  type RomShardName,
  type SlimeMoldChunkPager,
} from './cartridgeRomVault.js';
import {
  type FoundryJsonlLogger,
  type FoundrySealScope,
} from './foundryLogger.js';

export interface MyceliumShardLedgerEntry {
  readonly shard: RomShardName;
  trustMilli: number;
  bandwidthMilli: number;
  stressMilli: number;
  throttled: boolean;
  hotChunkCount: number;
  beaconTbdCount: number;
  meanHeatMilli: number;
}

export interface MyceliumTransferRecord {
  readonly fromShard: RomShardName;
  readonly toShard: RomShardName;
  readonly amountMilli: number;
  readonly reason: string;
  readonly foundryScope: FoundrySealScope | 'secret_redacted';
  readonly loggedToFoundry: boolean;
}

export interface MyceliumRebalanceResult {
  readonly tick: number;
  readonly visibleShards: readonly RomShardName[];
  readonly transfers: readonly MyceliumTransferRecord[];
  readonly redactedSecretTransfers: number;
  readonly throttledShards: readonly RomShardName[];
  readonly totalBandwidthBeforeMilli: number;
  readonly totalBandwidthAfterMilli: number;
  readonly ledgerSnapshot: Readonly<Record<RomShardName, MyceliumShardLedgerEntry>>;
}

export interface MyceliumNetworkOptions {
  readonly initialTrustMilli?: Partial<Record<RomShardName, number>>;
  readonly initialBandwidthMilli?: Partial<Record<RomShardName, number>>;
  readonly throttleTrustThresholdMilli?: number;
  readonly maxTransferPerTickMilli?: number;
  readonly reserveBandwidthMilli?: number;
}

const ALL_SHARDS: readonly RomShardName[] = ['public', 'guild', 'secret'];

function clampMilli(val: number): number {
  const t = Math.trunc(val);
  return t < 0 ? 0 : t > 1000 ? 1000 : t;
}

function cloneEntry(entry: MyceliumShardLedgerEntry): MyceliumShardLedgerEntry {
  return { ...entry };
}

/**
 * Pure integer-milli shard trust and verification-bandwidth network keyed by `RomShardName`.
 * Rebalances scarce budgets toward stressed unthrottled shards, throttles unreliable peers,
 * and logs only Heimdall-cleared (`public` / `guild`) transfer summaries via `FoundryJsonlLogger`.
 */
export class MyceliumNetwork {
  private readonly throttleTrustThresholdMilli: number;
  private readonly maxTransferPerTickMilli: number;
  private readonly reserveBandwidthMilli: number;
  private readonly ledgers: Record<RomShardName, MyceliumShardLedgerEntry>;
  private tickCounter = 0;

  public constructor(options: MyceliumNetworkOptions = {}) {
    this.throttleTrustThresholdMilli = clampMilli(options.throttleTrustThresholdMilli ?? 350);
    this.maxTransferPerTickMilli = Math.max(1, clampMilli(options.maxTransferPerTickMilli ?? 200));
    this.reserveBandwidthMilli = clampMilli(options.reserveBandwidthMilli ?? 150);

    const makeEntry = (shard: RomShardName): MyceliumShardLedgerEntry => {
      const trust = clampMilli(options.initialTrustMilli?.[shard] ?? 750);
      const bw = clampMilli(options.initialBandwidthMilli?.[shard] ?? 500);
      return {
        shard,
        trustMilli: trust,
        bandwidthMilli: bw,
        stressMilli: 0,
        throttled: trust < this.throttleTrustThresholdMilli,
        hotChunkCount: 0,
        beaconTbdCount: 0,
        meanHeatMilli: 0,
      };
    };

    this.ledgers = {
      public: makeEntry('public'),
      guild: makeEntry('guild'),
      secret: makeEntry('secret'),
    };
  }

  public getEntry(shard: RomShardName): MyceliumShardLedgerEntry {
    return cloneEntry(this.ledgers[shard]);
  }

  public getSnapshot(): Readonly<Record<RomShardName, MyceliumShardLedgerEntry>> {
    return {
      public: cloneEntry(this.ledgers.public),
      guild: cloneEntry(this.ledgers.guild),
      secret: cloneEntry(this.ledgers.secret),
    };
  }

  /**
   * Adjusts integer-milli trust for a shard based on verification outcome and updates throttle status.
   */
  public recordVerificationOutcome(
    shard: RomShardName,
    verified: boolean,
    weightMilli = 80,
  ): MyceliumShardLedgerEntry {
    const entry = this.ledgers[shard];
    const delta = Math.max(0, Math.trunc(weightMilli));
    entry.trustMilli = clampMilli(verified ? entry.trustMilli + delta : entry.trustMilli - delta);
    entry.throttled = entry.trustMilli < this.throttleTrustThresholdMilli;
    return cloneEntry(entry);
  }

  private applyBeaconSignals(
    beacons: readonly Lod2Beacon[],
    hotChunkIds: ReadonlySet<string>,
    openedShards: readonly RomShardName[],
  ): void {
    const byShard: Record<RomShardName, Lod2Beacon[]> = {
      public: [],
      guild: [],
      secret: [],
    };
    for (const b of beacons) {
      byShard[b.shard].push(b);
    }

    for (const shard of openedShards) {
      const list = byShard[shard];
      const entry = this.ledgers[shard];
      if (list.length === 0) {
        entry.hotChunkCount = 0;
        entry.beaconTbdCount = 0;
        entry.meanHeatMilli = 0;
        entry.stressMilli = 0;
        continue;
      }

      let heatSum = 0;
      let tbdSum = 0;
      let hotCount = 0;
      for (const b of list) {
        heatSum += clampMilli(b.heatMilli);
        tbdSum += Math.max(0, Math.trunc(b.totalTbdCount));
        if (hotChunkIds.has(b.chunkId)) hotCount += 1;
      }
      const meanHeatMilli = Math.floor(heatSum / list.length);
      entry.meanHeatMilli = meanHeatMilli;
      entry.beaconTbdCount = tbdSum;
      entry.hotChunkCount = hotCount;
      entry.stressMilli = clampMilli(meanHeatMilli + tbdSum * 60 + hotCount * 50);
    }
  }

  /**
   * Reads heat/eviction signals strictly from OS-isolated shards opened by `pager.romReader`.
   */
  public observePagerSignals(pager: SlimeMoldChunkPager): RomShardName[] {
    const opened = [...pager.romReader.getOpenedShards()].sort(compareCodeUnit) as RomShardName[];
    const hotSet = new Set(pager.getHotChunkIds());
    this.applyBeaconSignals(pager.getPinnedBeacons(), hotSet, opened);
    return opened;
  }

  /**
   * Reads pinned beacon signals strictly from the mounted shard reader on `CartridgeConsole`.
   */
  public observeConsole(consoleInstance: CartridgeConsole, cartridgeId?: string): RomShardName[] {
    const targetId = cartridgeId ?? consoleInstance.listCartridgeIds()[0];
    if (!targetId) return [];
    const reader = consoleInstance.getCartridge(targetId);
    if (!reader) return [];
    const opened = [...reader.getOpenedShards()].sort(compareCodeUnit) as RomShardName[];
    this.applyBeaconSignals(reader.getPinnedLod2Beacons(), new Set<string>(), opened);
    return opened;
  }

  /**
   * Rebalances verification bandwidth across visible shards while conserving total milli budget.
   * Logs ONLY Heimdall-cleared (`public` / `guild`) transfer summaries through `FoundryJsonlLogger`.
   */
  public rebalanceVerificationBudgets(
    options: {
      readonly pager?: SlimeMoldChunkPager;
      readonly console?: CartridgeConsole;
      readonly cartridgeId?: string;
      readonly foundryLogger?: FoundryJsonlLogger;
      readonly cycleTick?: number;
      readonly stressThresholdMilli?: number;
      readonly visibleShards?: readonly RomShardName[];
    } = {},
  ): MyceliumRebalanceResult {
    this.tickCounter =
      options.cycleTick !== undefined ? Math.trunc(options.cycleTick) : this.tickCounter + 1;
    const stressThreshold = clampMilli(options.stressThresholdMilli ?? 400);

    let visibleShards: RomShardName[];
    if (options.pager) {
      visibleShards = this.observePagerSignals(options.pager);
    } else if (options.console) {
      visibleShards = this.observeConsole(options.console, options.cartridgeId);
    } else if (options.visibleShards) {
      visibleShards = Array.from(new Set(options.visibleShards)).sort(compareCodeUnit) as RomShardName[];
    } else {
      visibleShards = ['guild', 'public'];
    }

    let totalBandwidthBeforeMilli = 0;
    for (const shard of ALL_SHARDS) {
      totalBandwidthBeforeMilli += this.ledgers[shard].bandwidthMilli;
    }

    // Receivers: unthrottled visible shards above stressThreshold, ordered by stress desc then name asc
    const receivers = visibleShards
      .map((s) => this.ledgers[s])
      .filter((e) => !e.throttled && e.stressMilli >= stressThreshold)
      .sort((a, b) => {
        if (b.stressMilli !== a.stressMilli) return b.stressMilli - a.stressMilli;
        return compareCodeUnit(a.shard, b.shard);
      });

    // Donors: visible shards with surplus above reserve (throttled peers donate first, then lowest stress)
    const donors = visibleShards
      .map((s) => this.ledgers[s])
      .filter((e) => e.bandwidthMilli > this.reserveBandwidthMilli)
      .sort((a, b) => {
        if (a.throttled !== b.throttled) return a.throttled ? -1 : 1;
        if (a.stressMilli !== b.stressMilli) return a.stressMilli - b.stressMilli;
        return compareCodeUnit(a.shard, b.shard);
      });

    const transfers: MyceliumTransferRecord[] = [];
    let redactedSecretTransfers = 0;

    for (const receiver of receivers) {
      for (const donor of donors) {
        if (donor.shard === receiver.shard) continue;
        if (!donor.throttled && donor.stressMilli >= receiver.stressMilli) continue;
        const surplus = donor.bandwidthMilli - this.reserveBandwidthMilli;
        const headroom = 1000 - receiver.bandwidthMilli;
        if (surplus <= 0 || headroom <= 0) continue;

        const amountMilli = Math.min(surplus, headroom, this.maxTransferPerTickMilli);
        if (amountMilli <= 0) continue;

        donor.bandwidthMilli -= amountMilli;
        receiver.bandwidthMilli += amountMilli;

        const reason = donor.throttled
          ? `throttled_peer_shed(${donor.shard}->${receiver.shard})`
          : `stress_rebalance(${donor.shard}->${receiver.shard})`;

        const touchesSecret = donor.shard === 'secret' || receiver.shard === 'secret';
        let foundryScope: FoundrySealScope | 'secret_redacted' = touchesSecret
          ? 'secret_redacted'
          : donor.shard === 'guild' || receiver.shard === 'guild'
            ? 'guild'
            : 'public';
        let loggedToFoundry = false;

        if (touchesSecret) {
          redactedSecretTransfers += 1;
        } else if (options.foundryLogger) {
          const logRes = options.foundryLogger.logRecord('propose_verify_refine', {
            recordId: `mycelium-t${this.tickCounter}-${donor.shard}-${receiver.shard}`,
            verified: true,
            observer: 'system:mycelium',
            role: 'vault-assistant',
            sealScope: foundryScope as FoundrySealScope,
            sourceNuids: [],
            payload: {
              fromShard: donor.shard,
              toShard: receiver.shard,
              amountMilli,
              toStressMilli: receiver.stressMilli,
              toTrustMilli: receiver.trustMilli,
              donorThrottled: donor.throttled,
              summary: `Mycelium rebalanced ${amountMilli} milli verification bandwidth (${donor.shard} -> ${receiver.shard})`,
            },
          });
          loggedToFoundry = logRes.written;
        }

        transfers.push({
          fromShard: donor.shard,
          toShard: receiver.shard,
          amountMilli,
          reason,
          foundryScope,
          loggedToFoundry,
        });
        break;
      }
    }

    let totalBandwidthAfterMilli = 0;
    for (const shard of ALL_SHARDS) {
      totalBandwidthAfterMilli += this.ledgers[shard].bandwidthMilli;
    }

    const throttledShards = visibleShards.filter((s) => this.ledgers[s].throttled);
    return {
      tick: this.tickCounter,
      visibleShards,
      transfers,
      redactedSecretTransfers,
      throttledShards,
      totalBandwidthBeforeMilli,
      totalBandwidthAfterMilli,
      ledgerSnapshot: this.getSnapshot(),
    };
  }
}

/** Norse organ codename for `myceliumNetwork.ts` (mycelium cartridge trust & resource trading). */
export const RATATOSKR_CODENAME = 'Ratatoskr' as const;

/** Ratatoskr (World-Tree Messenger) — ASCII-safe Norse codename alias for `MyceliumNetwork`. */
export const Ratatoskr = MyceliumNetwork;
export type Ratatoskr = MyceliumNetwork;
