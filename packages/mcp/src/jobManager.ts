// @target: /packages/mcp/src/jobManager.ts | @lang: typescript | @theory: Asynchronous Non-Blocking Scheduling
// @intent: Manage non-blocking background Odin MCP jobs (sleep_step, valkyrie_tournament) with bounded ring retention, cancellation, and instant jobId polling so long operations never time out or stall other MCP calls.

export type OdinMcpJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface OdinMcpJobRecord {
  id: string;
  kind: string;
  status: OdinMcpJobStatus;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  progress: string;
  resultText?: string;
  resultData?: Record<string, unknown>;
  error?: string;
}

export interface OdinMcpJobContext {
  isCancelled: () => boolean;
  reportProgress: (msg: string) => void;
}

export interface OdinMcpJobRunResult {
  text: string;
  data: Record<string, unknown>;
  isError?: boolean;
}

export class OdinMcpJobManager {
  private readonly jobs = new Map<string, OdinMcpJobRecord>();
  private readonly cancelledIds = new Set<string>();
  private seq = 0;
  private readonly maxJobs: number;

  constructor(maxJobs = 30) {
    this.maxJobs = Math.max(5, maxJobs);
  }

  private evictIfNeeded(): void {
    while (this.jobs.size > this.maxJobs) {
      const oldestKey = this.jobs.keys().next().value;
      if (!oldestKey) break;
      this.jobs.delete(oldestKey);
      this.cancelledIds.delete(oldestKey);
    }
  }

  public enqueue(
    kind: string,
    runner: (ctx: OdinMcpJobContext) => Promise<OdinMcpJobRunResult> | OdinMcpJobRunResult,
  ): OdinMcpJobRecord {
    this.seq += 1;
    const id = `job-${kind}-${this.seq}`;
    const record: OdinMcpJobRecord = {
      id,
      kind,
      status: 'queued',
      createdAt: new Date().toISOString(),
      progress: 'Queued for background execution',
    };
    this.jobs.set(id, record);
    this.evictIfNeeded();

    const timer = setImmediate(() => {
      if (this.cancelledIds.has(id)) {
        record.status = 'cancelled';
        record.finishedAt = new Date().toISOString();
        record.progress = 'Cancelled before execution';
        return;
      }
      record.status = 'running';
      record.startedAt = new Date().toISOString();
      record.progress = `Running ${kind}...`;

      const ctx: OdinMcpJobContext = {
        isCancelled: () => this.cancelledIds.has(id),
        reportProgress: (msg: string) => {
          record.progress = String(msg ?? '').slice(0, 240);
        },
      };

      Promise.resolve()
        .then(() => runner(ctx))
        .then((res) => {
          if (this.cancelledIds.has(id)) {
            record.status = 'cancelled';
            record.finishedAt = new Date().toISOString();
            record.progress = 'Cancelled';
            return;
          }
          record.status = res.isError ? 'failed' : 'completed';
          record.finishedAt = new Date().toISOString();
          record.progress = res.isError ? 'Failed' : 'Completed';
          record.resultText = res.text;
          record.resultData = res.data;
        })
        .catch((err: unknown) => {
          record.status = this.cancelledIds.has(id) ? 'cancelled' : 'failed';
          record.finishedAt = new Date().toISOString();
          record.error = err instanceof Error ? err.message : String(err);
          record.progress = `Error: ${record.error.slice(0, 180)}`;
        });
    });

    if (typeof (timer as unknown as { unref?: () => void }).unref === 'function') {
      (timer as unknown as { unref: () => void }).unref();
    }

    return { ...record };
  }

  public getStatus(jobId: string): OdinMcpJobRecord | null {
    const rec = this.jobs.get(String(jobId ?? '').trim());
    return rec ? { ...rec } : null;
  }

  public listJobs(): OdinMcpJobRecord[] {
    return Array.from(this.jobs.values()).map((j) => ({ ...j }));
  }

  public cancelJob(jobId: string): OdinMcpJobRecord | null {
    const cleanId = String(jobId ?? '').trim();
    const rec = this.jobs.get(cleanId);
    if (!rec) return null;
    this.cancelledIds.add(cleanId);
    if (rec.status === 'queued' || rec.status === 'running') {
      rec.status = 'cancelled';
      rec.finishedAt = new Date().toISOString();
      rec.progress = 'Cancelled by caller';
    }
    return { ...rec };
  }

  public cancelAll(): void {
    for (const id of this.jobs.keys()) {
      this.cancelledIds.add(id);
    }
  }
}
