/* =========================================================================
   V2 · 交互优化层
   1) 小智悬浮助手可拖拽（吸附 / 记忆 / 键盘可达）
   2) 数据条数字滚动
   3) 卡片依次浮现
   4) 小修补：Esc 关闭面板、图片优先级、减少重复扫描
   ========================================================================= */
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };

  /* ------------------------------------------------------------------
     1. 小智：拖动到顺手的位置
     ------------------------------------------------------------------ */
  (function dragAssistant() {
    var fab = document.getElementById('aiFab');
    var panel = document.getElementById('aiPanel');
    if (!fab || !panel) return;

    var KEY = 'zy.ai.pos.v2';
    var HINTED = 'zy.ai.hint.v2';
    var PAD = 16;
    var pos = null;          // {x, y} 视口坐标
    var start = null;
    var dragging = false;
    var pending = 0;

    function isMobile() { return window.matchMedia('(max-width:760px)').matches; }
    function box() { return { w: fab.offsetWidth || 64, h: fab.offsetHeight || 64 }; }

    function clamp(x, y) {
      var s = box();
      var maxX = Math.max(PAD, window.innerWidth - s.w - PAD);
      var maxY = Math.max(PAD, window.innerHeight - s.h - PAD);
      return { x: Math.min(Math.max(PAD, x), maxX), y: Math.min(Math.max(8, y), maxY) };
    }

    // 面板跟随：优先放上方，空间不够放下方，永远不出界
    function placePanel() {
      if (!pos) return;
      if (isMobile()) {
        panel.style.left = ''; panel.style.top = '';
        panel.style.right = ''; panel.style.bottom = '';
        panel.style.removeProperty('max-height');
        return;
      }
      var s = box();
      var pw = panel.offsetWidth || 380;
      var ph = Math.min(560, window.innerHeight - 24);
      var x = Math.max(12, Math.min(pos.x + s.w / 2 - pw / 2, window.innerWidth - pw - 12));
      var above = pos.y - 12;
      var below = window.innerHeight - (pos.y + s.h) - 12;
      var y;
      if (above >= 300 || above >= below) {
        y = Math.max(12, pos.y - Math.min(ph, above) - 12);
        panel.style.maxHeight = Math.max(240, Math.min(560, above - 8)) + 'px';
      } else {
        y = pos.y + s.h + 12;
        panel.style.maxHeight = Math.max(240, Math.min(560, below - 8)) + 'px';
      }
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
    }

    function apply() {
      if (!pos) return;
      fab.style.position = 'fixed';
      fab.style.left = pos.x + 'px';
      fab.style.top = pos.y + 'px';
      fab.style.right = 'auto';
      fab.style.bottom = 'auto';
      placePanel();
    }

    function save() {
      try { localStorage.setItem(KEY, JSON.stringify(pos)); } catch (e) { }
    }

    // 靠近边缘时吸附，其余位置自由摆放
    function snap(p) {
      if (!p) return p;
      var s = box();
      var g = 48;
      var x = p.x, y = p.y;
      if (x <= g) x = PAD;
      if (x >= window.innerWidth - s.w - g) x = window.innerWidth - s.w - PAD;
      var maxY = window.innerHeight - s.h - PAD;
      if (y >= maxY - g) y = maxY;
      return { x: x, y: y };
    }

    function reset() {
      pos = { x: window.innerWidth - box().w - 24, y: window.innerHeight - box().h - 24 };
      apply(); save();
      fab.animate
        ? fab.animate([{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' })
        : null;
    }

    // 初始化位置
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p.x === 'number' && typeof p.y === 'number') {
          pos = clamp(p.x, p.y);
          apply();
        }
      }
    } catch (e) { }

    // 拖拽
    fab.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var r = fab.getBoundingClientRect();
      start = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top };
      // 首次拖动时把当前 CSS 定位转成坐标，避免跳变
      if (!pos) pos = { x: r.left, y: r.top };
      dragging = false;
      try { fab.setPointerCapture(e.pointerId); } catch (err) { }
    });

    fab.addEventListener('pointermove', function (e) {
      if (!start || e.pointerId !== start.id) return;
      var dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragging && Math.sqrt(dx * dx + dy * dy) < 5) return;
      if (!dragging) {
        dragging = true;
        fab.classList.add('dragging');
        document.body.classList.add('ai-drag');
        dismissTip();
      }
      pos = clamp(e.clientX - start.ox, e.clientY - start.oy);
      if (!pending) pending = raf(function () { pending = 0; apply(); });
    });

    function endDrag(e) {
      if (!start) return;
      try { fab.releasePointerCapture(start.id); } catch (err) { }
      start = null;
      fab.classList.remove('dragging');
      document.body.classList.remove('ai-drag');
      if (dragging) {
        dragging = false;
        pos = clamp(snap(pos).x, snap(pos).y);
        apply(); save();
        fab.dataset.moved = '1';
        setTimeout(function () { fab.dataset.moved = ''; }, 320);
      }
    }
    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);

    // 拖完的那次 click 不要触发开关面板
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('#aiFab')) return;
      if (fab.dataset.moved === '1') { e.stopPropagation(); e.preventDefault(); }
    }, true);

    // 双击复位（顺带屏蔽双击产生的第二次 click）
    fab.addEventListener('dblclick', function (e) { e.preventDefault(); reset(); });
    document.addEventListener('click', function (e) {
      if (e.detail > 1 && e.target.closest && e.target.closest('#aiFab')) {
        e.stopPropagation(); e.preventDefault();
      }
    }, true);

    // 键盘可达：Tab 聚焦后用方向键微调，Enter/空格 开关
    fab.tabIndex = 0;
    fab.setAttribute('role', 'button');
    fab.setAttribute('aria-label', '小智校园助手，可拖动，双击复位');
    fab.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault(); fab.click(); return;
      }
      var map = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      var d = map[e.key];
      if (!d || !pos) return;
      e.preventDefault();
      e.stopPropagation();           // 不要同时触发首屏翻页
      var step = e.shiftKey ? 40 : 12;
      pos = clamp(pos.x + d[0] * step, pos.y + d[1] * step);
      apply(); save();
    });

    // 面板开合时重新计算位置
    if (window.MutationObserver) {
      new MutationObserver(function () {
        if (panel.classList.contains('open')) placePanel();
      }).observe(panel, { attributes: true, attributeFilter: ['class'] });
    }

    // 视口变化 / 旋转
    var rt = 0;
    window.addEventListener('resize', function () {
      cancelAnimationFrame(rt);
      rt = raf(function () {
        if (pos) { pos = clamp(pos.x, pos.y); apply(); }
        else placePanel();
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && panel.classList.contains('open')) {
        panel.classList.remove('open');
        fab.classList.remove('open');
      }
    });

    /* 一次性轻提示：让「可拖动」这件事被发现 */
    var tip = null;
    function dismissTip() {
      if (!tip) return;
      tip.remove(); tip = null;
      try { localStorage.setItem(HINTED, '1'); } catch (e) { }
    }
    function showTip() {
      if (isMobile()) return;
      try { if (localStorage.getItem(HINTED)) return; } catch (e) { }
      var r = fab.getBoundingClientRect();
      tip = document.createElement('div');
      tip.className = 'ai-tip';
      tip.innerHTML = '<b>按住我</b>可以拖到顺手的位置<span class="x" role="button" aria-label="关闭">×</span>';
      document.body.appendChild(tip);
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var left = r.left - tw - 14;
      if (left < 12) { left = r.right + 14; tip.setAttribute('data-side', 'right'); }
      var top = Math.min(Math.max(12, r.top + r.height / 2 - th / 2), window.innerHeight - th - 12);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
      tip.querySelector('.x').addEventListener('click', dismissTip);
      setTimeout(dismissTip, 7000);
    }
    setTimeout(showTip, 2200);
  })();

  /* ------------------------------------------------------------------
     2. 数据条数字滚动（仅首次进入视口时执行）
     ------------------------------------------------------------------ */
  function countUp(el) {
    var raw = (el.textContent || '').trim();
    var m = raw.match(/^([\d,\.]+)(.*)$/);
    if (!m) return;
    var target = parseFloat(m[1].replace(/,/g, ''));
    if (!isFinite(target) || target <= 0) return;
    var suffix = m[2] || '';
    var comma = m[1].indexOf(',') > -1;
    var dur = 1200, t0 = 0;
    function fmt(v) {
      var n = Math.round(v);
      return comma ? n.toLocaleString('en-US') : String(n);
    }
    function step(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(target * e) + suffix;
      if (p < 1) raf(step); else el.textContent = raw;
    }
    el.classList.add('counting');
    raf(step);
    setTimeout(function () { el.classList.remove('counting'); }, dur + 200);
  }

  function watchStats() {
    var grid = document.querySelector('.stats-grid');
    if (!grid || grid.dataset.counted === '1') return;
    if (reduce || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        grid.dataset.counted = '1';
        io.disconnect();
        Array.prototype.forEach.call(grid.querySelectorAll('.stat b'), function (b, i) {
          setTimeout(function () { countUp(b); }, i * 90);
        });
      });
    }, { threshold: 0.35 });
    io.observe(grid);
  }

  /* ------------------------------------------------------------------
     3. 卡片依次浮现（每次换页重新绑定）
     ------------------------------------------------------------------ */
  var animIO = null;
  function bindEnter() {
    if (reduce) return;
    if (!('IntersectionObserver' in window)) return;
    if (!animIO) {
      animIO = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          e.target.classList.add('opt-in');
          animIO.unobserve(e.target);
        });
      }, { threshold: 0.06, rootMargin: '0px 0px -30px 0px' });
    }
    document.querySelectorAll('.cap, .qs-item, .ev').forEach(function (n, i) {
      if (n.classList.contains('opt-pre') || n.classList.contains('opt-in')) return;
      n.classList.add('opt-pre');
      n.style.setProperty('--d', (i % 6) * 45 + 'ms');
      animIO.observe(n);
    });
  }

  /* ------------------------------------------------------------------
     4. 每次路由渲染后重新装配
     ------------------------------------------------------------------ */
  var token = 0;
  function refresh() {
    var my = ++token;
    raf(function () {
      if (my !== token) return;
      bindEnter();
      watchStats();
    });
  }
  refresh();
  window.addEventListener('hashchange', function () { setTimeout(refresh, 0); });
  // 兜底：首屏图片解码完成后再扫一次，避免早于 DOM 渲染
  window.addEventListener('load', function () { setTimeout(refresh, 60); });

  /* ------------------------------------------------------------------
     5. 首屏以外：让首张轮播图优先加载
     ------------------------------------------------------------------ */
  (function heroPriority() {
    var img = document.querySelector('.slide.active img');
    if (img) {
      img.setAttribute('fetchpriority', 'high');
      img.setAttribute('decoding', 'async');
    }
  })();
})();
