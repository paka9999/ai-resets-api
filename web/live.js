// 파일로 올려 둔 화면을 열 때, 브라우저가 출처에 바로 물어 새 소식을 받습니다. 막힌 곳은 올라가 있는 것을 그대로 씁니다.
// resets.js는 src/resets.ts에서 만들어서 함께 올립니다.
import { PROVIDER_IDS, readSource, snapshot, SOURCE_IDS, SOURCES, statusOf } from './resets.js';

/** 이만큼 안에 받은 곳에는 다시 묻지 않습니다. */
const FRESH = 15 * 60_000;

/** 한 곳이 답할 때마다 step으로 그때까지의 것을 줍니다. 느린 곳 때문에 다른 소식이 늦지 않게 합니다. */
export async function live({ get = (...a) => fetch(...a), now = Date.now(), step = () => {} } = {}) {
  const kept = new Map(Object.entries((await (await get('cache.json')).json()).sources));
  const ok = new Set(SOURCE_IDS);
  const all = () => {
    const { resets, sources } = snapshot(kept, ok, now);
    return { status: statusOf(resets, PROVIDER_IDS, now), resets, sources };
  };
  await Promise.all(SOURCE_IDS.filter((id) => now - (kept.get(id)?.at ?? 0) >= FRESH).map(async (id) => {
    try {
      const raw = await Promise.all(SOURCES[id].api.map(async (url) => {
        const r = await get(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' }, redirect: 'error' });
        if (!r.ok) throw new Error(String(r.status));
        return r.json();
      }));
      kept.set(id, { resets: readSource(id, raw, kept.get(id)?.resets), at: now });
    } catch (e) {
      ok.delete(id);
      console.warn(`${id}:`, e.message);
    }
    step(all());
  }));
  return all();
}
