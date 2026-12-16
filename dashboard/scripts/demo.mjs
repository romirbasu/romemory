// Demo data for trying the dashboard before any real sync: `npm run demo` adds a made-up course,
// `npm run demo -- --remove` deletes it. Every answer here is simulated, and the course says so in its name.
import { analyzeCourse } from '../../src/lib/analysis.ts';

const URL = process.env.DASHBOARD_URL ?? 'http://127.0.0.1:4000';
const ID = 'demo-course';

if (process.argv.includes('--remove')) {
  const r = await fetch(`${URL}/api/courses/${ID}`, { method: 'DELETE' });
  console.log(r.ok ? 'Demo course removed.' : `Could not remove it: HTTP ${r.status}`);
  process.exit(0);
}

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const DAY = 864e5;
const now = Date.now();
const today = new Date(now);
today.setHours(0, 0, 0, 0);
const examDate = new Date(today.getTime() + 2 * DAY);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const TOPICS = [
  ['12.1', 'Three-dimensional coordinates', 0.85],
  ['12.3', 'The dot product', 0.9],
  ['12.4', 'The cross product', 0.75],
  ['12.5', 'Lines and planes', 0.55],
  ['13.1', 'Vector functions and space curves', 0.7],
  ['13.3', 'Arc length and curvature', 0.4],
  ['14.3', 'Partial derivatives', 0.8],
  ['14.4', 'Tangent planes and linear approximation', 0.6],
  ['14.6', 'Directional derivatives and the gradient', 0.5],
  ['14.7', 'Maximum and minimum values', 0.45],
  ['14.8', 'Lagrange multipliers', 0.3],
  ['15.2', 'Double integrals over general regions', 0.6],
  ['15.3', 'Double integrals in polar coordinates', 0.35],
  ['15.7', 'Triple integrals in cylindrical coordinates', 0.25],
  ['16.2', 'Line integrals', 0.2],
  ['16.4', "Green's theorem", null],
];
const FRONTS = [
  'Formula for', 'When do you use', 'Geometric meaning of', 'How to compute', 'Common mistake with', 'Set up the integral for', 'Condition for',
];

const topics = TOPICS.map(([num, name, skill], ti) => {
  const n = 5 + Math.floor(rand() * 4);
  const cards = Array.from({ length: n }, (_, ci) => {
    const history = [];
    if (skill !== null) {
      // Started on day 8 back for early chapters, later for later ones; skill improves with practice.
      const startDay = Math.min(8, 9 - Math.floor(ti / 2));
      let d = today.getTime() - startDay * DAY + rand() * 0.5 * DAY;
      let learned = skill * 0.6;
      while (d < now - 3600_000 && rand() < 0.93) {
        const right = rand() < learned + 0.15;
        history.push({ date: Math.round(d), score: right ? (rand() < 0.25 ? 1.5 : rand() < 0.2 ? 0.5 : 1) : 0 });
        learned = Math.min(0.97, learned + (right ? 0.08 : 0.12));
        d += (right ? 1.2 + rand() * 1.5 : 0.25 + rand() * 0.5) * DAY;
      }
    }
    return {
      cardId: `demo-${ti}-${ci}`,
      remId: `demo-rem-${ti}-${ci}`,
      front: `${FRONTS[(ti + ci) % FRONTS.length]} ${name.toLowerCase()} (${ci + 1})`,
      reverse: ci % 4 === 3,
      history,
      timesWrongInRow: history.length && history[history.length - 1].score === 0 ? 1 : 0,
      nextDue: history.length ? history[history.length - 1].date + (history[history.length - 1].score === 0 ? 0.3 : 1.5 + rand() * 3) * DAY : null,
    };
  });
  return { remId: `demo-topic-${ti}`, title: `${num} ${name}`, folder: 'Final', cards };
});

const stat = analyzeCourse('Calculus III (demo data)', topics, { Final: iso(examDate) }, now);
const r = await fetch(`${URL}/api/sync`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ schema: 'course-autopilot/sync-v1', courseId: ID, course: stat.course, source: 'demo', stat }),
});
console.log(r.ok ? `Demo course added (${topics.length} topics). Open ${URL.replace('127.0.0.1', 'localhost')}` : `Failed: ${await r.text()}`);
