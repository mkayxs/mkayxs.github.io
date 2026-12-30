/* Rep: screens and taps. The thinking is in engine.js, the exercise list and body drawing in library.js. */
(() => {
"use strict";
const E = Engine, $ = id => document.getElementById(id);
const DEMO = new URLSearchParams(location.search).has("demo"), FRAMED = parent !== window;
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = v => JSON.parse(JSON.stringify(v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const today = () => E.key(new Date());
const many = (n, one, more = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
const dates = {}, FULL = { weekday: "long", month: "long", day: "numeric" }, SHORT = { month: "short", day: "numeric" };
const nice = (k, o = FULL) => (dates[Object.entries(o)] ??= new Intl.DateTimeFormat("en-US", o)).format(E.date(k)); // making a formatter is slow, using one is not
const short = k => nice(k, SHORT);
const listed = l => l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " and " + l.at(-1);

/* ---------- storage: this phone first, the account copy when there is one ---------- */
const STORE = DEMO ? "rep.sample" : "workoutlog.v1";
let docs = {}, dirty = {}, col = null, cloud = "off", saveOk = true;
const queue = {}, timers = {}, aims = new Map();
function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (!saved) return;
    const { docs: good, bad } = E.clean(saved.docs);
    docs = good; dirty = saved.dirty || {};
    if (Object.keys(bad).length) localStorage.setItem(STORE + ".unread", JSON.stringify(bad)); // never thrown away
  } catch (e) {}
}
let known = null;
const fresh = () => { aims.clear(); known = null; E.remember(docs); }; // whatever was worked out from the old log is out of date
function keep() {
  fresh();
  try { localStorage.setItem(STORE, JSON.stringify({ docs, dirty })); saveOk = true; } catch (e) { saveOk = false; }
}
function put(id, data) {
  if (data) docs[id] = data; else delete docs[id];
  dirty[id] = 1; keep(); push(id);
}
function push(id) {
  if (!col) return;
  clearTimeout(timers[id]);
  timers[id] = setTimeout(() => {
    queue[id] = (queue[id] || Promise.resolve()).then(async () => {
      const data = docs[id], sent = JSON.stringify(data);
      try {
        if (data) await col.doc(id).set(JSON.parse(sent)); else await col.doc(id).delete();
        if (JSON.stringify(docs[id]) === sent) { delete dirty[id]; keep(); }
        cloud = "on";
      } catch (e) { cloud = "error"; }
    });
  }, 600);
}
async function connect() {
  try {
    if (DEMO || !window.claude?.use) return;
    const [db, user] = await Promise.all([window.claude.use("db"), window.claude.use("user")]);
    if (!db || !user) return;
    col = db.collection("data/users/" + await user.id());
    col.onSnapshot(snap => {
      if (snap.metadata?.fromCache) return;
      const seen = {};
      snap.docs.forEach(d => { seen[d.id] = 1; if (!dirty[d.id]) Object.assign(docs, E.clean({ [d.id]: clone(d.data()) }).docs); });
      Object.keys(docs).forEach(id => { if (!seen[id] && !dirty[id]) delete docs[id]; });
      keep(); cloud = "on";
      if (document.activeElement?.tagName !== "INPUT") paint();
    }, () => { cloud = "error"; });
    Object.keys(dirty).forEach(push);
  } catch (e) { cloud = "error"; }
}
const syncText = () => cloud === "on" ? "Saved to your account." : cloud === "error" ? "Not synced yet. It's safe on this phone." : saveOk ? "Saved on this phone, and nowhere else." : "This browser is blocking saving. Your log will be lost when you close it.";

/* ---------- settings and exercises ---------- */
const unit = () => docs.settings?.unit || "kg";
const restLen = () => docs.settings?.rest ?? 90;
const barW = () => docs.settings?.bar?.[unit()] ?? (unit() === "lb" ? 45 : 20);
const plates = () => docs.settings?.plates?.[unit()] || E.PLATES[unit()];
const sound = () => docs.settings?.sound !== false;
const set = o => put("settings", { unit: unit(), rest: restLen(), ...docs.settings, ...o });
const shown = kg => kg === "" || kg == null ? "" : E.toShown(kg, unit());
const kgs = kg => shown(kg) + " " + unit();
function all() {
  if (known) return known;
  const out = Object.fromEntries(EXERCISES.map(e => [e.id, e]));
  Object.keys(docs).filter(k => k.startsWith("x-")).forEach(k => { const id = k.slice(2); out[id] = { kit: docs[k].m.includes("Cardio") ? "time" : "stack", lo: 8, hi: 12, s: [], ...out[id], ...docs[k], id }; });
  return known = out;
}
const kitOf = it => all()[it.ex]?.kit || (it.m?.includes("Cardio") ? "time" : "stack");
const rangeOf = it => { const e = all()[it.ex]; return [it.lo || e?.lo || 8, it.hi || e?.hi || 12]; };
const setText = (kit, s) => kit === "time" ? `${s.r || 0} min${s.w !== "" ? `, ${s.w} km` : ""}` : kit === "hold" ? `${s.r || 0} sec` : s.w === "" || !+s.w ? many(+s.r || 0, "rep") : `${shown(s.w)} × ${s.r || 0}`;
const nameOf = k => { // what to call a day's workout
  const ids = [...new Set(E.day(docs, k).items.map(i => i.p).filter(Boolean))], names = ids.map(id => docs["p-" + id]?.name).filter(Boolean);
  return names.length ? listed(names) : "Workout";
};
function when(p) {
  const every = p.every || 1, D = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  if (p.mode === "once") return p.from ? "On " + short(p.from) : "No date yet";
  if (p.mode === "days") return every === 1 ? "Every day" : `Every ${every} days`;
  const d = p.days || [];
  if (!d.length) return "Whenever you like";
  return (d.length === 7 ? "Every day" : listed(d.length > 2 ? d.map(n => D[n].slice(0, 3)) : d.map(n => D[n]))) + (every > 1 ? `, every ${every} weeks` : "");
}
const clock = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const mins = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`; };
const live = () => E.dayKeys(docs).find(k => docs["d-" + k].start);

// what the engine says to do for one exercise on one day
function aim(k, it, count = it.sets.length) {
  const [lo, hi] = rangeOf(it), id = [k, it.ex, count, lo, hi].join();
  if (!aims.has(id)) aims.set(id, E.next(docs, it.ex, { sets: Math.max(1, count), lo, hi, kit: kitOf(it) }, k, unit()));
  return aims.get(id);
}

/* ---------- drawing: plates, icons, charts, the body ---------- */
const icon = p => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
const I = { x: "M6 6l12 12M18 6L6 18", check: "M5 12.5l4.5 4.5L19 7", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7", up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", gear: "M4 7h9M19 7h1M4 17h1M11 17h9M16 4v6M8 14v6" };
// competition colors, so what you see is what you pick up
const PLATE = { kg: { 25: ["red", 1, 22], 20: ["blue", .95, 20], 15: ["yellow", .85, 17], 10: ["green", .74, 14], 5: ["white", .56, 11], 2.5: ["red", .44, 9], 1.25: ["gray", .36, 7] },
  lb: { 45: ["blue", 1, 22], 35: ["yellow", .88, 18], 25: ["green", .76, 15], 10: ["white", .58, 11], 5: ["red", .46, 9], 2.5: ["gray", .36, 7] } };
const plate = p => { const [c, h, w] = PLATE[unit()][p]; return `<i class="pl ${c}" style="--h:${h};--w:${w}"></i>`; };
// one end of whatever is being lifted: plates on a bar, a dumbbell's head, or how far down the pin goes in a stack
function side(kit, w, fresh = 0) {
  const n = +shown(w) || 0;
  if (kit === "bar" || kit === "body") return E.load(n, kit === "bar" ? barW() : 0, plates()).side.map((p, i) => i >= fresh ? plate(p).replace('class="', 'class="new ') : plate(p)).join("");
  if (kit === "db") { const h = Math.min(1, .3 + n / (unit() === "lb" ? 110 : 50)); return n ? `<i class="pl white" style="--h:${h};--w:22"></i><i class="pl white" style="--h:${h * .8};--w:9"></i>` : ""; }
  if (kit === "stack") { const top = Math.max(unit() === "lb" ? 220 : 100, n), on = Math.round(n / top * 10); return `<span class="pin">${Array.from({ length: 10 }, (_, i) => `<i class="${i < on ? "on" : ""}"></i>`).join("")}</span>`; }
  return "";
}
function loadText(kit, w) {
  const n = +shown(w) || 0;
  if (kit === "db") return "In each hand";
  if (kit === "stack") return "On the machine";
  if (kit !== "bar") return "";
  const { side: l, off } = E.load(n, barW(), plates());
  if (off < 0) return n ? `Lighter than your ${barW()} ${unit()} bar` : "";
  if (off) return `Your plates make ${E.toShown(n - off, "kg")} ${unit()}, not ${n}`;
  return l.length ? "Each side: " + l.join(", ") : "Just the bar";
}
function spark(vals) {
  const lo = Math.min(...vals), hi = Math.max(...vals), at = vals.map((v, i) => [3 + i / (vals.length - 1) * 82, 27 - (hi > lo ? (v - lo) / (hi - lo) : .5) * 22]);
  return `<svg class="spark" viewBox="0 0 92 32" aria-hidden="true"><polyline points="${at.map(p => p.map(n => n.toFixed(1)).join()).join(" ")}"/><circle cx="${at.at(-1)[0]}" cy="${at.at(-1)[1].toFixed(1)}" r="3.5"/></svg>`;
}
let plot = null; // the chart on screen, for the finger to read
function chart(points) {
  const W = 358, H = 190, L = 34, R = 12, T = 12, B = 26, vals = points.map(p => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < hi * .06 || hi === lo) { lo -= Math.max(1, hi * .04); hi += Math.max(1, hi * .04); }
  const raw = (hi - lo) / 3, pow = 10 ** Math.floor(Math.log10(raw)), gap = [1, 2, 2.5, 5, 10].map(n => n * pow).find(n => n >= raw), base = Math.max(0, Math.floor(lo / gap) * gap), top = Math.ceil(hi / gap) * gap;
  const span = Math.max(1, E.between(points[0].k, points.at(-1).k));
  const x = p => L + 6 + E.between(points[0].k, p.k) / span * (W - L - R - 6), y = v => T + (top - v) / (top - base) * (H - T - B);
  const at = points.map(p => ({ ...p, x: x(p), y: y(p.v) }));
  plot = { at, W };
  let grid = "";
  for (let v = base; v <= top + gap / 9; v += gap) grid += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${+v.toFixed(1)}</text>`;
  const line = at.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" "), end = at.at(-1);
  return `<svg class="chart" id="chart" viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="From ${esc(points[0].say)} on ${short(points[0].k)} to ${esc(end.say)} on ${short(end.k)}. Every session is listed below.">
    <g class="grid">${grid}<text x="${L}" y="${H - 6}">${short(points[0].k)}</text><text x="${W}" y="${H - 6}" text-anchor="end">${short(end.k)}</text></g>
    <polyline pathLength="1" points="${line}"/><g class="mark" style="transform:translate(${end.x}px,0)"><line y1="${T}" y2="${H - B}"/><circle id="dot" cy="${end.y}" r="5"/></g></svg>`;
}
function readPlot(i) {
  const p = plot.at[plot.i = Math.min(plot.at.length - 1, Math.max(0, i))];
  document.querySelector(".chart .mark").style.transform = `translate(${p.x}px,0)`;
  $("dot").setAttribute("cy", p.y);
  $("read").innerHTML = `<b>${esc(p.say)}</b> <span>${short(p.k)}, ${esc(p.best)}</span>`;
}
function figure(back, light) {
  return `<svg viewBox="${back ? 724 : 0} 0 724 1448" aria-hidden="true">${Object.entries(BODY[back ? "back" : "front"]).map(([part, d]) => {
    const m = PARTS[part];
    return `<path d="${d}" ${m ? `data-a="muscle" data-m="${m}" style="--on:${light(m)}"` : 'class="skin"'}/>`;
  }).join("")}</svg>`;
}
const figures = light => `<div class="figures">${figure(false, light)}${figure(true, light)}</div>`;

/* ---------- the four main screens ---------- */
let tab = "today", month = today().slice(0, 7), bodyView = "ready";
const tag = t => t.kind === "up" ? `<em>+${t.up} ${unit()}</em>` : "";
function planRows(p, k) {
  const ex = all();
  return `<ul class="lifts">${p.items.filter(i => ex[i.ex]).map(i => {
    const e = ex[i.ex], it = { ...i, m: e.m, sets: [] }, t = aim(k, it, i.sets), s = t.sets.at(-1);
    const what = e.kit === "time" ? (s.r ? `${s.r} min` : "") : e.kit === "hold" ? `${i.sets} × ${s.r} sec` : `${i.sets} × ${s.r}`;
    return `<li><button data-a="exercise" data-id="${esc(i.ex)}"><span class="grow"><b>${esc(e.name)}</b><small>${what || many(i.sets, "set")}${tag(t)}</small></span>
      <span class="end mini">${e.kit === "bar" ? side("bar", s.w) : ""}</span><span class="kg">${s.w !== "" && e.kit !== "time" ? `${shown(s.w)}<small>${unit()}</small>` : t.kind === "first" ? "<small>New</small>" : ""}</span></button></li>`;
  }).join("")}</ul>`;
}
const guess = p => { const s = p.items.reduce((n, i) => n + (all()[i.ex]?.kit === "time" ? 25 * 60 : i.sets * ((restLen() || 60) + 45)), 0); return Math.max(5, Math.round(s / 300) * 5); };
function viewToday() {
  const k = today(), now = live(), due = E.planned(docs, k), list = E.plans(docs), done = !docs["d-" + k]?.start && E.trained(docs, k), s = E.streaks(docs, k);
  let h = `<header class="top"><p>${nice(k)}</p><button class="plain" data-a="settings">Settings</button></header>`;
  if (DEMO && !FRAMED) h += `<p class="notice">You're looking at sample data. <a href="${esc(location.pathname)}">Start your own log</a></p>`;
  if (now) {
    const d = docs["d-" + now], left = d.items.reduce((n, i) => n + i.sets.filter(x => !E.counted(x)).length, 0);
    h += `<h1>${esc(nameOf(now))}</h1><p class="lead"><span data-since="${d.start}"></span> in, ${left ? many(left, "set") + " to go" : "all sets done"}</p><button class="main" data-a="resume">Continue</button>`;
  } else if (done) {
    const r = E.summary(docs, k, unit());
    h += `<h1>Done for today</h1><p class="lead">${esc(nameOf(k))}: ${many(r.sets, "set")}${r.secs ? " in " + mins(r.secs) : ""}${r.records.length ? `, ${many(r.records.length, "record")}` : ""}.</p><button class="main quiet" data-a="day" data-k="${k}">See the workout</button>`;
  } else if (due.length) due.forEach(p => h += `<h1>${esc(p.name)}</h1><p class="lead">${many(p.items.length, "exercise")}, about ${guess(p)} minutes</p>${planRows(p, k)}<div class="stick"><button class="main" data-a="start" data-id="${esc(p.id)}">Start ${esc(p.name)}</button></div>`);
  else if (list.length) {
    const n = E.nextPlanned(docs, k);
    h += `<h1>Rest day</h1><p class="lead">${n ? `Next up: ${esc(listed(n.p.map(p => p.name)))} on ${nice(n.k, { weekday: "long" })}.` : "Nothing is planned. Pick any workout below."}</p>`;
  } else h += `<h1>What's the plan?</h1><p class="lead">Pick a program. You can change every part of it later.</p>
    <ul class="programs">${PROGRAMS.map((p, i) => `<li><button data-a="program" data-i="${i}"><b>${p.name}</b><span>${p.days}. ${p.why}</span></button></li>`).join("")}</ul><button class="wide" data-a="newPlan">Build my own</button>`;
  if (!list.length && !s.best) return h;
  const mon = E.monday(k), D = ["M", "T", "W", "T", "F", "S", "S"];
  h += `<section><h2>${s.now ? `${many(s.now, "workout")} in a row` : "Start a streak"}</h2><p class="mute">${s.now ? "Rest days don't break it. Skipping a planned day does." : "Finish a workout to begin."}${s.best > s.now ? ` Your best is ${s.best}.` : ""}</p>
    <div class="week">${D.map((l, i) => { const d = E.plus(mon, i), has = E.trained(docs, d) && !docs["d-" + d]?.start, plan = !has && d >= k && E.planned(docs, d).length; return `<button class="${has ? "has" : plan ? "plan" : ""} ${d === k ? "now" : ""}" data-a="day" data-k="${d}" aria-label="${nice(d)}${has ? ", done" : plan ? ", planned" : ""}"><span>${l}</span><i></i></button>`; }).join("")}</div></section>`;
  if (list.length) h += `<section><h2>My workouts</h2><ul class="rows">${list.map(p => `<li><button data-a="editPlan" data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small>${esc(when(p))}</small></button>${now ? "" : `<button class="small" data-a="start" data-id="${esc(p.id)}" aria-label="Start ${esc(p.name)}">Start</button>`}</li>`).join("")}</ul><button class="wide" data-a="newPlan">New workout</button></section>`;
  return h;
}

// the best of each session: estimated max for weights, otherwise reps, seconds or minutes
function track(ex, kit) {
  const list = E.sessions(docs, ex), weighted = kit !== "time" && kit !== "hold" && list.some(x => x.sets.some(s => +s.w > 0));
  return { weighted, points: list.filter(x => !weighted || E.bestEst(x.sets)).map(x => {
    const top = x.sets.reduce((a, b) => (weighted ? E.est(+b.w, +b.r) > E.est(+a.w, +a.r) : +b.r > +a.r) ? b : a);
    const v = weighted ? Math.round(E.toShown(E.est(+top.w, +top.r), unit()) * 10) / 10 : +top.r;
    return { k: x.k, v, say: weighted ? `${Math.round(v)} ${unit()}` : setText(kit, { ...top, w: "" }), best: "best set " + setText(kit, top) };
  }) };
}
function viewProgress() {
  const ex = all(), used = [...new Set(E.dayKeys(docs).flatMap(k => docs["d-" + k].items.map(i => i.ex)))], since = E.plus(today(), -56);
  const rows = used.map(id => ({ e: ex[id] || { id, name: "Exercise", kit: "stack" }, t: track(id, ex[id]?.kit || "stack") })).filter(r => r.t.points.length)
    .map(r => { const recent = r.t.points.filter(p => p.k >= since), from = recent[0] || r.t.points[0], to = r.t.points.at(-1); return { ...r, to, up: from.v ? to.v / from.v - 1 : 0, n: recent.length }; }).sort((a, b) => b.t.points.length - a.t.points.length || b.to.v - a.to.v);
  if (!rows.length) return `<h1>Progress</h1><p class="lead">Nothing to show yet. Finish a workout and every exercise gets its own chart here.</p>`;
  const ups = rows.filter(r => r.n >= 3 && r.t.weighted).map(r => r.up).sort((a, b) => a - b), mid = ups.length ? Math.round(ups[ups.length >> 1] * 100) : null;
  const goals = Object.keys(docs).filter(k => k.startsWith("g-")).map(k => docs[k]).filter(g => E.goalPart(docs, g, unit()) < 1).sort((a, b) => E.goalPart(docs, b, unit()) - E.goalPart(docs, a, unit())).slice(0, 3);
  return `<h1>${mid === null ? "Progress" : mid > 0 ? `${mid}% stronger` : mid < 0 ? `${-mid}% down` : "Holding steady"}</h1><p class="lead">${mid === null ? "Three sessions of an exercise and you'll see where it's heading." : "Your typical lift over the last eight weeks."}</p>
    ${goals.length ? `<section><h2>Closest goals</h2><ul class="goals">${goals.map(g => { const p = Math.round(E.goalPart(docs, g, unit()) * 100); return `<li><button data-a="exercise" data-id="${esc(g.ex)}"><span><b>${esc(g.name)}</b> ${esc(goalText(g))}</span><small>By ${short(g.due)}</small><i class="track"><i style="width:${p}%"></i></i></button></li>`; }).join("")}</ul></section>` : ""}
    <section><h2>Every lift</h2><p class="mute">The most you could lift once, estimated from your best set.</p>
    <ul class="lifts">${rows.map(r => `<li><button data-a="exercise" data-id="${esc(r.e.id)}"><span class="grow"><b>${esc(r.e.name)}</b><small>${r.t.points.length < 2 ? "One session so far" : `${r.up >= .005 ? `Up ${Math.round(r.up * 100)}%` : r.up <= -.005 ? `Down ${Math.round(-r.up * 100)}%` : "Level"}`}</small></span>${r.t.points.length > 1 ? spark(r.t.points.slice(-12).map(p => p.v)) : ""}<span class="kg">${Math.round(r.to.v)}<small>${r.t.weighted ? unit() : r.e.kit === "time" ? "min" : r.e.kit === "hold" ? "sec" : "reps"}</small></span></button></li>`).join("")}</ul></section>`;
}
const goalText = g => setText(all()[g.ex]?.kit || "stack", g);

const readyText = r => r.ready >= 1 ? "Ready" : (() => { const h = Math.ceil((r.at - Date.now()) / 36e5), k = E.key(new Date(r.at)); return h <= 1 ? "Ready in an hour" : k === today() ? `Ready in ${h} hours` : k === E.plus(today(), 1) ? "Ready tomorrow" : "Ready " + nice(k, { weekday: "long" }); })();
function viewMuscles() {
  const list = E.MUSCLES.filter(m => m !== "Cardio"), rec = E.recovery(docs, Date.now()), t = E.muscleSets(docs, 7, today()), ready = bodyView === "ready";
  const light = m => ready ? .16 + .84 * rec[m].ready ** 1.6 : t[m] ? .3 + .7 * Math.min(1, t[m] / 10) : .16;
  const tired = list.filter(m => rec[m].ready < 1), low = list.filter(m => t[m] < 10);
  const order = [...list].sort((a, b) => ready ? rec[a].ready - rec[b].ready : t[b] - t[a]);
  return `<h1>${ready ? (tired.length ? `${list.length - tired.length} of ${list.length} ready` : "All rested") : `${list.length - low.length} of ${list.length} on target`}</h1>
    <p class="lead">${ready ? "White is ready to train. Gray is still recovering." : "White got 10 sets or more in the last 7 days."}</p>
    <div class="seg" role="group" aria-label="Show"><button data-a="bodyView" data-v="ready" aria-pressed="${ready}">Ready to train</button><button data-a="bodyView" data-v="sets" aria-pressed="${!ready}">Last 7 days</button></div>
    ${figures(light)}
    <ul class="muscles">${order.map(m => `<li><button data-a="muscle" data-m="${m}"><b>${m}</b><i class="track"><i style="width:${Math.round((ready ? rec[m].ready : Math.min(1, t[m] / 10)) * 100)}%"></i></i><small>${ready ? readyText(rec[m]) : many(t[m], "set")}</small></button></li>`).join("")}</ul>
    <p class="mute">${ready ? "An estimate: big muscles take up to three days, small ones up to two, and more sets take longer." : "Around 10 sets a week per muscle is a good target for growing. Helping muscles count as half a set."}</p>`;
}

function viewCalendar() {
  const [y, m] = month.split("-").map(Number), first = new Date(y, m - 1, 1), count = new Date(y, m, 0).getDate(), now = today();
  const done = [];
  let cells = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<span>${d}</span>`).join("") + "<i></i>".repeat((first.getDay() + 6) % 7);
  for (let n = 1; n <= count; n++) {
    const k = `${month}-${String(n).padStart(2, "0")}`, has = E.trained(docs, k), plan = !has && k >= now && E.planned(docs, k).length;
    if (has) done.push(k);
    cells += `<button class="${has ? "has" : plan ? "plan" : ""} ${k === now ? "now" : ""}" data-a="day" data-k="${k}" aria-label="${nice(k)}${has ? ", done" : plan ? ", planned" : ""}">${n}</button>`;
  }
  const sums = done.map(k => ({ k, ...E.summary(docs, k, unit()) })), secs = sums.reduce((n, s) => n + s.secs, 0), vol = sums.reduce((n, s) => n + s.volume, 0);
  return `<header class="top month"><button class="icon" data-a="month" data-n="-1" aria-label="Month before">${icon(I.left)}</button><h1>${first.toLocaleDateString("en-US", { month: "long" })}${y === new Date().getFullYear() ? "" : ` <small>${y}</small>`}</h1><button class="icon" data-a="month" data-n="1" aria-label="Month after">${icon(I.right)}</button></header>
    <div class="cal">${cells}</div>
    <p class="lead">${done.length ? `${many(done.length, "workout")}${secs ? `, ${mins(secs)}` : ""}${vol ? `, ${Math.round(shown(vol)).toLocaleString("en-US")} ${unit()} lifted` : ""}.` : "No workouts this month. Tap a day to add one."}</p>
    <ul class="rows days">${sums.reverse().map(s => `<li><button data-a="day" data-k="${s.k}"><span class="date"><b>${+s.k.slice(8)}</b><small>${nice(s.k, { weekday: "short" })}</small></span><span class="grow"><b>${esc(nameOf(s.k))}</b><small>${many(s.sets, "set")}${s.secs ? `, ${mins(s.secs)}` : ""}</small></span>${s.records.length ? `<em>${many(s.records.length, "record")}</em>` : ""}</button></li>`).join("")}</ul>`;
}

/* ---------- lifting: one exercise, one set, one button ---------- */
let at = { i: 0, j: 0 }, rest = { end: 0, len: 0 }, wake = null, cheer = 0;
const liftKey = () => live() || today();
const items = () => E.day(docs, liftKey()).items;
const nextOpen = (from = 0) => { const l = items(); for (let n = 0; n < l.length; n++) { const i = (from + n) % l.length, j = l[i].sets.findIndex(s => !E.counted(s)); if (j >= 0) return { i, j }; } return null; };
// the numbers on screen: what was logged, or what was dialed in, or what the engine suggests
function dial(i, j) {
  const it = items()[i], s = it.sets[j];
  if (E.counted(s)) return { w: s.w, r: s.r };
  const t = aim(liftKey(), it), want = t.sets[j] || t.sets.at(-1), before = it.sets.slice(0, j).findLastIndex(E.counted);
  let { w, r } = want;
  if (before >= 0 && ((t.sets[before] || t.sets.at(-1)).w === want.w || w === "")) w = it.sets[before].w; // changed the weight a set ago? stay there
  return { w: s.t?.w ?? w, r: s.t?.r ?? r };
}
function turn(field, v) { // v is in kg, or reps
  const k = liftKey(), d = clone(E.day(docs, k)), s = d.items[at.i].sets[at.j];
  if (E.counted(s)) s[field] = v; else s.t = { ...dial(at.i, at.j), [field]: v };
  put("d-" + k, d);
}
function dialsFor(kit, w) {
  const n = +shown(w) || 0;
  if (kit === "hold") return [{ f: "r", step: 5, label: "seconds" }];
  if (kit === "time") return [{ f: "r", step: 1, label: "minutes" }, { f: "w", step: .5, label: "km" }];
  const step = E.stepFor(kit === "body" ? "bar" : kit, unit(), n);
  if (kit === "body") return [{ f: "r", step: 1, label: "reps" }, { f: "w", step, label: unit() + " added" }];
  return [{ f: "w", step, label: unit() }, { f: "r", step: 1, label: "reps" }];
}
const facing = (kit, f, v) => f === "w" && kit !== "time" ? shown(v) : v;
function liftHead(l) {
  return `<header><button class="icon" data-a="leave" aria-label="Back to Today, keep the workout running">${icon(I.down)}</button><button class="plain" data-a="queue">Exercise ${at.i + 1} of ${l.length}</button><span class="clock" data-since="${E.day(docs, liftKey()).start}"></span></header>
    <div class="dots">${l.map((it, i) => `<button data-a="jump" data-i="${i}" aria-label="${esc(it.name)}, ${it.sets.filter(E.counted).length} of ${it.sets.length} sets done" ${i === at.i ? 'aria-current="true"' : ""} style="--n:${it.sets.length}"><i style="width:${it.sets.length ? it.sets.filter(E.counted).length / it.sets.length * 100 : 0}%"></i></button>`).join("")}</div>`;
}
function viewLift() {
  const l = items();
  if (!l.length) return `<header><button class="icon" data-a="leave" aria-label="Back to Today">${icon(I.down)}</button><span class="clock" data-since="${E.day(docs, liftKey()).start}"></span></header><div class="empty"><h1>Empty workout</h1><p class="lead">Add the first exercise.</p><button class="main" data-a="pickLive">Add an exercise</button><button class="wide" data-a="discard">Cancel this workout</button></div>`;
  at.i = Math.min(at.i, l.length - 1); at.j = Math.min(at.j, Math.max(0, l[at.i].sets.length - 1));
  const it = l[at.i], kit = kitOf(it), s = it.sets[at.j], done = E.counted(s), v = dial(at.i, at.j), t = aim(liftKey(), it), [big, small] = dialsFor(kit, v.w), more = nextOpen(at.i), marks = E.records(docs, it, liftKey(), unit()), note = docs["n-" + it.ex]?.text;
  const btn = (d, dir) => `<button data-a="nudge" data-f="${d.f}" data-n="${dir * d.step}" data-hold aria-label="${d.step} ${d.label} ${dir < 0 ? "less" : "more"}">${dir < 0 ? "−" : "+"}${d.step === 1 ? "" : `<small>${d.step}</small>`}</button>`;
  const box = (d, cls) => `<input id="dial-${d.f}" class="${cls}" data-dial="${d.f}" inputmode="decimal" autocomplete="off" enterkeyhint="done" aria-label="${d.label}" placeholder="0" value="${esc(facing(kit, d.f, v[d.f]))}" style="--c:${String(facing(kit, d.f, v[d.f]) || 0).length}">`;
  return liftHead(l) + `
    <div class="what"><button class="title" data-a="exercise" data-id="${esc(it.ex)}"><h1>${esc(it.name)}</h1></button><p class="why">${esc(t.why)}</p>${note ? `<p class="why own">${esc(note)}</p>` : ""}</div>
    <div class="rig ${kit}"><div class="end l">${big.f === "w" ? side(kit, v.w) : ""}</div><label class="num">${box(big, "big")}<span>${big.label}</span></label><div class="end r">${big.f === "w" ? side(kit, v.w) : ""}</div></div>
    <p class="load" id="load">${loadText(kit, v.w)}</p>
    <div class="dials"><div class="pair">${btn(big, -1)}${btn(big, 1)}</div>${small ? `<div class="trio">${btn(small, -1)}<label>${box(small, "mid")}<span>${small.label}</span></label>${btn(small, 1)}</div>` : ""}</div>
    <div class="sets" role="group" aria-label="Sets">${it.sets.map((x, j) => { const d = dial(at.i, j), was = t.last?.sets[j]; return `<button data-a="pickSet" data-j="${j}" class="${E.counted(x) ? "has" : ""}" ${j === at.j ? 'aria-current="true"' : ""} aria-label="Set ${j + 1}, ${E.counted(x) ? "done, " : ""}${esc(setText(kit, d))}"><b>${esc(setText(kit, d))}</b><small>${marks[j] ? "Record" : was ? "last " + esc(setText(kit, was)) : "Set " + (j + 1)}</small></button>`; }).join("")}</div>
    <div class="tools">${kit === "bar" && E.warmups(+shown(v.w) || 0, barW(), unit()).length ? '<button data-a="warm">Warm up</button>' : ""}<button data-a="swap">Swap</button><button data-a="note">Note</button><button data-a="addSet">Add set</button>${done ? '<button data-a="undoSet">Undo set</button>' : it.sets.length > 1 ? '<button data-a="dropSet">Skip set</button>' : ""}</div>
    <footer><div id="rest" class="rest" hidden><i></i><b></b><span></span><button data-a="restMore">+30 s</button><button data-a="restStop">Skip</button></div>
    <button class="main" data-a="${done ? (more ? "onward" : "finish") : "log"}">${done ? (more ? "Next set" : "Finish workout") : `Log set ${at.j + 1}`}</button></footer>`;
}
let lastSide = 0;
function paintRig(fresh) { // redraw only the plates, so typing keeps its cursor
  const it = items()[at.i], kit = kitOf(it), v = dial(at.i, at.j);
  document.querySelectorAll("#lift .end").forEach(el => el.innerHTML = dialsFor(kit, v.w)[0].f === "w" ? side(kit, v.w, fresh ? lastSide : 99) : "");
  $("load").textContent = loadText(kit, v.w);
}
const same = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i; };

function tick() {
  document.querySelectorAll("[data-since]").forEach(el => el.textContent = clock((Date.now() - el.dataset.since) / 1000));
  const el = $("rest"), left = Math.ceil((rest.end - Date.now()) / 1000);
  if (rest.end && left <= 0 && !rest.rang) { rest.rang = true; buzz([180, 90, 180]); beep(); }
  if (rest.end && left <= -6) rest.end = 0;
  document.title = rest.end && left > 0 ? `${clock(left)} rest` : "Rep";
  if (!el) return;
  el.hidden = !rest.end;
  if (!rest.end) return;
  el.classList.toggle("go", left <= 0);
  el.style.setProperty("--left", Math.max(0, Math.min(1, (rest.end - Date.now()) / rest.len)));
  el.querySelector("b").textContent = left > 0 ? clock(left) : "Go";
  el.querySelector("span").textContent = left > 0 ? "rest" : "";
}
const saveRest = () => { try { if (!DEMO) localStorage.setItem("rep.rest", JSON.stringify(rest)); } catch (e) {} };
let ears = null;
let tapped = false; // sound and buzzing only follow a real tap, never the demo playing by itself
document.addEventListener("click", ev => { if (ev.isTrusted) tapped = true; }, true);
const touched = () => tapped;
const buzz = p => { if (touched()) navigator.vibrate?.(p); };
const listen = () => { if (touched()) try { ears ||= new (window.AudioContext || window.webkitAudioContext)(); ears.resume(); } catch (e) {} };
const listenSoon = () => setTimeout(listen, 40); // waking the speaker takes a moment, so the screen goes first
function beep() {
  if (!sound() || !ears) return;
  [0, .18].forEach((t, i) => { const o = ears.createOscillator(), g = ears.createGain(), n = ears.currentTime + t; o.frequency.value = i ? 990 : 660; g.gain.setValueAtTime(.0001, n); g.gain.exponentialRampToValueAtTime(.25, n + .02); g.gain.exponentialRampToValueAtTime(.0001, n + .16); o.connect(g).connect(ears.destination); o.start(n); o.stop(n + .17); });
}
async function stayAwake() { try { if ($("lift").open && !wake && !FRAMED) { wake = await navigator.wakeLock?.request("screen"); wake?.addEventListener("release", () => wake = null); } } catch (e) {} }
document.addEventListener("visibilitychange", () => { if (!document.hidden) { stayAwake(); tick(); } });

/* ---------- sheets: full-screen pages on top, each one closes back to the last ---------- */
let stack = [], draft = null, pick = null, editing = false;
const head = (title, extra = "") => `<header class="top"><h1 id="sheetTitle">${title}</h1><button class="plain" data-a="close">${stack.length > 1 ? "Back" : "Close"}</button></header>${extra}`;
const SHEETS = {
  exercise({ id }) {
    const e = all()[id] || { name: "Exercise", m: [], kit: "stack" }, t = track(id, e.kit), list = E.sessions(docs, id).reverse(), g = docs["g-" + id], p = t.points;
    let h = head(esc(e.name), `<p class="lead">${esc(listed(e.m))}. ${KITS[e.kit]}.</p>`);
    if (!list.length) return h + `<p class="mute">You haven't done this one yet. Its chart starts after the first session.</p>` + noteBox(id);
    h += `<p class="read" id="read"><b>${esc(p.at(-1).say)}</b> <span>${short(p.at(-1).k)}, ${esc(p.at(-1).best)}</span></p><p class="mute">${t.weighted ? "The most you could lift once, estimated." : "Best set of each session."}</p>${p.length > 1 ? chart(p) : ""}`;
    if (g) { const part = Math.round(E.goalPart(docs, g, unit()) * 100); h += `<section><h2>Goal: ${esc(goalText(g))}</h2><i class="track"><i style="width:${part}%"></i></i><p class="mute">By ${short(g.due)}. It's set from your own pace, and a new one follows when you hit it.</p></section>`; }
    if (t.weighted) {
      const max = Math.max(...p.slice(-3).map(x => x.v)), step = E.stepFor(e.kit, unit(), max);
      h += `<section><h2>What you could lift</h2><dl class="reps">${[1, 3, 5, 8, 10].map(r => `<div><dt>${many(r, "rep")}</dt><dd>${+(Math.floor(E.weightFor(max, r) / step) * step).toFixed(2)}</dd></div>`).join("")}</dl></section>`;
    }
    return h + noteBox(id) + `<section><h2>Every session</h2><ul class="log">${list.slice(0, 60).map(x => `<li><span>${nice(x.k, { weekday: "short", month: "short", day: "numeric" })}</span><b>${x.sets.map(s => esc(setText(e.kit, s))).join(", ")}</b></li>`).join("")}</ul></section>`;
  },
  muscle({ m }) {
    const r = E.recovery(docs, Date.now())[m], n = E.muscleSets(docs, 7, today())[m], list = Object.values(all()).filter(e => !e.hidden && e.m.includes(m)), last = e => E.sessions(docs, e.id).at(-1);
    return head(m, `<p class="lead">${readyText(r)}. ${many(n, "set")} in the last 7 days.</p>`) + `<section><h2>Exercises</h2><ul class="rows">${list.map(e => ({ e, l: last(e) })).sort((a, b) => (b.l?.k || "").localeCompare(a.l?.k || "") || a.e.name.localeCompare(b.e.name)).map(({ e, l }) => `<li><button data-a="exercise" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><small>${l ? `${short(l.k)}, ${esc(setText(e.kit, l.sets[0]))}` : "Not done yet"}</small></button></li>`).join("")}</ul></section>`;
  },
  warm() {
    const v = dial(at.i, at.j), w = +shown(v.w) || 0;
    return head("Warm up", `<p class="lead">Before ${w} ${unit()}. Rest just long enough to change the plates.</p>`) + `<ol class="warm">${E.warmups(w, barW(), unit()).map(s => `<li><span class="end">${side("bar", E.toKg(s.w, unit()))}</span><b>${s.w} × ${s.r}</b><small>${loadText("bar", E.toKg(s.w, unit()))}</small></li>`).join("")}</ol>`;
  },
  queue() {
    const l = items(), left = l.reduce((n, i) => n + i.sets.filter(s => !E.counted(s)).length, 0);
    return head("This workout") + `<ul class="rows">${l.map((it, i) => `<li><button data-a="jump" data-i="${i}"><b>${esc(it.name)}</b><small>${it.sets.filter(E.counted).length} of ${it.sets.length} sets</small></button>${movers("moveLive", i, l.length)}<button class="icon" data-a="dropLive" data-i="${i}" aria-label="Remove ${esc(it.name)}">${icon(I.x)}</button></li>`).join("")}</ul>
      <button class="wide" data-a="pickLive">Add an exercise</button><button class="main" data-a="finish">Finish workout</button>${left ? `<p class="mute center">${many(left, "set")} left. Sets you haven't logged won't be saved.</p>` : ""}<button class="plain center" data-a="discard">Throw this workout away</button>`;
  },
  note({ id }) { return head("Note") + noteBox(id, true); },
  done({ k, hit }) {
    const s = E.summary(docs, k, unit()), top = Math.max(1, ...Object.values(s.muscles));
    return head(esc(nameOf(k)) + " done") + `<dl class="sum"><div><dd>${mins(s.secs || 60)}</dd><dt>time</dt></div><div><dd>${s.sets}</dd><dt>${s.sets === 1 ? "set" : "sets"}</dt></div><div><dd>${Math.round(shown(s.volume)).toLocaleString("en-US")}</dd><dt>${unit()} lifted</dt></div></dl>
      ${s.records.length ? `<section><h2>${many(s.records.length, "new record")}</h2>${recordList(s)}</section>` : ""}${hit?.length ? `<section><h2>Goal reached</h2><p class="lead">${esc(listed(hit))}. The next one is ready.</p></section>` : ""}
      ${figures(m => s.muscles[m] ? .35 + .65 * s.muscles[m] / top : .16)}
      <button class="main" data-a="close">Done</button><button class="wide" data-a="share" data-k="${k}">Share as a story</button>`;
  },
  day({ k }) {
    const d = E.day(docs, k), now = today(), s = E.summary(docs, k, unit()), has = d.items.length > 0, title = has ? nameOf(k) : k > now ? "Planned" : k === now ? "Today" : "Nothing logged";
    let h = head(esc(title), `<p class="lead">${nice(k)}${has && s.sets ? `. ${many(s.sets, "set")}${s.secs ? `, ${mins(s.secs)}` : ""}${s.volume ? `, ${Math.round(shown(s.volume)).toLocaleString("en-US")} ${unit()}` : ""}` : ""}.</p>`);
    if (k >= now && !has) {
      const on = E.planned(docs, k), l = E.plans(docs);
      h += l.length ? `<ul class="rows picks">${l.map(p => { const is = on.some(x => x.id === p.id); return `<li><button data-a="planFor" data-k="${k}" data-id="${esc(p.id)}" aria-pressed="${is}"><b>${esc(p.name)}</b><small>${is ? "Planned" : "Tap to plan it"}</small></button></li>`; }).join("")}</ul><p class="mute">This changes only this date, not your weekly schedule.</p>` : `<p class="mute">Make a workout first, then plan it here.</p>`;
      return h;
    }
    if (!has) return h + `<p class="mute">Trained that day? Add what you did.</p><button class="main" data-a="pickPast" data-k="${k}">Add an exercise</button>`;
    h += d.items.map((it, i) => {
      const kit = kitOf(it), marks = E.records(docs, it, k, unit());
      return `<section><h2><button data-a="exercise" data-id="${esc(it.ex)}">${esc(it.name)}</button>${editing ? `<button class="icon" data-a="dropItem" data-k="${k}" data-i="${i}" aria-label="Remove ${esc(it.name)}">${icon(I.x)}</button>` : ""}</h2>` + (editing
        ? `<ul class="edit">${it.sets.map((x, j) => `<li><span>${j + 1}</span>${kit === "hold" ? "" : `<label><input id="w-${i}-${j}" data-past="w" data-k="${k}" data-i="${i}" data-j="${j}" inputmode="decimal" autocomplete="off" value="${esc(facing(kit, "w", x.w))}"><small>${kit === "time" ? "km" : unit()}</small></label>`}<label><input id="r-${i}-${j}" data-past="r" data-k="${k}" data-i="${i}" data-j="${j}" inputmode="numeric" autocomplete="off" value="${esc(x.r)}"><small>${kit === "time" ? "min" : kit === "hold" ? "sec" : "reps"}</small></label><button class="icon" data-a="dropPast" data-k="${k}" data-i="${i}" data-j="${j}" aria-label="Remove set ${j + 1}">${icon(I.x)}</button></li>`).join("")}</ul><button class="small" data-a="addPast" data-k="${k}" data-i="${i}">Add a set</button>`
        : `<p class="setline">${it.sets.filter(E.counted).map((x, j) => `<b class="${marks[j] ? "rec" : ""}">${esc(setText(kit, x))}${marks[j] ? "<small>Record</small>" : ""}</b>`).join("")}</p>`) + `</section>`;
    }).join("");
    if (editing) return h + `<button class="wide" data-a="pickPast" data-k="${k}">Add an exercise</button><button class="main" data-a="edit">Done editing</button>`;
    return h + `<button class="main quiet" data-a="share" data-k="${k}">Share as a story</button><button class="wide" data-a="edit">Edit</button><button class="plain center" data-a="dropDay" data-k="${k}">Delete this workout</button>`;
  },
  plan() {
    const ex = all(), mode = draft.mode || "week", every = draft.every || 1, R = [[1, 5], [4, 6], [5, 8], [6, 10], [8, 12], [10, 15], [12, 20], [15, 30]];
    const often = word => `<div class="line"><span>Every ${every === 1 ? word : `${every} ${word}s`}</span><span class="step"><button data-a="every" data-n="-1" aria-label="More often">−</button><button data-a="every" data-n="1" aria-label="Less often">+</button></span></div>`;
    const from = label => `<label class="line"><span>${label}</span><input id="from" type="date" value="${esc(draft.from || today())}"></label>`;
    return head(docs["p-" + draft.id] ? "Edit workout" : "New workout") + `<input id="planName" class="field" placeholder="Name, like Leg day" aria-label="Workout name" maxlength="30" autocomplete="off" value="${esc(draft.name)}">
      <section><h2>Exercises</h2><ul class="build">${draft.items.map((i, n) => { const e = ex[i.ex], [lo, hi] = rangeOf(i), opts = R.some(r => r[0] === lo && r[1] === hi) ? R : [[lo, hi], ...R], plain = e && ["time", "hold"].includes(e.kit); return `<li><div class="line"><b>${esc(e?.name || "Deleted exercise")}</b>${movers("movePlan", n, draft.items.length)}<button class="icon" data-a="dropPlan" data-i="${n}" aria-label="Remove ${esc(e?.name)}">${icon(I.x)}</button></div>
        <div class="line"><span class="step"><button data-a="planSets" data-i="${n}" data-n="-1" aria-label="One set less">−</button><b>${many(i.sets, "set")}</b><button data-a="planSets" data-i="${n}" data-n="1" aria-label="One set more">+</button></span>${plain ? "" : `<label class="select"><select data-range="${n}" aria-label="Reps for ${esc(e?.name)}">${opts.map(r => `<option value="${r}" ${r[0] === lo && r[1] === hi ? "selected" : ""}>${r[0]} to ${r[1]} reps</option>`).join("")}</select></label>`}</div></li>`; }).join("")}</ul><button class="wide" data-a="pickPlan">Add exercises</button></section>
      <section><h2>When</h2><div class="seg" role="group" aria-label="Repeat">${[["week", "Weekdays"], ["days", "Every few days"], ["once", "One date"]].map(([m, l]) => `<button data-a="mode" data-m="${m}" aria-pressed="${mode === m}">${l}</button>`).join("")}</div>
      ${mode === "week" ? `<div class="weekdays">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w, n) => `<button data-a="planDay" data-n="${n}" aria-pressed="${draft.days.includes(n)}">${w}</button>`).join("")}</div>${often("week")}${every > 1 ? from("Starting") : ""}` : mode === "days" ? often("day") + from("Starting") : from("Date")}</section>
      <p class="error" id="msg" role="alert"></p><button class="main" data-a="savePlan">Save workout</button>${docs["p-" + draft.id] ? `<button class="plain center" data-a="dropPlanDoc" data-id="${esc(draft.id)}">Delete this workout</button>` : ""}`;
  },
  pick() {
    return head(pick.title) + `<input id="search" class="field" type="search" placeholder="Search ${Object.keys(all()).length} exercises" aria-label="Search exercises" autocomplete="off" value="${esc(pick.q)}">
      <div class="chips">${["All", ...E.MUSCLES].map(m => `<button data-a="filter" data-m="${m}" aria-pressed="${pick.m === m}">${m}</button>`).join("")}</div><ul class="rows picks" id="list">${pickList()}</ul>
      <section><h2>Not here?</h2><input id="newName" class="field" placeholder="Exercise name" aria-label="Name of the new exercise" maxlength="40" autocomplete="off"><div class="line"><label class="select"><select id="newMuscle" aria-label="Muscle it works">${E.MUSCLES.map(m => `<option ${m === pick.m ? "selected" : ""}>${m}</option>`).join("")}</select></label><label class="select"><select id="newKit" aria-label="Equipment">${Object.entries(KITS).map(([k, n]) => `<option value="${k}" ${k === "db" ? "selected" : ""}>${n}</option>`).join("")}</select></label></div><button class="wide" data-a="create">Add it</button></section>${pick.to === "plan" ? `<div class="stick"><button class="main" data-a="close">Done, ${many(draft.items.length, "exercise")}</button></div>` : ""}`;
  },
  settings() {
    const u = unit(), seg = (label, a, opts, on) => `<section><h2>${label}</h2><div class="seg" role="group" aria-label="${label}">${opts.map(([v, l]) => `<button data-a="${a}" data-v="${v}" aria-pressed="${on === v}">${l}</button>`).join("")}</div></section>`, mine = plates();
    return head("Settings") + seg("Weights in", "unit", [["kg", "Kilograms"], ["lb", "Pounds"]], u) + seg("Rest between sets", "restLen", [[0, "Off"], [60, "1:00"], [90, "1:30"], [120, "2:00"], [180, "3:00"]], restLen()) + seg("Your bar", "bar", (u === "lb" ? [45, 35, 25] : [20, 15, 10]).map(b => [b, `${b} ${u}`]), barW())
      + `<section><h2>Your plates</h2><p class="mute">Turn off the ones your gym doesn't have.</p><div class="discs">${E.PLATES[u].map(p => `<button class="${PLATE[u][p][0]}" data-a="plate" data-v="${p}" aria-pressed="${mine.includes(p)}" aria-label="${p} ${u} plates"><span>${p}</span></button>`).join("")}</div></section>`
      + seg("Sound when rest is over", "sound", [[1, "On"], [0, "Off"]], sound() ? 1 : 0)
      + `<section><h2>Backup</h2><p class="mute">${esc(syncText())}</p><div class="two"><button class="wide" data-a="backup">Save a backup</button><button class="wide" data-a="askRestore">Restore one</button></div><button class="wide" data-a="csv">Export a spreadsheet</button><input id="file" type="file" accept=".json,application/json" hidden></section>
      <button class="plain center" data-a="wipe">Delete everything</button>`;
  }
};
const noteBox = (id, focus) => `<section>${focus ? "" : "<h2>Note</h2>"}<textarea id="noteText" class="field" data-note="${esc(id)}" rows="3" maxlength="200" placeholder="Seat height, grip, what felt good" aria-label="Note" ${focus ? "autofocus" : ""}>${esc(docs["n-" + id]?.text || "")}</textarea></section>`;
const movers = (a, i, n) => `<button class="icon" data-a="${a}" data-i="${i}" data-n="-1" aria-label="Move up" ${i ? "" : "disabled"}>${icon(I.up)}</button><button class="icon" data-a="${a}" data-i="${i}" data-n="1" aria-label="Move down" ${i < n - 1 ? "" : "disabled"}>${icon(I.down)}</button>`;
const recordList = s => `<ul class="records">${s.records.map(r => { const kit = all()[r.ex]?.kit || "stack"; return `<li><span class="end mini">${kit === "bar" ? side("bar", r.w) : ""}</span><b>${esc(r.name)}</b><small>${esc(setText(kit, r))}, ${r.kind === "weight" ? "your heaviest" : "your most reps"}</small></li>`; }).join("")}</ul>`;
function pickList() {
  const q = pick.q.trim().toLowerCase(), was = {};
  E.dayKeys(docs).forEach(k => docs["d-" + k].items.forEach(i => was[i.ex] = k));
  const like = pick.like, score = e => like ? (e.m[0] === like.m[0] ? 4 : 0) + e.m.filter(m => like.m.includes(m)).length + (e.s || []).filter(m => (like.s || []).includes(m)).length * .5 + (e.kit !== like.kit ? .3 : 0) : 0;
  const l = Object.values(all()).filter(e => !e.hidden && e.id !== like?.id && (pick.m === "All" || e.m.includes(pick.m)) && e.name.toLowerCase().includes(q)).sort((a, b) => score(b) - score(a) || (was[b.id] ? 1 : 0) - (was[a.id] ? 1 : 0) || a.name.localeCompare(b.name));
  return l.map(e => { const on = pick.to === "plan" && draft.items.some(i => i.ex === e.id); return `<li><button data-a="choose" data-id="${esc(e.id)}" ${pick.to === "plan" ? `aria-pressed="${on}"` : ""}><b>${esc(e.name)}</b><small>${on ? "Added" : `${esc(e.m.join(", "))}`}</small></button>${docs["x-" + e.id] ? `<button class="icon" data-a="hideEx" data-id="${esc(e.id)}" aria-label="Delete ${esc(e.name)}">${icon(I.x)}</button>` : ""}</li>`; }).join("") || `<li class="mute">Nothing called that. Add it below.</li>`;
}

/* ---------- putting it on screen ---------- */
// swaps the content and puts the keyboard focus back where it was
function swapIn(el, html) {
  const on = el.contains(document.activeElement) ? document.activeElement : null;
  const mark = on && (on.id ? "#" + CSS.escape(on.id) : on.dataset.a ? `[data-a="${on.dataset.a}"]` + ["id", "i", "j", "n", "k", "m", "v", "f"].filter(x => on.dataset[x] != null).map(x => `[data-${x}="${CSS.escape(on.dataset[x])}"]`).join("") : "");
  el.innerHTML = html;
  if (mark) el.querySelector(mark)?.focus({ preventScroll: true });
}
const VIEWS = { today: viewToday, progress: viewProgress, muscles: viewMuscles, calendar: viewCalendar };
function paint() {
  swapIn($("view"), VIEWS[tab]());
  swapIn($("nav"), Object.keys(VIEWS).map(t => `<button data-a="tab" data-t="${t}" ${t === tab ? 'aria-current="page"' : ""}>${t[0].toUpperCase() + t.slice(1)}</button>`).join(""));
  if ($("lift").open) paintLift();
  if (stack.length) paintSheet();
  tick();
}
function paintLift() {
  const l = items(), v = l.length && l[at.i]?.sets.length ? dial(at.i, Math.min(at.j, l[at.i].sets.length - 1)) : null;
  swapIn($("floor"), viewLift());
  lastSide = v ? E.load(+shown(v.w) || 0, barW(), plates()).side.length : 0;
  tick();
}
function paintSheet() { const [name, args] = stack.at(-1); swapIn($("sheet").firstElementChild, SHEETS[name](args || {})); tick(); }
// In a page's phone mock-up a real modal would steal the page's focus, so there it opens without one.
const show = d => { if (FRAMED) return d.setAttribute("open", ""); if (!d.open) d.showModal(); if (!d.querySelector("[autofocus]")) d.focus({ preventScroll: true }); };
function open(name, args) {
  stack.push([name, args]); paintSheet(); show($("sheet")); $("sheet").scrollTop = 0;
  $("sheet").classList.remove("in"); void $("sheet").offsetWidth; $("sheet").classList.add("in");
}
function close(count = 1) {
  const [name] = stack.at(-1) || [];
  if (name === "note" || name === "exercise") saveNote();
  stack.splice(-count); editing = false;
  if (stack.length) paintSheet(); else if ($("sheet").open) $("sheet").close();
  paint();
}
const closeAll = () => { stack = []; editing = false; if ($("sheet").open) $("sheet").close(); };
function go(t) { tab = t; closeAll(); if ($("lift").open) $("lift").close(); paint(); $("main").scrollTop = 0; $("view").classList.remove("in"); void $("view").offsetWidth; $("view").classList.add("in"); }
function openLift() {
  at = nextOpen() || { i: Math.max(0, items().length - 1), j: 99 };
  if (!$("lift").open) { paintLift(); show($("lift")); } else paintLift();
  $("lift").scrollTop = 0; stayAwake();
}
let toastTimer;
function toast(text, undo) {
  const t = $("toast"), home = $("sheet").open ? $("sheet") : $("lift").open ? $("lift") : document.body;
  home.append(t); // stays touchable above an open page
  t.innerHTML = `<span>${esc(text)}</span>${undo ? "<button>Undo</button>" : ""}`;
  t.hidden = false; t.classList.toggle("plainly", !undo);
  if (undo) t.querySelector("button").onclick = () => { t.hidden = true; undo(); paint(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, undo ? 7000 : 3200);
}
// do something that loses data, with a way back
function undoable(text, ids, act) {
  const old = ids.map(id => [id, docs[id] && clone(docs[id])]);
  act(); paint(); toast(text, () => old.forEach(([id, d]) => put(id, d)));
}
function celebrate(kind, it, s) {
  const c = $("cheer");
  $("lift").append(c);
  c.innerHTML = `<b>${kind === "weight" ? "Heaviest yet" : "Most reps yet"}</b><span>${esc(it.name)}, ${esc(setText(kitOf(it), s))}</span>`;
  c.style.minHeight = document.querySelector("#lift .what").getBoundingClientRect().bottom + $("lift").scrollTop + "px"; // down to the bar, so no line is cut in half
  c.hidden = false; $("lift").classList.remove("hit"); void c.offsetWidth; $("lift").classList.add("hit");
  buzz([40, 40, 40, 40, 120]);
  clearTimeout(cheer); cheer = setTimeout(() => c.hidden = true, 2200);
}

/* ---------- the story image: 1080 by 1920, ready for Instagram ---------- */
async function storyImage(k) {
  await document.fonts.ready;
  const c = Object.assign(document.createElement("canvas"), { width: 1080, height: 1920 }), p = c.getContext("2d"), s = E.summary(docs, k, unit()), X = 90;
  const INK = { red: "#f0281e", blue: "#1f6bff", yellow: "#ffc917", green: "#12a84e", white: "#f4f4f4", gray: "#a0a0a0" };
  const say = (t, x, y, size, fill = "#fff", weight = 700, right) => { p.font = `${weight} ${size}px "Familjen Grotesk", sans-serif`; p.letterSpacing = `${-size * .03}px`; p.fillStyle = fill; p.textAlign = right ? "right" : "left"; p.fillText(t, x, y); return p.measureText(t).width; };
  p.fillStyle = "#000"; p.fillRect(0, 0, 1080, 1920);
  let size = 200; const title = nameOf(k);
  while (size > 70 && say(title, X, -500, size) > 900) size -= 5;
  say(title, X, 380, size); say(nice(k), X, 460, 44, "#a0a0a0", 500);
  const marks = Object.fromEntries(s.records.map(r => [r.ex, r])), best = E.day(docs, k).items.filter(i => i.sets.some(E.counted)).map(it => ({ it, kit: kitOf(it), top: it.sets.filter(E.counted).reduce((a, b) => E.est(+b.w, +b.r) > E.est(+a.w, +a.r) || (!+a.w && +b.r > +a.r) ? b : a) }));
  // the heaviest barbell lift of the day, loaded, right across the picture
  const star = best.filter(x => x.kit === "bar" && +x.top.w).sort((a, b) => b.top.w - a.top.w)[0];
  let y = 640;
  if (star) {
    const n = String(shown(star.top.w)), mid = 760;
    p.fillStyle = "#4a4a4a"; p.fillRect(0, mid - 10, 1080, 20);
    const half = say(n, 540 - say(n, 0, -500, 210) / 2, mid + 72, 210) / 2 + 40;
    p.fillStyle = "#000"; p.fillRect(540 - half, mid - 12, half * 2, 24); say(n, 540 - half + 40, mid + 72, 210);
    let x = half; p.fillStyle = "#8a8a8a"; [-1, 1].forEach(d => p.fillRect(540 + d * (x + 9) - 9, mid - 44, 18, 88)); x += 24;
    E.load(+n, barW(), plates()).side.forEach(w => { const [col, h, wide] = PLATE[unit()][w], W = wide * 2.7; p.fillStyle = INK[col]; [-1, 1].forEach(d => { p.beginPath(); p.roundRect(540 + d * (x + W / 2) - W / 2, mid - h * 180, W, h * 360, 10); p.fill(); }); x += W + 6; });
    const label = `${star.it.name}, ${n} ${unit()} × ${star.top.r}${marks[star.it.ex] ? ", a new record" : ""}`; say(label, 540 - say(label, 0, -500, 48) / 2, 1020, 48);
    y = 1200;
  }
  [[mins(s.secs || 60), "time"], [String(s.sets), "sets"], [Math.round(shown(s.volume)).toLocaleString("en-US"), unit() + " lifted"]].forEach(([n, l], i) => { say(n, X + [0, 370, 580][i], y, 84); say(l, X + [0, 370, 580][i], y + 55, 38, "#a0a0a0", 500); });
  best.filter(x => x !== star).slice(0, star ? 4 : 8).forEach(({ it, kit, top }, i) => {
    say(it.name, X, y + 190 + i * 84, 44);
    say((marks[it.ex] ? "Record, " : "") + (+top.w && kit !== "time" ? `${shown(top.w)} ${unit()} × ${top.r}` : setText(kit, top)), 990, y + 190 + i * 84, 44, marks[it.ex] ? "#fff" : "#a0a0a0", 500, true);
  });
  say("Rep", X, 1810, 60);
  return new Promise(r => c.toBlob(r, "image/png"));
}
function download(name, blob) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 9000);
}

/* ---------- taps ---------- */
const newItem = (e, n, extra = {}) => ({ ex: e.id, name: e.name, m: e.m, s: e.s || [], ...extra, sets: Array.from({ length: n }, () => ({ w: "", r: "", done: false })) });
const change = (k, f) => { const d = clone(E.day(docs, k)); f(d); put("d-" + k, d.items.length || d.start ? d : null); };
const shift = (l, i, n) => { const [x] = l.splice(i, 1); l.splice(i + n, 0, x); };
const saveNote = () => { const el = $("noteText"); if (el) { const v = el.value.trim(), id = "n-" + el.dataset.note; if (v !== (docs[id]?.text || "")) put(id, v ? { text: v } : null); } };
function refreshGoals(ids) { // a new goal for each exercise that has none, reached one, or ran out of time
  const hit = [], ex = all(), k = today();
  ids.forEach(id => {
    const g = docs["g-" + id], info = ex[id] || g;
    if (!info) return;
    const done = g && E.reached(docs, g, unit());
    if (g && !done && g.due >= k) return;
    const n = E.newGoal(docs, id, info, (g?.hits || 0) + (done ? 1 : 0), k, unit());
    if (n) { if (done) hit.push(info.name); put("g-" + id, n); }
  });
  return hit;
}
function chosen(e) {
  if (pick.to === "plan") {
    const i = draft.items.findIndex(x => x.ex === e.id);
    if (i < 0) draft.items.push({ ex: e.id, sets: e.kit === "time" ? 1 : 3 }); else draft.items.splice(i, 1);
    return paintSheet();
  }
  if (pick.to === "past") { change(pick.k, d => d.items.push({ ...newItem(e, 1), sets: [{ w: "", r: "", done: true }] })); close(); editing = true; return paintSheet(); }
  if (pick.to === "swap") {
    change(liftKey(), d => { // finished sets stay with the old exercise, the rest move to the new one
      const old = d.items[at.i], done = old.sets.filter(E.counted), left = old.sets.length - done.length, it = newItem(e, Math.max(1, left), old.p ? { p: old.p } : {});
      if (done.length) { old.sets = done; d.items.splice(++at.i, 0, it); } else d.items[at.i] = it;
    });
    at.j = 0;
  } else { change(liftKey(), d => d.items.push(newItem(e, e.kit === "time" ? 1 : 3))); at = { i: items().length - 1, j: 0 }; }
  closeAll(); paint();
}
const A = {
  tab: el => { saveNote(); go(el.dataset.t); }, settings: () => open("settings"), close: () => close(),
  exercise: el => open("exercise", { id: el.dataset.id }), muscle: el => open("muscle", { m: el.dataset.m }), day: el => open("day", { k: el.dataset.k }),
  bodyView: el => { bodyView = el.dataset.v; paint(); },
  month: el => { const [y, m] = month.split("-").map(Number); month = E.key(new Date(y, m - 1 + +el.dataset.n, 1)).slice(0, 7); paint(); },
  program: el => {
    const p = PROGRAMS[+el.dataset.i], ids = p.plans.map(([name, days, list], i) => { const id = Date.now().toString(36) + "a0" + i + Math.random().toString(36).slice(2, 3); put("p-" + id, { since: today(), name, days, mode: "week", every: 1, from: today(), items: list.map(([n, sets]) => ({ ex: "b" + n, sets })) }); return "p-" + id; });
    paint(); $("main").scrollTop = 0; toast(`${p.name} added`, () => ids.forEach(id => put(id, null)));
  },
  start: el => {
    const now = live(), k = today();
    if (now) return openLift();
    const p = docs["p-" + el.dataset.id], ex = all();
    change(k, d => {
      const have = new Set(d.items.map(i => i.ex));
      p.items.forEach(i => { if (ex[i.ex] && !have.has(i.ex)) d.items.push(newItem(ex[i.ex], i.sets, { p: el.dataset.id, ...(i.lo ? { lo: i.lo, hi: i.hi } : {}) })); });
      d.start = Date.now(); delete d.end;
    });
    listenSoon(); paint(); openLift();
  },
  resume: () => { listenSoon(); openLift(); }, leave: () => { $("lift").close(); paint(); $("main").scrollTop = 0; },
  jump: el => { closeAll(); const i = +el.dataset.i, j = items()[i].sets.findIndex(s => !E.counted(s)); at = { i, j: j < 0 ? items()[i].sets.length - 1 : j }; slide(); },
  pickSet: el => { at.j = +el.dataset.j; paintLift(); },
  nudge: el => {
    const f = el.dataset.f, kit = kitOf(items()[at.i]), v = dial(at.i, at.j), before = E.load(+shown(v.w) || 0, barW(), plates()).side;
    let n = +facing(kit, f, v[f]) || 0, by = +el.dataset.n;
    if (f === "w" && kit === "bar" && !n) n = barW(); else if (f === "w" && kit === "stack" && v.w === "" && by > 0) n = unit() === "lb" ? 40 : 20; else if (f === "w" && kit === "db" && v.w === "" && by > 0) n = unit() === "lb" ? 20 : 8;
    else n = Math.max(f === "r" ? 1 : 0, Math.round((n + by) * 100) / 100);
    turn(f, f === "w" && kit !== "time" ? (n || kit !== "body" ? E.toKg(n, unit()) : "") : n);
    buzz(8); paintLift();
    if (f === "w" && kit === "bar") { lastSide = same(before, E.load(+shown(dial(at.i, at.j).w) || 0, barW(), plates()).side); paintRig(true); }
  },
  log: () => {
    const k = liftKey(), it = items()[at.i], kit = kitOf(it), v = dial(at.i, at.j);
    const need = !(+v.r > 0) ? "r" : (kit === "bar" || kit === "db" || kit === "stack") && !(+v.w > 0) ? "w" : "";
    if (need) { toast(need === "w" ? "Set the weight first." : kit === "time" ? "Set the minutes first." : "Set the reps first."); return $("dial-" + need).focus(); }
    listenSoon();
    change(k, d => { d.items[at.i].sets[at.j] = { w: v.w, r: +v.r, done: true }; });
    const now = items()[at.i], kind = E.records(docs, now, k, unit())[at.j], was = at.i;
    const more = nextOpen(at.i);
    if (more && restLen() && kit !== "time") { rest = { end: Date.now() + restLen() * 1000, len: restLen() * 1000 }; saveRest(); }
    buzz(25);
    if (more) at = more;
    if (at.i !== was) slide(); else paintLift();
    if (!saveOk) toast("This browser is blocking saving."); else if (kind) celebrate(kind, now, v);
  },
  onward: () => { const n = nextOpen(at.i); if (n) { const move = n.i !== at.i; at = n; if (move) slide(); else paintLift(); } },
  undoSet: () => { change(liftKey(), d => { const s = d.items[at.i].sets[at.j]; d.items[at.i].sets[at.j] = { w: "", r: "", done: false, t: { w: s.w, r: s.r } }; }); rest.end = 0; saveRest(); paintLift(); },
  addSet: () => { change(liftKey(), d => d.items[at.i].sets.push({ w: "", r: "", done: false })); at.j = items()[at.i].sets.length - 1; paintLift(); },
  dropSet: () => { change(liftKey(), d => d.items[at.i].sets.splice(at.j, 1)); at = nextOpen(at.i) || { i: at.i, j: items()[at.i].sets.length - 1 }; paintLift(); },
  warm: () => open("warm"), queue: () => open("queue"), note: () => open("note", { id: items()[at.i].ex }),
  swap: () => { const it = items()[at.i]; pick = { to: "swap", q: "", m: "All", title: "Swap for", like: all()[it.ex] || { id: it.ex, m: it.m, s: it.s } }; open("pick"); },
  pickLive: () => { pick = { to: "live", q: "", m: "All", title: "Add exercise" }; open("pick"); },
  pickPast: el => { pick = { to: "past", k: el.dataset.k, q: "", m: "All", title: "Add exercise" }; open("pick"); },
  pickPlan: () => { pick = { to: "plan", q: "", m: "All", title: "Exercises" }; open("pick"); },
  filter: el => { pick.m = el.dataset.m; paintSheet(); }, choose: el => chosen(all()[el.dataset.id]),
  create: () => {
    const name = $("newName").value.trim();
    if (!name) return $("newName").focus();
    const id = uid(), kit = $("newKit").value, e = { name, m: [$("newMuscle").value], s: [], kit, ...(kit === "hold" ? { lo: 30, hi: 90 } : kit === "time" ? { lo: 20, hi: 40 } : {}) };
    put("x-" + id, e); chosen(all()[id]);
  },
  hideEx: el => { const id = "x-" + el.dataset.id; undoable(`${docs[id].name} deleted`, [id], () => put(id, { ...docs[id], hidden: true })); },
  moveLive: el => { change(liftKey(), d => shift(d.items, +el.dataset.i, +el.dataset.n)); at = nextOpen() || at; paint(); },
  dropLive: el => { const k = "d-" + liftKey(), it = items()[+el.dataset.i]; undoable(`${it.name} removed`, [k], () => { change(liftKey(), d => d.items.splice(+el.dataset.i, 1)); at = nextOpen() || { i: 0, j: 0 }; }); },
  discard: () => { const k = liftKey(), old = clone(docs["d-" + k]); rest.end = 0; saveRest(); put("d-" + k, null); go("today"); toast("Workout thrown away", () => { put("d-" + k, old); }); },
  finish: () => {
    const k = liftKey(), took = (Date.now() - E.day(docs, k).start) / 1000, forgot = took > 5 * 3600; // left running overnight is not a workout time
    change(k, d => {
      d.items.forEach(it => it.sets = it.sets.filter(E.counted).map(({ t, ...s }) => ({ ...s, done: true })));
      d.items = d.items.filter(it => it.sets.length);
      delete d.start; if (d.items.length) d.end = Date.now();
      if (!forgot) d.secs = (d.secs || 0) + Math.round(took);
    });
    rest.end = 0; saveRest();
    const kept = E.day(docs, k).items;
    go("today");
    if (!kept.length) return toast("No sets were logged, so nothing was saved.");
    const hit = refreshGoals(kept.map(i => i.ex));
    open("done", { k, hit });
    if (forgot) toast("The timer ran for over 5 hours, so no time was saved.");
  },
  restMore: () => { rest = { end: Math.max(rest.end, Date.now()) + 30000, len: Math.max(rest.len, rest.end - Date.now() + 30000) }; saveRest(); tick(); }, restStop: () => { rest.end = 0; saveRest(); tick(); },
  edit: () => { editing = !editing; if (!editing) { const [, a] = stack.at(-1); change(a.k, d => { d.items.forEach(i => i.sets = i.sets.filter(s => +s.r > 0)); d.items = d.items.filter(i => i.sets.length); }); } paint(); },
  addPast: el => { change(el.dataset.k, d => { const l = d.items[+el.dataset.i].sets, s = l.at(-1); l.push({ w: s?.w ?? "", r: s?.r ?? "", done: true }); }); paintSheet(); },
  dropPast: el => { change(el.dataset.k, d => d.items[+el.dataset.i].sets.splice(+el.dataset.j, 1)); paintSheet(); },
  dropItem: el => { const { k, i } = el.dataset, it = E.day(docs, k).items[+i]; undoable(`${it.name} removed`, ["d-" + k], () => change(k, d => d.items.splice(+i, 1))); },
  dropDay: el => { const k = el.dataset.k; closeAll(); undoable("Workout deleted", ["d-" + k], () => put("d-" + k, null)); },
  planFor: el => { const { k, id } = el.dataset, ids = E.planned(docs, k).map(p => p.id); put("o-" + k, { plans: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id] }); paint(); },
  newPlan: () => { draft = { id: uid(), name: "", items: [], days: [] }; open("plan"); },
  editPlan: el => { draft = { id: el.dataset.id, days: [], ...clone(docs["p-" + el.dataset.id]) }; open("plan"); },
  mode: el => { draft.mode = el.dataset.m; draft.every = 1; paintSheet(); }, every: el => { draft.every = Math.min(30, Math.max(1, (draft.every || 1) + +el.dataset.n)); paintSheet(); },
  planDay: el => { const n = +el.dataset.n, i = draft.days.indexOf(n); if (i < 0) draft.days.push(n); else draft.days.splice(i, 1); draft.days.sort(); paintSheet(); },
  planSets: el => { const i = draft.items[+el.dataset.i]; i.sets = Math.min(10, Math.max(1, i.sets + +el.dataset.n)); paintSheet(); },
  movePlan: el => { shift(draft.items, +el.dataset.i, +el.dataset.n); paintSheet(); }, dropPlan: el => { draft.items.splice(+el.dataset.i, 1); paintSheet(); },
  savePlan: () => {
    if (!draft.items.length) { $("msg").textContent = "Add at least one exercise first."; return; }
    const old = docs["p-" + draft.id], next = { mode: draft.mode || "week", every: draft.every || 1, days: draft.days, from: draft.from || today() };
    const sched = p => JSON.stringify([p.mode || "week", p.every || 1, p.days || [], (p.mode || "week") === "week" && (p.every || 1) === 1 ? "" : p.from || ""]);
    // a changed schedule counts from today, so days before it never count as missed
    put("p-" + draft.id, { ...old, ...next, since: old && sched(old) === sched(next) ? E.sinceOf({ ...old, id: draft.id }) : today(), name: draft.name.trim() || "My workout", items: draft.items });
    closeAll(); paint(); toast("Workout saved");
  },
  dropPlanDoc: el => { const id = "p-" + el.dataset.id, name = docs[id].name; closeAll(); undoable(`${name} deleted`, [id], () => put(id, null)); },
  unit: el => { set({ unit: el.dataset.v }); paint(); }, restLen: el => { set({ rest: +el.dataset.v }); paint(); }, sound: el => { set({ sound: el.dataset.v === "1" }); listen(); if (sound()) beep(); paint(); },
  bar: el => { set({ bar: { ...docs.settings?.bar, [unit()]: +el.dataset.v } }); paint(); },
  plate: el => { const p = +el.dataset.v, now = plates(); set({ plates: { ...docs.settings?.plates, [unit()]: E.PLATES[unit()].filter(x => x === p ? !now.includes(p) : now.includes(x)) } }); paint(); },
  backup: () => { download(`rep-backup-${today()}.json`, new Blob([JSON.stringify(docs)], { type: "application/json" })); toast("Backup saved to your downloads"); },
  csv: () => download(`rep-${today()}.csv`, new Blob(["\ufeff" + E.csv(docs, unit())], { type: "text/csv" })),
  askRestore: () => $("file").click(),
  wipe: () => { const ids = Object.keys(docs); if (live()) return toast("Finish the workout that's running first."); undoable("Everything deleted", ids, () => ids.forEach(id => put(id, null))); },
  share: async el => {
    const blob = await storyImage(el.dataset.k), file = new File([blob], `rep-${el.dataset.k}.png`, { type: "image/png" });
    try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] }); } catch (e) { if (e.name === "AbortError") return; }
    download(file.name, blob); toast("Image saved to your downloads");
  }
};
function slide() { paintLift(); const w = $("lift"); w.classList.remove("slide"); void w.offsetWidth; w.classList.add("slide"); }

document.addEventListener("click", ev => { const el = ev.target.closest("[data-a]"); if (el && !el.disabled) { if (held) { held = false; return; } A[el.dataset.a](el); } });
// holding + or - keeps going
let held = false, holding = 0;
const letGo = () => { clearInterval(holding); clearTimeout(holding); holding = 0; };
document.addEventListener("pointerdown", ev => {
  held = false; letGo();
  const el = ev.target.closest("[data-hold]");
  if (!el) return;
  const ask = { dataset: { ...el.dataset } };
  holding = setTimeout(() => { held = true; holding = setInterval(() => A.nudge(ask), 90); }, 420);
});
["pointerup", "pointercancel"].forEach(t => document.addEventListener(t, () => { letGo(); setTimeout(() => held = false, 60); }));
// swiping moves between exercises
let from = null;
$("lift").addEventListener("touchstart", e => { from = e.target.closest(".sets, input") ? null : [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
$("lift").addEventListener("touchend", e => {
  if (!from) return;
  const dx = e.changedTouches[0].clientX - from[0], dy = e.changedTouches[0].clientY - from[1], i = at.i + (dx < 0 ? 1 : -1);
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2 && items()[i]) A.jump({ dataset: { i } });
}, { passive: true });

document.addEventListener("input", ev => {
  const el = ev.target, d = el.dataset, n = v => { const t = v.replace(",", ".").replace(/[^\d.]/g, ""); return t === "" || isNaN(parseFloat(t)) ? "" : Math.min(9999, parseFloat(t)); };
  if (el.id === "search") { pick.q = el.value; $("list").innerHTML = pickList(); }
  else if (el.id === "planName") draft.name = el.value;
  else if (el.id === "from") draft.from = el.value;
  else if (d.range) { const [lo, hi] = el.value.split(",").map(Number); Object.assign(draft.items[+d.range], { lo, hi }); }
  else if (d.dial) { const kit = kitOf(items()[at.i]), v = n(el.value); el.style.setProperty("--c", Math.max(1, el.value.length)); turn(d.dial, d.dial === "w" && kit !== "time" && v !== "" ? E.toKg(v, unit()) : v); paintRig(); }
  else if (d.past) change(d.k, x => { const it = x.items[+d.i], v = n(el.value); it.sets[+d.j][d.past] = d.past === "w" && kitOf(it) !== "time" && v !== "" ? E.toKg(v, unit()) : v; });
});
document.addEventListener("change", async ev => {
  if (ev.target.dataset.dial) paintLift();
  if (ev.target.id === "noteText") saveNote();
  if (ev.target.id === "file" && ev.target.files[0]) {
    let data = {};
    try { data = JSON.parse(await ev.target.files[0].text()); } catch (e) {}
    const { docs: good } = E.clean(data.docs || data), ids = Object.keys(good), days = ids.filter(k => k.startsWith("d-")).length;
    if (!ids.length) return toast("That file isn't a backup from this app.");
    undoable(`Restored ${many(days, "day")} of training`, ids, () => ids.forEach(id => put(id, good[id])));
  }
});
document.addEventListener("focusin", ev => { if (ev.target.dataset.dial || ev.target.dataset.past) ev.target.select(); });
document.addEventListener("keydown", ev => {
  if (ev.key === "Enter" && ev.target.dataset.dial) ev.target.blur();
  if (ev.target.id === "chart" && plot && /^Arrow(Left|Right)$/.test(ev.key)) { ev.preventDefault(); readPlot((plot.i ?? plot.at.length - 1) + (ev.key === "ArrowLeft" ? -1 : 1)); }
});
["pointermove", "pointerdown"].forEach(t => document.addEventListener(t, ev => {
  const c = ev.target.closest?.("#chart");
  if (!c || !plot) return;
  const b = c.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width * plot.W;
  readPlot(plot.at.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(plot.at[best].x - x) ? i : best, 0));
}));
// Escape and Android's back gesture go one step back
$("sheet").addEventListener("cancel", ev => { ev.preventDefault(); close(); });
$("sheet").addEventListener("close", () => { if (stack.length && !$("sheet").open) closeAll(); });
$("lift").addEventListener("close", () => { wake?.release(); paint(); });
addEventListener("storage", ev => { if (ev.key === STORE && !DEMO) { read(); aims.clear(); paint(); } });

/* ---------- start ---------- */
if (DEMO) docs = SAMPLE(E); else read();
fresh();
try { if (!DEMO) { const r = JSON.parse(localStorage.getItem("rep.rest")); if (r?.end > Date.now()) rest = r; } } catch (e) {}
paint();
connect();
setInterval(tick, 250);
let shownDay = today();
setInterval(() => { if (shownDay !== today()) { shownDay = today(); aims.clear(); paint(); } }, 30000); // past midnight, Today is a new day
if (!DEMO && "serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.storage?.persist?.();
}

/* ---------- the tour: a page showing this app in a phone can ask for a scene ---------- */
if (DEMO && FRAMED) {
  document.body.classList.add("framed");
  let waits = [];
  const start = clone(docs);
  const later = (ms, f) => waits.push(setTimeout(f, ms));
  const tap = sel => { // press a button the way a thumb would, and show where
    const el = document.querySelector(sel);
    if (!el) return;
    const b = el.getBoundingClientRect(), t = $("tap");
    ($("lift").open ? $("lift") : document.body).append(t);
    t.style.left = b.left + b.width / 2 + "px"; t.style.top = b.top + b.height / 2 + "px";
    t.hidden = false; t.classList.remove("on"); void t.offsetWidth; t.classList.add("on");
    later(180, () => A[el.dataset.a](el));
  };
  const reset = () => { waits.forEach(clearTimeout); waits = []; rest.end = 0; tapped = false; docs = clone(start); keep(); $("tap").hidden = $("cheer").hidden = $("toast").hidden = true; closeAll(); if ($("lift").open) $("lift").close(); };
  const SCENES = {
    today: () => go("today"),
    lift: () => { tab = "today"; const p = E.planned(docs, today())[0]; A.start({ dataset: { id: p.id } }); later(900, () => tap('#lift .pair [data-a="nudge"]:last-child')); later(1900, () => tap('#lift [data-a="log"]')); },
    chart: () => { go("progress"); later(500, () => tap("#view .lifts button")); },
    muscles: () => go("muscles")
  };
  addEventListener("message", ev => { if (SCENES[ev.data?.show]) { reset(); SCENES[ev.data.show](); } });
  parent.postMessage({ app: "ready", code: Object.values(E).filter(f => typeof f === "function").map(String).join("\n\n") }, "*");
}
})();
