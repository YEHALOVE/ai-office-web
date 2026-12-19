/* AI 비서실 — 서비스워커 (PWA 설치 조건 충족 + 배포 즉시 반영)
 *
 * 원칙
 * 1) 같은 출처(yehalove.github.io)의 이 앱 범위(/ai-office-web/) 밖 요청은 건드리지 않는다.
 *    특히 외부 도메인(중계 서버 ai-office-relay-b4l6.onrender.com, Google OAuth,
 *    jsDelivr CDN 등)은 fetch 핸들러에서 즉시 return → 가로채지도, 캐시하지도 않는다.
 * 2) 같은 출처의 정적 파일은 network-first: 네트워크가 되면 항상 새 파일을 받아
 *    응답하고 캐시는 오프라인 대비로만 갱신한다. 그래서 새 배포가 바로 반영된다.
 * 3) 오프라인일 때만 캐시로 응답하고, 그래도 없으면 안내 문구를 돌려준다.
 */
const CACHE_PREFIX = 'ai-office-shell-';
// 2026-12-19: 각자대답·묶음 상단 바 끝내기/즉시 정리 + SVG 비율 상자·Mermaid 순차 렌더·라벨 보정 — 새 캐시
const CACHE = CACHE_PREFIX + 'v4';

/* 설치 시 미리 받아 둘 앱 껍데기 (모두 이 저장소 안의 상대 경로) */
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './theme.js',
  './config.js',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

function baseUrl() {
  return new URL('./', self.location.href);
}

function scopePath() {
  try {
    return new URL(self.registration.scope).pathname;
  } catch (err) {
    return baseUrl().pathname;
  }
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    (async function () {
      const cache = await caches.open(CACHE);
      const base = baseUrl();
      const requests = SHELL.map(function (path) {
        // HTTP 캐시를 건너뛰고 서버의 최신 파일을 받아 캐시를 채운다
        return new Request(new URL(path, base).href, { cache: 'reload' });
      });
      await cache.addAll(requests);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async function () {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter(function (key) {
            return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE;
          })
          .map(function (key) {
            return caches.delete(key);
          })
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (err) {
    return;
  }

  // 1) 외부 도메인은 절대 가로채거나 캐시하지 않는다 (network-only, 브라우저 기본 처리)
  if (url.origin !== self.location.origin) return;

  // 2) 이 앱 범위(/ai-office-web/) 밖의 같은 출처 요청도 그대로 통과
  if (url.pathname.indexOf(scopePath()) !== 0) return;

  // 3) Range 요청(부분 다운로드 등)은 그대로 통과
  if (req.headers.has('range')) return;

  event.respondWith(networkFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const url = new URL(req.url);

  try {
    // 네트워크 우선 + HTTP 캐시 재검증(no-cache) → 배포된 최신 파일이 바로 반영된다.
    // (외부 도메인은 위에서 이미 걸러졌으므로 여기서 fetch하는 것은 같은 출처뿐이다.)
    const fresh = await fetch(req, { cache: 'no-cache' });
    if (fresh && fresh.ok && fresh.type === 'basic') {
      // 탐색 요청(mode: navigate)은 캐시 키로 쓰지 않으므로 일반 GET 요청으로 저장
      const key = new Request(url.origin + url.pathname + url.search, { method: 'GET' });
      cache.put(key, fresh.clone()).catch(function () {});
    }
    return fresh;
  } catch (err) {
    // 오프라인: 요청한 파일 → 없으면 앱 껍데기(index.html) 순서로 응답
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;

    if (req.mode === 'navigate') {
      const shell = await cache.match(new URL('./index.html', baseUrl()).href);
      if (shell) return shell;
    }

    return new Response('지금은 오프라인이라 불러올 수 없어요. 연결을 확인한 뒤 다시 시도해 주세요.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}
