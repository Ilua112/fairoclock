/* Скролл-фильм: кадры на canvas, прокрутка = время. Движок как на chestniyimport.ru:
   прогрессивная загрузка (сначала каждый 24-й кадр), инерция, смешивание соседних кадров, подписи этапов. */
(() => {
  const root = document.querySelector('[data-film]');
  if (!root) return;
  const N = +root.dataset.frames;
  const cv = root.querySelector('[data-film-cv]'), ctx = cv.getContext('2d', { alpha: false });
  const poster = root.querySelector('[data-film-poster]');
  const caps = [...root.querySelectorAll('[data-cap]')];
  const bar = root.querySelector('[data-film-bar]');
  const dots = [...root.querySelectorAll('[data-stage]')];
  const loadEl = root.querySelector('[data-film-load]'), pctEl = root.querySelector('[data-film-pct]');
  const stages = JSON.parse(root.querySelector('[data-film-stages]').textContent);
  const portrait = () => innerWidth / innerHeight < 0.9;
  let kind = portrait() ? 'm' : 'd';
  const base = () => root.dataset['base' + kind.toUpperCase()];
  const setHeight = () => { root.style.height = (Math.round(N / 100 * (innerWidth < 860 ? 95 : 110)) + 110) + 'vh'; };
  setHeight();

  let frames = new Array(N), loaded = 0, started = false, gen = 0, need = true;
  const name = i => String(i).padStart(4, '0') + '.webp';
  function order() {
    const seen = new Uint8Array(N), out = [];
    for (const step of [24, 12, 6, 3, 2, 1]) for (let i = 0; i < N; i += step) if (!seen[i]) { seen[i] = 1; out.push(i); }
    return out;
  }
  function load() {
    started = true; const g = ++gen; frames = new Array(N); loaded = 0;
    const queue = order(); let active = 0; const MAX = 8;
    const next = () => {
      while (active < MAX && queue.length) {
        const i = queue.shift(); active++;
        const im = new Image(); im.decoding = 'async'; im.src = base() + name(i);
        const done = ok => {
          if (g !== gen) return; active--;
          if (ok) { frames[i] = im; loaded++; if (i === 0 || loaded % 24 === 0) need = true; }
          if (pctEl) pctEl.textContent = Math.round(loaded / N * 100);
          if (loaded >= N - 1 && loadEl) loadEl.classList.add('is-done');
          next();
        };
        im.onload = () => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(() => done(true));
        im.onerror = () => done(false);
      }
    };
    next();
  }
  new IntersectionObserver(e => { if (e[0].isIntersecting && !started) load(); }, { rootMargin: '150% 0px' }).observe(root);

  /* Плавность: холст в родном размере кадра (масштабирует GPU через object-fit),
     рисуем только заранее раскодированные ImageBitmap — без декода и ресайза в кадре анимации.
     Держим окно раскодированных кадров вокруг текущей позиции, остальные освобождаем. */
  const WIN = () => (kind === 'm' ? 36 : 24);
  const bm = new Map(); let pend = 0; const busy = new Set();
  function resize() {
    const k = portrait() ? 'm' : 'd';
    if (k !== kind) { kind = k; if (poster) poster.src = base() + name(0); bm.forEach(b => b.close && b.close()); bm.clear(); if (started) load(); }
    setHeight(); need = true;
  }
  function size(im) { if (cv.width !== im.naturalWidth || cv.height !== im.naturalHeight) { cv.width = im.naturalWidth; cv.height = im.naturalHeight; need = true; } }
  function warm(c) {
    const R = WIN(), g = gen;
    for (const [i, b] of bm) if (Math.abs(i - c) > R + 8) { b.close && b.close(); bm.delete(i); }
    if (!self.createImageBitmap) return;
    for (let d = 0; d <= R && pend < 6; d++) for (const i of d ? [c + d, c - d] : [c]) {
      if (i < 0 || i >= N || bm.has(i) || busy.has(i) || !frames[i] || pend >= 6) continue;
      pend++; busy.add(i);
      createImageBitmap(frames[i]).then(b => { if (g === gen) { bm.set(i, b); if (Math.abs(i - Math.round(cur)) < 2) need = true; } else b.close(); })
        .catch(() => {}).finally(() => { pend--; busy.delete(i); });
    }
  }
  const pick = i => bm.get(i) || null;
  const nearest = i => { if (bm.has(i)) return bm.get(i); for (let d = 1; d < 60; d++) { if (bm.has(i - d)) return bm.get(i - d); if (bm.has(i + d)) return bm.get(i + d); } return frames[i] || null; };
  let dA = null, dB = null, dT = -1;
  function draw(f) {
    const a = Math.floor(f), t = Math.round((f - a) * 12) / 12;
    const A = nearest(a); if (!A) return;
    const nb = pick(a + 1), B = t > 0 && nb && nb !== A ? nb : null;
    if (!need && A === dA && B === dB && t === dT) return;
    if (A.naturalWidth) size(A); else if (cv.width !== A.width) { cv.width = A.width; cv.height = A.height; }
    dA = A; dB = B; dT = t; need = false;
    ctx.globalAlpha = 1; ctx.drawImage(A, 0, 0, cv.width, cv.height);
    if (B) { ctx.globalAlpha = t; ctx.drawImage(B, 0, 0, cv.width, cv.height); ctx.globalAlpha = 1; }
    if (poster && !poster.classList.contains('is-gone')) poster.classList.add('is-gone');
  }

  let target = 0, cur = 0, running = false;
  const HOLD0 = 0.04, HOLD1 = 0.06;
  const progress = () => { const r = root.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))); };
  function update() {
    const p = progress();
    const q = Math.min(1, Math.max(0, (p - HOLD0) / (1 - HOLD0 - HOLD1)));
    target = q * (N - 1);
    root.classList.toggle('is-intro', p < HOLD0 * 0.9);
    if (bar) bar.style.transform = `scaleX(${q})`;
  }
  function tick() {
    cur += (target - cur) * 0.14;
    if (Math.abs(target - cur) < 0.02) cur = target;
    warm(Math.round(cur + Math.sign(target - cur) * 6));
    draw(cur);
    const fi = Math.round(cur), intro = root.classList.contains('is-intro');
    let at = 0;
    caps.forEach((c, k) => {
      const s = stages[k], last = k === stages.length - 1;
      c.classList.toggle('is-on', !intro && fi >= s.f0 + 8 && (last || fi <= s.f1 - 6));
      if (fi >= s.f0) at = k;
    });
    dots.forEach((d, k) => { d.classList.toggle('is-on', !intro && k === at); d.classList.toggle('is-past', !intro && k < at); });
    if (running) requestAnimationFrame(tick);
  }
  new IntersectionObserver(e => {
    const on = e[0].isIntersecting;
    if (on && !running) { running = true; requestAnimationFrame(tick); }
    if (!on) running = false;
    document.body.classList.toggle('film-on', on);
  }, { rootMargin: '10% 0px' }).observe(root);
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', () => { resize(); update(); });
  resize(); update();
})();
