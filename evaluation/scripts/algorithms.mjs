/**
 * Part 3 - planner, roadmap ranker and flashcard scheduler, no LLM.   node scripts/algorithms.mjs <label> [cases=500] [--no-runtime]
 * Imports the app's own functions, feeds them seeded random cases, checks invariants with independent code
 * and compares them with simple baselines.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWeeklyDraft, addDaysToDateStr, weekdayIndex } from '../../src/module/planner/weekly_scheduler.js';
import { buildPrerequisiteDAG, rankRoadmapPriorities } from '../../src/module/knowledge_graph/roadmap_ranker.js';
import { calculateNextFlashcardReview, getDueFlashcards } from '../../src/module/study_and_gamification/flashcard_srs.js';
import { rng } from './build_datasets.mjs';

const label = process.argv[2] || 'baseline', N = Number(process.argv[3] || 500);
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results', label); mkdirSync(dir, { recursive: true });
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const span = (min) => min + (min >= 90 ? 10 : 0);          // a 90-minute session is 45 + 10 break + 45

// ── weekly planner ──────────────────────────────────────────────────────────
function plannerCase(seed, big = null) {
  const r = rng(seed), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = (l) => l[int(0, l.length - 1)];
  const today = addDaysToDateStr('2027-01-04', int(0, 20));
  const nC = big?.courses ?? int(1, 5);
  const courses = Array.from({ length: nC }, (_, i) => ({ id: `c${i}`, name: `Course ${i}` }));
  const roadmaps = courses.map((c) => ({ course_id: c.id, course_tag: c.name, lessons: Array.from({ length: big?.lessons ?? int(0, 12) }, (_, k) => ({ lesson_id: `${c.id}_l${k}`, title: `${c.name} lesson ${k}`, order_index: k, priority_rank: k + 1, status: r() < 0.2 ? 'done' : 'todo' })) }));
  const availability = Array.from({ length: 7 }, () => {
    const out = []; let t = int(12, 32) * 15;
    for (let i = int(0, 3); i > 0 && t < 1380; i -= 1) { const end = Math.min(1425, t + int(3, 16) * 15); out.push(`${hhmm(t)}-${hhmm(end)}`); t = end + int(1, 12) * 15; }
    return out;
  });
  const events = [];
  for (let i = big?.events ?? int(0, 8); i > 0; i -= 1) {   // timetable entries and sessions already on the calendar
    const kind = pick(['activity', 'activity', 'study']);
    events.push({ id: `e${i}`, title: `${kind} ${i}`, kind, course: pick(courses).name, date: addDaysToDateStr(today, int(-6, 6)), time: hhmm(int(28, 84) * 15), minutes: pick([45, 60, 90, 120]), status: r() < 0.2 ? 'done' : 'todo' });
  }
  for (let i = big?.deadlines ?? int(0, 4); i > 0; i -= 1) events.push({ id: `d${i}`, title: `Deadline ${i}`, kind: pick(['deadline', 'test']), course: pick(courses).name, date: addDaysToDateStr(today, int(0, 9)), time: '23:00', minutes: 60, status: 'todo' });
  const confidence = Object.fromEntries(courses.map((c) => [c.name, int(1, 5)]));
  return { courses, roadmaps, events, todayStr: today, nowMinutes: int(0, 1300), preferences: { confidence, study: { availability, session_minutes: pick([45, 45, 90]), max_minutes_per_day: pick([90, 135, 180, 225, 270, 360]), spaced_review: r() < 0.7 } }, dueFlashcards: int(0, 5) };
}
/** Independent checker: knows the rules, shares no code with the scheduler. */
function checkPlan(c, items) {
  const v = [], study = c.preferences.study;
  const days = Array.from({ length: 7 }, (_, i) => addDaysToDateStr(c.todayStr, i));
  const moved = new Set(items.map((i) => i.event_id).filter(Boolean).map(String));
  const fixed = c.events.filter((e) => e.kind !== 'deadline' && e.status !== 'done' && !moved.has(String(e.id)));
  const pos = items.map((it) => ({ it, s: toMin(it.time), e: toMin(it.time) + span(it.minutes) }));
  for (const p of pos) {
    if (!days.includes(p.it.date)) v.push('outside_week');
    if (p.it.date === c.todayStr && p.s < c.nowMinutes) v.push('in_the_past');
    if (!study.availability[weekdayIndex(p.it.date)].some((w) => p.s >= toMin(w.slice(0, 5)) && p.e <= toMin(w.slice(6)))) v.push('outside_free_time');
    if (fixed.some((e) => e.date === p.it.date && p.s < toMin(e.time) + e.minutes && p.e > toMin(e.time))) v.push('overlaps_calendar');
    if (pos.some((q) => q !== p && q.it.date === p.it.date && p.s < q.e && p.e > q.s)) v.push('overlaps_other_session');
    if (p.it.deadline_id) { const d = c.events.find((e) => e.id === p.it.deadline_id); if (p.it.date > d.date || (p.it.date === d.date && d.date !== c.todayStr)) v.push('prep_after_deadline'); }
  }
  for (const d of days) {
    const planned = items.filter((i) => i.date === d).reduce((s, i) => s + i.minutes, 0);
    const already = fixed.filter((e) => e.date === d && e.kind === 'study').reduce((s, e) => s + e.minutes, 0);
    if (planned && planned + already > study.max_minutes_per_day) v.push('over_daily_cap');
  }
  for (const course of c.courses) {
    const at = new Map(items.filter((i) => i.kind === 'lesson' && i.course === course.name).map((i) => [i.lesson_id, `${i.date} ${i.time}`]));
    const seq = c.roadmaps.find((x) => x.course_id === course.id).lessons.filter((l) => l.status !== 'done').map((l) => at.get(l.lesson_id));
    const placed = seq.filter(Boolean);
    if (placed.some((t, i) => i && t < placed[i - 1])) v.push('lesson_order');
  }
  return [...new Set(v)];
}
/** What has to be prepared: rule C of the planner (sessions before each deadline, by confidence), written again from its description. */
function prepNeeds(c) {
  const out = [], end = addDaysToDateStr(c.todayStr, 7);
  for (const d of c.events.filter((e) => ['deadline', 'test'].includes(e.kind) && e.date >= c.todayStr)) {
    const conf = c.preferences.confidence[d.course], n = d.date === c.todayStr ? 1 : conf <= 2 ? 3 : conf === 3 ? 2 : 1;
    for (const off of d.date === c.todayStr ? [0] : [5, 3, 1].slice(3 - n)) if (addDaysToDateStr(d.date, -off) < end) out.push(d);
  }
  return out;
}
/** Simple baseline: earliest-deadline-first, each task goes into the first free slot; lessons follow in order. Same rules for free time, breaks and daily cap. */
function edfPlan(c) {
  const st = c.preferences.study, unit = st.session_minutes, items = [], used = {};
  const days = Array.from({ length: 7 }, (_, i) => addDaysToDateStr(c.todayStr, i));
  const busy = c.events.filter((e) => e.kind !== 'deadline' && e.status !== 'done').map((e) => ({ date: e.date, s: toMin(e.time), e: toMin(e.time) + e.minutes + 10 }));
  c.events.filter((e) => e.kind === 'study' && e.status !== 'done').forEach((e) => { used[e.date] = (used[e.date] || 0) + e.minutes; });
  const put = (task, due) => {
    for (const d of days) {
      if (due && d >= due && !(due === c.todayStr && d === due)) break;
      if ((used[d] || 0) + unit > st.max_minutes_per_day) continue;
      for (const w of st.availability[weekdayIndex(d)]) for (let s = toMin(w.slice(0, 5)); s + span(unit) <= toMin(w.slice(6)); s += 5) {
        if (d === c.todayStr && s < c.nowMinutes) continue;
        if (busy.some((b) => b.date === d && s < b.e && s + span(unit) > b.s)) continue;
        items.push({ ...task, date: d, time: hhmm(s), minutes: unit }); busy.push({ date: d, s, e: s + span(unit) + 10 }); used[d] = (used[d] || 0) + unit; return true;
      }
    }
    return false;
  };
  const needs = prepNeeds(c).sort((a, b) => a.date.localeCompare(b.date));
  for (const d of needs) put({ kind: 'prep', deadline_id: d.id, course: d.course }, d.date);
  const max = Math.max(...c.roadmaps.map((r) => r.lessons.length), 0);
  for (let k = 0; k < max; k += 1) for (const r of c.roadmaps) { const l = r.lessons.filter((x) => x.status !== 'done')[k]; if (l) put({ kind: 'lesson', lesson_id: l.lesson_id, course: r.course_tag }, null); }
  return items;
}
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };
function planMetrics(c, items) {
  const days = Array.from({ length: 7 }, (_, i) => addDaysToDateStr(c.todayStr, i));
  const load = days.map((d) => items.filter((i) => i.date === d).reduce((s, i) => s + i.minutes, 0));
  const preps = items.filter((i) => i.kind === 'prep' && i.deadline_id);
  const byDl = {}; preps.forEach((p) => (byDl[p.deadline_id] ||= new Set()).add(p.date));
  const multi = Object.entries(byDl).filter(([id]) => preps.filter((p) => p.deadline_id === id).length > 1);
  return { sessions: items.length, prep: preps.length, prep_needed: prepNeeds(c).length, lessons: items.filter((i) => i.kind === 'lesson').length, load_sd: sd(load), spaced: multi.length ? mean(multi.map(([id, s]) => s.size / preps.filter((p) => p.deadline_id === id).length)) : null };
}
const planner = [];
for (let i = 0; i < N; i += 1) {
  const c = plannerCase(1000 + i), app = buildWeeklyDraft(c), edf = edfPlan(c);
  planner.push({ seed: 1000 + i, app: { violations: checkPlan(c, app.items), ...planMetrics(c, app.items), unplaced: app.unplaced.length }, edf: { violations: checkPlan(c, edf), ...planMetrics(c, edf) } });
}

// Does the checker itself work? Damage 200 valid plans on purpose, one rule at a time, and see whether it notices.
const selfTest = {};
for (const [rule, damage] of Object.entries({
  outside_free_time: (c, it) => { it[0].time = '02:00'; it[0].date = addDaysToDateStr(c.todayStr, 1); },
  overlaps_other_session: (_c, it) => { it[1].date = it[0].date; it[1].time = it[0].time; },
  over_daily_cap: (_c, it) => { it[0].minutes = 400; },
  outside_week: (c, it) => { it[0].date = addDaysToDateStr(c.todayStr, 8); },
  prep_after_deadline: (c, it) => { const p = it.find((x) => x.deadline_id); if (!p) return false; p.date = addDaysToDateStr(c.events.find((e) => e.id === p.deadline_id).date, 1); },
  lesson_order: (_c, it) => { const l = it.filter((x) => x.kind === 'lesson' && x.course === it.find((y) => y.kind === 'lesson')?.course); if (l.length < 2) return false; [l[0].lesson_id, l[1].lesson_id] = [l[1].lesson_id, l[0].lesson_id]; },
})) {
  let n = 0, caught = 0;
  for (let i = 0; n < 200 && i < 2000; i += 1) { const c = plannerCase(50000 + i), it = buildWeeklyDraft(c).items; if (it.length < 2 || damage(c, it) === false) continue; n += 1; if (checkPlan(c, it).includes(rule)) caught += 1; }
  selfTest[rule] = { damaged: n, caught };
}

// ── roadmap ranker ──────────────────────────────────────────────────────────
function dag(seed, n = null) {
  const r = rng(seed), size = n ?? 5 + Math.floor(r() * 26), ids = Array.from({ length: size }, (_, i) => `t${i}`);
  for (let i = size - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }      // hidden true order
  const nodes = ids.map((id, i) => ({ id, title: id, mastery_score: Number(r().toFixed(2)), prerequisite_ids: ids.slice(Math.max(0, i - 6), i).filter(() => r() < 0.3) }));
  for (let i = size - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [nodes[i], nodes[j]] = [nodes[j], nodes[i]]; }  // input order is shuffled
  return nodes;
}
const pairs = (nodes) => nodes.flatMap((n) => n.prerequisite_ids.map((p) => [p, n.id]));
const broken = (order, ps) => { const at = new Map(order.map((n, i) => [n.id, i])); return ps.filter(([p, d]) => at.get(p) > at.get(d)).length; };
const roadmap = [];
for (let i = 0; i < N; i += 1) {
  const nodes = dag(5000 + i), ps = pairs(nodes), m = new Map(nodes.map((n) => [n.id, n.mastery_score]));
  const kahn = buildPrerequisiteDAG(nodes).sortedNodes, ranked = rankRoadmapPriorities(nodes, { daysUntilExam: 14 });
  const need = ps.filter(([p]) => m.get(p) < 0.85);             // the prerequisite is not mastered yet, so it has to come first
  roadmap.push({ seed: 5000 + i, topics: nodes.length, edges: ps.length, unmastered_edges: need.length,
    kahn: broken(kahn, ps), ranked_all: broken(ranked, ps), ranked_unmastered: broken(ranked, need), naive_input_order: broken(nodes, ps), naive_input_unmastered: broken(nodes, need), naive_weakest_first: broken([...nodes].sort((a, b) => a.mastery_score - b.mastery_score), need), lost_topics: nodes.length - new Set(ranked.map((n) => n.id)).size });
}
let cyc = { cases: 0, lost: 0, crashed: 0, flagged: 0 };
for (let i = 0; i < N; i += 1) {
  const nodes = dag(9000 + i), r = rng(i), a = nodes[Math.floor(r() * nodes.length)], dep = nodes.find((x) => x.prerequisite_ids.includes(a.id));
  if (!dep) continue; a.prerequisite_ids.push(dep.id); cyc.cases += 1;
  try { const o = buildPrerequisiteDAG(nodes); if (o.sortedNodes.length !== nodes.length) cyc.lost += 1; if (o.cyclesRemoved > 0) cyc.flagged += 1; } catch { cyc.crashed += 1; }
}

// ── flashcard scheduling ────────────────────────────────────────────────────
const srs = { sequences: N, reviews: 0, violations: { interval_not_positive: 0, ease_out_of_range: 0, again_not_shortest: 0, rating_order: 0, good_shrinks_interval: 0, date_mismatch: 0 }, sequences_over_10_years: 0, examples: [] };
for (let i = 0; i < N; i += 1) {
  const r = rng(20000 + i); let card = {}, now = new Date('2027-01-04T08:00:00Z');
  for (let k = 0; k < 20; k += 1) {
    const all = Object.fromEntries(['again', 'hard', 'good', 'easy'].map((g) => [g, calculateNextFlashcardReview(card, g, now)]));
    const bad = (key) => { srs.violations[key] += 1; if (srs.examples.filter((e) => e.key === key).length < 2) srs.examples.push({ key, seed: 20000 + i, step: k, card: { interval_days: card.interval_days, ease_factor: card.ease_factor, repetitions: card.repetitions }, next: Object.fromEntries(Object.entries(all).map(([g, x]) => [g, x.interval_days])) }); };
    for (const x of Object.values(all)) {
      if (!(x.interval_days > 0)) bad('interval_not_positive');
      if (x.ease_factor < 1.3 || x.ease_factor > 3) bad('ease_out_of_range');
      if (Math.abs((Date.parse(x.next_review_at) - now) / 864e5 - x.interval_days) > 0.006) bad('date_mismatch');
    }
    if (all.again.interval_days >= Math.min(all.hard.interval_days, all.good.interval_days)) bad('again_not_shortest');
    if (!(all.hard.interval_days <= all.good.interval_days && all.good.interval_days <= all.easy.interval_days)) bad('rating_order');
    if (k && all.good.interval_days < card.interval_days) bad('good_shrinks_interval');
    srs.reviews += 1;
    const g = ['again', 'hard', 'good', 'good', 'good', 'easy'][Math.floor(r() * 6)];
    card = all[g]; now = new Date(card.next_review_at);
    if (card.interval_days > 3650) { srs.sequences_over_10_years += 1; break; }   // the app has no upper limit; stop before the date overflows
  }
}
// workload: reviews needed in 60 days for a learner who always remembers, against "review every card every day" and a fixed 3-day gap
const horizon = 60; let day = 0, card = {}, app = 0; while (day < horizon) { card = calculateNextFlashcardReview(card, 'good', new Date(0)); app += 1; day += card.interval_days; }
srs.reviews_per_card_60_days = { app_all_good: app, every_day: horizon, every_3_days: horizon / 3 };
{ let c = {}, k = 0; try { for (; k < 100; k += 1) c = calculateNextFlashcardReview(c, 'easy', new Date('2027-01-04T08:00:00Z')); srs.all_easy_overflow = null; } catch (e) { srs.all_easy_overflow = { review_number: k + 1, error: e.message, last_interval_days: c.interval_days }; } }
srs.due_filter_ok = getDueFlashcards([{ next_review_at: '2027-01-01T00:00:00Z' }, { next_review_at: '2027-02-01T00:00:00Z' }], new Date('2027-01-15T00:00:00Z')).length === 1;

// ── runtime ─────────────────────────────────────────────────────────────────
const med = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const time = (f, reps = 25) => { f(); f(); f(); return med(Array.from({ length: reps }, () => { const t = performance.now(); f(); return performance.now() - t; })); };
const runtime = process.argv.includes('--no-runtime') ? null : {
  planner: [10, 50, 100, 500, 1000, 5000].map((k) => { const c = plannerCase(1, { courses: 5, lessons: k / 5, events: 20, deadlines: 4 }); return { lessons: k, app_ms: time(() => buildWeeklyDraft(c)), edf_ms: time(() => edfPlan(c)) }; }),
  roadmap: [10, 50, 100, 500, 1000, 5000].map((k) => { const n = dag(1, k); return { topics: k, app_ms: time(() => rankRoadmapPriorities(n)) }; }),
};
const count = (rows, f) => rows.filter(f).length;
const tally = (k) => { const t = {}; planner.forEach((p) => p[k].violations.forEach((v) => { t[v] = (t[v] || 0) + 1; })); return t; };
const avg = (k, f) => Number((mean(planner.map((p) => p[k][f]).filter((x) => x !== null)) ?? 0).toFixed(3));
const summary = { cases: N, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, checker_self_test: selfTest,
  planner: Object.fromEntries(['app', 'edf'].map((k) => [k, { cases_with_violation: count(planner, (p) => p[k].violations.length), violations: tally(k), prep_placed: planner.reduce((s, p) => s + p[k].prep, 0), prep_needed: planner.reduce((s, p) => s + p[k].prep_needed, 0), mean_lessons: avg(k, 'lessons'), mean_load_sd_minutes: avg(k, 'load_sd'), mean_prep_day_spread: avg(k, 'spaced') }])),
  roadmap: { edges: roadmap.reduce((s, r) => s + r.edges, 0), unmastered_edges: roadmap.reduce((s, r) => s + r.unmastered_edges, 0), broken_edges: Object.fromEntries(['kahn', 'ranked_all', 'ranked_unmastered', 'naive_input_order', 'naive_input_unmastered', 'naive_weakest_first'].map((k) => [k, roadmap.reduce((s, r) => s + r[k], 0)])), cases_broken_unmastered: count(roadmap, (r) => r.ranked_unmastered > 0), lost_topics: roadmap.reduce((s, r) => s + r.lost_topics, 0), cycles: cyc },
  srs, runtime };
writeFileSync(join(dir, 'algorithms_summary.json'), JSON.stringify(summary, null, 1));
writeFileSync(join(dir, 'algorithms_cases.json'), JSON.stringify({ planner, roadmap }));
console.log(JSON.stringify(summary, null, 1));
