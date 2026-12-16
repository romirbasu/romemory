import { useEffect, useMemo, useState } from 'react';
import type { CourseStat, ExamStat, TopicStat } from '@analysis';
import {
  ago,
  calendar,
  cardsWorstFirst,

  dueNow,
  examDateLong,
  examSeries,
  pct,
  splitTopic,
  startOfDay,
  STATUS_LABEL,
  streak,
  topicStrengthsAgo,
  weakCards,
} from './lib/derive';
import { Heatmap, ReadinessChart, StackBar, StatusLegend, useHoverTip, useNow } from './components/charts';
import { Icon, Logo, StatusMark } from './components/icons';

type CourseSummary = { id: string; name: string; lastSyncAt: number };
type CourseRecord = CourseSummary & { stat: CourseStat };

const getJSON = async <T,>(url: string): Promise<T> => {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

const routeId = () => {
  const m = location.hash.match(/^#\/course\/(.+)$/);
  return m ? decodeURIComponent(m[1]) : null;
};

// ---------- app shell ----------

export function App() {
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [offline, setOffline] = useState(false);
  const [record, setRecord] = useState<CourseRecord | null>(null);
  const [wanted, setWanted] = useState<string | null>(routeId());
  const [paste, setPaste] = useState(false);
  const now = useNow();

  useEffect(() => {
    const onHash = () => setWanted(routeId());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  // The plugin pushes after each review session; poll so this page follows without a reload.
  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const list = await getJSON<CourseSummary[]>('/api/courses');
        if (stop) return;
        setOffline(false);
        setCourses((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      } catch {
        if (!stop) setOffline(true);
      }
    };
    load();
    const t = setInterval(load, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  const activeId = wanted && courses?.some((c) => c.id === wanted) ? wanted : (courses?.[0]?.id ?? null);
  const activeSync = courses?.find((c) => c.id === activeId)?.lastSyncAt;

  useEffect(() => {
    if (!activeId) return setRecord(null);
    getJSON<CourseRecord>(`/api/courses/${encodeURIComponent(activeId)}`)
      .then(setRecord)
      .catch(() => setRecord(null));
  }, [activeId, activeSync]);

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
            <select className="select" value={activeId ?? ''} onChange={(e) => (location.hash = `#/course/${encodeURIComponent(e.target.value)}`)} aria-label="Course">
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
          {offline && <span className="sync">Server stopped. Run npm start in dashboard/</span>}
          <button className="btn ghost" onClick={() => setPaste(true)}>
            <Icon name="paste" />
            Paste data
          </button>
        </div>
      </header>

      <main className="wrap">
        {courses === null && !offline ? null : record ? (
          <Course key={record.id} stat={record.stat} />
        ) : courses && courses.length === 0 ? (
          <Empty onPaste={() => setPaste(true)} />
        ) : offline ? (
          <Empty onPaste={() => setPaste(true)} offline />
        ) : null}
        <footer className="foot">
          <Icon name="lock" />
          Runs on this computer only. Your review data is saved in dashboard/data and is never uploaded.
        </footer>
      </main>

      {paste && (
        <PasteDialog
          onClose={() => setPaste(false)}
          onDone={(id) => {
            setPaste(false);
            location.hash = `#/course/${encodeURIComponent(id)}`;
            getJSON<CourseSummary[]>('/api/courses').then(setCourses);
          }}
        />
      )}
    </>
  );
}

// ---------- one course ----------

function Course({ stat }: { stat: CourseStat }) {
  const exams = stat.exams.filter((e) => e.cards > 0).length ? stat.exams.filter((e) => e.cards > 0) : stat.exams;
  const soonest = [...exams].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))[0];
  const [examName, setExamName] = useState(soonest?.name ?? null);
  const exam = exams.find((e) => e.name === examName) ?? soonest;
  const tip = useHoverTip();

  const series = useMemo(() => (exam ? examSeries(stat, exam.name) : []), [stat, exam?.name]);
  const examDay = exam?.date ? startOfDay(new Date(`${exam.date}T12:00:00`).getTime()) : null;
  const before = useMemo(() => topicStrengthsAgo(stat, 3), [stat]);
  const cal = useMemo(() => calendar(stat), [stat]);
  const days = useMemo(() => streak(stat), [stat]);
  const missed = useMemo(() => weakCards(stat, 8).filter(({ topic }) => !exam || topic.folder === exam.name), [stat, exam?.name]);

  if (!exam) return <Empty onPaste={() => {}} />;

  // Change since the start of the chart, so the headline matches the line.
  const firstReal = series.find((p) => !p.future && p.readiness !== null);
  const change = firstReal && exam.readiness !== null && firstReal.day < startOfDay(stat.generatedAt) ? exam.readiness - (firstReal.readiness ?? 0) : null;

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
          {exam.date ? (
            <>
              <span>{examDateLong(exam.date)}</span>
              <span className="sep" />
              <span>{exam.daysLeft === 0 ? 'Today' : exam.daysLeft === 1 ? 'Tomorrow' : `${exam.daysLeft} days left`}</span>
            </>
          ) : (
            <span className="faint">No date yet. Set it in RemNote, in the Course Autopilot Dashboard tab.</span>
          )}
        </div>
      </section>

      <div className="grid">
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
          <div className="meter-ticks" aria-hidden="true">
            <span>0</span>
            <span>50</span>
            <span>100</span>
          </div>
          <p className="note" style={{ marginTop: 14 }}>
            An estimate from your flashcard reviews, not a grade.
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
          <Topics exam={exam} before={before} at={stat.generatedAt} onShow={tip.show} onHide={tip.hide} />
        </section>

        <div className="col-4 stack">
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
        </div>
      </div>
      {tip.node}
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
  onShow: (el: Element, c: React.ReactNode) => void;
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

  const Head = ({ k, children, r }: { k: SortKey; children: React.ReactNode; r?: boolean }) => (
    <th className={r ? 'r' : undefined} aria-sort={sort === k ? (k === 'title' ? 'ascending' : k === 'strength' ? 'ascending' : 'descending') : undefined}>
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
            Strength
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
                          {c.reviews ? `missed ${c.lapses} of ${c.reviews}` : 'not reviewed'}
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

// ---------- empty state + paste ----------

function Empty({ onPaste, offline }: { onPaste: () => void; offline?: boolean }) {
  return (
    <section className="empty">
      <p className="eyebrow">{offline ? 'The dashboard server is stopped' : 'Nothing synced yet'}</p>
      <h1>Your study dashboard</h1>
      <p className="lede">Readiness for each exam, the topics that need work, and the cards you keep missing, from your RemNote reviews.</p>
      <ol className="steps">
        <li>
          <span>
            Keep the dashboard running on this computer: <code className="cmd">cd course-autopilot/dashboard && npm start</code>
          </span>
        </li>
        <li>
          <span>
            In RemNote, open <b>Course Autopilot</b> and go to the <b>Dashboard</b> tab. It syncs when you open it, and again after every review session.
          </span>
        </li>
        <li>
          <span>This page updates by itself within a few seconds.</span>
        </li>
      </ol>
      <button className="btn" onClick={onPaste}>
        <Icon name="paste" />
        Sync not working? Paste data instead
      </button>
    </section>
  );
}

function PasteDialog({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setErr(null);
    let body: { courseId?: string };
    try {
      body = JSON.parse(text.trim());
    } catch {
      return setErr('That is not the copied data. In RemNote, use "Copy data for the dashboard", then paste here.');
    }
    setBusy(true);
    try {
      const r = await fetch('/api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.errors?.join('; ') ?? `HTTP ${r.status}`);
      onDone(data.courseId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="paste-h">
        <h2 id="paste-h">Paste data from RemNote</h2>
        <p className="muted" style={{ margin: 0 }}>
          In RemNote: Course Autopilot, Dashboard tab, <b>Sync not working?</b>, then <b>Copy data for the dashboard</b>.
        </p>
        <textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder='{"schema":"course-autopilot/sync-v1", …}' spellCheck={false} />
        {err && <p className="err">{err}</p>}
        <div className="actions" style={{ marginTop: err ? 12 : 0 }}>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={!text.trim() || busy} onClick={submit}>
            {busy ? 'Importing…' : 'Import'}
          </button>
        </div>
      </div>
    </div>
  );
}

