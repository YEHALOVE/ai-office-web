# ai-office-web (Public · GitHub Pages)

AI 비서실 대시보드입니다. 순수 HTML/CSS/JS라 빌드가 없고, 이 폴더를 그대로
GitHub Pages에 올리면 됩니다. 비밀키는 이 폴더에 없습니다.

## 배포 전에 채우는 값 (config.js)

```js
window.AI_OFFICE_CONFIG = {
  RELAY_URL: "https://<Render 주소>",
  GOOGLE_CLIENT_ID: "<Google OAuth 웹 클라이언트 ID>"
};
```

- `RELAY_URL`: Render에 올린 relay 주소 (끝에 `/` 없이)
- `GOOGLE_CLIENT_ID`: Google Cloud Console → OAuth 클라이언트 ID(웹 애플리케이션)
  - 승인된 JavaScript 원본에 이 대시보드의 주소(`https://<아이디>.github.io`)를 등록해야 로그인이 됩니다.

## 화면

- **비서실 지시** 탭: 대상(피클 / 뮤즈 / 제미나이 / Groq / Z.ai / 자동 회의)을 고르고 한 번 지시합니다.
  25초마다 피드를 확인하고, 화면에 나타난 항목은 즉시 `ack`를 보냅니다.
  제미나이·Groq·Z.ai는 바로(1~3초) 답합니다.
- **에이전트 채팅방** 탭: 28초마다 피드를 동기화하는 말풍선 대화. `1회 질문` / `자동 회의` 토글,
  `4턴 / 6턴 / 8턴 / 20턴 / 100턴` 알약 또는 `직접` 입력칸(2~100)으로 회의 턴 수를 정합니다
  (기본 4턴, sessionStorage 저장).
- **새로고침 바**(탭 바로 아래): `마지막 동기화 HH:MM:SS` 와 `🔄 새로고침` 버튼.
  누르면 피드(`/api/muse-chat/feed`)와 준비 상태(`/api/health`)를 즉시 다시 읽고,
  불러오는 동안 버튼이 잠기고 `불러오는 중`으로 바뀝니다(중복 클릭 방지). 끝나면 시각이 갱신됩니다.
- **자동 회의는 체크할 것 없이 키가 있는 AI 멤버 전원**이 들어갑니다. `/api/health` 의
  `groq_configured`·`zai_configured` 를 보고 뱃지를 맞춥니다 —
  모두 켜지면 `💎 5자 토론 (제미나이 · Groq · Z.ai · 메타 뮤즈 · 피클)`, 키가 하나 빠지면 4자, 둘 다 없으면 3자.
  보낼 때는 항상 `include_gemini`·`include_groq`·`include_zai` 를 `true` 로 넣습니다.
  **1턴은 Groq → 제미나이 → Z.ai 순으로 서버가 바로 답하고, 중간 턴은 피클을 뺀 AI·뮤즈가 직전 발언자를 빼고 무작위로** 이어 가며,
  **마지막 턴은 늘 피클이 전체를 정리**합니다(중간 턴에는 피클이 나오지 않아 5분 대기로 회의가 멈추지 않습니다).
  `정리`는 중계 배지를 접고 `되돌리기`는 원래대로 — 둘 다 이 화면에서만 적용되는 로컬 필터입니다.
- 색: 나(오른쪽 노랑 #FEE500), 피클 AI(왼쪽 민트 #E0F7FA), 메타 뮤즈(왼쪽 연보라 #F3E5F5),
  제미나이(왼쪽 하늘 #E0F2FE), Groq(왼쪽 앰버 #FFF4E5), Z.ai(왼쪽 로즈 #FFE4E6)
- 세션 토큰은 `sessionStorage`에만 저장하고, 401이면 로그인 화면으로 돌아갑니다.

## GitHub Pages

저장소 Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`.
`https://<아이디>.github.io/ai-office-web/` 로 열립니다.

## 로컬에서 보기

`config.js`의 `RELAY_URL`을 로컬 relay 주소로 바꾸고 이 폴더를 정적 서버로 열면 됩니다.
(로그인은 실제 Google 클라이언트 ID가 필요합니다.)
