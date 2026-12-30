/* Rep's training engine. No screens and no storage in here: every function takes the log
   and gives back an answer, so all of it can be tested (see test/engine.test.js).

   The log is one flat object, the same shape the first version of the app saved:
     settings        { unit, rest, bar, plates, sound }
     d-2026-12-28    a day:       { items: [{ ex, name, m, s, sets: [{ w, r, done }] }], start, end, secs }
     p-<id>          a workout:   { name, items: [{ ex, sets, lo, hi }], days, mode, every, from, since }
     o-2026-12-28    a changed plan for one date: { plans: [ids] }
     x-<id>          an exercise the user made, or hid
     g-<exercise>    a goal       n-<exercise>    a note
   Weights are always stored in kg. */
const Engine = (() => {
  "use strict";
  const LB = 2.2046226;

  /* ---------- dates: "2026-12-28" everywhere, always the user's own time zone ---------- */
  const key = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const date = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const plus = (k, n) => { const d = date(k); d.setDate(d.getDate() + n); return key(d); };
  const between = (a, b) => Math.round((date(b) - date(a)) / 864e5);
  const weekday = k => (date(k).getDay() + 6) % 7; // Monday is 0
  const monday = k => plus(k, -weekday(k));

  /* ---------- units ---------- */
  const tidy = (n, to = 100) => Math.round(n * to) / to;
  const toShown = (kg, unit) => unit === "lb" ? tidy(kg * LB, 10) : tidy(+kg);
  const toKg = (shown, unit) => unit === "lb" ? shown / LB : +shown;
  // the smallest sensible jump, in the unit on screen
  function stepFor(kit, unit, shown) {
    if (kit === "db") return unit === "lb" ? (shown < 25 ? 2.5 : 5) : (shown < 12 ? 1 : 2);
    return unit === "lb" ? 5 : 2.5;
  }

  /* ---------- reading the log ---------- */
  const counted = s => !!s.done || (s.r !== "" && s.r != null);
  // Reading years of training over and over is slow, so the app calls remember(docs) after each change and the
  // answers below are then worked out once. Without that call nothing is kept.
  const books = new WeakMap();
  const remember = docs => { books.set(docs, {}); };
  const once = (docs, name, work) => { const b = books.get(docs); return b ? b[name] ??= Object.freeze(work()) : work(); };
  const dayKeys = docs => once(docs, "days", () => Object.keys(docs).filter(k => k.startsWith("d-")).map(k => k.slice(2)).sort());
  const day = (docs, k) => docs["d-" + k] || { items: [] };
  const trained = (docs, k) => day(docs, k).items.some(it => it.sets.some(counted));
  // every time an exercise was done, oldest first
  function sessions(docs, ex, before = "9999") {
    if (books.has(docs)) return (once(docs, "history", () => history(docs)).get(ex) || []).filter(x => x.k < before);
    return history(docs, ex).get(ex)?.filter(x => x.k < before) || [];
  }
  function history(docs, only) { // exercise -> [{ k, sets }]
    const all = new Map();
    for (const k of dayKeys(docs)) for (const it of day(docs, k).items) {
      if (only && it.ex !== only) continue;
      const sets = it.sets.filter(s => counted(s) && +s.r > 0);
      if (!sets.length) continue;
      if (!all.has(it.ex)) all.set(it.ex, []);
      const list = all.get(it.ex);
      if (list.at(-1)?.k === k) list.at(-1).sets.push(...sets); else list.push({ k, sets });
    }
    return all;
  }

  /* ---------- strength ---------- */
  // Epley's estimate of the most you could lift once. Sets above 12 reps say little about that, so they count as 12.
  const est = (w, r) => !(w > 0) || !(r > 0) ? 0 : r === 1 ? +w : w * (1 + Math.min(r, 12) / 30);
  const bestEst = sets => Math.max(0, ...sets.map(s => est(+s.w, +s.r)));
  const repsAt = (max, w) => Math.floor(30 * (max / w - 1) + 1e-6);
  const weightFor = (max, reps) => reps === 1 ? max : max / (1 + reps / 30);

  /* ---------- what to lift next ----------
     Reps first, then weight. Fill the rep range at one weight; once every set reaches the top of it, the weight
     goes up a step. Miss the bottom of the range twice running and it drops 10% to build back. */
  function next(docs, ex, spec, today, unit = "kg") {
    const { sets: count = 3, lo = 8, hi = 12, kit = "bar" } = spec;
    const past = sessions(docs, ex, today), last = past.at(-1), prev = past.at(-2);
    const fill = f => Array.from({ length: count }, (_, i) => f(last.sets[Math.min(i, last.sets.length - 1)], i));
    if (!last) return { kind: "first", why: kit === "time" || kit === "hold" ? "First time. Go easy and see how it feels." : `First time. Find a weight you can lift ${hi} times.`, sets: Array.from({ length: count }, () => ({ w: "", r: kit === "time" ? "" : lo })) };
    if (kit === "time") return { kind: "same", why: "Same as last time.", last, sets: fill(s => ({ w: s.w, r: +s.r })) };

    const reps = last.sets.map(s => +s.r), said = reps.slice(0, 5).join(", ");
    const top = Math.max(...last.sets.map(s => +s.w || 0));
    const heavy = last.sets.filter(s => (+s.w || 0) === top), low = Math.min(...heavy.map(s => +s.r));
    const gap = between(last.k, today);

    if (!top) { // bodyweight and holds: only reps can grow
      const by = kit === "hold" ? 5 : 1, word = kit === "hold" ? "5 more seconds" : "one more rep";
      if (gap >= 21) return { kind: "back", why: `First time in ${Math.round(gap / 7)} weeks. Ease back in.`, last, sets: fill(s => ({ w: "", r: Math.max(1, Math.round(s.r * .8)) })) };
      return { kind: "reps", why: `You got ${said} last time. Try ${word}.`, last, sets: fill(s => ({ w: "", r: +s.r + by })) };
    }

    const shown = toShown(top, unit), step = stepFor(kit, unit, shown);
    // a weight logged in the other unit (220.5 lb) goes to the nearest one that exists here
    const near = (n, grid) => Math.abs(n / grid - Math.round(n / grid)) * grid < .011;
    const foreign = unit === "lb" ? near(top, .25) && !near(top * LB, .5) : near(top * LB, 2.5) && !near(top, .25), snap = n => foreign ? tidy(Math.round(n / step) * step) : n;
    // lighter sets around the heavy ones stay as they are
    const shift = (to, r) => fill(s => {
      const own = +s.w || 0;
      return own === top ? { w: toKg(snap(to), unit), r: typeof r === "function" ? r(+s.r) : r } : { w: foreign ? toKg(snap(toShown(own, unit)), unit) : s.w, r: +s.r };
    });
    const lighter = () => Math.max(step, tidy(Math.floor(shown * .9 / step + 1e-6) * step));

    if (gap >= 21) return { kind: "back", why: `First time in ${Math.round(gap / 7)} weeks. Start 10% lighter.`, last, sets: shift(lighter(), r => Math.min(hi, Math.max(lo, r))) };
    if (low < lo) {
      const before = prev && prev.sets.filter(s => (+s.w || 0) >= top);
      if (before?.length && before.some(s => +s.r < lo)) return { kind: "down", why: "Short twice in a row. Drop 10% and build back up.", last, sets: shift(lighter(), hi) };
      return { kind: "hold", why: `You got ${said} last time. Same weight, aim for ${lo}.`, last, sets: shift(shown, r => Math.max(lo, r)) };
    }
    if (low >= hi && last.sets.length < count) return { kind: "hold", why: `Do all ${count} sets and the weight goes up.`, last, sets: shift(shown, hi) };
    if (low >= hi) {
      const to = tidy(shown + step), could = repsAt(est(shown, low), to);
      if (could < lo - 1 && low < hi + 5) return { kind: "reps", why: `The next weight is a big jump. Get ${low + 1} first.`, last, sets: shift(shown, low + 1) };
      return { kind: "up", up: step, why: `You got ${said} last time. ${foreign ? `Go up to ${snap(to)} ${unit}.` : `Add ${step} ${unit}.`}`, last, sets: shift(to, Math.min(hi, Math.max(lo, could))) };
    }
    return { kind: "reps", why: `You got ${said} last time. Try one more rep.`, last, sets: shift(shown, r => Math.min(hi, r + 1)) };
  }

  /* ---------- the bar ---------- */
  const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
  // plates for one side, heaviest first. `off` is what the plates on hand cannot make up.
  function load(total, bar, plates) {
    const side = [];
    let left = tidy((total - bar) / 2, 1000);
    if (left < 0) return { side, off: tidy(total - bar) };
    for (const p of [...plates].sort((a, b) => b - a)) while (left >= p - 1e-6 && side.length < 12) { side.push(p); left = tidy(left - p, 1000); }
    return { side, off: tidy(left * 2) };
  }
  // three climbing sets before the first heavy one, each loadable and none of them tiring
  function warmups(shown, bar, unit = "kg") {
    if (!(shown >= bar * 1.5)) return [];
    const step = unit === "lb" ? 10 : 5, out = [{ w: bar, r: 10 }];
    for (const [part, r] of [[.5, 5], [.7, 3], [.85, 2]]) {
      const w = bar + Math.round((shown * part - bar) / step) * step;
      if (w > out.at(-1).w && w < shown) out.push({ w, r });
    }
    return out;
  }

  /* ---------- records ---------- */
  // Marks each set that beat everything before it. The first time you do an exercise sets the bar, so it has no records.
  // Compared as shown on screen, so rounding between kg and lb cannot fake one.
  function records(docs, item, k, unit = "kg") {
    if (item.m.includes("Cardio")) return item.sets.map(() => "");
    const past = sessions(docs, item.ex, k).flatMap(x => x.sets).map(s => ({ w: toShown(+s.w || 0, unit), r: +s.r }));
    if (!past.length) return item.sets.map(() => "");
    return item.sets.map(s => {
      const w = toShown(+s.w || 0, unit), r = +s.r || 0;
      if (!s.done || !r) return "";
      const same = past.filter(x => x.w >= w), most = Math.max(0, ...same.map(x => x.r));
      const mark = !same.length ? "weight" : r > most ? "reps" : "";
      past.push({ w, r });
      return mark;
    });
  }

  /* ---------- schedule ---------- */
  const plans = docs => once(docs, "plans", () => Object.keys(docs).filter(k => k.startsWith("p-")).sort().map(k => ({ id: k.slice(2), ...docs[k] })));
  function repeatsOn(p, k) {
    const every = p.every || 1;
    if (p.mode === "once") return k === p.from;
    if (p.mode === "days") return !!p.from && k >= p.from && between(p.from, k) % every === 0;
    if (!(p.days || []).includes(weekday(k))) return false;
    return every === 1 || !p.from || (k >= p.from && between(monday(p.from), monday(k)) / 7 % every === 0);
  }
  // a change made for one date wins over the weekly schedule
  function planned(docs, k) {
    const all = plans(docs), one = docs["o-" + k];
    return one ? all.filter(p => one.plans.includes(p.id)) : all.filter(p => repeatsOn(p, k));
  }
  // when a schedule began, so earlier dates never count as missed (old ids start with their creation time)
  const sinceOf = p => p.since || key(new Date(parseInt(String(p.id).slice(0, -4), 36) || Date.now()));
  const missable = (docs, k) => docs["o-" + k] ? planned(docs, k).length > 0 : planned(docs, k).some(p => k >= sinceOf(p));
  // workouts in a row. Rest days change nothing, a missed planned day resets, today is never missed yet.
  function streaks(docs, today) {
    const first = dayKeys(docs).find(k => trained(docs, k));
    let now = 0, best = 0;
    if (!first) return { now, best };
    for (let k = first; k <= today; k = plus(k, 1)) {
      if (trained(docs, k)) { if (k < today || !day(docs, k).start) best = Math.max(best, ++now); }
      else if (k < today && missable(docs, k)) now = 0;
    }
    return { now, best };
  }
  function nextPlanned(docs, after) {
    for (let i = 1; i <= 21; i++) { const k = plus(after, i), p = planned(docs, k); if (p.length) return { k, p }; }
    return null;
  }

  /* ---------- muscles ---------- */
  const MUSCLES = ["Chest", "Back", "Shoulders", "Biceps", "Triceps", "Forearms", "Abs", "Glutes", "Quads", "Hamstrings", "Calves", "Cardio"];
  const BIG = ["Chest", "Back", "Glutes", "Quads", "Hamstrings"];
  // helpers count as half a set
  function setsOn(d) {
    const t = {};
    d.items.forEach(it => {
      const n = it.sets.filter(counted).length;
      if (!n) return;
      it.m.forEach(m => t[m] = (t[m] || 0) + n);
      (it.s || []).forEach(m => t[m] = (t[m] || 0) + n / 2);
    });
    return t;
  }
  function muscleSets(docs, days, today) {
    const t = Object.fromEntries(MUSCLES.map(m => [m, 0]));
    dayKeys(docs).forEach(k => {
      const age = between(k, today);
      if (age >= 0 && age < days) Object.entries(setsOn(day(docs, k))).forEach(([m, n]) => { if (m in t) t[m] += n; });
    });
    return t;
  }
  // How rested each muscle is, 0 to 1, and when it will be ready. A rule of thumb: big muscles need one and a half
  // to three days, small ones one to two, longer after more sets.
  function recovery(docs, now) {
    const out = Object.fromEntries(MUSCLES.filter(m => m !== "Cardio").map(m => [m, { ready: 1, at: 0, last: "" }]));
    dayKeys(docs).forEach(k => {
      const d = day(docs, k), end = d.end || (d.start ? now : +date(k) + 18 * 36e5);
      if (end > now + 864e5) return;
      Object.entries(setsOn(d)).forEach(([m, n]) => {
        if (!out[m]) return;
        out[m].last = k;
        const hours = BIG.includes(m) ? Math.min(72, 32 + n * 4) : Math.min(48, 22 + n * 4);
        const ready = Math.min(1, Math.max(0, (now - end) / (hours * 36e5)));
        if (ready < out[m].ready) { out[m].ready = ready; out[m].at = end + hours * 36e5; }
      });
    });
    return out;
  }

  /* ---------- one workout, added up ---------- */
  function summary(docs, k, unit = "kg") {
    const d = day(docs, k), out = { sets: 0, volume: 0, secs: d.secs || 0, records: [], muscles: setsOn(d) };
    d.items.forEach(it => {
      const marks = records(docs, it, k, unit);
      it.sets.forEach((s, i) => {
        if (!counted(s)) return;
        out.sets++;
        if (!it.m.includes("Cardio")) out.volume += (+s.w || 0) * (+s.r || 0);
        if (marks[i]) { // keep only the best one for each exercise
          const old = out.records.findIndex(x => x.ex === it.ex);
          const one = { ex: it.ex, name: it.name, kind: marks[i], w: s.w, r: +s.r };
          if (old < 0) out.records.push(one); else if (marks[i] === "weight" || out.records[old].kind === "reps") out.records[old] = one;
        }
      });
    });
    return out;
  }

  /* ---------- goals: made from the user's own pace, so they stay within reach ---------- */
  const strength = s => (+s.w || 0) * (1 + (+s.r || 0) / 30);
  // the best set of the last three sessions is where the user is right now
  const form = list => list.slice(-3).flatMap(x => x.sets).reduce((a, b) => strength(b) > strength(a) || (strength(b) === strength(a) && +b.r > +a.r) ? b : a);
  function newGoal(docs, ex, info, hits, today, unit = "kg") {
    const list = sessions(docs, ex);
    if (!list.length) return null;
    const now = form(list), w = +now.w || 0, r = +now.r;
    const goal = { ex, name: info.name, m: info.m, from: today, hits, startW: w || "", startR: r, w: w || "", r };
    let weeks = 4;
    if (info.m.includes("Cardio")) { goal.r = r + Math.max(2, Math.round(r * .1)); goal.w = ""; }
    else if (!w) goal.r = r + Math.max(2, Math.round(r * .1));
    else {
      const recent = list.filter(x => between(x.k, today) <= 56), span = recent.length ? between(recent[0].k, recent.at(-1).k) : 0;
      let rate = .0075; // gain per week, when there is too little to go on
      if (recent.length >= 3 && span >= 14) {
        const best = x => Math.max(...x.sets.map(strength));
        rate = Math.min(.015, Math.max(.003, (best(recent.at(-1)) / best(recent[0]) - 1) / (span / 7)));
      }
      // a weight about six weeks up the road, for reps inside the usual range, and always a bit beyond today
      const { lo = 1, hi = 99, kit = "stack" } = info, shown = toShown(w, unit), step = stepFor(kit, unit, shown), here = strength({ w: shown, r });
      const to = tidy(shown + Math.max(1, Math.round(shown * rate * 6 / step)) * step), most = here * (1 + rate * 8);
      let reps = Math.min(hi, Math.max(lo, r));
      while (reps > lo && strength({ w: to, r: reps }) > most) reps--;
      while (reps < hi && strength({ w: to, r: reps }) <= here) reps++;
      goal.w = toKg(to, unit); goal.r = reps;
      weeks = Math.min(10, Math.max(4, Math.ceil((strength({ w: to, r: reps }) / here - 1) / rate)));
    }
    goal.due = plus(today, weeks * 7);
    return goal;
  }
  const reached = (docs, g, unit = "kg") => sessions(docs, g.ex).some(x => x.k >= g.from && x.sets.some(s => (g.w === "" || toShown(+s.w || 0, unit) >= toShown(g.w, unit)) && +s.r >= g.r));
  function goalPart(docs, g, unit = "kg") {
    if (reached(docs, g, unit)) return 1;
    const past = sessions(docs, g.ex);
    if (!past.length) return 0;
    const measure = s => g.w === "" ? +s.r : strength(s), from = measure({ w: g.startW, r: g.startR }), to = measure(g);
    return to > from ? Math.min(.95, Math.max(0, (measure(form(past)) - from) / (to - from))) : 0;
  }

  /* ---------- letting other people's data in ---------- */
  const KEY = /^(settings|[xpgn]-[A-Za-z0-9]+|[do]-\d{4}-\d\d-\d\d)$/;
  const num = v => v === "" || v == null || !isFinite(+v) || +v < 0 ? "" : +v;
  const text = (v, max = 60) => typeof v === "string" ? v.slice(0, max) : "";
  const words = v => Array.isArray(v) ? v.filter(x => typeof x === "string") : [];
  function cleanOne(k, v) {
    if (!KEY.test(k) || !v || typeof v !== "object" || Array.isArray(v)) return null;
    const kind = k === "settings" ? k : k[0];
    if (kind === "settings") {
      const out = { ...v, unit: v.unit === "lb" ? "lb" : "kg", rest: num(v.rest) === "" ? 90 : num(v.rest) };
      if (v.plates && typeof v.plates === "object") out.plates = Object.fromEntries(Object.entries(v.plates).filter(([u, l]) => PLATES[u] && Array.isArray(l)).map(([u, l]) => [u, PLATES[u].filter(p => l.includes(p))]));
      if (v.bar && typeof v.bar === "object") out.bar = Object.fromEntries(Object.entries(v.bar).filter(([u, b]) => PLATES[u] && num(b) !== "").map(([u, b]) => [u, num(b)]));
      return out;
    }
    if (kind === "d") {
      if (!Array.isArray(v.items)) return null;
      const items = v.items.filter(i => i && typeof i.ex === "string" && Array.isArray(i.sets)).map(i => ({
        ...i, name: text(i.name) || "Exercise", m: words(i.m), s: words(i.s),
        sets: i.sets.filter(s => s && typeof s === "object").map(s => ({ ...s, w: num(s.w), r: num(s.r), done: !!s.done }))
      }));
      return { ...v, items };
    }
    if (kind === "p") {
      if (!Array.isArray(v.items)) return null;
      return { ...v, name: text(v.name) || "My workout", days: Array.isArray(v.days) ? v.days.filter(n => Number.isInteger(n) && n >= 0 && n < 7) : [],
        items: v.items.filter(i => i && typeof i.ex === "string").map(i => ({ ...i, sets: Math.min(10, Math.max(1, Math.round(num(i.sets)) || 3)) })) };
    }
    if (kind === "o") return Array.isArray(v.plans) ? { plans: words(v.plans) } : null;
    if (kind === "x") return text(v.name) && Array.isArray(v.m) ? { ...v, name: text(v.name), m: words(v.m), s: words(v.s) } : null;
    if (kind === "g") return Array.isArray(v.m) && typeof v.ex === "string" && /^\d{4}-\d\d-\d\d$/.test(v.due) && /^\d{4}-\d\d-\d\d$/.test(v.from) ? { ...v, name: text(v.name), m: words(v.m), w: num(v.w), r: num(v.r) || 1 } : null;
    return text(v.text, 200) ? { text: text(v.text, 200) } : null;
  }
  function clean(data) {
    const docs = {}, bad = {};
    if (data && typeof data === "object") Object.entries(data).forEach(([k, v]) => { const one = cleanOne(k, v); if (one) docs[k] = one; else bad[k] = v; });
    return { docs, bad };
  }

  // one line per set, for a spreadsheet. A name starting with = or similar gets a quote so it stays text.
  function csv(docs, unit = "kg") {
    const cell = v => { v = String(v); if (/^[=+\-@\t]/.test(v) && isNaN(v)) v = "'" + v; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    const rows = [["Date", "Exercise", "Set", `Weight (${unit})`, "Reps"]];
    dayKeys(docs).forEach(k => day(docs, k).items.forEach(it => it.sets.filter(counted).forEach((s, i) => rows.push([k, it.name, i + 1, s.w === "" ? "" : toShown(s.w, unit), s.r]))));
    return rows.map(r => r.map(cell).join(",")).join("\r\n");
  }

  return { remember, key, date, plus, between, weekday, monday, toShown, toKg, stepFor, counted, dayKeys, day, trained, sessions, est, bestEst, weightFor, next, PLATES, load, warmups,
    records, plans, repeatsOn, planned, sinceOf, streaks, nextPlanned, MUSCLES, setsOn, muscleSets, recovery, summary, form, newGoal, reached, goalPart, clean, csv };
})();
if (typeof module !== "undefined") module.exports = Engine;
