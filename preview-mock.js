/* 미리보기용 모의 relay — 실제 index.html·styles.css·app.js 를 그대로 띄우고
 * fetch 만 가로채 /api/muse-chat/* 를 메모리에서 흉내 낸다. (배포 파일 아님) */
(function () {
  'use strict';

  var now = Date.now();
  function iso(msAgo) { return new Date(now - msAgo).toISOString().replace('Z', 'Z'); }
  var MIN = 60000, HOUR = 3600000, DAY = 86400000;

  var items = [];
  var seq = 0;

  function add(partial) {
    var item = {
      id: 'item' + (++seq).toString().padStart(4, '0'),
      message: '',
      source: 'pickle',
      status: 'done',
      reply: null,
      created_at: iso(HOUR),
      replied_at: iso(HOUR - MIN),
      acked: true,
      meeting_id: null,
      topic: null,
      turn_index: 1,
      max_turns: 1,
      turns_left: 0,
      origin: 'user',
      respondent: '',
      mode: 'discuss',
      mode_label: '',
      participants: ['pickle'],
      has_image: false,
      image_data_url: null,
      has_reply_image: false,
      reply_image_data_url: null,
      group_id: null,
      group_kind: null,
      output_formats: ['text'],
      stopped: false,
      stopped_at: null,
      meeting_stopped: false
    };
    Object.keys(partial).forEach(function (key) { item[key] = partial[key]; });
    items.push(item);
    return item;
  }

  /* ---- 오늘(12-13) ---- */
  add({
    message: '오늘 저녁 메뉴 추천해줘. 애들 둘 다 집에 있어.',
    reply: '**고1·중1 자녀와 함께하는 저녁**이라면 조리 시간이 짧고 양이 넉넉한 메뉴가 좋아요.\n\n1. **돼지고기 김치찌개** — 25분, 재료 4가지\n2. **닭갈비 볶음** — 20분, 남으면 다음 날 도시락\n3. **토마토 파스타** — 15분, 아이들이 제일 잘 먹어요\n\n집에 김치가 있으면 1번을 추천합니다.',
    created_at: iso(4 * HOUR), replied_at: iso(4 * HOUR - 3 * MIN)
  });

  var meetingId = 'meet-a1';
  var meetingTopic = '[자동 회의 1/4] 주제: 12월 19일 대구 당일치기 동선';
  [
    { source: 'gemini', turn: 1, text: 'KTX 서울역 07:12 → 동대구 08:55, 오전에는 수성못 산책이 동선상 가장 효율적입니다. 점심은 동성로보다 서문시장 쪽이 가족 단위에 낫고요.' },
    { source: 'groq', turn: 2, text: '수성못 → 서문시장 이동은 8분 간격 시내버스가 있어 택시 없이도 가능합니다. 다만 19일 오후에 비 소식이 있어 실내 위주로 잡는 편이 안전합니다.' },
    { source: 'zai', turn: 3, text: '비가 오면 서문시장 야시장은 절반이 문을 닫습니다. 오후에는 대구미술관으로 대체하고, 17:30 동대구 복귀를 권합니다.' },
    { source: 'muse', turn: 4, text: '세 분 의견을 모으면 이렇게 정리됩니다. ① 07:12 KTX → 08:55 동대구 ② 오전 수성못 ③ 점심 서문시장 ④ 오후는 날씨에 따라 대구미술관 ⑤ 17:30 복귀. 예매는 오늘 저녁에 끝내는 게 좋겠습니다.' }
  ].forEach(function (turn, index) {
    add({
      message: index === 0 ? meetingTopic : '[자동 회의 ' + turn.turn + '/4] 주제: 12월 19일 대구 당일치기 동선',
      source: turn.source,
      reply: turn.text,
      created_at: iso(3 * HOUR - index * 9 * MIN),
      replied_at: iso(3 * HOUR - index * 9 * MIN - 2 * MIN),
      meeting_id: meetingId,
      topic: '12월 19일 대구 당일치기 동선',
      turn_index: turn.turn,
      max_turns: 4,
      turns_left: 4 - turn.turn,
      origin: turn.turn === 1 ? 'user' : 'agent',
      mode: 'discuss',
      mode_label: turn.turn === 1 ? '💬 토론만' : '',
      participants: ['gemini', 'groq', 'zai', 'muse']
    });
  });

  var compareGroup = 'grp-cmp1';
  [
    { source: 'gemini', text: '## 제안\n표 형태로 정리하면 이렇습니다.\n\n| 항목 | 값 |\n| --- | --- |\n| 예산 | 42만 원 |\n| 기간 | 3일 |\n\n첫날은 이동만 하고 둘째 날에 집중 배치하는 편이 좋습니다.' },
    { source: 'groq', text: '**핵심은 예산 배분**입니다. 숙박 18만, 교통 9만, 식비 12만으로 나누고 남은 3만을 예비비로 두세요.' },
    { source: 'pickle', text: '세 가지로 정리했습니다.\n\n1. 숙박은 역 앞이 아니라 시내 중심\n2. 교통은 2일권\n3. 식비는 1끼는 편의점으로\n\n이렇게 하면 38만 원으로 줄어듭니다.' }
  ].forEach(function (card, index) {
    add({
      message: '[각자 비교] 주제: 가족 여행 3일 예산 짜기',
      source: card.source,
      reply: card.text,
      created_at: iso(2 * HOUR - index * MIN),
      replied_at: iso(2 * HOUR - index * MIN - 30000),
      topic: '가족 여행 3일 예산 짜기',
      group_id: compareGroup,
      group_kind: 'compare',
      origin: 'user',
      output_formats: index === 0 ? ['text', 'table'] : ['text']
    });
  });

  /* ---- 12-11 (금) ---- */
  add({
    message: '쿠팡 리뷰 밀린 거 오늘 10건만 써줘. 별점은 5점으로.',
    reply: '10건 모두 작성했고 별점은 5점으로 달았습니다. 사진 리뷰 3건은 포토 리뷰로 남겼어요.',
    created_at: iso(2 * DAY), replied_at: iso(2 * DAY - 40 * MIN)
  });
  add({
    message: '내일 아침 날씨 어때? 우산 챙길까?',
    reply: '내일 아침 7시 기온 1도, 오후에 비 소식은 없습니다. 우산은 없어도 되지만 바람이 강해 목도리를 챙기세요.',
    created_at: iso(2 * DAY - 2 * HOUR), replied_at: iso(2 * DAY - 2 * HOUR + 4 * MIN)
  });

  /* ---- 12-08 (화) ---- */
  var meetingId2 = 'meet-b2';
  add({
    message: '[자동 회의 1/2] 주제: 티스토리 블로그 하루 5건 주제 정하기',
    reply: '하루 5건이면 IT/테크 3건, 돈 되는 정보 2건으로 나누는 게 검색 유입에 유리합니다.',
    created_at: iso(5 * DAY), replied_at: iso(5 * DAY - 3 * MIN),
    meeting_id: meetingId2, topic: '티스토리 블로그 하루 5건 주제 정하기',
    turn_index: 1, max_turns: 2, turns_left: 1, participants: ['gemini', 'pickle']
  });
  add({
    message: '[자동 회의 2/2] 주제: 티스토리 블로그 하루 5건 주제 정하기',
    reply: '정리하면 ① 애드센스 승인 후 첫 달 전략 ② 케이뱅크 산타 이벤트 ③ 키링 초대코드 ④ AI 비서 활용 ⑤ 로또 6/45 통계입니다.',
    source: 'pickle', origin: 'agent',
    created_at: iso(5 * DAY - 6 * MIN), replied_at: iso(5 * DAY - 4 * MIN),
    meeting_id: meetingId2, topic: '티스토리 블로그 하루 5건 주제 정하기',
    turn_index: 2, max_turns: 2, turns_left: 0, mode_label: '🧾 정리', participants: ['gemini', 'pickle']
  });

  /* ---- 12-05 (토) — 지난주 ---- */
  add({
    message: '남산 케이블카 경로 우대 두 분 신분증 챙겼는지 확인해줘.',
    reply: '부모님 두 분 모두 65세 이상이라 신분증만 있으면 경로 우대(왕복 8,500원)가 적용됩니다. 매표소에서 직접 확인해 주세요.',
    created_at: iso(8 * DAY), replied_at: iso(8 * DAY - 5 * MIN)
  });
  add({
    message: '주말에 홈플러스 임시휴업이라던데 어디가 문 열어?',
    reply: '금천구 지점은 12월 6일까지 휴업이고, 가까운 곳은 **독산점(차로 11분)** 입니다. 주차 2시간 무료예요.',
    created_at: iso(8 * DAY - 3 * HOUR), replied_at: iso(8 * DAY - 3 * HOUR + 3 * MIN)
  });

  /* ---- 11-20, 10-30 — 지난달 ---- */
  add({
    message: '6급 장애 혜택 중에 지금 신청할 수 있는 거 뭐가 있어?',
    reply: '① 장애인 자동차 표지 ② 통신 요금 감면 ③ 도시가스 요금 감면 ④ KTX 경증 할인(전날·당일 50%→30%)입니다. ④는 이미 적용 중이에요.',
    created_at: iso(23 * DAY), replied_at: iso(23 * DAY - 8 * MIN)
  });
  add({
    message: '10월 자동차세 납부했는지 확인해줘.',
    reply: '10월분 자동차세 12만 3천 원이 10월 31일 자동이체로 납부 완료됐습니다.',
    created_at: iso(44 * DAY), replied_at: iso(44 * DAY - 2 * MIN)
  });

  var trash = [];

  // ?empty=1 — 서버가 재배포로 비었고, 브라우저 보관함에만 지난 기록이 있는 상황
  var params = new URLSearchParams(location.search);
  var archivedSeed = [];
  if (params.get('empty')) {
    archivedSeed = items.slice(0, 4);
    items = [];
  }

  function json(data, status) {
    return Promise.resolve(new Response(JSON.stringify(data), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json' }
    }));
  }

  function matches(item, selector) {
    if (selector.item_id && item.id !== selector.item_id) return false;
    if (selector.item_ids && selector.item_ids.indexOf(item.id) < 0) return false;
    if (selector.group_id && item.group_id !== selector.group_id) return false;
    if (selector.meeting_id && item.meeting_id !== selector.meeting_id) return false;
    if (selector.date) {
      var kst = new Date(Date.parse(item.created_at) + 9 * HOUR);
      var day = kst.getUTCFullYear() + '-' + String(kst.getUTCMonth() + 1).padStart(2, '0') + '-' + String(kst.getUTCDate()).padStart(2, '0');
      if (day !== selector.date) return false;
    }
    return true;
  }

  var realFetch = window.fetch;
  window.fetch = function (url, init) {
    var path = String(url).replace(/^https?:\/\/[^/]+/, '');
    var method = (init && init.method) || 'GET';
    var body = {};
    try { body = init && init.body ? JSON.parse(init.body) : {}; } catch (err) { body = {}; }

    if (path.indexOf('/api/health') === 0) {
      return json({ ok: true, configured: true, items: items.length, trash_entries: trash.length, groq_configured: true, zai_configured: true, gemini_configured: true });
    }
    if (path.indexOf('/api/auth/me') === 0) return json({ kind: 'session', email: 'me@example.com', agent: null });
    if (path.indexOf('/api/muse-chat/feed') === 0) return json({ ok: true, count: items.length, items: items, server_time: new Date().toISOString() });

    if (path.indexOf('/api/muse-chat/delete') === 0) {
      var selector = {};
      ['item_id', 'group_id', 'meeting_id', 'date'].forEach(function (key) { if (body[key]) selector[key] = body[key]; });
      if (body.item_ids && body.item_ids.length) selector.item_ids = body.item_ids;
      var removed = items.filter(function (item) { return matches(item, selector); });
      if (!removed.length) return json({ detail: 'no matching items' }, 404);
      items = items.filter(function (item) { return removed.indexOf(item) < 0; });
      var entry = { id: 'trash' + Date.now(), deleted_at: new Date().toISOString(), by: 'me@example.com', selector: selector, items: removed, count: removed.length, preview: String((removed[0].topic || removed[0].message || '').split('\n')[0]).slice(0, 90), item_ids: removed.map(function (item) { return item.id; }) };
      trash.unshift(entry);
      return json({ ok: true, count: removed.length, deleted: removed.map(function (item) { return item.id; }), trash_id: entry.id, items: removed, selector: selector, remaining: items.length, by: 'session' });
    }
    if (path.indexOf('/api/muse-chat/trash/restore') === 0) {
      var wanted = body.trash_id ? [body.trash_id] : (body.trash_ids || []);
      var restored = [];
      trash = trash.filter(function (entry) {
        if (wanted.indexOf(entry.id) < 0) return true;
        entry.items.forEach(function (item) { items.push(item); restored.push(item.id); });
        return false;
      });
      return json({ ok: true, restored: restored, skipped: [], count: restored.length, remaining: items.length });
    }
    if (path.indexOf('/api/muse-chat/trash/empty') === 0) {
      var removedCount = trash.length;
      if (body.all || !(body.trash_ids || []).length) trash = [];
      else trash = trash.filter(function (entry) { return (body.trash_ids || []).indexOf(entry.id) < 0; });
      return json({ ok: true, removed: removedCount, all: Boolean(body.all) });
    }
    if (path.indexOf('/api/muse-chat/trash') === 0) {
      return json({ ok: true, count: trash.length, items_total: trash.reduce(function (n, entry) { return n + entry.count; }, 0), entries: trash });
    }
    if (path.indexOf('/api/muse-chat/image') === 0 || path.indexOf('/api/muse-chat/reply-image') === 0) {
      return json({ detail: 'item has no image' }, 404);
    }
    return json({ ok: true });
  };

  try {
    sessionStorage.setItem('ai-office-session', JSON.stringify({
      token: 'preview-token', email: 'me@example.com', exp: Date.now() + 86400000
    }));
    localStorage.removeItem('ai-office-view');
    localStorage.removeItem('ai-office-stars');
    localStorage.removeItem('ai-office-archive-v1');
    if (archivedSeed.length) {
      localStorage.setItem('ai-office-archive-v1', JSON.stringify({
        savedAt: new Date().toISOString(), items: archivedSeed
      }));
    }
    localStorage.removeItem('ai-office-deletes-v1');
  } catch (err) { /* ignore */ }
})();
