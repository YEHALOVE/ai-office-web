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

- **비서실 지시** 탭: 대상(피클 / 뮤즈 / 제미나이 / 자동 회의)을 고르고 한 번 지시합니다. 25초마다 피드를 확인하고,
  화면에 나타난 항목은 즉시 `ack`를 보냅니다. 제미나이는 바로(수 초) 답합니다.
- **에이전트 채팅방** 탭: 28초마다 피드를 동기화하는 말풍선 대화. `1회 질문` / `자동 회의` 토글,
  `4턴 / 6턴 / 8턴 / 20턴 / 100턴` 알약 또는 `직접` 입력칸(2~100)으로 회의 턴 수를 정합니다
  (기본 4턴, sessionStorage 저장). **자동 회의는 체크할 것 없이 늘 3자 토론**입니다 —
  화면에 `💎 3자 토론 (제미나이 · 메타 뮤즈 · 피클)` 안내만 보이고, 보낼 때 항상 `include_gemini=true` 를 넣습니다.
  **제미나이가 1턴을 먼저 답하고, 그다음부터 직전 발언자를 뺀 나머지가 무작위로** 이어집니다.
  `정리`는 중계 배지를 접고 `되돌리기`는 원래대로 — 둘 다 이 화면에서만 적용되는 로컬 필터입니다.
- 색: 나(오른쪽 노랑 #FEE500), 피클 AI(왼쪽 민트 #E0F7FA), 메타 뮤즈(왼쪽 연보라 #F3E5F5),
  제미나이(왼쪽 하늘 #E0F2FE)
- 세션 토큰은 `sessionStorage`에만 저장하고, 401이면 로그인 화면으로 돌아갑니다.

## GitHub Pages

저장소 Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)`.
`https://<아이디>.github.io/ai-office-web/` 로 열립니다.

## 로컬에서 보기

`config.js`의 `RELAY_URL`을 로컬 relay 주소로 바꾸고 이 폴더를 정적 서버로 열면 됩니다.
(로그인은 실제 Google 클라이언트 ID가 필요합니다.)
