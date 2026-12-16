import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { CardStatus, TopicStat } from '../../lib/analysis';
import { DAY, fmtDay, pct, startOfDay, STATUS_LABEL, STATUS_ORDER, type DayCount, type DayPoint } from '../lib/derive';
import { Icon } from './icons';

// ---------- shared ----------

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Rounded data-end, anchored square on the baseline. */
const barPath = (x: number, y: number, w: number, h: number, r = 4) => {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
};

const niceMax = (v: number) => {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v) ?? v;
};

type Tip = { x: number; y: number; content: ReactNode } | null;

/** Tooltip for small marks (cells, segments): fixed to the viewport, above the hovered element. */
export function useHoverTip() {
  const [tip, setTip] = useState<Tip>(null);
  const show = (el: Element, content: ReactNode) => {
    const r = el.getBoundingClientRect();
    setTip({ x: r.left + r.width / 2, y: r.top, content });
  };
  const hide = () => setTip(null);
  const node = tip ? (
    <div className="tooltip fixed" style={{ left: tip.x, top: tip.y }} role="tooltip">
      {tip.content}
    </div>
  ) : null;
  return { show, hide, node };
}

// ---------- readiness over time + reviews per day ----------

export function ReadinessChart({ points, exam, examDay }: { points: DayPoint[]; exam: string; examDay: number | null }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  const M = { l: 40, r: 50, t: 22, b: 24 };
  const H1 = 176;
  const GAP = 34;
  const H2 = 58;
  const H = M.t + H1 + GAP + H2 + M.b;
  const innerW = Math.max(0, W - M.l - M.r);
  const n = points.length;
  const step = n ? innerW / n : 0;
  const cx = (i: number) => M.l + step * (i + 0.5);
  const y1 = (v: number) => M.t + (1 - v) * H1;
  const barTop = M.t + H1 + GAP;
  const barBase = barTop + H2;
  const maxRev = niceMax(Math.max(1, ...points.map((p) => p.reviews)));
  const bw = Math.max(3, Math.min(18, step * 0.58));

  const real = points.map((p, i) => ({ p, i })).filter(({ p }) => !p.future && p.readiness !== null);
  const line = real.map(({ p, i }, k) => `${k ? 'L' : 'M'}${cx(i).toFixed(1)},${y1(p.readiness!).toFixed(1)}`).join('');
  const area = real.length > 1 ? `${line}L${cx(real[real.length - 1].i).toFixed(1)},${y1(0)}L${cx(real[0].i).toFixed(1)},${y1(0)}Z` : '';
  const last = real[real.length - 1];
  const firstFuture = points.findIndex((p) => p.future);
  const today = startOfDay(Date.now());

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, innerW / 64)));
  // Always label today and the last day; fill in evenly spaced days that don't crowd them.
  const must = [n - 1, points.findIndex((p) => p.day === today)].filter((i) => i >= 0);
  const labelIdx = [...new Set(must)];
  for (let i = 0; i < n; i += labelEvery) if (labelIdx.every((j) => Math.abs(j - i) >= labelEvery * 0.75)) labelIdx.push(i);
  const xLabel = (p: DayPoint) => (p.day === today ? 'Today' : fmtDay(p.day, { month: 'short', day: 'numeric' }));

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const box = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const i = Math.floor((e.clientX - box.left - M.l) / step);
    setHover(i >= 0 && i < n ? i : null);
  };
  const hp = hover !== null ? points[hover] : null;

  return (
    <div>
      <div className="chart" ref={ref} style={{ height: H }}>
        {W > 0 && (
          <svg width={W} height={H} role="img" aria-label={`Readiness for the ${exam} by day, with reviews per day below`}>
            <defs>
              <linearGradient id="rd-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="var(--accent)" stopOpacity="0.11" />
                <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* time left before the exam */}
            {firstFuture > 0 && (
              <g>
                <rect x={M.l + step * firstFuture} y={M.t - 6} width={innerW - step * firstFuture} height={barBase - M.t + 6} fill="var(--surface-2)" rx="6" />
                <text x={M.l + step * firstFuture + 10} y={M.t + 12} className="tick" style={{ fontFamily: 'var(--serif)', fontStyle: 'italic', fontSize: 12.5 }}>
                  until the {exam}
                </text>
              </g>
            )}

            {/* readiness grid */}
            {[0.25, 0.5, 0.75, 1].map((v) => (
              <line key={v} className="gridline" x1={M.l} x2={M.l + innerW} y1={y1(v)} y2={y1(v)} />
            ))}
            <line className="baseline" x1={M.l} x2={M.l + innerW} y1={y1(0)} y2={y1(0)} />
            {[0, 0.5, 1].map((v) => (
              <text key={v} className="tick" x={M.l - 8} y={y1(v) + 4} textAnchor="end">
                {pct(v)}
              </text>
            ))}

            {area && <path d={area} fill="url(#rd-area)" />}
            {line && <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
            {real.length === 1 && <circle cx={cx(real[0].i)} cy={y1(real[0].p.readiness!)} r="4" fill="var(--accent)" />}
            {last && (
              <g>
                <circle cx={cx(last.i)} cy={y1(last.p.readiness!)} r="5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
                <text x={cx(last.i) + 10} y={y1(last.p.readiness!) + 4} style={{ font: '600 12.5px var(--sans)', fill: 'var(--ink)' }}>
                  {pct(last.p.readiness)}
                </text>
              </g>
            )}

            {/* exam day */}
            {examDay !== null && points.length > 0 && points[n - 1].day === examDay && (
              <g>
                <line x1={cx(n - 1)} x2={cx(n - 1)} y1={M.t - 6} y2={barBase} stroke="var(--ink-2)" strokeDasharray="3 3" />
                <text x={cx(n - 1)} y={M.t - 11} textAnchor="middle" style={{ font: '600 11.5px var(--sans)', fill: 'var(--ink-2)' }}>
                  {exam}
                </text>
              </g>
            )}

            {/* reviews per day */}
            <text x={M.l - 8} y={barTop + 4} className="tick" textAnchor="end">
              {maxRev}
            </text>
            <text x={M.l} y={barTop - 10} className="tick" style={{ fontWeight: 500 }}>
              Reviews per day
            </text>
            <line className="gridline" x1={M.l} x2={M.l + innerW} y1={barTop} y2={barTop} strokeDasharray="2 3" />
            {points.map((p, i) => {
              const h = (p.reviews / maxRev) * H2;
              return (
                <path
                  key={p.day}
                  d={barPath(cx(i) - bw / 2, barBase - h, bw, h)}
                  fill={hover === i ? 'var(--ink-2)' : 'color-mix(in oklab, var(--ink-2) 50%, var(--surface))'}
                />
              );
            })}
            <line className="baseline" x1={M.l} x2={M.l + innerW} y1={barBase} y2={barBase} />

            {/* x axis */}
            {labelIdx.map((i) => (
              <text
                key={points[i].day}
                className="tick"
                x={cx(i)}
                y={H - 6}
                textAnchor="middle"
                style={points[i].day === today ? { fontWeight: 600, fill: 'var(--ink-2)' } : undefined}
              >
                {xLabel(points[i])}
              </text>
            ))}

            {/* hover */}
            {hp && hover !== null && (
              <g pointerEvents="none">
                <line x1={cx(hover)} x2={cx(hover)} y1={M.t - 6} y2={barBase} stroke="var(--ink-3)" strokeWidth="1" />
                {hp.readiness !== null && <circle cx={cx(hover)} cy={y1(hp.readiness)} r="4.5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />}
              </g>
            )}
            <rect
              x={M.l}
              y={M.t - 6}
              width={innerW}
              height={barBase - M.t + 6}
              fill="transparent"
              onMouseMove={onMove}
              onMouseLeave={() => setHover(null)}
            />
          </svg>
        )}
        {hp && hover !== null && (
          <div className="tooltip" style={{ left: Math.min(Math.max(cx(hover), 90), W - 90), top: hp.readiness !== null ? y1(hp.readiness) : M.t + 20 }}>
            <div className="t-head">{fmtDay(hp.day, { weekday: 'long', month: 'short', day: 'numeric' })}</div>
            {hp.future ? (
              <div className="t-row">
                {examDay !== null && hp.day === examDay
                  ? `${exam} day`
                  : `${Math.round(((examDay ?? hp.day) - hp.day) / DAY)} days before the ${exam}`}
              </div>
            ) : (
              <>
                <div className="t-row">
                  Readiness <b>{pct(hp.readiness)}</b>
                </div>
                <div className="t-row">
                  Reviews <b>{hp.reviews}</b>
                </div>
                {hp.reviews > 0 && (
                  <div className="t-row">
                    Right / again{' '}
                    <b>
                      {hp.right} / {hp.wrong}
                    </b>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <button className="btn ghost table-toggle" onClick={() => setTable(!table)} aria-expanded={table}>
        <Icon name="table" />
        {table ? 'Hide table' : 'View as table'}
      </button>
      {table && (
        <table className="data-table">
          <thead>
            <tr>
              <th>Day</th>
              <th className="r">Readiness</th>
              <th className="r">Reviews</th>
              <th className="r">Right</th>
              <th className="r">Again</th>
            </tr>
          </thead>
          <tbody>
            {points
              .filter((p) => !p.future)
              .map((p) => (
                <tr key={p.day}>
                  <td>{fmtDay(p.day)}</td>
                  <td className="r">{pct(p.readiness)}</td>
                  <td className="r">{p.reviews}</td>
                  <td className="r">{p.right}</td>
                  <td className="r">{p.wrong}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

// ---------- card mix per topic ----------

export function StackBar({ t, onShow, onHide }: { t: TopicStat; onShow: (el: Element, c: ReactNode) => void; onHide: () => void }) {
  const n = t.cards.length || 1;
  const parts = STATUS_ORDER.filter((k) => t.counts[k] > 0);
  return (
    <div className="stackbar" aria-label={STATUS_ORDER.map((k) => `${t.counts[k]} ${STATUS_LABEL[k].toLowerCase()}`).join(', ')}>
      {parts.map((k) => (
        <i
          key={k}
          style={{ flexGrow: t.counts[k] / n, flexBasis: 0, background: `var(--${k})` }}
          onMouseEnter={(e) => onShow(e.currentTarget, <MixTip t={t} focus={k} />)}
          onMouseLeave={onHide}
        />
      ))}
    </div>
  );
}

function MixTip({ t, focus }: { t: TopicStat; focus: CardStatus }) {
  return (
    <>
      <div className="t-head">{t.title}</div>
      {STATUS_ORDER.map((k) => (
        <div key={k} className="t-row" style={k === focus ? { color: 'var(--ink)' } : undefined}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="swatch" style={{ background: `var(--${k})` }} />
            {STATUS_LABEL[k]}
          </span>
          <b>{t.counts[k]}</b>
        </div>
      ))}
    </>
  );
}

export function StatusLegend() {
  return (
    <div className="legend">
      {STATUS_ORDER.map((k) => (
        <span key={k}>
          <span className="swatch" style={{ background: `var(--${k})` }} />
          {STATUS_LABEL[k]}
        </span>
      ))}
    </div>
  );
}

// ---------- review calendar ----------

export function Heatmap({ days, onShow, onHide }: { days: DayCount[]; onShow: (el: Element, c: ReactNode) => void; onHide: () => void }) {
  const max = Math.max(1, ...days.map((d) => d.reviews));
  const level = (v: number) => (v === 0 ? '' : v / max <= 0.25 ? 'l1' : v / max <= 0.5 ? 'l2' : v / max <= 0.75 ? 'l3' : 'l4');
  const weeks = Math.ceil(days.length / 7);
  const pad = weeks * 7 - days.length;
  const months: { col: number; label: string }[] = [];
  days.forEach((d, i) => {
    const date = new Date(d.day);
    if (date.getDate() <= 7 && date.getDay() === 0) months.push({ col: Math.floor(i / 7), label: date.toLocaleDateString(undefined, { month: 'short' }) });
  });
  const total = days.reduce((s, d) => s + d.reviews, 0);

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${weeks}, 1fr)`, gap: 3, marginBottom: 4, fontSize: 11, color: 'var(--ink-3)', height: 14 }}>
        {months.map((m) => (
          <span key={m.col} style={{ gridColumn: `${m.col + 1} / span 3` }}>
            {m.label}
          </span>
        ))}
      </div>
      <div className="heat" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }} role="img" aria-label={`${total} reviews over the last ${weeks} weeks`}>
        {days.map((d) => (
          <i
            key={d.day}
            className={level(d.reviews)}
            onMouseEnter={(e) =>
              onShow(
                e.currentTarget,
                <>
                  <div className="t-head">{fmtDay(d.day)}</div>
                  <div className="t-row">
                    Reviews <b>{d.reviews}</b>
                  </div>
                  {d.reviews > 0 && (
                    <div className="t-row">
                      Right / again{' '}
                      <b>
                        {d.right} / {d.wrong}
                      </b>
                    </div>
                  )}
                </>,
              )
            }
            onMouseLeave={onHide}
          />
        ))}
        {Array.from({ length: pad }, (_, i) => (
          <i key={`p${i}`} className="out" />
        ))}
      </div>
      <div className="heat-foot">
        <span>{total} reviews this term</span>
        <span className="heat-scale">
          Less
          <i style={{ background: 'var(--rule)' }} />
          {['28%', '50%', '74%'].map((m) => (
            <i key={m} style={{ background: `color-mix(in oklab, var(--accent) ${m}, var(--surface))` }} />
          ))}
          <i style={{ background: 'var(--accent)' }} />
          More
        </span>
      </div>
    </div>
  );
}

export function useNow(ms = 30_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
