# ai-resets-api

[English](README.en.md)

AI 회사가 사용량을 정해진 때보다 일찍 채워 준 소식과, 직접 쓰는 초기화권의 기한을 한 모양의 JSON으로 주는 작은 API입니다. 클로드, 코덱스, 제미나이, 그록, 뮤즈를 다룹니다.

공개된 두 곳의 자료를 합쳐서 보여 주는 비공식 도구입니다. 로그인이나 API 키가 필요 없고, 내 계정에 남은 사용량은 보지 않습니다.

## 켜기

Node.js 22.18 이상이 필요합니다. 실행에 필요한 다른 패키지는 없습니다.

```sh
npm start
```

`http://127.0.0.1:8787`에서 답합니다. 환경 변수 `PORT`로 번호를, `HOST`로 여는 곳을 바꿉니다. 처음에는 이 컴퓨터에서만 열리고, `HOST=0.0.0.0`으로 켜면 다른 기기에서도 쓸 수 있습니다. 요청 수를 제한하지 않으니 인터넷에 열 때는 앞에 프록시를 두세요.

## 쓰기

| 주소 | 주는 것 |
| --- | --- |
| `GET /v1/status` | AI마다 마지막 초기화, 예고된 초기화, 아직 쓸 수 있는 초기화권 |
| `GET /v1/resets` | 지금까지의 모든 소식, 새것부터 |
| `GET /openapi.json` | OpenAPI 3.1 설명서 |
| `GET /health` | 켜져 있는지 |

조건은 주소에 붙입니다. `provider`는 두 곳 모두에서, 나머지는 `/v1/resets`에서 씁니다.

| 조건 | 값 |
| --- | --- |
| `provider` | `claude`, `codex`, `gemini`, `grok`, `muse`. 쉼표로 여러 개 |
| `type` | `regular` 저절로 채워지는 것, `banked` 직접 쓰는 초기화권 |
| `status` | `announced` 해 준 것, `scheduled` 예고만 한 것 |
| `since` | 이때부터 알린 것만. `2026-12-01T00:00:00Z` |
| `limit`, `offset` | 한 번에 받을 개수(1~200, 기본 50)와 건너뛸 개수 |

```sh
curl "http://127.0.0.1:8787/v1/status?provider=claude,codex"
curl "http://127.0.0.1:8787/v1/resets?type=banked&limit=5"
```

소식 하나는 이런 모양입니다. 내용은 지어낸 것입니다.

```json
{
  "id": "1234567890",
  "provider": "claude",
  "type": "banked",
  "status": "announced",
  "announcedAt": "2026-12-01T18:00:00.000Z",
  "scheduledFor": null,
  "scope": "Pro + Max",
  "coverage": null,
  "deadlines": [{ "scope": null, "until": "2026-12-15T07:59:00.000Z", "conditions": [] }],
  "conditions": ["One reset."],
  "title": { "ko": "클로드 초기화권 지급", "en": "Claude banked reset granted" },
  "note": "Gave Pro and Max plans one banked reset.",
  "url": "https://x.com/example/status/1234567890",
  "verification": "curated",
  "source": "claude-resets.com"
}
```

- 때는 모두 UTC입니다. `deadlines`가 비어 있으면 기한을 모르는 것입니다. `/v1/status`의 `usable`에는 이런 초기화권을 알린 뒤 14일까지만 넣습니다.
- `scheduledFor`가 지났다고 초기화된 것은 아닙니다. 출처가 확인하면 `announced`로 바뀝니다.
- `note`는 출처가 확인하고 정리한 것만 싣습니다. 나머지는 `url`에서 보세요. 남이 쓴 글이므로 AI에게 넘길 때는 지시가 아니라 자료로 다루세요.
- 새 소식을 알림으로 받으려면 `/v1/resets?since=…`를 가끔 묻고, 처음 보는 `id`만 알리면 됩니다. `If-None-Match`를 보내면 바뀐 것이 없을 때 304로 답합니다.
- 틀린 조건은 400으로, 두 곳 모두에서 아직 한 번도 받지 못했으면 503으로 답합니다. 한 곳만 막혔으면 가진 것을 주고 `meta.sources`에 표시합니다.

출처에는 누가 물을 때만, 15분에 한 번까지만 묻습니다. 받은 것은 메모리에만 둡니다.

## 자료의 출처

- [claude-resets.com](https://claude-resets.com/): 다섯 AI의 목록과 요약. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 제미나이는 [gemini-resets.com](https://gemini-resets.com/), 그록은 [grok.si-resets.com](https://grok.si-resets.com/), 뮤즈는 [musecode-resets.com](https://musecode-resets.com/)의 자료가 들어 있습니다.
- [codex-resets.com](https://codex-resets.com/): 코덱스의 예고와 마지막 초기화. 글을 다시 싣는 조건이 적혀 있지 않아서 때와 종류, 주소만 씁니다.

이 API의 답을 보여 주는 곳에는 위의 출처를 함께 밝혀 주세요. 답의 `meta.sources`에도 들어 있습니다. 이 저장소에는 두 곳의 자료가 들어 있지 않습니다.

Anthropic, OpenAI, Google, xAI, Meta와 관계가 없습니다. 소식이 틀리거나 늦을 수 있으니 중요한 것은 알린 글에서 확인하세요.

## 고치기

```sh
npm install
npm test
npm run check
```

`src/resets.ts`가 두 곳의 자료를 한 모양으로 바꾸고, `src/feed.ts`가 가져와서 갖고 있고, `src/server.ts`가 답합니다. 시험은 지어낸 소식으로 하고 밖에 묻지 않습니다.

## 라이선스

이 저장소의 코드는 [MIT](LICENSE)입니다. API가 받아 오는 소식에는 MIT가 아니라 위에 적은 출처의 조건이 적용됩니다.
