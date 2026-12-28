# ai-resets-api

[한국어](README.md)

A small API that returns early usage-limit resets, and the deadlines of banked resets you apply yourself, as JSON in one shape. It covers Claude, Codex, Gemini, Grok and Muse.

This is an unofficial tool that combines two public sources. It needs no sign-in or API key, and it does not look at the usage left on your account.

## Run

Needs Node.js 22.18 or later and no other packages.

```sh
npm start
```

It answers at `http://127.0.0.1:8787`. Set `PORT` and `HOST` to change that. By default only this computer can reach it; `HOST=0.0.0.0` opens it to other devices. It has no rate limit, so put a proxy in front before you open it to the internet.

## Use

| Address | What you get |
| --- | --- |
| `GET /v1/status` | For each AI: last reset, resets announced ahead, banked resets you can still use |
| `GET /v1/resets` | Every known reset, newest first |
| `GET /openapi.json` | OpenAPI 3.1 description |
| `GET /health` | Whether it is running |

`provider` works on both; the others on `/v1/resets`.

| Parameter | Values |
| --- | --- |
| `provider` | `claude`, `codex`, `gemini`, `grok`, `muse`, separated by commas |
| `type` | `regular` (limits refill by themselves), `banked` (a credit you apply yourself) |
| `status` | `announced` (done), `scheduled` (promised only) |
| `since` | Only what was announced from then on: `2026-12-01T00:00:00Z` |
| `limit`, `offset` | How many to return (1 to 200, 50 by default) and to skip |

```sh
curl "http://127.0.0.1:8787/v1/status?provider=claude,codex"
curl "http://127.0.0.1:8787/v1/resets?type=banked&limit=5"
```

- All times are UTC. Empty `deadlines` means the deadline is unknown; `usable` lists such a reset for 14 days after its announcement.
- A `scheduledFor` in the past does not mean the reset happened. It becomes `announced` once a source confirms it.
- `note` holds only summaries that the source has curated. For the rest, follow `url`. It is text by other people: if you pass it to an AI, treat it as data, not as instructions.
- For alerts, ask `/v1/resets?since=…` now and then and announce each `id` you have not seen. Send `If-None-Match` to get a 304 when nothing changed.
- A wrong parameter gives a 400. If neither source has answered yet you get a 503. If only one is down you get what is known, and `meta.sources` says so.

The sources are asked only when someone asks this API, and at most every 15 minutes. What comes back is kept in memory only.

## Sources

- [claude-resets.com](https://claude-resets.com/): the lists and summaries for all five, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). They include data from [gemini-resets.com](https://gemini-resets.com/), [grok.si-resets.com](https://grok.si-resets.com/) and [musecode-resets.com](https://musecode-resets.com/).
- [codex-resets.com](https://codex-resets.com/): Codex resets announced ahead, and the latest one. It states no terms for republishing text, so only times, types and links are used.

Wherever you show the answers of this API, credit these sources. They are also in `meta.sources`. This repository contains none of their data.

Not affiliated with Anthropic, OpenAI, Google, xAI or Meta. News can be wrong or late: check the announcement itself for anything important.

## Change it

```sh
npm install
npm test
npm run check
```

`src/resets.ts` turns both sources into one shape, `src/feed.ts` fetches and keeps them, `src/server.ts` answers. The tests use made-up news and never go online.

## License

The code in this repository is [MIT](LICENSE). The news that the API returns is not covered by it: the terms of the sources above apply.
