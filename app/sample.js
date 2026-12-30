/* Made-up training for the demo (index.html?demo). An imaginary lifter does what the engine suggests for
   twelve weeks and sometimes falls a rep short, so every number on screen is something the engine really said. */
const SAMPLE = E => {
  const docs = {}, today = E.key(new Date()), first = E.plus(today, -84), day = n => (E.weekday(today) + n) % 7;
  const log = {}; // each exercise's own days, which is all the engine needs to see
  let seed = 7;
  const luck = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  // workout, days from today in the week, [exercise, sets, starting weight]
  const plans = [["Leg day", 0, [[20, 4, 72.5], [24, 3, 60], [21, 3, 120], [25, 3, 35], [27, 3, 50]]],
    ["Push day", 2, [[0, 4, 55], [1, 3, 18], [10, 3, 32.5], [11, 3, 7], [18, 3, 22.5]]],
    ["Pull day", 5, [[7, 4, 50], [6, 3, 47.5], [12, 3, 17.5], [15, 3, 11], [16, 3, 12]]]];
  plans.forEach(([name, off, list], i) => docs["p-x" + i] = { name, items: list.map(([n, sets]) => ({ ex: "b" + n, sets })), days: [day(off)], mode: "week", every: 1, since: first, from: first });
  for (let k = first; k < today; k = E.plus(k, 1)) plans.forEach(([, off, list], i) => {
    if (E.weekday(k) !== day(off)) return;
    const items = list.map(([n, sets, start]) => {
      const e = EXERCISES[n], t = E.next(log[n] ??= {}, e.id, { sets, lo: e.lo, hi: e.hi, kit: e.kit }, k);
      const item = { ex: e.id, name: e.name, m: e.m, s: e.s, p: "x" + i, sets: t.sets.map((s, j) => ({ w: s.w === "" ? start : s.w, r: Math.max(e.lo - 1, (s.w === "" ? e.lo + 3 : s.r) + (luck() < .05 + j * .03 ? -1 : luck() < .5 ? 1 : 0)), done: true })) };
      log[n]["d-" + k] = { items: [item] };
      return item;
    });
    docs["d-" + k] = { items, secs: Math.round(2700 + luck() * 1100), end: +E.date(k) + 18.5 * 36e5 };
  });
  // the last leg day went perfectly, so today the squat goes up
  const last = docs["d-" + E.plus(today, -7)]?.items[0];
  if (last) { const top = Math.max(...last.sets.map(s => s.w)); last.sets = last.sets.map(() => ({ w: top, r: 10, done: true })); }
  plans.forEach(([, , list]) => list.forEach(([n]) => { const e = EXERCISES[n], then = Object.fromEntries(Object.entries(log[n]).filter(([k]) => k < "d-" + E.plus(today, -21))), g = E.newGoal(then, e.id, e, 1 + Math.floor(luck() * 3), E.plus(today, -21)); if (g) docs["g-" + e.id] = g; }));
  docs["n-b20"] = { text: "Belt on from the second set." };
  return docs;
};
