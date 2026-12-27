/* AI 비서실 대시보드 — 순수 자바스크립트, 빌드 없음.
 * 비밀키는 이 파일에 없습니다. RELAY_URL / GOOGLE_CLIENT_ID 만 config.js 에서 읽습니다.
 *
 * 화면은 하나입니다: 위에 대화 피드, 아래에 입력 영역.
 * 입력 영역은 3단계로 나뉩니다 — ① 방식(질문·토론·비교) ② 대상/토론 설정 ③ 답변 형태.
 */
(function () {
  'use strict';

  var CONFIG = window.AI_OFFICE_CONFIG || {};
  var RELAY_URL = String(CONFIG.RELAY_URL || '').trim().replace(/\/+$/, '');
  var GOOGLE_CLIENT_ID = String(CONFIG.GOOGLE_CLIENT_ID || '').trim();

  var SESSION_KEY = 'ai-office-session';
  var TURNS_KEY = 'ai-office-meeting-turns';
  var SETTINGS_KEY = 'ai-office-settings';
  var COMPOSER_KEY = 'ai-office-composer';
  // 새 기능: 보기 방식 · ⭐ 중요 · 브라우저 보관함 · 삭제 내역 — 모두 브라우저에만 저장
  var VIEW_KEY = 'ai-office-view';
  var STARS_KEY = 'ai-office-stars';
  var ARCHIVE_KEY = 'ai-office-archive-v1';
  var DELETES_KEY = 'ai-office-deletes-v1';
  // 영구히 지운 삭제 내역 id — 서버에 아직 남아 있어도 다시 목록에 나타나지 않게 한다.
  var PURGED_KEY = 'ai-office-trash-purged-v1';
  // 📌 맨 위에 고정한 대화 · 🔔 새 답변 알림 음소거 — 브라우저에만 저장
  var PINS_KEY = 'ai-office-pins-v1';
  var NOTIFY_KEY = 'ai-office-notify-mute-v1';
  var VIEWS = ['all', 'day', 'week', 'month'];
  var VIEW_NAMES = { all: '전체', day: '일별', week: '주별', month: '월별' };
  // 서버와 같은 Asia/Seoul 기준으로 날짜를 묶는다(기기 시간대와 상관없이).
  var KST_OFFSET = 9 * 3600 * 1000;
  var DOW_NAMES = ['일', '월', '화', '수', '목', '금', '토'];
  var ARCHIVE_MAX_CHARS = 2200000;
  var ARCHIVE_MAX_ITEMS = 1200;
  var TURN_CHOICES = [4, 6, 8, 20, 50, 100, 200, 500];
  var TURN_MIN = 2;
  var TURN_MAX = 500;
  // 작업 방식 3가지 · 회의 모드 · 출력 형태
  var WORK_MODES = ['ask', 'meeting', 'compare'];
  var MEETING_MODES = ['discuss', 'execute'];
  // 순서는 화면 칩 순서와 같다(💬 프롬프트는 코드 다음).
  var FORMATS = ['text', 'table', 'code', 'prompt', 'svg', 'image', 'document', 'pdf'];
  var FORMAT_NAMES = {
    text: '텍스트', table: '표', code: '코드', prompt: '프롬프트', svg: '도해', image: '이미지',
    document: '문서', pdf: 'PDF'
  };
  // 화면 칩 순서 — 내 AI 2명 → 유료 키 AI(Groq 키 공유 Qwen · Token Harbor 무료 DeepSeek 포함) → 무료 '모두의 AI' 2사
  var AI_TARGETS = ['pickle', 'muse', 'gemini', 'groq', 'zai', 'qwen', 'token_harbor', 'adot', 'eeum'];
  var AI_TARGET_NAMES = {
    pickle: '피클', muse: '뮤즈', gemini: '제미나이', groq: 'Groq', zai: 'Z.ai', qwen: 'Qwen',
    token_harbor: 'DeepSeek', adot: '에이닷올', eeum: '이음큐브'
  };
  // 무료 '모두의 AI' 2사 — 키 없이 익명 세션으로 도는 멤버
  var MODU_TARGETS = ['adot', 'eeum'];
  // 🎭 역할 배정 프리셋 — 서버 meeting.ROLE_PRESETS 와 같은 id·이름을 쓴다.
  var ROLE_PRESETS = [
    { id: 'free', label: '기본(자유)', help: '역할 없이 각자 자유롭게 답해요.' },
    { id: 'balanced', label: '균형 토론', help: '구조·데이터 vs 실행 vs 리스크 vs 창의 vs 가성비로 나눠 봐요.' },
    { id: 'squad', label: '실전 기획팀', help: '리서치 · 기획 · 실행 · 검증으로 분업해요.' },
    { id: 'judge', label: '엄격 심사', help: '모두 심사위원 — 감점 기준으로 냉정하게 채점해요.' }
  ];
  var ROLE_IDS = ROLE_PRESETS.map(function (preset) { return preset.id; });
  // 💬 자주 쓰는 질문 칩 — 기본 3개 + 내 칩(localStorage)
  var QUICK_KEY = 'ai-office-quick-chips-v1';      // 예전: 내 칩만 저장
  var QUICK_KEY_V2 = 'ai-office-quick-chips-v2';   // 지금: 기본 포함 전체 칩 목록
  var QUICK_DEFAULTS = [
    { id: 'd1', label: '📌 오늘 마감 이벤트', text: '오늘 마감되는 무료응모·이벤트를 정리해서 알려 줘' },
    { id: 'd2', label: '✍️ 블로그 주제 3개', text: '티스토리 블로그에 올릴 IT·테크 주제 3개를 뽑아 줘' },
    { id: 'd3', label: '📊 장단점 표 비교', text: '아래 두 가지를 장단점 표로 비교해 줘: ' }
  ];
  // 답변에서 '🏆 1등 안'을 찾아 그 AI 카드를 돋보이게 한다
  var WINNER_RE = /🏆\s*1등\s*안\s*[:：\-]?\s*([^\n]{1,40})/;
  // 자동 회의는 켜져 있는 AI 멤버 수만큼 늘어난다 — 서버에 키가 없는 AI는 빠진다.
  // (모두 켜지면 9자: 제미나이 · Groq · Z.ai · Qwen · DeepSeek · 메타 뮤즈 · 피클 · 에이닷올 · 이음큐브)
  // 발화자 이름·말풍선 색 구분
  var SPEAKERS = {
    pickle: '피클 AI', gemini: '제미나이', groq: 'Groq', zai: 'Z.ai', qwen: 'Qwen',
    token_harbor: 'DeepSeek', adot: '에이닷올', eeum: '이음큐브'
  };
  var AGENTS = {
    pickle: 'pickle', gemini: 'gemini', groq: 'groq', zai: 'zai', qwen: 'qwen',
    token_harbor: 'token_harbor', adot: 'adot', eeum: 'eeum'
  };
  // 칩에 붙는 작은 이름표(브랜드)
  var AI_BRANDS = {
    pickle: '내 AI', muse: '메타', gemini: 'Google', groq: '무료·초고속', zai: 'GLM', qwen: 'Alibaba',
    token_harbor: 'Token Harbor', adot: 'SKT', eeum: 'KT·다음'
  };
  var AI_EMOJI = {
    pickle: '🥒', muse: '🎭', gemini: '✨', groq: '⚡', zai: '🧠', qwen: '🧩',
    token_harbor: '🐋', adot: '📞', eeum: '🔎'
  };
  // 자동 동기화 간격 — 3초마다 가볍게 /api/muse-chat/feed 만 받아 거의 실시간으로 맞춘다.
  // (health 는 처음 한 번 + 실패 시 자동 재시도 + 수동 새로고침 때만)
  var POLL_MS = 3000;
  // /api/health 가 실패하면 이 간격으로 최대 3번까지 다시 시도한다(콜드 스타트 대비)
  var HEALTH_RETRY_MS = [4000, 8000, 15000];
  // 화면 밖(탭 숨김)에는 천천히 — 피클 답변이 와도 알림은 받을 수 있게
  var HIDDEN_POLL_MS = 15000;
  // 첨부 이미지: 긴 변 1024px · JPEG 0.78 로 줄여 보낸다(서버 상한 1,500,000자).
  var IMAGE_MAX_SIDE = 1024;
  var IMAGE_QUALITY = 0.78;
  var IMAGE_MAX_CHARS = 1400000;
  var IMAGE_DEFAULT_TEXT = '이 이미지를 보고 답해 주세요';
  var TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  // Mermaid 도식 — ```mermaid 코드 블록을 실제 SVG 도식으로 그린다(필요할 때만 CDN 에서 불러온다).
  // 여러 CDN 을 차례로 시도한다 — 하나가 막히거나 느려도 도식이 그려지게.
  var MERMAID_CDNS = [
    'https://cdn.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.min.js',
    'https://unpkg.com/mermaid@11.17.2/dist/mermaid.min.js',
    'https://fastly.jsdelivr.net/npm/mermaid@11.17.2/dist/mermaid.min.js'
  ];
  var MERMAID_CDN = MERMAID_CDNS[0];
  var MERMAID_FONT = 'Pretendard Variable, Pretendard, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

  var state = {
    token: '',
    email: '',
    items: [],
    // 💬 AI에게 질문 / 🤝 다자 자동 토론 / ⚔️ 각자 답변 비교
    mode: 'ask',
    // 질문에서 고른 AI(1개면 단독, 2개 이상이면 한 번에)
    askTargets: ['pickle'],
    // ⚔️ 각자 비교에서 고른 AI
    compareTargets: ['gemini', 'groq', 'zai', 'qwen', 'token_harbor', 'adot', 'eeum', 'muse', 'pickle'],
    meetingTurns: 4,
    // 💬 토론만 / ⚡ 실행까지
    meetingMode: 'discuss',
    // 답변에 담을 출력 형태(텍스트만·표·코드·프롬프트·도해·이미지)
    formats: ['text'],
    // 🎭 역할 배정 프리셋(free·balanced·squad·judge)
    rolePreset: 'free',
    // 💬 자주 쓰는 질문 칩 — 기본 3개 + 내 칩(localStorage)
    quickChips: [],
    quickEditing: false,
    // ✏️ 편집 중인 칩 id (null이면 새 칩 추가 모드)
    quickEditId: null,
    // 💬 이어서 묻기 — { parent_id, summary, topic, threadKey }
    followUp: null,
    // 🚀 실행 맡기기 확인 모달 대상 스레드
    executeThread: null,
    // 📝 노션에 저장 확인 모달 대상 스레드
    notionThread: null,
    // 화면에서 고른 첨부 이미지
    attachment: null,
    // 입력창 접힘 상태 — sessionStorage 에 취향을 기억한다(처음에는 펼침)
    composerCollapsed: false,
    // null=고른 적 없음 · true=접힘 · false=펼침
    composerPref: null,
    // 대화가 있으면 첫 동기화에서 한 번만 자동으로 접는다
    autoCollapsed: false,
    // 방금 보낸 말풍선이 바로 보이도록 다음 렌더에서 맨 아래로
    forceBottom: false,
    timer: null,
    sending: false,
    stopping: false,
    refreshing: false,
    // 화면 밖에서 도는 느린 폴링 타이머(알림용)
    hiddenTimer: null,
    booted: false,
    // 진행 중인 feed 요청(3초 폴링이 겹칠 때 중복 호출을 막는 in-flight 가드)
    syncing: null,
    // 진행 중에 강제 동기화가 요청됐으면 끝난 뒤 한 번 더 맞춘다
    syncForce: false,
    // 지난 렌더의 피드 지문 — 같으면 DOM을 다시 그리지 않는다(깜박임·스크롤 튐 방지)
    renderKey: '',
    // 첨부 이미지: 항목 id → data URL (한 번만 받아 캐시)
    images: {},
    // 답변 이미지: 항목 id → data URL
    replyImages: {},
    imagePending: {},
    imageFailed: {},
    // true=Groq 포함, false=서버에 GROQ_API_KEY 없음, null=아직 모름(포함으로 본다)
    groqOn: null,
    // true=Qwen 포함(Groq 키 공유), false=GROQ_API_KEY 없음, null=아직 모름(포함으로 본다)
    qwenOn: null,
    // true=DeepSeek 포함(Token Harbor 키 있음), false=TOKEN_HARBOR_API_KEY 없음, null=아직 모름(포함으로 본다)
    tokenHarborOn: null,
    // /api/health 를 한 번이라도 성공적으로 읽었는지(못 읽었으면 피드 동기화 성공 때 다시 부른다)
    healthLoaded: false,
    // true=제미나이 포함, false=GEMINI_API_KEY 없음, null=아직 모름
    geminiOn: null,
    // true=Z.ai 포함, false=서버에 ZAI_API_KEY 없음, null=아직 모름(포함으로 본다)
    zaiOn: null,
    // 무료 '모두의 AI' 2사 — 익명 세션이라 늘 켜진다(키를 끄면 흐린 칩으로 보인다)
    adotOn: null,
    eeumOn: null,
    // ---- 기록 보기·정리 ----
    // all(최신순) · day(일별, 기본) · week(주별) · month(월별)
    view: 'day',
    // 보기별 접힘 상태: { day: { 'D:2026-12-13': true }, ... } — 없으면 오늘만 펼침
    collapsed: {},
    // ⭐ 중요 표시: threadKey → true (localStorage 에 저장)
    stars: {},
    starOnly: false,
    // 검색어(질문·답변 본문을 소문자로 비교)
    query: '',
    // 🗄️ 브라우저 보관함(서버 기록이 비었을 때 지난 대화 열어 보기)
    showArchive: false,
    archive: { items: [], savedAt: '' },
    // 🗂️ 삭제 내역(로컬 기록) — 서버 휴지통이 비어도 '언제 무엇을 지웠는지' 남긴다
    localDeletes: [],
    trash: [],
    trashLoaded: false,
    // 영구히 지운 삭제 내역 id (id → true) — 서버·브라우저 양쪽에서 가린다
    purged: {},
    // 📌 고정한 대화(threadKey → true) · 펌친 카드
    pins: {},
    pinOpen: {},
    // 🔔 새 답변 알림
    muteNotify: false,
    doneIds: {},
    notifyReady: false,
    titleNew: false,
    // 🎙️ 음성 입력
    listening: false,
    speechBase: '',
    speechFinal: '',
    // ✋ 회의 중간 개입 — 모달 대상 { meeting_id } · 전송 중 잠금
    interjectTarget: null,
    interjecting: false,
    // 🔍 도식 크게 보기 모달 열림
    diagramOpen: false,
    // 진행 중인 요청 표시(버튼 연타 방지)
    busy: {}
  };

  var el = {};

  // ------------------------------------------------------------ helpers
  function $(id) { return document.getElementById(id); }

  function configured() {
    return Boolean(RELAY_URL && GOOGLE_CLIENT_ID) &&
      RELAY_URL.indexOf('YOUR-') === -1 &&
      GOOGLE_CLIENT_ID.indexOf('YOUR-') === -1;
  }

  function toast(message, action) {
    if (!el.toast) return;
    el.toast.innerHTML = '';
    el.toast.appendChild(document.createTextNode(message));
    if (action && action.label) {
      var btn = node('button', 'toast-action', action.label);
      btn.type = 'button';
      btn.addEventListener('click', function () {
        el.toast.classList.add('hidden');
        if (typeof action.onClick === 'function') action.onClick();
      });
      el.toast.appendChild(btn);
    }
    el.toast.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.add('hidden'); }, action ? 6000 : 2600);
  }

  function speakerName(source) {
    return SPEAKERS[source] || '메타 뮤즈';
  }

  /** 지금 회의에 Groq이 들어오는지 (모르면 들어오는 것으로 본다) */
  function groqOn() {
    return state.groqOn !== false;
  }

  /** 지금 회의에 Qwen이 들어오는지 (Groq 키를 공유 · 모르면 들어오는 것으로 본다) */
  function qwenOn() {
    return state.qwenOn !== false;
  }

  /** 지금 DeepSeek(Token Harbor)이 들어오는지 (서버가 키 없음이라고 명시할 때만 빠지고, 모르면 들어오는 것으로 본다) */
  function tokenHarborOn() {
    return state.tokenHarborOn !== false;
  }

  /** 지금 회의에 Z.ai가 들어오는지 (모르면 들어오는 것으로 본다) */
  function zaiOn() {
    return state.zaiOn !== false;
  }

  /** 무료 2사 멤버가 지금 답할 수 있는 상태인지 (모르면 되는 것으로 본다) */
  function memberOn(name) {
    if (name === 'adot') return state.adotOn !== false;
    if (name === 'eeum') return state.eeumOn !== false;
    if (name === 'qwen') return qwenOn();
    if (name === 'token_harbor') return tokenHarborOn();
    return true;
  }

  /** 회의 참가자 이름을 서버와 같은 순서로 만든다(제미나이 · Groq · Z.ai · Qwen · DeepSeek · 무료 2사 · 뮤즈 · 피클) */
  function meetingMembersList() {
    var members = ['제미나이'];
    if (groqOn()) members.push('Groq');
    if (zaiOn()) members.push('Z.ai');
    if (qwenOn()) members.push('Qwen');
    if (tokenHarborOn()) members.push(AI_TARGET_NAMES.token_harbor);
    MODU_TARGETS.forEach(function (name) {
      if (memberOn(name)) members.push(AI_TARGET_NAMES[name]);
    });
    members.push('메타 뮤즈', '피클');
    return members;
  }

  function meetingMembers() {
    var members = meetingMembersList();
    return members.length + '자 토론 (' + members.join(' · ') + ')';
  }

  /** 1턴을 맡는 AI 이름 (서버도 Groq → Qwen → 제미나이 → Z.ai → DeepSeek → 에이닷올 → 이음큐브 순) */
  function firstSpeakerName() {
    if (groqOn()) return 'Groq';
    if (qwenOn()) return 'Qwen';
    if (state.geminiOn !== false) return '제미나이';
    if (zaiOn()) return 'Z.ai';
    if (tokenHarborOn()) return 'DeepSeek';
    if (memberOn('adot')) return '에이닷올';
    if (memberOn('eeum')) return '이음큐브';
    return '메타 뮤즈';
  }

  function agentClass(source) {
    return AGENTS[source] || 'muse';
  }

  function isMeeting(item) {
    return Number(item.max_turns || 1) >= 2;
  }

  /** "🤝 다자 자동 토론 3/4" 처럼 짧게 */
  function turnsText(item) {
    return (item.turn_index || 1) + '/' + (item.max_turns || 1);
  }

  /** "[자동 회의 1/4] 주제: ..." 머리말을 떼고 주제 원문만 남긴다. */
  function stripHeader(text) {
    return String(text || '')
      .replace(/^\[이전 대화 맥락\][\s\S]*?\n\n/, '')
      .replace(/^\[자동 회의\s*\d+\s*\/\s*\d+\]\s*주제\s*:\s*/, '')
      // 앱이 뒤에 붙인 지시문([출력 형태]·[실행 모드]·[역할 배정])은 화면에 보여 줄 필요가 없다
      .replace(/\n\s*\[(?:출력 형태|실행 모드|역할 배정[^\]]*)\][\s\S]*$/, '')
      .trim();
  }

  /** 검색 AI 답변에 섞여 오는 인용 표기([cite-1], [&#99;ite-2] 등)를 화면용으로 걷어낸다. */
  function stripCiteTags(text) {
    return String(text || '').replace(/\s*\\?\[(?:&#99;|cite)-\d+\]/gi, '');
  }

  /** 피드 항목의 답변에서 인용 표기를 걷어낸 사본을 돌려준다(원본 항목은 그대로). */
  function cleanFeedItem(item) {
    if (!item || typeof item !== 'object' || typeof item.reply !== 'string') return item;
    if (item.source === 'pickle') return item;  // 피클 답변은 원문 그대로(인용 표기 설명문 등)
    if (!/\\?\[(?:&#99;|cite)-\d+\]/i.test(item.reply)) return item;
    var copy = {};
    Object.keys(item).forEach(function (key) { copy[key] = item[key]; });
    copy.reply = stripCiteTags(item.reply);
    return copy;
  }

  function oneLine(text, limit) {
    var body = String(text || '').replace(/\s+/g, ' ').trim();
    return body.length > limit ? body.slice(0, limit) + '…' : body;
  }

  function formatNames(list) {
    return (list || []).map(function (name) { return FORMAT_NAMES[name] || name; }).join(' · ');
  }

  /** ISO 시각 → Asia/Seoul 달력 요소(기기 시간대와 무관). */
  function kst(iso) {
    var t = Date.parse(iso);
    if (!isFinite(t)) return null;
    var d = new Date(t + KST_OFFSET);
    return {
      t: t,
      y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
      h: d.getUTCHours(), min: d.getUTCMinutes(), dow: d.getUTCDay()
    };
  }

  /** 카톡처럼 '오후 9:12' — 서버 시각(ISO)을 서울 시간으로 읽는다. */
  function timeLabel(iso) {
    var p = kst(iso);
    if (!p) return '';
    var ampm = p.h < 12 ? '오전' : '오후';
    var hour = p.h % 12;
    if (hour === 0) hour = 12;
    return ampm + ' ' + hour + ':' + (p.min < 10 ? '0' + p.min : p.min);
  }

  // ------------------------------------------------ 일별 · 주별 · 월별 묶음
  function isoDay(p) { return p.y + '-' + two(p.m) + '-' + two(p.d); }

  function dayPeriod(p) {
    return { key: 'D:' + isoDay(p), label: isoDay(p) + ' (' + DOW_NAMES[p.dow] + ')', sub: '', date: isoDay(p) };
  }

  /** 그 주의 월요일(주별 묶음 기준) — KST 날짜를 UTC로 다룬다. */
  function weekStart(p) {
    var civil = Date.UTC(p.y, p.m - 1, p.d);
    var dow = new Date(civil).getUTCDay();
    return new Date(civil - ((dow + 6) % 7) * 86400000);
  }

  /** 주별 묶음 — '12월 2주차'처럼 그 달 기준 주차(1일이 속한 주가 1주차). */
  function weekPeriod(p) {
    var first = new Date(Date.UTC(p.y, p.m - 1, 1));
    var offset = (first.getUTCDay() + 6) % 7;
    var nth = Math.floor((p.d + offset - 1) / 7) + 1;
    var s = weekStart(p);
    var e = new Date(s.getTime() + 6 * 86400000);
    var sm = s.getUTCMonth() + 1;
    var em = e.getUTCMonth() + 1;
    return {
      key: 'W:' + p.y + '-' + two(p.m) + '-' + nth,
      label: p.m + '월 ' + nth + '주차',
      sub: two(sm) + '.' + two(s.getUTCDate()) + ' ~ ' + two(em) + '.' + two(e.getUTCDate())
    };
  }

  function monthPeriod(p) {
    return {
      key: 'M:' + p.y + '-' + two(p.m),
      label: p.y + '년 ' + p.m + '월',
      sub: ''
    };
  }

  function periodOf(p, mode) {
    if (mode === 'week') return weekPeriod(p);
    if (mode === 'month') return monthPeriod(p);
    return dayPeriod(p);
  }

  /** 지금이 속한 기간의 키 — '오늘·이번 주·이번 달'만 기본으로 펼친다. */
  function currentPeriodKey(mode) {
    var now = kst(new Date().toISOString());
    if (!now) return '';
    return periodOf(now, mode).key;
  }

  function isCurrentPeriod(period) {
    return period.key === currentPeriodKey(state.view);
  }

  /** 기간 묶음이 접혔는지 — 명시적으로 고른 적이 없으면 '오늘·이번 주·이번 달'만 펼친다. */
  function isCollapsed(period) {
    var map = state.collapsed[state.view] || {};
    if (map[period.key] !== undefined) return map[period.key];
    return !isCurrentPeriod(period);
  }

  function byCreated(a, b) {
    var x = String(a.created_at || '');
    var y = String(b.created_at || '');
    if (x === y) return 0;
    return x < y ? -1 : 1;
  }

  /** 말풍선 바깥 메타 — 시각 · 전송 상태 · 턴/모드 배지 */
  function metaLine(item, isMe, badge) {
    var meta = node('div', 'meta');
    var time = timeLabel(isMe ? (item && item.created_at) : (item && (item.replied_at || item.created_at)));
    if (isMe) {
      var status = item && item.interjection ? '개입됨'
        : (item && item.status === 'pending' ? '답변 대기'
        : (item && item.status === 'stopped' ? '중단됨' : '전송됨'));
      meta.appendChild(node('span', 'meta-state', status));
    }
    if (time) meta.appendChild(node('span', 'meta-time', time));
    if (badge) meta.appendChild(node('span', 'meta-badge', badge));
    return meta.childNodes.length ? meta : null;
  }

  // ------------------------------------------------------- rich rendering
  // 답변의 마크다운(굵게·목록·표)과 코드·SVG 블록을 카드로 그린다.
  // 모든 글자는 textContent 로 넣고, SVG는 화이트리스트로 지운 뒤 붙인다(XSS 방지).
  var INLINE_RE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;

  function appendInline(parent, text) {
    var rest = String(text || '');
    var last = 0;
    var match;
    INLINE_RE.lastIndex = 0;
    while ((match = INLINE_RE.exec(rest))) {
      if (match.index > last) {
        parent.appendChild(document.createTextNode(rest.slice(last, match.index)));
      }
      var token = match[0];
      if (token.slice(0, 2) === '**') {
        parent.appendChild(node('strong', '', token.slice(2, -2)));
      } else if (token.charAt(0) === '[') {
        var cut = token.indexOf('](');
        var link = node('a', 'rich-link', token.slice(1, cut));
        link.href = token.slice(cut + 2, -1);
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        parent.appendChild(link);
      } else {
        parent.appendChild(node('code', 'inline-code', token.slice(1, -1)));
      }
      last = match.index + token.length;
    }
    if (last < rest.length) parent.appendChild(document.createTextNode(rest.slice(last)));
  }

  function isTableSeparator(line) {
    return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(String(line || ''));
  }

  function splitTableRow(line) {
    return String(line || '').trim().replace(/^\|/, '').replace(/\|$/, '')
      .split('|').map(function (cell) { return cell.trim(); });
  }

  function buildTable(head, rows) {
    var wrap = node('div', 'table-scroll');
    wrap.setAttribute('role', 'region');
    wrap.setAttribute('aria-label', '표 · 옆으로 밀어 보기');
    var table = node('table', 'rich-table');
    var thead = node('thead');
    var headRow = node('tr');
    head.forEach(function (cell) {
      var th = node('th');
      appendInline(th, cell);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);
    if (rows.length) {
      var tbody = node('tbody');
      rows.forEach(function (row, rowIndex) {
        var tr = node('tr', rowIndex % 2 ? 'odd' : 'even');
        head.forEach(function (_, index) {
          var td = node('td');
          appendInline(td, row[index] || '');
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
    }
    wrap.appendChild(table);
    // 표가 화면보다 넓으면 '옆으로 밀어 보기' 힌트 그림자를 붙인다
    requestAnimationFrame(function () {
      if (wrap.isConnected && wrap.scrollWidth > wrap.clientWidth + 4) wrap.classList.add('scrollable');
    });
    return wrap;
  }

  // ---- 마크다운 이미지 (응답 안의 ![설명](주소) · data:image/... 도 허용) ----
  var MD_IMAGE_LINE_RE = /^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/;
  var MD_IMAGE_INLINE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

  function safeImageUrl(url) {
    var u = String(url || '').trim();
    if (/^https?:\/\//i.test(u)) return u;
    if (/^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(u)) return u;
    return '';
  }

  /** 답변 속 이미지 한 장 — 탭하면 라이트박스(확대·저장), 저장 버튼도 바로 붙인다. */
  function markdownImage(alt, url) {
    var src = safeImageUrl(url);
    if (!src) return null;
    var fig = node('figure', 'md-figure');
    var img = node('img', 'md-image');
    img.alt = alt || '이미지';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = src;
    img.addEventListener('click', function () { openLightbox(src, alt || '이미지'); });
    fig.appendChild(img);
    var save = node('button', 'md-save', '⬇️ 저장');
    save.type = 'button';
    save.title = '이 이미지 저장';
    save.setAttribute('aria-label', '이미지 저장');
    save.addEventListener('click', function (event) {
      event.stopPropagation();
      downloadMedia(src, alt || 'ai-office-image');
    });
    fig.appendChild(save);
    if (alt) fig.appendChild(node('figcaption', 'md-caption', alt));
    return fig;
  }

  function renderParagraph(container, text) {
    var rest = String(text || '');
    var last = 0;
    var found = false;
    var match;
    MD_IMAGE_INLINE_RE.lastIndex = 0;
    while ((match = MD_IMAGE_INLINE_RE.exec(rest))) {
      var fig = markdownImage(match[1], match[2]);
      if (!fig) continue;
      found = true;
      var before = rest.slice(last, match.index).trim();
      if (before) {
        var p = node('p', 'rich-p');
        appendInline(p, before);
        container.appendChild(p);
      }
      container.appendChild(fig);
      last = match.index + match[0].length;
    }
    if (!found) {
      var para = node('p', 'rich-p');
      appendInline(para, rest);
      container.appendChild(para);
      return;
    }
    var tail = rest.slice(last).trim();
    if (tail) {
      var p2 = node('p', 'rich-p');
      appendInline(p2, tail);
      container.appendChild(p2);
    }
  }

  function isListLine(line) {
    return /^\s*([-*•]|\d+[.)])\s+/.test(String(line || ''));
  }

  function renderTextBlocks(container, text) {
    var lines = String(text || '').split('\n');
    var i = 0;
    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i += 1; continue; }
      // 표: | 머리 | ... | 다음 줄이 |---|---|
      if (line.indexOf('|') > -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        var head = splitTableRow(line);
        var rows = [];
        i += 2;
        while (i < lines.length && lines[i].indexOf('|') > -1 && lines[i].trim()) {
          rows.push(splitTableRow(lines[i]));
          i += 1;
        }
        container.appendChild(buildTable(head, rows));
        continue;
      }
      // 이미지 한 줄: ![설명](주소)
      var imgMatch = line.match(MD_IMAGE_LINE_RE);
      if (imgMatch) {
        var fig = markdownImage(imgMatch[1], imgMatch[2]);
        if (fig) { container.appendChild(fig); i += 1; continue; }
      }
      // 구분선 --- / ***
      if (/^\s{0,3}([-*_])\s*\1\s*\1[\s\1]*$/.test(line)) {
        container.appendChild(node('hr', 'rich-hr'));
        i += 1;
        continue;
      }
      if (/^\s{0,3}#{1,6}\s+/.test(line)) {
        var heading = node('div', 'rich-h');
        appendInline(heading, line.replace(/^\s{0,3}#{1,6}\s+/, ''));
        container.appendChild(heading);
        i += 1;
        continue;
      }
      // 인용 > ...
      if (/^\s{0,3}>\s?/.test(line)) {
        var quoted = [];
        while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
          quoted.push(lines[i].replace(/^\s{0,3}>\s?/, ''));
          i += 1;
        }
        var quote = node('blockquote', 'rich-quote');
        appendInline(quote, quoted.join('\n'));
        container.appendChild(quote);
        continue;
      }
      // 목록 — 체크박스(- [ ] / - [x])도 지원
      if (isListLine(line)) {
        var ordered = /^\s*\d+[.)]\s+/.test(line);
        var list = node(ordered ? 'ol' : 'ul', 'rich-list');
        while (i < lines.length && isListLine(lines[i])) {
          var itemText = lines[i].replace(/^\s*([-*•]|\d+[.)])\s+/, '');
          var li = node('li');
          var checkMatch = itemText.match(/^\[([ xX])\]\s+(.*)$/);
          if (checkMatch) {
            var done = checkMatch[1].toLowerCase() === 'x';
            li.className = 'check' + (done ? ' done' : '');
            li.appendChild(node('span', 'check-box', done ? '✅' : '⬜'));
            appendInline(li, checkMatch[2]);
          } else {
            appendInline(li, itemText);
          }
          list.appendChild(li);
          i += 1;
        }
        container.appendChild(list);
        continue;
      }
      // 문단 — 빈 줄이나 다른 블록이 나올 때까지 모은다
      var para = [];
      while (
        i < lines.length && lines[i].trim() &&
        !(lines[i].indexOf('|') > -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) &&
        !MD_IMAGE_LINE_RE.test(lines[i]) &&
        !/^\s{0,3}([-*_])\s*\1\s*\1[\s\1]*$/.test(lines[i]) &&
        !/^\s{0,3}#{1,6}\s+/.test(lines[i]) &&
        !/^\s{0,3}>\s?/.test(lines[i]) &&
        !isListLine(lines[i])
      ) {
        para.push(lines[i].trim());
        i += 1;
      }
      if (!para.length) { i += 1; continue; }
      renderParagraph(container, para.join('\n'));
    }
  }

  /** ```언어 ... ``` 블록과 그 사이 텍스트를 나눈다(닫히지 않은 블록도 코드로 본다). */
  function splitFences(text) {
    var source = String(text || '');
    var blocks = [];
    var re = /```([A-Za-z0-9+#_.-]*)[ \t]*\r?\n([\s\S]*?)```/g;
    var last = 0;
    var match;
    while ((match = re.exec(source))) {
      if (match.index > last) blocks.push({ text: source.slice(last, match.index) });
      blocks.push({ lang: (match[1] || '').toLowerCase(), code: match[2].replace(/\n$/, '') });
      last = match.index + match[0].length;
    }
    var tail = source.slice(last);
    var open = tail.indexOf('```');
    if (open > -1) {
      if (open > 0) blocks.push({ text: tail.slice(0, open) });
      var head = tail.slice(open + 3).replace(/^[A-Za-z0-9+#_.-]*[ \t]*\r?\n?/, '');
      blocks.push({ lang: '', code: head });
    } else if (tail) {
      blocks.push({ text: tail });
    }
    return blocks;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var box = document.createElement('textarea');
      box.value = text;
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.appendChild(box);
      box.select();
      try {
        document.execCommand('copy');
        resolve();
      } catch (err) {
        reject(err);
      } finally {
        document.body.removeChild(box);
      }
    });
  }

  var SVG_TAGS = {
    svg: 1, g: 1, path: 1, rect: 1, circle: 1, ellipse: 1, line: 1, polyline: 1, polygon: 1,
    text: 1, tspan: 1, defs: 1, lineargradient: 1, radialgradient: 1, stop: 1, clippath: 1,
    use: 1, title: 1, desc: 1, marker: 1, symbol: 1, pattern: 1, mask: 1
  };
  var SVG_ATTR_RE = /^(d|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|cx|cy|r|rx|ry|x|y|x1|x2|y1|y2|width|height|viewBox|points|transform|opacity|fill-opacity|stroke-opacity|font-size|font-family|font-weight|text-anchor|dominant-baseline|offset|stop-color|stop-opacity|gradientUnits|id|class|dx|dy|textLength|preserveAspectRatio|marker-end|marker-start|clip-path|fill-rule)$/i;

  /** 답변 안의 SVG를 안전하게(script·이벤트·외부 링크 제거) 화면에 붙일 수 있게 만든다. */
  function safeSvg(markup) {
    if (!window.DOMParser) return null;
    var doc;
    try {
      doc = new DOMParser().parseFromString(String(markup || ''), 'image/svg+xml');
    } catch (err) {
      return null;
    }
    if (!doc || doc.getElementsByTagName('parsererror').length) return null;
    var root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg') return null;
    cleanSvgNode(root);
    var imported = document.importNode(root, true);
    if (!imported.getAttribute('viewBox') && !imported.getAttribute('height')) {
      imported.setAttribute('viewBox', '0 0 320 200');
    }
    imported.setAttribute('class', 'inline-svg');
    imported.removeAttribute('width');
    imported.removeAttribute('height');
    return imported;
  }

  function cleanSvgAttributes(element) {
    Array.prototype.slice.call(element.attributes || []).forEach(function (attr) {
      var name = String(attr.name || '');
      if (/^on/i.test(name) || name === 'style' || name === 'xmlns:xlink') {
        element.removeAttribute(name);
        return;
      }
      if (name === 'href' || name === 'xlink:href') {
        if (String(attr.value || '').trim().charAt(0) !== '#') element.removeAttribute(name);
        return;
      }
      if (!SVG_ATTR_RE.test(name) && name !== 'xmlns') element.removeAttribute(name);
    });
  }

  function cleanSvgNode(element) {
    cleanSvgAttributes(element);
    var children = Array.prototype.slice.call(element.children || []);
    children.forEach(function (child) {
      var tag = String(child.nodeName || '').toLowerCase();
      if (!SVG_TAGS[tag]) {
        if (child.parentNode) child.parentNode.removeChild(child);
        return;
      }
      cleanSvgNode(child);
    });
  }

  /** ```프롬프트 블록인지 — 프롬프트 출력 형태에서는 text/markdown 블록도 붙여넣기용으로 본다. */
  function isPromptBlock(lang, promptMode) {
    var name = String(lang || '').toLowerCase();
    if (name === 'prompt') return true;
    if (!promptMode) return false;
    return name === '' || name === 'text' || name === 'markdown' || name === 'md';
  }

  function codeCard(lang, code, promptMode) {
    var prompt = isPromptBlock(lang, promptMode);
    var card = node('div', 'code-card' + (prompt ? ' prompt-card' : ''));
    var head = node('div', 'code-head');
    head.appendChild(node('span', 'code-lang', prompt ? '💬 프롬프트 · 복사해 붙여넣으세요' : (lang || 'code')));
    var copy = node('button', 'copy-btn', '📋 복사');
    copy.type = 'button';
    copy.setAttribute('aria-label', prompt ? '프롬프트 복사' : '코드 복사');
    copy.addEventListener('click', function () {
      copyText(code).then(function () {
        copy.textContent = '✓ 복사됨';
        setTimeout(function () { copy.textContent = '📋 복사'; }, 1400);
      }).catch(function () { toast('복사하지 못했어요'); });
    });
    head.appendChild(copy);
    card.appendChild(head);

    var svg = null;
    if ((lang === 'svg' || /^\s*<svg[\s>]/i.test(code)) && lang !== 'html' && lang !== 'xml') {
      svg = safeSvg(code);
    }
    if (svg) {
      var preview = node('div', 'svg-preview');
      var vb = String(svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      var ratio = vb.length === 4 && vb[2] > 0 && vb[3] > 0 ? vb[2] / vb[3] : 0;
      if (ratio) {
        // 브라우저마다 flex 안 SVG 의 height:auto 비율 계산이 달라 아래 글씨가 잘리곤 한다.
        // padding-bottom 비율 상자 안에 SVG 를 꽉 채워 어떤 브라우저에서도 viewBox 그대로 보이게 한다.
        var frame = node('div', 'svg-frame');
        frame.style.paddingBottom = (Math.round(10000 / ratio) / 100) + '%';
        frame.style.setProperty('--ar', String(Math.round(ratio * 1000) / 1000));
        frame.appendChild(svg);
        preview.appendChild(frame);
      } else {
        preview.appendChild(svg);
      }
      card.appendChild(preview);
      var details = node('details', 'code-details');
      details.appendChild(node('summary', '', '코드 보기'));
      var svgPre = node('pre');
      svgPre.appendChild(node('code', '', code));
      details.appendChild(svgPre);
      card.appendChild(details);
      return card;
    }
    var pre = node('pre');
    pre.appendChild(node('code', '', code));
    card.appendChild(pre);
    return card;
  }

  // -------------------------------------------------- 🧭 Mermaid 도식
  // ```mermaid 코드 블록을 브라우저에서 실제 SVG 도식/플로우차트로 그린다.
  // mermaid.js 는 첫 도식이 나올 때만 CDN 에서 한 번 불러온다(오프라인·로드 실패 시 원본 코드 폴백).
  var mermaid = {
    script: null,
    ready: false,
    failed: false,
    seq: 0,
    cache: {},
    watching: false,
    queue: Promise.resolve()
  };

  /** AI가 쓴 Mermaid 노드 라벨을 안전하게 보정한다.
   *  - `A[다른 방(예: 공부방) 활용]` 처럼 라벨 안에 따옴표 없는 괄호·큰따옴표가 있으면 파싱이 깨진다
   *    → 그런 라벨만 골라 쌍따옴표로 감싼다 (`A["다른 방(예: 공부방) 활용"]`).
   *  - 엣지 라벨 `|속도(빠름)|`, 겹친 모양 `[[..]]`·`((..))`·`([..])`·`[(..)]`, `subgraph 방(1)` 도 같이 보정.
   *  - 문제 없는 라벨과 다른 도식(sequenceDiagram 등)은 그대로 둔다.
   *  - `<br/>`·`·`·`:`·`-` 는 mermaid 가 그대로 이해하므로 건드리지 않는다. */
  function quoteMermaidShapeLabel(line) {
    // subgraph 제목: subgraph 방(1) → subgraph "방(1)" (id[제목] 꼴이면 아래 노드 스캐너가 맡는다)
    var sub = line.match(/^(\s*subgraph\s+)(\S.*)$/);
    if (sub) {
      var title = sub[2].trim();
      var titleQuoted = title.length >= 2 && title.charAt(0) === '"' && title.charAt(title.length - 1) === '"';
      if (title.indexOf('[') < 0 && !titleQuoted && /[()"]/.test(title)) {
        return sub[1] + '"' + title.replace(/"/g, '#quot;') + '"';
      }
    }
    var out = '';
    var i = 0;
    var n = line.length;
    var inQuote = false;
    function isIdent(ch) { return /[A-Za-z0-9_\u00C0-\uFFFF]/.test(ch); }
    function wrap(text) { return '"' + text.trim().replace(/"/g, '#quot;') + '"'; }
    /** i(여는 기호 시작)에서 라벨 본문 [bodyStart, bodyEnd) 와 닫는 기호 끝(end)을 찾는다. 없으면 null. */
    function findLabel(i, open, close) {
      var bodyStart = i + open.length;
      if (open === '(' || open === '((' || open === '([' || open === '[(') {
        // 괄호 모양은 괄호 깊이로 맞는 닫힘을 찾는다 — 라벨 안의 (예: 공부방) 같은 괄호를 견딘다
        var parenStart = open === '[(' ? i + 1 : i;
        var depth = 0;
        var j = parenStart;
        while (j < n) {
          var c = line.charAt(j);
          if (c === '"') { var q = line.indexOf('"', j + 1); if (q < 0) return null; j = q + 1; continue; }
          if (c === '(') depth += 1;
          else if (c === ')') {
            depth -= 1;
            if (depth === 0) {
              if (close === ')]') { return line.charAt(j + 1) === ']' ? { bodyStart: bodyStart, bodyEnd: j, end: j + 2 } : null; }
              if (close === '])') { return line.charAt(j - 1) === ']' ? { bodyStart: bodyStart, bodyEnd: j - 1, end: j + 1 } : null; }
              if (close === '))') { return line.charAt(j - 1) === ')' ? { bodyStart: bodyStart, bodyEnd: j - 1, end: j + 1 } : null; }
              return { bodyStart: bodyStart, bodyEnd: j, end: j + 1 };
            }
          }
          j += 1;
        }
        return null;
      }
      var k = bodyStart;
      while (k < n) {
        var ch2 = line.charAt(k);
        if (ch2 === '"') { var q2 = line.indexOf('"', k + 1); if (q2 < 0) return null; k = q2 + 1; continue; }
        if (line.slice(k, k + close.length) === close) {
          return { bodyStart: bodyStart, bodyEnd: k, end: k + close.length };
        }
        k += 1;
      }
      return null;
    }
    while (i < n) {
      var ch = line.charAt(i);
      if (ch === '"') { inQuote = !inQuote; out += ch; i += 1; continue; }
      if (!inQuote && ch === '|') {
        // 엣지 라벨 |...| — 괄호·따옴표가 있으면 통째로 감싼다
        var bar = line.indexOf('|', i + 1);
        if (bar > i) {
          var edge = line.slice(i + 1, bar);
          var edgeTrim = edge.trim();
          var edgeQuoted = edgeTrim.length >= 2 && edgeTrim.charAt(0) === '"' && edgeTrim.charAt(edgeTrim.length - 1) === '"';
          out += (!edgeQuoted && edgeTrim && /[()"]/.test(edge)) ? '|' + wrap(edgeTrim) + '|' : line.slice(i, bar + 1);
          i = bar + 1;
          continue;
        }
      }
      if (!inQuote && (ch === '[' || ch === '(' || ch === '{') && i > 0 && isIdent(line.charAt(i - 1))) {
        var next = line.charAt(i + 1);
        // 모양 여는 기호/닫는 기호 결정 (겹친 모양 포함)
        var open = ch;
        var close = ch === '[' ? ']' : (ch === '(' ? ')' : '}');
        if (ch === '[' && next === '[') { open = '[['; close = ']]'; }
        else if (ch === '(' && next === '(') { open = '(('; close = '))'; }
        else if (ch === '{' && next === '{') { open = '{{'; close = '}}'; }
        else if (ch === '[' && next === '(') { open = '[('; close = ')]'; }
        else if (ch === '(' && next === '[') { open = '(['; close = '])'; }
        var span = findLabel(i, open, close);
        if (span) {
          var content = line.slice(span.bodyStart, span.bodyEnd);
          var trimmed = content.trim();
          var alreadyQuoted = trimmed.length >= 2 && trimmed.charAt(0) === '"' && trimmed.charAt(trimmed.length - 1) === '"';
          if (!alreadyQuoted && trimmed && /[()"]/.test(content)) {
            out += open + wrap(trimmed) + close;
          } else {
            out += line.slice(i, span.end);
          }
          i = span.end;
          continue;
        }
      }
      out += ch;
      i += 1;
    }
    return out;
  }

  function prepareMermaidCode(code) {
    var text = String(code || '');
    var firstLine = (text.split(/\r?\n/).find(function (line) { return line.trim() && line.trim().indexOf('%%') !== 0; }) || '').trim();
    // 순서도(flowchart/graph)만 라벨 보정 대상이다. 다른 도식은 원문 그대로.
    if (!/^(flowchart|graph)\b/i.test(firstLine)) return text;
    return text.split(/\r?\n/).map(function (line) {
      if (/^\s*(style|classDef|class|linkStyle|click|end|direction|accTitle|accDescr|%%)\b/.test(line)) return line;
      return quoteMermaidShapeLabel(line);
    }).join('\n');
  }

  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function mermaidConfig() {
    var dark = currentTheme() === 'dark';
    return {
      startOnLoad: false,
      securityLevel: 'strict',
      theme: dark ? 'dark' : 'default',
      fontFamily: MERMAID_FONT,
      flowchart: { curve: 'basis', htmlLabels: false, useMaxWidth: true },
      sequence: { useMaxWidth: true, mirrorActors: false },
      gantt: { useMaxWidth: true },
      themeVariables: dark
        ? { background: '#0f1a24', primaryColor: '#1e3a5f', primaryTextColor: '#e9f1f9', primaryBorderColor: '#5b7f9f', lineColor: '#8aa5be', secondaryColor: '#243447', tertiaryColor: '#16222e', fontSize: '13px' }
        : { background: '#ffffff', primaryColor: '#e8f1fb', primaryTextColor: '#12263a', primaryBorderColor: '#9db6cc', lineColor: '#4b6b8a', secondaryColor: '#f3f8fd', tertiaryColor: '#eef4fa', fontSize: '13px' }
    };
  }

  function initMermaid() {
    if (!window.mermaid || mermaid.ready) return;
    try {
      window.mermaid.initialize(mermaidConfig());
      mermaid.ready = true;
    } catch (err) { /* 초기화 실패는 렌더 실패로 이어진다 */ }
  }

  function loadMermaid() {
    if (window.mermaid) {
      initMermaid();
      return Promise.resolve(window.mermaid);
    }
    if (mermaid.script) return mermaid.script;
    mermaid.script = new Promise(function (resolve, reject) {
      // CDN 을 차례로 시도한다 (첫 CDN 이 막혀도 다음 CDN 으로)
      var index = 0;
      function attempt() {
        if (index >= MERMAID_CDNS.length) {
          mermaid.failed = true;
          mermaid.script = null;
          reject(new Error('mermaid load failed'));
          return;
        }
        var script = document.createElement('script');
        script.src = MERMAID_CDNS[index];
        index += 1;
        script.async = true;
        script.onload = function () {
          if (!window.mermaid) { attempt(); return; }
          initMermaid();
          resolve(window.mermaid);
        };
        script.onerror = function () {
          if (script.parentNode) script.parentNode.removeChild(script);
          attempt();
        };
        document.head.appendChild(script);
      }
      attempt();
    });
    if (!mermaid.watching && window.MutationObserver) {
      mermaid.watching = true;
      new MutationObserver(function () { repaintMermaid(); }).observe(document.documentElement, {
        attributes: true, attributeFilter: ['data-theme']
      });
    }
    return mermaid.script;
  }

  function repaintMermaid() {
    mermaid.cache = {};
    if (window.mermaid && mermaid.ready) {
      try { window.mermaid.initialize(mermaidConfig()); } catch (err) { /* ignore */ }
    }
    Array.prototype.forEach.call(document.querySelectorAll('.mermaid-body'), function (host) {
      if (!host._mermaidCode) return;
      host.classList.remove('ready');
      host.classList.remove('failed');
      host.innerHTML = '';
      host.appendChild(node('div', 'mermaid-loading', '🧭 도식을 다시 그리는 중…'));
      renderMermaidInto(host, host._mermaidCode);
    });
  }

  /** mermaid 코드 → SVG 문자열을 host 안에 그리고, 카드에 SVG 원문을 저장한다. */
  function renderMermaidInto(host, code) {
    if (!host) return;
    host._mermaidCode = code;
    var theme = currentTheme();
    var key = theme + '|' + code;
    if (mermaid.cache[key]) {
      host.innerHTML = mermaid.cache[key];
      host.classList.add('ready');
      host.classList.remove('failed');
      var cachedCard = host.closest ? host.closest('.mermaid-card') : null;
      if (cachedCard) cachedCard._mermaidSvg = mermaid.cache[key];
      return;
    }
    // mermaid.render 는 동시에 여러 번 부르면 서로 엉켜 실패한다 — 한 번에 하나씩 순서대로 그린다.
    var run = mermaid.queue.then(function () {
      return loadMermaid().then(function (api) {
        if (!api) throw new Error('mermaid missing');
        var id = 'mmd-' + Date.now().toString(36) + '-' + (++mermaid.seq);
        var prepared = prepareMermaidCode(code);
        function renderOnce(source) {
          return Promise.resolve(api.render(id, source)).then(function (out) {
            var svg = typeof out === 'string' ? out : (out && (out.svg || out.SVG)) || '';
            if (!svg) throw new Error('empty diagram');
            // mermaid 가 화면 밖에 잠깐 만든 임시 노드를 치운다
            var temp = document.getElementById('d' + id) || document.getElementById(id);
            if (temp && temp.parentNode && String(temp.tagName).toLowerCase() !== 'svg') temp.parentNode.removeChild(temp);
            return svg;
          });
        }
        return renderOnce(prepared).catch(function (err) {
          // 보정한 코드가 실패하면 원문으로 한 번 더 시도한다(정상 도식을 깨지 않게)
          if (prepared !== code) return renderOnce(code);
          throw err;
        }).then(function (svg) {
          if (!host.isConnected) return;
          if (currentTheme() !== theme) { renderMermaidInto(host, code); return; }
          mermaid.cache[key] = svg;
          host.innerHTML = svg;
          host.classList.add('ready');
          host.classList.remove('failed');
          var card = host.closest ? host.closest('.mermaid-card') : null;
          if (card) card._mermaidSvg = svg;
        });
      });
    });
    mermaid.queue = run.catch(function () {});
    run.catch(function () {
      // mermaid 가 실패하며 화면 밖에 남긴 오류 도식을 치운다
      Array.prototype.forEach.call(document.querySelectorAll('[id^="dmmd-"]'), function (stray) {
        if (!stray.closest || !stray.closest('.mermaid-body')) stray.parentNode && stray.parentNode.removeChild(stray);
      });
      if (!host.isConnected) return;
      host.classList.add('failed');
      host.classList.remove('ready');
    });
  }

  function downloadSvg(svgMarkup, name) {
    var svg = String(svgMarkup || '');
    if (!svg) { toast('아직 도식이 준비되지 않았어요'); return; }
    if (svg.indexOf('xmlns=') < 0) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    var ok = downloadFile((name || 'ai-office-diagram-' + stampName()) + '.svg', svg, 'image/svg+xml;charset=utf-8');
    toast(ok ? '⬇️ 도식을 SVG로 저장했어요' : '저장하지 못했어요 · 브라우저 다운로드를 확인해 주세요');
  }

  /** ```mermaid 블록 — 실제 SVG + 🔍 크게 보기 / ⬇️ SVG 저장 / 📋 복사, 실패 시 원본 코드 폴백. */
  function mermaidCard(code) {
    var card = node('div', 'code-card mermaid-card');
    card._mermaidCode = code;
    var head = node('div', 'code-head');
    head.appendChild(node('span', 'code-lang', '🧭 도식 · Mermaid'));
    var tools = node('div', 'code-tools');
    var zoom = node('button', 'copy-btn mermaid-zoom', '🔍 크게 보기');
    zoom.type = 'button';
    zoom.addEventListener('click', function () {
      if (!card._mermaidSvg) { toast('아직 도식이 준비되지 않았어요'); return; }
      openDiagramModal(card._mermaidSvg, card._mermaidCode || code);
    });
    var save = node('button', 'copy-btn mermaid-save', '⬇️ SVG 저장');
    save.type = 'button';
    save.addEventListener('click', function () { downloadSvg(card._mermaidSvg, ''); });
    var copy = node('button', 'copy-btn', '📋 복사');
    copy.type = 'button';
    copy.addEventListener('click', function () {
      copyText(code).then(function () {
        copy.textContent = '✓ 복사됨';
        setTimeout(function () { copy.textContent = '📋 복사'; }, 1400);
      }).catch(function () { toast('복사하지 못했어요'); });
    });
    tools.appendChild(zoom);
    tools.appendChild(save);
    tools.appendChild(copy);
    head.appendChild(tools);
    card.appendChild(head);

    var body = node('div', 'mermaid-body');
    body.title = '눌러서 도식을 크게 봅니다';
    body.appendChild(node('div', 'mermaid-loading', '🧭 도식을 그리는 중…'));
    var fallback = node('pre', 'mermaid-fallback');
    fallback.appendChild(node('code', '', code));
    body.appendChild(fallback);
    body.addEventListener('click', function () {
      if (card._mermaidSvg) openDiagramModal(card._mermaidSvg, card._mermaidCode || code);
    });
    card.appendChild(body);

    var details = node('details', 'code-details');
    details.appendChild(node('summary', '', '코드 보기'));
    var pre = node('pre');
    pre.appendChild(node('code', '', code));
    details.appendChild(pre);
    card.appendChild(details);

    renderMermaidInto(body, code);
    return card;
  }

  // -------------------------------------------------- 🔍 도식 크게 보기 모달
  function ensureDiagramModal() {
    if (el.diagramModal) return el.diagramModal;
    var modal = node('div', 'modal diagram-modal hidden');
    modal.id = 'diagram-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', '도식 크게 보기');
    var card = node('div', 'diagram-card');
    var head = node('div', 'modal-head');
    head.appendChild(node('strong', '', '🔍 도식 크게 보기'));
    head.appendChild(node('span', 'diagram-hint', '옆으로 밀어서 더 크게 볼 수 있어요'));
    var close = node('button', 'modal-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '닫기');
    close.addEventListener('click', closeDiagramModal);
    head.appendChild(close);
    card.appendChild(head);
    var stage = node('div', 'diagram-stage');
    card.appendChild(stage);
    var foot = node('div', 'modal-foot');
    var ghost = node('button', 'modal-ghost', '닫기');
    ghost.type = 'button';
    ghost.addEventListener('click', closeDiagramModal);
    var save = node('button', 'modal-primary', '⬇️ SVG 저장');
    save.type = 'button';
    save.addEventListener('click', function () { downloadSvg(modal._svg, ''); });
    foot.appendChild(ghost);
    foot.appendChild(save);
    card.appendChild(foot);
    modal.appendChild(card);
    modal.addEventListener('click', function (event) { if (event.target === modal) closeDiagramModal(); });
    document.body.appendChild(modal);
    el.diagramModal = modal;
    el.diagramStage = stage;
    return modal;
  }

  function openDiagramModal(svg, code) {
    var modal = ensureDiagramModal();
    modal._svg = svg;
    modal._code = code || '';
    el.diagramStage.innerHTML = svg;
    var nodeSvg = el.diagramStage.querySelector('svg');
    if (nodeSvg) {
      // mermaid 가 넣은 width/height/style 를 걷어 내고, 도식 원래 크기(또는 화면 폭)로 보여 준다
      nodeSvg.removeAttribute('width');
      nodeSvg.removeAttribute('height');
      nodeSvg.removeAttribute('style');
      var vb = String(nodeSvg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      var naturalW = vb.length === 4 && isFinite(vb[2]) && vb[2] > 0 ? vb[2] : 0;
      var avail = Math.max(200, el.diagramStage.clientWidth - 24);
      // 휴대폰에서는 도식 원래 크기의 1.8배로 키워 글자를 읽기 쉽게, 넓은 화면에서는 화면 폭에 맞춘다
      var zoom = avail < 600 ? 1.8 : 1.25;
      var target = Math.max(avail, Math.min(naturalW ? Math.round(naturalW * zoom) : avail, 2200));
      nodeSvg.style.width = target + 'px';
      nodeSvg.style.height = 'auto';
      nodeSvg.style.maxWidth = 'none';
    }
    modal.classList.remove('hidden');
    el.diagramStage.scrollLeft = 0;
    state.diagramOpen = true;
  }

  function closeDiagramModal() {
    if (!el.diagramModal) return;
    el.diagramModal.classList.add('hidden');
    if (el.diagramStage) el.diagramStage.innerHTML = '';
    state.diagramOpen = false;
  }

  /** 언어 표시가 없는 코드 블록이 실제 코드인지 — 아니면 그냥 글이다(AI 답변에서 원시 코드가 튀어나오지 않게). */
  function looksLikeCode(code) {
    var lines = String(code || '').split('\n').filter(function (line) { return line.trim(); });
    if (!lines.length) return false;
    var signals = 0;
    lines.forEach(function (line) {
      var s = line.trim();
      if (/^(def |class |import |from \w+ import|function |const |let |var |#include|package |public |async |await |return\b|SELECT |INSERT |CREATE |#!\/)/.test(s)) signals += 1;
      else if (/[;{}]$/.test(s) || s.indexOf('=>') > -1 || /\w+\([^)]*\)\s*[:{]$/.test(s)) signals += 1;
      else if (/<\/?[a-zA-Z][\w-]*[^>]*>$/.test(s)) signals += 1;
    });
    return signals >= 1 && signals >= Math.max(1, Math.floor(lines.length / 4));
  }

  /** 일반 답변에 섞여 들어온 코드 — 접어 둔 카드(눌러서 보기 · 복사). 원시 코드가 펼쳐지지 않는다. */
  function collapsedCodeCard(lang, code) {
    var lines = String(code || '').split('\n').length;
    var details = node('details', 'code-card code-collapsed');
    var summary = node('summary', 'code-summary');
    summary.appendChild(node('span', 'code-lang', '📎 ' + (lang ? lang + ' ' : '') + '코드 참고'));
    summary.appendChild(node('span', 'code-lines', lines + '줄 · 눌러서 보기'));
    details.appendChild(summary);
    var head = node('div', 'code-head');
    head.appendChild(node('span', 'code-lang', (lang || 'code') + ' · 접어 둔 코드'));
    var copy = node('button', 'copy-btn', '📋 복사');
    copy.type = 'button';
    copy.setAttribute('aria-label', '코드 복사');
    copy.addEventListener('click', function () {
      copyText(code).then(function () {
        copy.textContent = '✓ 복사됨';
        setTimeout(function () { copy.textContent = '📋 복사'; }, 1400);
      }).catch(function () { toast('복사하지 못했어요'); });
    });
    head.appendChild(copy);
    details.appendChild(head);
    var pre = node('pre');
    pre.appendChild(node('code', '', code));
    details.appendChild(pre);
    return details;
  }

  var PLAIN_FENCE_NAMES = { '': 1, text: 1, txt: 1, plain: 1, plaintext: 1, markdown: 1, md: 1 };

  function renderRich(container, text, formats) {
    var fmt = formats || [];
    var promptMode = fmt.indexOf('prompt') > -1;
    var codeAllowed = fmt.indexOf('code') > -1 || promptMode;
    var before = container.childNodes.length;
    splitFences(text).forEach(function (block) {
      if (block.code !== undefined) {
        var lang = String(block.lang || '').toLowerCase();
        if (lang === 'mermaid') {
          container.appendChild(mermaidCard(block.code));
        } else if (isPromptBlock(lang, promptMode)) {
          container.appendChild(codeCard(lang, block.code, promptMode));
        } else if (lang === 'svg' || /^\s*<svg[\s>]/i.test(block.code)) {
          container.appendChild(codeCard(lang, block.code, promptMode));
        } else if (PLAIN_FENCE_NAMES[lang] && !looksLikeCode(block.code)) {
          // ```markdown·```text 로 감싼 답변은 코드가 아니라 글이다 — 그대로 글·표로 그린다
          if (block.code && block.code.trim()) renderTextBlocks(container, block.code);
        } else if (codeAllowed) {
          container.appendChild(codeCard(lang, block.code, promptMode));
        } else {
          // 일반 대화에 섞인 원시 코드는 접어 둔다(핵심 답변은 앞뒤 글에서 그대로 보인다)
          container.appendChild(collapsedCodeCard(lang, block.code));
        }
      } else if (block.text && block.text.trim()) {
        renderTextBlocks(container, block.text);
      }
    });
    // 안전 가드: 무엇도 못 그렸으면 원문을 그대로 텍스트로 보여 준다(빈 말풍선 금지)
    if (container.childNodes.length === before && String(text || '').trim()) {
      container.appendChild(document.createTextNode(String(text)));
    }
  }



  // ------------------------------------------------------------ session
  function loadSession() {
    try {
      var raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.token) return null;
      if (parsed.exp && Date.now() > parsed.exp) {
        localStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      if (!localStorage.getItem(SESSION_KEY)) {
        localStorage.setItem(SESSION_KEY, raw);
      }
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function saveSession(payload) {
    var exp = payload.expires_at ? Date.parse(payload.expires_at) : Date.now() + 30 * 24 * 3600 * 1000;
    var session = { token: payload.session_token, email: payload.email || '', exp: exp };
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (err) { /* private mode */ }
    return session;
  }

  function clearSession() {
    state.token = '';
    state.email = '';
    state.items = [];
    state.images = {};
    state.imagePending = {};
    state.imageFailed = {};
    state.renderKey = '';
    try { localStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
    try { sessionStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    if (state.hiddenTimer) { clearInterval(state.hiddenTimer); state.hiddenTimer = null; }
  }

  // ---------------------------------------------------------------- api
  function api(path, options) {
    options = options || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    var init = { method: options.method || 'GET', headers: headers };
    if (options.body) init.body = JSON.stringify(options.body);
    // 서버가 잠든 사이(무료 인스턴스) 요청이 영영 매달리지 않게, 필요할 때만 시간 제한을 건다.
    var timer = 0;
    if (options.timeout) {
      var controller = (typeof AbortController === 'function') ? new AbortController() : null;
      if (controller) {
        init.signal = controller.signal;
        timer = setTimeout(function () { controller.abort(); }, options.timeout);
      }
    }
    return fetch(RELAY_URL + path, init).then(function (res) {
      if (timer) clearTimeout(timer);
      if (res.status === 401) {
        signOut('세션이 만료됐어요. 다시 로그인해 주세요.');
        var expired = new Error('unauthorized');
        expired.code = 'unauthorized';
        throw expired;
      }
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var detail = data && data.detail ? data.detail : 'HTTP ' + res.status;
          var error = new Error(typeof detail === 'string' ? detail : '요청이 거부됐어요');
          error.status = res.status;
          throw error;
        }
        return data;
      });
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  // -------------------------------------------------------------- login
  function showLogin(message) {
    el.app.classList.add('hidden');
    el.login.classList.remove('hidden');
    if (message) {
      el.loginError.textContent = message;
      el.loginError.classList.remove('hidden');
    } else {
      el.loginError.classList.add('hidden');
    }
    if (!configured()) {
      el.setupWarning.classList.remove('hidden');
      return;
    }
    el.setupWarning.classList.add('hidden');
    mountGoogleButton();
  }

  function mountGoogleButton() {
    var host = el.googleButton;
    if (!host || host.getAttribute('data-mounted') === '1') return;
    var attempts = 0;
    var timer = setInterval(function () {
      attempts += 1;
      if (window.google && window.google.accounts && window.google.accounts.id) {
        clearInterval(timer);
        try {
          window.google.accounts.id.initialize({
            client_id: GOOGLE_CLIENT_ID,
            callback: onCredential,
            auto_select: false,
            cancel_on_tap_outside: true
          });
          host.innerHTML = '';
          window.google.accounts.id.renderButton(host, {
            type: 'standard',
            theme: 'filled_black',
            size: 'large',
            shape: 'pill',
            text: 'signin_with',
            locale: 'ko',
            width: 280
          });
          host.setAttribute('data-mounted', '1');
        } catch (err) {
          showLogin('구글 로그인을 시작할 수 없어요: ' + err.message);
        }
      } else if (attempts > 40) {
        clearInterval(timer);
        showLogin('구글 로그인 스크립트를 불러오지 못했어요. 네트워크를 확인해 주세요.');
      }
    }, 250);
  }

  function onCredential(response) {
    if (!response || !response.credential) return;
    el.loginError.classList.add('hidden');
    api('/api/auth/google', { method: 'POST', body: { id_token: response.credential } })
      .then(function (data) {
        var session = saveSession(data);
        state.token = session.token;
        state.email = session.email;
        enterApp();
      })
      .catch(function (err) {
        showLogin(err.status === 403 ? '이 계정은 대시보드에 허용되지 않았어요.' : '로그인에 실패했어요: ' + err.message);
      });
  }

  function signOut(message) {
    clearSession();
    el.email.textContent = '';
    showLogin(message || '');
  }

  // ----------------------------------------------------------- app boot

  function enterApp() {
    el.login.classList.add('hidden');
    el.app.classList.remove('hidden');
    el.email.textContent = state.email;
    // 입력창이 펼쳐 있고 화면이 넓을 때만 커서를 둔다(모바일에서 키보드가 올라오지 않게)
    if (el.input && !state.composerCollapsed && window.innerWidth > 640) {
      el.input.focus({ preventScroll: true });
    }
    sync(true, true);
    loadHealth();
    loadTrash(true);
    restartPolling();
  }

  // /api/health 재시도 상태 — 진행 중 요청 · 예약된 타이머 · 남은 재시도 횟수
  var healthInFlight = null;
  var healthRetryTimer = null;
  var healthRetryIndex = 0;
  // 피드 동기화 성공으로 재시도를 한 번 살려 본 적이 있는지(영구 오류일 때 무한 반복 방지)
  var healthSyncRevived = false;

  function clearHealthRetry() {
    if (healthRetryTimer) { clearTimeout(healthRetryTimer); healthRetryTimer = null; }
  }

  /** health 실패 후 4초 → 8초 → 15초 간격으로 최대 3번 자동 재시도한다(이미 성공했으면 안 한다). */
  function scheduleHealthRetry() {
    if (state.healthLoaded || healthRetryTimer) return;
    if (healthRetryIndex >= HEALTH_RETRY_MS.length) return;
    var wait = HEALTH_RETRY_MS[healthRetryIndex];
    healthRetryIndex += 1;
    healthRetryTimer = setTimeout(function () {
      healthRetryTimer = null;
      loadHealth(true);
    }, wait);
  }

  /** /api/health로 키가 필요한 AI(제미나이·Groq·Qwen·DeepSeek·Z.ai)와 무료 2사의 준비 상태를 맞춘다. */
  function loadHealth(isRetry) {
    if (!RELAY_URL) return Promise.resolve(false);
    if (healthInFlight) return healthInFlight;
    if (isRetry !== true) {
      // 새로 부르는 경우(처음·수동 새로고침) — 예약된 재시도를 지우고 횟수를 되돌린다
      clearHealthRetry();
      healthRetryIndex = 0;
      healthSyncRevived = false;
    }
    healthInFlight = fetch(RELAY_URL + '/api/health')
      .then(function (res) {
        if (!res.ok) throw new Error('health HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || typeof data !== 'object') throw new Error('health 응답이 비어 있음');
        state.healthLoaded = true;
        clearHealthRetry();
        healthRetryIndex = 0;
        state.groqOn = Boolean(data.groq_configured);
        state.qwenOn = typeof data.qwen_configured === 'boolean'
          ? data.qwen_configured : Boolean(data.groq_configured);
        state.tokenHarborOn = Boolean(data.token_harbor_configured);
        state.zaiOn = Boolean(data.zai_configured);
        state.geminiOn = Boolean(data.gemini_configured);
        // 에이닷올·이음큐브는 무로그인 익명 세션이라 늘 켜진다.
        if (typeof data.adot_configured === 'boolean') state.adotOn = data.adot_configured;
        if (typeof data.eeum_configured === 'boolean') state.eeumOn = data.eeum_configured;
        dropUnavailableTargets();
        updateCompose();
        return true;
      })
      .catch(function () {
        /* 상태를 못 읽으면 지금 안내를 그대로 두고, 아직 성공 못 했으면 자동 재시도 */
        scheduleHealthRetry();
        return false;
      })
      .then(function (ok) {
        healthInFlight = null;
        return ok;
      });
    return healthInFlight;
  }

  /** 키가 없어 지금 답할 수 없는 AI는 고른 목록에서 조용히 뺀다. */
  function dropUnavailableTargets() {
    var ask = state.askTargets.filter(function (name) {
      return (MODU_TARGETS.indexOf(name) < 0 && name !== 'token_harbor') || memberOn(name);
    });
    if (ask.length) state.askTargets = ask;
    var many = state.compareTargets.filter(function (name) {
      return (MODU_TARGETS.indexOf(name) < 0 && name !== 'token_harbor') || memberOn(name);
    });
    if (many.length >= 2) state.compareTargets = many;
  }

  function restartPolling() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    if (state.hiddenTimer) { clearInterval(state.hiddenTimer); state.hiddenTimer = null; }
    // 탭이 화면에 없으면 느린 폴링만 남긴다(새 답변 알림은 계속 받는다)
    if (document.hidden || !state.token) return;
    state.timer = setInterval(function () { sync(true); }, POLL_MS);
  }


  // --------------------------------------------------------------- sync
  function two(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /** 마지막으로 피드를 받아 온 시각을 보여 준다(자동·수동 모두). */
  function markSynced() {
    if (!el.syncTime) return;
    var now = new Date();
    el.syncTime.textContent = '마지막 동기화 ' +
      two(now.getHours()) + ':' + two(now.getMinutes()) + ':' + two(now.getSeconds());
  }

  /** 새로고침 버튼의 로딩 상태(중복 클릭 방지) */
  function setRefreshing(on) {
    state.refreshing = on;
    if (!el.refreshBtn) return;
    el.refreshBtn.disabled = on;
    el.refreshBtn.classList.toggle('busy', on);
    el.refreshBtn.setAttribute('aria-busy', on ? 'true' : 'false');
    var label = el.refreshBtn.querySelector('.refresh-label');
    if (label) label.textContent = on ? '불러오는 중' : '새로고침';
  }

  /** 사용자가 직접 누르는 새로고침 — 피드와 준비 상태(/api/health)를 다시 읽는다. */
  function manualRefresh() {
    if (state.refreshing || !state.token) return;
    setRefreshing(true);
    state.imageFailed = {};  // 일시적으로 못 받은 썸네일도 다시 시도한다
    Promise.all([sync(true, true), loadHealth()])
      .then(function (results) {
        if (results[0] === false) {
          toast('새로고침하지 못했어요. 네트워크를 확인하고 다시 눌러 주세요.');
          return;
        }
        toast('새로고침했어요 · ' + el.syncTime.textContent.replace('마지막 동기화 ', ''));
      })
      .catch(function () {
        toast('새로고침에 실패했어요. 잠시 뒤 다시 눌러 주세요.');
      })
      .then(function () { setRefreshing(false); });
  }

  /** 3초 폴링 피드 한도 — 지금 설정했거나 보고 있는 회의의 턴 수만큼은 다 받는다(200~500). */
  function feedLimit() {
    var limit = 200;
    if (state.meetingTurns) limit = Math.max(limit, state.meetingTurns + 10);
    (state.items || []).forEach(function (item) {
      var max = Number(item && item.max_turns) || 0;
      if (max >= 2) limit = Math.max(limit, max + 10);
    });
    return Math.min(500, limit);
  }

  function sync(quiet, force) {
    if (!state.token) return Promise.resolve(false);
    // 이전 feed 요청이 아직 응답 대기 중이면 새로 쏘지 않는다(3초 폴링 안전장치)
    if (state.syncing) {
      if (force) state.syncForce = true;  // 끝난 뒤 한 번 더 맞춘다
      return state.syncing;
    }
    state.syncing = api('/api/muse-chat/feed?limit=' + feedLimit())
      .then(function (data) {
        state.items = (Array.isArray(data.items) ? data.items : []).map(cleanFeedItem);
        // 받은 대화는 브라우저 보관함에도 쌓아 둔다(서버 재배포로 비어도 지난 기록 보존)
        mergeArchive(state.items);
        // 3초 폴링에서 새로 완료된 답변을 찾아 진동·소리·탭 제목으로 알린다
        noteFreshReplies(state.items);
        var key = feedKey();
        // 내용이 그대로면 다시 그리지 않는다(포커스·스크롤·첨부 미리보기가 튀지 않게)
        if (force || key !== state.renderKey) {
          state.renderKey = key;
          render();
        }
        markSynced();
        // 콜드 스타트로 health 를 못 읽었으면, 피드가 성공한 지금 한 번 더 살려 본다
        if (!state.healthLoaded && !healthInFlight && !healthRetryTimer && !healthSyncRevived) {
          healthSyncRevived = true;
          healthRetryIndex = 0;
          loadHealth(true);
        }
        loadBubbleImages();
        // 대화가 이미 있으면 처음 한 번은 입력창을 접어 준다(전에는 펼쳐진 채로 열렸다)
        if (!state.autoCollapsed && state.composerPref === null && state.items.length) {
          state.autoCollapsed = true;
          setComposer(true, { persist: false });
        }
        return true;
      })
      .catch(function (err) {
        if (err.code === 'unauthorized') return false;
        if (!quiet) toast('동기화 실패: ' + err.message);
        return false;
      })
      .then(function (result) {
        state.syncing = null;
        if (state.syncForce) {
          state.syncForce = false;
          return sync(true, true);
        }
        return result;
      });
    return state.syncing;
  }

  /** 피드 지문 — 항목이 하나라도 바뀌면 달라진다. */
  function feedKey() {
    try {
      return JSON.stringify(state.items);
    } catch (err) {
      return String(Date.now());
    }
  }

  // ------------------------------------------- 🔔 새 답변 알림(진동·소리·탭 제목)
  function baseTitle() {
    return 'AI 비서실 · 피클 · 메타 뮤즈 · 제미나이 · Groq · Qwen · DeepSeek · Z.ai';
  }

  function readNotifyMute() {
    try { return localStorage.getItem(NOTIFY_KEY) === '1'; } catch (err) { return false; }
  }

  function saveNotifyMute() {
    try { localStorage.setItem(NOTIFY_KEY, state.muteNotify ? '1' : '0'); } catch (err) { /* ignore */ }
  }

  function paintNotify() {
    if (!el.notifyBtn) return;
    var on = !state.muteNotify;
    el.notifyBtn.textContent = on ? '🔔' : '🔕';
    el.notifyBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.notifyBtn.title = on ? '새 답변 알림 소리 켜짐 · 눌러서 끄기' : '새 답변 알림 소리 꺼짐 · 눌러서 켜기';
    el.notifyBtn.classList.toggle('off', !on);
  }

  function toggleNotify() {
    state.muteNotify = !state.muteNotify;
    saveNotifyMute();
    paintNotify();
    toast(state.muteNotify ? '🔕 알림 소리를 꿈어요' : '🔔 알림 소리를 켰어요');
  }

  /** 새로 '완료'된 답변을 찾는다 — 회의·묶음이 아직 진행 중이면 그 턴은 조용히 넘긴다. */
  function noteFreshReplies(items) {
    var fresh = [];
    var seen = {};
    items.forEach(function (item) {
      if (!item || !item.id) return;
      seen[item.id] = true;
      if (item.status === 'done' && item.reply) {
        if (!state.doneIds[item.id] && state.notifyReady) fresh.push(item);
        state.doneIds[item.id] = true;
      }
    });
    // 피드에서 밀려난 항목은 기억에서 빼 둔다
    Object.keys(state.doneIds).forEach(function (id) { if (!seen[id]) delete state.doneIds[id]; });
    if (state.notifyReady && fresh.length) {
      var pendingKeys = {};
      items.forEach(function (item) {
        if (item && item.status === 'pending') pendingKeys[threadKey(item)] = true;
      });
      fresh = fresh.filter(function (item) { return !pendingKeys[threadKey(item)]; });
      if (fresh.length) notifyReplies(fresh);
    }
    state.notifyReady = true;
  }

  function notifyReplies(fresh) {
    var first = fresh[0] || {};
    var who = first.meeting_id ? '회의 완료' : (first.source ? speakerName(first.source) + ' 답변' : '새 답변');
    // ① 진동
    try { if (navigator.vibrate) navigator.vibrate(120); } catch (err) { /* ignore */ }
    // ② 소리 (끔 수 있음)
    playDing();
    // ③ 화면 밖에 있으면 탭 제목으로도 알린다(돌아오면 원래 제목으로)
    if (document.hidden) applyNewReplyTitle();
    toast('🔔 ' + who + ' 도착' + (fresh.length > 1 ? ' · ' + fresh.length + '건' : ''));
  }

  function applyNewReplyTitle() {
    document.title = '[새 답변] AI 비서실';
    state.titleNew = true;
  }

  function clearNewReplyTitle() {
    if (!state.titleNew) return;
    document.title = baseTitle();
    state.titleNew = false;
  }

  var audioCtx = null;
  /** 부드러운 딩동 — 첫 소리는 사용자 제스처 뒤에만 울리므로 실패는 조용히 넘긴다. */
  function playDing() {
    if (state.muteNotify) return;
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended' && audioCtx.resume) audioCtx.resume();
      var now = audioCtx.currentTime + 0.02;
      [880, 1174.7].forEach(function (freq, index) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        var at = now + index * 0.15;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.085, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(at);
        osc.stop(at + 0.36);
      });
    } catch (err) { /* ignore */ }
  }

  // ------------------------------------------------------------- render
  function node(tag, className, text) {
    var created = document.createElement(tag);
    if (className) created.className = className;
    if (text !== undefined && text !== null) created.textContent = text;
    return created;
  }

  /** 📋 답변 원문 복사 — https·localhost 가 아니어도 되도록 execCommand 로 한 번 더 시도한다. */
  function copyText(text) {
    var value = String(text || '');
    if (!value) return Promise.reject(new Error('empty'));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(value).catch(function () { return legacyCopy(value); });
    }
    return legacyCopy(value);
  }

  function legacyCopy(value) {
    return new Promise(function (resolve, reject) {
      var area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      var ok = false;
      try {
        area.select();
        area.setSelectionRange(0, value.length);
        ok = document.execCommand('copy');
      } catch (err) { ok = false; }
      document.body.removeChild(area);
      if (ok) resolve();
      else reject(new Error('copy failed'));
    });
  }

  /** 📋 복사 버튼 — 답변 말풍선·카드 머리에 붙는다. */
  function copyButton(text) {
    var btn = node('button', 'copy-btn', '📋');
    btn.type = 'button';
    btn.title = '이 답변 복사';
    btn.setAttribute('aria-label', '답변 복사');
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      copyText(text)
        .then(function () { toast('복사했어요'); })
        .catch(function () { toast('복사하지 못했어요 · 길게 눌러 선택해 주세요'); });
    });
    return btn;
  }

  /** ⬇️ 이 답변 하나를 마크다운(.md) 문서로 저장 — AI 말풍선·비교 카드마다 하나씩. */
  function replyMarkdown(item, who) {
    var name = who || speakerName(item && item.source);
    var lines = [];
    lines.push('# ' + name + ' 답변');
    lines.push('');
    var topic = item && (item.topic || item.message || '');
    if (topic) lines.push('- 주제: ' + oneLine(stripHeader(topic), 120));
    if (item && isMeeting(item)) lines.push('- 회의: ' + turnsText(item) + ' (' + (item.respondent || name) + ')' + (item.mode === 'execute' ? ' · ⚡ 실행까지' : ''));
    var when = item && (item.replied_at || item.created_at);
    if (when) {
      var p = kst(when);
      if (p) lines.push('- 시각: ' + isoDay(p) + ' ' + timeLabel(when) + ' (KST)');
    }
    if (item && item.origin === 'user' && item.message) {
      lines.push('');
      lines.push('## 질문');
      lines.push('');
      lines.push(stripHeader(item.message));
    }
    lines.push('');
    lines.push('## 답변');
    lines.push('');
    lines.push(String((item && item.reply) || ''));
    return lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }

  function docButton(item, who) {
    var btn = node('button', 'copy-btn doc-btn', '⬇️');
    btn.type = 'button';
    btn.title = '이 답변을 마크다운(.md) 문서로 저장';
    btn.setAttribute('aria-label', '답변 문서(.md) 저장');
    btn.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      var name = who || speakerName(item && item.source);
      var safe = String(name).replace(/[\\/:*?"<>|\s]+/g, '-');
      var ok = downloadFile(
        'ai-office-' + safe + '-' + stampName() + '.md',
        replyMarkdown(item, name),
        'text/markdown;charset=utf-8'
      );
      toast(ok ? '📄 ' + name + ' 답변을 .md 문서로 저장했어요' : '저장하지 못했어요 · 브라우저 다운로드를 확인해 주세요');
    });
    return btn;
  }

  /** 말풍선 한 개 — 내 것은 오른쪽 노란 말풍선, AI 것은 왼쪽 흰 말풍선(아바타·이름 포함) */
  function bubbleRow(kind, text, badge, speaker, item, rich, formats) {
    var isMe = kind.indexOf('me') === 0;
    var row = node('div', 'row ' + kind);
    var bubble = node('div', 'bubble');
    if (item && item.has_image) bubble.appendChild(bubbleImage(item, 'user'));
    if (item && item.has_reply_image) bubble.appendChild(bubbleImage(item, 'reply'));
    if (text) {
      if (rich) {
        bubble.classList.add('rich');
        renderRich(bubble, text, formats);
      } else {
        bubble.appendChild(document.createTextNode(text));
      }
    }
    var line = node('div', 'bubble-line');
    line.appendChild(bubble);

    if (isMe) {
      // 카톡처럼 시각·상태는 말풍선 바깥 왼쪽에 둔다
      var mine = metaLine(item, true, badge);
      if (mine) row.appendChild(mine);
      row.appendChild(line);
      return row;
    }

    var name = speaker || '메타 뮤즈';
    row.appendChild(node('div', 'avatar', name.charAt(0)));
    var main = node('div', 'row-main');
    var head = node('div', 'speaker-row');
    head.appendChild(node('span', 'speaker', name));
    if (text) {
      head.appendChild(copyButton(text));
      if (item && item.reply) head.appendChild(docButton(item, name));
    }
    main.appendChild(head);
    var theirs = metaLine(item, false, badge);
    if (theirs) line.appendChild(theirs);
    main.appendChild(line);
    row.appendChild(main);
    return row;
  }

  /** 말풍선 속 첨부 이미지 — 눌리면 크게 보기(라이트박스). kind: 'user'|'reply' */
  function bubbleImage(item, kind) {
    var type = kind === 'reply' ? 'reply' : 'user';
    var cache = imageCache(type);
    var img = node('img', 'bubble-image' + (cache[item.id] ? '' : ' loading'));
    img.alt = type === 'reply' ? '답변 이미지' : '첨부 이미지';
    img.setAttribute('data-image-id', item.id);
    img.setAttribute('data-image-kind', type);
    img.src = cache[item.id] || TRANSPARENT_PIXEL;
    img.addEventListener('click', function () {
      var caption = type === 'reply' ? '답변 이미지' : '첨부 이미지';
      if (cache[item.id]) {
        openLightbox(cache[item.id], caption);
        return;
      }
      ensureImage(item.id, type, function (url) { openLightbox(url, caption); });
    });
    return img;
  }

  function imageCache(kind) {
    return kind === 'reply' ? state.replyImages : state.images;
  }

  function imageKey(id, kind) {
    return (kind === 'reply' ? 'reply:' : 'user:') + id;
  }

  /** 항목의 이미지를 한 번만 받아 캐시하고, 화면에 그려진 img 를 군데군데 채운다. */
  function ensureImage(id, kind, done) {
    if (!id) return;
    var type = kind === 'reply' ? 'reply' : 'user';
    var cache = imageCache(type);
    var key = imageKey(id, type);
    if (cache[id]) {
      if (done) done(cache[id]);
      return;
    }
    if (state.imagePending[key] || state.imageFailed[key]) return;
    state.imagePending[key] = true;
    var path = type === 'reply' ? '/api/muse-chat/reply-image/' : '/api/muse-chat/image/';
    fetch(RELAY_URL + path + encodeURIComponent(id), {
      headers: state.token ? { Authorization: 'Bearer ' + state.token } : {}
    })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var url = data && (data.reply_image_data_url || data.image_data_url) ?
          (data.reply_image_data_url || data.image_data_url) : '';
        if (!url) throw new Error('no image');
        cache[id] = url;
        delete state.imagePending[key];
        paintBubbleImage(id, type, url);
        if (done) done(url);
      })
      .catch(function () {
        delete state.imagePending[key];
        state.imageFailed[key] = true;
      });
  }

  function paintBubbleImage(id, kind, url) {
    var selector = '[data-image-id="' + id + '"][data-image-kind="' + (kind === 'reply' ? 'reply' : 'user') + '"]';
    Array.prototype.forEach.call(document.querySelectorAll(selector), function (img) {
      img.classList.remove('loading');
      img.src = url;
    });
  }

  /** 이번 피드에 있는 첨부·답변 이미지 중 아직 안 받은 것만 받는다. */
  function loadBubbleImages() {
    state.items.forEach(function (item) {
      if (!item) return;
      if (item.has_image) ensureImage(item.id, 'user');
      if (item.has_reply_image) ensureImage(item.id, 'reply');
    });
  }

  function openLightbox(url, caption) {
    if (!el.lightbox || !url) return;
    el.lightboxImg.src = url;
    el.lightbox._url = url;
    el.lightbox._caption = caption || '';
    if (el.lightboxCaption) el.lightboxCaption.textContent = caption || '';
    el.lightbox.classList.remove('hidden');
  }

  function closeLightbox() {
    if (!el.lightbox) return;
    el.lightbox.classList.add('hidden');
    el.lightboxImg.removeAttribute('src');
  }

  /** 이미지 파일 확장자 추정 — data URL mime 또는 주소 끝에서. */
  function fileExtFromUrl(url) {
    var m = String(url || '').match(/^data:image\/(png|jpe?g|gif|webp)/i);
    if (m) return m[1].toLowerCase().replace('jpeg', 'jpg');
    var n = String(url || '').split(/[?#]/)[0].match(/\.(png|jpe?g|gif|webp|svg)$/i);
    return n ? n[1].toLowerCase().replace('jpeg', 'jpg') : 'png';
  }

  /** 이미지 저장 — data URL 은 blob 으로 바로, 외부 주소는 fetch→blob(안 되면 새 탭). */
  function downloadMedia(url, name) {
    if (!url) return;
    var safe = String(name || 'ai-office-image').replace(/[\\/:*?"<>|\s]+/g, '-').slice(0, 40) || 'image';
    var filename = safe + '-' + stampName() + '.' + fileExtFromUrl(url);
    if (/^data:/i.test(url)) {
      try {
        var parts = url.split(',');
        var mime = (parts[0].match(/data:([^;]+)/) || [])[1] || 'image/png';
        var bin = atob(parts[1] || '');
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        downloadBlob(filename, new Blob([bytes], { type: mime }));
        toast('⬇️ 이미지를 저장했어요');
        return;
      } catch (err) { /* 아래 fetch 경로로 */ }
    }
    fetch(url, { mode: 'cors' })
      .then(function (res) {
        if (!res.ok) throw new Error('fetch failed');
        return res.blob();
      })
      .then(function (blob) {
        downloadBlob(filename, blob);
        toast('⬇️ 이미지를 저장했어요');
      })
      .catch(function () {
        try { window.open(url, '_blank', 'noopener'); } catch (err) { /* ignore */ }
        toast('새 탭에서 이미지를 길게 눌러 저장해 주세요');
      });
  }

  // ------------------------------------------------------ 상태 배지 · 중단
  function badgeLine(text, extraClass) {
    return node('div', 'badge-line' + (extraClass ? ' ' + extraClass : ''), text);
  }

  /** 대기 중 안내 + 그 자리에서 바로 '넘기기'(이번 주자만 건너뛰기) */
  function statusLine(text, item) {
    var line = node('div', 'status-line');
    line.appendChild(node('span', 'dot'));
    line.appendChild(node('span', 'status-text', text));
    var target = stopTargetFor(item);
    if (target) {
      line.appendChild(skipButton(target, '⏭️ 넘기기'));
      // 회의·묶음이 아닌 단건 대기는 여기서도 바로 끝낼 수 있다
      if (!item.group_id && !item.meeting_id) line.appendChild(endButton(target, '⏹️ 끝내기'));
    }
    return line;
  }

  /** 이 항목을 다룰 때 서버에 보낼 대상 — 회의 > 묶음 > 항목 순. */
  function stopTargetFor(item) {
    if (!item) return null;
    if (item.meeting_id) return { meeting_id: item.meeting_id };
    if (item.group_id) return { group_id: item.group_id };
    if (item.id) return { item_id: item.id };
    return null;
  }

  /** ⏭️ 이 비서 넘기기 — 지금 답을 기다리는 주자만 건너뛰고 다음 주자로 넘어간다(회의는 계속). */
  function skipButton(target, label) {
    var button = node('button', 'stop-btn skip', label || '⏭️ 넘기기');
    button.type = 'button';
    button.title = '이 비서 넘기기 — 지금 답을 기다리는 주자만 건너뛰고 바로 다음 주자로 넘어갑니다(회의는 계속돼요)';
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      runAction('/api/muse-chat/skip', target, 'skip');
    });
    return button;
  }

  /** ✋ 중간 개입 — 회의를 끝내지 않고 지금 바로 방향을 지시한다. */
  function interjectButton(item, label) {
    var button = node('button', 'stop-btn interject', label || '✋ 중간 개입');
    button.type = 'button';
    button.title = '회의를 끝내지 않고 중간에 방향을 지시합니다 — 다음 답변부터 모든 AI가 이 지시를 최우선으로 따릅니다';
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      openInterject(item);
    });
    return button;
  }

  function openInterject(item) {
    if (!item || !el.interjectModal) return;
    var meetingId = item.meeting_id || null;
    if (!meetingId) { toast('진행 중인 회의에서만 중간 개입을 쓸 수 있어요'); return; }
    state.interjectTarget = { meeting_id: meetingId };
    if (el.interjectContext) {
      el.interjectContext.innerHTML = '';
      var topic = oneLine(stripHeader(item.topic || item.message || ''), 70);
      el.interjectContext.appendChild(node('span', 'ic-topic', '🤝 ' + (topic || '진행 중인 회의')));
      var meta = [];
      if (isMeeting(item)) meta.push(turnsText(item) + '턴');
      meta.push('지금 ' + speakerName(item.source) + ' 답하는 중');
      el.interjectContext.appendChild(node('span', 'ic-meta', meta.join(' · ')));
    }
    if (el.interjectInput) el.interjectInput.value = '';
    el.interjectModal.classList.remove('hidden');
    setTimeout(function () {
      if (el.interjectInput && window.innerWidth > 640) {
        try { el.interjectInput.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      }
    }, 30);
  }

  function closeInterject() {
    if (!el.interjectModal) return;
    el.interjectModal.classList.add('hidden');
    state.interjectTarget = null;
  }

  function submitInterject() {
    if (!state.interjectTarget) return;
    var message = String((el.interjectInput && el.interjectInput.value) || '').trim();
    if (!message) { toast('끼어들 지시 내용을 적어 주세요'); return; }
    if (state.interjecting) return;
    state.interjecting = true;
    if (el.interjectSend) { el.interjectSend.disabled = true; el.interjectSend.textContent = '보내는 중…'; }
    api('/api/muse-chat/interject', {
      method: 'POST',
      body: { meeting_id: state.interjectTarget.meeting_id, message: message },
      timeout: ACTION_TIMEOUT_MS
    })
      .then(function () {
        closeInterject();
        state.forceBottom = true;
        toast('✋ 중간 개입을 보냈어요 · 다음 답변부터 최우선으로 반영돼요');
        return sync(true, true);
      })
      .catch(function (err) {
        if (err && err.code === 'unauthorized') return;
        if (err && err.status === 409) toast('이미 끝난 회의예요');
        else if (err && err.status === 404) toast('이미 끝난 대화예요');
        else toast('개입하지 못했어요: ' + (err && err.message ? err.message : '잠시 뒤 다시 눌러 주세요'));
      })
      .then(function () {
        state.interjecting = false;
        if (el.interjectSend) { el.interjectSend.disabled = false; el.interjectSend.textContent = '✋ 지금 개입하기'; }
      });
  }

  /** ⏹️ 회의 끝내기 — 이 회의를 여기서 끝낸다(이미 받은 답변은 남는다). */
  function endButton(target, label) {
    var button = node('button', 'stop-btn end', label || '⏹️ 회의 끝내기');
    button.type = 'button';
    button.title = '지금 진행 중인 대기를 즉시 끝냅니다. 이미 받은 답변은 그대로 남아요';
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      runAction('/api/muse-chat/stop', target, 'end');
    });
    return button;
  }

  var ACTION_TIMEOUT_MS = 12000;

  /**
   * 진행 중인 대화에 서버 명령을 보낸다(건너뛰기 · 회의 끝내기).
   * - 이미 끝난 대화(404/409)는 오류가 아니라 "이미 끝난 대화예요"로 알린다.
   * - 서버가 잠들었거나 응답이 없으면 한 번 더 시도하고, 그래도 안 되면 짧게 안내한다.
   * - 명령이 성공하면 피드를 다시 맞춰 다음 주자를 바로 그리고, 1.2초 뒤 한 번 더 맞춘다.
   */
  /** 서버 응답을 받자마자 화면에서도 대기 항목을 즉시 정리해 상단 바가 바로 사라지게 한다. */
  function applyLocalResolve(target, status) {
    if (!target) return;
    var stamp = new Date().toISOString();
    state.items.forEach(function (item) {
      if (!item || item.status !== 'pending') return;
      var hit = target.meeting_id ? item.meeting_id === target.meeting_id
        : (target.group_id ? item.group_id === target.group_id : item.id === target.item_id);
      if (!hit) return;
      item.status = status;
      if (status === 'skipped') { item.skipped = true; item.skipped_at = stamp; }
      else { item.stopped = true; item.stopped_at = stamp; }
    });
  }

  function runAction(path, target, kind) {
    if (!target || state.stopping) return;
    state.stopping = true;
    setStopping(true);
    var tries = 0;
    function attempt() {
      tries += 1;
      return api(path, { method: 'POST', body: target, timeout: ACTION_TIMEOUT_MS })
        .catch(function (err) {
          if (err && (err.status === 404 || err.status === 409 || err.status === 422)) {
            return { ok: true, count: 0, benign: true };  // 이미 끝난 대화
          }
          if (tries < 2) return attempt();
          throw err;
        });
    }
    return attempt()
      .then(function (data) {
        // 넘기기·끝내기가 서버에서 처리되면 다음 동기화를 기다리지 않고 화면의 대기 항목을
        // 바로 정리한다 — 상단 진행 바(#live-bar)가 그 자리에서 즉시 사라진다.
        if (data && data.ok && data.count) {
          applyLocalResolve(target, kind === 'skip' ? 'skipped' : 'stopped');
          state.renderKey = feedKey();
          render();
        }
        toast(actionToast(kind, data));
        state.imageFailed = {};
        return sync(true, true);
      })
      .catch(function (err) {
        if (err && err.code === 'unauthorized') return;
        toast(kind === 'skip'
          ? "넘기지 못했어요. 잠시 뒤 한 번 더 눌러 주세요."
          : "회의를 끝내지 못했어요. 잠시 뒤 다시 눌러 주세요.");
      })
      .then(function () {
        state.stopping = false;
        setStopping(false);
        setTimeout(function () { sync(true); }, 1200);  // 다음 주자 반영
      });
  }

  function actionToast(kind, data) {
    var count = data && typeof data.count === 'number' ? data.count : 0;
    if (kind === 'end') {
      if (!count) return '이미 끝난 대화예요';
      if (data && data.meeting_id) return '회의를 끝냈어요 · ' + count + '건';
      return '진행 중인 대기를 끝냈어요 · ' + count + '건';
    }
    if (!count) return '이미 끝난 대화예요';
    if (data && data.next) return '이 비서를 넘겼어요 · 다음 주자로 넘어갑니다';
    return data && data.meeting_finished ? '이 비서를 넘겼어요 · 회의 마무리' : '건너뛰었어요';
  }

  function setStopping(on) {
    Array.prototype.forEach.call(document.querySelectorAll('.stop-btn'), function (btn) {
      btn.disabled = on;
      btn.classList.toggle('busy', on);
    });
  }

  // ------------------------------------------------------------- 피드
  /** 사용자 말풍선 옆 짧은 칩 — 무슨 방식이었는지 */
  function modeChipText(item) {
    if (isMeeting(item)) {
      return (item.mode === 'execute' ? '⚡ 실행까지' : '💬 토론만') + ' ' + turnsText(item);
    }
    return '';
  }

  /** 같은 요청으로 묶인 여러 AI의 결과(각자 비교 · 함께 지시)를 흰 말풍선 하나에 나란히 보여 준다. */
  function buildGroup(items, winner) {
    var first = items[0] || {};
    var compare = first.group_kind === 'compare';
    var pendingCount = items.filter(function (it) { return it.status === 'pending'; }).length;
    var stoppedCount = items.filter(function (it) { return it.status === 'stopped'; }).length;
    var skippedCount = items.filter(function (it) { return it.status === 'skipped'; }).length;

    var row = node('div', 'row agent group-row');
    row.appendChild(node('div', 'avatar', compare ? '⚔️' : '🎯'));
    var main = node('div', 'row-main');
    main.appendChild(node('div', 'speaker',
      (compare ? '각자 답변 비교' : 'AI에게 함께 질문') + ' · ' + items.length + '개 AI'));

    var line = node('div', 'bubble-line');
    var bubble = node('div', 'bubble rich group-bubble');

    var head = node('div', 'group-head');
    var topicRow = node('div', 'group-topic-row');
    topicRow.appendChild(node('span', 'group-topic', oneLine(stripCompareHeader(first.topic || first.message || ''), 60)));
    var stateClass = pendingCount ? 'wait'
      : (stoppedCount === items.length ? 'stopped'
        : (skippedCount === items.length ? 'skipped' : 'done'));
    var partialLabel = [];
    if (skippedCount) partialLabel.push(skippedCount + '건 건너뜀');
    if (stoppedCount) partialLabel.push(stoppedCount + '건 중단');
    var stateLabel = pendingCount ? pendingCount + '개 답변 대기'
      : (stoppedCount === items.length ? '중단됨'
        : (skippedCount === items.length ? '건너뜀'
          : (partialLabel.length ? '완료 · ' + partialLabel.join(' · ') : '모두 완료')));
    var stateChip = node('span', 'group-state-summary ' + stateClass, stateLabel);
    topicRow.appendChild(stateChip);
    if (pendingCount) {
      var groupTarget = stopTargetFor(first);
      topicRow.appendChild(skipButton(groupTarget, '⏭️ 넘기기'));
      // 남은 대기를 한 번에 정리 — 외부 AI(뮤즈·피클)가 응답하지 않아도 사용자가 바로 끝낼 수 있다
      topicRow.appendChild(endButton(groupTarget, '⏹️ 전체 끝내기'));
    }
    head.appendChild(topicRow);
    bubble.appendChild(head);

    var grid = node('div', 'group-grid');
    items.forEach(function (item) {
      var isWinner = Boolean(winner && winner.source && winner.source === item.source);
      var card = node('div', 'group-card ' + agentClass(item.source) + (isWinner ? ' winner' : ''));
      var nameRow = node('div', 'group-name-row');
      nameRow.appendChild(node('span', 'group-name', speakerName(item.source)));
      if (isWinner) nameRow.appendChild(node('span', 'winner-badge', '🏆 1등 안'));
      var state = item.status === 'done' ? 'done'
        : (item.status === 'stopped' ? 'stopped' : (item.status === 'skipped' ? 'skipped' : 'wait'));
      var stateText = state === 'done' ? '✓ 완료'
        : (state === 'stopped' ? '⏹ 중단됨' : (state === 'skipped' ? '⏭ 건너뜀' : '⏳ 대기 중'));
      nameRow.appendChild(node('span', 'group-state ' + state, stateText));
      if (item.reply) {
        nameRow.appendChild(copyButton(item.reply));
        nameRow.appendChild(docButton(item, speakerName(item.source)));
      }
      card.appendChild(nameRow);
      if (item.reply) {
        var body = node('div', 'group-body');
        renderRich(body, item.reply, item.output_formats);
        card.appendChild(body);
      } else if (state === 'stopped') {
        card.appendChild(node('div', 'group-wait stopped', '사용자에 의해 중단됨'));
      } else if (state === 'skipped') {
        card.appendChild(node('div', 'group-wait skipped', '이번 주자 건너뜀'));
      } else {
        card.appendChild(node('div', 'group-wait', '답변을 기다려요…'));
      }
      if (item.has_image) card.appendChild(bubbleImage(item, 'user'));
      if (item.has_reply_image) card.appendChild(bubbleImage(item, 'reply'));
      grid.appendChild(card);
    });
    bubble.appendChild(grid);

    line.appendChild(bubble);
    var meta = metaLine(first, false, compare ? '⚔️ 비교' : '🎯 함께');
    if (meta) line.appendChild(meta);
    main.appendChild(line);
    row.appendChild(main);
    return row;
  }

  function stripCompareHeader(text) {
    return String(text || '')
      .replace(/^\[이전 대화 맥락\][\s\S]*?\n\n/, '')
      .replace(/^\[각자 비교\]\s*주제\s*:\s*/, '')
      .replace(/^\[자동 회의\s*\d+\s*\/\s*\d+\]\s*주제\s*:\s*/, '')
      .split('\n')[0]
      .trim();
  }

  /** AI 말풍선 옆에 붙는 턴·정리 배지 */
  function agentChip(item) {
    if (!item || !isMeeting(item)) return '';
    var turn = Number(item.turn_index) || 0;
    var max = Number(item.max_turns) || 0;
    if (item.source === 'pickle' && max && turn >= max) {
      return item.mode === 'execute' ? '⚡ 실행 모드' : '🧾 정리';
    }
    return max ? '🤝 ' + turn + '/' + max : '🤝 토론';
  }

  function buildItem(item, winner) {
    var frag = document.createDocumentFragment();
    var meeting = isMeeting(item);

    if (item.origin === 'user') {
      var isInterject = Boolean(item.interjection);
      frag.appendChild(bubbleRow(
        'me' + (isInterject ? ' interjection' : ''),
        stripHeader(item.message),
        isInterject ? '✋ 중간 개입' : modeChipText(item),
        '', item
      ));
    }

    if (item.reply) {
      var isWinner = Boolean(winner && winner.source && winner.source === item.source);
      var badge = agentChip(item);
      if (isWinner) badge = (badge ? badge + ' ' : '') + '🏆 1등 안';
      frag.appendChild(bubbleRow(
        'agent ' + agentClass(item.source) + (isWinner ? ' winner' : ''), item.reply, badge,
        speakerName(item.source), item, true, item.output_formats
      ));
    }

    if (item.status === 'stopped') {
      frag.appendChild(badgeLine(
        '⏹️ 사용자에 의해 중단됨' + (meeting ? ' · ' + turnsText(item) : ''), 'stopped'
      ));
    } else if (item.status === 'skipped') {
      frag.appendChild(badgeLine(
        meeting ? '⏭️ 이번 주자 건너뜀 · ' + turnsText(item) : '⏭️ 사용자가 건너뛰었습니다', 'skipped'
      ));
    } else if (item.status === 'pending') {
      frag.appendChild(statusLine(
        (meeting && item.origin !== 'user' ? '이어서 답하는 중 · ' : '답변을 기다려요 · ') +
        speakerName(item.source) + (meeting ? ' (' + turnsText(item) + ')' : ''),
        item
      ));
    }
    return frag;
  }

  /** 지금 진행 중(대기)인 대화 묶음 — 회의·묶음·단건 순으로 묶고, 가장 최근 것부터 보인다. */
  function liveEntries() {
    var entries = [];
    var byKey = {};
    state.items.forEach(function (item) {
      if (item.status !== 'pending') return;
      var key = item.meeting_id ? 'm:' + item.meeting_id
        : (item.group_id ? 'g:' + item.group_id : 'i:' + item.id);
      if (!byKey[key]) {
        byKey[key] = { key: key, items: [], target: stopTargetFor(item), at: item.created_at || '' };
        entries.push(byKey[key]);
      }
      byKey[key].items.push(item);
      if (String(item.created_at || '') > byKey[key].at) byKey[key].at = item.created_at || '';
    });
    entries.sort(function (a, b) {
      if (a.at === b.at) return 0;
      return a.at < b.at ? 1 : -1;
    });
    return entries;
  }

  /** 스크롤 위치와 무관하게 항상 보이는 진행 컨트롤 바.
   *  회의: 주제 · 턴 진행률(3/8) · 지금 답하는 AI · [⏭️ 넘기기][✋ 중간 개입][⏹️ 끝내기] */
  function liveMeetingRow(first, entry) {
    var row = node('div', 'live-row live-meeting');
    var main = node('div', 'live-main');
    var titleLine = node('div', 'live-title-line');
    titleLine.appendChild(node('span', 'live-badge', '🤝 다자 자동 토론'));
    titleLine.appendChild(node('span', 'live-topic', oneLine(stripHeader(first.topic || first.message || ''), 60) || '회의 진행 중'));
    main.appendChild(titleLine);

    var turn = Number(first.turn_index) || 1;
    var max = Number(first.max_turns) || 1;
    var statusLine = node('div', 'live-status-line');
    statusLine.appendChild(node('span', 'live-dot'));
    var status = node('span', 'live-text');
    status.appendChild(node('strong', 'live-who', speakerName(first.source)));
    status.appendChild(document.createTextNode(' 답하는 중…'));
    statusLine.appendChild(status);
    statusLine.appendChild(node('span', 'live-turn', turn + '/' + max + '턴'));
    main.appendChild(statusLine);

    var bar = node('div', 'live-progress');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', '회의 진행률');
    bar.setAttribute('aria-valuemin', '1');
    bar.setAttribute('aria-valuemax', String(max));
    bar.setAttribute('aria-valuenow', String(turn));
    var fill = node('span', 'live-progress-fill');
    fill.style.width = Math.max(4, Math.min(100, Math.round((turn / Math.max(1, max)) * 100))) + '%';
    bar.appendChild(fill);
    main.appendChild(bar);
    row.appendChild(main);

    var actions = node('div', 'live-actions');
    actions.appendChild(skipButton(entry.target, '⏭️ 넘기기'));
    actions.appendChild(interjectButton(first, '✋ 중간 개입'));
    actions.appendChild(endButton(entry.target, '⏹️ 끝내기'));
    row.appendChild(actions);
    return row;
  }

  function liveSimpleRow(first, entry) {
    var row = node('div', 'live-row live-simple');
    var main = node('div', 'live-main');
    var statusLine = node('div', 'live-status-line');
    statusLine.appendChild(node('span', 'live-dot'));
    var icon = '💬';
    var text = speakerName(first.source) + ' 답변 대기';
    if (first.group_id) {
      icon = first.group_kind === 'compare' ? '⚔️' : '🎯';
      text = (first.group_kind === 'compare' ? '각자 답변 비교' : 'AI에게 함께 질문') +
        ' · ' + entry.items.length + '개 AI 답변 대기';
      if (first.topic) text = oneLine(stripHeader(first.topic), 26) + ' · ' + text;
    }
    statusLine.appendChild(node('span', 'live-text', icon + ' ' + text));
    main.appendChild(statusLine);
    row.appendChild(main);
    var actions = node('div', 'live-actions');
    actions.appendChild(skipButton(entry.target, '⏭️ 넘기기'));
    // 단건·함께 질문·각자 비교에도 '끝내기'를 둔다 — 대기 중인 항목을 한 번에 정리
    actions.appendChild(endButton(entry.target, first.group_id ? '⏹️ 전체 끝내기' : '⏹️ 끝내기'));
    row.appendChild(actions);
    return row;
  }

  function renderLiveBar() {
    if (!el.liveBar) return;
    var entries = liveEntries();
    el.liveBar.innerHTML = '';
    el.liveBar.classList.toggle('hidden', !entries.length);
    if (!entries.length) return;
    var shown = entries.slice(0, 2);
    el.liveBar.classList.toggle('single', entries.length === 1);
    shown.forEach(function (entry) {
      var first = entry.items[0];
      if (first.meeting_id) el.liveBar.appendChild(liveMeetingRow(first, entry));
      else el.liveBar.appendChild(liveSimpleRow(first, entry));
    });
    if (entries.length > shown.length) {
      el.liveBar.appendChild(node('div', 'live-more', '그 밖에 ' + (entries.length - shown.length) + '건 더 진행 중이에요'));
    }
  }

  // ------------------------------------------- 질문(스레드) 묶음 · 검색 · ⭐
  /** 한 질문에 딸린 기록을 하나로 묶는 키 — 회의 한 판, 비교·함께 질문 한 묶음, 또는 한 질문. */
  function threadKey(item) {
    if (item.meeting_id) return 'm:' + item.meeting_id;
    if (item.group_id) return 'g:' + item.group_id;
    return 'i:' + item.id;
  }

  function buildThreads(items) {
    var order = [];
    var byKey = {};
    items.forEach(function (item) {
      var key = threadKey(item);
      if (!byKey[key]) {
        byKey[key] = { key: key, items: [], meeting: false, group: false, kind: 'single' };
        order.push(byKey[key]);
      }
      byKey[key].items.push(item);
    });
    order.forEach(function (thread) {
      thread.items.sort(byCreated);
      thread.first = thread.items[0];
      thread.at = thread.first ? thread.first.created_at : '';
      thread.meeting = Boolean(thread.first && thread.first.meeting_id);
      thread.group = Boolean(thread.first && thread.first.group_id);
      thread.kind = thread.meeting ? 'meeting' : (thread.group ? 'group' : 'single');
    });
    order.sort(function (a, b) {
      var x = String(a.at || '');
      var y = String(b.at || '');
      if (x === y) return 0;
      return x < y ? -1 : 1;
    });
    return order;
  }

  function threadMatches(thread, needle) {
    return thread.items.some(function (item) {
      return [item.message, item.reply, item.topic].some(function (value) {
        return value && String(value).toLowerCase().indexOf(needle) > -1;
      });
    });
  }

  /** 브라우저 보관함에만 있는 항목(서버 기록이 재배포로 비었을 때 열어 본다) */
  function archiveOnlyItems() {
    var live = {};
    state.items.forEach(function (item) { live[item.id] = true; });
    return state.archive.items.filter(function (item) { return item && item.id && !live[item.id]; });
  }

  function visibleThreads() {
    var source = state.showArchive ? archiveOnlyItems() : state.items;
    var threads = buildThreads(source);
    var needle = state.query.trim().toLowerCase();
    if (needle) threads = threads.filter(function (thread) { return threadMatches(thread, needle); });
    if (state.starOnly) threads = threads.filter(function (thread) { return Boolean(state.stars[thread.key]); });
    return threads;
  }

  function countItems(threads) {
    var total = 0;
    threads.forEach(function (thread) { total += thread.items.length; });
    return total;
  }

  function threadTitle(thread) {
    if (thread.kind === 'meeting') {
      var turns = thread.first && thread.first.max_turns ? ' ' + thread.first.max_turns + '턴' : '';
      return '🤝 자동 토론' + turns;
    }
    if (thread.kind === 'group') {
      return thread.first && thread.first.group_kind === 'compare' ? '⚔️ 각자 비교' : '🎯 함께 질문';
    }
    return '💬 ' + speakerName(thread.first ? thread.first.source : '');
  }

  function previewOf(thread) {
    var first = thread && thread.first;
    if (!first) return '';
    return oneLine(stripHeader(first.topic || first.message || ''), 60);
  }

  function threadSelector(thread) {
    var id = String(thread.key || '').slice(2);
    if (thread.kind === 'meeting') return { meeting_id: id };
    if (thread.kind === 'group') return { group_id: id };
    return { item_id: id };
  }

  function shortStamp(iso) {
    var p = kst(iso);
    if (!p) return '';
    return two(p.m) + '-' + two(p.d) + ' ' + two(p.h) + ':' + two(p.min);
  }

  // ------------------------------------------------------ 🎭 역할 배정
  function rolePreset(id) {
    for (var i = 0; i < ROLE_PRESETS.length; i += 1) {
      if (ROLE_PRESETS[i].id === id) return ROLE_PRESETS[i];
    }
    return ROLE_PRESETS[0];
  }

  function paintRoles() {
    var preset = rolePreset(state.rolePreset);
    if (el.roleHelp) el.roleHelp.textContent = preset.help;
    if (!el.rolePills) return;
    Array.prototype.forEach.call(el.rolePills.querySelectorAll('[data-role]'), function (btn) {
      var on = btn.getAttribute('data-role') === preset.id;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setRole(id) {
    if (ROLE_IDS.indexOf(id) < 0) return;
    state.rolePreset = id;
    saveSettings();
    paintRoles();
    updateComposeSummary();
  }

  // ------------------------------------------------- 💬 자주 쓰는 질문 칩
  // v2: 기본 칩까지 포함한 '전체 목록'을 저장한다 — 모든 칩을 수정·삭제·추가할 수 있고
  // '↺ 기본'으로 언제든 기본 3개로 되돌린다. 예전 v1(내 칩만 저장)은 자동으로 옮겨 담는다.
  function quickChipValid(chip) {
    return Boolean(chip && chip.id && chip.label && chip.text);
  }

  function cloneDefaultChips() {
    return QUICK_DEFAULTS.map(function (chip) {
      return { id: chip.id, label: chip.label, text: chip.text };
    });
  }

  function normalizeQuickChip(chip) {
    return {
      id: String(chip.id),
      label: String(chip.label).slice(0, 24),
      text: String(chip.text).slice(0, 200)
    };
  }

  function readQuickChips() {
    try {
      var raw = localStorage.getItem(QUICK_KEY_V2);
      if (raw !== null) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter(quickChipValid).slice(0, 24).map(normalizeQuickChip);
      }
      // 예전 버전: 기본 3개 + v1에 저장된 내 칩
      var list = cloneDefaultChips();
      var legacy = JSON.parse(localStorage.getItem(QUICK_KEY) || '[]');
      if (Array.isArray(legacy)) {
        legacy.filter(quickChipValid).forEach(function (chip) {
          if (!list.some(function (own) { return own.id === chip.id; })) list.push(normalizeQuickChip(chip));
        });
      }
      return list.slice(0, 24);
    } catch (err) {
      return cloneDefaultChips();
    }
  }

  function saveQuickChips() {
    try { localStorage.setItem(QUICK_KEY_V2, JSON.stringify(state.quickChips.slice(0, 24))); } catch (err) { /* ignore */ }
  }

  function isDefaultChip(chip) {
    return QUICK_DEFAULTS.some(function (own) { return own.id === chip.id; });
  }

  function newQuickChipId() {
    return 'c' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
  }

  function renderQuickChips() {
    if (!el.quickChips) return;
    el.quickChips.innerHTML = '';
    if (!state.quickChips.length) {
      el.quickChips.appendChild(node('span', 'quick-empty', '칩이 없어요 · ＋ 새 칩 또는 ↺ 기본'));
    }
    state.quickChips.forEach(function (chip) {
      var classes = ['quick-chip'];
      if (!isDefaultChip(chip)) classes.push('custom');
      if (state.quickEditing) classes.push('editing');
      var wrap = node('span', classes.join(' '));
      var btn = node('button', 'quick-chip-btn', chip.label);
      btn.type = 'button';
      btn.title = state.quickEditing ? '눌러서 이 칩을 수정합니다' : chip.text;
      btn.setAttribute('aria-label', state.quickEditing ? chip.label + ' 칩 수정' : chip.label + ' — 입력창 채우기');
      btn.addEventListener('click', function () {
        if (state.quickEditing) openQuickEdit(chip);
        else applyQuickChip(chip);
      });
      wrap.appendChild(btn);
      if (state.quickEditing) {
        var edit = node('button', 'quick-chip-edit', '✏️');
        edit.type = 'button';
        edit.title = '이 칩 수정';
        edit.setAttribute('aria-label', chip.label + ' 칩 수정');
        edit.addEventListener('click', function (event) { event.stopPropagation(); openQuickEdit(chip); });
        wrap.appendChild(edit);
        var del = node('button', 'quick-chip-del', '✕');
        del.type = 'button';
        del.title = '이 칩 삭제';
        del.setAttribute('aria-label', chip.label + ' 칩 삭제');
        del.addEventListener('click', function (event) {
          event.stopPropagation();
          state.quickChips = state.quickChips.filter(function (own) { return own.id !== chip.id; });
          if (state.quickEditId === chip.id) closeQuickForm();
          saveQuickChips();
          renderQuickChips();
          toast('‘' + chip.label + '’ 칩을 삭제했어요 · ↺ 기본으로 되돌릴 수 있어요');
        });
        wrap.appendChild(del);
      }
      el.quickChips.appendChild(wrap);
    });
    var add = node('button', 'quick-chip-add', '＋ 새 칩');
    add.type = 'button';
    add.title = '자주 쓰는 질문을 칩으로 추가';
    add.addEventListener('click', function () { openQuickAdd(); });
    el.quickChips.appendChild(add);
  }

  /** 칩을 누르면 입력창을 펼치고 내용을 채운다(바로 고쳐 보낼 수 있게). */
  function applyQuickChip(chip) {
    if (!el.input) return;
    el.input.value = chip.text;
    setComposer(false, { focus: false });
    try {
      el.input.focus({ preventScroll: true });
      el.input.setSelectionRange(el.input.value.length, el.input.value.length);
      revealInCompose(el.input.closest('.input-row') || el.input);
    } catch (err) { /* ignore */ }
  }

  function setQuickEditing(on) {
    state.quickEditing = Boolean(on);
    if (!state.quickEditing) closeQuickForm();
    if (el.quickEdit) {
      el.quickEdit.classList.toggle('active', state.quickEditing);
      el.quickEdit.setAttribute('aria-pressed', state.quickEditing ? 'true' : 'false');
      el.quickEdit.textContent = state.quickEditing ? '✓ 완료' : '✏️ 편집';
    }
    if (el.quickReset) el.quickReset.classList.toggle('hidden', !state.quickEditing);
    if (el.quickRow) el.quickRow.classList.toggle('editing', state.quickEditing);
    renderQuickChips();
    if (state.quickEditing) toast('✏️ 편집 모드 · 칩을 눌러 수정하거나 ✕로 삭제하세요');
  }

  /** 질문 시트(.compose-card) 안에서 요소가 하단 고정 입력창에 가리지 않게 보이도록 스크롤한다. */
  function revealInCompose(target) {
    var card = $('compose-card');
    if (!card || !target) return;
    var row = card.querySelector('.input-row');
    var sticky = row ? row.offsetHeight + 16 : 96;
    var top = target.offsetTop || 0;
    var parent = target.offsetParent;
    while (parent && parent !== card) {
      top += parent.offsetTop || 0;
      parent = parent.offsetParent;
    }
    var want = top + target.offsetHeight + sticky - card.clientHeight;
    var current = card.scrollTop;
    if (want > current || top - 14 < current) {
      var next = Math.max(0, want);
      if (card.scrollTo) card.scrollTo({ top: next, behavior: 'smooth' });
      else card.scrollTop = next;
    }
  }

  function openQuickForm(chip) {
    state.quickEditId = chip ? chip.id : null;
    setComposer(false, { focus: false });
    if (!el.quickAdd) return;
    el.quickAdd.classList.remove('hidden');
    if (el.quickAddTitle) {
      el.quickAddTitle.textContent = chip
        ? '✏️ 칩 수정 — 이름과 질문 내용을 고쳐 주세요'
        : '＋ 새 칩 — 이름과 보낼 질문을 적어 주세요';
    }
    if (el.quickLabel) el.quickLabel.value = chip ? chip.label : '';
    if (el.quickText) el.quickText.value = chip ? chip.text : '';
    if (el.quickSave) el.quickSave.textContent = chip ? '수정 저장' : '저장';
    setTimeout(function () {
      try {
        revealInCompose(el.quickAdd);
        var focusEl = chip ? el.quickText : el.quickLabel;
        if (focusEl) focusEl.focus({ preventScroll: true });
      } catch (err) { /* ignore */ }
    }, 80);
  }

  function openQuickAdd() { openQuickForm(null); }
  function openQuickEdit(chip) { openQuickForm(chip); }

  function closeQuickForm() {
    state.quickEditId = null;
    if (!el.quickAdd) return;
    el.quickAdd.classList.add('hidden');
  }

  function saveQuickChip() {
    var label = el.quickLabel ? String(el.quickLabel.value || '').trim() : '';
    var text = el.quickText ? String(el.quickText.value || '').trim() : '';
    if (!label) { toast('칩 이름을 적어 주세요'); return; }
    if (!text) { toast('보낼 질문 내용을 적어 주세요'); return; }
    if (state.quickEditId) {
      var updated = false;
      state.quickChips = state.quickChips.map(function (chip) {
        if (chip.id !== state.quickEditId) return chip;
        updated = true;
        return { id: chip.id, label: label.slice(0, 24), text: text.slice(0, 200) };
      });
      if (!updated) state.quickChips.push({ id: newQuickChipId(), label: label.slice(0, 24), text: text.slice(0, 200) });
      saveQuickChips();
      closeQuickForm();
      renderQuickChips();
      toast('✏️ 칩을 수정했어요');
      return;
    }
    if (state.quickChips.length >= 24) { toast('칩은 24개까지 만들 수 있어요'); return; }
    state.quickChips.push({ id: newQuickChipId(), label: label.slice(0, 24), text: text.slice(0, 200) });
    saveQuickChips();
    closeQuickForm();
    renderQuickChips();
    toast('＋ 새 칩을 추가했어요 · 이 브라우저에 저장돼요');
  }

  function resetQuickChips() {
    state.quickChips = cloneDefaultChips();
    closeQuickForm();
    saveQuickChips();
    renderQuickChips();
    toast('↺ 기본 칩 3개로 되돌렸어요');
  }

  // ---------------------------------------------------- 💬 이어서 묻기
  function aiTargetOf(source) {
    var map = {
      pickle: 'pickle', gemini: 'gemini', groq: 'groq', zai: 'zai', qwen: 'qwen',
      token_harbor: 'token_harbor', adot: 'adot', eeum: 'eeum'
    };
    return map[source] || 'muse';
  }

  /** 스레드 하나를 이어 묻기/실행 넘기기용 요약으로 만든다(주제 + 직전 결론). */
  function threadSummary(thread) {
    var first = thread.first || {};
    var topic = stripCompareHeader(first.topic || first.message || '');
    var lastItem = null;
    thread.items.forEach(function (item) {
      if (item && item.reply) lastItem = item;
    });
    var parts = [];
    if (topic) parts.push('주제: ' + oneLine(topic, 300));
    if (lastItem) {
      parts.push('직전 결론(' + speakerName(lastItem.source) + '): ' + oneLine(lastItem.reply, 600));
    }
    return { parent: lastItem, topic: topic, summary: parts.join('\n') };
  }

  function startFollowUp(thread) {
    var info = threadSummary(thread);
    if (!info.summary) { toast('이어 묻기할 답변이 아직 없어요'); return; }
    state.followUp = {
      parent_id: state.showArchive ? null : (info.parent ? info.parent.id : null),
      summary: info.summary,
      topic: info.topic,
      threadKey: thread.key
    };
    // 같은 방식으로 이어진다 — 회의는 회의로, 묶음은 그 AI들에게, 단건은 그 AI에게
    if (thread.kind === 'meeting') {
      setMode('meeting');
    } else {
      var targets = [];
      thread.items.forEach(function (item) {
        if (!item || !item.reply) return;
        var target = aiTargetOf(item.source);
        if (targets.indexOf(target) < 0) targets.push(target);
      });
      if (!targets.length) targets = state.askTargets.slice();
      state.mode = 'ask';
      state.askTargets = targets;
      saveSettings();
      updateCompose();
    }
    renderFollowUp();
    setComposer(false, { focus: true });
    if (el.followUpBox) {
      try { el.followUpBox.scrollIntoView({ block: 'nearest' }); } catch (err) { /* ignore */ }
    }
    toast('이어서 물어보세요 — 앞 대화 요약이 함께 전달돼요');
  }

  function renderFollowUp() {
    if (!el.followUpBox) return;
    var on = Boolean(state.followUp);
    el.followUpBox.classList.toggle('hidden', !on);
    if (!on) {
      if (el.followUpSummary) el.followUpSummary.textContent = '';
      return;
    }
    if (el.followUpLabel) el.followUpLabel.textContent = '💬 이어서 묻기 · 앞 대화 맥락';
    if (el.followUpSummary) el.followUpSummary.textContent = state.followUp.summary;
  }

  function clearFollowUp(silent) {
    var had = Boolean(state.followUp);
    state.followUp = null;
    renderFollowUp();
    updateCompose();
    if (had && !silent) toast('이어 묻기를 뺐어요 · 새 질문으로 보내요');
  }

  // --------------------------------------------------- 🏆 1등 안 찾기
  function sourceFromWinnerLabel(label) {
    var text = String(label || '');
    if (/피클/.test(text)) return 'pickle';
    if (/제미나이|gemini/i.test(text)) return 'gemini';
    if (/groq/i.test(text)) return 'groq';
    if (/qwen|큐웬|알리바바|통이/i.test(text)) return 'qwen';
    if (/deepseek|딥시크|token\s*harbor|토큰\s*하버/i.test(text)) return 'token_harbor';
    if (/z\.?ai|지피|glm/i.test(text)) return 'zai';
    if (/에이닷|adot|a\.ll|skt/i.test(text)) return 'adot';
    if (/이음큐브|eeum|kt|다음/i.test(text)) return 'eeum';
    if (/뮤즈|muse/i.test(text)) return 'muse';
    return '';
  }

  /** 스레드 답변에서 '🏆 1등 안'을 찾는다(마지막 답변부터). */
  function threadWinner(thread) {
    for (var i = thread.items.length - 1; i >= 0; i -= 1) {
      var item = thread.items[i];
      if (!item || !item.reply) continue;
      var match = WINNER_RE.exec(String(item.reply));
      if (!match) continue;
      return { source: sourceFromWinnerLabel(match[1]), label: match[1].trim(), declaredBy: item.source };
    }
    return null;
  }

  // ------------------------------------------- 🚀 피클에게 실행 맡기기
  function executeMessage(info, memo) {
    var lines = ['[원클릭 실행 요청] ' + (info.topic || '(앞 대화 결론)')];
    if (info.summary) lines.push('', info.summary);
    if (memo) lines.push('', '추가 요청: ' + memo);
    lines.push('', '위 결론대로 실제 실행을 진행하고, 실행 결과와 다음에 필요한 확인을 알려 주세요.');
    return lines.join('\n').trim();
  }

  function openExecute(thread) {
    var info = threadSummary(thread);
    if (!info.summary) { toast('실행으로 넘길 결론이 아직 없어요'); return; }
    state.executeThread = thread;
    state.executeInfo = info;
    if (el.executeQuote) {
      el.executeQuote.textContent = '주제: ' + oneLine(info.topic || '(주제 없음)', 120) +
        '\n' + oneLine(info.summary, 420);
    }
    if (el.executeMemo) el.executeMemo.value = '';
    if (el.executeModal) el.executeModal.classList.remove('hidden');
    setTimeout(function () { try { el.executeMemo.focus(); } catch (err) { /* ignore */ } }, 60);
  }

  function closeExecute() {
    state.executeThread = null;
    state.executeInfo = null;
    if (el.executeModal) el.executeModal.classList.add('hidden');
  }

  function submitExecute() {
    var info = state.executeInfo || (state.executeThread ? threadSummary(state.executeThread) : null);
    if (!info || !info.summary) { closeExecute(); return; }
    if (state.busy.execute) return;
    var memo = el.executeMemo ? String(el.executeMemo.value || '').trim() : '';
    var message = executeMessage(info, memo);
    state.busy.execute = true;
    if (el.executeSend) { el.executeSend.disabled = true; el.executeSend.textContent = '등록 중…'; }
    api('/api/muse-chat/ask', {
      method: 'POST',
      body: { message: message, mode: 'execute', participants: ['pickle'], output_formats: ['text'] }
    })
      .then(function () {
        closeExecute();
        toast('피클 실행 큐에 등록했습니다! 5분 안에 피클이 작업을 이어받습니다', {
          label: '📋 요청 복사',
          onClick: function () {
            copyText(message).then(function () { toast('실행 요청을 복사했어요'); })
              .catch(function () { toast('복사하지 못했어요'); });
          }
        });
        state.forceBottom = true;
        return sync(true, true);
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('등록하지 못했어요: ' + err.message);
      })
      .then(function () {
        state.busy.execute = false;
        if (el.executeSend) { el.executeSend.disabled = false; el.executeSend.textContent = '🚀 실행 큐에 등록'; }
      });
  }

  // ------------------------------------------------------ 📝 노션에 저장
  // 서버(relay)는 그대로 두고, 기존 /api/muse-chat/ask 로 피클 큐에 넣기만 한다.
  var NOTION_BODY_MAX = 2500;

  /** 스레드 유형 — 단건 / 토론 / 비교 */
  function notionType(thread) {
    if (thread.kind === 'meeting') return '토론';
    if (thread.kind === 'group') {
      return thread.first && thread.first.group_kind === 'compare' ? '비교' : '토론';
    }
    return '단건';
  }

  /** 여러 줄을 살리면서 길이만 줄인다(노션 본문용 — 줄바꿈·목록은 그대로) */
  function notionClip(text, limit) {
    var body = String(text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return body.length > limit ? body.slice(0, limit - 1).trim() + '…' : body;
  }

  /** 질문 + AI 답변/결론을 노션 저장용으로 요약한다(최대 2500자). */
  function notionSummary(thread) {
    var first = thread.first || {};
    var question = stripCompareHeader(first.topic || first.message || '');
    var parts = [];
    if (question) parts.push('질문: ' + oneLine(question, 400));
    thread.items.forEach(function (item) {
      if (!item || !item.reply) return;
      parts.push(speakerName(item.source) + ': ' + notionClip(item.reply, 900));
    });
    var body = parts.join('\n\n').trim();
    return body.length > NOTION_BODY_MAX ? body.slice(0, NOTION_BODY_MAX - 1).trim() + '…' : body;
  }

  function notionMessage(thread) {
    var info = threadSummary(thread);
    var topic = oneLine(info.topic || '(주제 없음)', 200);
    return '[노션 저장 요청]\n주제: ' + topic + '\n유형: ' + notionType(thread) +
      '\n\n' + notionSummary(thread);
  }

  function openNotion(thread) {
    var info = threadSummary(thread);
    if (!info.summary) { toast('노션에 저장할 답변이 아직 없어요'); return; }
    state.notionThread = thread;
    if (el.notionQuote) {
      el.notionQuote.textContent = '주제: ' + oneLine(info.topic || '(주제 없음)', 120) +
        '\n유형: ' + notionType(thread) +
        '\n\n' + notionClip(notionSummary(thread), 360);
    }
    if (el.notionModal) el.notionModal.classList.remove('hidden');
    setTimeout(function () {
      try { if (el.notionSend) el.notionSend.focus(); } catch (err) { /* ignore */ }
    }, 60);
  }

  function closeNotion() {
    state.notionThread = null;
    if (el.notionModal) el.notionModal.classList.add('hidden');
  }

  function submitNotion() {
    var thread = state.notionThread;
    if (!thread) { closeNotion(); return; }
    var info = threadSummary(thread);
    if (!info.summary) { closeNotion(); toast('노션에 저장할 답변이 아직 없어요'); return; }
    if (state.busy.notion) return;
    var message = notionMessage(thread);
    state.busy.notion = true;
    if (el.notionSend) { el.notionSend.disabled = true; el.notionSend.textContent = '등록 중…'; }
    api('/api/muse-chat/ask', {
      method: 'POST',
      body: { message: message, mode: 'execute', participants: ['pickle'] }
    })
      .then(function () {
        closeNotion();
        toast('노션 저장 큐에 등록했어요! 5분 안에 피클이 노션에 저장합니다', {
          label: '📋 요청 복사',
          onClick: function () {
            copyText(message).then(function () { toast('노션 저장 요청을 복사했어요'); })
              .catch(function () { toast('복사하지 못했어요'); });
          }
        });
        state.forceBottom = true;
        return sync(true, true);
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('노션 저장을 등록하지 못했어요: ' + err.message);
      })
      .then(function () {
        state.busy.notion = false;
        if (el.notionSend) { el.notionSend.disabled = false; el.notionSend.textContent = '📝 저장 큐에 등록'; }
      });
  }

  // ------------------------------------------------------ ⭐ 중요 표시(로컬)
  function readStars() {
    try {
      var raw = JSON.parse(localStorage.getItem(STARS_KEY) || '{}');
      if (raw && typeof raw === 'object') {
        var clean = {};
        Object.keys(raw).forEach(function (key) { if (raw[key]) clean[key] = true; });
        return clean;
      }
    } catch (err) { /* 개인정보 보호 모드 */ }
    return {};
  }

  function saveStars() {
    try { localStorage.setItem(STARS_KEY, JSON.stringify(state.stars)); } catch (err) { /* ignore */ }
  }

  function toggleStar(thread) {
    if (state.stars[thread.key]) delete state.stars[thread.key];
    else state.stars[thread.key] = true;
    saveStars();
    renderFeed();
    toast(state.stars[thread.key] ? '⭐ 중요 표시했어요 (이 브라우저에 저장)' : '⭐ 표시를 풀었어요');
  }

  function paintStarFilter() {
    if (!el.starFilter) return;
    el.starFilter.setAttribute('aria-pressed', state.starOnly ? 'true' : 'false');
    el.starFilter.textContent = state.starOnly ? '⭐ 중요만' : '☆ 중요만';
    el.starFilter.classList.toggle('active', state.starOnly);
  }

  // ------------------------------------------------------ 📌 고정(로컬)
  function readPins() {
    try {
      var raw = JSON.parse(localStorage.getItem(PINS_KEY) || '{}');
      if (raw && typeof raw === 'object') {
        var clean = {};
        Object.keys(raw).forEach(function (key) { if (raw[key]) clean[key] = true; });
        return clean;
      }
    } catch (err) { /* 개인정보 보호 모드 */ }
    return {};
  }

  function savePins() {
    try { localStorage.setItem(PINS_KEY, JSON.stringify(state.pins)); } catch (err) { /* ignore */ }
  }

  function togglePin(thread) {
    if (state.pins[thread.key]) {
      delete state.pins[thread.key];
      delete state.pinOpen[thread.key];
      toast('📌 고정을 풀었어요');
    } else {
      state.pins[thread.key] = true;
      toast('📌 맨 위에 고정했어요 (이 브라우저에 저장)');
    }
    savePins();
    renderFeed();
  }

  // ------------------------------------------------- 보기 방식(전체·일·주·월)
  function readView() {
    try {
      var saved = localStorage.getItem(VIEW_KEY);
      if (VIEWS.indexOf(saved) > -1) return saved;
    } catch (err) { /* ignore */ }
    return 'day';
  }

  function saveView() {
    try { localStorage.setItem(VIEW_KEY, state.view); } catch (err) { /* ignore */ }
  }

  function paintViews() {
    if (!el.viewModes) return;
    Array.prototype.forEach.call(el.viewModes.querySelectorAll('[data-view]'), function (btn) {
      var on = btn.getAttribute('data-view') === state.view;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function setView(view) {
    if (VIEWS.indexOf(view) < 0) return;
    state.view = view;
    saveView();
    paintViews();
    renderFeed();
  }

  function togglePeriod(period) {
    var map = state.collapsed[state.view] || (state.collapsed[state.view] = {});
    map[period.key] = !isCollapsed(period);
    renderFeed();
  }

  // --------------------------------------------------------- 🗑️ 기록 삭제
  function readLocalDeletes() {
    try {
      var raw = JSON.parse(localStorage.getItem(DELETES_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(function (entry) { return entry && entry.id; }) : [];
    } catch (err) { return []; }
  }

  function saveLocalDeletes() {
    try { localStorage.setItem(DELETES_KEY, JSON.stringify(state.localDeletes.slice(0, 100))); } catch (err) { /* ignore */ }
  }

  function readPurged() {
    try {
      var raw = JSON.parse(localStorage.getItem(PURGED_KEY) || '[]');
      var map = {};
      (Array.isArray(raw) ? raw : []).forEach(function (id) { if (typeof id === 'string' && id) map[id] = true; });
      return map;
    } catch (err) { return {}; }
  }

  function savePurged() {
    try {
      localStorage.setItem(PURGED_KEY, JSON.stringify(Object.keys(state.purged).slice(-300)));
    } catch (err) { /* ignore */ }
  }

  function markPurged(id) {
    if (!id || state.purged[id]) return;
    state.purged[id] = true;
    savePurged();
  }

  function recordDelete(data, thread) {
    state.localDeletes.unshift({
      id: (data && data.trash_id) || ('local-' + Date.now()),
      at: new Date().toISOString(),
      preview: previewOf(thread) || '(내용 없음)',
      count: (data && data.count) || (thread ? thread.items.length : 0),
      selector: (data && data.selector) || (thread ? threadSelector(thread) : {}),
      restored: false
    });
    state.localDeletes = state.localDeletes.slice(0, 100);
    saveLocalDeletes();
  }

  /** 지운 항목을 화면·보관함에서 바로 빼고, 삭제 내역에 남긴다. */
  function applyDeleted(data, thread) {
    var removed = {};
    (data.deleted || []).forEach(function (id) { removed[id] = true; });
    state.items = state.items.filter(function (item) { return !removed[item.id]; });
    archiveForget(data.deleted);
    recordDelete(data, thread);
    render();
    state.renderKey = feedKey();
    if (state.trashOpen) loadTrash();
  }

  function deleteThread(thread) {
    if (state.showArchive) { toast('보관함 기록은 지울 수 없어요 · 서버 기록에서 지워 주세요'); return; }
    var selector = threadSelector(thread);
    var busyKey = 'del:' + thread.key;
    if (state.busy[busyKey]) return;
    var label = thread.kind === 'meeting' ? '이 자동 토론(' + thread.items.length + '건)'
      : thread.kind === 'group' ? '이 묶음(' + thread.items.length + '건)' : '이 질문';
    var preview = previewOf(thread);
    if (!window.confirm('🗑️ ' + label + '을 지울까요?\n\n' + (preview ? '“' + preview + '”\n\n' : '') +
      '지운 기록은 [🗂️ 삭제 내역]에서 되돌릴 수 있어요.')) return;
    state.busy[busyKey] = true;
    api('/api/muse-chat/delete', { method: 'POST', body: selector })
      .then(function (data) {
        applyDeleted(data, thread);
        toast('삭제했어요 · ' + (data.count || 0) + '건', data.trash_id
          ? { label: '↩ 되돌리기', onClick: function () { restoreTrash(data.trash_id); } }
          : null);
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('지우지 못했어요: ' + err.message);
      })
      .then(function () { delete state.busy[busyKey]; });
  }

  /** 기간 헤더의 🗑️ — 그 날/주/달 기록을 한 번에 비운다(하루치는 서버가 서울 날짜로 처리). */
  function deletePeriod(group) {
    if (state.showArchive) { toast('보관함 기록은 지울 수 없어요'); return; }
    var ids = [];
    var items = [];
    group.threads.forEach(function (thread) {
      thread.items.forEach(function (item) { ids.push(item.id); items.push(item); });
    });
    if (!ids.length) return;
    var busyKey = 'del:period:' + group.period.key;
    if (state.busy[busyKey]) return;
    var body = group.period.date ? { date: group.period.date } : { item_ids: ids };
    var what = group.period.label + ' 기록 ' + ids.length + '건';
    if (!window.confirm('🗑️ ' + what + '을 모두 지울까요?\n\n지운 기록은 [🗂️ 삭제 내역]에서 되돌릴 수 있어요.')) return;
    var pseudo = { key: 'period:' + group.period.key, items: items, first: items[0] };
    state.busy[busyKey] = true;
    api('/api/muse-chat/delete', { method: 'POST', body: body })
      .then(function (data) {
        applyDeleted(data, pseudo);
        toast(what + '을 지웠어요', data.trash_id
          ? { label: '↩ 되돌리기', onClick: function () { restoreTrash(data.trash_id); } }
          : null);
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('지우지 못했어요: ' + err.message);
      })
      .then(function () { delete state.busy[busyKey]; });
  }

  // ----------------------------------------------- 🗂️ 삭제 내역(휴지통) 서랍
  function loadTrash(quiet) {
    if (!state.token) { renderTrash(); return Promise.resolve([]); }
    return api('/api/muse-chat/trash?limit=40')
      .then(function (data) {
        state.trash = Array.isArray(data.entries) ? data.entries : [];
        state.trashLoaded = true;
        renderTrash();
        return state.trash;
      })
      .catch(function (err) {
        state.trashLoaded = true;
        renderTrash();
        // 서버가 잠들었거나 비어 있어도 브라우저 삭제 내역은 그대로 보여 준다(조용히 넘어간다).
        if (!quiet && err.code !== 'unauthorized') toast('삭제 내역을 불러오지 못했어요: ' + err.message);
        return [];
      });
  }

  function trashRows() {
    var rows = [];
    var seen = {};
    state.trash.forEach(function (entry) {
      if (state.purged[entry.id]) return;
      seen[entry.id] = true;
      rows.push({
        live: true, id: entry.id, at: entry.deleted_at, preview: entry.preview,
        count: entry.count, selector: entry.selector || {}
      });
    });
    state.localDeletes.forEach(function (entry) {
      // 영구히 지운 내역은 목록에 남기지 않는다(예전 버전에서 purged 표시만 남긴 기록 포함).
      if (entry.purged || state.purged[entry.id]) return;
      if (seen[entry.id]) return;
      rows.push({
        live: false, id: entry.id, at: entry.at, preview: entry.preview,
        count: entry.count, selector: entry.selector || {}, restored: entry.restored
      });
    });
    rows.sort(function (a, b) { return Date.parse(b.at || '') - Date.parse(a.at || ''); });
    return rows;
  }

  /** 브라우저 삭제 내역 한 줄을 지운다. */
  function forgetLocalDelete(id) {
    var before = state.localDeletes.length;
    state.localDeletes = state.localDeletes.filter(function (entry) { return entry.id !== id; });
    if (state.localDeletes.length !== before) saveLocalDeletes();
  }

  /** 브라우저 삭제 내역을 통째로 비운다(localStorage 키까지 지운다). */
  function clearLocalDeletes() {
    state.localDeletes = [];
    try { localStorage.removeItem(DELETES_KEY); } catch (err) { /* ignore */ }
  }

  /** 🗂️ 버튼의 건수 배지 — 삭제 내역이 있을 때만 보인다. */
  function paintTrashBadge() {
    if (!el.trashCount) return;
    var count = trashRows().length;
    el.trashCount.textContent = count > 99 ? '99+' : String(count);
    el.trashCount.classList.toggle('hidden', count === 0);
    if (el.trashBtn) el.trashBtn.title = count
      ? '삭제 내역 ' + count + '건 · 되돌리기'
      : '삭제 내역 · 되돌리기';
  }

  function renderTrash() {
    if (!el.trashList) return;
    el.trashList.innerHTML = '';
    var rows = trashRows();
    var restoreCount = rows.filter(function (row) { return row.live; }).length;
    if (el.trashSummary) {
      el.trashSummary.textContent = rows.length
        ? '되돌릴 수 있는 기록 ' + restoreCount + '건' + (rows.length > restoreCount ? ' · 지난 내역 ' + (rows.length - restoreCount) + '건' : '')
        : '0건';
    }
    paintTrashBadge();
    if (el.trashEmpty) el.trashEmpty.disabled = rows.length === 0;
    if (!rows.length) {
      el.trashList.appendChild(node('div', 'drawer-empty', '아직 지운 기록이 없어요.\n질문 옆 🗑️ 를 누르면 여기에 내역이 남고, 잠시 되돌릴 수 있어요.'));
      return;
    }
    rows.forEach(function (row) {
      var box = node('div', 'trash-row');
      var top = node('div', 'trash-top');
      top.appendChild(node('span', 'trash-when', shortStamp(row.at)));
      top.appendChild(node('span', 'trash-count', (row.count || 0) + '건'));
      var selector = row.selector || {};
      if (selector.date) top.appendChild(node('span', 'trash-tag', selector.date + ' 하루'));
      else if (selector.meeting_id) top.appendChild(node('span', 'trash-tag', '🤝 회의'));
      else if (selector.group_id) top.appendChild(node('span', 'trash-tag', '⚔️ 묶음'));
      else if (selector.item_ids) top.appendChild(node('span', 'trash-tag', '기간'));
      box.appendChild(top);
      box.appendChild(node('div', 'trash-preview', row.preview || '(내용 없음)'));
      var actions = node('div', 'trash-actions');
      if (row.live) {
        var undo = node('button', 'undo', '↩ 되돌리기');
        undo.type = 'button';
        undo.addEventListener('click', function () { restoreTrash(row.id); });
        actions.appendChild(undo);
      } else {
        actions.appendChild(node('span', 'trash-tag', row.restored ? '되돌려 복원됨' : '서버 보관 끝 · 복원 불가'));
      }
      // 모든 줄에 ✕ 삭제 — 서버 휴지통·브라우저 내역 모두 한 번에 정리한다.
      var purge = node('button', 'purge del-one', '✕ 삭제');
      purge.type = 'button';
      purge.title = '이 삭제 기록을 영구히 지우기';
      purge.setAttribute('data-done', row.id);
      purge.addEventListener('click', function () { purgeTrash(row.id); });
      actions.appendChild(purge);
      box.appendChild(actions);
      el.trashList.appendChild(box);
    });
  }

  function openTrash() {
    if (!el.trashDrawer) return;
    state.trashOpen = true;
    el.trashDrawer.classList.remove('hidden');
    renderTrash();
    loadTrash();
  }

  function closeTrash() {
    if (!el.trashDrawer) return;
    state.trashOpen = false;
    el.trashDrawer.classList.add('hidden');
  }

  function restoreTrash(trashId) {
    if (!trashId) return;
    var busyKey = 'restore:' + trashId;
    if (state.busy[busyKey]) return;
    state.busy[busyKey] = true;
    api('/api/muse-chat/trash/restore', { method: 'POST', body: { trash_id: trashId } })
      .then(function (data) {
        state.localDeletes.forEach(function (entry) { if (entry.id === trashId) entry.restored = true; });
        saveLocalDeletes();
        return loadTrash().then(function () { return sync(true, true); }).then(function () {
          toast('되돌렸어요 · ' + (data.count || 0) + '건 (원래 날짜로 돌아갑니다)');
        });
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('되돌리지 못했어요: ' + err.message);
      })
      .then(function () { delete state.busy[busyKey]; });
  }

  /**
   * 삭제 내역을 영구히 지운다.
   * trashId 없이 부르면 전체 지우기.
   * 브라우저 내역은 서버 응답과 상관없이 먼저 지워, 서버가 잠들어 있어도 '지우기'가 막히지 않게 한다.
   */
  function purgeTrash(trashId) {
    var one = Boolean(trashId);
    var rows = trashRows();
    var busyKey = one ? 'purge:' + trashId : 'purge:all';
    if (state.busy[busyKey]) return;
    var message = one
      ? '이 삭제 기록을 영구히 지울까요?\n되돌릴 수 없어요.'
      : '삭제 내역 ' + rows.length + '건을 전부 지울까요?\n되돌릴 수 없어요.';
    if (!window.confirm('🗑️ ' + message)) return;
    state.busy[busyKey] = true;

    // ① 브라우저 기록 — 즉시 지우고 목록·배지를 바로 0건으로 맞춘다.
    if (one) forgetLocalDelete(trashId);
    else clearLocalDeletes();
    // 서버 응답이 늦거나 실패해도 지운 것이 다시 보이지 않도록 id 를 남긴다.
    if (one) markPurged(trashId);
    else rows.forEach(function (row) { markPurged(row.id); });
    state.trash = one
      ? state.trash.filter(function (entry) { return entry.id !== trashId; })
      : [];
    renderTrash();
    if (!one && rows.length === 0) { delete state.busy[busyKey]; return; }

    // ② 서버 휴지통 — 'local-' 로만 남은 지난 내역은 서버에 없으니 부르지 않는다.
    var serverTry = !(one && String(trashId).indexOf('local-') === 0);
    var body = one ? { trash_ids: [trashId] } : { trash_ids: [], all: true };
    var call = serverTry
      ? api('/api/muse-chat/trash/empty', { method: 'POST', body: body }).then(function () { return true; })
      : Promise.resolve(false);
    call
      .catch(function (err) {
        // 이미 비어 있거나·서버가 잠들었거나·목록에 없는 id 여도 브라우저 쪽은 지워진 상태로 둔다.
        if (err.code === 'unauthorized') return false;
        return false;
      })
      .then(function () { return loadTrash(true); })
      .then(function () {
        delete state.busy[busyKey];
        renderTrash();
        toast(one ? '이 삭제 기록을 지웠어요' : '삭제 내역을 모두 지웠어요 · 0건');
      });
  }

  // --------------------------------------------- 🗄️ 브라우저 보관함(로컬 백업)
  function readArchive() {
    try {
      var raw = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || 'null');
      if (!raw || !Array.isArray(raw.items)) return { items: [], savedAt: '' };
      return {
        items: raw.items.filter(function (item) { return item && item.id; }),
        savedAt: raw.savedAt || ''
      };
    } catch (err) { return { items: [], savedAt: '' }; }
  }

  /** 피드를 받을 때마다 브라우저에 쌓아 둔다 — 서버가 재배포로 비어도 지난 기록을 본다. */
  function mergeArchive(items) {
    if (!items || !items.length) return;
    var map = {};
    state.archive.items.forEach(function (item) { map[item.id] = item; });
    var changed = false;
    items.forEach(function (item) {
      if (!item || !item.id) return;
      var old = map[item.id];
      if (!old || old.status !== item.status || old.reply !== item.reply || Boolean(old.acked) !== Boolean(item.acked)) {
        map[item.id] = {
          id: item.id, message: item.message, reply: item.reply, status: item.status,
          created_at: item.created_at, replied_at: item.replied_at, source: item.source,
          topic: item.topic, meeting_id: item.meeting_id, group_id: item.group_id,
          group_kind: item.group_kind, turn_index: item.turn_index, max_turns: item.max_turns,
          mode: item.mode, participants: item.participants, output_formats: item.output_formats,
          has_image: item.has_image, has_reply_image: item.has_reply_image,
          stopped: item.stopped, acked: item.acked, origin: item.origin, skipped: item.skipped
        };
        changed = true;
      }
    });
    if (!changed) return;
    var all = [];
    Object.keys(map).forEach(function (id) { all.push(map[id]); });
    all.sort(byCreated);
    if (all.length > ARCHIVE_MAX_ITEMS) all = all.slice(all.length - ARCHIVE_MAX_ITEMS);
    var savedAt = new Date().toISOString();
    var json = JSON.stringify({ savedAt: savedAt, items: all });
    while (json.length > ARCHIVE_MAX_CHARS && all.length > 20) {
      all = all.slice(Math.ceil(all.length * 0.1));
      json = JSON.stringify({ savedAt: savedAt, items: all });
    }
    try {
      localStorage.setItem(ARCHIVE_KEY, json);
      state.archive = { items: all, savedAt: savedAt };
    } catch (err) {
      var half = all.slice(Math.ceil(all.length / 2));
      try {
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ savedAt: savedAt, items: half }));
        state.archive = { items: half, savedAt: savedAt };
      } catch (err2) { /* 저장 공간이 없으면 보관함은 건너뛴다 */ }
    }
  }

  /** 지운 항목은 보관함에서도 빼서, 지웠는데 다시 보이는 일이 없게 한다. */
  function archiveForget(ids) {
    if (!ids || !ids.length) return;
    var gone = {};
    ids.forEach(function (id) { gone[id] = true; });
    var kept = state.archive.items.filter(function (item) { return !gone[item.id]; });
    if (kept.length === state.archive.items.length) return;
    state.archive.items = kept;
    try {
      localStorage.setItem(ARCHIVE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), items: kept }));
    } catch (err) { /* ignore */ }
  }

  function setArchiveView(on) {
    state.showArchive = Boolean(on) && archiveOnlyItems().length > 0;
    paintArchiveButton();
    render();
    if (el.feed) el.feed.scrollTop = 0;
  }

  function paintArchiveButton() {
    if (!el.archiveBtn) return;
    var count = archiveOnlyItems().length;
    el.archiveBtn.setAttribute('aria-pressed', state.showArchive ? 'true' : 'false');
    el.archiveBtn.classList.toggle('active', state.showArchive);
    el.archiveBtn.title = count
      ? '브라우저 보관함 · 서버에 없는 기록 ' + count + '건'
      : '브라우저 보관함(아직 비었어요)';
  }

  // --------------------------------------------------- 💾 기록 내보내기
  function downloadBlob(name, blob) {
    try {
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      setTimeout(function () {
        URL.revokeObjectURL(url);
        if (link.parentNode) link.parentNode.removeChild(link);
      }, 800);
      return true;
    } catch (err) {
      return false;
    }
  }

  function downloadFile(name, text, mime) {
    return downloadBlob(name, new Blob([text], { type: mime }));
  }

  function stampName() {
    var p = kst(new Date().toISOString());
    return p.y + '-' + two(p.m) + '-' + two(p.d) + '-' + two(p.h) + two(p.min);
  }

  function appendQuote(lines, who, text) {
    lines.push('');
    lines.push('**' + who + '**');
    var body = String(text || '(내용 없음)');
    body.split('\n').forEach(function (line) { lines.push('> ' + line); });
  }

  function buildMarkdown(threads) {
    var p = kst(new Date().toISOString());
    var lines = [];
    lines.push('# AI 비서실 기록');
    lines.push('');
    lines.push('- 내보낸 때: ' + p.y + '-' + two(p.m) + '-' + two(p.d) + ' ' + two(p.h) + ':' + two(p.min) + ' (KST)');
    lines.push('- 질문 ' + threads.length + '개 · 항목 ' + countItems(threads) + '건');
    if (state.showArchive) lines.push('- 🗄️ 브라우저 보관함 기록');
    if (state.query.trim()) lines.push('- 검색어: ' + state.query.trim());
    if (state.starOnly) lines.push('- ⭐ 중요 표시만');
    lines.push('');
    var lastPeriod = '';
    threads.forEach(function (thread) {
      var when = kst(thread.at);
      if (!when) return;
      if (state.view !== 'all') {
        var period = periodOf(when, state.view);
        if (period.label !== lastPeriod) {
          lines.push('');
          lines.push('## ' + period.label);
          lines.push('');
          lastPeriod = period.label;
        }
      }
      lines.push('');
      lines.push('### ' + isoDay(when) + ' ' + timeLabel(thread.at) + ' · ' + threadTitle(thread));
      thread.items.forEach(function (item) {
        if (item.interjection) appendQuote(lines, '나 (✋ 중간 개입)', item.message);
        else if (item.origin === 'user') appendQuote(lines, '나', stripHeader(item.message));
        if (item.reply) appendQuote(lines, speakerName(item.source), item.reply);
        if (item.status === 'pending') appendQuote(lines, speakerName(item.source), '(답변 대기 중)');
        if (item.status === 'stopped') appendQuote(lines, speakerName(item.source), '(사용자에 의해 중단됨)');
        if (item.status === 'skipped') appendQuote(lines, speakerName(item.source), '(이번 주자 건너뜀)');
      });
    });
    return lines.join('\n') + '\n';
  }

  // ------------------------------------------- 📄 PDF · 문서(.md/.txt) 내보내기
  function escapeHtml(text) {
    return String(text === undefined || text === null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /** 인쇄용 PDF 문서 스타일 — 흰 종이에 한글이 깔끔하게 찍히도록 그려 쓰기의 클래스만 다시 정의한다. */
  function printCss() {
    return [
      '@page { margin: 14mm 12mm; }',
      '* { box-sizing: border-box; }',
      'html, body { margin: 0; padding: 0; background: #fff; color: #14212e; font-family: "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif; font-size: 11.5pt; line-height: 1.65; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
      '.print-toolbar { position: sticky; top: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 10px 16px; background: #102a43; color: #fff; font-size: 13px; z-index: 10; }',
      '.print-toolbar button { border: 0; border-radius: 999px; padding: 8px 16px; background: #f97316; color: #fff; font-weight: 800; font-size: 13px; cursor: pointer; }',
      '.print-page { max-width: 820px; margin: 0 auto; padding: 24px 18px 60px; }',
      '.doc-title { font-size: 20pt; margin: 0 0 4px; }',
      '.doc-meta { color: #5c7389; font-size: 9.5pt; margin-bottom: 18px; }',
      '.thread-block { border-top: 2px solid #102a43; padding-top: 12px; margin-top: 22px; }',
      '.thread-title { font-size: 13.5pt; margin: 0 0 2px; }',
      '.thread-sub { color: #5c7389; font-size: 9.5pt; margin-bottom: 10px; }',
      '.msg { margin: 10px 0 14px; page-break-inside: avoid; }',
      '.msg .who { font-weight: 800; font-size: 10.5pt; color: #102a43; margin-bottom: 3px; }',
      '.msg.user .who { color: #a94a0b; }',
      '.msg.user .body { background: #fff7ef; border: 1px solid #f3c39c; border-radius: 8px; padding: 8px 12px; white-space: pre-wrap; }',
      '.msg.ai .body { padding: 0 2px; }',
      '.rich-p { margin: 0 0 6px; white-space: pre-wrap; }',
      '.rich-h { font-weight: 800; font-size: 11.5pt; margin: 10px 0 4px; color: #102a43; }',
      '.rich-list { margin: 4px 0 8px; padding-left: 20px; }',
      '.rich-quote { margin: 6px 0; padding: 4px 10px; border-left: 3px solid #9db6cc; color: #40566b; }',
      '.rich-hr { border: 0; border-top: 1px solid #d5e2ee; margin: 10px 0; }',
      '.table-scroll { overflow: visible; margin: 8px 0; }',
      'table { width: 100%; border-collapse: collapse; font-size: 10pt; }',
      'th, td { border: 1px solid #c5d3e0; padding: 5px 8px; text-align: left; vertical-align: top; }',
      'th { background: #102a43; color: #fff; }',
      '.svg-preview, .mermaid-body { background: #fff; padding: 8px 4px; text-align: center; page-break-inside: avoid; }',
      '.svg-frame { position: relative; width: 100%; margin: 0 auto; }',
      '.svg-frame > svg.inline-svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }',
      'svg { max-width: 100%; height: auto; }',
      '.inline-svg { display: block; max-width: 100%; height: auto; }',
      '.code-card { border: 1px solid #c5d3e0; border-radius: 6px; margin: 6px 0; background: #f6f9fc; page-break-inside: avoid; }',
      '.code-head { display: flex; justify-content: space-between; align-items: center; padding: 4px 8px; border-bottom: 1px solid #d5e2ee; font-size: 9pt; color: #40566b; }',
      '.code-card pre { margin: 0; padding: 6px 8px; white-space: pre-wrap; word-break: break-word; font-size: 8.5pt; }',
      '.code-collapsed, .mermaid-loading, .mermaid-fallback, .md-save, .copy-btn, .code-tools { display: none !important; }',
      '.md-figure { margin: 8px 0; }',
      '.md-image, .bubble-image { max-width: 100%; max-height: 120mm; display: block; margin: 6px auto; border-radius: 6px; }',
      '.md-caption { text-align: center; font-size: 9pt; color: #5c7389; }',
      '@media print { .print-toolbar { display: none !important; } }'
    ].join('\n');
  }

  /** 인쇄용으로 답변 하나를 그리고, 접어 둔 코드·버튼은 걷어 낸다. mermaid 는 이미 그려 둔 SVG 를 그대로 넣는다. */
  function printReplyBox(item) {
    var box = document.createElement('div');
    box.className = 'print-rich';
    var text = String(item.reply || '');
    var fmt = item.output_formats || [];
    var promptMode = fmt.indexOf('prompt') > -1;
    var codeAllowed = fmt.indexOf('code') > -1 || promptMode;
    splitFences(text).forEach(function (block) {
      if (block.code !== undefined) {
        var lang = String(block.lang || '').toLowerCase();
        if (lang === 'mermaid') {
          var svg = mermaid.cache[currentTheme() + '|' + block.code];
          if (svg) {
            var host = document.createElement('div');
            host.className = 'mermaid-body ready';
            host.innerHTML = svg;
            box.appendChild(host);
          }
        } else if (isPromptBlock(lang, promptMode) || lang === 'svg' || /^\s*<svg[\s>]/i.test(block.code)) {
          box.appendChild(codeCard(lang, block.code, promptMode));
        } else if (PLAIN_FENCE_NAMES[lang] && !looksLikeCode(block.code)) {
          if (block.code && block.code.trim()) renderTextBlocks(box, block.code);
        } else if (codeAllowed) {
          box.appendChild(codeCard(lang, block.code, promptMode));
        }
        // 일반 대화의 원시 코드는 인쇄에서 접은 채로 뺀다
      } else if (block.text && block.text.trim()) {
        renderTextBlocks(box, block.text);
      }
    });
    Array.prototype.forEach.call(box.querySelectorAll('.code-collapsed, .md-save, .copy-btn, .code-tools'), function (el) {
      if (el.parentNode) el.parentNode.removeChild(el);
    });
    return box;
  }

  function printReplyHtml(item) {
    return printReplyBox(item).innerHTML;
  }

  /** DOM을 사람이 읽기 좋은 일반 텍스트로 (표는 ' | ', 목록은 '- ', 도식 SVG 글자는 건너뜀) */
  function domToPlainText(root) {
    var out = [];
    function walk(el) {
      if (el.nodeType === 3) { out.push(el.nodeValue); return; }
      if (el.nodeType !== 1) return;
      var tag = el.tagName.toLowerCase();
      if (el.classList && (el.classList.contains('code-collapsed') || el.classList.contains('md-save') || el.classList.contains('copy-btn') || el.classList.contains('code-tools'))) return;
      if (tag === 'svg' || tag === 'button') return;
      if (tag === 'br') { out.push('\n'); return; }
      if (tag === 'hr') { out.push('\n---\n'); return; }
      if (tag === 'img') { if (el.alt) out.push('[이미지: ' + el.alt + ']'); return; }
      if (tag === 'table') {
        Array.prototype.forEach.call(el.querySelectorAll('tr'), function (tr) {
          var cells = [];
          Array.prototype.forEach.call(tr.children, function (c) { cells.push(String(c.textContent || '').trim()); });
          out.push(cells.join(' | ') + '\n');
        });
        return;
      }
      if (tag === 'li') {
        out.push('- ');
        Array.prototype.forEach.call(el.childNodes, walk);
        out.push('\n');
        return;
      }
      var block = /^(p|div|h[1-6]|blockquote|ul|ol|pre|figure|section)$/.test(tag);
      if (block) out.push('\n');
      Array.prototype.forEach.call(el.childNodes, walk);
      if (block) out.push('\n');
    }
    Array.prototype.forEach.call(root.childNodes, walk);
    return out.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function replyPlainText(item) {
    return domToPlainText(printReplyBox(item));
  }

  /** 인쇄용 PDF 문서 한 장(HTML) — 한글 폰트·표·도식·이미지가 그대로 들어간다. */
  function buildPrintDocument(threads, title) {
    var p = kst(new Date().toISOString());
    var parts = [];
    parts.push('<!doctype html><html lang="ko"><head><meta charset="utf-8">');
    parts.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
    parts.push('<title>' + escapeHtml(title) + '</title><style>' + printCss() + '</style></head><body>');
    parts.push('<div class="print-toolbar"><button type="button" id="print-btn">🖨️ 인쇄 / PDF로 저장</button><span>인쇄 대화상자가 열리면 대상을 ‘PDF로 저장’으로 골라 저장하세요.</span></div>');
    parts.push('<div class="print-page">');
    parts.push('<h1 class="doc-title">' + escapeHtml(title) + '</h1>');
    parts.push('<div class="doc-meta">AI 비서실 · ' + p.y + '-' + two(p.m) + '-' + two(p.d) + ' ' + two(p.h) + ':' + two(p.min) + ' (KST) · 질문 ' + threads.length + '개 · 항목 ' + countItems(threads) + '건</div>');
    threads.forEach(function (thread) {
      var when = kst(thread.at);
      parts.push('<section class="thread-block">');
      parts.push('<h2 class="thread-title">' + escapeHtml(threadTitle(thread)) + '</h2>');
      parts.push('<div class="thread-sub">' + escapeHtml((when ? isoDay(when) + ' ' + timeLabel(thread.at) + ' · ' : '') + (previewOf(thread) || '')) + '</div>');
      thread.items.forEach(function (item) {
        if (item.origin === 'user') {
          parts.push('<div class="msg user"><div class="who">' + (item.interjection ? '나 (✋ 중간 개입)' : '나') + ' · ' + escapeHtml(timeLabel(item.created_at)) + '</div><div class="body">' + escapeHtml(stripHeader(item.message || '')) + '</div></div>');
        }
        if (item.reply) {
          var who = speakerName(item.source) + (isMeeting(item) ? ' · ' + turnsText(item) + '턴' : '');
          parts.push('<div class="msg ai"><div class="who">' + escapeHtml(who) + ' · ' + escapeHtml(timeLabel(item.replied_at || item.created_at)) + '</div><div class="body">' + printReplyHtml(item));
          if (item.has_image && state.images[item.id]) {
            parts.push('<figure class="md-figure"><img class="bubble-image" alt="첨부 이미지" src="' + escapeHtml(state.images[item.id]) + '"></figure>');
          }
          if (item.has_reply_image && state.replyImages[item.id]) {
            parts.push('<figure class="md-figure"><img class="bubble-image" alt="답변 이미지" src="' + escapeHtml(state.replyImages[item.id]) + '"></figure>');
          }
          parts.push('</div></div>');
        } else if (item.status === 'pending') {
          parts.push('<div class="msg ai"><div class="who">' + escapeHtml(speakerName(item.source)) + '</div><div class="body">(답변 대기 중)</div></div>');
        }
      });
      parts.push('</section>');
    });
    parts.push('</div>');
    parts.push('<script>document.getElementById("print-btn").addEventListener("click", function () { window.print(); }); window.addEventListener("load", function () { setTimeout(function () { try { window.print(); } catch (e) {} }, 300); });<\/script>');
    parts.push('</body></html>');
    return parts.join('');
  }

  /** 인쇄용 PDF 화면을 새 창으로 열고 인쇄 대화상자를 띄운다(대상: PDF로 저장). */
  function openPrintView(threads, title) {
    if (!threads || !threads.length) { toast('PDF로 저장할 기록이 없어요'); return false; }
    var html = buildPrintDocument(threads, title);
    var win = null;
    try { win = window.open('', '_blank'); } catch (err) { win = null; }
    if (!win) { toast('팝업이 막혔어요 · 브라우저 팝업을 허용한 뒤 다시 눌러 주세요'); return false; }
    try {
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (err) { toast('PDF 화면을 열지 못했어요'); return false; }
    toast('🖨️ PDF 저장 화면을 열었어요 · 인쇄 대화상자에서 ‘PDF로 저장’을 고르세요');
    return true;
  }

  function openThreadPdf(thread) {
    if (!thread || !thread.items.length) { toast('PDF로 저장할 기록이 없어요'); return; }
    openPrintView([thread], previewOf(thread) || threadTitle(thread));
  }

  function threadMarkdown(thread) {
    var when = kst(thread.at);
    var lines = [];
    lines.push('# ' + threadTitle(thread) + (when ? ' · ' + isoDay(when) + ' ' + timeLabel(thread.at) : ''));
    lines.push('');
    lines.push('- 주제: ' + oneLine(previewOf(thread), 160));
    lines.push('');
    thread.items.forEach(function (item) {
      if (item.origin === 'user') appendQuote(lines, item.interjection ? '나 (✋ 중간 개입)' : '나', stripHeader(item.message || ''));
      if (item.reply) appendQuote(lines, speakerName(item.source) + (isMeeting(item) ? ' (' + turnsText(item) + ')' : ''), item.reply);
      if (item.status === 'pending') appendQuote(lines, speakerName(item.source), '(답변 대기 중)');
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }

  function downloadThreadMarkdown(thread) {
    if (!thread || !thread.items.length) { toast('저장할 기록이 없어요'); return; }
    var ok = downloadFile('ai-office-' + thread.kind + '-' + stampName() + '.md', threadMarkdown(thread), 'text/markdown;charset=utf-8');
    toast(ok ? '📝 이 대화를 .md 문서로 저장했어요' : '저장하지 못했어요 · 브라우저 다운로드를 확인해 주세요');
  }

  /** 전체 기록을 사람이 읽기 좋은 일반 텍스트(.txt)로 */
  function buildPlainText(threads) {
    var p = kst(new Date().toISOString());
    var lines = [];
    lines.push('AI 비서실 기록');
    lines.push('내보낸 때: ' + p.y + '-' + two(p.m) + '-' + two(p.d) + ' ' + two(p.h) + ':' + two(p.min) + ' (KST)');
    lines.push('질문 ' + threads.length + '개 · 항목 ' + countItems(threads) + '건');
    threads.forEach(function (thread) {
      var when = kst(thread.at);
      lines.push('');
      lines.push('==============================');
      lines.push(threadTitle(thread) + (when ? ' · ' + isoDay(when) + ' ' + timeLabel(thread.at) : ''));
      lines.push('주제: ' + (previewOf(thread) || ''));
      thread.items.forEach(function (item) {
        lines.push('');
        if (item.origin === 'user') lines.push('[나' + (item.interjection ? ' · ✋ 중간 개입' : '') + '] ' + stripHeader(item.message || ''));
        if (item.reply) {
          lines.push('[' + speakerName(item.source) + (isMeeting(item) ? ' ' + turnsText(item) + '턴' : '') + ']');
          lines.push(replyPlainText(item));
        } else if (item.status === 'pending') {
          lines.push('[' + speakerName(item.source) + '] (답변 대기 중)');
        }
      });
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }

  function exportChat(format) {
    var threads = visibleThreads();
    if (!threads.length) { toast('내보낼 기록이 없어요'); return; }
    var name = 'ai-office-' + (state.showArchive ? '보관함-' : '') + '기록-' + stampName();
    var ok = false;
    if (format === 'pdf') {
      ok = openPrintView(threads, 'AI 비서실 기록');
      return;
    }
    if (format === 'json') {
      var items = [];
      threads.forEach(function (thread) { thread.items.forEach(function (item) { items.push(item); }); });
      ok = downloadFile(name + '.json', JSON.stringify({
        exported_at: new Date().toISOString(),
        view: VIEW_NAMES[state.view] || state.view,
        archive: state.showArchive,
        query: state.query.trim(),
        star_only: state.starOnly,
        count: items.length,
        items: items
      }, null, 2), 'application/json;charset=utf-8');
    } else if (format === 'txt') {
      ok = downloadFile(name + '.txt', buildPlainText(threads), 'text/plain;charset=utf-8');
    } else {
      ok = downloadFile(name + '.md', buildMarkdown(threads), 'text/markdown;charset=utf-8');
    }
    var label = format === 'json' ? '🧾 JSON' : (format === 'txt' ? '📝 텍스트' : '📄 마크다운');
    if (ok) toast(label + '으로 내보냈어요 · ' + countItems(threads) + '건');
    else toast('내보내지 못했어요. 브라우저 다운로드를 확인해 주세요.');
  }

  // ---------------------------------------------------- 기간 머리글 · 카드 그리기
  function starButton(thread) {
    var on = Boolean(state.stars[thread.key]);
    var btn = node('button', 'tool-mini star' + (on ? ' on' : ''), on ? '⭐ ' : '☆ ');
    btn.appendChild(node('span', 'mini-label', '중요'));
    btn.type = 'button';
    btn.title = on ? '중요 표시 해제' : '중요 표시 (이 브라우저에 저장)';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', '중요 표시');
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      toggleStar(thread);
    });
    return btn;
  }

  function pinButton(thread) {
    var on = Boolean(state.pins[thread.key]);
    var btn = node('button', 'tool-mini pin' + (on ? ' on' : ''), '📌');
    btn.type = 'button';
    btn.title = on ? '고정 해제' : '이 대화를 피드 맨 위에 고정 (이 브라우저에 저장)';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.setAttribute('aria-label', on ? '고정 해제' : '고정');
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      togglePin(thread);
    });
    return btn;
  }

  function deleteButton(thread) {
    var btn = node('button', 'tool-mini del', '🗑️ ');
    btn.appendChild(node('span', 'mini-label', '삭제'));
    btn.type = 'button';
    btn.title = '이 ' + (thread.kind === 'meeting' ? '회의' : (thread.kind === 'group' ? '묶음' : '질문')) + ' 삭제';
    btn.setAttribute('aria-label', '삭제');
    btn.addEventListener('click', function (event) {
      event.stopPropagation();
      deleteThread(thread);
    });
    return btn;
  }

  function threadActions(thread) {
    var wrap = node('div', 'thread-actions');
    wrap.appendChild(pinButton(thread));
    wrap.appendChild(starButton(thread));
    if (!state.showArchive) wrap.appendChild(deleteButton(thread));
    return wrap;
  }

  function threadBar(thread, winner) {
    var bar = node('div', 'thread-bar');
    if (thread.kind === 'meeting') {
      var turns = thread.first && thread.first.max_turns ? thread.first.max_turns + '턴' : '';
      var answerCount = thread.items.filter(function (it) {
        return it && !it.interjection && (it.reply || it.status === 'pending' || it.status === 'skipped');
      }).length;
      bar.appendChild(node('span', 'thread-kind', '🤝 ' + turns + ' · ' + answerCount + '개 답변'));
      // 진행 중인 회의는 여기서도 바로 넘기기 · 중간 개입 · 끝내기
      var waiting = thread.items.filter(function (it) { return it && it.status === 'pending'; })[0];
      if (waiting) {
        bar.appendChild(skipButton(stopTargetFor(waiting), '⏭️ 넘기기'));
        bar.appendChild(interjectButton(waiting, '✋ 중간 개입'));
        bar.appendChild(endButton(stopTargetFor(waiting), '⏹️ 끝내기'));
      }
    }
    if (winner) {
      bar.appendChild(node('span', 'thread-winner', '🏆 1등 안 · ' + oneLine(winner.label, 16)));
    }
    if (state.view === 'all') {
      var when = kst(thread.at);
      if (when) bar.appendChild(node('span', 'thread-time', two(when.m) + '/' + two(when.d) + ' ' + timeLabel(thread.at)));
    }
    bar.appendChild(threadActions(thread));
    return bar;
  }

  /** 카드 하단 — 💬 이어서 묻기 · 🚀 피클에게 실행 맡기기 · 📝 노션에 저장 (답변이 끝난 스레드만) */
  function threadFooter(thread) {
    var foot = node('div', 'thread-foot');
    var pending = thread.items.some(function (item) { return item && item.status === 'pending'; });
    var answered = thread.items.some(function (item) { return item && item.reply; });
    if (pending || !answered) {
      foot.classList.add('hidden');
      return foot;
    }
    var follow = node('button', 'foot-btn follow', '💬 이어서 묻기');
    follow.type = 'button';
    follow.title = '앞 대화의 주제·결론 요약을 붙여 이어서 묻습니다';
    follow.addEventListener('click', function () { startFollowUp(thread); });
    foot.appendChild(follow);

    var exec = node('button', 'foot-btn execute', '🚀 피클에게 실행 맡기기');
    exec.type = 'button';
    exec.title = '이 대화의 결론을 피클 실행 큐에 등록합니다(5분 안에 확인)';
    exec.addEventListener('click', function () { openExecute(thread); });
    foot.appendChild(exec);

    var notion = node('button', 'foot-btn notion', '📝 노션에 저장');
    notion.type = 'button';
    notion.title = '이 대화의 질문·답변을 요약해 노션 저장 큐에 등록합니다(5분 안에 피클이 저장)';
    notion.addEventListener('click', function () { openNotion(thread); });
    foot.appendChild(notion);

    var pdf = node('button', 'foot-btn pdf', '📄 PDF 저장');
    pdf.type = 'button';
    pdf.title = '이 대화를 인쇄용 PDF 화면으로 열어 PDF로 저장합니다(한글 폰트·표·도식·이미지 포함)';
    pdf.setAttribute('aria-label', '이 대화를 PDF로 저장');
    pdf.addEventListener('click', function () { openThreadPdf(thread); });
    foot.appendChild(pdf);

    var doc = node('button', 'foot-btn doc', '📝 문서(.md)');
    doc.type = 'button';
    doc.title = '이 대화를 마크다운(.md) 문서로 저장합니다';
    doc.setAttribute('aria-label', '이 대화를 문서(.md)로 저장');
    doc.addEventListener('click', function () { downloadThreadMarkdown(thread); });
    foot.appendChild(doc);
    return foot;
  }

  function buildThreadNode(thread, inPin) {
    var wrap = node('div', 'thread' + (state.showArchive ? ' thread-archived' : '') + (inPin ? ' in-pin' : ''));
    wrap.setAttribute('data-thread', thread.key);
    var winner = threadWinner(thread);
    wrap.appendChild(threadBar(thread, winner));
    if (thread.kind === 'group') {
      wrap.appendChild(buildGroup(thread.items, winner));
      wrap.appendChild(threadFooter(thread));
      return wrap;
    }
    thread.items.forEach(function (item) {
      wrap.appendChild(buildItem(item, winner));
    });
    wrap.appendChild(threadFooter(thread));
    return wrap;
  }

  /** 📌 고정된 대화 영역 — 카드를 누르면 그 자리에서 펼치고, 📌 해제로 빼낸다. */
  function buildPinSection(pinned) {
    var box = node('div', 'pin-box');
    var head = node('div', 'pin-head');
    head.appendChild(node('span', 'pin-title', '📌 고정된 대화'));
    head.appendChild(node('span', 'pin-count', pinned.length + '개'));
    box.appendChild(head);
    pinned.forEach(function (thread) {
      var open = Boolean(state.pinOpen[thread.key]);
      var card = node('div', 'pin-card' + (open ? ' open' : ''));
      var row = node('div', 'pin-row');
      var main = node('button', 'pin-main');
      main.type = 'button';
      main.setAttribute('aria-expanded', open ? 'true' : 'false');
      main.title = open ? '접기' : '고정된 대화 펼쳐 보기';
      main.appendChild(node('span', 'pin-caret', open ? '▾' : '▸'));
      main.appendChild(node('span', 'pin-kind', threadTitle(thread)));
      main.appendChild(node('span', 'pin-preview', previewOf(thread) || '(내용 없음)'));
      main.appendChild(node('span', 'pin-when', shortStamp(thread.at)));
      main.addEventListener('click', function () {
        state.pinOpen[thread.key] = !state.pinOpen[thread.key];
        renderFeed();
      });
      row.appendChild(main);
      var off = node('button', 'pin-off', '📌 해제');
      off.type = 'button';
      off.title = '고정 해제 — 원래 자리로 돌아갑니다';
      off.setAttribute('aria-label', '고정 해제');
      off.addEventListener('click', function (event) {
        event.stopPropagation();
        togglePin(thread);
      });
      row.appendChild(off);
      card.appendChild(row);
      if (open) {
        var body = node('div', 'pin-body');
        body.appendChild(buildThreadNode(thread, true));
        card.appendChild(body);
      }
      box.appendChild(card);
    });
    return box;
  }

  function buildPeriodNode(group) {
    var wrap = node('div', 'period');
    var collapsed = isCollapsed(group.period);
    var head = node('div', 'period-head' + (collapsed ? ' collapsed' : '') + (isCurrentPeriod(group.period) ? ' today' : ''));
    var toggle = node('button', 'period-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggle.appendChild(node('span', 'period-caret', collapsed ? '▸' : '▾'));
    toggle.appendChild(node('span', 'period-label', group.period.label));
    if (group.period.sub) toggle.appendChild(node('span', 'period-sub', group.period.sub));
    toggle.appendChild(node('span', 'period-count', countItems(group.threads) + '건'));
    toggle.addEventListener('click', function () { togglePeriod(group.period); });
    head.appendChild(toggle);
    if (!state.showArchive) {
      var del = node('button', 'period-del', '🗑️ 비우기');
      del.type = 'button';
      del.title = group.period.label + ' 기록 모두 지우기';
      del.setAttribute('aria-label', group.period.label + ' 기록 모두 지우기');
      del.addEventListener('click', function (event) {
        event.stopPropagation();
        deletePeriod(group);
      });
      head.appendChild(del);
    }
    wrap.appendChild(head);
    var body = node('div', 'period-body' + (collapsed ? ' hidden' : ''));
    group.threads.forEach(function (thread) { body.appendChild(buildThreadNode(thread)); });
    wrap.appendChild(body);
    return wrap;
  }

  function updateFeedCount(threads) {
    if (!el.feedCount) return;
    var text = countItems(threads) + '건';
    if (state.starOnly) text = '⭐ ' + text;
    if (state.query.trim()) text = '🔎 ' + text;
    if (state.view !== 'all') text = (VIEW_NAMES[state.view] || '') + ' · ' + text;
    el.feedCount.textContent = text;
  }

  function renderNote() {
    if (!el.feedNote) return;
    el.feedNote.innerHTML = '';
    var text = '';
    if (state.showArchive) {
      text = '🗄️ 브라우저 보관함 — 서버에서 사라진 지난 기록 ' + archiveOnlyItems().length + '건'
        + (state.archive.savedAt ? ' · 마지막 저장 ' + shortStamp(state.archive.savedAt) : '');
    } else if (!state.items.length && archiveOnlyItems().length) {
      text = '🗄️ 서버 기록이 비어 있어요 (재배포로 초기화됐을 수 있어요). 브라우저에 보관한 기록 '
        + archiveOnlyItems().length + '건을 열어 볼 수 있어요.';
    }
    el.feedNote.classList.toggle('hidden', !text);
    if (!text) return;
    el.feedNote.appendChild(node('span', 'note-text', text));
    if (state.showArchive) {
      var back = node('button', 'tool-btn', '서버 기록 보기');
      back.type = 'button';
      back.addEventListener('click', function () { setArchiveView(false); });
      el.feedNote.appendChild(back);
    } else {
      var open = node('button', 'tool-btn', '🗄️ 보관함 열기');
      open.type = 'button';
      open.addEventListener('click', function () { setArchiveView(true); });
      el.feedNote.appendChild(open);
    }
  }

  function emptyState() {
    var box = node('div', 'feed-empty');
    if (state.query.trim() || state.starOnly) {
      box.innerHTML =
        '조건에 맞는 기록이 없어요.<br>' +
        '<span class="empty-modes">검색어를 지우거나 ☆ 중요만을 꺼 보세요.</span>';
      return box;
    }
    if (state.showArchive) {
      box.innerHTML =
        '브라우저 보관함이 비었어요.<br>' +
        '<span class="empty-modes">대화를 받을 때마다 이 브라우저에 자동으로 쌓입니다.</span>';
      return box;
    }
    box.innerHTML =
      '아직 대화가 없어요.<br>' +
      '아래에서 <strong>방식</strong>을 고르고 한 가지만 적어 주세요.<br>' +
      '<span class="empty-modes">💬 한 AI에게 질문 · 🤝 여러 AI 토론 · ⚔️ AI별 답변 비교</span>';
    return box;
  }

  function renderFeed() {
    var container = el.feed;
    if (!container) return;
    var stick = state.forceBottom ||
      (container.scrollHeight - container.scrollTop - container.clientHeight < 60);
    container.innerHTML = '';
    renderNote();
    paintArchiveButton();
    var threads = visibleThreads();
    updateFeedCount(threads);
    var pinned = state.pins ? threads.filter(function (thread) { return Boolean(state.pins[thread.key]); }) : [];
    if (pinned.length) container.appendChild(buildPinSection(pinned));
    if (!threads.length) {
      container.appendChild(emptyState());
      state.forceBottom = false;
      return;
    }
    if (state.view === 'all') {
      // 최신순 그대로 전부 펼쳐 보기
      threads.forEach(function (thread) { container.appendChild(buildThreadNode(thread)); });
    } else {
      // 일별 · 주별 · 월별 — 머리글을 누르면 접기/펼치기
      var order = [];
      var byKey = {};
      threads.forEach(function (thread) {
        var when = kst(thread.at);
        var period = when ? periodOf(when, state.view)
          : { key: state.view + ':unknown', label: '날짜 없음', sub: '' };
        if (!byKey[period.key]) {
          byKey[period.key] = { period: period, threads: [] };
          order.push(byKey[period.key]);
        }
        byKey[period.key].threads.push(thread);
      });
      order.forEach(function (group) { container.appendChild(buildPeriodNode(group)); });
    }
    if (stick) container.scrollTop = container.scrollHeight;
    state.forceBottom = false;
  }

  function render() {
    renderFeed();
    renderLiveBar();
    updateCompose();
    loadBubbleImages();
  }

  // ---------------------------------------------------- 🎙️ 말해서 입력
  var SpeechCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
  var speech = null;

  function setListening(on) {
    state.listening = Boolean(on);
    if (el.micBtn) {
      el.micBtn.classList.toggle('listening', state.listening);
      el.micBtn.setAttribute('aria-pressed', state.listening ? 'true' : 'false');
      el.micBtn.title = state.listening ? '듣는 중 · 눌러서 멈춤' : '말한 내용을 입력창에 받아 적어요 (한국어)';
    }
    if (el.micLabel) el.micLabel.textContent = state.listening ? '듣는 중' : '말하기';
    if (el.micIcon) el.micIcon.textContent = state.listening ? '🔴' : '🎙️';
  }

  function toggleMic() {
    if (!SpeechCtor) {
      toast('이 브라우저는 음성 입력을 지원하지 않아요 · 크롬·삼성 인터넷에서 써 보세요');
      return;
    }
    if (state.listening && speech) {
      try { speech.stop(); } catch (err) { /* ignore */ }
      return;
    }
    startSpeech();
  }

  /** 받아쓴 말을 입력창에 붙인다 — 중간 결과는 끝에 미리 보여 주고, 확정되면 그대로 굳힌다. */
  function paintSpeech(interim) {
    if (!el.input) return;
    var text = String(state.speechBase || '') + String(state.speechFinal || '') + String(interim || '');
    el.input.value = text;
    el.input.scrollTop = el.input.scrollHeight;
  }

  function startSpeech() {
    if (!el.input) return;
    setComposer(false, { persist: false });
    if (!speech) {
      speech = new SpeechCtor();
      speech.lang = 'ko-KR';
      speech.continuous = false;
      speech.interimResults = true;
      speech.maxAlternatives = 1;
      speech.onresult = function (event) {
        var interim = '';
        for (var i = event.resultIndex; i < event.results.length; i += 1) {
          var result = event.results[i];
          if (result.isFinal) state.speechFinal += result[0].transcript;
          else interim += result[0].transcript;
        }
        paintSpeech(interim);
      };
      speech.onerror = function (event) {
        setListening(false);
        var code = event && event.error ? event.error : '';
        if (code === 'not-allowed' || code === 'service-not-allowed') toast('마이크 권한을 허용해 주세요');
        else if (code === 'no-speech') toast('말소리를 못 들었어요 · 다시 눌러 주세요');
        else if (code && code !== 'aborted') toast('음성 입력을 쓰지 못했어요 · ' + code);
      };
      speech.onend = function () {
        setListening(false);
        try { el.input.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
      };
    }
    // 이미 적힌 글이 있으면 뒤에 이어 붙인다
    var existing = String(el.input.value || '');
    state.speechBase = existing && !/\s$/.test(existing) ? existing + ' ' : existing;
    state.speechFinal = '';
    try {
      speech.start();
      setListening(true);
      toast('🎙️ 듣고 있어요 · 말씀하세요');
    } catch (err) {
      setListening(false);
      toast('음성 입력을 시작하지 못했어요 · 잠시 뒤 다시 눌러 주세요');
    }
  }

  // ---------------------------------------------------- 입력창 접기 · 펼치기
  /** 저장된 취향 — null 이면 고른 적 없음 */
  function readComposerPref() {
    try {
      var raw = sessionStorage.getItem(COMPOSER_KEY);
      if (raw === 'collapsed') return true;
      if (raw === 'open') return false;
    } catch (err) { /* 개인정보 보호 모드 */ }
    return null;
  }

  function writeComposerPref(collapsed) {
    state.composerPref = collapsed;
    try { sessionStorage.setItem(COMPOSER_KEY, collapsed ? 'collapsed' : 'open'); } catch (err) { /* ignore */ }
  }

  /** 접힌 바·입력창 위에 보이는 지금 설정 한 줄 */
  function composerSummaryText() {
    var suffix = state.rolePreset !== 'free' ? ' · 🎭 ' + rolePreset(state.rolePreset).label : '';
    if (state.mode === 'meeting') {
      return '🤝 다자 자동 토론 · ' + state.meetingTurns + '턴' +
        (state.meetingMode === 'execute' ? ' · ⚡ 실행까지' : '') + suffix;
    }
    if (state.mode === 'compare') {
      return '⚔️ 각자 답변 비교 · ' + state.compareTargets.length + '개 AI' + suffix;
    }
    return '💬 AI에게 질문 · ' + pickNames(state.askTargets) + suffix;
  }

  function updateComposeSummary() {
    var text = composerSummaryText();
    if (el.composeSummary) el.composeSummary.textContent = text;
    if (el.composeHeadSummary) el.composeHeadSummary.textContent = text;
  }

  /** 입력 영역을 접거나 편다. 접힌 바만 남으면 피드가 화면 거의 전체를 쓴다. */
  function setComposer(collapsed, options) {
    if (!el.composeWrap) return;
    var opts = options || {};
    var next = Boolean(collapsed);
    var changed = state.composerCollapsed !== next;
    state.composerCollapsed = next;
    el.composeWrap.classList.toggle('collapsed', next);
    if (el.composeTab) {
      el.composeTab.setAttribute('aria-expanded', next ? 'false' : 'true');
      el.composeTab.setAttribute('aria-label', next ? '입력창 펼치기' : '입력창 접기');
    }
    if (el.composeCollapse) el.composeCollapse.setAttribute('aria-expanded', next ? 'false' : 'true');
    if (opts.persist !== false) writeComposerPref(next);
    if (changed && !next && opts.focus && el.input) {
      // 접힌 바를 누르면 바로 적을 수 있게 커서를 둔다.
      // 단, 포커스 때문에 시트가 입력줄까지 스크롤되어 맨 위('1. 방식')가 잘리지 않게
      // preventScroll 로 포커스만 주고 스크롤은 맨 위(0)를 유지한다.
      setTimeout(function () {
        try { el.input.focus({ preventScroll: true }); } catch (err) {
          try { el.input.focus(); } catch (err2) { /* ignore */ }
        }
        var card = $('compose-card');
        if (card) card.scrollTop = 0;
      }, 80);
    }
    if (changed && !next) {
      scrollFeedToEnd();
      // 펼치면 맨 위(방식 선택)부터 보이게 — 스크롤이 남아 있으면 첫 카드가 잘린다
      var card = $('compose-card');
      if (card) card.scrollTop = 0;
    }
    updateComposeSummary();
  }

  /** 피드가 바닥 근처일 때만 맨 아래로 — 접거나 펼칠 때 방금 본 대화를 놓치지 않게 */
  function scrollFeedToEnd() {
    if (!el.feed) return;
    var atBottom = el.feed.scrollHeight - el.feed.scrollTop - el.feed.clientHeight < 90;
    if (!atBottom) return;
    el.feed.scrollTop = el.feed.scrollHeight;
    setTimeout(function () {
      if (el.feed) el.feed.scrollTop = el.feed.scrollHeight;
    }, 300);
  }

  // ----------------------------------------------------------- compose UI
  function readTurns() {
    try {
      var raw = parseInt(sessionStorage.getItem(TURNS_KEY) || '', 10);
      if (isFinite(raw) && raw >= TURN_MIN && raw <= TURN_MAX) return raw;
    } catch (err) { /* ignore */ }
    return 4;
  }

  function clampTurns(value) {
    var turns = parseInt(value, 10);
    if (!isFinite(turns)) return 4;
    if (turns < TURN_MIN) return TURN_MIN;
    if (turns > TURN_MAX) return TURN_MAX;
    return turns;
  }

  function writeTurns(turns) {
    state.meetingTurns = clampTurns(turns);
    try { sessionStorage.setItem(TURNS_KEY, String(state.meetingTurns)); } catch (err) { /* ignore */ }
  }

  function normalizeFormats(list) {
    var picked = [];
    (list || []).forEach(function (name) {
      if (FORMATS.indexOf(name) > -1 && picked.indexOf(name) < 0) picked.push(name);
    });
    var rich = picked.filter(function (name) { return name !== 'text'; });
    return rich.length ? rich : ['text'];
  }

  function readSettings() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(SETTINGS_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return;
      if (WORK_MODES.indexOf(raw.mode) > -1) state.mode = raw.mode;
      if (MEETING_MODES.indexOf(raw.meetingMode) > -1) state.meetingMode = raw.meetingMode;
      if (Array.isArray(raw.askTargets)) {
        var ask = raw.askTargets.filter(function (name) { return AI_TARGETS.indexOf(name) > -1; });
        if (ask.length) state.askTargets = ask;
      }
      if (Array.isArray(raw.compareTargets)) {
        var many = raw.compareTargets.filter(function (name) { return AI_TARGETS.indexOf(name) > -1; });
        if (many.length >= 2) state.compareTargets = many;
      }
      if (Array.isArray(raw.formats)) state.formats = normalizeFormats(raw.formats);
      if (ROLE_IDS.indexOf(raw.rolePreset) > -1) state.rolePreset = raw.rolePreset;
    } catch (err) { /* 개인정보 보호 모드 등 — 기본값으로 둔다 */ }
  }

  function saveSettings() {
    try {
      sessionStorage.setItem(SETTINGS_KEY, JSON.stringify({
        mode: state.mode,
        meetingMode: state.meetingMode,
        askTargets: state.askTargets,
        compareTargets: state.compareTargets,
        formats: state.formats,
        rolePreset: state.rolePreset
      }));
    } catch (err) { /* ignore */ }
  }

  function meetingModeText() {
    return state.meetingMode === 'execute' ? '⚡ 실행까지' : '💬 토론만';
  }

  function pickNames(list) {
    return (list || []).map(function (name) { return AI_TARGET_NAMES[name] || name; }).join(' · ');
  }

  /** 지금 방식에서 고르는 AI 목록 */
  function currentPick() {
    return state.mode === 'compare' ? state.compareTargets : state.askTargets;
  }

  function paintFormats() {
    if (!el.formats) return;
    Array.prototype.forEach.call(el.formats.querySelectorAll('[data-format]'), function (btn) {
      var on = state.formats.indexOf(btn.getAttribute('data-format')) > -1;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /** 👥 전체 / 🇰🇷 모두의 AI 2사 / 지우기 — 손가락 한 번으로 대상 바꾸기 */
  function applyMemberPreset(kind) {
    var shown = AI_TARGETS.filter(function (name) { return memberOn(name); });
    var next;
    if (kind === 'all') {
      next = shown.slice();
    } else if (kind === 'modu') {
      next = MODU_TARGETS.filter(function (name) { return memberOn(name); });
      if (!next.length) {
        toast('무료 2사가 지금 꺼져 있어요 · relay 환경변수에서 켜면 바로 참여해요');
        return;
      }
    } else {
      next = state.mode === 'compare' ? ['muse', 'pickle'] : ['pickle'];
    }
    if (state.mode === 'compare' && next.length < 2) {
      next = next.concat(shown.filter(function (name) { return next.indexOf(name) < 0; }));
      next = next.slice(0, 2);
    }
    if (!next.length) return;
    if (state.mode === 'compare') state.compareTargets = next;
    else state.askTargets = next;
    saveSettings();
    paintAiPick();
    updateCompose();
    toast((kind === 'modu' ? '모두의 AI 2사' : kind === 'all' ? '전체 AI' : '기본 선택') +
      ' · ' + pickNames(next));
  }


  function paintAiPick() {
    if (!el.aiPick) return;
    var list = currentPick();
    Array.prototype.forEach.call(el.aiPick.querySelectorAll('[data-ai]'), function (btn) {
      var name = btn.getAttribute('data-ai');
      var on = list.indexOf(name) > -1;
      var ready = memberOn(name);
      btn.classList.toggle('active', on);
      btn.classList.toggle('unavailable', !ready);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var state_ = btn.querySelector('.ai-state');
      if (state_) state_.textContent = ready ? '' : '준비 전';
      btn.title = ready
        ? (AI_TARGET_NAMES[name] || name) + '에게 묻기'
        : (AI_TARGET_NAMES[name] || name) + ' — 키 등록 전이에요(켜면 바로 참여)';
    });
  }

  /** 지금 방식·대상·턴을 입력창 위에 한 줄로 — 누구에게 묻는지 한눈에 보이게. */
  function paintTargetStrip() {
    if (!el.composeTargets) return;
    var mode = state.mode;
    var badges = [];
    function badge(name) {
      var on = memberOn(name);
      return '<span class="t-chip' + (on ? '' : ' off') + ' c-' + name + '">' +
        '<span aria-hidden="true">' + (AI_EMOJI[name] || '🤖') + '</span>' +
        (AI_TARGET_NAMES[name] || name) + '</span>';
    }
    if (mode === 'meeting') {
      meetingMembersList().forEach(function (label) {
        badges.push('<span class="t-chip plain">' + label + '</span>');
      });
    } else if (mode === 'compare') {
      state.compareTargets.forEach(function (name) { badges.push(badge(name)); });
    } else {
      state.askTargets.forEach(function (name) { badges.push(badge(name)); });
    }
    var head = mode === 'meeting'
      ? '🤝 ' + state.meetingTurns + '턴 토론 · ' + badges.length + '명'
      : (mode === 'compare' ? '⚔️ 비교 · ' : '💬 질문 · ') + badges.length + '명';
    el.composeTargets.innerHTML = '<span class="t-head">' + head + '</span>' + badges.join('');
  }

  function paintMode() {
    if (!el.modeCards) return;
    Array.prototype.forEach.call(el.modeCards.querySelectorAll('[data-work-mode]'), function (btn) {
      var on = btn.getAttribute('data-work-mode') === state.mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function paintMeetingMode() {
    if (!el.meetingMode) return;
    Array.prototype.forEach.call(el.meetingMode.querySelectorAll('[data-meeting-mode]'), function (btn) {
      var on = btn.getAttribute('data-meeting-mode') === state.meetingMode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  /** 턴 알약과 직접 입력칸을 현재 회의 턴 수에 맞춘다. */
  function paintTurns() {
    if (!el.turns) return;
    var active = String(state.meetingTurns);
    Array.prototype.forEach.call(el.turns.querySelectorAll('[data-turns]'), function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-turns') === active);
    });
    var custom = el.turns.querySelector('.turns-input');
    if (custom && document.activeElement !== custom) {
      var show = TURN_CHOICES.indexOf(state.meetingTurns) > -1 ? '' : String(state.meetingTurns);
      if (custom.value !== show) {
        custom._autoValue = show;  // 앱이 채운 값 — 사용자가 지운 것과 구분한다
        custom.value = show;
      }
    }
  }

  /** 방식이 바뀌면 필요한 옵션만 보여 준다. */
  function setMode(mode) {
    if (WORK_MODES.indexOf(mode) < 0) return;
    state.mode = mode;
    saveSettings();
    updateCompose();
  }

  /** 출력 형태 칩 — 텍스트만은 단독, 다른 형식을 고르면 텍스트는 빠진다. */
  function toggleFormat(name) {
    if (FORMATS.indexOf(name) < 0) return;
    if (name === 'text') {
      state.formats = ['text'];
    } else {
      var next = state.formats.filter(function (item) { return item !== 'text'; });
      var at = next.indexOf(name);
      if (at > -1) next.splice(at, 1);
      else next.push(name);
      state.formats = normalizeFormats(next);
    }
    saveSettings();
    paintFormats();
    updateCompose();
  }

  /** AI 칩 하나를 켜고 끔(질문은 1개 이상, 각자 비교는 2개 이상을 지킨다). */
  function toggleAiTarget(name) {
    if (AI_TARGETS.indexOf(name) < 0) return;
    if (!memberOn(name) && (MODU_TARGETS.indexOf(name) > -1 || name === 'token_harbor')) {
      toast(AI_TARGET_NAMES[name] + (name === 'token_harbor'
        ? '는 준비 전이에요 · relay에 TOKEN_HARBOR_API_KEY를 넣으면 바로 참여해요'
        : '는 지금 꺼져 있어요 · relay 환경변수에서 켜면 바로 참여해요'));
    }
    var list = currentPick().slice();
    var at = list.indexOf(name);
    if (at > -1) {
      var floor = state.mode === 'compare' ? 2 : 1;
      if (list.length <= floor) {
        toast(state.mode === 'compare' ? '비교하려면 AI를 2개 이상 골라 주세요.' : 'AI를 하나 이상 골라 주세요.');
        return;
      }
      list.splice(at, 1);
    } else {
      list.push(name);
    }
    if (state.mode === 'compare') state.compareTargets = list;
    else state.askTargets = list;
    saveSettings();
    paintAiPick();
    updateCompose();
  }

  /** 방식에 맞춰 문구·버튼 이름·보이는 옵션을 맞춘다. */
  function updateCompose() {
    var mode = state.mode;
    if (el.modeCards) paintMode();
    if (el.pickBlock) el.pickBlock.classList.toggle('hidden', mode === 'meeting');
    if (el.meetingBlock) el.meetingBlock.classList.toggle('hidden', mode !== 'meeting');
    paintAiPick();
    paintTurns();
    paintFormats();
    paintMeetingMode();
    paintRoles();

    if (el.pickTitle) {
      el.pickTitle.textContent = mode === 'compare' ? 'AI별로 답을 비교할 AI' : '누구에게 물어볼까요?';
    }
    if (el.pickHint) {
      el.pickHint.textContent = mode === 'compare'
        ? '2개 이상 · 서로의 답을 보지 않고 각자 답해요'
        : '여러 개 고르면 한 번에 답해요';
    }
    if (el.meetingHelp) {
      el.meetingHelp.textContent = state.meetingMode === 'execute'
        ? '⚡ 실행까지 — 토론 결론을 실제 실행까지 이어가요.'
        : '💬 토론만 — 토론하고 마지막에 결론만 정리해요.';
    }
    if (el.members) el.members.textContent = meetingMembers();
    paintTargetStrip();
    if (el.send) {
      el.send.textContent = mode === 'meeting' ? '토론 시작' : (mode === 'compare' ? '비교 시작' : '질문 보내기');
    }
    if (el.input) {
      if (state.followUp) {
        el.input.placeholder = '앞 대화에 이어서 물어보세요 · 요약이 함께 전달돼요';
      } else if (mode === 'meeting') {
        el.input.placeholder = state.meetingTurns + '턴 회의 주제를 적어 주세요 · ' +
          firstSpeakerName() + '부터, 마지막은 피클이 정리';
      } else if (mode === 'compare') {
        el.input.placeholder = '같은 질문을 여러 AI가 각자 풀어요 · ' + pickNames(state.compareTargets);
      } else {
        el.input.placeholder = pickNames(state.askTargets) + '에게 한 가지만 적어 주세요';
      }
    }
    if (el.hint) {
      if (mode === 'meeting') {
        el.hint.textContent = state.meetingTurns + '턴 · ' + meetingModeText() + ' · ' + meetingMembersList().length + '자';
      } else if (mode === 'compare') {
        el.hint.textContent = '⚔️ ' + state.compareTargets.length + '개 AI가 각자 만들고 나란히 비교해요';
      } else if (state.askTargets.length > 1) {
        el.hint.textContent = state.askTargets.length + '개 AI에게 한 번에 물어요';
      } else if (state.askTargets[0] === 'pickle') {
        el.hint.textContent = '피클이 5분 안에 확인해요';
      } else if (state.askTargets[0] === 'muse') {
        el.hint.textContent = '뮤즈가 60초마다 확인해요';
      } else {
        el.hint.textContent = pickNames(state.askTargets) + '는 바로 답해요';
      }
    }
    updateComposeSummary();
  }

  /** 턴 알약·직접 입력 이벤트 */
  function wireTurns() {
    if (!el.turns) return;
    el.turns.addEventListener('click', function (event) {
      var pill = event.target.closest('[data-turns]');
      if (!pill) return;
      writeTurns(parseInt(pill.getAttribute('data-turns'), 10));
      updateCompose();
    });
    ['input', 'change'].forEach(function (type) {
      el.turns.addEventListener(type, function (event) {
        if (!event.target.classList || !event.target.classList.contains('turns-input')) return;
        if (type === 'input') event.target._autoValue = null;  // 사용자가 직접 고친 값
        // change 는 blur 뒤에 따라오는데, blur 가 이미 값을 확정하고 입력칸을 비워 두었을 수 있다
        // — 빈 값으로 다시 덮어쓰지 않는다(예전: 200 확정 직후 change 가 와서 4턴으로 되돌림)
        if (type === 'change' && !String(event.target.value || '').trim()) return;
        applyCustomTurns(type === 'change');
      });
    });
    el.turns.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      if (!event.target.classList || !event.target.classList.contains('turns-input')) return;
      event.preventDefault();
      applyCustomTurns(true);
    });
    el.turns.addEventListener('blur', function (event) {
      if (event.target.classList && event.target.classList.contains('turns-input')) {
        applyCustomTurns(true);
      }
    }, true);
  }

  /** 직접 입력칸 값을 반영한다. commit=false면 범위 안의 값만 바로 적용하고,
   *  타자를 칠 때마다 입력칸을 다시 쓰지 않는다(200을 치는 중 20에서 끊겨 20턴이 되던 버그). */
  function applyCustomTurns(commit) {
    var custom = el.turns && el.turns.querySelector('.turns-input');
    if (!custom) return;
    var raw = String(custom.value || '').trim();
    if (!raw) {
      // 앱이 비워 둔 입력칸(확정 직후 paintTurns)은 다시 커밋하지 않는다(4턴으로 덮어쓰기 방지)
      if (commit && custom._autoValue !== '') { writeTurns(4); paintTurns(); updateCompose(); }
      return;
    }
    var parsed = parseInt(raw, 10);
    if (!isFinite(parsed)) {
      if (commit) { writeTurns(4); paintTurns(); updateCompose(); }
      return;
    }
    if (commit) {
      // 확정할 때: 0 이하면 기본 4턴, 범위 밖은 2~500으로 맞춘다(예: 999 → 500)
      var safe = parsed <= 0 ? 4 : clampTurns(parsed);
      writeTurns(safe);
      paintTurns();
      updateCompose();
      if (safe !== parsed) {
        // 입력칸에도 실제로 적용된 숫자를 보여 준다(예: 999 → 500). 입력칸을 비우지는 않는다
        // — 바로 뒤에 오는 blur/change 가 빈 값을 기본 4턴으로 되돌리지 않게.
        custom.value = String(safe);
        toast('턴 수는 ' + TURN_MIN + '~' + TURN_MAX + ' 사이로 맞췄어요 · ' + safe + '턴');
      }
      return;
    }
    if (parsed >= TURN_MIN && parsed <= TURN_MAX) {
      writeTurns(parsed);
      updateCompose();
    }
  }

  /** 보내기 직전에 직접 입력칸에 남은 숫자를 한 번 더 확정한다(입력 후 바로 전송·엔터를 눌러도). */
  function finalizeTurnsInput() {
    var custom = el.turns && el.turns.querySelector('.turns-input');
    if (!custom) return;
    var raw = String(custom.value || '').trim();
    if (!raw) return;
    var parsed = parseInt(raw, 10);
    if (!isFinite(parsed) || parsed <= 0) { writeTurns(4); return; }
    writeTurns(clampTurns(parsed));
  }

  // ------------------------------------------------------- 이미지 첨부
  function setAttachPreview(att) {
    var preview = el.attachPreview;
    if (!preview) return;
    if (!att) {
      preview.classList.add('hidden');
      if (el.attachThumb) el.attachThumb.removeAttribute('src');
      if (el.attachName) el.attachName.textContent = '';
      return;
    }
    if (el.attachThumb) el.attachThumb.src = att.dataUrl;
    if (el.attachName) el.attachName.textContent = att.name || '이미지';
    preview.classList.remove('hidden');
  }

  function clearAttachment() {
    state.attachment = null;
    if (el.attachFile) el.attachFile.value = '';
    setAttachPreview(null);
  }

  /** 긴 변 1024px·JPEG 0.78 로 줄인 data URL 을 만든다(너무 크면 단계적으로 더 줄임). */
  function prepareImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || '')) {
        reject(new Error('이미지 파일만 보낼 수 있어요.'));
        return;
      }
      if (file.size > 25 * 1024 * 1024) {
        reject(new Error('이미지가 너무 커요 (25MB 이하).'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('이미지를 읽지 못했어요.')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('이미지를 열지 못했어요.')); };
        img.onload = function () {
          var attempts = [
            { side: IMAGE_MAX_SIDE, quality: IMAGE_QUALITY },
            { side: IMAGE_MAX_SIDE, quality: 0.66 },
            { side: 900, quality: 0.6 },
            { side: 768, quality: 0.55 }
          ];
          var result = '';
          for (var i = 0; i < attempts.length; i += 1) {
            result = drawResized(img, attempts[i].side, attempts[i].quality);
            if (result && result.length <= IMAGE_MAX_CHARS) break;
          }
          if (!result || result.length > IMAGE_MAX_CHARS) {
            reject(new Error('이미지를 충분히 줄이지 못했어요. 다른 사진으로 해 주세요.'));
            return;
          }
          resolve({ dataUrl: result, name: oneLine(file.name || '이미지', 24) });
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function drawResized(img, maxSide, quality) {
    var width = img.naturalWidth || img.width;
    var height = img.naturalHeight || img.height;
    if (!width || !height) return '';
    var scale = Math.min(1, maxSide / Math.max(width, height));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    var ctx = canvas.getContext('2d');
    if (!ctx) return '';
    // 투명 PNG 를 JPEG 로 바꾸면 검게 나오므로 흰 바탕을 깖다
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    try {
      return canvas.toDataURL('image/jpeg', quality);
    } catch (err) {
      return '';
    }
  }

  function pickImage(file) {
    if (!file) return;
    toast('이미지를 준비하는 중이에요…');
    prepareImage(file)
      .then(function (att) {
        state.attachment = att;
        setAttachPreview(att);
        toast('이미지를 첨부했어요 · 보내기를 누르면 함께 전달돼요');
      })
      .catch(function (err) { toast(err.message || '이미지를 첨부하지 못했어요.'); });
  }

  function wireAttach() {
    if (!el.attachBtn || !el.attachFile) return;
    el.attachBtn.addEventListener('click', function () { el.attachFile.click(); });
    el.attachFile.addEventListener('change', function () {
      var file = el.attachFile.files && el.attachFile.files[0];
      el.attachFile.value = '';
      pickImage(file);
    });
    if (el.attachCancel) el.attachCancel.addEventListener('click', clearAttachment);
    setAttachPreview(state.attachment);
  }

  /** 지금 화면에서 보낼 요청 본문을 만든다(방식별). */
  function buildRequest(message, hasAttachment) {
    var body = { message: message, output_formats: state.formats.slice() };
    if (hasAttachment) body.image_data_url = state.attachment.dataUrl;
    // 🎭 역할 배정 — 자유가 아니면 모든 방식에 같이 보낸다
    if (state.rolePreset !== 'free') body.role_preset = state.rolePreset;
    // 💬 이어서 묻기 — 앞 대화 맥락을 프롬프트 앞에 붙인다(서버가 [이전 대화 맥락] 으로 넣는다)
    if (state.followUp) {
      if (state.followUp.summary) body.context_summary = state.followUp.summary;
      if (state.followUp.parent_id) body.parent_id = state.followUp.parent_id;
    }

    if (state.mode === 'meeting') {
      body.target = 'meeting';
      body.meeting_turns = state.meetingTurns;
      body.include_gemini = true;
      body.include_groq = true;
      body.include_zai = true;
      body.include_qwen = memberOn('qwen');
      body.include_token_harbor = memberOn('token_harbor');
      // 무료 '모두의 AI' 2사 — 서버가 health 로 알려 준 준비 상태대로 보낸다
      body.include_adot = memberOn('adot');
      body.include_eeum = memberOn('eeum');
      body.mode = state.meetingMode;
      return { url: '/api/muse-chat/meeting', body: body };
    }
    if (state.mode === 'compare') {
      if (state.compareTargets.length < 2) return { error: '각자 비교는 AI를 2개 이상 골라 주세요.' };
      body.targets = state.compareTargets.slice();
      return { url: '/api/muse-chat/compare', body: body };
    }
    if (!state.askTargets.length) return { error: '질문할 AI를 골라 주세요.' };
    if (state.askTargets.length === 1) {
      // 한 명이면 그 AI 앞으로 바로 보낸다(대화에 말풍선으로 보인다)
      body.target = state.askTargets[0];
    } else {
      body.targets = state.askTargets.slice();
    }
    return { url: '/api/muse-chat/ask', body: body };
  }

  function submit() {
    var attachment = state.attachment || null;
    var message = String(el.input.value || '').trim();
    if (!message && !attachment) { toast('보낼 내용을 적어 주세요.'); return; }
    if (!message) message = IMAGE_DEFAULT_TEXT;  // 이미지만 보내도 기본 문구로 전달
    if (state.sending) return;

    // 회의면 직접 입력칸에 적어 둔 턴 수를 먼저 확정한다(200 입력 직후 바로 보내도 200 그대로)
    if (state.mode === 'meeting') finalizeTurnsInput();

    var request = buildRequest(message, Boolean(attachment));
    if (request.error) { toast(request.error); return; }

    state.sending = true;
    el.send.disabled = true;
    state.forceBottom = true;  // 방금 보낸 말풍선이 바로 보이게

    api(request.url, { method: 'POST', body: request.body })
      .then(function (data) {
        el.input.value = '';
        setComposer(true);  // 보낸 뒤에는 바로 대화를 넓게 본다(다시 펼치면 됨)
        clearFollowUp(true);  // 보냈으니 맥락 인용은 접는다
        if (attachment) {
          // 방금 보낸 이미지는 다시 받지 않고 바로 그린다
          var sent = (data && data.items) || (data && data.item ? [data.item] : []);
          sent.forEach(function (item) {
            if (item && item.id && item.image_data_url) state.images[item.id] = item.image_data_url;
          });
          clearAttachment();
        }
        return sync(true, true);
      })
      .then(function () {
        // 바로 답하는 AI를 위해 짧게 한 번 더 맞춘다(3초 폴링이 나머지를 따라온다)
        setTimeout(function () { sync(true); }, 1200);
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('보내지 못했어요: ' + err.message);
      })
      .then(function () {
        state.sending = false;
        el.send.disabled = false;
      });
  }

  // --------------------------------------------------------------- wiring
  function wire() {
    el.login = $('login-screen');
    el.app = $('app-screen');
    el.loginError = $('login-error');
    el.setupWarning = $('setup-warning');
    el.googleButton = $('google-button');
    el.email = $('user-email');
    el.toast = $('toast');
    el.modeCards = $('mode-cards');
    el.pickBlock = $('pick-block');
    el.pickTitle = $('pick-title');
    el.pickHint = $('pick-hint');
    el.aiPick = $('ai-pick');
    el.memberQuick = $('member-quick');
    el.memberHelp = $('member-help');
    el.composeTargets = $('compose-targets');
    el.meetingBlock = $('meeting-block');
    el.turns = $('turns');
    el.meetingMode = $('meeting-mode');
    el.meetingHelp = $('meeting-help');
    el.members = $('members');
    el.formats = $('formats');
    el.input = $('input');
    el.send = $('send');
    el.hint = $('hint');
    el.feed = $('feed');
    el.liveBar = $('live-bar');
    el.refreshBtn = $('refresh-btn');
    el.syncTime = $('sync-time');
    el.attachBtn = $('attach-btn');
    el.attachFile = $('attach-file');
    el.attachPreview = $('attach-preview');
    el.attachThumb = $('attach-thumb');
    el.attachName = $('attach-name');
    el.attachCancel = $('attach-cancel');
    el.lightbox = $('lightbox');
    el.lightboxImg = $('lightbox-img');
    el.lightboxClose = $('lightbox-close');
    el.lightboxCaption = $('lightbox-caption');
    el.lightboxSave = $('lightbox-save');
    // ✋ 중간 개입 모달
    el.interjectModal = $('interject-modal');
    el.interjectContext = $('interject-context');
    el.interjectChips = $('interject-chips');
    el.interjectInput = $('interject-input');
    el.interjectSend = $('interject-send');
    el.interjectClose = $('interject-close');
    el.interjectCancel = $('interject-cancel');
    el.composeWrap = $('compose-wrap');
    el.composeTab = $('compose-tab');
    el.composeSummary = $('compose-summary');
    el.composeHeadSummary = $('compose-head-summary');
    el.composeCollapse = $('compose-collapse');
    // 🎭 역할 · 💬 칩 · 이어서 묻기 · 🚀 실행
    el.rolePills = $('role-pills');
    el.roleHelp = $('role-help');
    el.quickChips = $('quick-chips');
    el.quickRow = $('quick-row');
    el.quickEdit = $('quick-edit');
    el.quickReset = $('quick-reset');
    el.quickAdd = $('quick-add');
    el.quickAddTitle = $('quick-add-title');
    el.quickLabel = $('quick-label');
    el.quickText = $('quick-text');
    el.quickSave = $('quick-save');
    el.quickCancel = $('quick-cancel');
    el.followUpBox = $('followup-box');
    el.followUpLabel = $('followup-label');
    el.followUpSummary = $('followup-summary');
    el.followUpClear = $('followup-clear');
    el.executeModal = $('execute-modal');
    el.executeQuote = $('execute-quote');
    el.executeMemo = $('execute-memo');
    el.executeSend = $('execute-send');
    el.executeClose = $('execute-close');
    el.executeCancel = $('execute-cancel');
    el.notionModal = $('notion-modal');
    el.notionQuote = $('notion-quote');
    el.notionSend = $('notion-send');
    el.notionClose = $('notion-close');
    el.notionCancel = $('notion-cancel');
    // 보기 도구 · 삭제 내역 · 보관함 · 백업
    el.viewModes = $('view-modes');
    el.starFilter = $('star-filter');
    el.feedSearch = $('feed-search');
    el.searchClear = $('search-clear');
    el.feedCount = $('feed-count');
    el.feedNote = $('feed-note');
    el.trashBtn = $('trash-btn');
    el.archiveBtn = $('archive-btn');
    el.backupBtn = $('backup-btn');
    el.backupMenu = $('backup-menu');
    el.trashDrawer = $('trash-drawer');
    el.trashList = $('trash-list');
    el.trashSummary = $('trash-summary');
    el.trashCount = $('trash-count');
    el.notifyBtn = $('notify-btn');
    el.micBtn = $('mic-btn');
    el.micLabel = $('mic-label');
    el.micIcon = $('mic-icon');
    el.trashClose = $('trash-close');
    el.trashDone = $('trash-done');
    el.trashEmpty = $('trash-empty');

    state.meetingTurns = readTurns();
    state.view = readView();
    state.stars = readStars();
    state.archive = readArchive();
    state.localDeletes = readLocalDeletes();
    state.purged = readPurged();
    // 이미 영구히 지운 내역은 저장소에서도 정리한다
    var keptDeletes = state.localDeletes.filter(function (entry) {
      return !state.purged[entry.id] && !entry.purged;
    });
    if (keptDeletes.length !== state.localDeletes.length) {
      state.localDeletes = keptDeletes;
      saveLocalDeletes();
    }
    state.pins = readPins();
    state.muteNotify = readNotifyMute();
    paintTrashBadge();
    paintNotify();
    readSettings();
    state.quickChips = readQuickChips();
    saveQuickChips();  // v1(내 칩만) → v2(전체 목록)로 한 번 옮겨 담는다
    state.composerPref = readComposerPref();
    setComposer(state.composerPref === true, { persist: false });
    paintViews();
    paintStarFilter();
    paintRoles();
    renderQuickChips();
    renderFollowUp();

    // 보기 방식 · ⭐ 중요만 · 검색
    if (el.viewModes) {
      el.viewModes.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-view]');
        if (chip) setView(chip.getAttribute('data-view'));
      });
    }
    if (el.starFilter) {
      el.starFilter.addEventListener('click', function () {
        state.starOnly = !state.starOnly;
        paintStarFilter();
        renderFeed();
      });
    }
    if (el.feedSearch) {
      var searchTimer = null;
      var applySearch = function () {
        state.query = el.feedSearch.value || '';
        if (el.searchClear) el.searchClear.classList.toggle('hidden', !state.query);
        renderFeed();
      };
      el.feedSearch.addEventListener('input', function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applySearch, 120);
      });
      el.feedSearch.addEventListener('search', applySearch);
      el.feedSearch.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { el.feedSearch.value = ''; applySearch(); }
      });
    }
    if (el.searchClear) {
      el.searchClear.addEventListener('click', function () {
        if (el.feedSearch) el.feedSearch.value = '';
        state.query = '';
        el.searchClear.classList.add('hidden');
        renderFeed();
      });
    }
    // 🗂️ 삭제 내역 서랍
    if (el.trashBtn) el.trashBtn.addEventListener('click', openTrash);
    if (el.notifyBtn) el.notifyBtn.addEventListener('click', toggleNotify);
    if (el.micBtn) el.micBtn.addEventListener('click', toggleMic);
    if (el.trashClose) el.trashClose.addEventListener('click', closeTrash);
    if (el.trashDone) el.trashDone.addEventListener('click', closeTrash);
    if (el.trashEmpty) el.trashEmpty.addEventListener('click', function () { purgeTrash(null); });
    if (el.trashDrawer) {
      el.trashDrawer.addEventListener('click', function (event) {
        if (event.target === el.trashDrawer) closeTrash();
      });
    }
    // 🗄️ 보관함 · 💾 백업
    if (el.archiveBtn) {
      el.archiveBtn.addEventListener('click', function () { setArchiveView(!state.showArchive); });
    }
    if (el.backupBtn && el.backupMenu) {
      el.backupBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        var willOpen = el.backupMenu.classList.contains('hidden');
        el.backupMenu.classList.toggle('hidden', !willOpen);
        el.backupBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
      el.backupMenu.addEventListener('click', function (event) {
        var btn = event.target.closest('[data-export]');
        if (!btn) return;
        el.backupMenu.classList.add('hidden');
        el.backupBtn.setAttribute('aria-expanded', 'false');
        exportChat(btn.getAttribute('data-export'));
      });
      document.addEventListener('click', function (event) {
        if (el.backupMenu.classList.contains('hidden')) return;
        if (el.backupMenu.contains(event.target) || el.backupBtn.contains(event.target)) return;
        el.backupMenu.classList.add('hidden');
        el.backupBtn.setAttribute('aria-expanded', 'false');
      });
    }

    // 방식 3가지
    if (el.modeCards) {
      el.modeCards.addEventListener('click', function (event) {
        var card = event.target.closest('[data-work-mode]');
        if (!card) return;
        setMode(card.getAttribute('data-work-mode'));
      });
    }
    if (el.aiPick) {
      el.aiPick.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-ai]');
        if (!chip) return;
        toggleAiTarget(chip.getAttribute('data-ai'));
      });
    }
    // 👥 전체 / 🇰🇷 모두의 AI 2사 / 지우기
    if (el.memberQuick) {
      el.memberQuick.addEventListener('click', function (event) {
        var pick = event.target.closest('[data-select]');
        if (!pick) return;
        applyMemberPreset(pick.getAttribute('data-select'));
      });
    }
    // 💬 토론만 / ⚡ 실행까지
    if (el.meetingMode) {
      el.meetingMode.addEventListener('click', function (event) {
        var seg = event.target.closest('[data-meeting-mode]');
        if (!seg) return;
        var mode = seg.getAttribute('data-meeting-mode');
        if (MEETING_MODES.indexOf(mode) < 0) return;
        state.meetingMode = mode;
        saveSettings();
        updateCompose();
      });
    }
    // 출력 형태 칩(📝·📊·💻·💬·📐·🖼️)
    if (el.formats) {
      el.formats.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-format]');
        if (!chip) return;
        toggleFormat(chip.getAttribute('data-format'));
      });
    }
    wireTurns();
    wireAttach();

    // 🎭 역할 배정
    if (el.rolePills) {
      el.rolePills.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-role]');
        if (!chip) return;
        setRole(chip.getAttribute('data-role'));
      });
    }
    // 💬 자주 쓰는 질문 칩 — 편집(기본 칩 포함 수정·삭제) · 새 칩 · 기본 복원
    if (el.quickEdit) {
      el.quickEdit.addEventListener('click', function () { setQuickEditing(!state.quickEditing); });
    }
    if (el.quickReset) el.quickReset.addEventListener('click', resetQuickChips);
    if (el.quickSave) el.quickSave.addEventListener('click', saveQuickChip);
    if (el.quickCancel) el.quickCancel.addEventListener('click', closeQuickForm);
    [el.quickLabel, el.quickText].forEach(function (input) {
      if (!input) return;
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          // 칩 이름에서 Enter → 질문 내용으로 이동, 질문 내용에서 Enter → 저장
          if (input === el.quickLabel && el.quickText && !String(el.quickText.value || '').trim()) {
            el.quickText.focus();
          } else {
            saveQuickChip();
          }
        }
        if (event.key === 'Escape') closeQuickForm();
      });
    });
    // 💬 이어서 묻기 — 인용 박스 닫기
    if (el.followUpClear) el.followUpClear.addEventListener('click', function () { clearFollowUp(false); });
    // 🚀 실행 맡기기 모달
    if (el.executeSend) el.executeSend.addEventListener('click', submitExecute);
    if (el.executeClose) el.executeClose.addEventListener('click', closeExecute);
    if (el.executeCancel) el.executeCancel.addEventListener('click', closeExecute);
    if (el.executeModal) {
      el.executeModal.addEventListener('click', function (event) {
        if (event.target === el.executeModal) closeExecute();
      });
    }
    // 📝 노션에 저장 모달
    if (el.notionSend) el.notionSend.addEventListener('click', submitNotion);
    if (el.notionClose) el.notionClose.addEventListener('click', closeNotion);
    if (el.notionCancel) el.notionCancel.addEventListener('click', closeNotion);
    if (el.notionModal) {
      el.notionModal.addEventListener('click', function (event) {
        if (event.target === el.notionModal) closeNotion();
      });
    }

    el.send.addEventListener('click', submit);

    // 입력창 접기 · 펼치기
    if (el.composeTab) {
      el.composeTab.addEventListener('click', function () { setComposer(false, { focus: true }); });
    }
    if (el.composeCollapse) {
      el.composeCollapse.addEventListener('click', function () { setComposer(true); });
    }

    if (el.lightbox) {
      el.lightbox.addEventListener('click', function (event) {
        if (event.target === el.lightbox || event.target === el.lightboxClose) closeLightbox();
      });
    }
    if (el.lightboxSave) {
      el.lightboxSave.addEventListener('click', function (event) {
        event.stopPropagation();
        if (el.lightbox) downloadMedia(el.lightbox._url, el.lightbox._caption || 'ai-office-image');
      });
    }
    // ✋ 중간 개입 모달
    if (el.interjectSend) el.interjectSend.addEventListener('click', submitInterject);
    if (el.interjectClose) el.interjectClose.addEventListener('click', closeInterject);
    if (el.interjectCancel) el.interjectCancel.addEventListener('click', closeInterject);
    if (el.interjectModal) {
      el.interjectModal.addEventListener('click', function (event) {
        if (event.target === el.interjectModal) closeInterject();
      });
    }
    if (el.interjectChips) {
      el.interjectChips.addEventListener('click', function (event) {
        var chip = event.target.closest('[data-interject]');
        if (!chip) return;
        if (el.interjectInput) {
          el.interjectInput.value = chip.getAttribute('data-interject') || '';
          try { el.interjectInput.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
        }
      });
    }
    if (el.interjectInput) {
      el.interjectInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          submitInterject();
        }
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        closeLightbox();
        if (state.diagramOpen) closeDiagramModal();
        if (el.interjectModal && !el.interjectModal.classList.contains('hidden')) closeInterject();
        if (state.trashOpen) closeTrash();
        if (state.executeThread || (el.executeModal && !el.executeModal.classList.contains('hidden'))) {
          closeExecute();
        }
        if (state.notionThread || (el.notionModal && !el.notionModal.classList.contains('hidden'))) {
          closeNotion();
        }
      }
    });

    el.input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        el.send.click();
      }
    });

    $('logout-btn').addEventListener('click', function () { signOut(''); });
    if (el.refreshBtn) el.refreshBtn.addEventListener('click', manualRefresh);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        // 화면에서 벗어나면 빠른 폴링을 멈추고 15초에 한 번만 받는다(새 답변 알림용)
        if (state.timer) { clearInterval(state.timer); state.timer = null; }
        if (state.hiddenTimer) clearInterval(state.hiddenTimer);
        state.hiddenTimer = state.token
          ? setInterval(function () { sync(true); }, HIDDEN_POLL_MS)
          : null;
        return;
      }
      clearNewReplyTitle();
      if (!state.token) return;
      restartPolling();
      sync(true, true);  // 돌아오면 즉시 한 번 맞춘다
    });
    // 페이지를 다시 만지면 [새 답변] 제목을 원래대로 돌린다
    ['pointerdown', 'keydown'].forEach(function (type) {
      document.addEventListener(type, clearNewReplyTitle, { passive: true });
    });
  }

  function boot() {
    if (state.booted) return;
    state.booted = true;
    wire();
    var session = loadSession();
    if (!configured()) { showLogin(''); return; }
    if (session) {
      state.token = session.token;
      state.email = session.email;
      enterApp();
    } else {
      showLogin('');
    }
    updateCompose();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* PWA — 서비스워커 등록 (안드로이드 크롬 '앱 설치' 조건 + 오프라인 대비)
     sw.js는 같은 출처의 /ai-office-web/ 정적 파일만 network-first로 다루고,
     외부 도메인(중계 서버·Google OAuth·CDN)은 가로채지도 캐시하지도 않는다. */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function (err) {
        if (window.console && console.warn) console.warn('서비스워커 등록 실패', err);
      });
    });
  }
})();
