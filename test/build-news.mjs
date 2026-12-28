// 파일로 만드는 시험에서 밖에 묻지 않도록, 지어낸 소식으로 답하게 합니다.
const at = (days) => new Date(Date.now() + days * 24 * 3600_000).toISOString();
globalThis.fetch = async (url) => {
  const { host, pathname } = new URL(url);
  if (process.env.DOWN === 'all' || process.env.DOWN?.split(' ').includes(host)) return new Response('', { status: 503 });
  if (host === 'claude-resets.com') return Response.json({ providers: { claude: { events: [{ id: '1', date: at(-1), kind: 'reset', resetType: 'banked', usableUntil: at(3), verification: 'curated', note: 'Made-up note.' }] }, grok: { events: [{ id: '2', date: at(-2), kind: 'reset' }] } } });
  return Response.json({ data: pathname.endsWith('/status') ? { scheduled_reset: null, announced_reset: null } : [] });
};
