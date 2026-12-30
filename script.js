(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
  const smooth = t => t * t * (3 - 2 * t);

  /* ---------- The name ----------
     Every letter is a solid block with thin slits cut out of it.
     Each function says whether cell (x, y) of a w by h letter is filled; m is the middle column. */
  const corner = (x, y, r) => x + y < r;
  const LETTERS = {
    A: (x, y, w, h, m) => !(corner(x, y, 2) || corner(w - 1 - x, y, 2)) &&
      !(x === m && ((y >= h * .22 && y < h * .5) || y >= h * .7)),
    B: (x, y, w, h, m) => !(corner(w - 1 - x, y, 2) || corner(w - 1 - x, h - 1 - y, 2)) &&
      !(w - 1 - x + Math.abs(y - (h >> 1)) < 1) &&
      !(x === m && ((y >= h * .2 && y < h * .38) || (y >= h * .64 && y < h * .82))),
    D: (x, y, w, h, m) => !(corner(w - 1 - x, y, 3) || corner(w - 1 - x, h - 1 - y, 3)) &&
      !(x === m && y >= h * .22 && y < h * .78),
    E: (x, y, w, h, m) => !(x >= m - 1 && (y === Math.floor(h / 3) || y === h - 1 - Math.floor(h / 3))),
    H: (x, y, w, h, m) => !(x === m && (y < h * .4 || y >= h * .6)),
    I: () => true,
    L: (x, y, w, h, m) => !(x > m && y < h * .68),
    N: (x, y, w, h) => !(x === Math.floor(w / 3) && y >= h * .3) && !(x === w - 1 - Math.floor(w / 3) && y < h * .7),
    S: (x, y, w, h, m) => !(corner(x, y, 2) || corner(w - 1 - x, h - 1 - y, 2)) &&
      !(y === Math.floor(h / 3) && x >= m - 1) && !(y === h - 1 - Math.floor(h / 3) && x <= m + 1)
  };
  const FIRST = [...'ABDELLAH'].map(c => [c, 7]);
  // One line on wide screens; two lines of equal width on phones.
  const WIDE = { cols: 134, tall: 23, lines: [[...FIRST, [' ', 2], ['B', 7], ['E', 7], ['N', 7], ['S', 7], ['A', 7], ['I', 4], ['D', 7]]] };
  const NARROW = { cols: 70, tall: 25, lines: [FIRST, [['B', 9], ['E', 9], ['N', 9], ['S', 9], ['A', 9], ['I', 4], ['D', 9]]] };

  const root = document.documentElement;
  const ratio = () => Math.min(devicePixelRatio || 1, 3);
  const sharp = () => Math.min(ratio(), 2); // the full-screen stage: keeps phones smooth

  /* A grid of cells that dissolves around the pointer. build() returns
     { size, cols, rows, offX, width, base } in device pixels. */
  class Field {
    constructor(canvas, build) {
      Object.assign(this, { canvas, build, ctx: canvas.getContext('2d', { alpha: false }), last: 0, sweep: null, on: false });
      this.tick = now => { if (this.paint(now)) requestAnimationFrame(this.tick); else this.running = false; };
      if (still) return;
      canvas.addEventListener('pointermove', e => {
        const b = canvas.getBoundingClientRect();
        this.x = (e.clientX - b.left) * canvas.width / b.width;
        this.y = (e.clientY - b.top) * canvas.height / b.height;
        this.on = true;
        this.run();
      });
      for (const type of ['pointerleave', 'pointercancel']) canvas.addEventListener(type, () => { this.on = false; });
    }
    layout() {
      Object.assign(this, this.build());
      this.canvas.width = this.width;
      this.canvas.height = this.rows * this.size;
      this.heat = new Float32Array(this.base.length);
      this.drawn = new Float32Array(this.base.length).fill(-1);
      this.paint(performance.now());
    }
    run() { if (!this.running) { this.running = true; requestAnimationFrame(this.tick); } }
    pass(delay) { if (!still) { this.sweep = performance.now() + delay; this.run(); } }
    /* Heat pushes a cell towards its opposite. It jumps up under the pointer
       and cools slowly, which leaves the wake. */
    paint(now) {
      const { canvas, base, heat, drawn, size } = this;
      let busy = false;
      const cool = Math.pow(.93, clamp((now - this.last) / 16.7, .2, 4));
      this.last = now;
      const lenses = [], reach = Math.max(canvas.height * .62, 60);
      if (this.on) lenses.push([this.x, this.y]);
      if (this.sweep !== null) {
        const t = (now - this.sweep) / 1500;
        if (t >= 1) this.sweep = null;
        else { if (t > 0) lenses.push([(-.15 + 1.3 * smooth(t)) * canvas.width, canvas.height / 2]); busy = true; }
      }
      for (let r = 0, i = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++, i++) {
        const x = this.offX + c * size, y = r * size;
        let h = heat[i] * cool;
        if (h < .004) h = 0;
        for (const [lx, ly] of lenses) {
          const d = Math.hypot(x + size / 2 - lx, y + size / 2 - ly) / reach;
          if (d < 1) h = Math.max(h, smooth(1 - d));
        }
        heat[i] = h;
        if (h) busy = true;
        const v = base[i] ? 1 - h : h;
        if (Math.abs(v - drawn[i]) > .003) { cell(this.ctx, x, y, size, v); drawn[i] = v; }
      }
      return busy;
    }
  }

  // v = 0 is black, v = 1 is white; in between is a square dot, then a shrinking hole.
  function cell(ctx, x, y, size, v) {
    ctx.fillStyle = v > .5 ? '#fff' : '#000';
    ctx.fillRect(x, y, size, size);
    const d = Math.round(size * Math.sqrt(v > .5 ? 1 - v : v));
    if (d < 1) return;
    const o = (size - d) >> 1;
    ctx.fillStyle = v > .5 ? '#000' : '#fff';
    ctx.fillRect(x + o, y + o, d, d);
  }

  // Fills in the cells of a name, starting at column `from` of a grid `cols` wide, with `pad` empty rows above and below.
  function spell(plan, cols, from, pad) {
    const rows = pad * 2 + plan.lines.length * (plan.tall + 2) - 2, base = new Uint8Array(cols * rows);
    plan.lines.forEach((line, n) => {
      let cx = from;
      for (const [ch, w] of line) {
        if (LETTERS[ch]) for (let y = 0; y < plan.tall; y++) for (let x = 0; x < w; x++)
          if (LETTERS[ch](x, y, w, plan.tall, w >> 1)) base[(pad + n * (plan.tall + 2) + y) * cols + cx + x] = 1;
        cx += w + 2;
      }
    });
    return { rows, base };
  }

  function buildName() {
    const dpr = ratio(), page = root.clientWidth, plan = page < 760 ? NARROW : WIDE;
    // Whole-pixel cells; the page margin takes up the remainder, so everything lines up with the name.
    root.style.removeProperty('--margin');
    const wanted = parseFloat(getComputedStyle(document.querySelector('.hero')).paddingLeft);
    let size = Math.max(2, Math.round((page - 2 * wanted) * dpr / plan.cols));
    if (size * plan.cols > (page - 24) * dpr) size--;
    const margin = (page - size * plan.cols / dpr) / 2;
    root.style.setProperty('--margin', margin + 'px');
    const width = Math.round(page * dpr), left = Math.round(margin * dpr), offX = left % size - size, cols = Math.ceil((width - offX) / size);
    return { size, cols, offX, width, ...spell(plan, cols, Math.round((left - offX) / size), 4) };
  }

  /* ---------- Titles that sharpen ---------- */
  const scratch = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const FONT = '"Familjen Grotesk", Arial, sans-serif';

  // Draws lines of type as square cells. Big cells look like blocks; small ones read as clean letters.
  function drawTitle(ctx, lines, em, x, y, size, fill, align) {
    const top = y - (lines.length - 1) * em * .43;
    const write = (pen, k) => {
      pen.font = `700 ${em * k}px ${FONT}`;
      pen.letterSpacing = `${-.045 * em * k}px`;
      pen.textAlign = align;
      pen.textBaseline = 'alphabetic';
      lines.forEach((line, i) => pen.fillText(line, x * k, (top + i * em * .86 + em * .34) * k));
    };
    ctx.fillStyle = '#fff';
    if (size < 3 && fill >= 1) return write(ctx, 1);
    size = Math.max(size, 6);

    // Write it tiny, then read back how much ink landed in each cell.
    const cols = Math.ceil(ctx.canvas.width / size), rows = Math.ceil(ctx.canvas.height / size);
    scratch.canvas.width = cols;
    scratch.canvas.height = rows;
    write(scratch, 1 / size);
    const ink = scratch.getImageData(0, 0, cols, rows).data;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = ink[(r * cols + c) * 4 + 3] / 255;
      if (a < .12) continue;
      const d = Math.min(1, Math.sqrt(a) * 1.08) * fill * size;
      ctx.fillRect(c * size + (size - d) / 2, r * size + (size - d) / 2, d, d);
    }
  }

  const spring = t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2); // overshoots a little: the pop
  const span = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const mix = (a, b, t) => a + (b - a) * t;
  // Cell size for letters of size em: from big blocks at t = 0 down to clean type at t = 1.
  const cellFor = (t, em) => t >= 1 ? 0 : Math.round(em * .3 * Math.pow(.05, Math.round(t * 24) / 24));

  // Calls frame(ms since last) every frame until it returns false.
  function animate(frame) {
    let last = performance.now();
    requestAnimationFrame(function tick(now) {
      const dt = clamp(now - last, 0, 1000);
      last = now;
      if (frame(dt) !== false) requestAnimationFrame(tick);
    });
  }

  /* Work, the project names and Contact: each sharpens by itself when it comes into view */
  const POP_TIME = 1400;
  const pops = [...document.querySelectorAll('.pop')].map(el => ({
    el, canvas: el.querySelector('canvas'), ctx: el.querySelector('canvas').getContext('2d'), text: el.querySelector('span').textContent, t: still ? 1 : 0
  }));
  function drawPop(p) {
    p.ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
    if (!p.t) return;
    const dpr = ratio(), em = p.em * dpr;
    drawTitle(p.ctx, [p.text], em * mix(.45, 1, spring(smooth(p.t))), p.left * dpr, p.canvas.height * .5, cellFor(p.t, em), 1, 'left');
  }
  function watchPops() {
    const seen = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) {
        seen.unobserve(e.target);
        const p = pops.find(q => q.el === e.target);
        animate(dt => { p.t = Math.min(1, p.t + dt / POP_TIME); drawPop(p); return p.t < 1; });
      }
    }, { rootMargin: '0px 0px -18% 0px' });
    pops.forEach(p => seen.observe(p.el));
  }

  // Under each project title, the text and then the pieces follow, one after another.
  if (!still) {
    root.classList.add('moves');
    const arrive = new IntersectionObserver(entries => {
      entries.filter(e => e.isIntersecting).forEach((e, i) => {
        arrive.unobserve(e.target);
        e.target.style.transitionDelay = 350 + i * 160 + 'ms';
        e.target.classList.add('here');
      });
    }, { rootMargin: '0px 0px -10% 0px' });
    document.querySelectorAll('.about, .media > *').forEach(el => arrive.observe(el));
  }
  /* What I do: one pinned screen, three scenes. Scrolling picks the scene; the scene then plays by itself.
     The work fills the screen first, the title lands on it, then the title docks and the proof comes in. */
  const storyEl = document.querySelector('.story'), stage = storyEl.querySelector('.stage');
  const screen = stage.querySelector('.cover'), light = screen.getContext('2d');
  const scenes = [...stage.querySelectorAll('.scene')].map(el => ({
    el, title: el.querySelector('h3'), lines: [...el.querySelectorAll('h3 span')].map(s => s.textContent),
    steps: [...el.querySelectorAll('[data-step]')], sets: [...el.querySelectorAll('.set, .sheet')], step: -1
  }));
  if (!still) storyEl.classList.add('live');

  /* Walls: fill a scene's background with columns that loop. Each column holds its content twice. */
  function lanes(wall, count, fill) {
    wall.replaceChildren(...Array.from({ length: count }, (_, n) => {
      const lane = document.createElement('div');
      lane.className = 'lane';
      for (let twice = 0; twice < 2; twice++) { const half = document.createElement('div'); half.append(...fill(n)); lane.append(half); }
      return lane;
    }));
  }
  const posters = stage.querySelector('.design .wall'), pictures = [...posters.children];
  const codeWall = stage.querySelector('.code');
  let code = '', built = '';
  // The wall behind "Coding skills" is made of the same code that types itself in beside it, one language after another.
  const sheets = [...stage.querySelectorAll('.sheet')].map(s => [...s.textContent.split('\n'), '']);
  function buildWalls() {
    const W = stage.clientWidth, H = stage.clientHeight, narrow = W < 760, count = W < H ? 4 : 7;
    const pieces = Math.max(5, Math.ceil(1.5 * H / (W * 1.24 / count * 1.15))); // enough to cover the screen, whatever its shape
    const now = [narrow, count, pieces, code.length].join();
    if (built === now) return;
    built = now;
    lanes(posters, count, n => Array.from({ length: pieces }, (_, i) => pictures[(n * 4 + i * 2) % pictures.length].cloneNode()));
    const column = (lines, from, size) => {
      const pre = document.createElement('pre');
      pre.textContent = Array.from({ length: size }, (_, i) => lines[(from + i) % lines.length]).join('\n');
      return [pre];
    };
    lanes(stage.querySelector('.source'), narrow ? 2 : 4, n => column(sheets.map((_, i) => sheets[(i + n * 2) % sheets.length]).flat(), 0, sheets.flat().length * 2));
    if (code) lanes(codeWall, narrow ? 2 : 4, n => column(code.split('\n').map(l => l.slice(0, 90)), n * 64, 64)); // no column is wider than 90 letters
  }

  /* The app in the phone. It is a real page: it sends its own source for the wall, and takes requests to show a screen. */
  const phone = stage.querySelector('.phone'), frame = phone.querySelector('iframe'), tryIt = stage.querySelector('.try');
  let appReady = false;
  const ask = show => { if (appReady && show) frame.contentWindow.postMessage({ show }, '*'); };
  addEventListener('message', e => {
    if (e.source !== frame.contentWindow || !e.data || e.data.app !== 'ready') return;
    appReady = true;
    code = e.data.code;
    buildWalls();
    const s = scenes[scene];
    if (s.step >= 0) ask(s.steps[s.step].dataset.show);
  });
  if (!still) addEventListener('load', () => { frame.src = frame.dataset.src; });
  const hands = on => {
    phone.classList.toggle('hands', on);
    frame.tabIndex = on ? 0 : -1;
    tryIt.textContent = on ? 'It\'s live, go ahead' : 'Try it on the phone';
  };
  tryIt.addEventListener('click', () => { hold(scenes[0]); hands(true); frame.focus(); });

  /* The small page in "Coding skills". In its second step a pointer crosses the name; your own mouse takes over from it. */
  const small = stage.querySelector('.mini canvas'), arrow = stage.querySelector('.arrow');
  const demo = new Field(small, () => {
    const width = Math.round(small.clientWidth * sharp()), size = Math.max(1, Math.floor(width / WIDE.cols)), cols = Math.ceil(width / size);
    return { size, cols, offX: 0, width, ...spell(WIDE, cols, 0, 2) };
  });
  let touring = false, yours = false;
  function tour() {
    const s = scenes[scenes.length - 1];
    if (touring || yours || s.step !== 1) return;
    touring = true;
    let time = -1; // a second to read the code first
    animate(dt => {
      if (s.step !== 1 || yours) { arrow.style.opacity = 0; demo.on = yours; return touring = false; }
      if (stage.classList.contains('paused') || storyEl.getBoundingClientRect().bottom < 0) return;
      time += dt / 1000;
      if (time < 0) return;
      const x = .5 - .46 * Math.cos(time * 1.7), y = .55 + .25 * Math.sin(time * 3.1);
      Object.assign(demo, { on: true, x: x * small.width, y: y * small.height });
      demo.run();
      arrow.style.opacity = 1;
      arrow.style.transform = `translate(${x * small.clientWidth}px, ${y * small.clientHeight}px)`;
    });
  }
  small.addEventListener('pointerenter', () => { yours = true; });
  small.addEventListener('pointerleave', () => { yours = false; tour(); });

  /* Steps: the list beside each scene's work. One is on; when its line fills up, the next one starts. */
  function setStep(s, i) {
    s.step = i;
    s.el.dataset.at = i;
    s.steps.forEach((b, n) => n === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
    if (i >= 0) ask(s.steps[i].dataset.show);
    s.sets.forEach((set, n) => {
      const on = set.classList.contains('up');
      if (on && n === i) return;
      set.classList.toggle('was', on);
      if (n === i) void set.offsetWidth; // so its entrance plays from the start again
      set.classList.toggle('up', n === i);
    });
    if (s.sets.length) { roll(film); breezes.forEach(b => b.go()); tour(); }
  }

  /* The moving banner, in the scene and in Work. It only plays while you can see it, and Pause always wins. */
  const film = stage.querySelector('.film video'), banner = document.querySelector('.banner video'), stop = document.querySelector('.hold');
  const seen = new Set();
  const wants = v => seen.has(v) && !still && (v === film ? v.closest('.up') && !stage.classList.contains('paused') : stop.getAttribute('aria-pressed') !== 'true');
  function roll(v) {
    if (!v) return; // the banner was taken off the page
    if (!wants(v)) return v.pause();
    if (!v.paused) return;
    if (v === film) v.currentTime = 0;
    v.play().catch(() => {}); // a phone saving power may refuse; the still picture stays
  }
  const eyes = new IntersectionObserver(entries => entries.forEach(e => { seen[e.isIntersecting ? 'add' : 'delete'](e.target); roll(e.target); }), { threshold: .25 });
  [film, banner].forEach(v => { if (v) eyes.observe(v); });
  if (still && stop) stop.hidden = true;
  if (stop) stop.addEventListener('click', () => {
    const on = stop.getAttribute('aria-pressed') !== 'true';
    stop.setAttribute('aria-pressed', on);
    stop.textContent = on ? 'Play' : 'Pause';
    roll(banner);
  });
  const hold = s => s.el.classList.add('held');
  scenes.forEach(s => {
    s.steps.forEach((b, i) => { b.disabled = still; b.addEventListener('click', () => { hold(s); setStep(s, i); }); });
    s.el.addEventListener('animationend', e => { if (e.animationName === 'fill') setStep(s, (s.step + 1) % s.steps.length); });
  });
  const pause = stage.querySelector('.pause');
  pause.addEventListener('click', () => {
    const on = stage.classList.toggle('paused');
    pause.setAttribute('aria-pressed', on);
    pause.textContent = on ? 'Play' : 'Pause';
    roll(film);
    breezes.forEach(b => b.go());
  });

  /* The badge hangs like a real one: brush past it and it swings, click it and it turns over. */
  const badge = document.querySelector('.hanger .badge');
  if (!still && badge) {
    const hang = badge.querySelector('.hang'), card = badge.querySelector('.card');
    let lean = 0, swing = 0, turn = 0, spin = 0, goal = 0, moving = false;
    const go = () => {
      if (moving) return;
      moving = true;
      animate(dt => {
        for (let left = Math.min(dt, 120) / 1000; left > 0; left -= .008) {
          const h = Math.min(left, .008);
          swing += (-42 * lean - 1.5 * swing) * h; lean += swing * h;
          spin += (70 * (goal - turn) - 9 * spin) * h; turn += spin * h;
        }
        hang.style.transform = `rotate(${lean.toFixed(3)}deg)`;
        card.style.transform = `rotateY(${turn.toFixed(2)}deg)`;
        return moving = Math.abs(lean) + Math.abs(swing) + Math.abs(goal - turn) + Math.abs(spin) > .08;
      });
    };
    const push = n => { swing = clamp(swing + n, -90, 90); go(); };
    badge.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { spin += clamp(e.movementX, -30, 30) * 1.4; push(e.movementX * .5); } });
    badge.addEventListener('click', () => { goal += 180; push(goal % 360 ? 38 : -38); });
    // it swings in when you reach it, then shows its other side once by itself
    const arrives = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      arrives.disconnect();
      push(-80);
      setTimeout(() => { if (!goal) { goal = 180; push(30); } }, 2000);
    }, { threshold: .55 });
    arrives.observe(badge);
  }

  /* The logo in the wind: every leaf, curl and flower is its own cut-out, hinged where it grows from its stem.
     Gusts cross the page from the left, so the leaves answer one after another. Your mouse makes wind too. */
  // Place on the sheet (x, y, w, h), place on the logo (x, y), hinge (x, y), tip (x, y), the stem it grows on, kind: 0 stem, 1 leaf, 2 flower
  const PARTS = [[358,0,87,136,708,54,720,188,780,58,-1,0],[293,338,9,9,556,337,523,378,590,389,-1,0],[331,161,41,61,859,437,861,491,893,439,-1,0],[0,161,45,75,812,533,836,537,825,605,-1,0],[0,238,45,54,350,173,372,223,367,175,-1,0],[350,238,44,47,89,251,128,293,99,255,-1,0],[263,294,24,39,746,25,755,62,764,27,0,1],[38,338,26,34,696,77,716,107,698,79,0,1],[245,161,45,62,822,88,835,140,865,90,-1,1],[0,294,61,42,652,146,709,183,654,148,-1,1],[198,238,83,49,575,161,654,197,576,176,-1,1],[336,294,59,37,140,170,196,197,142,178,-1,1],[316,238,32,48,193,159,219,203,195,160,-1,1],[397,294,20,37,163,198,167,236,175,205,-1,1],[419,294,63,37,870,213,879,242,932,221,-1,1],[108,294,59,41,856,247,868,256,913,271,-1,1],[292,161,37,62,470,264,491,322,472,266,-1,1],[125,338,45,32,898,278,900,285,942,308,-1,1],[410,161,33,58,867,279,882,281,886,336,-1,1],[169,294,28,40,88,290,115,329,90,292,-1,1],[63,294,43,42,519,338,524,376,553,341,1,1],[283,238,31,49,570,347,579,350,583,395,1,1],[250,338,41,21,560,330,563,341,602,332,1,1],[396,238,64,46,36,355,97,397,38,360,-1,1],[172,338,22,32,347,383,353,411,363,383,-1,1],[447,0,41,79,231,388,248,463,264,390,-1,1],[462,238,44,46,361,424,364,429,404,468,-1,1],[89,161,38,70,672,427,688,493,684,428,-1,1],[106,238,90,52,269,470,272,491,358,516,-1,1],[47,238,57,53,880,478,884,487,936,530,2,1],[47,161,40,71,66,475,97,537,73,476,-1,1],[196,338,52,31,692,504,696,508,744,531,-1,1],[66,338,57,33,30,532,78,545,31,563,-1,1],[199,294,62,40,65,578,115,592,66,605,-1,1],[445,161,63,58,83,604,130,614,84,660,-1,1],[374,161,34,59,129,618,144,630,138,675,-1,1],[129,161,51,67,182,621,207,632,231,686,-1,1],[289,294,45,38,277,631,282,633,320,667,-1,1],[0,338,36,37,414,626,419,631,448,661,-1,1],[182,161,61,63,890,381,896,441,923,388,2,1],[0,0,187,159,77,490,180,570,0,0,-1,2],[189,0,167,156,721,115,804,192,0,0,-1,2]];
  const LOGO = [980, 716], GIVE = [.1, .36, .05]; // how far each kind bends in a strong gust
  const letters = new Image(), leaves = new Image(), breezes = [];
  const gust = (x, y, t) => {
    const s = t - x / 520 - y / 1400 + .25;
    return Math.max(0, .42 + .42 * Math.sin(s * 1.9) + .28 * Math.sin(s * .83 + 1) + .14 * Math.sin(s * 3.7 + 2)) * Math.min(1, t);
  };
  function breeze(box) {
    // the gray one copies the colored one, so the color can open over leaves that are already moving
    const [gray, canvas] = ['gray', 'color'].map(name => Object.assign(document.createElement('canvas'), { className: name })), pen = canvas.getContext('2d'), copy = gray.getContext('2d');
    const parts = PARTS.map(([sx, sy, w, h, x, y, hx, hy, tx, ty, on, kind], i) => {
      const long = kind === 2 ? 80 : Math.hypot(tx - hx, ty - hy);
      return { sx, sy, w, h, x, y, hx, hy, on, kind, i, way: kind === 2 ? i : Math.atan2(ty - hy, tx - hx), beat: Math.PI * 2 * clamp(2.1 - long / 90, .9, 1.8), turn: 0, speed: 0 };
    });
    let ready = false, near = false, running = false, time = 0, k = 1;
    const lit = () => box.closest('.up, .on') || box.matches(':hover');
    const awake = () => ready && near && lit() && !box.closest('.paused');
    const hinge = p => {
      pen.translate(p.hx, p.hy);
      pen.rotate(p.turn);
      if (p.kind === 1) { pen.rotate(p.way); pen.transform(1, 0, -p.turn * .5, 1 - Math.min(.35, Math.abs(p.turn) * .6), 0, 0); pen.rotate(-p.way); } // a leaf also tilts away as it bends
      pen.translate(-p.hx, -p.hy);
    };
    function paint() {
      pen.setTransform(k, 0, 0, k, 0, 0);
      pen.clearRect(0, 0, ...LOGO);
      pen.drawImage(letters, 0, 0, ...LOGO);
      for (const p of parts) {
        pen.setTransform(k, 0, 0, k, 0, 0);
        if (p.on >= 0) hinge(parts[p.on]);
        hinge(p);
        pen.drawImage(leaves, p.sx, p.sy, p.w, p.h, p.x, p.y, p.w, p.h);
      }
      copy.clearRect(0, 0, gray.width, gray.height);
      copy.drawImage(canvas, 0, 0);
    }
    function blow(dt) {
      for (let left = Math.min(dt, 100) / 1000; left > 0; left -= .008) {
        const h = Math.min(left, .008);
        time += h;
        for (const p of parts) {
          const g = gust(p.hx, p.hy, time), a = p.way + p.turn, flutter = Math.sin(time * (8 + p.i % 5) + p.i * 1.7) * .3 * g;
          const goal = GIVE[p.kind] * (g * (-Math.sin(a) - .18 * Math.cos(a)) + flutter); // the wind pushes a leaf until it points downwind
          p.speed += (p.beat * p.beat * (goal - p.turn) - .36 * p.beat * p.speed) * h;
          p.turn += p.speed * h;
        }
      }
    }
    function size(wide) {
      k = wide / LOGO[0];
      if (canvas.width !== wide) for (const c of [gray, canvas]) { c.width = wide; c.height = Math.round(LOGO[1] * k); }
    }
    function go() {
      if (running || !awake()) return;
      const wide = Math.round(Math.min(LOGO[0], canvas.clientWidth * sharp()));
      if (!wide) return;
      size(wide);
      running = true;
      animate(dt => {
        blow(dt);
        paint();
        return running = !!awake();
      });
    }
    box.addEventListener('pointerenter', go);
    box.addEventListener('pointermove', e => {
      const b = box.getBoundingClientRect(), z = LOGO[0] / b.width, x = (e.clientX - b.left) * z, y = (e.clientY - b.top) * z;
      for (const p of parts) {
        const close = 1 - Math.hypot(x - p.hx - Math.cos(p.way) * 25, y - p.hy - Math.sin(p.way) * 25) / 150;
        if (close > 0) p.speed = clamp(p.speed + close * GIVE[p.kind] * .7 * (Math.cos(p.way) * clamp(e.movementY, -30, 30) - Math.sin(p.way) * clamp(e.movementX, -30, 30)), -7, 7);
      }
    });
    new IntersectionObserver(([e]) => { near = e.isIntersecting; go(); }).observe(box);
    breezes.push({ go, start() {
      ready = true;
      size(LOGO[0]);
      paint();
      for (const c of [gray, canvas]) { c.setAttribute('aria-hidden', 'true'); box.append(c); }
      box.classList.add('windy');
      go();
    } });
  }
  if (!still) {
    document.querySelectorAll('.bloom').forEach(breeze);
    addEventListener('load', () => {
      letters.src = 'work/logo-base.webp';
      leaves.src = 'work/logo-leaves.webp';
      Promise.all([letters.decode(), leaves.decode()]).then(() => breezes.forEach(b => b.start())).catch(() => {}); // without them, the still logo stays
    });
  }

  function layoutStage() {
    const box = stage.getBoundingClientRect(), W = stage.clientWidth, H = stage.clientHeight, dpr = sharp();
    screen.width = Math.round(W * dpr);
    screen.height = Math.round(H * dpr);
    buildWalls();
    phone.style.setProperty('--fit', phone.clientWidth / 390);
    demo.layout();
    for (const s of scenes) {
      light.font = `700 100px ${FONT}`;
      light.letterSpacing = '-4.5px';
      const wide = Math.max(...s.lines.map(l => light.measureText(l).width)) / 100, at = s.title.getBoundingClientRect();
      s.big = Math.min(W * .89 / wide, H * .74 / (s.lines.length * .86));
      s.em = parseFloat(getComputedStyle(s.title).fontSize);
      s.x = at.left - box.left;
      s.y = at.top - box.top + at.height / 2;
    }
  }

  // Black cells over everything. k = 0 hides the scene, k = 1 shows it; they shrink in a wave from the title outwards.
  function drawCover(k) {
    if (k >= 1) return;
    const W = screen.width, H = screen.height, size = Math.round((stage.clientWidth < 760 ? 20 : 30) * sharp());
    light.fillStyle = '#000';
    for (let y = 0; y < H; y += size) for (let x = 0; x < W; x += size) {
      const far = Math.hypot((x / W - .35) * 1.1, y / H - .5), d = Math.ceil(size * (1 - span(k * 1.5 - far, 0, .5)));
      if (d > 0) light.fillRect(x + ((size - d) >> 1), y + ((size - d) >> 1), d, d);
    }
  }

  // n: which scene. t: how far it has played, 0 to 1. leave: how far the cells have closed over it, 0 to 1.
  function drawStage(n, t, leave) {
    const H = stage.clientHeight, dpr = sharp(), s = scenes[n];
    light.clearRect(0, 0, screen.width, screen.height);
    const docked = t > .38;
    scenes.forEach((other, i) => { other.el.classList.toggle('now', i === n && t > 0); other.el.classList.toggle('docked', i === n && docked); });
    if (docked && s.step < 0 && s.steps.length) setStep(s, 0);
    if (!docked && s.step >= 0) { setStep(s, -1); s.el.classList.remove('held'); hands(false); }

    const enter = span(t, 0, .24), settle = smooth(span(t, .36, .56));
    if (!leave) drawCover(span(t, 0, .34));
    if (enter > 0) drawTitle(light, s.lines, mix(s.big * mix(.5, 1, spring(smooth(enter))), s.em, settle) * dpr,
      mix(margin(), s.x, settle) * dpr, mix(H / 2 + 24, s.y, settle) * dpr, cellFor(enter, s.big * dpr), 1, 'left');
    if (leave) drawCover(1 - leave);
  }
  const margin = () => parseFloat(root.style.getPropertyValue('--margin')) || 16;

  const PLAY_TIME = 3400, LEAVE_TIME = 550;
  let scene = 0, played = 0, leaving = 0, wanted = -1, playing = false;
  const finished = new Set();
  function pickScene() {
    const down = -storyEl.getBoundingClientRect().top / innerHeight;
    if (down < -.7) return; // not there yet
    wanted = clamp(Math.floor(down + .5), 0, scenes.length - 1);
    if (!playing && (scene !== wanted || played < 1)) { playing = true; animate(playStage); }
  }
  function playStage(dt) {
    if (scene !== wanted) {
      // The cells close over the old scene, then open on the new one.
      leaving = played ? leaving + dt / LEAVE_TIME : 1;
      if (leaving >= 1) { drawStage(scene, 0, 0); scene = wanted; played = 0; leaving = 0; }
    } else if (leaving) leaving = Math.max(0, leaving - dt / LEAVE_TIME); // you came back in time
    else played = Math.min(1, played + dt / PLAY_TIME * (finished.has(scene) ? 1.5 : 1));
    if (played === 1) finished.add(scene);
    drawStage(scene, played, leaving);
    playing = scene !== wanted || leaving > 0 || played < 1;
    return playing;
  }
  /* ---------- Size everything, then play the name once ---------- */
  const name = new Field(document.querySelector('.hero canvas'), buildName);
  let wide = 0, high = 0;
  function layout() {
    wide = root.clientWidth;
    high = innerHeight;
    name.layout();
    const dpr = ratio();
    for (const p of pops) {
      const style = getComputedStyle(p.el);
      p.em = parseFloat(style.fontSize);
      p.canvas.style.width = wide + 'px';
      p.canvas.width = Math.round(wide * dpr);
      p.canvas.height = Math.round(p.canvas.clientHeight * dpr);
      p.left = p.el.getBoundingClientRect().left;
    }
    pops.forEach(drawPop);
    if (still) return;
    layoutStage();
    drawStage(scene, played, leaving);
  }
  layout();
  root.classList.add('ready');
  document.fonts.load(`700 40px ${FONT}`).catch(() => {}).then(() => {
    layout();
    // Phones change height as the address bar hides, so only a big change in height counts.
    const check = () => { if (root.clientWidth !== wide || Math.abs(innerHeight - high) > 160) layout(); };
    new ResizeObserver(check).observe(document.body);
    addEventListener('resize', check);
    if (still) return;
    watchPops();
    addEventListener('scroll', pickScene, { passive: true });
    pickScene();
    name.pass(300);
  });

  /* ---------- Mark the current section in the menu ---------- */
  const links = [...document.querySelectorAll('nav a')];
  const watch = new IntersectionObserver(entries => {
    for (const e of entries) {
      const link = links.find(a => a.hash === '#' + e.target.id);
      if (!link) continue;
      if (e.isIntersecting) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }, { rootMargin: '-45% 0px -54.9% 0px' });
  document.querySelectorAll('main > section').forEach(s => watch.observe(s));

  /* ---------- Color for the project in the middle of the screen ---------- */
  const lights = new IntersectionObserver(entries => {
    for (const e of entries) e.target.classList.toggle('on', e.isIntersecting);
    breezes.forEach(b => b.go());
  }, { rootMargin: '-50% 0px -49.9% 0px' });
  document.querySelectorAll('article').forEach(a => lights.observe(a));

  /* ---------- Full-size view: step through a project's images with the buttons or arrow keys ---------- */
  const viewer = document.querySelector('.viewer'), big = viewer.querySelector('img'), caption = viewer.querySelector('p');
  const steps = [...viewer.querySelectorAll('[data-step]')];
  let set = [], at = 0;
  function show(i) {
    at = (i + set.length) % set.length;
    big.src = set[at].href;
    big.alt = set[at].querySelector('img').alt;
    caption.textContent = set.length > 1 ? `${at + 1} of ${set.length}` : '';
    steps.forEach(b => { b.hidden = set.length < 2; });
  }
  document.querySelectorAll('.piece').forEach(a => a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    set = [...a.parentElement.querySelectorAll('.piece')];
    show(set.indexOf(a));
    viewer.showModal();
  }));
  viewer.addEventListener('click', e => {
    const step = e.target.closest('[data-step]');
    if (step) show(at + +step.dataset.step);
    else if (e.target !== big) viewer.close();
  });
  viewer.addEventListener('keydown', e => {
    if (set.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); show(at + (e.key === 'ArrowRight' ? 1 : -1)); }
  });
  viewer.addEventListener('close', () => { set[at].focus(); big.removeAttribute('src'); });

  /* ---------- Copy the email address ---------- */
  const copy = document.querySelector('.copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
      copy.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(document.querySelector('.mail'));
      copy.textContent = 'Selected';
    }
    setTimeout(() => { copy.textContent = 'Copy email'; }, 2500);
  });

  // The scenes' pictures wait until the page itself has loaded, then arrive before you scroll to them.
  addEventListener('load', () => stage.querySelectorAll('img').forEach(i => { i.loading = 'eager'; }));
})();
