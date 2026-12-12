/* AI 비서실 대시보드 — 순수 자바스크립트, 빌드 없음.
 * 비밀키는 이 파일에 없습니다. RELAY_URL / GOOGLE_CLIENT_ID 만 config.js 에서 읽습니다.
 */
(function () {
  'use strict';

  var CONFIG = window.AI_OFFICE_CONFIG || {};
  var RELAY_URL = String(CONFIG.RELAY_URL || '').trim().replace(/\/+$/, '');
  var GOOGLE_CLIENT_ID = String(CONFIG.GOOGLE_CLIENT_ID || '').trim();

  var SESSION_KEY = 'ai-office-session';
  var TURNS_KEY = 'ai-office-meeting-turns';
  var TURN_CHOICES = [4, 6, 8, 20, 100];
  var TURN_MIN = 2;
  var TURN_MAX = 100;
  // 자동 회의는 4자(Groq · 제미나이 · 메타 뮤즈 · 피클)로 연다 — 화면에 체크박스가 없다.
  // 서버에 GROQ_API_KEY가 없으면 서버가 3자로 열고, 화면도 /api/health를 보고 맞춘다.
  var MEETING_MEMBERS_4 = '4자 토론 (제미나이 · Groq · 메타 뮤즈 · 피클)';
  var MEETING_MEMBERS_3 = '3자 토론 (제미나이 · 메타 뮤즈 · 피클)';
  // 발화자 이름·말풍선 색 구분
  var SPEAKERS = { pickle: '피클 AI', gemini: '제미나이', groq: 'Groq' };
  var AGENTS = { pickle: 'pickle', gemini: 'gemini', groq: 'groq' };
  var OFFICE_POLL_MS = 25000;
  var ROOM_POLL_MS = 28000;

  var state = {
    token: '',
    email: '',
    items: [],
    ackedIds: {},
    officeTarget: 'pickle',
    roomMode: 'once',
    meetingTurns: 4,
    compact: false,
    activeTab: 'office',
    timer: null,
    sending: false,
    booted: false,
    // true=Groq 포함, false=서버에 GROQ_API_KEY 없음, null=아직 모름(포함으로 본다)
    groqOn: null
  };

  var el = {};

  // ------------------------------------------------------------ helpers
  function $(id) { return document.getElementById(id); }

  function configured() {
    return Boolean(RELAY_URL && GOOGLE_CLIENT_ID) &&
      RELAY_URL.indexOf('YOUR-') === -1 &&
      GOOGLE_CLIENT_ID.indexOf('YOUR-') === -1;
  }

  function toast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.classList.add('hidden'); }, 2600);
  }

  function speakerName(source) {
    return SPEAKERS[source] || '메타 뮤즈';
  }

  /** 지금 회의에 Groq이 들어오는지 (모르면 들어오는 것으로 본다) */
  function groqOn() {
    return state.groqOn !== false;
  }

  function meetingMembers() {
    return groqOn() ? MEETING_MEMBERS_4 : MEETING_MEMBERS_3;
  }

  /** 1턴을 맡는 AI 이름 (서버도 Groq → 제미나이 순) */
  function firstSpeaker() {
    return groqOn() ? 'Groq이 먼저 답해요' : '제미나이가 먼저 답해요';
  }

  function agentClass(source) {
    return AGENTS[source] || 'muse';
  }

  function isMeeting(item) {
    return Number(item.max_turns || 1) >= 2;
  }

  /** "[자동 회의 1/4] 주제: ..." 머리말을 떼고 주제 원문만 남긴다. */
  function stripHeader(text) {
    return String(text || '').replace(/^\[자동 회의\s*\d+\s*\/\s*\d+\]\s*주제\s*:\s*/, '').trim();
  }

  function oneLine(text, limit) {
    var body = String(text || '').replace(/\s+/g, ' ').trim();
    return body.length > limit ? body.slice(0, limit) + '…' : body;
  }

  // ------------------------------------------------------------ session
  function loadSession() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !parsed.token) return null;
      if (parsed.exp && Date.now() > parsed.exp) {
        sessionStorage.removeItem(SESSION_KEY);
        return null;
      }
      return parsed;
    } catch (err) {
      return null;
    }
  }

  function saveSession(payload) {
    var exp = payload.expires_at ? Date.parse(payload.expires_at) : Date.now() + 24 * 3600 * 1000;
    var session = { token: payload.session_token, email: payload.email || '', exp: exp };
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (err) { /* private mode */ }
    return session;
  }

  function clearSession() {
    state.token = '';
    state.email = '';
    state.items = [];
    state.ackedIds = {};
    try { sessionStorage.removeItem(SESSION_KEY); } catch (err) { /* ignore */ }
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
  }

  // ---------------------------------------------------------------- api
  function api(path, options) {
    options = options || {};
    var headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    var init = { method: options.method || 'GET', headers: headers };
    if (options.body) init.body = JSON.stringify(options.body);
    return fetch(RELAY_URL + path, init).then(function (res) {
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
    (state.activeTab === 'room' ? el.roomInput : el.officeInput).focus({ preventScroll: true });
    sync(true);
    loadHealth();
    restartPolling();
  }

  /** /api/health로 Groq(그리고 제미나이) 준비 상태를 확인해 안내를 맞춘다. */
  function loadHealth() {
    if (!RELAY_URL) return Promise.resolve();
    return fetch(RELAY_URL + '/api/health')
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || typeof data !== 'object') return;
        state.groqOn = Boolean(data.groq_configured);
        updatePlaceholders();
      })
      .catch(function () { /* 상태를 못 읽으면 4자 안내 그대로 */ });
  }

  function restartPolling() {
    if (state.timer) clearInterval(state.timer);
    var period = state.activeTab === 'room' ? ROOM_POLL_MS : OFFICE_POLL_MS;
    state.timer = setInterval(function () { sync(true); }, period);
  }

  function switchTab(tab) {
    state.activeTab = tab;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (node) {
      var active = node.getAttribute('data-tab') === tab;
      node.classList.toggle('active', active);
      node.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    el.tabOffice.classList.toggle('hidden', tab !== 'office');
    el.tabRoom.classList.toggle('hidden', tab !== 'room');
    render();
    restartPolling();
  }

  // --------------------------------------------------------------- sync
  function sync(quiet) {
    if (!state.token) return Promise.resolve();
    return api('/api/muse-chat/feed?limit=200')
      .then(function (data) {
        state.items = Array.isArray(data.items) ? data.items : [];
        render();
        ackVisible();
      })
      .catch(function (err) {
        if (err.code === 'unauthorized') return;
        if (!quiet) toast('동기화 실패: ' + err.message);
      });
  }

  function ackVisible() {
    var pendingIds = [];
    state.items.forEach(function (item) {
      if (!item.acked && !state.ackedIds[item.id]) pendingIds.push(item.id);
    });
    if (!pendingIds.length) return;
    pendingIds.slice(0, 50).forEach(function (id) { state.ackedIds[id] = true; });
    api('/api/muse-chat/ack', { method: 'POST', body: { ids: pendingIds.slice(0, 50) } })
      .catch(function () {
        pendingIds.forEach(function (id) { delete state.ackedIds[id]; });
      });
  }

  // ------------------------------------------------------------- render
  function node(tag, className, text) {
    var created = document.createElement(tag);
    if (className) created.className = className;
    if (text !== undefined && text !== null) created.textContent = text;
    return created;
  }

  function bubbleRow(kind, text, chip, speaker) {
    var row = node('div', 'row ' + kind);
    if (kind.indexOf('me') !== 0) {
      row.appendChild(node('div', 'speaker', speaker || '메타 뮤즈'));
    }
    var bubble = node('div', 'bubble', text);
    if (chip) bubble.appendChild(node('span', 'chip', chip));
    row.appendChild(bubble);
    return row;
  }

  function badgeLine(text) {
    return node('div', 'badge-line', text);
  }

  function statusLine(text) {
    var line = node('div', 'status-line');
    line.appendChild(node('span', 'dot'));
    line.appendChild(document.createTextNode(text));
    return line;
  }

  function buildItem(item, compact) {
    var frag = document.createDocumentFragment();
    var meeting = isMeeting(item);
    var turnChip = meeting ? '자동 회의 ' + item.turn_index + '/' + item.max_turns : '';

    if (item.origin === 'user') {
      frag.appendChild(bubbleRow('me', stripHeader(item.message), turnChip));
      if (item.status === 'pending' && !compact) {
        frag.appendChild(statusLine('다음 답변을 기다려요 · ' + speakerName(item.source)));
      }
    } else if (meeting && !compact) {
      frag.appendChild(badgeLine('💬 회의 ' + item.turn_index + '/' + item.max_turns +
        ' · ' + speakerName(item.source) + '에게 전달 중'));
      if (item.status === 'pending') {
        frag.appendChild(statusLine('다음 답변을 기다려요 · ' + speakerName(item.source)));
      }
    }

    if (item.reply) {
      frag.appendChild(bubbleRow('agent ' + agentClass(item.source), item.reply, '', speakerName(item.source)));
    }
    return frag;
  }

  function emptyState(which) {
    var box = node('div', 'feed-empty');
    if (which === 'room') {
      box.innerHTML = state.roomMode === 'meeting'
        ? '아직 회의가 없어요.<br>주제를 적으면 ' + meetingMembers() + '로 토론해요.<br>' +
          (groqOn() ? 'Groq이' : '제미나이가') + ' 먼저 답하고, 그다음은 직전 발언자를 뺀 나머지가 무작위로 이어요.'
        : '아직 대화가 없어요.<br>피클 AI에게 한 가지만 물어보세요.';
    } else {
      box.innerHTML = '아직 지시가 없어요.<br>대상을 고르고 한 가지만 적어 주세요.';
    }
    return box;
  }

  function renderInto(container, which) {
    if (!container) return;
    var stick = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
    container.innerHTML = '';
    var compact = which === 'room' && state.compact;
    var items = state.items.slice();
    if (which === 'office') {
      // 비서실 지시 탭은 사용자가 낸 지시만 보여 준다(회의 중계 턴은 채팅방에서).
      items = items.filter(function (item) { return item.origin === 'user'; });
    }
    if (!items.length) {
      container.appendChild(emptyState(which));
      return;
    }
    items.forEach(function (item) {
      container.appendChild(buildItem(item, compact));
    });
    if (stick) container.scrollTop = container.scrollHeight;
  }

  function render() {
    renderInto(el.officeFeed, 'office');
    renderInto(el.roomFeed, 'room');
    updatePlaceholders();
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

  /** 회의 구성원·순서 안내 문구 (구성원 이름은 안내 뱃지가 보여 준다) */
  function meetingChain() {
    return groqOn() ? '4자 토론' : '3자 토론';
  }

  function paintPills(container, activeValue) {
    Array.prototype.forEach.call(container.querySelectorAll('[data-target],[data-turns],[data-mode]'), function (node2) {
      var value = node2.getAttribute('data-target') || node2.getAttribute('data-turns') || node2.getAttribute('data-mode');
      node2.classList.toggle('active', String(value) === String(activeValue));
    });
  }

  /** 턴 알약 5개와 직접 입력칸을 현재 회의 턴 수에 맞춘다. */
  function paintTurns(container) {
    if (!container) return;
    var active = String(state.meetingTurns);
    Array.prototype.forEach.call(container.querySelectorAll('[data-turns]'), function (node2) {
      node2.classList.toggle('active', node2.getAttribute('data-turns') === active);
    });
    var custom = container.querySelector('.turns-input');
    if (custom && document.activeElement !== custom) {
      custom.value = TURN_CHOICES.indexOf(state.meetingTurns) > -1 ? '' : String(state.meetingTurns);
    }
  }

  /** 직접 입력칸 값을 반영한다. commit=false면 범위 안의 값만 바로 적용한다. */
  function applyCustomTurns(container, commit) {
    var custom = container.querySelector('.turns-input');
    if (!custom) return;
    var raw = String(custom.value || '').trim();
    if (!raw) {
      if (commit) { writeTurns(4); paintTurns(container); updatePlaceholders(); }
      return;
    }
    var parsed = parseInt(raw, 10);
    if (isFinite(parsed) && parsed >= TURN_MIN && parsed <= TURN_MAX) {
      writeTurns(parsed);
      updatePlaceholders();
      return;
    }
    if (commit) { writeTurns(parsed); paintTurns(container); updatePlaceholders(); }
  }

  /** 턴 알약·직접 입력 이벤트 (비서실 지시 탭과 채팅방 공통). */
  function wireTurns(container) {
    if (!container) return;
    container.addEventListener('click', function (event) {
      var pill = event.target.closest('[data-turns]');
      if (!pill) return;
      writeTurns(parseInt(pill.getAttribute('data-turns'), 10));
      updatePlaceholders();
    });
    ['input', 'change'].forEach(function (type) {
      container.addEventListener(type, function (event) {
        if (!event.target.classList || !event.target.classList.contains('turns-input')) return;
        applyCustomTurns(container, type === 'change');
      });
    });
    container.addEventListener('blur', function (event) {
      if (event.target.classList && event.target.classList.contains('turns-input')) {
        applyCustomTurns(container, true);
      }
    }, true);
  }

  function updatePlaceholders() {
    var officeMeeting = state.officeTarget === 'meeting';
    el.officeTurns.classList.toggle('hidden', !officeMeeting);
    paintTurns(el.officeTurns);

    if (officeMeeting) {
      el.officeInput.placeholder = state.meetingTurns + '턴 회의 주제를 입력하세요 · ' + firstSpeaker();
      el.officeHint.textContent = state.meetingTurns + '턴 회의 · ' + meetingChain();
    } else if (state.officeTarget === 'muse') {
      el.officeInput.placeholder = '메타 뮤즈에게 한 가지만 물어보세요';
      el.officeHint.textContent = '뮤즈가 60초마다 확인해요';
    } else if (state.officeTarget === 'gemini') {
      el.officeInput.placeholder = '제미나이에게 한 가지만 물어보세요';
      el.officeHint.textContent = '제미나이는 바로 답해요 (수 초)';
    } else if (state.officeTarget === 'groq') {
      el.officeInput.placeholder = 'Groq에게 한 가지만 물어보세요';
      el.officeHint.textContent = 'Groq은 바로 답해요 (1~2초)';
    } else {
      el.officeInput.placeholder = '피클 AI에게 한 가지만 물어보세요';
      el.officeHint.textContent = '피클이 5분 안에 확인해요';
    }

    var roomMeeting = state.roomMode === 'meeting';
    el.roomTurns.classList.toggle('hidden', !roomMeeting);
    paintTurns(el.roomTurns);
    paintPills(el.officeTargets, state.officeTarget);
    paintPills(el.roomMode, state.roomMode);

    el.roomInput.placeholder = roomMeeting
      ? state.meetingTurns + '턴 회의 주제를 입력하세요 · ' + firstSpeaker()
      : '피클 AI에게 한 가지만 물어보세요';
    el.roomHint.textContent = roomMeeting
      ? state.meetingTurns + '턴 회의 · ' + meetingChain() + ' (최대 100턴)'
      : '1회 질문 · 피클이 5분 안에 확인해요';

    el.officeMembers.textContent = '💎 ' + meetingMembers();
    el.roomMembers.textContent = '💎 ' + meetingMembers();
    el.officeMembers.classList.toggle('hidden', !officeMeeting);
    el.roomMembers.classList.toggle('hidden', !roomMeeting);
    el.btnTidy.classList.toggle('off', state.compact);
    el.btnUndo.classList.toggle('off', !state.compact);
  }

  function sendMessage(text, target, input) {
    var message = String(text || '').trim();
    if (!message) { toast('보낼 내용을 적어 주세요.'); return; }
    if (state.sending) return;
    state.sending = true;
    el.officeSend.disabled = true;
    el.roomSend.disabled = true;

    var body = { message: message, target: target };
    if (target === 'meeting') {
      body.meeting_turns = state.meetingTurns;
      // 화면에서 고를 것이 없다 — 자동 회의는 4자 토론(Groq·제미나이 포함)
      body.include_gemini = true;
      body.include_groq = true;
    }

    api('/api/muse-chat/send-signal', { method: 'POST', body: body })
      .then(function () {
        input.value = '';
        return sync(true);
      })
      .then(function () {
        // 제미나이는 1~2초 만에 답하므로 바로 한 번 더 받아 온다
        setTimeout(function () { sync(true); }, 2500);
        setTimeout(function () { sync(true); }, 7000);
      })
      .catch(function (err) {
        if (err.code !== 'unauthorized') toast('보내지 못했어요: ' + err.message);
      })
      .then(function () {
        state.sending = false;
        el.officeSend.disabled = false;
        el.roomSend.disabled = false;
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
    el.tabOffice = $('tab-office');
    el.tabRoom = $('tab-room');
    el.officeTargets = $('office-targets');
    el.officeTurns = $('office-turns');
    el.officeMembers = $('office-members');
    el.officeInput = $('office-input');
    el.officeSend = $('office-send');
    el.officeHint = $('office-hint');
    el.officeFeed = $('office-feed');
    el.roomMode = $('room-mode');
    el.roomTurns = $('room-turns');
    el.roomMembers = $('room-members');
    el.roomInput = $('room-input');
    el.roomSend = $('room-send');
    el.roomHint = $('room-hint');
    el.roomFeed = $('room-feed');
    el.btnTidy = $('btn-tidy');
    el.btnUndo = $('btn-undo');

    state.meetingTurns = readTurns();

    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
      tab.addEventListener('click', function () { switchTab(tab.getAttribute('data-tab')); });
    });

    el.officeTargets.addEventListener('click', function (event) {
      var target = event.target.closest('[data-target]');
      if (!target) return;
      state.officeTarget = target.getAttribute('data-target');
      updatePlaceholders();
    });

    el.roomMode.addEventListener('click', function (event) {
      var seg = event.target.closest('[data-mode]');
      if (!seg) return;
      state.roomMode = seg.getAttribute('data-mode');
      updatePlaceholders();
      render();
    });

    // 턴 알약(4·6·8·20·100) + 직접 입력칸 (2~100)
    wireTurns(el.officeTurns);
    wireTurns(el.roomTurns);

    // 자동 회의는 언제나 4자 토론(Groq·제미나이 포함) — 체크박스 없이 안내 뱃지만 보여 준다

    el.officeSend.addEventListener('click', function () {
      sendMessage(el.officeInput.value, state.officeTarget, el.officeInput);
    });
    el.roomSend.addEventListener('click', function () {
      var target = state.roomMode === 'meeting' ? 'meeting' : 'pickle';
      sendMessage(el.roomInput.value, target, el.roomInput);
    });

    [el.officeInput, el.roomInput].forEach(function (box) {
      box.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          (box === el.officeInput ? el.officeSend : el.roomSend).click();
        }
      });
    });

    el.btnTidy.addEventListener('click', function () {
      state.compact = true;
      render();
      toast('중계 배지를 접었어요 (이 화면에서만)');
    });
    el.btnUndo.addEventListener('click', function () {
      state.compact = false;
      render();
    });

    $('logout-btn').addEventListener('click', function () { signOut(''); });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.token) sync(true);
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
    updatePlaceholders();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
