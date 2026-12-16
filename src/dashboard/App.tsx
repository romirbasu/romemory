import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppEvents, useAPIEventListener, usePlugin, useSessionStorageState } from '@remnote/plugin-sdk';
import type { CardStat, CourseStat, ExamStat, TopicStat } from '../lib/analysis';
import { parseAnyPack } from '../lib/coursePack';
import { buildPractice } from '../lib/build';
import { readTopicNotes } from '../lib/notes';
import { CLAUDE_URL, practicePrompt, rewritePrompt, tutorPrompt } from '../lib/prompts';
import { LAST_SCAN_KEY, listCourses, saveExamDate, scanCourse, type CourseRef } from '../lib/tracker';
import { copyText } from '../components/ui';
import { engine, loadEngine } from '../lib/engine';
import {
  ago,
  calendar,
  cardsWorstFirst,
  dueNow,
  examDateLong,
  examSeries,
  pct,
  problemCards,
  splitTopic,
  startOfDay,
  STATUS_LABEL,
  streak,
  topicStrengthsAgo,
  weakCards,
  weekSummary,
} from './lib/derive';
import { Heatmap, ReadinessChart, StackBar, StatusLegend, useHoverTip, useNow } from './components/charts';
import { Icon, Logo, StatusMark } from './components/icons';

const ALL = '__all__';

/** Follow RemNote's light/dark theme: its plugin iframes get --rn-clr-* variables and a `dark` class. */
function useRemNoteTheme() {
  useEffect(() => {
    const apply = () => {
      const root = document.documentElement;
      let dark = root.classList.contains('dark') || document.body.classList.contains('dark');
      const bg = getComputedStyle(root).getPropertyValue('--rn-clr-background-primary').trim();
      const m = bg.match(/^#([0-9a-f]{6})$/i) ?? null;
      if (m) {
        const n = parseInt(m[1], 16);
        const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
        dark = lum < 110;
      } else if (!root.classList.contains('dark') && !bg) dark = matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.theme = dark ? 'dark' : 'light';
    };
    apply();
    const mo = new MutationObserver(apply);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', apply);
    return () => {
      mo.disconnect();
      mq.removeEventListener?.('change', apply);
    };
  }, []);
}

/** A button that copies text, then says so. */
function CopyBtn({ text, label, primary, onCopied }: { text: () => string | Promise<string>; label: string; primary?: boolean; onCopied?: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle');
  return (
    <button
      className={`btn ${primary ? 'primary' : ''}`}
      disabled={state === 'busy'}
      onClick={async () => {
        setState('busy');
        const ok = await copyText(await text());
        setState(ok ? 'done' : 'failed');
        if (ok) onCopied?.();
        setTimeout(() => setState('idle'), 2200);
      }}
    >
      <Icon name={state === 'done' ? 'check' : 'copy'} />
      {state === 'done' ? 'Copied' : state === 'failed' ? 'Copy blocked' : label}
    </button>
  );
}

// ---------- app shell ----------

export function App() {
  const plugin = usePlugin();
  useRemNoteTheme();
  const now = useNow();
  const [courses, setCourses] = useState<CourseRef[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [stats, setStats] = useState<Record<string, CourseStat>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scannedAt, setScannedAt] = useState<number | null>(null);
  const [lastBackgroundScan] = useSessionStorageState<number>(LAST_SCAN_KEY, 0);
  const [engineName, setEngineName] = useState(engine().name);

  const load = async (which: string | null, list = courses) => {
    if (!list) return;
    setBusy(true);
    setError(null);
    try {
      const targets = which === ALL ? list : list.filter((c) => c.remId === which);
      const next: Record<string, CourseStat> = {};
      for (const c of targets) next[c.remId] = await scanCourse(plugin, c);
      setStats((s) => ({ ...s, ...next }));
      setScannedAt(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    loadEngine().then((e) => setEngineName(e.name));
    listCourses(plugin)
      .then((cs) => {
        setCourses(cs);
        const first = cs.length > 1 ? ALL : (cs[0]?.remId ?? null);
        setActive(first);
        if (first) load(first, cs);
      })
      .catch((e) => setError(String(e)));
  }, []);

  // After a review session the plugin rescans in the background; follow it.
  useEffect(() => {
    if (lastBackgroundScan && active) load(active);
  }, [lastBackgroundScan]);
  useAPIEventListener(AppEvents.QueueExit, undefined, () => setTimeout(() => active && load(active), 3000));

  const open = (id: string) => {
    setActive(id);
    load(id);
  };
  const course = courses?.find((c) => c.remId === active) ?? null;
  const stat = active && active !== ALL ? stats[active] : null;

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <span className="wordmark">
            <Logo />
            Course Autopilot
          </span>
          <div className="spacer" />
          {courses && courses.length > 1 && (
            <select className="select" value={active ?? ''} onChange={(e) => open(e.target.value)} aria-label="Course">
              <option value={ALL}>All courses</option>
              {courses.map((c) => (
                <option key={c.remId} value={c.remId}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {scannedAt && (
            <span className="sync" title={new Date(scannedAt).toLocaleString()}>
              <span className="dot" />
              Read from your reviews {ago(scannedAt, now)}
            </span>
          )}
          <button className="btn ghost" disabled={busy || !active} onClick={() => active && load(active)}>
            <Icon name="refresh" />
            {busy ? 'Reading…' : 'Refresh'}
          </button>
          <button className="btn ghost" onClick={() => plugin.widget.closePopup()} aria-label="Close the dashboard">
            Close
          </button>
        </div>
      </header>

      <main className="wrap">
        {error && <p className="err" style={{ marginTop: 16 }}>{error}</p>}
        {courses === null ? (
          <p className="loading">Reading your courses…</p>
        ) : courses.length === 0 ? (
          <Empty />
        ) : active === ALL ? (
          <AllCourses courses={courses} stats={stats} onOpen={open} />
        ) : stat && course ? (
          <Course key={course.remId} course={course} stat={stat} onChanged={() => load(course.remId)} />
        ) : (
          <p className="loading">Reading your reviews…</p>
        )}
        <footer className="foot">
          <Icon name="lock" />
          Everything here is worked out inside RemNote from your own reviews, by the {engineName} engine. Nothing is sent anywhere.
        </footer>
      </main>
    </>
  );
}

// ---------- all courses ----------

function nextExam(stat: CourseStat): ExamStat | null {
  const withCards = stat.exams.filter((e) => e.cards > 0);
  const upcoming = withCards.filter((e) => e.date && (e.daysLeft ?? 0) >= 0).sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''));
  return upcoming[0] ?? withCards[0] ?? stat.exams[0] ?? null;
}

function AllCourses({ courses, stats, onOpen }: { courses: CourseRef[]; stats: Record<string, CourseStat>; onOpen: (id: string) => void }) {
  return (
    <>
      <section className="head">
        <p className="eyebrow">Study dashboard</p>
        <h1 className="title">All courses</h1>
      </section>
      <div className="courses">
        {courses.map((c) => {
          const s = stats[c.remId];
          const e = s ? nextExam(s) : null;
          const todo = s ? s.exams.reduce((n, x) => n + x.plan.total, 0) : null;
          return (
            <button key={c.remId} className="card course-card" onClick={() => onOpen(c.remId)}>
              <h3>{c.name}</h3>
              <p className="note">{e ? `${e.name}${e.date ? ` · ${examDateLong(e.date)} · ${e.daysLeft === 0 ? 'today' : `${e.daysLeft} days left`}` : ' · no date yet'}` : s ? 'No exams yet' : 'Reading…'}</p>
              <div className="ready">
                {e?.readiness === null || !e ? '–' : Math.round(e.readiness * 100)}
                {e?.readiness != null && <small>%</small>}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                Readiness{e?.examDayOnPlan != null ? ` · ${pct(e.examDayOnPlan)} on exam day if you keep to the plan` : ''}
              </p>
              <dl className="facts">
                <dt>Cards today</dt>
                <dd>{todo ?? '–'}</dd>
                <dt>Due now</dt>
                <dd>{s ? s.exams.reduce((n, x) => n + x.dueNow, 0) : '–'}</dd>
              </dl>
            </button>
          );
        })}
      </div>
    </>
  );
}

// ---------- one course ----------

function Course({ course, stat, onChanged }: { course: CourseRef; stat: CourseStat; onChanged: () => void }) {
  const plugin = usePlugin();
  const exams = stat.exams.filter((e) => e.cards > 0).length ? stat.exams.filter((e) => e.cards > 0) : stat.exams;
  const soonest = nextExam(stat);
  const [examName, setExamName] = useState(soonest?.name ?? null);
  const exam = exams.find((e) => e.name === examName) ?? soonest;
  const tip = useHoverTip();
  const [practice, setPractice] = useState(false);
  const [dateMsg, setDateMsg] = useState<string | null>(null);

  const series = useMemo(() => (exam ? examSeries(stat, exam.name) : []), [stat, exam?.name]);
  const examDay = exam?.date ? startOfDay(new Date(`${exam.date}T12:00:00`).getTime()) : null;
  const before = useMemo(() => topicStrengthsAgo(stat, 3), [stat]);
  const cal = useMemo(() => calendar(stat), [stat]);
  const days = useMemo(() => streak(stat), [stat]);
  const week = useMemo(() => weekSummary(stat), [stat]);
  const missed = useMemo(() => weakCards(stat, 8).filter(({ topic }) => !exam || topic.folder === exam.name), [stat, exam?.name]);
  const problems = useMemo(() => problemCards(stat, 6), [stat]);

  if (!exam) return <Empty />;

  const firstReal = series.find((p) => !p.future && p.readiness !== null);
  const change = firstReal && exam.readiness !== null && firstReal.day < startOfDay(stat.generatedAt) ? exam.readiness - (firstReal.readiness ?? 0) : null;

  const openRem = async (remId: string) => {
    const rem = await plugin.rem.findOne(remId);
    if (rem) await plugin.window.openRem(rem);
  };
  const tutorText = async () => {
    const ids = weakCards(stat, 10).map(({ topic }) => topic.remId);
    return tutorPrompt(stat, exam, await readTopicNotes(plugin, ids));
  };
  const rewriteText = async (topic: TopicStat, card: CardStat) => rewritePrompt(stat.course, topic, card, (await readTopicNotes(plugin, [topic.remId])).get(topic.remId));

  return (
    <>
      <section className="head">
        <p className="eyebrow">Study dashboard</p>
        <h1 className="title">{stat.course}</h1>
        <div className="subtitle">
          {exams.length > 1 ? (
            <div className="tabs" role="tablist">
              {exams.map((e) => (
                <button key={e.name} className="tab" role="tab" aria-selected={e.name === exam.name} onClick={() => setExamName(e.name)}>
                  {e.name}
                </button>
              ))}
            </div>
          ) : (
            <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{exam.name}</span>
          )}
          {exam.date && (
            <>
              <span>{examDateLong(exam.date)}</span>
              <span className="sep" />
              <span>{exam.daysLeft === 0 ? 'Today' : exam.daysLeft === 1 ? 'Tomorrow' : `${exam.daysLeft} days left`}</span>
            </>
          )}
          <label className="faint" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            {exam.date ? 'Change date' : 'Set the exam date'}
            <input
              type="date"
              className="date-input"
              value={exam.date ?? ''}
              onChange={async (ev) => {
                const ok = await saveExamDate(plugin, course, exam.name, ev.target.value || null);
                setDateMsg(ok ? 'Saved, and set in RemNote’s Exam Scheduler.' : 'Saved in Course Autopilot.');
                onChanged();
              }}
            />
          </label>
          {dateMsg && <span className="ok">{dateMsg}</span>}
        </div>
      </section>

      <div className="grid">
        <section className="card col-12" aria-labelledby="today-h">
          <div className="card-head">
            <h2 className="label" id="today-h">
              Today
            </h2>
            <p className="note">{exam.daysLeft !== null ? `Paced so every card is seen before the ${exam.name}` : 'Set an exam date to pace this'}</p>
          </div>
          <div className="today">
            <div>
              <div className="big">
                {exam.plan.total}
                <small>cards · about {exam.plan.minutes} min</small>
              </div>
              <div className="sub">
                {exam.plan.due} reviews due, {exam.plan.fresh} new{exam.plan.newLeft ? ` · ${exam.plan.newLeft} new cards left after today` : ''}
              </div>
            </div>
            <div className="chips">
              {exam.plan.topics.length ? (
                exam.plan.topics.slice(0, 8).map((t) => (
                  <button key={t.remId} className="chip" onClick={() => openRem(t.remId)} title="Open in RemNote">
                    <span>{t.title}</span>
                    <em>{t.due + t.fresh}</em>
                  </button>
                ))
              ) : (
                <span className="note">Nothing due. A good day to try a practice exam.</span>
              )}
            </div>
            <div className="actions-col">
              <CopyBtn primary label="Start a tutor session" text={tutorText} onCopied={() => window.open(CLAUDE_URL, '_blank')} />
              <button className="btn" onClick={() => setPractice(true)}>
                <Icon name="paste" />
                Practice exam
              </button>
            </div>
          </div>
        </section>

        <section className="card col-4" aria-labelledby="ready-h">
          <div className="card-head">
            <h2 className="label" id="ready-h">
              Readiness
            </h2>
          </div>
          <div className={`hero-num ${exam.readiness === null ? 'empty' : ''}`}>
            {exam.readiness === null ? '–' : Math.round(exam.readiness * 100)}
            {exam.readiness !== null && <span className="unit">%</span>}
          </div>
          {change !== null && Math.abs(change) >= 0.005 ? (
            <div className={`change ${change > 0 ? 'up' : 'down'}`}>
              <Icon name={change > 0 ? 'up' : 'down'} />
              {change > 0 ? 'Up' : 'Down'} {Math.round(Math.abs(change) * 100)} points since{' '}
              {new Date(firstReal!.day).toLocaleDateString(undefined, { weekday: 'long' })}
            </div>
          ) : (
            <div className="change flat">
              <Icon name="flat" />
              {exam.reviewedCards ? 'No change yet' : 'Start reviewing to see this move'}
            </div>
          )}
          <div className="meter" aria-hidden="true">
            <div style={{ width: `${Math.round((exam.readiness ?? 0) * 100)}%` }} />
          </div>
          {exam.examDayIfStop !== null && exam.examDayOnPlan !== null && (
            <div className="proj">
              <div className="bad">
                On exam day if you stop now: <b>{pct(exam.examDayIfStop)}</b>
              </div>
              <div className="good">
                If you keep to the daily plan: <b>{pct(exam.examDayOnPlan)}</b>
              </div>
            </div>
          )}
          <p className="note" style={{ marginTop: 14 }}>
            The share of this exam’s cards you’d likely remember, estimated from your answers. Not a grade.
          </p>
          <dl className="facts">
            <dt>Cards reviewed</dt>
            <dd>
              {exam.reviewedCards} <small>of {exam.cards}</small>
            </dd>
            <dt>Due now</dt>
            <dd>{exam.dueNow}</dd>
            <dt>To do before the {exam.name}</dt>
            <dd>{exam.dueBeforeExam ?? <small>set a date</small>}</dd>
          </dl>
        </section>

        <section className="card col-8" aria-labelledby="trend-h">
          <div className="card-head">
            <h2 className="label" id="trend-h">
              Readiness over time
            </h2>
            <p className="note">Replayed from your answers, day by day</p>
          </div>
          <ReadinessChart points={series} exam={exam.name} examDay={examDay} />
        </section>

        <section className="card col-8" aria-labelledby="topics-h">
          <div className="card-head">
            <h2 className="label" id="topics-h">
              Topics
            </h2>
            <StatusLegend />
          </div>
          <Topics exam={exam} before={before} at={stat.generatedAt} onShow={tip.show} onHide={tip.hide} onOpen={openRem} />
        </section>

        <div className="col-4 stack">
          <section className="card" aria-labelledby="week-h">
            <div className="card-head">
              <h2 className="label" id="week-h">
                This week
              </h2>
            </div>
            <div className="week">
              <div>
                <b>{week.reviews}</b>
                <span>reviews</span>
              </div>
              <div>
                <b>{pct(week.accuracy)}</b>
                <span>right</span>
              </div>
              <div>
                <b>{week.activeDays}/7</b>
                <span>days studied</span>
              </div>
            </div>
            <ul className="week-exams">
              {week.exams
                .filter((e) => e.now !== null)
                .map((e) => (
                  <li key={e.name}>
                    {e.name}: <b>{pct(e.weekAgo ?? 0)}</b> → <b>{pct(e.now)}</b>
                  </li>
                ))}
            </ul>
          </section>

          <section className="card" aria-labelledby="rhythm-h">
            <div className="card-head">
              <h2 className="label" id="rhythm-h">
                Rhythm
              </h2>
            </div>
            <div className="bignums">
              <div>
                <b>{days}</b>
                <span>{days === 1 ? 'day streak' : 'days in a row'}</span>
              </div>
              <div>
                <b>{stat.activity.today.reviews}</b>
                <span>reviews today</span>
              </div>
              <div>
                <b>{stat.activity.today.reviews ? pct(stat.activity.today.right / stat.activity.today.reviews) : '–'}</b>
                <span>right today</span>
              </div>
            </div>
            <Heatmap days={cal.days} onShow={tip.show} onHide={tip.hide} />
          </section>

          <section className="card" aria-labelledby="missed-h">
            <div className="card-head">
              <h2 className="label" id="missed-h">
                Cards you keep missing
              </h2>
            </div>
            {missed.length ? (
              <ul className="missed">
                {missed.map(({ topic, card }) => (
                  <li key={card.cardId}>
                    <span className="front">
                      {card.front}
                      {card.reverse && <span className="faint"> (reverse)</span>}
                    </span>
                    <span className="meta">
                      <span className="status">
                        <StatusMark status={card.status} />
                        {STATUS_LABEL[card.status]}
                      </span>
                      <span>
                        missed {card.lapses} of {card.reviews}
                      </span>
                      <span>·</span>
                      <span>{splitTopic(topic.title).num ?? topic.title}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="note">Nothing yet. Cards you get wrong show up here, worst first.</p>
            )}
          </section>

          {problems.length > 0 && (
            <section className="card" aria-labelledby="rewrite-h">
              <div className="card-head">
                <h2 className="label" id="rewrite-h">
                  Cards to rewrite
                </h2>
              </div>
              <p className="note" style={{ marginBottom: 10 }}>
                These keep failing, which usually means the card is unclear or too big. Claude can split or reword them.
              </p>
              <ul className="rows">
                {problems.map(({ topic, card }) => (
                  <li key={card.cardId}>
                    <span className="front">{card.front}</span>
                    <span className="meta">
                      missed {card.lapses} times · {splitTopic(topic.title).num ?? topic.title}
                    </span>
                    <CopyBtn label="Copy rewrite prompt" text={() => rewriteText(topic, card)} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {exam.practice.length > 0 && (
            <section className="card" aria-labelledby="practice-h">
              <div className="card-head">
                <h2 className="label" id="practice-h">
                  Practice exams
                </h2>
              </div>
              <ul className="rows">
                {exam.practice.map((p) => (
                  <li key={p.remId}>
                    <span className="front">{p.title}</span>
                    <span className="meta">
                      {p.attempted
                        ? `${p.firstTryRight} of ${p.attempted} right on the first try · ${p.questions} questions`
                        : `${p.questions} questions · not started`}
                    </span>
                    <span className="score">{p.attempted ? pct(p.firstTryRight / p.attempted) : '–'}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {tip.node}
      {practice && <PracticeDialog stat={stat} exam={exam} onClose={() => setPractice(false)} onBuilt={onChanged} />}
    </>
  );
}

// ---------- topics table ----------

type SortKey = 'strength' | 'change' | 'title';

function Topics({
  exam,
  before,
  at,
  onShow,
  onHide,
  onOpen,
}: {
  exam: ExamStat;
  before: Map<string, number | null>;
  at: number;
  onShow: (el: Element, c: ReactNode) => void;
  onHide: () => void;
  onOpen: (remId: string) => void;
}) {
  const [sort, setSort] = useState<SortKey>('strength');
  const [open, setOpen] = useState<string | null>(null);
  const delta = (t: TopicStat) => (t.strength === null ? null : t.strength - (before.get(t.remId) ?? 0));

  const rows = [...exam.topics]
    .filter((t) => t.cards.length)
    .sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title, undefined, { numeric: true });
      if (sort === 'change') return (delta(b) ?? 0) - (delta(a) ?? 0);
      return (a.strength ?? 0) - (b.strength ?? 0) || a.title.localeCompare(b.title, undefined, { numeric: true });
    });

  const Head = ({ k, children, r }: { k: SortKey; children: ReactNode; r?: boolean }) => (
    <th className={r ? 'r' : undefined} aria-sort={sort === k ? (k === 'change' ? 'descending' : 'ascending') : undefined}>
      <button onClick={() => setSort(k)} style={sort === k ? { color: 'var(--ink)' } : undefined}>
        {children}
        {sort === k && <Icon name="sort" />}
      </button>
    </th>
  );

  if (!rows.length) return <p className="note">No flashcards in this exam yet.</p>;

  return (
    <table className="topics">
      <thead>
        <tr>
          <Head k="title">Topic</Head>
          <th style={{ width: '22%' }}>Cards</th>
          <Head k="strength" r>
            Recall
          </Head>
          <Head k="change" r>
            3 days
          </Head>
          <th className="r">Due</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((t) => {
          const { num, name } = splitTopic(t.title);
          const d = delta(t);
          const started = t.counts.new < t.cards.length;
          const isOpen = open === t.remId;
          return [
            <tr
              key={t.remId}
              className="row"
              aria-expanded={isOpen}
              tabIndex={0}
              onClick={() => setOpen(isOpen ? null : t.remId)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(isOpen ? null : t.remId))}
            >
              <td style={{ maxWidth: 0, width: '46%' }}>
                <div className="t-name">
                  <span className="t-num">{num ?? ''}</span>
                  <span className="t-title" title={name}>
                    {name}
                  </span>
                </div>
              </td>
              <td>
                <StackBar t={t} onShow={onShow} onHide={onHide} />
              </td>
              <td className="r">{started ? <span className="strength">{pct(t.strength)}</span> : <span className="faint">not started</span>}</td>
              <td className="r">
                {d === null || !started ? (
                  <span className="delta flat">–</span>
                ) : Math.round(d * 100) === 0 ? (
                  <span className="delta flat">0</span>
                ) : (
                  <span className={`delta ${d > 0 ? 'up' : 'down'}`}>
                    <Icon name={d > 0 ? 'up' : 'down'} />
                    {Math.abs(Math.round(d * 100))}
                  </span>
                )}
              </td>
              <td className="r num">{dueNow(t.cards, at) || <span className="faint">0</span>}</td>
            </tr>,
            isOpen && (
              <tr key={`${t.remId}-cards`}>
                <td colSpan={5} className="cards-inline">
                  <button className="btn ghost" style={{ margin: '4px 0 6px' }} onClick={() => onOpen(t.remId)}>
                    <Icon name="external" />
                    Open in RemNote
                  </button>
                  <ul className="cardlist">
                    {cardsWorstFirst(t.cards).map((c) => (
                      <li key={c.cardId}>
                        <span className="status">
                          <StatusMark status={c.status} />
                          {STATUS_LABEL[c.status]}
                        </span>
                        <span className="front">
                          {c.front}
                          {c.reverse && <span className="faint"> (reverse)</span>}
                        </span>
                        <span className="meta">
                          {c.reviews ? `${pct(c.recall)} recall · missed ${c.lapses} of ${c.reviews}` : 'not reviewed'}
                          {c.nextDue !== null && c.reviews > 0 && ` · due ${c.nextDue <= at ? 'now' : new Date(c.nextDue).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ),
          ];
        })}
      </tbody>
    </table>
  );
}

// ---------- practice exam ----------

function PracticeDialog({ stat, exam, onClose, onBuilt }: { stat: CourseStat; exam: ExamStat; onClose: () => void; onBuilt: () => void }) {
  const plugin = usePlugin();
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  const build = async () => {
    setErr(null);
    const r = parseAnyPack(text);
    if (!r.ok) return setErr(r.errors.join('; '));
    if (r.kind !== 'practice') return setErr('That is a course, not a practice exam. Add courses from the Course Autopilot sidebar.');
    setBusy(true);
    try {
      const res = await buildPractice(plugin, { ...r.pack, course: stat.course, exam: exam.name }, () => {});
      setDone(`${res.title} is ready: ${res.questions} questions in your ${exam.name} folder. They show up in your queue like other cards.`);
      onBuilt();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="practice-dlg">
        <h2 id="practice-dlg">Practice exam for the {exam.name}</h2>
        <p className="muted" style={{ margin: 0 }}>
          Claude writes a mock exam weighted to your weakest topics. Each question becomes a card, and this page scores your first try.
        </p>
        <ol>
          <li>
            <CopyBtn primary label="Copy the prompt" text={() => practicePrompt(stat, exam)} /> then paste it into your Claude project for this class.
          </li>
          <li>Paste Claude’s reply here:</li>
        </ol>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder='{"schema":"course-autopilot/practice-v1", …}' spellCheck={false} />
        {err && <p className="err">{err}</p>}
        {done && <p className="ok">{done}</p>}
        <div className="actions" style={{ marginTop: 12 }}>
          <button className="btn ghost" onClick={onClose}>
            {done ? 'Close' : 'Cancel'}
          </button>
          {!done && (
            <button className="btn primary" disabled={!text.trim() || busy} onClick={build}>
              {busy ? 'Building…' : 'Build practice exam'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------- empty ----------

function Empty() {
  return (
    <section className="empty">
      <p className="eyebrow">No courses yet</p>
      <h1>Your study dashboard</h1>
      <p className="lede">Readiness for each exam, today’s plan, the topics that need work and the cards you keep missing, from your RemNote reviews.</p>
      <ol className="steps">
        <li>
          <span>
            Open <b>Course Autopilot</b> in the right sidebar with <b>Alt+Shift+C</b> (Option+Shift+C on a Mac).
          </span>
        </li>
        <li>
          <span>
            In <b>Add course</b>, copy the prompt into your Claude project and paste the reply back. The plugin builds the course.
          </span>
        </li>
        <li>
          <span>Review your cards as usual. This page fills in after your first session.</span>
        </li>
      </ol>
    </section>
  );
}
