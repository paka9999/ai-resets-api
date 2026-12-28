import { Feed, savedAt } from './feed.ts';
import { createApi } from './server.ts';

const port = Number(process.env.PORT ?? 8787);
// 다른 기기에서도 쓰려면 HOST=0.0.0.0 으로 켭니다.
const host = process.env.HOST ?? '127.0.0.1';
const server = createApi({ feed: new Feed({ file: savedAt() }) });
server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `${port}번은 다른 프로그램이 쓰고 있습니다. PORT를 바꿔 주세요.` : e.message);
  process.exit(1);
});
server.listen(port, host, () => console.log(`켜졌습니다 (running): http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`));
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => server.close(() => process.exit(0)));
