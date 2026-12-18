import { useEffect, useState } from 'react';
import { renderWidget, usePlugin } from '@remnote/plugin-sdk';
import { CoursePackSchema, parseAnyPack, type CoursePack, type PracticePack, type Topic } from '../lib/coursePack';
import { INBOX_DOC_NAME, markBuilt, scanInbox, type InboxScan } from '../lib/inbox';
import { buildCourse, buildPractice, type BuildReport } from '../lib/build';
import { listCourses } from '../lib/tracker';
import { loadEngine } from '../lib/engine';
import { CLAUDE_URL, MCP_HELP_URL, exportPrompt, projectInstructions } from '../lib/prompts';
import { DashboardPanel } from '../components/DashboardPanel';
import { Button, CopyButton, Icon, LinkButton, Styles, type IconName } from '../components/ui';
import '../style.css';

type Tab = 'tracker' | 'add' | 'claude';

function Errors({ errors }: { errors: string[] }) {
  if (!errors.length) return null;
  return (
    <ul className="ca-err" style={{ paddingLeft: 16, listStyle: 'disc' }}>
      {errors.map((e) => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  );
}

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children: React.ReactNode }) {
  return (
    <div className="ca-step">
      <div className={`ca-step-num ${done ? 'done' : ''}`}>{done ? <Icon name="check" /> : n}</div>
      <div className="ca-step-body">
        <div className="ca-step-title">{title}</div>
        {children}
      </div>
    </div>
  );
}

// ---------- Review and build ----------

function Review({
  initial,
  sourceRemId,
  onBack,
  onDone,
}: {
  initial: CoursePack;
  sourceRemId: string | null;
  onBack: () => void;
  onDone: () => void;
}) {
  const plugin = usePlugin();
  const [draft, setDraft] = useState<CoursePack>(initial);
  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState<string[]>([]);
  const [report, setReport] = useState<BuildReport | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const setTopic = (i: number, patch: Partial<Topic>) =>
    setDraft((d) => ({ ...d, topics: d.topics.map((t, j) => (j === i ? { ...t, ...patch } : t)) }));
  const setExam = (i: number, patch: Partial<CoursePack['exams'][number]>) =>
    setDraft((d) => ({ ...d, exams: d.exams.map((e, j) => (j === i ? { ...e, ...patch } : e)) }));
  const toggleMembership = (examIdx: number, topicId: string) =>
    setExam(examIdx, {
      topic_ids: draft.exams[examIdx].topic_ids.includes(topicId)
        ? draft.exams[examIdx].topic_ids.filter((id) => id !== topicId)
        : [...draft.exams[examIdx].topic_ids, topicId],
    });

  const build = async () => {
    const res = CoursePackSchema.safeParse(draft);
    if (!res.success) {
      setErrors(res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
      return;
    }
    setBuilding(true);
    setErrors([]);
    setProgress([]);
    try {
      const r = await buildCourse(plugin, res.data, (line) => setProgress((p) => [...p, line]));
      if (sourceRemId) await markBuilt(plugin, sourceRemId);
      setReport(r);
      await plugin.app.toast(`Built ${res.data.course}: ${r.topicsCreated} new topics, ${r.cardsAdded} cards`);
      const courseRem = await plugin.rem.findOne(r.courseRemId);
      if (courseRem) await plugin.window.openRem(courseRem);
    } catch (e) {
      setErrors([`Build stopped: ${String(e)}. It's safe to press Build again; finished parts are skipped.`]);
    } finally {
      setBuilding(false);
    }
  };

  const cards = draft.topics.reduce((n, t) => n + t.flashcards.length, 0);
  return (
    <div>
      <Button icon="back" variant="ghost" small onClick={onBack}>
        Back
      </Button>
      <h2>{draft.course}</h2>
      <p className="ca-muted">
        {draft.topics.length} topics · {cards} flashcards ·{' '}
        {draft.exams.length ? `${draft.exams.length} exam${draft.exams.length === 1 ? '' : 's'}` : 'general knowledge, no exam'}
        {draft.term ? ` · ${draft.term}` : ''}
      </p>

      {report ? (
        <div className="ca-card">
          <div className="ca-row" style={{ gap: 8 }}>
            <span className="ca-ok" style={{ display: 'inline-flex', width: 16 }}>
              <Icon name="check" />
            </span>
            <b>Built in {(report.ms / 1000).toFixed(1)} s</b>
          </div>
          <p className="ca-muted" style={{ margin: '4px 0 8px' }}>
            {report.topicsCreated} new topics, {report.topicsUpdated} updated, {report.cardsAdded} flashcards added to your queue.
            {report.examFolders.some((f) => f.inScheduler) && ' Exam dates are set in RemNote’s Exam Scheduler too.'}
            {report.examFolders.some((f) => f.date && !f.inScheduler) && ' Exam dates are saved in the Dashboard tab.'}
          </p>
          <div className="ca-row">
            <Button icon="chart" variant="primary" onClick={onDone}>
              Open Dashboard tab
            </Button>
            <Button icon="back" onClick={onBack}>
              Add another part
            </Button>
          </div>
        </div>
      ) : (
        <>
          {draft.exams.length > 0 && <h3>Exams</h3>}
          {!draft.exams.length && (
            <p className="ca-muted">No exam: the topics go in a “Topics” folder, paced to keep them in memory instead of counting down to a date.</p>
          )}
          {draft.exams.map((e, i) => (
            <div key={i} className="ca-row" style={{ margin: '4px 0' }}>
              <input className="ca-input" style={{ flex: 1 }} value={e.name} onChange={(ev) => setExam(i, { name: ev.target.value })} />
              <input
                type="date"
                className="ca-input"
                value={e.date ?? ''}
                onChange={(ev) => setExam(i, { date: ev.target.value || null })}
              />
            </div>
          ))}

          <h3>Topics</h3>
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <tbody>
              {draft.topics.map((t, i) => (
                <tr key={t.id}>
                  <td className="ca-muted" style={{ paddingRight: 6, whiteSpace: 'nowrap' }}>
                    {t.id}
                  </td>
                  <td style={{ width: '100%', padding: '2px 0' }}>
                    <input className="ca-input" style={{ width: '100%' }} value={t.title} onChange={(ev) => setTopic(i, { title: ev.target.value })} />
                  </td>
                  <td className="ca-muted" style={{ padding: '0 6px', whiteSpace: 'nowrap' }}>
                    {t.flashcards.length} card{t.flashcards.length === 1 ? '' : 's'}{t.starter ? ' · starter' : ''}
                  </td>
                  {draft.exams.length > 1 &&
                    draft.exams.map((e, ei) => (
                      <td key={e.name} title={e.name}>
                        <input type="checkbox" checked={e.topic_ids.includes(t.id)} onChange={() => toggleMembership(ei, t.id)} />
                      </td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>

          <div className="ca-row" style={{ marginTop: 12 }}>
            <Button icon="sparkles" variant="primary" block disabled={building} onClick={build}>
              {building ? `Building… ${progress.length}/${draft.topics.length}` : 'Build in RemNote'}
            </Button>
          </div>
        </>
      )}
      <Errors errors={errors} />
      {progress.length > 0 && !report && (
        <pre className="ca-muted" style={{ whiteSpace: 'pre-wrap', maxHeight: 160, overflowY: 'auto', marginTop: 8 }}>
          {progress.join('\n')}
        </pre>
      )}
    </div>
  );
}

// ---------- Add a course ----------

function AddCourse({ onReview }: { onReview: (pack: CoursePack, sourceRemId: string | null) => void }) {
  const plugin = usePlugin();
  const [exam, setExam] = useState('Final');
  const [general, setGeneral] = useState(false);
  const [copied, setCopied] = useState(false);
  const [paste, setPaste] = useState('');
  const [pasteErrors, setPasteErrors] = useState<string[]>([]);
  const [scan, setScan] = useState<InboxScan | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [practiceDone, setPracticeDone] = useState<string | null>(null);

  const practice = async (pack: PracticePack, sourceRemId: string | null) => {
    setPracticeDone(null);
    try {
      const r = await buildPractice(plugin, pack, () => {});
      if (sourceRemId) await markBuilt(plugin, sourceRemId);
      setPracticeDone(`${r.title} for the ${pack.exam}: ${r.questions} questions added.`);
      const doc = await plugin.rem.findOne(r.docRemId);
      if (doc) await plugin.window.openRem(doc);
    } catch (e) {
      setPasteErrors([String(e)]);
    }
  };

  const reviewPaste = async () => {
    const r = parseAnyPack(paste);
    if (!r.ok) return setPasteErrors(r.errors);
    setPasteErrors([]);
    setPaste('');
    if (r.kind === 'practice') await practice(r.pack, null);
    else onReview(r.pack, null);
  };

  const checkInbox = async () => {
    setScanError(null);
    try {
      setScan(await scanInbox(plugin));
    } catch (e) {
      setScanError(String(e));
    }
  };

  return (
    <div>
      <p className="ca-muted">Turn the Claude project you already use for a class into a RemNote course with flashcards.</p>

      <Step n={1} done={copied} title="Copy the prompt">
        <div className="ca-tabs" style={{ margin: '0 0 6px' }}>
          <button className={`ca-tab ${general ? '' : 'active'}`} onClick={() => setGeneral(false)}>
            For an exam
          </button>
          <button className={`ca-tab ${general ? 'active' : ''}`} onClick={() => setGeneral(true)}>
            General knowledge
          </button>
        </div>
        <div className="ca-row">
          {general ? (
            <span className="ca-muted">No exam, no date. Paced to keep it in memory.</span>
          ) : (
            <>
              <span className="ca-muted">For my</span>
              <input className="ca-input" style={{ width: 110 }} value={exam} onChange={(e) => setExam(e.target.value)} />
            </>
          )}
          <span onClick={() => setCopied(true)}>
            <CopyButton text={exportPrompt(general ? null : exam)} label="Copy prompt" toast="Prompt copied. Paste it into Claude." />
          </span>
        </div>
      </Step>

      <Step n={2} title="Paste it into your Claude project">
        <p className="ca-muted" style={{ margin: '0 0 6px' }}>
          {general
            ? 'Paste it into a Claude project or chat about the subject and send. Claude may ask what to cover, then replies with the course as JSON.'
            : 'Open the project for this class, start a new chat inside it, paste and send. Claude replies with your course as JSON.'}
        </p>
        <LinkButton href={CLAUDE_URL}>Open Claude</LinkButton>
      </Step>

      <Step n={3} title="Paste Claude's reply here">
        <textarea
          className="ca-textarea"
          style={{ height: 70 }}
          placeholder="Paste the whole reply, including ```json"
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
        />
        <div className="ca-row" style={{ marginTop: 4 }}>
          <Button icon="sparkles" variant="primary" disabled={!paste.trim()} onClick={reviewPaste}>
            Review and build
          </Button>
        </div>
        <Errors errors={pasteErrors} />
        {practiceDone && <p className="ca-ok">{practiceDone}</p>}
        <p className="ca-muted" style={{ marginTop: 6 }}>
          Big course? Claude sends it in parts. Build each part, then tell Claude “next”.
        </p>
      </Step>

      <h3>Using RemNote's connector?</h3>
      <p className="ca-muted" style={{ margin: '0 0 6px' }}>
        In the Claude desktop app, Claude can write the course straight into your “{INBOX_DOC_NAME}” doc. Then pick it up here.
      </p>
      <Button icon="inbox" onClick={checkInbox}>
        Check inbox
      </Button>
      {scanError && <Errors errors={[scanError]} />}
      {scan && !scan.found && <p className="ca-muted">No inbox yet.</p>}
      {scan && scan.found && scan.items.length === 0 && <p className="ca-muted">The inbox is empty.</p>}
      {scan?.found &&
        scan.items.map((item) => (
          <div key={item.remId} className="ca-card">
            {item.result.ok ? (
              <div className="ca-row" style={{ justifyContent: 'space-between' }}>
                <span>
                  <b>{item.result.pack.course}</b>
                  <span className="ca-muted">
                    {' '}
                    ·{' '}
                    {item.result.kind === 'practice'
                      ? `practice exam, ${item.result.pack.questions.length} questions`
                      : `${item.result.pack.topics.length} topics`}
                    {item.built ? ' · built' : ''}
                  </span>
                </span>
                <Button
                  small
                  icon="sparkles"
                  onClick={() => {
                    const r = item.result;
                    if (!r.ok) return;
                    if (r.kind === 'practice') practice(r.pack, item.remId);
                    else onReview(r.pack, item.remId);
                  }}
                >
                  {item.result.kind === 'practice' ? 'Build' : 'Review'}
                </Button>
              </div>
            ) : (
              <>
                <span className="ca-muted">Couldn't read this pack:</span>
                <Errors errors={item.result.errors} />
              </>
            )}
          </div>
        ))}
    </div>
  );
}

// ---------- Link Claude ----------

function LinkClaude({ course }: { course: string | null }) {
  return (
    <div>
      <p className="ca-muted">Let Claude see how your reviews are going, so it teaches your weak spots and fixes your cards.</p>

      <Step n={1} title="Add the instructions to your Claude project">
        <p className="ca-muted" style={{ margin: '0 0 6px' }}>
          Open your project on <b>claude.ai</b> (the desktop app may not show this field) → <b>Project instructions</b> → paste at the end →
          Save. It applies to desktop chats too, and Claude then checks your progress at the start of every chat.
        </p>
        <div className="ca-row">
          <CopyButton text={projectInstructions(course)} label="Copy instructions" toast="Copied. Paste into your project's instructions." />
          <LinkButton href={CLAUDE_URL}>Open claude.ai</LinkButton>
        </div>
      </Step>

      <Step n={2} title="Let Claude read RemNote (desktop apps)">
        <ol className="ca-muted" style={{ paddingLeft: 16, listStyle: 'decimal', margin: '0 0 6px' }}>
          <li>
            In RemNote desktop: <b>Settings → Desktop App → MCP Server</b>, turn it on, choose <b>Read and write</b>.
          </li>
          <li>
            Click <b>Copy MCP installation instructions</b> and paste them into the Claude desktop app, then restart Claude.
          </li>
        </ol>
        <LinkButton href={MCP_HELP_URL}>RemNote's guide</LinkButton>
        <p className="ca-muted" style={{ marginTop: 6 }}>Keep that copied text private: it contains an access key to your RemNote.</p>
      </Step>

      <Step n={3} title="Study as usual">
        <p className="ca-muted" style={{ margin: 0 }}>
          After each review session the plugin updates your <b>Study Progress</b> doc, and Claude reads it. On claude.ai in a browser, use
          <b> Copy for Claude</b> in the Dashboard tab and paste it into the chat instead.
        </p>
      </Step>
    </div>
  );
}

// ---------- Shell ----------

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'tracker', label: 'Dashboard', icon: 'chart' },
  { id: 'add', label: 'Add course', icon: 'download' },
  { id: 'claude', label: 'Link Claude', icon: 'link' },
];

export const CourseAutopilot = () => {
  const plugin = usePlugin();
  const [tab, setTab] = useState<Tab | null>(null);
  const [course, setCourse] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<{ pack: CoursePack; sourceRemId: string | null } | null>(null);
  const [trackerKey, setTrackerKey] = useState(0);

  useEffect(() => {
    listCourses(plugin)
      .then((cs) => {
        setCourse(cs[0]?.name ?? null);
        setTab(cs.length ? 'tracker' : 'add');
      })
      .catch(() => setTab('add'));
  }, []);

  return (
    <div className="ca" style={{ padding: 12 }}>
      <Styles />
      <h1>Course Autopilot</h1>
      {!reviewing && (
        <div className="ca-tabs">
          {TABS.map((t) => (
            <button key={t.id} className={`ca-tab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </div>
      )}
      {reviewing ? (
        <Review
          initial={reviewing.pack}
          sourceRemId={reviewing.sourceRemId}
          onBack={() => setReviewing(null)}
          onDone={() => {
            setCourse(reviewing.pack.course);
            setReviewing(null);
            setTrackerKey((k) => k + 1);
            setTab('tracker');
          }}
        />
      ) : tab === 'tracker' ? (
        <DashboardPanel key={trackerKey} onAddCourse={() => setTab('add')} />
      ) : tab === 'add' ? (
        <AddCourse onReview={(pack, sourceRemId) => setReviewing({ pack, sourceRemId })} />
      ) : tab === 'claude' ? (
        <LinkClaude course={course} />
      ) : null}
    </div>
  );
};

loadEngine();
renderWidget(CourseAutopilot);
