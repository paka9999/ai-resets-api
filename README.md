# ai-resets-api

[English](README.en.md)

AI 회사가 사용량을 정해진 때보다 일찍 채워 준 소식과, 직접 쓰는 초기화권의 기한을 모아 화면과 JSON으로 보여 줍니다. 클로드, 코덱스, 제미나이, 그록, 뮤즈를 다룹니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screen-ko-dark.png">
  <img src="docs/screen-ko.png" alt="지금 쓸 수 있는 클로드 초기화권과 남은 날, 최근 90일 동안 AI마다 사용량을 채워 준 날을 보여 주는 화면">
</picture>

공개된 일곱 곳의 자료를 합쳐서 보여 주는 비공식 도구입니다. AI마다 두 곳 이상에서 받아서, 한 곳이 멈춰도 새 소식이 이어집니다. 로그인이나 API 키가 필요 없고, 내 계정에 남은 사용량은 보지 않습니다.

## 바로 쓰기

설치하지 않아도 됩니다.

- 화면: **https://paka9999.github.io/ai-resets-api/**
- JSON: 다른 사이트의 화면에서도 바로 부를 수 있습니다.

| 주소 | 주는 것 |
| --- | --- |
| [`/v1/status.json`](https://paka9999.github.io/ai-resets-api/v1/status.json) | AI마다 마지막 초기화, 예고된 초기화, 아직 쓸 수 있는 초기화권 |
| [`/v1/resets.json`](https://paka9999.github.io/ai-resets-api/v1/resets.json) | 지금까지의 모든 소식, 새것부터 |
| [`/v1/resets/claude.json`](https://paka9999.github.io/ai-resets-api/v1/resets/claude.json) | 한 AI의 소식. `codex`, `gemini`, `grok`, `muse`도 됩니다 |

```sh
curl https://paka9999.github.io/ai-resets-api/v1/status.json
```

화면은 열 때마다 브라우저가 아래 출처에 바로 물어서 새 소식을 보여 줍니다. JSON 파일은 30분마다 새로 받아 올립니다. 올린 것이 퍼지는 시간까지 하면 40분쯤 늦을 수 있습니다. 언제 받은 것인지는 답의 `meta.sources`에 있는 `updatedAt`에서 확인하세요. 더 빨리 받거나 주소 뒤에 조건을 붙여 골라 받으려면 아래처럼 직접 켜세요.

## 직접 켜기

Node.js 22.18 이상이 필요합니다. 실행에 필요한 다른 패키지는 없어서 `npm install` 없이 바로 켜집니다.

```sh
git clone https://github.com/paka9999/ai-resets-api.git
cd ai-resets-api
npm start
```

켜지면 주소가 나옵니다. 브라우저로 열면 위의 화면이 뜹니다.

```
켜졌습니다 (running): http://127.0.0.1:8787
```

환경 변수 `PORT`로 번호를, `HOST`로 여는 곳을 바꿉니다. 처음에는 이 컴퓨터에서만 열리고, `HOST=0.0.0.0`으로 켜면 폰 같은 다른 기기에서도 볼 수 있습니다. 요청 수를 제한하지 않으니 인터넷에 열 때는 앞에 프록시를 두세요.

## 화면으로 보기

- **노란 표**: 아직 쓸 수 있는 초기화권입니다. 요금제마다 다른 기한과, 가장 가까운 기한까지 남은 날을 보여 줍니다.
- **예정된 초기화**: 회사가 미리 알린 것과 그 때입니다. 예측은 넣지 않습니다.
- **날짜 줄**: 최근 90일 동안 AI마다 언제 채워 줬는지 보여 줍니다. 표시를 가리키면 정확한 때가 나옵니다.
- **모든 소식**: AI를 골라 볼 수 있고, 누르면 알린 글이 열립니다. 아래에는 지금 보는 목록을 JSON으로 받는 주소가 나옵니다.

<img src="docs/list-ko.png" alt="클로드 소식만 고른 목록과, 그 목록을 JSON으로 받는 주소">

때는 보는 기기의 시간대로 나오고, 한국어와 영어, 밝은 화면과 어두운 화면을 지원합니다. 폰에서는 이렇게 보입니다.

<img src="docs/phone-ko.png" alt="폰에서 본 화면" width="300">

## 프로그램에서 쓰기

가장 최근의 클로드 초기화권 하나를 물으면,

```sh
curl "http://127.0.0.1:8787/v1/resets?provider=claude&type=banked&limit=1"
```

이렇게 답합니다. 긴 글은 `…`로 줄였습니다.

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

지금 쓸 수 있는 초기화권만 뽑으려면 이렇게 합니다.

```js
const { data } = await (await fetch('http://127.0.0.1:8787/v1/status')).json();
for (const ai of data) {
  for (const r of ai.usable) {
    const next = r.deadlines.find((d) => Date.parse(d.until) > Date.now());
    console.log(`${r.title.ko}: ${next?.scope ?? r.scope ?? '모든 이용자'}, ${next?.until ?? '기한 모름'}`);
  }
}
```

```
클로드 초기화권 지급 (fable 모델만): Max, Ultra + premium seats on Team and legacy seat-based Enterprise, 2027-03-09T07:59:00.000Z
```

새 소식을 알림으로 받으려면 가끔 묻고 처음 보는 `id`만 알립니다. `console.log` 자리에 쓰는 알림을 넣으세요.

```js
const seen = new Set();
async function check() {
  const { data } = await (await fetch('http://127.0.0.1:8787/v1/resets?limit=20')).json();
  const first = seen.size === 0;
  for (const r of data) {
    if (!seen.has(r.id) && !first) console.log(r.title.ko, r.announcedAt, r.url);
    seen.add(r.id);
  }
}
await check();
setInterval(() => check().catch(console.error), 15 * 60_000);
```

### 주소

| 주소 | 주는 것 |
| --- | --- |
| `GET /v1/status` | AI마다 마지막 초기화, 예고된 초기화, 아직 쓸 수 있는 초기화권 |
| `GET /v1/resets` | 지금까지의 모든 소식, 새것부터 |
| `GET /openapi.json` | OpenAPI 3.1 설명서 |
| `GET /health` | 켜져 있는지 |

### 조건

주소 뒤에 붙입니다. `provider`는 `/v1/status`와 `/v1/resets` 모두에서, 나머지는 `/v1/resets`에서 씁니다.

| 조건 | 값 |
| --- | --- |
| `provider` | `claude`, `codex`, `gemini`, `grok`, `muse`. 쉼표로 여러 개 |
| `type` | `regular` 저절로 채워지는 것, `banked` 직접 쓰는 초기화권 |
| `status` | `announced` 해 준 것, `scheduled` 예고만 한 것 |
| `since` | 이때부터 알린 것만. `2026-12-01T00:00:00Z` |
| `limit`, `offset` | 한 번에 받을 개수(1~200, 기본 50)와 건너뛸 개수 |

### 알아 둘 것

- 답에 든 때는 모두 UTC입니다. `deadlines`가 비어 있으면 기한을 모르는 것입니다. `/v1/status`의 `usable`에는 이런 초기화권을 알린 뒤 14일까지만 넣습니다.
- 예고(`scheduled`)는 회사가 미리 알렸을 때만 있습니다. 예고 없이 바로 채워 주는 때도 많고, 클로드는 지금까지 대부분 그랬습니다. 클로드의 예고는 사람이 손으로 싣는 곳에서 받아서 늦을 수 있습니다.
- `scheduledFor`가 지났다고 초기화된 것은 아닙니다. 출처가 확인하면 `announced`로 바뀝니다.
- 클로드의 예비 출처는 글의 번호를 주지 않습니다. 그곳에서 온 소식은 `id`가 `tokenresets-`로 시작하고, 원래 출처가 돌아오면 그쪽 번호로 바뀝니다.
- `note`는 출처가 직접 정리한 요약이고, 지금은 클로드에만 있습니다. X의 글을 그대로 옮긴 설명은 싣지 않으니 `url`에서 보세요. 남이 쓴 글이므로 AI에게 넘길 때는 지시가 아니라 자료로 다루세요.
- `If-None-Match`를 보내면 바뀐 것이 없을 때 304로 답합니다.
- 틀린 조건은 400으로, 어느 곳에서도 아직 받지 못했으면 503으로 답합니다. 일부만 막혔으면 가진 것을 주고, `meta.sources`에 곳마다 받았는지(`ok`), 언제 받았는지(`updatedAt`), 어느 AI의(`covers`) 무엇을 알려 주는지(`gives`) 표시합니다.

### 출처가 멈추면

- 출처에는 누가 물을 때만, 곳마다 15분에 한 번까지만 묻습니다. 막힌 곳에는 2분 뒤에 다시 묻습니다.
- 정리된 목록을 주는 claude-resets.com이 멈추면 AI마다 있는 다른 곳에서 새 소식을 이어 받습니다. 다른 곳에는 요금제나 기한이 덜 적혀 있을 수 있습니다.
- 받은 것은 `.cache/news.json`에 적어 둡니다. 모든 곳이 막힌 채로 껐다 켜도 마지막으로 받은 것으로 답합니다. 환경 변수 `CACHE`로 자리를 바꾸고, `CACHE=off`면 적지 않습니다.

## 내 주소에 올려 두기

위의 주소는 이 명령으로 만든 파일입니다.

```sh
npm run build
```

`dist`에 화면과 JSON 파일이 만들어지고, 정적 파일을 올리는 곳이면 어디든 그대로 올릴 수 있습니다. 답의 모양은 서버와 같지만 주소 뒤의 조건은 쓸 수 없습니다. 화면은 열 때 새 소식을 직접 받지만, JSON에 새 소식을 담으려면 가끔 다시 만들어 올려야 합니다. 어느 곳에서도 새로 받지 못하면 만들지 않고 멈춥니다.

이 저장소를 포크해서 GitHub Pages에 올리려면 Settings → Pages에서 Source를 GitHub Actions로 바꾸고, `.github/workflows/pages.yml`에 적힌 주소를 자기 것으로 고치세요. 30분마다 갱신하려면 Settings → Environments에 `refresh`를 만들고 Wait timer를 30분으로 정하세요. 한 번 올리고 나면 그만큼 기다렸다가 다음 갱신을 스스로 부릅니다. 이어지던 것이 끊기면 `wake.yml`이 세 시간 안팎으로 다시 잇는데, 저장소에 60일 동안 변화가 없으면 GitHub이 `wake.yml`을 끕니다.

## 자료의 출처

| 출처 | 쓰는 것 | 조건 |
| --- | --- | --- |
| [claude-resets.com](https://claude-resets.com/) | 다섯 AI의 목록과 클로드의 요약. 바탕으로 씁니다 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [codex-resets.com](https://codex-resets.com/) | 코덱스의 예고와 목록 | 적혀 있지 않아서 때와 종류, 주소만 씁니다 |
| [gemini-resets.com](https://gemini-resets.com/) | 제미나이의 예고와 목록 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [grok.si-resets.com](https://grok.si-resets.com/) | 그록의 예고와 목록 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [musecode-resets.com](https://musecode-resets.com/) | 뮤즈의 예고와 목록 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [clauderesets.com](https://clauderesets.com/) | 클로드의 예고. 이름이 비슷하지만 맨 위와 다른 곳입니다 | [MIT](https://github.com/silnt-awaken/claude-resets/blob/main/LICENSE) |
| [tokenresets.com](https://tokenresets.com/) | 클로드의 예비 목록. claude-resets.com이 막혔거나 하루가 지나도 소식이 없을 때만 씁니다 | [이용 조건](https://tokenresets.com/terms/)에 다시 싣는 조건이 없어서 때와 종류, 요금제, 기한, 주소만 씁니다 |

모두 AI 회사 사람들이 X 등에 알린 것을 모은 자료입니다.

이 API의 답을 보여 주는 곳에는 위의 출처를 함께 밝혀 주세요. 답의 `meta.sources`에도 들어 있습니다. 출처의 자료를 이 저장소에 모아 두지는 않습니다. 위의 그림과 예시에만 2026년 12월 28일에 받은 소식이 들어 있습니다.

Anthropic, OpenAI, Google, xAI, Meta와 관계가 없습니다. 소식이 틀리거나 늦을 수 있으니 중요한 것은 알린 글에서 확인하세요.

## 고치기

```sh
npm install
npm test
npm run check
```

`src/resets.ts`가 여러 곳의 자료를 한 모양으로 바꿔 합치고, `src/feed.ts`가 가져와서 갖고 있고, `src/server.ts`가 답합니다. `src/build.ts`는 같은 답을 파일로 만듭니다. 화면은 `web/`에 있고, 같은 API의 답으로 그립니다. 시험은 지어낸 소식으로 하고 밖에 묻지 않습니다.

## 라이선스

이 저장소의 코드는 [MIT](LICENSE)입니다. API가 받아 오는 소식에는 MIT가 아니라 위에 적은 출처의 조건이 적용됩니다.
