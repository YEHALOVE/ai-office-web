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
  var TURN_CHOICES = [4, 6, 8];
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
    booted: false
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
    return source === 'pickle' ? '피클 AI' : '메타 뮤즈';
  }

  function agentClass(source) {
    return source === 'pickle' ? 'pickle' : 'muse';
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
    restartPolling();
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
    return api('/api/muse-chat/feed?limit=100')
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

  function bubbleRow(kind, text, chip) {
    var row = node('div', 'row ' + kind);
    if (kind.indexOf('me') !== 0) {
      row.appendChild(node('div', 'speaker', kind.indexOf('pickle') > -1 ? '피클 AI' : '메타 뮤즈'));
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
      frag.appendChild(bubbleRow('agent ' + agentClass(item.source), item.reply, ''));
    }
    return frag;
  }

  function emptyState(which) {
    var box = node('div', 'feed-empty');
    if (which === 'room') {
      box.innerHTML = state.roomMode === 'meeting'
        ? '아직 회의가 없어요.<br>주제를 적으면 뮤즈가 먼저 답하고 피클이 이어받아요.'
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
      if (TURN_CHOICES.indexOf(raw) > -1) return raw;
    } catch (err) { /* ignore */ }
    return 4;
  }

  function writeTurns(turns) {
    state.meetingTurns = turns;
    try { sessionStorage.setItem(TURNS_KEY, String(turns)); } catch (err) { /* ignore */ }
  }

  function paintPills(container, activeValue) {
    Array.prototype.forEach.call(container.querySelectorAll('[data-target],[data-turns],[data-mode]'), function (node2) {
      var value = node2.getAttribute('data-target') || node2.getAttribute('data-turns') || node2.getAttribute('data-mode');
      node2.classList.toggle('active', String(value) === String(activeValue));
    });
  }

  function updatePlaceholders() {
    var officeMeeting = state.officeTarget === 'meeting';
    el.officeTurns.classList.toggle('hidden', !officeMeeting);
    paintPills(el.officeTurns, state.meetingTurns);

    if (officeMeeting) {
      el.officeInput.placeholder = state.meetingTurns + '턴 회의 주제를 입력하세요 · 뮤즈가 먼저 답해요';
      el.officeHint.textContent = state.meetingTurns + '턴 회의 · 뮤즈 → 피클 → 뮤즈 → 피클';
    } else if (state.officeTarget === 'muse') {
      el.officeInput.placeholder = '메타 뮤즈에게 한 가지만 물어보세요';
      el.officeHint.textContent = '뮤즈가 60초마다 확인해요';
    } else {
      el.officeInput.placeholder = '피클 AI에게 한 가지만 물어보세요';
      el.officeHint.textContent = '피클이 5분 안에 확인해요';
    }

    var roomMeeting = state.roomMode === 'meeting';
    el.roomTurns.classList.toggle('hidden', !roomMeeting);
    paintPills(el.roomTurns, state.meetingTurns);
    paintPills(el.officeTargets, state.officeTarget);
    paintPills(el.roomMode, state.roomMode);

    el.roomInput.placeholder = roomMeeting
      ? state.meetingTurns + '턴 회의 주제를 입력하세요 · 뮤즈가 먼저 답해요'
      : '피클 AI에게 한 가지만 물어보세요';
    el.roomHint.textContent = roomMeeting
      ? state.meetingTurns + '턴 회의 · 뮤즈 → 피클 → 뮤즈 → 피클 (최대 10턴)'
      : '1회 질문 · 피클이 5분 안에 확인해요';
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
    if (target === 'meeting') body.meeting_turns = state.meetingTurns;

    api('/api/muse-chat/send-signal', { method: 'POST', body: body })
      .then(function () {
        input.value = '';
        return sync(true);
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
    el.officeInput = $('office-input');
    el.officeSend = $('office-send');
    el.officeHint = $('office-hint');
    el.officeFeed = $('office-feed');
    el.roomMode = $('room-mode');
    el.roomTurns = $('room-turns');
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

    el.officeTurns.addEventListener('click', function (event) {
      var pill = event.target.closest('[data-turns]');
      if (!pill) return;
      writeTurns(parseInt(pill.getAttribute('data-turns'), 10));
      updatePlaceholders();
    });

    el.roomMode.addEventListener('click', function (event) {
      var seg = event.target.closest('[data-mode]');
      if (!seg) return;
      state.roomMode = seg.getAttribute('data-mode');
      updatePlaceholders();
      render();
    });

    el.roomTurns.addEventListener('click', function (event) {
      var pill = event.target.closest('[data-turns]');
      if (!pill) return;
      writeTurns(parseInt(pill.getAttribute('data-turns'), 10));
      updatePlaceholders();
    });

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
