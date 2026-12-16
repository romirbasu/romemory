import { useEffect, useState } from 'react';
import { usePlugin } from '@remnote/plugin-sdk';
import { buildReport, reportToText, type CourseStat } from '../lib/analysis';
import {
  dashboardPageUrl,
  getDashboardUrl,
  getSyncStatus,
  setDashboardUrl,
  syncCourses,
  syncPayload,
  type SyncStatus,
} from '../lib/dashboard';
import { listCourses, scanCourse, setExamDates, writeProgressDoc, type CourseRef } from '../lib/tracker';
import { Button, CopyButton, Icon, LinkButton } from './ui';

/**
 * The Dashboard tab. Stats live on the dashboard website now; RemNote only keeps what it needs:
 * exam dates (they shape the stats), the sync status, and the Claude hand-off.
 */

function ago(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(ms).toLocaleDateString();
}

const START_CMD = 'cd course-autopilot/dashboard && npm start';

export function DashboardPanel({ onAddCourse }: { onAddCourse: () => void }) {
  const plugin = usePlugin();
  const [courses, setCourses] = useState<CourseRef[] | null>(null);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [stat, setStat] = useState<CourseStat | null>(null);
  const [status, setStatus] = useState<SyncStatus | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [editUrl, setEditUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, tick] = useState(0);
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
      setStatus((await getSyncStatus(plugin)) ?? null);
    }
  };

  const syncAll = async (cs: CourseRef[]) => {
    const items = [];
    for (const c of cs) items.push({ course: c, stat: await scanCourse(plugin, c) });
    await syncCourses(plugin, items);
    return items;
  };

  useEffect(() => {
    getDashboardUrl(plugin).then(setUrl);
    run('Reading your reviews…', async () => {
      const cs = await listCourses(plugin);
      setCourses(cs);
      if (!cs.length) return;
      setCourseId(cs[0].remId);
      setStat(await scanCourse(plugin, cs[0]));
      // Opening the tab is a good moment to bring the dashboard up to date.
      await syncAll(cs);
    });
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (courses && !courses.length)
    return (
      <div className="ca-card" style={{ textAlign: 'center', padding: 20 }}>
        <p style={{ margin: '0 0 8px' }}>
          <b>No courses yet</b>
        </p>
        <p className="ca-muted" style={{ margin: '0 0 10px' }}>Bring a course in from your Claude project, then your progress shows up on the dashboard.</p>
        <Button icon="download" variant="primary" onClick={onAddCourse}>
          Add a course
        </Button>
      </div>
    );

  const reportText = stat ? reportToText(stat.course, buildReport(stat)) : '';
  const pageUrl = url ? dashboardPageUrl(url, courseId ?? undefined) : null;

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
            if (c) run('Reading your reviews…', async () => setStat(await scanCourse(plugin, c)));
          }}
        >
          {courses.map((c) => (
            <option key={c.remId} value={c.remId}>
              {c.name}
            </option>
          ))}
        </select>
      )}

      <div className="ca-card">
        <div className="ca-row" style={{ gap: 8, alignItems: 'flex-start' }}>
          <span className={status?.ok ? 'ca-ok' : status ? 'ca-err' : 'ca-muted'} style={{ display: 'inline-flex', width: 16, marginTop: 1 }}>
            <Icon name={status?.ok ? 'check' : 'chart'} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>
              {busy && busy.startsWith('Sync')
                ? 'Syncing…'
                : status?.ok
                  ? `Synced ${ago(status.at)}`
                  : status
                    ? 'Dashboard not reachable'
                    : 'Not synced yet'}
            </b>
            <p className="ca-muted" style={{ margin: '2px 0 0' }}>
              {status?.ok
                ? 'Your stats are on the dashboard. It updates after every review session.'
                : status
                  ? 'Start it on this computer, then press Sync now:'
                  : 'Your stats show on the dashboard website, which runs on this computer.'}
            </p>
            {status && !status.ok && (
              <div className="ca-row" style={{ marginTop: 6, gap: 6 }}>
                <code style={{ fontSize: 11, padding: '2px 6px', borderRadius: 4, background: 'var(--rn-clr-background-primary, #fff)' }}>{START_CMD}</code>
                <CopyButton small text={START_CMD} label="Copy" variant="secondary" />
              </div>
            )}
          </div>
        </div>
        <div className="ca-row" style={{ marginTop: 10 }}>
          {pageUrl && (
            <LinkButton href={pageUrl} variant="primary">
              Open dashboard
            </LinkButton>
          )}
          <Button
            icon="refresh"
            disabled={!!busy || !courses}
            onClick={() => run('Syncing…', async () => {
              if (!courses) return;
              const items = await syncAll(courses);
              const mine = items.find((i) => i.course.remId === courseId);
              if (mine) setStat(mine.stat);
            })}
          >
            Sync now
          </Button>
        </div>
      </div>

      {stat && stat.exams.length > 0 && (
        <>
          <h3>Exam dates</h3>
          {stat.exams.map((e) => (
            <div key={e.name} className="ca-row" style={{ justifyContent: 'space-between', margin: '4px 0' }}>
              <span>{e.name}</span>
              <span className="ca-row" style={{ gap: 6 }}>
                {e.daysLeft !== null && <span className="ca-muted">{e.daysLeft === 0 ? 'today' : `${e.daysLeft} days`}</span>}
                <input
                  type="date"
                  className="ca-input"
                  value={e.date ?? ''}
                  onChange={(ev) => {
                    const d = ev.target.value || null;
                    run('Saving date…', async () => {
                      if (!course || !courses) return;
                      await setExamDates(plugin, course.remId, { [e.name]: d });
                      const items = await syncAll(courses).catch(() => null);
                      setStat(items?.find((i) => i.course.remId === course.remId)?.stat ?? (await scanCourse(plugin, course)));
                    });
                  }}
                />
              </span>
            </div>
          ))}
        </>
      )}

      <h3>Claude</h3>
      <div className="ca-row">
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
        {stat && <CopyButton small text={reportText} label="Copy for Claude" variant="secondary" toast="Copied. Paste it into your Claude chat." />}
      </div>

      {busy && !busy.startsWith('Sync') && <p className="ca-muted">{busy}</p>}
      {error && <p className="ca-err">{error}</p>}

      <details style={{ marginTop: 14 }}>
        <summary className="ca-muted" style={{ cursor: 'pointer' }}>
          Sync not working?
        </summary>
        <p className="ca-muted" style={{ margin: '6px 0' }}>
          Copy this course's data, then on the dashboard choose <b>Paste data</b>.
        </p>
        {stat && course && (
          <CopyButton
            small
            variant="secondary"
            label="Copy data for the dashboard"
            text={JSON.stringify(syncPayload(course, stat, 'paste'))}
            toast="Copied. On the dashboard, choose Paste data."
          />
        )}
        <p className="ca-muted" style={{ margin: '10px 0 4px' }}>Dashboard address</p>
        <div className="ca-row" style={{ gap: 6 }}>
          <input
            className="ca-input"
            style={{ flex: 1 }}
            value={editUrl ?? url ?? ''}
            onChange={(e) => setEditUrl(e.target.value)}
          />
          <Button
            small
            disabled={editUrl === null}
            onClick={() =>
              run('Saving…', async () => {
                if (editUrl === null) return;
                await setDashboardUrl(plugin, editUrl);
                setUrl(await getDashboardUrl(plugin));
                setEditUrl(null);
              })
            }
          >
            Save
          </Button>
        </div>
      </details>
    </div>
  );
}
