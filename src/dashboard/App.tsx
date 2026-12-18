import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CardStat, CourseStat, ExamStat, TopicStat } from '../lib/analysis';
import { CLAUDE_URL, practicePrompt, rewritePrompt, tutorPrompt, type TopicNotes } from '../lib/prompts';
import { engine, loadEngine, NEW_PER_DAY_NO_DATE } from '../lib/engine';

/**
 * The study dashboard website (http://localhost:8080/dashboard/). The plugin sends each course's
 * stats to the local server after every review session (src/lib/sync.ts); this page reads them.
 * No RemNote SDK here: it's a normal web page.
 */

type CourseSummary = { id: string; name: string; lastSyncAt: number };
type CourseRecord = CourseSummary & { stat: CourseStat; notes: Record<string, TopicNotes> };

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const routeId = () => {
  const m = location.hash.match(/^#\/course\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
};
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

/** Follow the system's light/dark setting. */
function useTheme() {
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => (document.documentElement.dataset.theme = mq.matches ? 'dark' : 'light');
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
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
  useTheme();
  const now = useNow();
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [records, setRecords] = useState<Record<string, CourseRecord>>({});
  const [wanted, setWanted] = useState<string | null>(routeId());
  const [engineName, setEngineName] = useState(engine().name);

  useEffect(() => {
    loadEngine('/engine/autopilot_engine.mjs').then((e) => setEngineName(e.name));
    const onHash = () => setWanted(routeId());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  // The plugin pushes after each review session; poll so this page follows without a reload.
  useEffect(() => {
    let stop = false;
    const poll = async () => {
      try {
        const list = await getJSON<CourseSummary[]>('/api/courses');
        if (stop) return;
        setOffline(false);
        setCourses((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      } catch {
        if (!stop) setOffline(true);
      }
    };
    poll();
    const t = setInterval(poll, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  // Fetch any course whose sync is newer than what this page has.
  useEffect(() => {
    for (const c of courses ?? []) {
      if (records[c.id]?.lastSyncAt === c.lastSyncAt) continue;
      getJSON<CourseRecord>(`/api/courses/${encodeURIComponent(c.id)}`)
        .then((r) => setRecords((rs) => ({ ...rs, [r.id]: r })))
        .catch(() => {});
    }
  }, [courses]);

  const active = wanted && courses?.some((c) => c.id === wanted) ? wanted : courses && courses.length > 1 ? ALL : (courses?.[0]?.id ?? null);
  const record = active && active !== ALL ? records[active] : null;
  const go = (id: string) => (location.hash = id === ALL ? '#/' : `#/course/${encodeURIComponent(id)}`);

  return (
    <>
      <header className="topbar">
        <div className="wrap">
          <a className="wordmark" href="#/">
            <Logo />
            Course Autopilot
          </a>
          <div className="spacer" />
          {courses && courses.length > 1 && (
            <select className="select" value={active ?? ''} onChange={(e) => go(e.target.value)} aria-label="Course">
              <option value={ALL}>All courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          {record && (
            <span className="sync" title={new Date(record.lastSyncAt).toLocaleString()}>
              <span className={`dot ${now - record.lastSyncAt > 6 * 3600_000 ? 'stale' : ''}`} />
              Synced from RemNote {ago(record.lastSyncAt, now)}
            </span>
          )}
          {offline && <span className="sync">The local server stopped. Run “npm run serve”.</span>}
        </div>
      </header>

      <main className="wrap">
        {courses === null && !offline ? (
          <p className="loading">Loading…</p>
        ) : !courses?.length ? (
          <Empty offline={offline} />
        ) : active === ALL ? (
          <AllCourses courses={courses} records={records} onOpen={go} />
        ) : record ? (
          <Course key={record.id} stat={record.stat} notes={record.notes} />
        ) : (
          <p className="loading">Loading…</p>
        )}
        <footer className="foot">
          <Icon name="lock" />
          Runs on this computer only, worked out by the {engineName} engine. Your data stays in RemNote and in the course-autopilot/data folder.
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

function AllCourses({ courses, records, onOpen }: { courses: CourseSummary[]; records: Record<string, CourseRecord>; onOpen: (id: string) => void }) {
  return (
    <>
      <section className="head">
        <p className="eyebrow">Study dashboard</p>
        <h1 className="title">All courses</h1>
      </section>
      <div className="courses">
        {courses.map((c) => {
          const s = records[c.id]?.stat;
          const e = s ? nextExam(s) : null;
          const todo = s ? s.exams.reduce((n, x) => n + x.plan.total, 0) : null;
          return (
            <button key={c.id} className="card course-card" onClick={() => onOpen(c.id)}>
              <h3>{c.name}</h3>
              <p className="note">
                {e
                  ? `${e.name}${e.general ? ' · general knowledge' : e.date ? ` · ${examDateLong(e.date)} · ${e.daysLeft === 0 ? 'today' : `${e.daysLeft} days left`}` : ' · no date yet'}`
                  : s
                    ? 'No topics yet'
                    : 'Reading…'}
              </p>
              <div className="ready">
                {e?.readiness === null || !e ? '–' : Math.round(e.readiness * 100)}
                {e?.readiness != null && <small>%</small>}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                {e?.general ? 'Retention' : 'Readiness'}
                {e?.examDayOnPlan != null ? ` · ${pct(e.examDayOnPlan)} on exam day if you keep to the plan` : ''}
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

function Course({ stat, notes }: { stat: CourseStat; notes: Record<string, TopicNotes> }) {
  const exams = stat.exams.filter((e) => e.cards > 0).length ? stat.exams.filter((e) => e.cards > 0) : stat.exams;
  const soonest = nextExam(stat);
  const [examName, setExamName] = useState(soonest?.name ?? null);
  const exam = exams.find((e) => e.name === examName) ?? soonest;
  const tip = useHoverTip();
  const [practice, setPractice] = useState(false);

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

  const noteMap = new Map(Object.entries(notes ?? {}));
  const tutorText = () => tutorPrompt(stat, exam, noteMap);
  const rewriteText = (topic: TopicStat, card: CardStat) => rewritePrompt(stat.course, topic, card, noteMap.get(topic.remId));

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
          {exam.general && <span className="faint">General knowledge · no exam, paced to keep it in memory</span>}
          {exam.date && (
            <>
              <span>{examDateLong(exam.date)}</span>
              <span className="sep" />
              <span>{exam.daysLeft === 0 ? 'Today' : exam.daysLeft === 1 ? 'Tomorrow' : `${exam.daysLeft} days left`}</span>
            </>
          )}
          {!exam.date && !exam.general && (
            <span className="faint">No date yet. Set it in RemNote, in the Course Autopilot sidebar, or mark it General.</span>
          )}
        </div>
      </section>

      <div className="grid">
        <section className="card col-12" aria-labelledby="today-h">
          <div className="card-head">
            <h2 className="label" id="today-h">
              Today
            </h2>
            <p className="note">
              {exam.general
                ? `A steady pace: the reviews due, plus up to ${NEW_PER_DAY_NO_DATE} new cards a day`
                : exam.daysLeft !== null
                  ? `Paced so every card is seen before the ${exam.name}`
                  : 'Set an exam date to pace this'}
            </p>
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
                  <span key={t.remId} className="chip">
                    <span>{t.title}</span>
                    <em>{t.due + t.fresh}</em>
                  </span>
                ))
              ) : (
                <span className="note">Nothing due. A good day to try a practice {exam.general ? 'quiz' : 'exam'}.</span>
              )}
            </div>
            <div className="actions-col">
              <CopyBtn primary label="Start a tutor session" text={tutorText} onCopied={() => window.open(CLAUDE_URL, '_blank')} />
              <button className="btn" onClick={() => setPractice(true)}>
                <Icon name="paste" />
                {exam.general ? 'Practice quiz' : 'Practice exam'}
              </button>
            </div>
          </div>
        </section>

        <section className="card col-4" aria-labelledby="ready-h">
          <div className="card-head">
            <h2 className="label" id="ready-h">
              {exam.general ? 'Retention' : 'Readiness'}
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
            {exam.general
              ? 'The share of these cards you’d likely remember right now, estimated from your answers.'
              : 'The share of this exam’s cards you’d likely remember, estimated from your answers. Not a grade.'}
          </p>
          <dl className="facts">
            <dt>Cards reviewed</dt>
            <dd>
              {exam.reviewedCards} <small>of {exam.cards}</small>
            </dd>
            <dt>Due now</dt>
            <dd>{exam.dueNow}</dd>
            {!exam.general && (
              <>
                <dt>To do before the {exam.name}</dt>
                <dd>{exam.dueBeforeExam ?? <small>set a date</small>}</dd>
              </>
            )}
          </dl>
        </section>

        <section className="card col-8" aria-labelledby="trend-h">
          <div className="card-head">
            <h2 className="label" id="trend-h">
              {exam.general ? 'Retention' : 'Readiness'} over time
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
          <Topics exam={exam} before={before} at={stat.generatedAt} onShow={tip.show} onHide={tip.hide} />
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
                  {exam.general ? 'Practice quizzes' : 'Practice exams'}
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
      {practice && <PracticeDialog stat={stat} exam={exam} onClose={() => setPractice(false)} />}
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
}: {
  exam: ExamStat;
  before: Map<string, number | null>;
  at: number;
  onShow: (el: Element, c: ReactNode) => void;
  onHide: () => void;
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

  if (!rows.length) return <p className="note">No flashcards here yet.</p>;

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

function PracticeDialog({ stat, exam, onClose }: { stat: CourseStat; exam: ExamStat; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="practice-dlg">
        <h2 id="practice-dlg">{exam.general ? `Practice quiz for ${stat.course}` : `Practice exam for the ${exam.name}`}</h2>
        <p className="muted" style={{ margin: 0 }}>
          Claude writes a {exam.general ? 'quiz' : 'mock exam'} weighted to your weakest topics. Each question becomes a card in RemNote, and this page scores your first try.
        </p>
        <ol>
          <li>
            <CopyBtn primary label="Copy the prompt" text={() => practicePrompt(stat, exam)} /> then paste it into your Claude project {exam.general ? 'or chat about it' : 'for this class'}.
          </li>
          <li>
            In RemNote, open <b>Course Autopilot</b> (Alt+Shift+C), go to <b>Add course</b>, paste Claude’s reply in step 3 and press <b>Review and build</b>.
          </li>
        </ol>
        <div className="actions" style={{ marginTop: 16 }}>
          <button className="btn ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- empty ----------

function Empty({ offline }: { offline?: boolean }) {
  return (
    <section className="empty">
      <p className="eyebrow">{offline ? 'The local server is stopped' : 'Nothing synced yet'}</p>
      <h1>Your study dashboard</h1>
      <p className="lede">Readiness for each exam (or retention, for general knowledge), today’s plan, the topics that need work and the cards you keep missing, from your RemNote reviews.</p>
      <ol className="steps">
        <li>
          <span>
            Keep the local server running: <code className="cmd">npm run serve</code> in the course-autopilot folder (or install the startup script).
          </span>
        </li>
        <li>
          <span>
            In RemNote, open <b>Course Autopilot</b> with <b>Alt+Shift+C</b>. It sends your stats when it opens, and again after every review session.
          </span>
        </li>
        <li>
          <span>This page updates by itself within a few seconds.</span>
        </li>
      </ol>
    </section>
  );
}
