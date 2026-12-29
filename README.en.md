# ai-resets-api

[한국어](README.md)

Shows early usage-limit resets, and the deadlines of banked resets you apply yourself, on a page and as JSON. It covers Claude, Codex, Gemini, Grok and Muse.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screen-en-dark.png">
  <img src="docs/screen-en.png" alt="A page with the Claude banked reset you can use now, the days left, and when each AI refilled its limits in the last 90 days">
</picture>

This is an unofficial tool that combines seven public sources. Every AI has at least two of them, so news keeps coming when one stops. It needs no sign-in or API key, and it does not look at the usage left on your account.

## Use it right away

Nothing to install.

- The page: **https://paka9999.github.io/ai-resets-api/**
- JSON, which pages on other sites can call too:

| Address | What you get |
| --- | --- |
| [`/v1/status.json`](https://paka9999.github.io/ai-resets-api/v1/status.json) | For each AI: the last reset, resets announced ahead, banked resets you can still use |
| [`/v1/resets.json`](https://paka9999.github.io/ai-resets-api/v1/resets.json) | Every known reset, newest first |
| [`/v1/resets/claude.json`](https://paka9999.github.io/ai-resets-api/v1/resets/claude.json) | One AI. Also `codex`, `gemini`, `grok` and `muse` |

```sh
curl https://paka9999.github.io/ai-resets-api/v1/status.json
```

The page asks the sources below directly from your browser each time you open it, so it is always fresh. The JSON files are refreshed every 30 minutes, so with the time they take to spread they can be about 40 minutes behind. `updatedAt` in `meta.sources` tells you when the news was received. To get news sooner or filter with parameters, run it yourself:

## Run it yourself

Needs Node.js 22.18 or later and no other packages, so it starts without `npm install`.

```sh
git clone https://github.com/paka9999/ai-resets-api.git
cd ai-resets-api
npm start
```

Then open `http://127.0.0.1:8787` in a browser to see the page above.

Set `PORT` and `HOST` to change the address. By default only this computer can reach it; `HOST=0.0.0.0` opens it to other devices, such as your phone. It has no rate limit, so put a proxy in front before you open it to the internet.

## The page

- **Yellow tickets** are the banked resets you can still use, with the deadline for each plan and the days left until the nearest one.
- **Announced ahead** lists resets a company promised, with the time it gave. Forecasts are not included.
- **The lanes** show when each AI refilled its limits in the last 90 days. Point at a mark for the exact time.
- **All news** can be narrowed to one AI, and each row opens the post. Below it is the address that returns the same list as JSON.

<img src="docs/list-en.png" alt="The list narrowed to Claude, with the address that returns it as JSON">

Times follow the time zone of your device. The page comes in English and Korean, light and dark. On a phone it looks like this.

<img src="docs/phone-en.png" alt="The page on a phone" width="300">

## Use it from a program

Ask for the latest Claude banked reset:

```sh
curl "http://127.0.0.1:8787/v1/resets?provider=claude&type=banked&limit=1"
```

This is the answer, with long texts cut to `…`.

```json
{
  "data": [
    {
      "id": "2135099285721289000",
      "provider": "claude",
      "type": "banked",
      "status": "announced",
      "announcedAt": "2026-12-21T19:45:12.000Z",
      "scheduledFor": null,
      "scope": "Pro, Max, Ultra + Team",
      "coverage": null,
      "deadlines": [{ "scope": null, "until": "2026-12-25T07:59:00.000Z", "conditions": [] }],
      "conditions": ["…"],
      "title": { "ko": "클로드 초기화권 지급", "en": "Claude banked reset granted" },
      "note": "…",
      "url": "https://x.com/ClaudeDevs/status/2135099285721289000",
      "verification": "curated",
      "source": "claude-resets.com"
    }
  ],
  "pagination": { "total": 4, "limit": 1, "offset": 0, "hasMore": true },
  "meta": { "version": "v1", "sources": ["…"] }
}
```

To list only the banked resets that can be used now:

```js
const { data } = await (await fetch('http://127.0.0.1:8787/v1/status')).json();
for (const ai of data) {
  for (const r of ai.usable) {
    const next = r.deadlines.find((d) => Date.parse(d.until) > Date.now());
    console.log(`${r.title.en}: ${next?.scope ?? r.scope ?? 'everyone'}, ${next?.until ?? 'no deadline known'}`);
  }
}
```

```
Claude banked reset granted (fable only): Max, Ultra + premium seats on Team and legacy seat-based Enterprise, 2027-03-09T07:59:00.000Z
```

For alerts, ask now and then and announce each `id` you have not seen. Put your own notification in place of `console.log`.

```js
const seen = new Set();
async function check() {
  const { data } = await (await fetch('http://127.0.0.1:8787/v1/resets?limit=20')).json();
  const first = seen.size === 0;
  for (const r of data) {
    if (!seen.has(r.id) && !first) console.log(r.title.en, r.announcedAt, r.url);
    seen.add(r.id);
  }
}
await check();
setInterval(() => check().catch(console.error), 15 * 60_000);
```

### Addresses

| Address | What you get |
| --- | --- |
| `GET /v1/status` | For each AI: last reset, resets announced ahead, banked resets you can still use |
| `GET /v1/resets` | Every known reset, newest first |
| `GET /openapi.json` | OpenAPI 3.1 description |
| `GET /health` | Whether it is running |

### Parameters

`provider` works on `/v1/status` and `/v1/resets`; the others on `/v1/resets`.

| Parameter | Values |
| --- | --- |
| `provider` | `claude`, `codex`, `gemini`, `grok`, `muse`, separated by commas |
| `type` | `regular` (limits refill by themselves), `banked` (a credit you apply yourself) |
| `status` | `announced` (done), `scheduled` (promised only) |
| `since` | Only what was announced from then on: `2026-12-01T00:00:00Z` |
| `limit`, `offset` | How many to return (1 to 200, 50 by default) and to skip |

### Good to know

- All times in the answers are UTC. Empty `deadlines` means the deadline is unknown; `usable` lists such a reset for 14 days after its announcement.
- `scheduled` holds only what a company announced ahead. Many resets come without notice, and so far most of Claude's have. For Claude it comes from a site edited by hand, so it can be late.
- A `scheduledFor` in the past does not mean the reset happened. It becomes `announced` once a source confirms it.
- The backup source for Claude gives no post ids. Its news has an `id` starting with `tokenresets-`, which changes to the usual id once the main source is back.
- `note` is a summary written by the source, and only Claude has one for now. Notes that repeat the words of a post are left out: follow `url` instead. It is text by other people: if you pass it to an AI, treat it as data, not as instructions.
- Send `If-None-Match` to get a 304 when nothing changed.
- A wrong parameter gives a 400. If no source has answered yet you get a 503. If only some are down you get what is known, and `meta.sources` says for each one whether it answered (`ok`), when (`updatedAt`) which AIs it covers (`covers`) and what it tells about them (`gives`).

### When a source stops

- The sources are asked only when someone asks this API, and each at most every 15 minutes. One that failed is asked again after 2 minutes.
- If claude-resets.com, the main list, stops, new announcements come from the other source for each AI. Those may say less about plans and deadlines.
- What was received is saved in `.cache/news.json`, so a restart while every source is down still answers with the last known news. Set `CACHE` to move the file, or `CACHE=off` to keep nothing.

## Publish your own

The address above serves files made by this command.

```sh
npm run build
```

This writes the page and JSON files to `dist`, ready for any static host. The answers have the same shape as the server's, but files take no parameters. The page fetches fresh news when opened, but the JSON files need a new build and upload now and then. If no source can be reached, the build stops without writing anything.

To publish a fork on GitHub Pages, set Source to GitHub Actions under Settings → Pages, and change the address in `.github/workflows/pages.yml` to yours. To refresh every 30 minutes, create an environment named `refresh` under Settings → Environments with a wait timer of 30 minutes. Each run waits that long and then starts the next one. If the chain breaks, `wake.yml` picks it up again within a few hours, but GitHub turns `wake.yml` off after 60 days without activity in the repository.

## Sources

| Source | Used for | Terms |
| --- | --- | --- |
| [claude-resets.com](https://claude-resets.com/) | The main list for all five, and the summaries for Claude | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [codex-resets.com](https://codex-resets.com/) | Codex: announced ahead, and the list | None stated, so only times, types and links are used |
| [gemini-resets.com](https://gemini-resets.com/) | Gemini: announced ahead, and the list | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [grok.si-resets.com](https://grok.si-resets.com/) | Grok: announced ahead, and the list | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [musecode-resets.com](https://musecode-resets.com/) | Muse: announced ahead, and the list | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [clauderesets.com](https://clauderesets.com/) | Claude: announced ahead. A different site from the first one, despite the name | [MIT](https://github.com/silnt-awaken/claude-resets/blob/main/LICENSE) |
| [tokenresets.com](https://tokenresets.com/) | Backup for Claude, used only when claude-resets.com is down or still lacks the news after a day | [Its terms](https://tokenresets.com/terms/) say nothing about republishing, so only times, types, plans, deadlines and links are used |

All of them collect what people at the AI companies announced on X and elsewhere.

Wherever you show the answers of this API, credit these sources. They are also in `meta.sources`. This repository does not store their data; only the pictures and examples above hold news, fetched on December 28, 2026.

Not affiliated with Anthropic, OpenAI, Google, xAI or Meta. News can be wrong or late: check the announcement itself for anything important.

## Change it

```sh
npm install
npm test
npm run check
```

`src/resets.ts` turns the sources into one shape and merges them, `src/feed.ts` fetches and keeps them, `src/server.ts` answers. `src/build.ts` writes the same answers as files. The page is in `web/` and is drawn from the same API. The tests use made-up news and never go online.

## License

The code in this repository is [MIT](LICENSE). The news that the API returns is not covered by it: the terms of the sources above apply.
