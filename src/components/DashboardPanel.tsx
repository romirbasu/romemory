import { useEffect, useState } from 'react';
import { usePlugin } from '@remnote/plugin-sdk';
import { buildReport, pct, reportToText, scoreWord, weakCards, type CourseStat } from '../lib/analysis';
import { readTopicNotes } from '../lib/notes';
import { CLAUDE_URL, tutorPrompt } from '../lib/prompts';
import { DASHBOARD_URL, getSyncStatus, syncCourses, type SyncStatus } from '../lib/sync';
import { listCourses, saveExamDate, scanCourse, setFolderGeneral, writeProgressDoc, type CourseRef } from '../lib/tracker';
import { Button, CopyButton, LinkButton } from './ui';

/**
 * The sidebar's Dashboard tab: a summary of one course, exam dates, and the Claude hand-off.
 * The full dashboard is a website on the local server (http://localhost:8080/dashboard/).
 */

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(ms).toLocaleDateString();
};

export function DashboardPanel({ onAddCourse }: { onAddCourse: () => void }) {
  const plugin = usePlugin();
  const [courses, setCourses] = useState<CourseRef[] | null>(null);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [stat, setStat] = useState<CourseStat | null>(null);
  const [tutor, setTutor] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [sync, setSync] = useState<SyncStatus | null>(null);
  const course = courses?.find((c) => c.remId === courseId) ?? null;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const read = async (c: CourseRef) => {
    const s = await scanCourse(plugin, c);
    setStat(s);
    const soon = s.exams.find((e) => e.cards > 0) ?? s.exams[0] ?? null;
    const notes = await readTopicNotes(plugin, weakCards(s, 10).map(({ topic }) => topic.remId));
    setTutor(tutorPrompt(s, soon, notes));
  };

  const syncAll = async (cs: CourseRef[]) => {
    const items = [];
    for (const c of cs) items.push({ course: c, stat: await scanCourse(plugin, c) });
    setSync(await syncCourses(plugin, items));
  };

  useEffect(() => {
    getSyncStatus(plugin).then((s) => setSync(s ?? null));
    run('Reading your reviews…', async () => {
      const cs = await listCourses(plugin);
      setCourses(cs);
      if (!cs.length) return;
      setCourseId(cs[0].remId);
      await read(cs[0]);
      await syncAll(cs); // opening the sidebar brings the dashboard up to date
    });
  }, []);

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

  const exams = stat?.exams.filter((e) => e.cards > 0) ?? [];
  const reportText = stat ? reportToText(stat.course, buildReport(stat)) : '';

  return (
    <div>
      {courses && courses.length > 1 && (
        <select
          className="ca-select"
          style={{ width: '100%', marginBottom: 8 }}
          value={courseId ?? ''}
          onChange={(e) => {
            const c = courses.find((x) => x.remId === e.target.value) ?? null;
            setCourseId(e.target.value);
            if (c) run('Reading your reviews…', () => read(c));
          }}
        >
          {courses.map((c) => (
            <option key={c.remId} value={c.remId}>
              {c.name}
            </option>
          ))}
        </select>
      )}

      {exams.map((e) => (
        <div key={e.name} className="ca-card">
          <div className="ca-row" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <b>{e.name}</b>
            <span className="ca-muted">
              {e.general ? 'general knowledge' : e.date ? (e.daysLeft === 0 ? 'today' : `${e.daysLeft} days left`) : 'no date'}
            </span>
          </div>
          <div className="ca-row" style={{ alignItems: 'baseline', gap: 8, marginTop: 6 }}>
            <span className="ca-big">{pct(e.readiness)}</span>
            <span className="ca-muted">{scoreWord(e)}</span>
          </div>
          {e.examDayOnPlan !== null && e.examDayIfStop !== null && (
            <p className="ca-muted" style={{ margin: '4px 0 0' }}>
              Exam day: {pct(e.examDayIfStop)} if you stop, {pct(e.examDayOnPlan)} on the plan.
            </p>
          )}
          <p style={{ margin: '8px 0 0' }}>
            <b>Today:</b> {e.plan.total ? `${e.plan.total} cards, about ${e.plan.minutes} min` : 'nothing due'}
            {e.plan.topics[0] && <span className="ca-muted"> · start with {e.plan.topics[0].title}</span>}
          </p>
        </div>
      ))}
      {busy && <p className="ca-muted">{busy}</p>}

      <div className="ca-row" style={{ marginTop: 8 }}>
        <LinkButton href={DASHBOARD_URL} icon="chart" variant="primary">
          Open dashboard
        </LinkButton>
        <Button icon="refresh" disabled={!!busy || !courses?.length} onClick={() => courses && run('Syncing…', () => syncAll(courses))}>
          Sync now
        </Button>
      </div>
      <p className={sync && !sync.ok ? 'ca-err' : 'ca-muted'} style={{ margin: '4px 0 0' }}>
        {!sync
          ? 'The dashboard opens in your browser and updates after every review session.'
          : sync.ok
            ? `Dashboard updated ${ago(sync.at)}.`
            : `${sync.error} Start it with "npm run serve" in the course-autopilot folder.`}
      </p>

      {stat && stat.exams.length > 0 && course && (
        <>
          <h3>Exams</h3>
          {stat.exams.map((e) => (
            <div key={e.name} className="ca-row" style={{ justifyContent: 'space-between', margin: '4px 0' }}>
              <span style={{ flex: 1 }}>{e.name}</span>
              <select
                className="ca-select"
                value={e.general ? 'general' : 'exam'}
                title="General knowledge has no exam date: it shows retention and a steady daily pace"
                onChange={(ev) => {
                  const general = ev.target.value === 'general';
                  run('Saving…', async () => {
                    await setFolderGeneral(plugin, course, e.name, general);
                    setNote(general ? `${e.name} is general knowledge now: no exam date, a steady pace.` : `Set a date for the ${e.name} to pace it.`);
                    await read(course);
                  });
                }}
              >
                <option value="exam">Exam</option>
                <option value="general">General</option>
              </select>
              {!e.general && (
                <input
                  type="date"
                  className="ca-input"
                  value={e.date ?? ''}
                  onChange={(ev) => {
                    const d = ev.target.value || null;
                    run('Saving date…', async () => {
                      const ok = await saveExamDate(plugin, course, e.name, d);
                      setNote(ok ? 'Saved, and set in RemNote’s Exam Scheduler.' : 'Saved in Course Autopilot.');
                      await read(course);
                    });
                  }}
                />
              )}
            </div>
          ))}
          {note && <p className="ca-ok">{note}</p>}
        </>
      )}

      <h3>Claude</h3>
      <div className="ca-row">
        {stat && <CopyButton small text={tutor} label="Start a tutor session" toast="Copied. Paste it into your Claude project." />}
        <LinkButton href={CLAUDE_URL}>Open Claude</LinkButton>
      </div>
      <div className="ca-row" style={{ marginTop: 6 }}>
        {stat && <CopyButton small text={reportText} label="Copy for Claude" variant="secondary" toast="Copied. Paste it into your Claude chat." />}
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
              const rem = await plugin.rem.findOne(id);
              if (rem) await plugin.window.openRem(rem);
            })
          }
        >
          Update doc
        </Button>
      </div>
      <p className="ca-muted" style={{ marginTop: 6 }}>
        Your Study Progress doc updates by itself after every review session.
      </p>
      {error && <p className="ca-err">{error}</p>}
    </div>
  );
}
