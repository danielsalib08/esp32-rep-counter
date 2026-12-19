// SalibSculpts Rep Counter app v2. Plain JS, no build step.
// Talks to the watch (rep_counter_v18) over Web Bluetooth. With v18 the app sends the
// workout plan to the watch and the watch runs the whole workout hands-free. All data is saved on the phone (localStorage).
"use strict";

// ===== Bluetooth IDs (must match rep_counter_v18.ino) =====
const SVC = "7a1e0001-5e9c-4b8a-9d3f-2c6b8e4f1a01";
const CHR = "7a1e0002-5e9c-4b8a-9d3f-2c6b8e4f1a01"; // watch -> phone (notify)
const CMD = "7a1e0003-5e9c-4b8a-9d3f-2c6b8e4f1a01"; // phone -> watch (write), v18+
const MODE_CODE = { CURL: "C", EXTEND: "X", RAISE: "R", ROW: "W", PRESS: "P" }; // null = "H" (by hand)
const WATCH_MAX_EX = 15;
const KEY = "rc2";

const PALETTES = [
  { name: "Salib Sculpts", p: "#E82C10", s: "#08090A" },
  { name: "Cobalt", p: "#2F7BFF", s: "#0B1020" },
  { name: "Volt", p: "#19C37D", s: "#0A0F0C" },
  { name: "Gold", p: "#F5A524", s: "#0F0D08" },
  { name: "Violet", p: "#8B5CF6", s: "#0E0B16" }
];
const FEELINGS = ["Great", "Good", "OK", "Tired", "Beat up"];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// ===== small helpers =====
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (v) => { const n = parseFloat(v); return isNaN(n) ? null : n; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Math.random().toString(36).slice(2, 10);
function dayKey(d) { d = d ? new Date(d) : new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function fmtTime(sec) { if (sec == null) return "--:--"; sec = Math.max(0, Math.floor(sec)); return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"); }
function shortDate(d) { d = new Date(d); return (d.getMonth() + 1) + "/" + d.getDate(); }
function weekStart(d) { d = new Date(d || Date.now()); d.setHours(0, 0, 0, 0); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return d; }
function e1rm(w, r) { return w > 0 ? w * (1 + r / 30) : r; } // Epley estimate
function toast(t) { const el = $("#toast"); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2200); }

// ===== saved state =====
function defaults() {
  return {
    v: 2,
    profile: {
      setupDone: false, name: "", units: "lb", heightFt: "", heightIn: "", heightCm: "", weight: "", age: "", sex: "",
      experience: "", goal: "", goals: { m1: "", m6: "", m12: "" }, goalTrack: { m1: null, m6: null, m12: null },
      style: { sets: 3, repLo: 8, repHi: 12, hard: "1-2", progression: "double", warmup: "new-muscle", drop: false, restpause: false, rir: false },
      days: [], reminders: false, equipment: "gym", equipList: ["db", "barbell", "cable", "machine", "bodyweight"],
      injuries: "", priorities: [], theme: { p: "#E82C10", s: "#08090A", mode: "dark" },
      buzz: { go: true, tired: true, rest: true }, targetSets: 8, trackBody: false
    },
    splitId: "daniel6", customSplits: [], exSettings: {}, sessions: [], bodyLog: [], active: null, setupStep: 0
  };
}
let S = load();
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { }
  if (!s) { s = defaults(); migrateV1(s); }
  const d = defaults();
  s.profile = Object.assign(d.profile, s.profile || {});
  s.profile.style = Object.assign(defaults().profile.style, s.profile.style || {});
  s.profile.theme = Object.assign(defaults().profile.theme, s.profile.theme || {});
  s.profile.buzz = Object.assign(defaults().profile.buzz, s.profile.buzz || {});
  s.profile.goals = Object.assign(defaults().profile.goals, s.profile.goals || {});
  s.profile.goalTrack = Object.assign(defaults().profile.goalTrack, s.profile.goalTrack || {});
  return Object.assign(d, s, { profile: s.profile });
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

// bring over sets logged with app v1 (one set per watch mode)
function migrateV1(s) {
  let old = [];
  try { old = JSON.parse(localStorage.getItem("repLog") || "[]"); } catch (e) { }
  const prefs = JSON.parse(localStorage.getItem("repPrefs") || "{}");
  const byDay = {};
  old.forEach((e) => {
    const ex = MODE_DEFAULT_EX[e.mode]; if (!ex) return;
    const k = dayKey(e.time);
    if (!byDay[k]) byDay[k] = { id: uid(), start: e.time, end: e.time, dayName: "Earlier workout", sets: [], feeling: null, imported: true };
    byDay[k].sets.push({ ex, weight: e.weight != null ? e.weight : null, reps: e.reps, type: "work", slow: e.slow || 0, rest: e.rest, time: e.time, failure: null });
    byDay[k].end = e.time;
  });
  s.sessions = Object.values(byDay).sort((a, b) => a.start < b.start ? -1 : 1);
  Object.keys(prefs).forEach((m) => {
    const ex = MODE_DEFAULT_EX[m]; if (!ex) return;
    s.exSettings[ex] = { weight: num(prefs[m].weight) };
  });
}

// ===== theme =====
function mix(hex, other, t) {
  const a = parseInt(hex.slice(1), 16), b = parseInt(other.slice(1), 16);
  const ch = (x, sh) => (x >> sh) & 255;
  const m = (sh) => Math.round(ch(a, sh) * (1 - t) + ch(b, sh) * t);
  return "#" + [16, 8, 0].map((sh) => m(sh).toString(16).padStart(2, "0")).join("");
}
function applyTheme() {
  const t = S.profile.theme, r = document.documentElement.style;
  r.setProperty("--p", t.p);
  document.body.classList.toggle("light", t.mode === "light");
  if (t.mode === "light") {
    r.setProperty("--pt", mix(t.p, "#000000", 0.25));
    ["--bg", "--card", "--raise", "--line", "--line2"].forEach((v) => r.removeProperty(v));
  } else {
    r.setProperty("--pt", mix(t.p, "#FFFFFF", 0.25));
    r.setProperty("--bg", t.s);
    r.setProperty("--card", mix(t.s, "#FFFFFF", 0.03));
    r.setProperty("--raise", mix(t.s, "#FFFFFF", 0.05));
    r.setProperty("--line", mix(t.s, "#FFFFFF", 0.12));
    r.setProperty("--line2", mix(t.s, "#FFFFFF", 0.16));
  }
  document.querySelector('meta[name="theme-color"]').content = t.mode === "light" ? "#F4F4F5" : t.s;
}

// ===== exercises, splits, settings =====
function allSplits() { return SPLIT_PRESETS.map((p) => Object.assign({ preset: true }, p)).concat(S.customSplits); }
function curSplit() { return allSplits().find((s) => s.id === S.splitId) || SPLIT_PRESETS[0]; }
function exName(id) { return EXERCISES[id] ? EXERCISES[id].name : id; }
function exSet(id) { if (!S.exSettings[id]) S.exSettings[id] = {}; return S.exSettings[id]; }
function target(id) {
  const st = S.profile.style, o = S.exSettings[id] || {};
  return { sets: o.sets || st.sets, lo: o.repLo || st.repLo, hi: o.repHi || st.repHi };
}
function inc(id) {
  const e = EXERCISES[id] || {};
  if (e.equip === "bodyweight") return S.profile.units === "kg" ? 2.5 : 5;
  if (S.profile.units === "kg") return e.equip === "db" ? 2 : 2.5;
  return 5;
}
function restTarget(id) {
  const o = S.exSettings[id] || {}; if (o.rest) return o.rest;
  const e = EXERCISES[id] || {};
  const compound = ["PRESS", "ROW"].includes(e.mode) || ["legs"].includes(e.group) && !/curl|extension|calf|adduction/i.test(e.name);
  return compound ? 180 : 120;
}
function u() { return S.profile.units; }
function workSets(id) {
  const out = [];
  S.sessions.forEach((s) => s.sets.forEach((x) => { if (x.ex === id && x.type !== "warmup") out.push(Object.assign({ session: s.id, date: s.start }, x)); }));
  return out;
}
function lastSession(id) {
  for (let i = S.sessions.length - 1; i >= 0; i--) {
    const sets = S.sessions[i].sets.filter((x) => x.ex === id && x.type === "work");
    if (sets.length) return { session: S.sessions[i], sets };
  }
  return null;
}
function sessionsFor(id) { return S.sessions.filter((s) => s.sets.some((x) => x.ex === id && x.type === "work")).map((s) => ({ s, sets: s.sets.filter((x) => x.ex === id && x.type === "work") })); }

// next weight to use + whether it's time to go heavier
function suggestion(id) {
  const t = target(id), rule = S.profile.style.progression, saved = exSet(id).weight;
  const hist = sessionsFor(id);
  if (!hist.length) return { weight: saved != null ? saved : null, heavier: false };
  const last = hist[hist.length - 1].sets;
  const w = Math.max(...last.map((x) => x.weight || 0));
  const hitAll = (sets) => sets.length >= 1 && sets.every((x) => x.reps >= t.hi);
  let heavier = false;
  if (rule === "double") heavier = hitAll(last);
  else if (rule === "double2") heavier = hist.length >= 2 && hitAll(last) && hitAll(hist[hist.length - 2].sets);
  else if (rule === "firstset") heavier = last[0].reps >= t.hi;
  const base = saved != null ? saved : w;
  if (heavier && base === w) return { weight: w + inc(id), heavier: true, from: w };
  return { weight: base, heavier: false };
}

// ===== watch (Bluetooth) =====
const W = { device: null, connected: false, live: null, lastKey: null, cmd: null, q: Promise.resolve() };
function parseMsg(text) {
  const p = text.trim().split(","); if (p.length < 9) return null;
  const m = { state: p[0], set: +p[1], mode: p[2], reps: +p[3], tired: p[4] === "1", lastRep: +p[5], slow: +p[6], rejected: +p[7], ms: +p[8] };
  if (p.length >= 13) { m.ex = +p[9]; m.setInEx = +p[10]; m.restLeft = +p[11]; m.plan = p[12]; } // v18 hands-free fields
  return m;
}
// "LOG,planId,k,ex,reps,slow,restTaken,endMs,nowMs" = one set the watch saved (sent when the app asks with "L")
function onWatchText(text) {
  text = text.trim();
  if (text.startsWith("LOG,")) {
    const p = text.split(","); const a = S.active;
    if (a && a.handsFree && p[1] === a.id) logWatchSet({ k: +p[2], ex: +p[3], reps: +p[4], slow: +p[5], rest: +p[6] || null, time: Date.now() - Math.max(0, (+p[8]) - (+p[7])) });
    return;
  }
  if (text.startsWith("LOGEND,")) { const a = S.active; if (a && a.handsFree) { a.synced = Date.now(); save(); render(); } return; }
  const m = parseMsg(text); if (m) onWatch(m);
}
// send lines to the watch, one write each, in order
function sendCmds(lines) {
  if (!W.cmd || !W.connected) return Promise.resolve(false);
  const enc = new TextEncoder();
  W.q = W.q.then(async () => {
    for (const l of lines) {
      const data = enc.encode(l);
      if (W.cmd.writeValueWithResponse) await W.cmd.writeValueWithResponse(data); else await W.cmd.writeValue(data);
    }
    return true;
  }).catch((err) => { toast("Watch didn't get it: " + err.message); return false; });
  return W.q;
}
function watchName(id) { return exName(id).normalize("NFKD").replace(/[^\x20-\x7E]/g, "").replace(/,/g, " ").slice(0, 21); }
// the plan as watch commands: P (start), E (numbers) and N (name) per exercise
function planLines(a) {
  const list = a.exercises.slice(0, WATCH_MAX_EX);
  const out = ["P," + list.length + "," + a.id];
  list.forEach((id, i) => {
    const e = EXERCISES[id] || {}, t = target(id), w = a.planW && a.planW[i] != null ? a.planW[i] : suggestion(id).weight;
    const wTxt = w != null ? (String(+w) + u()).slice(0, 7) : "";
    out.push(["E", i, (e.mode && MODE_CODE[e.mode]) || "H", t.sets, restTarget(id), t.hi, wTxt].join(","));
    out.push("N," + i + "," + watchName(id));
  });
  return out;
}
function sendPlan(start) {
  const a = S.active; if (!a || !W.cmd) return Promise.resolve(false);
  a.planW = a.exercises.map((id, i) => (a.planW && a.planW[i] != null ? a.planW[i] : suggestion(id).weight));
  save();
  return sendCmds(planLines(a).concat(start ? ["G"] : [], a.handsFree ? ["J," + a.cur, "L"] : []));
}
async function connectWatch() {
  if (!navigator.bluetooth) { sheet(`<h2>Bluetooth not available</h2><p class="dim">On iPhone, open this page in the free <b>Bluefy</b> app. On Android, use Chrome.</p><button class="btn" data-a="closeSheet">OK</button>`); return; }
  try {
    W.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SVC] }] });
    W.device.addEventListener("gattserverdisconnected", () => { W.connected = false; W.cmd = null; render(); });
    const server = await W.device.gatt.connect();
    const svc = await server.getPrimaryService(SVC);
    const chr = await svc.getCharacteristic(CHR);
    try { W.cmd = await svc.getCharacteristic(CMD); } catch (e) { W.cmd = null; } // older firmware: no hands-free
    chr.addEventListener("characteristicvaluechanged", (e) => onWatchText(new TextDecoder().decode(e.target.value)));
    await chr.startNotifications();
    W.connected = true;
    const first = parseMsg(new TextDecoder().decode(await chr.readValue()));
    if (first) { W.lastKey = first.set + "-" + first.ms; W.live = first; }
    toast(W.cmd ? "Watch connected" : "Watch connected (flash v18 for hands-free)");
    // a hands-free workout is running: re-send the plan (keeps the watch's progress) and pull missed sets
    if (S.active && S.active.handsFree && W.cmd) sendPlan(false);
    render();
  } catch (err) { toast("Couldn't connect: " + err.message); render(); }
}
function disconnectWatch() { if (W.device && W.device.gatt.connected) W.device.gatt.disconnect(); W.connected = false; W.cmd = null; render(); }

let pairReps = 0; // setup step: count test reps
function onWatch(m) {
  const prev = W.live; W.live = m;
  if (S.route === "setup" && m.reps > pairReps) pairReps = m.reps;
  const a = S.active;
  if (a && a.handsFree && m.plan === a.id) {
    // the watch runs the workout: follow it, and save each set it finishes
    if (m.state === "DONE") logWatchSet({ k: m.set - 1, ex: m.ex, reps: m.reps, slow: m.slow, time: Date.now() });
    else if (m.ex >= 0 && m.ex < a.exercises.length && m.ex !== a.cur) { a.cur = m.ex; save(); }
    if (m.state === "END" && !a.endAsked) { a.endAsked = true; save(); render(); finishWorkout(); return; }
    if (["workout", "today"].includes(S.route)) render();
    return;
  }
  if (a && m.state === "HOLD") { a.liveStart = Date.now(); }
  if (a && m.state === "DONE") {
    const key = m.set + "-" + m.ms;
    if (key !== W.lastKey && m.reps > 0) { W.lastKey = key; logSet({ reps: m.reps, slow: m.slow, fromWatch: true }); return; }
  }
  if (S.route === "workout" || S.route === "setup") render();
}

// ===== workout =====
function nextDayIndex() {
  const sp = curSplit(); const last = [...S.sessions].reverse().find((s) => s.splitId === sp.id && s.dayIdx != null);
  let i = last ? (last.dayIdx + 1) % sp.days.length : 0;
  return i;
}
function startWorkout(dayIdx) {
  const sp = curSplit(), d = sp.days[dayIdx];
  S.active = { id: uid(), start: new Date().toISOString(), splitId: sp.id, dayIdx, dayName: d[0], exercises: d[1].slice(), cur: 0, sets: [], restStart: null, warmDone: {} };
  S.route = "workout"; save();
  if (W.connected && W.cmd) goHandsFree(); else render();
}
// hand the workout to the watch: it shows each exercise, counts, rests and moves on by itself
function goHandsFree() {
  const a = S.active; if (!a) return;
  if (!W.connected) { toast("Connect the watch first"); return; }
  if (!W.cmd) { sheet(`<h2>Update the watch</h2><p class="dim">Hands-free needs firmware <b>rep_counter_v18</b> on the watch. Flash it from the Arduino app, then connect again.</p><button class="btn" data-a="closeSheet">OK</button>`); return; }
  a.handsFree = true; a.endAsked = false; save();
  sendPlan(true).then((ok) => { if (ok) toast("Watch is running it. Phone away!"); render(); });
  render();
}
// a set the watch finished (live, or caught up later from its memory)
function logWatchSet({ k, ex, reps, slow, rest, time }) {
  const a = S.active; if (!a) return;
  if (a.sets.some((x) => x.wk === k)) return;           // already have it
  const id = a.exercises[ex]; if (!id) return;
  logSet({ ex: id, reps, slow, fromWatch: true, weight: a.planW && a.planW[ex] != null ? a.planW[ex] : suggestion(id).weight, wk: k, time, rest, quiet: true });
}
function curEx() { const a = S.active; return a ? a.exercises[a.cur] : null; }
function needsWarmup(id) {
  const w = S.profile.style.warmup, e = EXERCISES[id]; if (!e || e.equip === "bodyweight" || w === "never") return false;
  if (w === "always") return true;
  const a = S.active; const before = a.exercises.slice(0, a.cur).filter((x) => a.sets.some((s) => s.ex === x));
  return !before.some((x) => EXERCISES[x] && EXERCISES[x].group === e.group);
}
function warmups(id) {
  const sg = suggestion(id); if (!sg.weight) return [];
  const r = (x) => Math.max(inc(id), Math.round(x / inc(id)) * inc(id));
  return [{ pct: 50, weight: r(sg.weight * 0.5), reps: 8 }, { pct: 75, weight: r(sg.weight * 0.75), reps: 4 }];
}
function logSet({ reps, weight, type, slow, fromWatch, ex, wk, time, rest: restIn, quiet }) {
  const a = S.active, id = ex || curEx(); if (!a || !id) return;
  const w = weight != null ? weight : ex ? suggestion(id).weight : num(($("#wInput") || {}).value) != null ? num($("#wInput").value) : suggestion(id).weight;
  const now = time || Date.now();
  const rest = restIn != null ? restIn : a.restStart && now > a.restStart ? Math.round((now - a.restStart) / 1000) : null;
  const set = { ex: id, weight: w, reps, type: type || "work", slow: slow || 0, rest, time: new Date(now).toISOString(), failure: null, rir: null, watch: !!fromWatch };
  if (wk != null) set.wk = wk;
  const prevBest = Math.max(0, ...workSets(id).map((x) => e1rm(x.weight || 0, x.reps)), ...a.sets.filter((x) => x.ex === id && x.type !== "warmup").map((x) => e1rm(x.weight || 0, x.reps)));
  a.sets.push(set);
  if (wk != null) a.sets.sort((x, y) => (x.wk != null && y.wk != null ? x.wk - y.wk : x.time < y.time ? -1 : x.time > y.time ? 1 : 0));
  if (w != null) exSet(id).weight = w;
  if (now >= (a.restStart || 0)) { a.restStart = now; a.restBuzzed = !!a.handsFree; } // in hands-free the watch buzzes
  if (set.type !== "warmup" && workSets(id).length + a.sets.filter((x) => x.ex === id && x.type !== "warmup").length > 1 && e1rm(w || 0, reps) > prevBest) { set.pr = true; toast("New PR on " + exName(id) + "!"); }
  save();
  const st = S.profile.style;
  if (!quiet && set.type === "work" && (st.hard === "failure" || st.rir)) askFailure(a.sets.indexOf(set));
  else render();
}
function askFailure(i) {
  const st = S.profile.style;
  let h = `<span class="label">Set logged · ${S.active.sets[i].reps} reps</span>`;
  if (st.hard === "failure") h += `<h2>Was that to failure?</h2><div class="grid2"><button class="btn" data-a="failure" data-i="${i}" data-v="yes">Yes</button><button class="btn ghost" data-a="failure" data-i="${i}" data-v="no">No</button></div>`;
  if (st.rir) h += `<h2>Reps left in the tank?</h2><div class="grid3">${[0, 1, 2, 3, 4].map((n) => `<button class="opt" data-a="rir" data-i="${i}" data-v="${n}">${n === 4 ? "4+" : n}</button>`).join("")}</div>`;
  h += `<button class="btn dash" data-a="closeSheet">Skip</button>`;
  sheet(h);
}
function finishWorkout() {
  const a = S.active; if (!a) return;
  sheet(`<span class="label">Workout done</span><h2>How are you feeling?</h2>
    <div class="chips">${FEELINGS.map((f) => `<button class="chip" data-a="feeling" data-v="${f}">${f}</button>`).join("")}</div>
    <div class="field"><span class="label">Anything to note? (optional)</span><textarea id="feelNote" placeholder="e.g. left shoulder tight, great pump"></textarea></div>
    <button class="btn ghost" data-a="feeling" data-v="">Skip</button>`);
}
function saveWorkout(feeling) {
  const a = S.active;
  if (a.handsFree) sendCmds(["X"]); // watch back to normal mode
  const note = ($("#feelNote") || {}).value || "";
  if (a.sets.length) S.sessions.push({ id: a.id, start: a.start, end: new Date().toISOString(), splitId: a.splitId, dayIdx: a.dayIdx, dayName: a.dayName, sets: a.sets, feeling, note });
  S.lastDone = a.sets.length ? a.id : null;
  S.active = null; S.route = a.sets.length ? "summary" : "today"; save(); closeSheet(); render();
}

// ===== stats =====
function weekSetsByRegion(start) {
  const from = weekStart(start).getTime(), to = from + 7 * 864e5, out = {};
  S.sessions.forEach((s) => {
    const t = new Date(s.start).getTime(); if (t < from || t >= to) return;
    s.sets.forEach((x) => {
      if (x.type === "warmup") return; const e = EXERCISES[x.ex]; if (!e) return;
      out[e.muscle] = (out[e.muscle] || 0) + 1;
      e.helpers.forEach((h) => (out[h] = (out[h] || 0) + 0.5));
    });
  });
  return out;
}
function streakWeeks() {
  let n = 0, w = weekStart();
  const has = (ws) => S.sessions.some((s) => { const t = new Date(s.start).getTime(); return t >= ws.getTime() && t < ws.getTime() + 7 * 864e5; });
  if (!has(w)) w = new Date(w.getTime() - 7 * 864e5);
  while (has(w)) { n++; w = new Date(w.getTime() - 7 * 864e5); }
  return n;
}
function prCount() { let n = 0; S.sessions.forEach((s) => s.sets.forEach((x) => { if (x.pr) n++; })); return n; }
function badges() {
  const sets = S.sessions.reduce((a, s) => a + s.sets.filter((x) => x.type !== "warmup").length, 0);
  return [
    ["First workout", S.sessions.length >= 1], ["10 workouts", S.sessions.length >= 10], ["50 workouts", S.sessions.length >= 50],
    ["First PR", prCount() >= 1], ["10 PRs", prCount() >= 10], ["4-week streak", streakWeeks() >= 4], ["100 hard sets", sets >= 100]
  ];
}
function regionDaysInSplit(sp) {
  const days = {}; const len = sp.days.length;
  sp.days.forEach((d) => { const seen = new Set(); d[1].forEach((id) => { const e = EXERCISES[id]; if (e) seen.add(e.muscle); }); seen.forEach((r) => (days[r] = (days[r] || 0) + 1)); });
  Object.keys(days).forEach((r) => (days[r] = days[r] * 7 / len));
  return days;
}

// ===== sheets =====
function sheet(html) { const el = $("#sheet"); el.innerHTML = `<div>${html}</div>`; el.hidden = false; }
function closeSheet() { const el = $("#sheet"); el.hidden = true; el.innerHTML = ""; }
$("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });

let picker = { q: "", group: "", cb: null };
function openPicker(cb) { picker = { q: "", group: "", cb }; drawPicker(); }
function drawPicker() {
  const avoid = (S.profile.injuries || "").toLowerCase();
  const list = Object.values(EXERCISES).filter((e) => (!picker.group || e.group === picker.group) &&
    (!picker.q || (e.name + " " + e.muscle).toLowerCase().includes(picker.q.toLowerCase())) &&
    (S.profile.equipment !== "pick" || S.profile.equipList.includes(e.equip)));
  sheet(`<div class="row"><h2>Pick an exercise</h2><button class="btn sm ghost" data-a="closeSheet">Close</button></div>
    <input class="search" id="pq" placeholder="Search (e.g. incline, curl, lats)" value="${esc(picker.q)}" autocomplete="off">
    <div class="chips">${["", ...Object.keys(GROUP_NAMES)].map((g) => `<button class="chip ${picker.group === g ? "on" : ""}" data-a="pgroup" data-v="${g}">${g ? GROUP_NAMES[g] : "All"}</button>`).join("")}</div>
    <div class="card flush">${list.map((e) => `<button class="list-row" data-a="pick" data-v="${e.id}"><span class="main"><b>${esc(e.name)}</b><span class="small dim">${esc(e.muscle)}${e.stretch ? " · stretch" : ""}</span></span><span class="tag ${e.mode ? "ok" : ""}">${e.mode ? "WATCH " + e.mode : "BY HAND"}</span></button>`).join("") || `<p class="dim" style="padding:14px">No matches</p>`}</div>`);
  const q = $("#pq"); q.addEventListener("input", () => { picker.q = q.value; const pos = q.selectionStart; drawPicker(); const n = $("#pq"); n.focus(); n.setSelectionRange(pos, pos); });
}
function openExercise(id, ctx) {
  const e = EXERCISES[id], o = exSet(id), t = target(id), sg = suggestion(id);
  const swaps = Object.values(EXERCISES).filter((x) => x.muscle === e.muscle && x.id !== id).slice(0, 6);
  sheet(`<div class="row"><span class="label">${esc(GROUP_NAMES[e.group])} · ${esc(e.muscle)}</span><button class="btn sm ghost" data-a="closeSheet">Done</button></div>
    <h2>${esc(e.name)}</h2>
    <p class="small" style="margin:0;line-height:1.5">${esc(e.howto)}</p>
    <div class="chips"><span class="chip">${e.mode ? "Watch counts it: " + e.mode + " mode" : "Log by hand (watch mode coming)"}</span>${e.stretch ? `<span class="chip">Trains the stretch</span>` : ""}${e.helpers.length ? `<span class="chip">Also: ${esc(e.helpers.join(", "))}</span>` : ""}</div>
    <div class="grid2">
      <div class="field"><span class="label">Working weight (${u()})</span><input type="number" inputmode="decimal" data-ex="${id}" data-k="weight" value="${o.weight != null ? o.weight : sg.weight != null ? sg.weight : ""}"></div>
      <div class="field"><span class="label">Rest (sec)</span><input type="number" inputmode="numeric" data-ex="${id}" data-k="rest" value="${restTarget(id)}"></div>
      <div class="field"><span class="label">Sets</span><input type="number" inputmode="numeric" data-ex="${id}" data-k="sets" value="${t.sets}"></div>
      <div class="field"><span class="label">Rep range</span><div class="row"><input type="number" inputmode="numeric" data-ex="${id}" data-k="repLo" value="${t.lo}" style="width:40%">–<input type="number" inputmode="numeric" data-ex="${id}" data-k="repHi" value="${t.hi}" style="width:40%"></div></div>
    </div>
    <div class="field"><span class="label">Your notes (seat height, cable pin...)</span><textarea data-ex="${id}" data-k="notes" placeholder="e.g. seat 4, pin 7">${esc(o.notes || "")}</textarea></div>
    ${ctx ? `<span class="label">Swap for (same muscle)</span><div class="card flush">${swaps.map((x) => `<button class="list-row" data-a="swap" data-v="${x.id}" data-ctx="${ctx}"><span class="main"><b>${esc(x.name)}</b><span class="small dim">${x.mode ? "Watch " + x.mode : "By hand"}</span></span><span class="tag">SWAP</span></button>`).join("") || `<p class="dim" style="padding:14px">No swaps</p>`}</div>
    <button class="btn dash" data-a="removeEx" data-ctx="${ctx}">Remove from ${ctx === "active" ? "this workout" : "this day"}</button>` : ""}`);
  editCtx = { id, ctx };
}
let editCtx = null;

function openGoal(k) {
  const g = S.profile.goalTrack[k] || {};
  sheet(`<h2>Track this goal</h2><p class="small dim" style="margin:0">${esc(S.profile.goals[k])}</p><button class="field" data-a="goalEx" data-v="${k}" style="text-align:left"><span class="label">Exercise</span><b>${g.ex ? esc(exName(g.ex)) : "Pick one"}</b></button>
    <div class="grid2"><label class="field"><span class="label">Target weight (${u()})</span><input id="gw" type="number" inputmode="decimal" value="${g.weight || ""}"></label><label class="field"><span class="label">For reps</span><input id="gr" type="number" inputmode="numeric" value="${g.reps || ""}"></label></div>
    <button class="btn" data-a="saveGoal" data-v="${k}">Save</button><button class="btn ghost" data-a="closeSheet">Cancel</button>`);
}

// ===== setup =====
const SETUP_STEPS = 13;
function setupView() {
  const p = S.profile, st = p.style, n = S.setupStep;
  const top = n === 0 ? "" : `<div class="row label"><button class="pill" data-a="setupBack">← BACK</button><span>STEP ${n} / ${SETUP_STEPS - 1}</span></div><div class="progress-top"><i style="width:${Math.round(n / (SETUP_STEPS - 1) * 100)}%"></i></div>`;
  let body = "", nextOk = true, nextLabel = "Next";
  const opt = (field, val, label, sub) => `<button class="optbig ${getPath(field) === val ? "on" : ""}" data-a="set" data-f="${field}" data-v="${esc(val)}"><b>${label}</b>${sub ? `<span>${sub}</span>` : ""}</button>`;
  switch (n) {
    case 0:
      body = `<div style="margin-top:12vh" class="col"><span class="label">SalibSculpts</span><h1 style="font-size:40px">Let's set up your rep counter.</h1><p class="dim" style="line-height:1.5">A few questions so the app trains the way you do. About 2 minutes.</p></div>`;
      nextLabel = "Let's go"; break;
    case 1:
      body = `<h1>What should we call you?</h1><label class="field"><span class="label">Name</span><input data-bind="profile.name" value="${esc(p.name)}" placeholder="Your name" autocomplete="given-name"></label>`;
      nextOk = !!p.name.trim(); break;
    case 2:
      body = `<h1>About you</h1><p class="dim small" style="margin:0">Used for strength standards and progress. Never shared.</p>
        <div class="grid2">${["lb", "kg"].map((x) => `<button class="opt ${p.units === x ? "on" : ""}" data-a="set" data-f="profile.units" data-v="${x}">${x === "lb" ? "Pounds / feet" : "Kilos / cm"}</button>`).join("")}</div>
        ${p.units === "lb" ? `<div class="grid2"><label class="field"><span class="label">Height (ft)</span><input type="number" inputmode="numeric" data-bind="profile.heightFt" value="${esc(p.heightFt)}"></label><label class="field"><span class="label">(in)</span><input type="number" inputmode="numeric" data-bind="profile.heightIn" value="${esc(p.heightIn)}"></label></div>`
          : `<label class="field"><span class="label">Height (cm)</span><input type="number" inputmode="numeric" data-bind="profile.heightCm" value="${esc(p.heightCm)}"></label>`}
        <div class="grid2"><label class="field"><span class="label">Body weight (${p.units})</span><input type="number" inputmode="decimal" data-bind="profile.weight" value="${esc(p.weight)}"></label><label class="field"><span class="label">Age</span><input type="number" inputmode="numeric" data-bind="profile.age" value="${esc(p.age)}"></label></div>
        <span class="label">Sex</span><div class="grid3">${["Male", "Female", "Other"].map((x) => `<button class="opt ${p.sex === x ? "on" : ""}" data-a="set" data-f="profile.sex" data-v="${x}">${x}</button>`).join("")}</div>`;
      break;
    case 3:
      body = `<h1>How long have you been lifting?</h1>` + opt("profile.experience", "new", "Under 1 year", "Still learning the lifts") + opt("profile.experience", "mid", "1 to 3 years", "Know your way around the gym") + opt("profile.experience", "adv", "3+ years", "Progress comes slower now");
      nextOk = !!p.experience; break;
    case 4:
      body = `<h1>What's the main goal?</h1>` + opt("profile.goal", "muscle", "Build muscle", "Size first") + opt("profile.goal", "strength", "Get stronger", "Move more weight") + opt("profile.goal", "both", "Both", "Bigger and stronger") + opt("profile.goal", "recomp", "Recomp", "Build muscle while leaning out");
      nextOk = !!p.goal; break;
    case 5:
      body = `<h1>What do you want to hit, ${esc(p.name || "you")}?</h1><p class="dim small" style="margin:0;line-height:1.4">Lifting goals only. Be specific: an exercise, a weight, a rep count.</p>
        ${[["m1", "1 month", "e.g. Incline DB press 65s for 8"], ["m6", "6 months", "e.g. Bench 225 for 6"], ["m12", "12 months", "e.g. Curl 50s for 8 with strict form"]].map(([k, l, ph]) => `<label class="field"><span class="label">${l}</span><input data-bind="profile.goals.${k}" value="${esc(p.goals[k])}" placeholder="${ph}"></label>`).join("")}
        <span class="label">Stuck? Think about</span>
        <div class="chips">${["Your weakest lift?", "A plate milestone (135, 225, 315)", "A muscle to bring up", "Matching your other arm", "Never missing a week", "A lift you've never done"].map((x) => `<button class="chip" data-a="goalIdea" data-v="${esc(x)}">${x}</button>`).join("")}</div>`;
      break;
    case 6:
      body = `<h1>How do you train?</h1><p class="dim small" style="margin:0">Your default for every exercise. You can change any exercise later.</p>
        <div class="grid2"><div class="card"><span class="label">Working sets</span><div class="stepper"><button data-a="bump" data-f="profile.style.sets" data-v="-1" aria-label="Fewer sets">−</button><b style="font-size:28px">${st.sets}</b><button data-a="bump" data-f="profile.style.sets" data-v="1" aria-label="More sets">+</button></div></div>
        <div class="card"><span class="label">Rep range</span><div class="row"><input class="search" style="text-align:center;font-size:20px;padding:6px" type="number" inputmode="numeric" data-bind="profile.style.repLo" value="${st.repLo}">–<input class="search" style="text-align:center;font-size:20px;padding:6px" type="number" inputmode="numeric" data-bind="profile.style.repHi" value="${st.repHi}"></div></div></div>
        <span class="label">How hard?</span><div class="grid3">${[["failure", "To failure"], ["1-2", "1–2 left"], ["3+", "3+ left"]].map(([v, l]) => `<button class="opt ${st.hard === v ? "on" : ""}" data-a="set" data-f="profile.style.hard" data-v="${v}">${l}</button>`).join("")}</div>
        <span class="label">When to add weight</span>
        ${opt("profile.style.progression", "double", "Double progression", `Hit ${st.repHi} on every set, then go up and build back from ${st.repLo}.`)}
        ${opt("profile.style.progression", "double2", "Two sessions in a row", "Top of the range on every set, twice, then go up.")}
        ${opt("profile.style.progression", "firstset", "First set only", "Hit the top of the range on set 1, then go up.")}
        ${opt("profile.style.progression", "manual", "I'll decide", "No suggestions, just track.")}
        <span class="label">Warm-up sets</span><div class="grid3">${[["new-muscle", "New muscle"], ["always", "Every exercise"], ["never", "Never"]].map(([v, l]) => `<button class="opt ${st.warmup === v ? "on" : ""}" data-a="set" data-f="profile.style.warmup" data-v="${v}">${l}</button>`).join("")}</div>
        <div class="card flush">${[["drop", "Drop sets"], ["restpause", "Rest-pause sets"], ["rir", "Log reps in reserve (RIR)"]].map(([k, l]) => `<div class="list-row"><span class="main">${l}</span><button class="toggle ${st[k] ? "on" : ""}" data-a="toggle" data-f="profile.style.${k}" aria-label="${l}"></button></div>`).join("")}</div>
        <p class="dim small" style="margin:0;line-height:1.5">Research: sets taken close to failure (0 to 5 reps left) grow the most muscle, and growth is similar across rep ranges as long as you push hard.</p>`;
      break;
    case 7: {
      const sp = curSplit();
      body = `<h1>Pick your split</h1><p class="dim small" style="margin:0">You can edit it or build your own in the Splits tab.</p>
        ${allSplits().map((s) => `<button class="optbig ${S.splitId === s.id ? "on" : ""}" data-a="pickSplit" data-v="${s.id}"><b>${esc(s.short || s.name)}</b><span>${s.days.map((d) => esc(d[0])).join(" · ")}</span></button>`).join("")}
        <span class="label">Which days do you train?</span><div class="grid3" style="grid-template-columns:repeat(7,minmax(0,1fr))">${DAYS.map((d, i) => `<button class="opt ${p.days.includes(i) ? "on" : ""}" style="padding:4px" data-a="toggleDay" data-v="${i}">${d[0]}</button>`).join("")}</div>
        <div class="card flush"><div class="list-row"><span class="main">Remind me on training days<span class="small dim">Works once the App Store version is out</span></span><button class="toggle ${p.reminders ? "on" : ""}" data-a="toggle" data-f="profile.reminders" aria-label="Reminders"></button></div></div>`;
      break;
    }
    case 8:
      body = `<h1>Where do you train?</h1>` + opt("profile.equipment", "gym", "Full gym", "Everything: DBs, barbells, cables, machines") + opt("profile.equipment", "home", "Home gym", "Mostly dumbbells and a bench") + opt("profile.equipment", "pick", "Let me pick", "Choose exactly what you have") +
        (p.equipment === "pick" ? `<div class="chips">${[["db", "Dumbbells"], ["barbell", "Barbell"], ["cable", "Cables"], ["machine", "Machines"], ["bodyweight", "Bodyweight"]].map(([v, l]) => `<button class="chip ${p.equipList.includes(v) ? "on" : ""}" data-a="toggleEquip" data-v="${v}">${l}</button>`).join("")}</div>` : "");
      break;
    case 9:
      body = `<h1>Any injuries or exercises to avoid?</h1><p class="dim small" style="margin:0">Optional. We'll keep it in mind when suggesting swaps.</p>
        <label class="field"><span class="label">Injuries / avoid</span><textarea data-bind="profile.injuries" placeholder="e.g. left shoulder, no barbell bench">${esc(p.injuries)}</textarea></label>
        <div class="chips">${["Shoulder", "Elbow", "Wrist", "Lower back", "Knee", "Hip"].map((x) => `<button class="chip" data-a="appendInjury" data-v="${x}">${x}</button>`).join("")}</div>`;
      break;
    case 10:
      body = `<h1>Muscles to bring up?</h1><p class="dim small" style="margin:0">Pick any. They'll be highlighted in your weekly sets.</p>
        <div class="chips">${REGIONS.map((r) => `<button class="chip ${p.priorities.includes(r) ? "on" : ""}" data-a="togglePriority" data-v="${r}">${r}</button>`).join("")}</div>`;
      break;
    case 11:
      body = `<h1>Make it yours</h1>` + lookControls(); break;
    case 12:
      body = `<h1>Pair your watch</h1><p class="dim" style="margin:0;line-height:1.5">Turn the watch on, tap Connect, then wear it and do 3 easy reps in CURL mode to check it's on right.</p>
        <button class="btn ${W.connected ? "ghost" : ""}" data-a="connect">${W.connected ? "Connected ✓" : "Connect watch"}</button>
        ${W.connected ? `<div class="card" style="align-items:center"><span class="label">Test reps</span><div class="bignum" style="font-size:96px">${Math.min(pairReps, 3)}<span class="dim" style="font-size:40px">/3</span></div><span class="small dim">${pairReps >= 3 ? "Looks good. You're set." : "Tap the watch button, wait for GO, then curl."}</span></div>` : ""}`;
      nextLabel = W.connected ? "Finish" : "Skip for now"; break;
  }
  return `${top}<div class="col" style="gap:12px">${body}</div><div style="height:12px"></div><button class="btn" data-a="setupNext" ${nextOk ? "" : "disabled"}>${nextLabel}</button>`;
}
function lookControls() {
  const t = S.profile.theme;
  return `<div class="grid3">${PALETTES.map((pl) => `<button class="pal ${t.p === pl.p && t.s === pl.s ? "on" : ""}" data-a="palette" data-v="${pl.name}"><span class="pair"><span class="swatch" style="background:${pl.p}"></span><span class="swatch" style="background:${pl.s}"></span></span>${pl.name}</button>`).join("")}
    <button class="pal ${PALETTES.some((pl) => t.p === pl.p && t.s === pl.s) ? "" : "on"}" data-a="customColor"><span style="font-size:20px;line-height:24px">+</span>Custom</button></div>
    <div class="card flush"><label class="colorrow"><span>Primary</span><span class="row mono small">${t.p.toUpperCase()}<input type="color" data-color="p" value="${t.p}"></span></label>
    <label class="colorrow"><span>Secondary (background)</span><span class="row mono small">${t.s.toUpperCase()}<input type="color" data-color="s" value="${t.s}"></span></label></div>
    <div class="grid2">${["dark", "light"].map((m) => `<button class="opt ${t.mode === m ? "on" : ""}" data-a="set" data-f="profile.theme.mode" data-v="${m}">${m === "dark" ? "Dark" : "Light"}</button>`).join("")}</div>`;
}

// ===== views =====
function header(label, title, right) {
  return `<div class="row"><div class="col" style="gap:2px"><span class="label">${label}</span><h1>${title}</h1></div>${right || watchPill()}</div>`;
}
function watchPill() { return `<button class="pill" data-a="${W.connected ? "disconnect" : "connect"}"><span class="dot ${W.connected ? "on" : ""}"></span>${W.connected ? "WATCH" : "CONNECT"}</button>`; }
function tabs(on) {
  return `<nav class="tabs">${[["today", "TODAY"], ["splits", "SPLITS"], ["progress", "PROGRESS"], ["you", "YOU"]].map(([r, l]) => `<button class="${on === r ? "on" : ""}" data-a="go" data-v="${r}">${l}</button>`).join("")}</nav>`;
}

function todayView() {
  const sp = curSplit(), idx = S.viewDay != null ? S.viewDay : nextDayIndex(), d = sp.days[idx];
  const today = new Date(), wsT = weekStart().getTime();
  const doneDays = new Set(S.sessions.filter((s) => new Date(s.start).getTime() >= wsT).map((s) => (new Date(s.start).getDay() + 6) % 7));
  const wd = (today.getDay() + 6) % 7;
  const exs = d[1];
  const sets = exs.reduce((a, id) => a + target(id).sets, 0);
  const mins = Math.round(exs.reduce((a, id) => a + target(id).sets * (restTarget(id) + 45), 0) / 60);
  let list = exs.map((id, i) => {
    const t = target(id), sg = suggestion(id), ls = lastSession(id), e = EXERCISES[id] || {};
    const side = sg.heavier ? `<span class="tag acc">GO HEAVIER</span>` : ls ? `<span class="tag">LAST ${ls.sets.map((x) => (x.weight || 0) + "×" + x.reps).slice(0, 1)}</span>` : `<span class="tag">${e.mode ? "WATCH" : "BY HAND"}</span>`;
    return `<button class="list-row" data-a="openEx" data-v="${id}" data-ctx="day:${idx}:${i}"><span class="mono dim small" style="width:18px">${i + 1}</span><span class="main"><b>${esc(exName(id))}</b><span class="small dim">${esc(e.muscle || "")} · ${t.sets} × ${t.lo}–${t.hi}${S.profile.style.hard === "failure" ? " · failure" : ""}</span></span><span class="side"><b>${sg.weight != null ? sg.weight + " " + u() : "—"}</b>${side}</span></button>`;
  }).join("");
  const rest = !exs.length;
  return `${S.active ? `<div class="banner"><span class="label">IN PROGRESS</span><span class="small" style="flex:1">${esc(S.active.dayName)} · ${S.active.sets.length} sets</span><button class="btn sm" data-a="go" data-v="workout">Resume</button></div>` : ""}
    ${header(`${DAYS[wd].toUpperCase()} · DAY ${idx + 1} OF ${sp.days.length}`, esc(d[0]))}
    <div class="week">${DAYS.map((x, i) => `<div class="${i === wd ? "today" : ""}">${x[0]}<i class="${doneDays.has(i) ? "done" : ""}"></i></div>`).join("")}</div>
    <div class="row"><button class="btn sm ghost" data-a="dayShift" data-v="-1">← Prev</button><span class="label">${esc(sp.short || sp.name)}</span><button class="btn sm ghost" data-a="dayShift" data-v="1">Next →</button></div>
    ${rest ? `<div class="card" style="align-items:center;text-align:center;padding:30px"><h2>Rest day</h2><p class="dim small">Recovery is when you grow. Skip ahead if you want to train anyway.</p></div>` : `
    <div class="grid3"><div class="stat"><span class="label">EXERCISES</span><b>${exs.length}</b></div><div class="stat"><span class="label">HARD SETS</span><b>${sets}</b></div><div class="stat"><span class="label">EST. TIME</span><b>${mins}m</b></div></div>
    <div class="card flush">${list}</div>
    <button class="btn dash" data-a="addToDay" data-v="${idx}">+ Add exercise</button>
    <button class="btn" data-a="start" data-v="${idx}" ${S.active ? "disabled" : ""}>${W.connected && W.cmd ? "Start hands-free" : "Start workout"}</button>
    <span class="small dim" style="text-align:center">${W.connected && W.cmd ? "The watch takes it from here: exercise, reps, rest and the next exercise. No touching the phone." : W.connected ? "Flash rep_counter_v18 on the watch to run this hands-free." : "Connect the watch first and it runs the whole workout hands-free."}</span>`}
    ${tabs("today")}`;
}

function workoutView() {
  const a = S.active; if (!a) { S.route = "today"; return todayView(); }
  const id = curEx();
  if (!id) return `${header("WORKOUT", esc(a.dayName))}<div class="card"><p class="dim">No exercises. Add one.</p></div><button class="btn dash" data-a="addToActive">+ Add exercise</button><button class="btn" data-a="finish">Finish workout</button>`;
  const e = EXERCISES[id] || { name: id, mode: null, muscle: "" }, t = target(id), sg = suggestion(id), ls = lastSession(id);
  const done = a.sets.filter((x) => x.ex === id && x.type !== "warmup");
  const setNo = Math.min(done.length + 1, t.sets);
  const live = W.live && W.connected ? W.live : null;
  const counting = live && ["HOLD", "GO", "REPS", "TIRED"].includes(live.state);
  const reps = live && live.state !== "READY" ? live.reps : 0;
  const wm = e.mode && live && live.mode !== e.mode && !a.handsFree;
  const hf = a.handsFree;
  const stateTxt = !live ? (hf ? "WATCH NOT CONNECTED" : "WATCH OFF") : ({ REPS: "COUNTING", WAIT: "WAITING FOR YOUR SET", NEXT: "NEXT EXERCISE", END: "WORKOUT DONE" }[live.state] || live.state);
  const segs = Array.from({ length: t.hi }, (_, i) => `<i class="${i < reps ? "on" : ""}"></i>`).join("");
  const warm = needsWarmup(id) ? warmups(id) : [];
  const restSec = a.restStart ? (Date.now() - a.restStart) / 1000 : null, rt = restTarget(id);
  const wVal = sg.weight != null ? sg.weight : "";
  return `<div class="row"><button class="pill" data-a="go" data-v="today">← TODAY</button>${watchPill()}</div>
    <div class="row"><div class="col" style="gap:2px"><span class="label">${esc(a.dayName)} · ${a.cur + 1} OF ${a.exercises.length}</span><h1>${esc(e.name)}</h1></div><button class="pill" data-a="openEx" data-v="${id}" data-ctx="active">INFO</button></div>
    <div class="row" style="gap:6px">${a.exercises.map((x, i) => `<button aria-label="${esc(exName(x))}" data-a="jump" data-v="${i}" style="flex:1;height:6px;border:0;border-radius:3px;padding:0;background:${i === a.cur ? "var(--p)" : a.sets.some((s) => s.ex === x && s.type !== "warmup") ? "var(--text2)" : "var(--line2)"}"></button>`).join("")}</div>
    ${hf ? `<div class="banner"><span class="label">HANDS-FREE</span><span class="small" style="flex:1">${W.connected ? "The watch is running this workout. Phone away, every set saves itself." : "Watch disconnected. It keeps going on its own. Reconnect after and your sets come back."}</span>${W.connected ? "" : `<button class="btn sm" data-a="connect">Reconnect</button>`}</div>`
      : W.connected && W.cmd ? `<div class="banner"><span class="label">WATCH</span><span class="small" style="flex:1">Let the watch run the rest of this workout.</span><button class="btn sm" data-a="handsFree">Go hands-free</button></div>` : ""}
    ${wm ? `<div class="banner"><span class="label">WATCH</span><span class="small">Hold the watch button to switch it to <b>${e.mode}</b> mode (it's on ${live.mode}).</span></div>` : ""}
    ${!e.mode ? `<div class="banner" style="border-color:var(--line2);background:transparent"><span class="label" style="color:var(--dim)">BY HAND</span><span class="small">${hf ? "The watch can't count this one yet. Tap the watch button after each set, then fix the reps here later." : "The watch can't count this one yet. Log reps below."}</span></div>` : ""}
    ${needsWarmup(id) && !warm.length ? `<div class="card"><span class="label">Warm-up (new muscle)</span><span class="small">2 light sets first: about 50% of your working weight for 8, then 75% for 4.</span></div>` : ""}
    ${warm.length ? `<div class="card"><span class="label">Warm-up (new muscle)</span>${warm.map((w, i) => `<div class="row"><span>${w.weight} ${u()} × ${w.reps} <span class="dim small">(${w.pct}%)</span></span>${a.warmDone[id + i] ? `<span class="tag ok">DONE</span>` : `<button class="btn sm ghost" data-a="warmDone" data-v="${i}">Done</button>`}</div>`).join("")}</div>` : ""}
    <div class="card" style="align-items:center;gap:4px">
      <div class="row" style="width:100%"><span class="label">SET ${setNo} / ${t.sets}</span><span class="label">GOAL ${t.lo}–${t.hi}${S.profile.style.hard === "failure" ? " · FAILURE" : ""}</span></div>
      <div class="bignum">${reps}</div>
      <span class="mono small dim">${stateTxt} · ${wVal !== "" ? wVal + " " + u() : "NO WEIGHT SET"}</span>
      <div class="segs" style="margin-top:10px">${segs}</div>
    </div>
    <div class="grid3">
      <div class="stat"><span class="label">REP SPEED</span><b>${live && live.lastRep > 0 && counting ? live.lastRep.toFixed(1) + "s" : "—"}</b><span class="small ${live && live.slow >= 20 ? "acc" : "dim"}">${live && counting && live.reps > 1 ? (live.slow >= 0 ? "+" + live.slow + "% slower" : -live.slow + "% faster") : "&nbsp;"}</span></div>
      <div class="stat"><span class="label">HEART</span><b>—</b><span class="small dim">sensor soon</span></div>
      <div class="stat"><span class="label">LAST TIME</span><b>${ls ? (ls.sets[0].weight || 0) + "×" + ls.sets[0].reps : "—"}</b><span class="small ${sg.heavier ? "ok" : "dim"}">${sg.heavier ? "↑ " + inc(id) + " " + u() : "&nbsp;"}</span></div>
    </div>
    ${live && live.tired && counting ? `<div class="banner"><span class="label">TIRED</span><span class="small">Reps are slowing. About 1 left. Push it.</span></div>` : ""}
    <div class="card"><span class="label">Log a set</span>
      <div class="grid2"><label class="field"><span class="label">Weight (${u()})</span><input id="wInput" type="number" inputmode="decimal" value="${wVal}"></label>
      <label class="field"><span class="label">Reps</span><input id="rInput" type="number" inputmode="numeric" value="${reps || t.hi}"></label></div>
      <div class="grid2"><button class="btn" data-a="logManual">Log set</button>${S.profile.style.drop || S.profile.style.restpause ? `<button class="btn ghost" data-a="logManual" data-v="${S.profile.style.drop ? "drop" : "restpause"}">+ ${S.profile.style.drop ? "Drop" : "Rest-pause"} set</button>` : `<button class="btn ghost" data-a="nextEx">Next exercise</button>`}</div>
      <span class="small dim">${hf ? "Sets come in from the watch by themselves. Tap a row below to fix weight or reps." : "With the watch: tap its button, wait for GO, lift. The set saves itself when it ends."}</span>
    </div>
    ${a.restStart ? `<div class="card"><div class="row"><span class="label">Rest</span><span class="label">Target ${fmtTime(rt)}</span></div><div class="rest" id="restClock" style="color:${restSec >= rt ? "var(--ok)" : "var(--text)"}">${fmtTime(restSec)}</div>
      <div class="grid3"><button class="btn sm ghost" data-a="restAdj" data-v="-15">−15s</button><button class="btn sm ghost" data-a="restAdj" data-v="0">Reset</button><button class="btn sm ghost" data-a="restAdj" data-v="15">+15s</button></div>
      <span class="small dim">Research: resting over 60 s helps growth a little, past ~90 s adds little more, but heavy sets near failure usually need 2–3 min to repeat your reps.</span></div>` : ""}
    ${a.sets.filter((x) => x.ex === id).length ? `<div class="card"><span class="label">This exercise</span><table class="sets"><tr><th>#</th><th>TYPE</th><th>WEIGHT</th><th>REPS</th><th></th></tr>${a.sets.map((x, i) => [x, i]).filter(([x]) => x.ex === id).map(([x, i], n) => `<tr data-a="editSet" data-v="${i}"><td>${n + 1}</td><td class="small dim">${x.type === "work" ? "Working" : x.type}</td><td>${x.weight != null ? x.weight : "—"}</td><td>${x.reps}${x.failure === true ? " F" : ""}${x.rir != null ? " @" + x.rir : ""}</td><td>${x.pr ? `<span class="tag acc">PR</span>` : ""}</td></tr>`).join("")}</table><span class="small dim">Tap a row to fix it.</span></div>` : ""}
    <div class="grid2"><button class="btn ghost" data-a="prevEx" ${a.cur === 0 ? "disabled" : ""}>← Prev</button><button class="btn ghost" data-a="nextEx">${a.cur < a.exercises.length - 1 ? "Next →" : "Last one"}</button></div>
    <button class="btn dash" data-a="addToActive">+ Add exercise</button>
    <button class="btn" data-a="finish">Finish workout</button>`;
}

function summaryView() {
  const s = S.sessions.find((x) => x.id === S.lastDone) || S.sessions[S.sessions.length - 1];
  if (!s) { S.route = "today"; return todayView(); }
  const work = s.sets.filter((x) => x.type !== "warmup");
  const vol = work.reduce((a, x) => a + (x.weight || 0) * x.reps, 0);
  const mins = Math.round((new Date(s.end) - new Date(s.start)) / 60000);
  const prs = work.filter((x) => x.pr);
  const byEx = {}; work.forEach((x) => { (byEx[x.ex] = byEx[x.ex] || []).push(x); });
  return `${header("WORKOUT COMPLETE", esc(s.dayName), " ")}
    <div class="grid3"><div class="stat"><span class="label">HARD SETS</span><b>${work.length}</b></div><div class="stat"><span class="label">VOLUME</span><b>${Math.round(vol).toLocaleString()}</b><span class="small dim">${u()}</span></div><div class="stat"><span class="label">TIME</span><b>${mins}m</b></div></div>
    ${prs.length ? `<div class="banner"><span class="label">PR</span><span class="small">${prs.map((x) => esc(exName(x.ex)) + " " + (x.weight || 0) + "×" + x.reps).join(", ")}</span></div>` : ""}
    <div class="card flush">${Object.keys(byEx).map((id) => `<div class="list-row"><span class="main"><b>${esc(exName(id))}</b><span class="small dim">${byEx[id].map((x) => (x.weight || 0) + "×" + x.reps).join("  ")}</span></span></div>`).join("")}</div>
    <button class="btn" data-a="share" data-v="${s.id}">Share card</button>
    <button class="btn ghost" data-a="go" data-v="today">Done</button>`;
}

function splitsView() {
  const sp = curSplit(), rd = regionDaysInSplit(sp);
  const big = ["Upper chest", "Mid chest", "Lats", "Upper back", "Side delts", "Rear delts", "Biceps long head", "Triceps long head", "Quads", "Hamstrings"];
  const low = big.filter((r) => (rd[r] || 0) < 1.75);
  return `${header("YOUR SPLIT", esc(sp.short || sp.name))}
    <div class="card hot"><div class="grid3">${sp.days.map((d, i) => `<button class="stat" style="text-align:left;${d[1].length ? "" : "border-style:dashed"}" data-a="viewDay" data-v="${i}"><span class="label">DAY ${i + 1}</span><span style="font-size:14px;font-weight:600;${d[1].length ? "" : "color:var(--dim)"}">${esc(d[0])}</span></button>`).join("")}</div>
      <div class="row"><span class="small ${low.length ? "acc" : "ok"}">${low.length ? "Less than 2×/week: " + low.join(", ") : "Every main muscle hit about 2× a week"}</span><button class="btn sm ghost" data-a="editSplit">Edit</button></div></div>
    <div class="row"><span class="label">Presets</span><span class="label">Tap to preview</span></div>
    <div class="card flush">${allSplits().filter((s) => s.id !== sp.id).map((s) => `<button class="list-row" data-a="previewSplit" data-v="${s.id}"><span class="main"><b>${esc(s.short || s.name)}</b><span class="small dim">${s.days.filter((d) => d[1].length).map((d) => esc(d[0])).join(" · ")}</span></span><span class="tag">${s.days.filter((d) => d[1].length).length} DAYS</span></button>`).join("")}</div>
    <button class="btn dash" data-a="newSplit">+ Build your own</button>
    ${tabs("splits")}`;
}
function splitEditView() {
  const sp = S.customSplits.find((s) => s.id === S.editSplitId);
  if (!sp) { S.route = "splits"; return splitsView(); }
  return `<div class="row"><button class="pill" data-a="go" data-v="splits">← SPLITS</button><button class="pill" data-a="deleteSplit">DELETE</button></div>
    <label class="field"><span class="label">Split name</span><input data-splitname value="${esc(sp.short || sp.name)}"></label>
    ${sp.days.map((d, i) => `<div class="card"><div class="row"><input class="search" data-dayname="${i}" value="${esc(d[0])}" style="font-weight:600"><button class="btn sm ghost" data-a="delDay" data-v="${i}" aria-label="Remove day">✕</button></div>
      ${d[1].map((id, j) => `<div class="row"><span class="small">${j + 1}. ${esc(exName(id))}</span><span class="row" style="gap:4px"><button class="btn sm ghost" data-a="moveEx" data-v="${i}:${j}:-1" aria-label="Move up">↑</button><button class="btn sm ghost" data-a="moveEx" data-v="${i}:${j}:1" aria-label="Move down">↓</button><button class="btn sm ghost" data-a="delEx" data-v="${i}:${j}" aria-label="Remove">✕</button></span></div>`).join("") || `<span class="small dim">Rest day</span>`}
      <button class="btn sm dash" data-a="addEx" data-v="${i}">+ Exercise</button></div>`).join("")}
    <button class="btn dash" data-a="addDay">+ Add day</button>
    <button class="btn" data-a="useSplit" data-v="${sp.id}">${S.splitId === sp.id ? "Saved ✓" : "Use this split"}</button>`;
}

function chartSVG(points, unit) {
  if (points.length < 2) return `<p class="dim small">Log this exercise in two sessions to see a chart.</p>`;
  const W_ = 320, H = 140, pad = 26;
  const ys = points.map((p) => p.y), lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
  const X = (i) => pad + (W_ - pad - 8) * i / (points.length - 1), Y = (v) => H - 18 - (H - 34) * (v - lo) / span;
  const pts = points.map((p, i) => X(i).toFixed(1) + "," + Y(p.y).toFixed(1)).join(" ");
  const last = points[points.length - 1];
  return `<svg viewBox="0 0 ${W_} ${H}" width="100%" role="img" aria-label="From ${points[0].y} to ${last.y} ${unit}">
    <line x1="${pad}" x2="${W_}" y1="${Y(lo)}" y2="${Y(lo)}" stroke="var(--line)"/><line x1="${pad}" x2="${W_}" y1="${Y(hi)}" y2="${Y(hi)}" stroke="var(--line)" stroke-dasharray="3 4"/>
    <text x="0" y="${Y(hi) + 4}" font-size="10" fill="var(--dim)">${Math.round(hi)}</text><text x="0" y="${Y(lo) + 4}" font-size="10" fill="var(--dim)">${Math.round(lo)}</text>
    <polyline points="${pts}" fill="none" stroke="var(--p)" stroke-width="2.5" stroke-linejoin="round"/>
    <circle cx="${X(points.length - 1)}" cy="${Y(last.y)}" r="4" fill="var(--p)"/>
    <text x="${pad}" y="${H - 2}" font-size="10" fill="var(--dim)">${shortDate(points[0].d)}</text><text x="${W_}" y="${H - 2}" font-size="10" fill="var(--dim)" text-anchor="end">${shortDate(last.d)}</text></svg>`;
}
function progressView() {
  const used = [...new Set(S.sessions.flatMap((s) => s.sets.filter((x) => x.type !== "warmup").map((x) => x.ex)))];
  const id = used.includes(S.progEx) ? S.progEx : used[used.length - 1];
  const metric = S.progMetric || "weight";
  const pts = id ? sessionsFor(id).map(({ s, sets }) => ({ d: s.start, y: metric === "weight" ? Math.max(...sets.map((x) => x.weight || 0)) : Math.round(Math.max(...sets.map((x) => e1rm(x.weight || 0, x.reps)))) })) : [];
  const first = pts[0], last = pts[pts.length - 1];
  const ws = weekSetsByRegion(), tgt = S.profile.targetSets;
  const regions = REGIONS.filter((r) => ws[r] || S.profile.priorities.includes(r));
  const p = S.profile;
  const goalRow = (k, l) => {
    if (!p.goals[k]) return "";
    const g = p.goalTrack[k]; let pct = null, now = "";
    if (g && g.ex && g.weight) { const best = Math.max(0, ...workSets(g.ex).filter((x) => x.reps >= (g.reps || 1)).map((x) => x.weight || 0)); pct = clamp(Math.round(best / g.weight * 100), 0, 100); now = best + " " + u(); }
    return `<button class="col" style="background:none;border:0;padding:0;text-align:left;width:100%" data-a="trackGoal" data-v="${k}"><div class="row small"><span>${l} · ${esc(p.goals[k])}</span><span class="mono dim" style="font-size:11px">${pct != null ? now : "TAP TO TRACK"}</span></div><div class="bar"><i style="width:${pct || 0}%"></i></div></button>`;
  };
  const prs = {}; S.sessions.forEach((s) => s.sets.forEach((x) => { if (x.type === "warmup") return; const v = e1rm(x.weight || 0, x.reps); if (!prs[x.ex] || v > prs[x.ex].v) prs[x.ex] = { v, x, d: s.start }; }));
  const prList = Object.values(prs).sort((a, b) => b.d < a.d ? -1 : 1).slice(0, 6);
  return `${header("PROGRESS", id ? `<button data-a="pickProgEx" style="background:none;border:0;padding:0;font-size:22px;font-weight:700">${esc(exName(id))} ▾</button>` : "No data yet")}
    <div class="card">${id ? `<div class="row"><div class="row" style="gap:8px;align-items:baseline"><b style="font-size:30px">${last ? last.y : "—"} ${u()}</b>${first && last && last.y !== first.y ? `<span class="small ${last.y > first.y ? "ok" : "acc"}">${last.y > first.y ? "+" : ""}${Math.round(last.y - first.y)} since ${shortDate(first.d)}</span>` : ""}</div></div>
      <div class="grid2"><button class="opt ${metric === "weight" ? "on" : ""}" data-a="metric" data-v="weight">Top weight</button><button class="opt ${metric === "e1rm" ? "on" : ""}" data-a="metric" data-v="e1rm">Est. 1-rep max</button></div>${chartSVG(pts, u())}` : `<p class="dim">Finish a workout and your charts show up here.</p>`}</div>
    ${p.goals.m1 || p.goals.m6 || p.goals.m12 ? `<div class="card"><span class="label">Goals</span>${goalRow("m1", "1 mo")}${goalRow("m6", "6 mo")}${goalRow("m12", "12 mo")}</div>` : ""}
    <div class="card"><div class="row"><span class="label">Hard sets this week</span><span class="label">Target ${tgt}</span></div>
      ${regions.length ? regions.map((r) => { const v = ws[r] || 0; return `<div style="display:grid;grid-template-columns:110px minmax(0,1fr) 34px;align-items:center;gap:8px"><span class="small ${p.priorities.includes(r) ? "acc" : ""}">${r}</span><div class="bar" style="height:8px"><i style="width:${clamp(v / tgt * 100, 0, 100)}%;background:${v >= tgt ? "var(--p)" : "var(--dim)"}"></i></div><span class="mono small dim" style="text-align:right">${Math.round(v * 2) / 2}</span></div>`; }).join("") : `<span class="small dim">No sets yet this week.</span>`}
      <span class="small dim">Helper muscles count as half a set (e.g. bench = 1 chest, 0.5 triceps).</span></div>
    <div class="grid3"><div class="stat"><span class="label">STREAK</span><b>${streakWeeks()} wk</b></div><div class="stat"><span class="label">WORKOUTS</span><b>${S.sessions.length}</b></div><div class="stat"><span class="label">PRS</span><b>${prCount()}</b></div></div>
    ${prList.length ? `<div class="card flush"><div class="list-row"><span class="label">Best sets</span></div>${prList.map((r) => `<div class="list-row"><span class="main"><b>${esc(exName(r.x.ex))}</b><span class="small dim">${shortDate(r.d)}</span></span><span class="side"><b>${r.x.weight || 0}×${r.x.reps}</b><span class="tag">E1RM ${Math.round(r.v)}</span></span></div>`).join("")}</div>` : ""}
    <div class="card"><span class="label">Badges</span><div class="chips">${badges().map(([n, ok]) => `<span class="chip ${ok ? "on" : ""}" style="${ok ? "" : "opacity:.45"}">${ok ? "★ " : ""}${n}</span>`).join("")}</div></div>
    ${p.trackBody ? `<div class="card"><div class="row"><span class="label">Body weight</span><button class="btn sm ghost" data-a="logBody">+ Log</button></div>${chartSVG(S.bodyLog.map((b) => ({ d: b.d, y: b.w })), u())}</div>` : ""}
    <div class="card flush"><div class="list-row"><span class="label">History</span></div>${S.sessions.slice().reverse().slice(0, 12).map((s) => `<button class="list-row" data-a="showSession" data-v="${s.id}"><span class="main"><b>${esc(s.dayName)}</b><span class="small dim">${shortDate(s.start)} · ${s.sets.filter((x) => x.type !== "warmup").length} sets${s.feeling ? " · " + s.feeling : ""}</span></span><span class="tag">VIEW</span></button>`).join("") || `<p class="dim small" style="padding:14px">No workouts yet</p>`}</div>
    ${tabs("progress")}`;
}

function youView() {
  const p = S.profile, st = p.style;
  return `${header("YOU", esc(p.name || "Profile"))}
    <div class="card flush">
      <button class="list-row" data-a="redo" data-v="2"><span class="main"><b>Body</b><span class="small dim">${p.units === "lb" ? (p.heightFt ? p.heightFt + "'" + (p.heightIn || 0) + '"' : "—") : (p.heightCm ? p.heightCm + " cm" : "—")} · ${p.weight || "—"} ${p.units} · ${p.age || "—"} yrs</span></span><span class="tag">EDIT</span></button>
      <button class="list-row" data-a="redo" data-v="5"><span class="main"><b>Goals</b><span class="small dim">${esc([p.goals.m1, p.goals.m6, p.goals.m12].filter(Boolean).join(" · ") || "None yet")}</span></span><span class="tag">EDIT</span></button>
      <button class="list-row" data-a="redo" data-v="6"><span class="main"><b>Training style</b><span class="small dim">${st.sets} × ${st.repLo}–${st.repHi} · ${st.hard === "failure" ? "to failure" : st.hard + " left"} · warm-up: ${st.warmup}</span></span><span class="tag">EDIT</span></button>
      <button class="list-row" data-a="redo" data-v="8"><span class="main"><b>Equipment</b><span class="small dim">${p.equipment}</span></span><span class="tag">EDIT</span></button>
      <button class="list-row" data-a="redo" data-v="9"><span class="main"><b>Injuries / avoid</b><span class="small dim">${esc(p.injuries || "None")}</span></span><span class="tag">EDIT</span></button>
      <button class="list-row" data-a="redo" data-v="10"><span class="main"><b>Muscles to bring up</b><span class="small dim">${esc(p.priorities.join(", ") || "None")}</span></span><span class="tag">EDIT</span></button>
    </div>
    <span class="label">Look &amp; feel</span>${lookControls()}
    <span class="label">Watch buzz</span>
    <div class="card flush">${[["go", "When the set says GO"], ["tired", "When you're getting tired"], ["rest", "When rest is over"]].map(([k, l]) => `<div class="list-row"><span class="main">${l}</span><button class="toggle ${p.buzz[k] ? "on" : ""}" data-a="toggle" data-f="profile.buzz.${k}" aria-label="${l}"></button></div>`).join("")}</div>
    <span class="small dim">Buzzing needs the vibration motor and the next watch update.</span>
    <span class="label">Tracking</span>
    <div class="card flush"><div class="list-row"><span class="main">Track body weight</span><button class="toggle ${p.trackBody ? "on" : ""}" data-a="toggle" data-f="profile.trackBody" aria-label="Track body weight"></button></div>
      <div class="list-row"><span class="main">Target hard sets per muscle per week</span><div class="stepper" style="gap:4px"><button data-a="bump" data-f="profile.targetSets" data-v="-1" aria-label="Lower">−</button><b style="width:28px;text-align:center">${p.targetSets}</b><button data-a="bump" data-f="profile.targetSets" data-v="1" aria-label="Higher">+</button></div></div></div>
    <span class="label">Your data</span>
    <div class="grid2"><button class="btn sm ghost" data-a="backup">Copy backup</button><button class="btn sm ghost" data-a="restore">Restore backup</button></div>
    <span class="small dim">Everything is saved on this phone, inside this browser. Copy a backup now and then until accounts arrive.</span>
    <button class="btn dash" data-a="redo" data-v="0">Run setup again</button>
    ${tabs("you")}`;
}

// ===== render =====
function render() {
  applyTheme();
  if (!S.profile.setupDone) S.route = "setup";
  const r = S.route || "today";
  const views = { setup: setupView, today: todayView, workout: workoutView, summary: summaryView, splits: splitsView, splitEdit: splitEditView, progress: progressView, you: youView };
  const active = document.activeElement && document.activeElement.id;
  $("#app").innerHTML = (views[r] || todayView)();
  if (active && document.getElementById(active) && active !== "wInput" && active !== "rInput") document.getElementById(active).focus();
}
// rest clock ticks without a full re-render (keeps typing smooth)
setInterval(() => {
  const a = S.active, el = $("#restClock");
  if (a && a.restStart && el) {
    const sec = (Date.now() - a.restStart) / 1000, rt = restTarget(curEx());
    el.textContent = fmtTime(sec); el.style.color = sec >= rt ? "var(--ok)" : "var(--text)";
    if (sec >= rt && !a.restBuzzed) { a.restBuzzed = true; if (S.profile.buzz.rest && navigator.vibrate) navigator.vibrate([200, 100, 200]); toast("Rest's up. Next set."); }
  }
}, 500);

// ===== input binding =====
function getPath(path) { return path.split(".").reduce((o, k) => (o == null ? o : o[k]), S); }
function setPath(path, v) { const ks = path.split("."), last = ks.pop(); const o = ks.reduce((o, k) => o[k], S); o[last] = v; }
document.addEventListener("input", (e) => {
  const t = e.target;
  if (t.dataset.bind) { let v = t.value; if (t.type === "number") v = num(v); setPath(t.dataset.bind, v); save(); if (S.route === "setup" && t.dataset.bind === "profile.name") { const b = $('[data-a="setupNext"]'); if (b) b.disabled = !t.value.trim(); } }
  if (t.id === "wInput" && S.active) { exSet(curEx()).weight = num(t.value); save(); }
  if (t.dataset.ex) { const o = exSet(t.dataset.ex); o[t.dataset.k] = t.dataset.k === "notes" ? t.value : num(t.value); save(); }
  if (t.dataset.color) { S.profile.theme[t.dataset.color] = t.value; save(); applyTheme(); }
  if (t.dataset.splitname != null) { const sp = S.customSplits.find((s) => s.id === S.editSplitId); sp.short = sp.name = t.value; save(); }
  if (t.dataset.dayname != null) { const sp = S.customSplits.find((s) => s.id === S.editSplitId); sp.days[+t.dataset.dayname][0] = t.value; save(); }
});
document.addEventListener("change", (e) => { if (e.target.dataset.color) render(); if (e.target.dataset.ex && S.route !== "setup") { /* keep sheet open */ } });

// ===== actions =====
function copyToCustom(sp) {
  const c = { id: "c" + uid(), name: sp.name, short: (sp.short || sp.name) + (sp.preset ? " (mine)" : ""), days: sp.days.map((d) => [d[0], d[1].slice()]) };
  S.customSplits.push(c); return c;
}
function ensureEditable() {
  let sp = curSplit();
  if (sp.preset) { sp = copyToCustom(sp); S.splitId = sp.id; }
  return sp;
}
async function shareCard(sid) {
  const s = S.sessions.find((x) => x.id === sid); if (!s) return;
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const g = c.getContext("2d");
  const t = S.profile.theme;
  g.fillStyle = t.mode === "light" ? "#F4F4F5" : t.s; g.fillRect(0, 0, 1080, 1920);
  const fg = t.mode === "light" ? "#0E0F11" : "#F2F2F2", dim = t.mode === "light" ? "#5E636B" : "#9AA0A8";
  g.fillStyle = t.p; g.fillRect(80, 180, 160, 12);
  g.fillStyle = dim; g.font = "600 40px 'JetBrains Mono', monospace"; g.fillText(new Date(s.start).toDateString().toUpperCase(), 80, 280);
  g.fillStyle = fg; g.font = "700 120px 'Chakra Petch', sans-serif"; g.fillText(s.dayName, 80, 420);
  const work = s.sets.filter((x) => x.type !== "warmup"); const vol = work.reduce((a, x) => a + (x.weight || 0) * x.reps, 0);
  [["HARD SETS", work.length], ["VOLUME " + u().toUpperCase(), Math.round(vol).toLocaleString()], ["PRS", work.filter((x) => x.pr).length]].forEach(([l, v], i) => {
    const x = 80 + i * 320; g.strokeStyle = dim; g.lineWidth = 3; g.strokeRect(x, 500, 280, 200);
    g.fillStyle = dim; g.font = "600 30px 'JetBrains Mono', monospace"; g.fillText(l, x + 24, 560);
    g.fillStyle = fg; g.font = "700 80px 'Chakra Petch', sans-serif"; g.fillText(String(v), x + 24, 660);
  });
  const byEx = {}; work.forEach((x) => { (byEx[x.ex] = byEx[x.ex] || []).push(x); });
  let y = 820; Object.keys(byEx).slice(0, 8).forEach((id) => {
    g.fillStyle = fg; g.font = "600 52px 'Chakra Petch', sans-serif"; g.fillText(exName(id), 80, y);
    g.fillStyle = dim; g.font = "400 40px 'JetBrains Mono', monospace"; g.fillText(byEx[id].map((x) => (x.weight || 0) + "×" + x.reps + (x.pr ? " PR" : "")).join("   "), 80, y + 56); y += 140;
  });
  g.fillStyle = t.p; g.font = "700 48px 'Chakra Petch', sans-serif"; g.fillText("SALIBSCULPTS", 80, 1800);
  g.fillStyle = dim; g.font = "400 34px 'JetBrains Mono', monospace"; g.fillText("Reps counted by the watch", 80, 1850);
  const blob = await new Promise((res) => c.toBlob(res, "image/png"));
  const file = new File([blob], "workout.png", { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { } }
  const url = URL.createObjectURL(blob);
  sheet(`<h2>Your share card</h2><img src="${url}" style="width:100%;border-radius:12px" alt="Workout share card"><p class="small dim">Press and hold the image to save it.</p><button class="btn" data-a="closeSheet">Done</button>`);
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-a]"); if (!b) return;
  const a = b.dataset.a, v = b.dataset.v, A = S.active;
  switch (a) {
    case "go": S.route = v; S.viewDay = null; closeSheet(); render(); window.scrollTo(0, 0); break;
    case "closeSheet": closeSheet(); render(); break;
    case "connect": connectWatch(); break;
    case "disconnect": disconnectWatch(); break;
    case "set": setPath(b.dataset.f, v); save(); render(); break;
    case "toggle": setPath(b.dataset.f, !getPath(b.dataset.f)); save(); render(); break;
    case "bump": setPath(b.dataset.f, clamp((getPath(b.dataset.f) || 0) + +v, 1, 40)); save(); render(); break;
    // setup
    case "setupNext":
      if (S.setupStep >= SETUP_STEPS - 1 || S.redo) { if (S.setupStep >= SETUP_STEPS - 1 || S.redo) { S.profile.setupDone = true; S.route = S.redo ? "you" : "today"; S.redo = false; } }
      else S.setupStep++;
      if (S.setupStep >= SETUP_STEPS) S.setupStep = SETUP_STEPS - 1;
      save(); render(); window.scrollTo(0, 0); break;
    case "setupBack": if (S.redo) { S.profile.setupDone = true; S.redo = false; S.route = "you"; } else S.setupStep = Math.max(0, S.setupStep - 1); save(); render(); break;
    case "redo": S.setupStep = +v; S.redo = +v !== 0; if (+v === 0) { S.profile.setupDone = false; } else S.profile.setupDone = false; S.route = "setup"; save(); render(); window.scrollTo(0, 0); break;
    case "goalIdea": { const p = S.profile.goals; const k = !p.m1 ? "m1" : !p.m6 ? "m6" : !p.m12 ? "m12" : null; toast(k ? "Type a goal for: " + v : "All three goals filled"); if (k) { const el = document.querySelector(`[data-bind="profile.goals.${k}"]`); if (el) el.focus(); } break; }
    case "pickSplit": S.splitId = v; save(); render(); break;
    case "toggleDay": { const d = S.profile.days, i = +v; S.profile.days = d.includes(i) ? d.filter((x) => x !== i) : d.concat(i); save(); render(); break; }
    case "toggleEquip": { const d = S.profile.equipList; S.profile.equipList = d.includes(v) ? d.filter((x) => x !== v) : d.concat(v); save(); render(); break; }
    case "appendInjury": S.profile.injuries = (S.profile.injuries ? S.profile.injuries + ", " : "") + v; save(); render(); break;
    case "togglePriority": { const d = S.profile.priorities; S.profile.priorities = d.includes(v) ? d.filter((x) => x !== v) : d.concat(v); save(); render(); break; }
    case "palette": { const pl = PALETTES.find((x) => x.name === v); S.profile.theme.p = pl.p; S.profile.theme.s = pl.s; save(); render(); break; }
    case "customColor": { const el = document.querySelector('[data-color="p"]'); if (el) el.click(); break; }
    // today
    case "dayShift": { const n = curSplit().days.length; S.viewDay = ((S.viewDay != null ? S.viewDay : nextDayIndex()) + +v + n) % n; render(); break; }
    case "viewDay": S.viewDay = +v; S.route = "today"; render(); window.scrollTo(0, 0); break;
    case "start": startWorkout(+v); break;
    case "openEx": openExercise(v, b.dataset.ctx); break;
    case "addToDay": { const di = +v; openPicker((id) => { const sp = ensureEditable(); sp.days[di][1].push(id); save(); closeSheet(); render(); }); break; }
    case "swap": {
      const ctx = b.dataset.ctx;
      if (ctx === "active") { A.exercises[A.cur] = v; if (A.planW) A.planW[A.cur] = null; if (A.handsFree) sendPlan(false); }
      else { const [, di, ei] = ctx.split(":"); const sp = ensureEditable(); sp.days[+di][1][+ei] = v; }
      save(); closeSheet(); render(); toast("Swapped in " + exName(v)); break;
    }
    case "removeEx": {
      const ctx = b.dataset.ctx;
      if (ctx === "active") { A.exercises.splice(A.cur, 1); if (A.planW) A.planW.splice(A.cur, 1); A.cur = clamp(A.cur, 0, A.exercises.length - 1); if (A.handsFree) sendPlan(false); }
      else { const [, di, ei] = ctx.split(":"); const sp = ensureEditable(); sp.days[+di][1].splice(+ei, 1); }
      save(); closeSheet(); render(); break;
    }
    // workout
    case "jump": A.cur = +v; save(); if (A.handsFree) sendCmds(["J," + A.cur]); render(); break;
    case "prevEx": A.cur = Math.max(0, A.cur - 1); save(); if (A.handsFree) sendCmds(["J," + A.cur]); render(); window.scrollTo(0, 0); break;
    case "nextEx": if (A.cur < A.exercises.length - 1) { A.cur++; save(); if (A.handsFree) sendCmds(["J," + A.cur]); render(); window.scrollTo(0, 0); } else toast("That's the last exercise. Tap Finish when you're done."); break;
    case "addToActive": openPicker((id) => { A.exercises.splice(A.cur + 1, 0, id); if (A.planW) A.planW.splice(A.cur + 1, 0, null); if (A.sets.some((s) => s.ex === curEx())) A.cur++; save(); closeSheet(); if (A.handsFree) sendPlan(false); render(); }); break;
    case "handsFree": goHandsFree(); break;
    case "warmDone": { const i = +v, w = warmups(curEx())[i]; A.warmDone[curEx() + i] = true; logSet({ reps: w.reps, weight: w.weight, type: "warmup" }); break; }
    case "logManual": { const r = num($("#rInput").value); if (!r) { toast("Enter reps"); break; } logSet({ reps: Math.round(r), weight: num($("#wInput").value), type: v || "work" }); break; }
    case "failure": A.sets[+b.dataset.i].failure = v === "yes"; save(); if (!S.profile.style.rir) { closeSheet(); render(); } else b.parentElement.innerHTML = `<span class="small ok">Saved</span>`; break;
    case "rir": A.sets[+b.dataset.i].rir = +v; save(); closeSheet(); render(); break;
    case "editSet": {
      const i = +v, x = A.sets[i];
      sheet(`<h2>Fix set</h2><div class="grid2"><label class="field"><span class="label">Weight</span><input id="ew" type="number" inputmode="decimal" value="${x.weight != null ? x.weight : ""}"></label><label class="field"><span class="label">Reps</span><input id="er" type="number" inputmode="numeric" value="${x.reps}"></label></div>
        <div class="grid2"><button class="btn" data-a="saveSet" data-v="${i}">Save</button><button class="btn ghost" data-a="delSet" data-v="${i}">Delete set</button></div>`); break;
    }
    case "saveSet": { const x = A.sets[+v]; x.weight = num($("#ew").value); x.reps = Math.round(num($("#er").value) || x.reps); save(); closeSheet(); render(); break; }
    case "delSet": A.sets.splice(+v, 1); save(); closeSheet(); render(); break;
    case "restAdj": { const o = exSet(curEx()); if (+v === 0) { delete o.rest; A.restStart = Date.now(); A.restBuzzed = false; } else o.rest = clamp(restTarget(curEx()) + +v, 30, 600); save(); render(); break; }
    case "finish": finishWorkout(); break;
    case "feeling": saveWorkout(v || null); break;
    case "share": shareCard(v); break;
    // splits
    case "editSplit": { const sp = ensureEditable(); S.editSplitId = sp.id; S.route = "splitEdit"; save(); render(); break; }
    case "newSplit": { const sp = { id: "c" + uid(), name: "My split", short: "My split", days: [["Day 1", []], ["Day 2", []], ["Day 3", []]] }; S.customSplits.push(sp); S.editSplitId = sp.id; S.route = "splitEdit"; save(); render(); break; }
    case "previewSplit": {
      const sp = allSplits().find((s) => s.id === v);
      sheet(`<div class="row"><h2>${esc(sp.short || sp.name)}</h2><button class="btn sm ghost" data-a="closeSheet">Close</button></div>${sp.days.map((d, i) => `<div class="card"><span class="label">Day ${i + 1} · ${esc(d[0])}</span><span class="small dim">${d[1].map(exName).map(esc).join(" · ") || "Rest"}</span></div>`).join("")}<button class="btn" data-a="useSplit" data-v="${sp.id}">Use this split</button>`); break;
    }
    case "useSplit": S.splitId = v; S.viewDay = null; save(); closeSheet(); toast("Split saved"); S.route = "splits"; render(); break;
    case "deleteSplit": S.customSplits = S.customSplits.filter((s) => s.id !== S.editSplitId); if (S.splitId === S.editSplitId) S.splitId = "daniel6"; S.route = "splits"; save(); render(); break;
    case "addDay": { const sp = S.customSplits.find((s) => s.id === S.editSplitId); sp.days.push(["Day " + (sp.days.length + 1), []]); save(); render(); break; }
    case "delDay": { const sp = S.customSplits.find((s) => s.id === S.editSplitId); if (sp.days.length > 1) sp.days.splice(+v, 1); save(); render(); break; }
    case "addEx": { const di = +v; openPicker((id) => { const sp = S.customSplits.find((s) => s.id === S.editSplitId); sp.days[di][1].push(id); save(); closeSheet(); render(); }); break; }
    case "delEx": { const [i, j] = v.split(":").map(Number); const sp = S.customSplits.find((s) => s.id === S.editSplitId); sp.days[i][1].splice(j, 1); save(); render(); break; }
    case "moveEx": { const [i, j, d] = v.split(":").map(Number); const sp = S.customSplits.find((s) => s.id === S.editSplitId); const L = sp.days[i][1]; const k = j + d; if (k >= 0 && k < L.length) { [L[j], L[k]] = [L[k], L[j]]; save(); render(); } break; }
    // picker
    case "pgroup": picker.group = v; drawPicker(); break;
    case "pick": if (picker.cb) picker.cb(v); break;
    // progress
    case "pickProgEx": { const used = [...new Set(S.sessions.flatMap((s) => s.sets.filter((x) => x.type !== "warmup").map((x) => x.ex)))]; sheet(`<h2>Pick an exercise</h2><div class="card flush">${used.map((id) => `<button class="list-row" data-a="setProgEx" data-v="${id}"><span class="main"><b>${esc(exName(id))}</b></span></button>`).join("")}</div>`); break; }
    case "setProgEx": S.progEx = v; closeSheet(); render(); break;
    case "metric": S.progMetric = v; render(); break;
    case "trackGoal": openGoal(v); break;
    case "goalEx": { const k = v; const gw = num($("#gw").value), gr = num($("#gr").value); openPicker((id) => { S.profile.goalTrack[k] = Object.assign({}, S.profile.goalTrack[k] || {}, { ex: id, weight: gw, reps: gr }); save(); openGoal(k); }); break; }
    case "saveGoal": { const g = Object.assign({}, S.profile.goalTrack[v] || {}); g.weight = num($("#gw").value); g.reps = num($("#gr").value); S.profile.goalTrack[v] = g; save(); closeSheet(); render(); break; }
    case "logBody": sheet(`<h2>Body weight</h2><label class="field"><span class="label">${u()}</span><input id="bw" type="number" inputmode="decimal" value="${S.profile.weight || ""}"></label><button class="btn" data-a="saveBody">Save</button>`); break;
    case "saveBody": { const w = num($("#bw").value); if (w) { S.bodyLog.push({ d: new Date().toISOString(), w }); S.profile.weight = w; save(); } closeSheet(); render(); break; }
    case "showSession": {
      const s = S.sessions.find((x) => x.id === v); const byEx = {}; s.sets.forEach((x) => { (byEx[x.ex] = byEx[x.ex] || []).push(x); });
      sheet(`<div class="row"><div class="col" style="gap:2px"><span class="label">${new Date(s.start).toDateString()}</span><h2>${esc(s.dayName)}</h2></div><button class="btn sm ghost" data-a="closeSheet">Close</button></div>
        ${Object.keys(byEx).map((id) => `<div class="card"><b>${esc(exName(id))}</b><span class="small dim">${byEx[id].map((x) => (x.type === "warmup" ? "w " : "") + (x.weight || 0) + "×" + x.reps + (x.pr ? " PR" : "")).join("   ")}</span></div>`).join("")}
        ${s.note ? `<p class="small">${esc(s.note)}</p>` : ""}<button class="btn" data-a="share" data-v="${s.id}">Share card</button><button class="btn dash" data-a="delSession" data-v="${s.id}">Delete workout</button>`); break;
    }
    case "delSession": if (confirm("Delete this workout? This can't be undone.")) { S.sessions = S.sessions.filter((x) => x.id !== v); save(); closeSheet(); render(); } break;
    // data
    case "backup": navigator.clipboard.writeText(JSON.stringify(S)).then(() => toast("Backup copied. Paste it in your Notes app."), () => toast("Couldn't copy")); break;
    case "restore": sheet(`<h2>Restore backup</h2><p class="small dim" style="margin:0">Paste a backup you copied earlier. This replaces everything in the app.</p><textarea id="rb" class="search" style="min-height:140px"></textarea><button class="btn" data-a="doRestore">Restore</button><button class="btn ghost" data-a="closeSheet">Cancel</button>`); break;
    case "doRestore": try { const d = JSON.parse($("#rb").value); if (!d || d.v !== 2) throw new Error("not a backup"); localStorage.setItem(KEY, JSON.stringify(d)); S = load(); closeSheet(); toast("Restored"); render(); } catch (err) { toast("That doesn't look like a backup"); } break;
  }
});

// for testing without the watch: fakeWatch("REPS,1,CURL,3,0,1.40,5,0,1000")
window.fakeWatch = (t) => { W.connected = true; onWatchText(t); };
window.__S = () => S;

if (!S.route) S.route = "today";
render();
