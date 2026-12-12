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
  // 자동 회의는 켜져 있는 AI 멤버 수만큼 늘어난다 — 서버에 키가 없는 AI는 빠진다.
  // (모두 켜지면 5자: 제미나이 · Groq · Z.ai · 메타 뮤즈 · 피클)
  // 발화자 이름·말풍선 색 구분
  var SPEAKERS = { pickle: '피클 AI', gemini: '제미나이', groq: 'Groq', zai: 'Z.ai' };
  var AGENTS = { pickle: 'pickle', gemini: 'gemini', groq: 'groq', zai: 'zai' };
  // 자동 동기화 간격 — 3초마다 가볍게 /api/muse-chat/feed 만 받아 거의 실시간으로 맞춘다.
  // (health 는 처음 한 번 + 수동 새로고침 때만)
  var POLL_MS = 3000;
  // 첨부 이미지: 긴 변 1024px · JPEG 0.78 로 줄여 보낸다(서버 상한 1,500,000자).
  var IMAGE_MAX_SIDE = 1024;
  var IMAGE_QUALITY = 0.78;
  var IMAGE_MAX_CHARS = 1400000;
  var IMAGE_DEFAULT_TEXT = '이 이미지를 보고 답해 주세요';
  var TRANSPARENT_PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  var state = {
    token: '',
    email: '',
    items: [],
    officeTarget: 'pickle',
    roomMode: 'once',
    meetingTurns: 4,
    compact: false,
    activeTab: 'office',
    timer: null,
    sending: false,
    refreshing: false,
    booted: false,
    // 진행 중인 feed 요청(3초 폴링이 겹칠 때 중복 호출을 막는 in-flight 가드)
    syncing: null,
    // 진행 중에 강제 동기화가 요청됐으면 끝난 뒤 한 번 더 맞춘다
    syncForce: false,
    // 지난 렌더의 피드 지문 — 같으면 DOM을 다시 그리지 않는다(깜박임·스크롤 튐 방지)
    renderKey: '',
    // 첨부 이미지: 항목 id → data URL (한 번만 받아 캐시)
    images: {},
    imagePending: {},
    imageFailed: {},
    // 화면별로 고른 첨부 이미지
    attachments: { office: null, room: null },
    // true=Groq 포함, false=서버에 GROQ_API_KEY 없음, null=아직 모름(포함으로 본다)
    groqOn: null,
    // true=Z.ai 포함, false=서버에 ZAI_API_KEY 없음, null=아직 모름(포함으로 본다)
    zaiOn: null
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

  /** 지금 회의에 Z.ai가 들어오는지 (모르면 들어오는 것으로 본다) */
  function zaiOn() {
    return state.zaiOn !== false;
  }

  /** 회의 참가자 이름을 서버와 같은 순서로 만든다(제미나이 · Groq · Z.ai · 메타 뮤즈 · 피클) */
  function meetingMembersList() {
    var members = ['제미나이'];
    if (groqOn()) members.push('Groq');
    if (zaiOn()) members.push('Z.ai');
    members.push('메타 뮤즈', '피클');
    return members;
  }

  function meetingMembers() {
    var members = meetingMembersList();
    return members.length + '자 토론 (' + members.join(' · ') + ')';
  }

  /** 1턴을 맡는 AI 이름 (서버도 Groq → 제미나이 → Z.ai 순) */
  function firstSpeakerName() {
    if (groqOn()) return 'Groq';
    if (zaiOn()) return 'Z.ai';
    return '제미나이';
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
    state.images = {};
    state.imagePending = {};
    state.imageFailed = {};
    state.renderKey = '';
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
    sync(true, true);
    loadHealth();
    restartPolling();
  }

  /** /api/health로 Groq·Z.ai(그리고 제미나이) 준비 상태를 확인해 안내를 맞춘다. */
  function loadHealth() {
    if (!RELAY_URL) return Promise.resolve(false);
    return fetch(RELAY_URL + '/api/health')
      .then(function (res) { return res.json(); })
      .then(function (data) {
        if (!data || typeof data !== 'object') return false;
        state.groqOn = Boolean(data.groq_configured);
        state.zaiOn = Boolean(data.zai_configured);
        updatePlaceholders();
        return true;
      })
      .catch(function () { return false; /* 상태를 못 읽으면 지금 안내를 그대로 둔다 */ });
  }

  function restartPolling() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    // 탭이 화면에 없으면 멈춘다(돌아오면 visibilitychange 가 즉시 한 번 동기화)
    if (document.hidden || !state.token) return;
    state.timer = setInterval(function () { sync(true); }, POLL_MS);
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

  function sync(quiet, force) {
    if (!state.token) return Promise.resolve(false);
    // 이전 feed 요청이 아직 응답 대기 중이면 새로 쏘지 않는다(3초 폴링 안전장치)
    if (state.syncing) {
      if (force) state.syncForce = true;  // 끝난 뒤 한 번 더 맞춘다
      return state.syncing;
    }
    state.syncing = api('/api/muse-chat/feed?limit=200')
      .then(function (data) {
        state.items = Array.isArray(data.items) ? data.items : [];
        var key = feedKey();
        // 내용이 그대로면 다시 그리지 않는다(포커스·스크롤·첨부 미리보기가 튀지 않게)
        if (force || key !== state.renderKey) {
          state.renderKey = key;
          render();
        }
        markSynced();
        loadBubbleImages();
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

  // ------------------------------------------------------------- render
  function node(tag, className, text) {
    var created = document.createElement(tag);
    if (className) created.className = className;
    if (text !== undefined && text !== null) created.textContent = text;
    return created;
  }

  function bubbleRow(kind, text, chip, speaker, item) {
    var row = node('div', 'row ' + kind);
    var bubble = node('div', 'bubble');
    if (item && item.has_image) bubble.appendChild(bubbleImage(item));
    if (text) bubble.appendChild(document.createTextNode(text));
    if (chip) bubble.appendChild(node('span', 'chip', chip));
    if (kind.indexOf('me') !== 0) {
      var name = speaker || '메타 뮤즈';
      row.appendChild(node('div', 'avatar', name.charAt(0)));
      var main = node('div', 'row-main');
      main.appendChild(node('div', 'speaker', name));
      main.appendChild(bubble);
      row.appendChild(main);
    } else {
      row.appendChild(bubble);
    }
    return row;
  }

  /** 말풍선 속 첨부 이미지 — 눌리면 크게 보기(라이트박스) */
  function bubbleImage(item) {
    var img = node('img', 'bubble-image' + (state.images[item.id] ? '' : ' loading'));
    img.alt = '첨부 이미지';
    img.setAttribute('data-image-id', item.id);
    img.src = state.images[item.id] || TRANSPARENT_PIXEL;
    img.addEventListener('click', function () {
      if (state.images[item.id]) {
        openLightbox(state.images[item.id]);
        return;
      }
      ensureImage(item.id, function (url) { openLightbox(url); });
    });
    return img;
  }

  /** 항목의 이미지를 한 번만 받아 캐시하고, 화면에 그려진 img 를 군데군데 채운다. */
  function ensureImage(id, done) {
    if (!id) return;
    if (state.images[id]) {
      if (done) done(state.images[id]);
      return;
    }
    if (state.imagePending[id] || state.imageFailed[id]) return;
    state.imagePending[id] = true;
    fetch(RELAY_URL + '/api/muse-chat/image/' + encodeURIComponent(id), {
      headers: state.token ? { Authorization: 'Bearer ' + state.token } : {}
    })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        var url = data && data.image_data_url ? data.image_data_url : '';
        if (!url) throw new Error('no image');
        state.images[id] = url;
        delete state.imagePending[id];
        paintBubbleImage(id, url);
        if (done) done(url);
      })
      .catch(function () {
        delete state.imagePending[id];
        state.imageFailed[id] = true;
      });
  }

  function paintBubbleImage(id, url) {
    Array.prototype.forEach.call(
      document.querySelectorAll('[data-image-id="' + id + '"]'),
      function (img) {
        img.classList.remove('loading');
        img.src = url;
      }
    );
  }

  /** 이번 피드에 있는 첨부 이미지 중 아직 안 받은 것만 받는다. */
  function loadBubbleImages() {
    state.items.forEach(function (item) {
      if (item && item.has_image) ensureImage(item.id);
    });
  }

  function openLightbox(url) {
    if (!el.lightbox || !url) return;
    el.lightboxImg.src = url;
    el.lightbox.classList.remove('hidden');
  }

  function closeLightbox() {
    if (!el.lightbox) return;
    el.lightbox.classList.add('hidden');
    el.lightboxImg.removeAttribute('src');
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
      frag.appendChild(bubbleRow('me', stripHeader(item.message), turnChip, '', item));
      if (item.status === 'pending' && !compact) {
        frag.appendChild(statusLine('다음 답변을 기다려요 · ' + speakerName(item.source)));
      }
    } else if (meeting && !compact) {
      frag.appendChild(badgeLine('회의 ' + item.turn_index + '/' + item.max_turns +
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
          firstSpeakerName() + '부터 빠른 AI들이 먼저 토론하고, 마지막 턴은 피클이 전체를 정리해요.'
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
      // 비서실 지시 탭은 사용자가 낸 지시를 보여 준다. 단, 회의는 이 탭에서
      // 시작할 수 있고 2턴부터는 origin='relay'라서, 회의 항목까지 포함하지
      // 않으면 첫 답변 뒤의 답글이 이 탭에서 보이지 않는다.
      items = items.filter(function (item) {
        return item.origin === 'user' || isMeeting(item);
      });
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
    return meetingMembersList().length + '자 토론';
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
      el.officeInput.placeholder = state.meetingTurns + '턴 회의 주제를 입력하세요 · ' +
        firstSpeakerName() + '부터, 마지막은 피클이 정리해요';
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
    } else if (state.officeTarget === 'zai') {
      el.officeInput.placeholder = 'Z.ai에게 한 가지만 물어보세요';
      el.officeHint.textContent = 'Z.ai(GLM)는 바로 답해요 (1~3초)';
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
      ? state.meetingTurns + '턴 회의 주제를 입력하세요 · ' + firstSpeakerName() + '부터, 마지막은 피클이 정리해요'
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

  // ------------------------------------------------------- 이미지 첨부
  function setAttachPreview(which, att) {
    var preview = el[which + 'AttachPreview'];
    var thumb = el[which + 'AttachThumb'];
    var name = el[which + 'AttachName'];
    if (!preview) return;
    if (!att) {
      preview.classList.add('hidden');
      if (thumb) thumb.removeAttribute('src');
      if (name) name.textContent = '';
      return;
    }
    if (thumb) thumb.src = att.dataUrl;
    if (name) name.textContent = att.name || '이미지';
    preview.classList.remove('hidden');
  }

  function clearAttachment(which) {
    state.attachments[which] = null;
    var input = el[which + 'File'];
    if (input) input.value = '';
    setAttachPreview(which, null);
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

  function pickImage(which, file) {
    if (!file) return;
    toast('이미지를 준비하는 중이에요…');
    prepareImage(file)
      .then(function (att) {
        state.attachments[which] = att;
        setAttachPreview(which, att);
        toast('이미지를 첨부했어요 · 보내기를 누르면 함께 전달돼요');
      })
      .catch(function (err) { toast(err.message || '이미지를 첨부하지 못했어요.'); });
  }

  function wireAttach(which) {
    var pick = el[which + 'AttachBtn'];
    var input = el[which + 'File'];
    var cancel = el[which + 'AttachCancel'];
    if (!pick || !input) return;
    pick.addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      pickImage(which, file);
    });
    if (cancel) cancel.addEventListener('click', function () { clearAttachment(which); });
    setAttachPreview(which, state.attachments[which]);
  }

  function sendMessage(text, target, input, which) {
    var attachment = state.attachments[which] || null;
    var message = String(text || '').trim();
    if (!message && !attachment) { toast('보낼 내용을 적어 주세요.'); return; }
    if (!message) message = IMAGE_DEFAULT_TEXT;  // 이미지만 보내도 기본 문구로 전달
    if (state.sending) return;
    state.sending = true;
    el.officeSend.disabled = true;
    el.roomSend.disabled = true;

    var body = { message: message, target: target };
    if (attachment) body.image_data_url = attachment.dataUrl;
    if (target === 'meeting') {
      body.meeting_turns = state.meetingTurns;
      // 화면에서 고를 것이 없다 — 자동 회의는 키가 있는 AI 멤버를 모두 넣는다
      body.include_gemini = true;
      body.include_groq = true;
      body.include_zai = true;
    }

    api('/api/muse-chat/send-signal', { method: 'POST', body: body })
      .then(function (data) {
        input.value = '';
        if (attachment) {
          // 방금 보낸 이미지는 다시 받지 않고 바로 그린다
          var sent = data && data.item;
          if (sent && sent.id && sent.image_data_url) state.images[sent.id] = sent.image_data_url;
          clearAttachment(which);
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
    el.refreshBtn = $('refresh-btn');
    el.syncTime = $('sync-time');
    el.officeAttachBtn = $('office-attach-btn');
    el.officeFile = $('office-file');
    el.officeAttachPreview = $('office-attach-preview');
    el.officeAttachThumb = $('office-attach-thumb');
    el.officeAttachName = $('office-attach-name');
    el.officeAttachCancel = $('office-attach-cancel');
    el.roomAttachBtn = $('room-attach-btn');
    el.roomFile = $('room-file');
    el.roomAttachPreview = $('room-attach-preview');
    el.roomAttachThumb = $('room-attach-thumb');
    el.roomAttachName = $('room-attach-name');
    el.roomAttachCancel = $('room-attach-cancel');
    el.lightbox = $('lightbox');
    el.lightboxImg = $('lightbox-img');
    el.lightboxClose = $('lightbox-close');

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

    // 자동 회의는 언제나 키가 있는 AI 멤버 전원(최대 5자) — 체크박스 없이 안내 뱃지만 보여 준다

    el.officeSend.addEventListener('click', function () {
      sendMessage(el.officeInput.value, state.officeTarget, el.officeInput, 'office');
    });
    el.roomSend.addEventListener('click', function () {
      var target = state.roomMode === 'meeting' ? 'meeting' : 'pickle';
      sendMessage(el.roomInput.value, target, el.roomInput, 'room');
    });

    wireAttach('office');
    wireAttach('room');

    if (el.lightbox) {
      el.lightbox.addEventListener('click', function (event) {
        if (event.target === el.lightbox || event.target === el.lightboxClose) closeLightbox();
      });
    }
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') closeLightbox();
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

    if (el.refreshBtn) el.refreshBtn.addEventListener('click', manualRefresh);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        // 화면에서 벗어나면 폴링을 멈춘다
        if (state.timer) { clearInterval(state.timer); state.timer = null; }
        return;
      }
      if (!state.token) return;
      restartPolling();
      sync(true, true);  // 돌아오면 즉시 한 번 맞춘다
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
