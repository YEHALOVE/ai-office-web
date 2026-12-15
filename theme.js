/* AI 비서실 — 다크 · 라이트 테마
   - 처음 온 화면은 기기 설정(prefers-color-scheme)을 따르고,
     최상단 버튼으로 고른 값은 localStorage('ai-office-theme')에 남겨 새로고침해도 유지된다.
   - head에서 바로 실행되어 첫 화면이 흰색으로 번쩍이지 않는다. */
(function () {
  var KEY = 'ai-office-theme';
  var root = document.documentElement;
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var MEMBER = null;

  function stored() {
    try {
      var v = localStorage.getItem(KEY);
      return v === 'dark' || v === 'light' ? v : null;
    } catch (e) {
      return null;
    }
  }

  function systemTheme() {
    return media && media.matches ? 'dark' : 'light';
  }

  function paint(theme) {
    root.setAttribute('data-theme', theme);
    MEMBER = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#101a24' : '#bacee0');
  }

  function themeButtons() {
    return document.querySelectorAll('[data-theme-toggle]');
  }

  function syncButton(theme) {
    var list = themeButtons();
    for (var i = 0; i < list.length; i++) {
      var btn = list[i];
      var dark = theme === 'dark';
      var icon = btn.querySelector('.theme-toggle-icon');
      var label = btn.querySelector('.theme-toggle-label');
      if (icon) icon.textContent = dark ? '☀️' : '🌙';
      if (label) label.textContent = dark ? '라이트' : '다크';
      btn.setAttribute('aria-label', dark ? '라이트 모드로 전환' : '다크 모드로 전환');
      btn.setAttribute('title', dark ? '지금 다크 모드 — 눌러서 라이트 모드로' : '지금 라이트 모드 — 눌러서 다크 모드로');
      btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }
  }

  function apply(theme, persist) {
    paint(theme);
    if (persist) {
      try { localStorage.setItem(KEY, theme); } catch (e) {}
    }
    syncButton(theme);
  }

  function current() {
    return MEMBER || (root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  }

  function toggle() {
    apply(current() === 'dark' ? 'light' : 'dark', true);
  }

  /* 첫 적용 — 저장된 선택이 있으면 그것, 없으면 기기 설정 */
  paint(stored() || systemTheme());

  /* 기기 설정이 바뀌면: 직접 고른 적이 없을 때만 따라간다 */
  if (media) {
    var onChange = function () {
      if (!stored()) paint(systemTheme());
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }

  function bind() {
    var list = themeButtons();
    for (var i = 0; i < list.length; i++) list[i].addEventListener('click', toggle);
    syncButton(current());
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();

  window.AIOfficeTheme = {
    get: current,
    set: function (theme, persist) { apply(theme === 'dark' ? 'dark' : 'light', persist !== false); },
    toggle: toggle
  };
})();
