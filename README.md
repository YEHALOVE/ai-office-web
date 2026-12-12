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
  **3초마다** `/api/muse-chat/feed` 만 가볍게 확인해 거의 실시간으로 맞춥니다. 이전 feed 요청이 아직
  응답 대기 중이면 다음 호출을 건너뛰고(중복 호출 없음), 피드 내용이 그대로면 DOM을 다시 그리지 않아
  스크롤·포커스가 튀지 않습니다. 탭이 화면에서 벗어나면(`document.hidden`) 폴링을 멈추고 돌아오면 즉시 한 번 맞춥니다.
  `/api/health`는 처음 한 번과 수동 새로고침 때만 부릅니다. 제미나이·Groq·Z.ai는 바로(1~3초) 답합니다.
- **이미지 첨부**: 입력창 아래 `📷 이미지` 버튼으로 사진을 고르면 미리보기 칩(작은 썸네일 + 파일명 + `×`)이 붙고,
  보내기를 누르면 긴 변 **1024px · JPEG 품질 0.78**로 줄여 `image_data_url` 로 함께 보냅니다.
  텍스트 없이 이미지만 보내면 `이 이미지를 보고 답해 주세요` 가 문구로 들어갑니다. 말풍선에는 썸네일이 함께 그려지고
  누르면 전체 화면으로 크게 봅니다(`×`·바깥 누르기·Esc 로 닫기). 이미지 본문은 feed 로 매번 오지 않고
  항목마다 한 번만 `/api/muse-chat/image/{id}` 로 받아 캐시합니다.
- **에이전트 채팅방** 탭: 같은 3초 동기화를 쓰는 말풍선 대화. `1회 질문` / `자동 회의` 토글,
  `4턴 / 6턴 / 8턴 / 20턴 / 100턴` 알약 또는 `직접` 입력칸(2~100)으로 회의 턴 수를 정합니다
  (기본 4턴, sessionStorage 저장).
- **새로고침 바**(탭 바로 아래): `마지막 동기화 HH:MM:SS` 와 `🔄 새로고침` 버튼.
  누르면 피드(`/api/muse-chat/feed`)와 준비 상태(`/api/health`)를 즉시 다시 읽고,
  불러오는 동안 버튼이 잠기고 `불러오는 중`으로 바뀝니다(중복 클릭 방지). 끝나면 시각이 갱신됩니다.- **자동 회의는 체크할 것 없이 키가 있는 AI 멤버 전원**이 들어갑니다. `/api/health` 의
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
