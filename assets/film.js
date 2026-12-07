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

  let W = 0, H = 0;
  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = Math.round(innerWidth * dpr); H = cv.height = Math.round(innerHeight * dpr);
    const k = portrait() ? 'm' : 'd';
    if (k !== kind) { kind = k; if (poster) poster.src = base() + name(0); if (started) load(); }
    setHeight(); need = true;
  }
  const nearest = i => { if (frames[i]) return frames[i]; for (let d = 1; d < 48; d++) { if (frames[i - d]) return frames[i - d]; if (frames[i + d]) return frames[i + d]; } return null; };
  let dA = null, dB = null, dT = -1;
  const blit = im => { const s = Math.max(W / im.naturalWidth, H / im.naturalHeight); const w = im.naturalWidth * s, h = im.naturalHeight * s; ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h); };
  function draw(f) {
    const a = Math.floor(f), t = Math.round((f - a) * 16) / 16;
    const A = nearest(a); if (!A) return;
    const B = t > 0 && frames[a + 1] && frames[a + 1] !== A ? frames[a + 1] : null;
    if (!need && A === dA && B === dB && t === dT) return;
    dA = A; dB = B; dT = t; need = false;
    ctx.globalAlpha = 1; blit(A);
    if (B) { ctx.globalAlpha = t; blit(B); ctx.globalAlpha = 1; }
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
    cur += (target - cur) * 0.12;
    if (Math.abs(target - cur) < 0.02) cur = target;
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
