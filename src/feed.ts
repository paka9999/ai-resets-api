import { merge, readCatalog, readCodex, SOURCE_IDS, SOURCES, type Reset, type SourceId } from './resets.ts';

const EVERY = 15 * 60_000;
const AGAIN = 2 * 60_000;
const MOST = 5 * 1024 * 1024;
const READ: Record<SourceId, (raw: unknown) => Reset[]> = { 'claude-resets.com': readCatalog, 'codex-resets.com': readCodex };

export interface SourceState {
  name: SourceId;
  url: string;
  license: string | null;
  /** 마지막으로 물었을 때 받았는지 */
  ok: boolean;
  /** 마지막으로 제대로 받은 때 */
  updatedAt: string | null;
}
export interface Snapshot {
  resets: Reset[];
  sources: SourceState[];
}

/** 두 곳에서 소식을 받아 둡니다. 누가 물을 때만, 그것도 15분에 한 번만 가져와서 출처에 부담을 주지 않습니다. */
export class Feed {
  #get: typeof fetch;
  #kept = new Map<SourceId, { resets: Reset[]; at: number }>();
  #next = new Map<SourceId, number>();
  #failed = new Set<SourceId>();
  #busy: Promise<unknown> | null = null;
  /** 가진 것이 있으면 새것을 이만큼만 기다리고, 늦으면 있던 것을 줍니다. */
  #patience: number;
  constructor(get: typeof fetch = fetch, patience = 3000) {
    this.#get = get;
    this.#patience = patience;
  }

  /** 아직 아무것도 받지 못했으면 null */
  async read(now = Date.now()): Promise<Snapshot | null> {
    const due = SOURCE_IDS.filter((id) => (this.#next.get(id) ?? 0) <= now);
    if (due.length && !this.#busy) this.#busy = Promise.all(due.map((id) => this.#ask(id, now))).finally(() => (this.#busy = null));
    if (this.#busy) {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise((r) => (timer = setTimeout(r, this.#patience)));
      await (this.#kept.size ? Promise.race([this.#busy, late]) : this.#busy);
      clearTimeout(timer);
    }
    if (!this.#kept.size) return null;
    return {
      resets: merge(this.#kept.get('claude-resets.com')?.resets ?? [], this.#kept.get('codex-resets.com')?.resets ?? []),
      sources: SOURCE_IDS.map((name) => {
        const kept = this.#kept.get(name);
        return { name, url: SOURCES[name].url, license: SOURCES[name].license, ok: !!kept && !this.#failed.has(name), updatedAt: kept ? new Date(kept.at).toISOString() : null };
      }),
    };
  }
  async #ask(id: SourceId, now: number) {
    this.#next.set(id, now + EVERY);
    try {
      const r = await this.#get(SOURCES[id].api, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json', 'user-agent': 'ai-resets-api' }, redirect: 'error' });
      if (!r.ok) throw new Error(`답이 ${r.status}`);
      this.#kept.set(id, { resets: READ[id](JSON.parse(await body(r))), at: now });
      this.#failed.delete(id);
    } catch (e) {
      this.#next.set(id, now + AGAIN);
      this.#failed.add(id);
      console.error(`${id}에서 받지 못했습니다:`, (e as Error).message.slice(0, 200));
    }
  }
}
async function body(r: Response): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const b of r.body ?? []) {
    if ((size += b.length) > MOST) throw new Error('답이 너무 큼');
    parts.push(b);
  }
  return Buffer.concat(parts).toString('utf8');
}
