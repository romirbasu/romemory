import { useEffect, useState } from 'react';
import { usePlugin } from '@remnote/plugin-sdk';
import { buildReport, reportToText, weakCards, type CourseStat, type ExamStat, type TopicStat } from '../lib/analysis';
import { listCourses, scanCourse, setExamDates, writeProgressDoc, type CourseRef } from '../lib/tracker';
import { Button, CopyButton } from './ui';
const COLORS = { solid: '#3a9d5d', shaky: '#d9a43a', weak: '#d0574b', new: '#9aa0a680' } as const;
const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`);

function StackBar({ t }: { t: TopicStat }) {
  const n = t.cards.length || 1;
  return (
    <div style={{ display: 'flex', height: 6, borderRadius: 3, overflow: 'hidden', width: '100%' }}>
      {(['solid', 'shaky', 'weak', 'new'] as const).map((k) => (
        <div key={k} style={{ width: `${(t.counts[k] / n) * 100}%`, background: COLORS[k] }} />
      ))}
    </div>
  );
}

function ExamCard({ exam, onDate }: { exam: ExamStat; onDate: (d: string | null) => void }) {
  return (
    <div className="ca-card">
      <div className="ca-row" style={{ justifyContent: 'space-between' }}>
        <b>{exam.name}</b>
        <span className="ca-row" style={{ gap: 6 }}>
          <input type="date" className="ca-input" value={exam.date ?? ''} onChange={(e) => onDate(e.target.value || null)} />
          {exam.daysLeft !== null && <span className="ca-muted">{exam.daysLeft === 0 ? 'today' : `${exam.daysLeft} days left`}</span>}
        </span>
      </div>
      {!exam.date && <p className="ca-muted" style={{ margin: '4px 0 0' }}>Set the exam date to see what's left to do before it.</p>}
      <div className="ca-row" style={{ alignItems: 'baseline', gap: 8, marginTop: 8 }}>
        <span className="ca-big">{pct(exam.readiness)}</span>
        <span className="ca-muted">ready · an estimate from your reviews</span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: 'var(--rn-clr-background-primary, #e9ecef)', marginTop: 8, overflow: 'hidden' }}>
        <div style={{ width: `${Math.round((exam.readiness ?? 0) * 100)}%`, height: '100%', background: COLORS.solid }} />
      </div>
      <p className="ca-muted" style={{ margin: '6px 0 0' }}>
        Reviewed {exam.reviewedCards} of {exam.cards} cards · {exam.dueNow} due now
        {exam.dueBeforeExam !== null && <> · {exam.dueBeforeExam} to do before the exam</>}
      </p>
    </div>
  );
}

export function Tracker({ onAddCourse }: { onAddCourse: () => void }) {
  const plugin = usePlugin();
  const [courses, setCourses] = useState<CourseRef[] | null>(null);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [stat, setStat] = useState<CourseStat | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const course = courses?.find((c) => c.remId === courseId) ?? null;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(null);
    }
  };

  const refresh = (c: CourseRef | null = course) =>
    run('Reading your reviews…', async () => {
      if (c) setStat(await scanCourse(plugin, c));
    });

  useEffect(() => {
    run('Finding courses…', async () => {
      const cs = await listCourses(plugin);
      setCourses(cs);
      if (cs.length) {
        setCourseId(cs[0].remId);
        setStat(await scanCourse(plugin, cs[0]));
      }
    });
  }, []);

  const open = async (remId: string) => {
    const rem = await plugin.rem.findOne(remId);
    if (rem) await plugin.window.openRem(rem);
  };

  const reportText = stat ? reportToText(stat.course, buildReport(stat)) : '';

  if (courses && !courses.length)
    return (
      <div className="ca-card" style={{ textAlign: 'center', padding: 20 }}>
        <p style={{ margin: '0 0 8px' }}>
          <b>No courses yet</b>
        </p>
        <p className="ca-muted" style={{ margin: '0 0 10px' }}>Bring a course in from your Claude project, then your progress shows up here.</p>
        <Button icon="download" variant="primary" onClick={onAddCourse}>
          Add a course
        </Button>
      </div>
    );

  const topicsWeakFirst = stat
    ? [...stat.topics].filter((t) => t.cards.length).sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0) || a.title.localeCompare(b.title))
    : [];
  const missed = stat ? weakCards(stat, 12) : [];
  const maxDay = stat ? Math.max(1, ...stat.activity.last7.map((d) => d.reviews)) : 1;

  return (
    <div>
      <div className="ca-row">
        {courses && courses.length > 1 && (
          <select
            className="ca-select"
            value={courseId ?? ''}
            onChange={(e) => {
              const c = courses.find((x) => x.remId === e.target.value) ?? null;
              setCourseId(e.target.value);
              refresh(c);
            }}
          >
            {courses.map((c) => (
              <option key={c.remId} value={c.remId}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        <Button icon="refresh" small disabled={!!busy} onClick={() => refresh()} title="Refresh: re-read your reviews" />
        <Button
          icon="doc"
          small
          disabled={!!busy || !stat || !course}
          title="Rewrite the Study Progress doc that Claude reads"
          onClick={() =>
            run('Writing Study Progress…', async () => {
              if (!stat || !course) return;
              const id = await writeProgressDoc(plugin, course, stat);
              await plugin.app.toast('Study Progress updated. Claude can read it now.');
              await open(id);
            })
          }
        >
          Update doc
        </Button>
        {stat && <CopyButton small text={reportText} label="Copy for Claude" variant="secondary" toast="Copied. Paste it into your Claude chat." />}
      </div>
      {busy && <p className="ca-muted">{busy}</p>}
      {error && <p className="ca-err">{error}</p>}

      {stat && (
        <>
          <h2>{stat.course}</h2>
          {stat.exams.map((e) => (
            <ExamCard
              key={e.name}
              exam={e}
              onDate={(d) =>
                run('Saving date…', async () => {
                  if (!course) return;
                  await setExamDates(plugin, course.remId, { [e.name]: d });
                  setStat(await scanCourse(plugin, course));
                })
              }
            />
          ))}

          <h3>Activity</h3>
          <p className="ca-muted" style={{ margin: 0 }}>
            Today: {stat.activity.today.reviews} reviews ({stat.activity.today.right} right, {stat.activity.today.wrong} wrong) · last 7 days:{' '}
            {stat.activity.week}
          </p>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 40, marginTop: 4 }}>
            {stat.activity.last7.map((d) => (
              <div key={d.day} title={`${d.day}: ${d.reviews}`} style={{ flex: 1, textAlign: 'center' }}>
                <div style={{ height: Math.max(2, (d.reviews / maxDay) * 30), background: COLORS.solid, borderRadius: 2 }} />
                <div style={{ fontSize: 9, opacity: 0.6 }}>{d.day.slice(8)}</div>
              </div>
            ))}
          </div>

          <h3>Topics, weakest first</h3>
          <p className="ca-muted" style={{ margin: '0 0 4px' }}>
            <span style={{ color: COLORS.solid }}>■</span> solid <span style={{ color: COLORS.shaky }}>■</span> shaky{' '}
            <span style={{ color: COLORS.weak }}>■</span> weak <span style={{ color: COLORS.new }}>■</span> not reviewed
          </p>
          {topicsWeakFirst.map((t) => (
            <div key={t.remId} className="ca-link" onClick={() => open(t.remId)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</span>
                <span className="ca-muted" style={{ marginLeft: 8, whiteSpace: 'nowrap' }}>{t.counts.new === t.cards.length ? 'not started' : pct(t.strength)}</span>
              </div>
              <StackBar t={t} />
            </div>
          ))}

          <h3>Cards you keep missing</h3>
          {missed.length === 0 && <p className="ca-muted">None yet. Do a review session, then press Refresh.</p>}
          {missed.map(({ topic, card }) => (
            <div key={card.cardId} className="ca-link" style={{ fontSize: 12 }} onClick={() => open(card.remId)}>
              <span style={{ color: card.status === 'weak' ? COLORS.weak : COLORS.shaky }}>●</span> {card.front}
              <span className="ca-muted">
                {' '}
                · {topic.title.split(' ')[0]} · missed {card.lapses}/{card.reviews}
              </span>
            </div>
          ))}

          <div style={{ marginTop: 12 }}>
            <Button icon="doc" variant="ghost" small onClick={() => setShowReport(!showReport)}>
              {showReport ? 'Hide' : 'Show'} what Claude sees
            </Button>
          </div>
          {showReport && <textarea readOnly className="ca-textarea" style={{ height: 180 }} value={reportText} />}
        </>
      )}
    </div>
  );
}
