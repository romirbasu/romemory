import type { CardStatus } from '../../lib/analysis';

// 24px stroke icons in the style of Lucide (ISC), drawn inline so the page fetches nothing.
const P = {
  up: <path d="m5 12 7-7 7 7M12 19V5" />,
  down: <path d="M12 5v14M19 12l-7 7-7-7" />,
  flat: <path d="M5 12h14" />,
  refresh: (
    <>
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5M3 21v-5h5" />
    </>
  ),
  paste: (
    <>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M9 14h6M9 18h4" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  sort: <path d="m6 9 6 6 6-6" />,
  check: <path d="M20 6 9 17l-5-5" />,
  copy: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  external: (
    <>
      <path d="M15 3h6v6M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </>
  ),
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 10v10" />
    </>
  ),
};
export type IconName = keyof typeof P;

export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {P[name]}
  </svg>
);

/** A status never relies on color alone: each one has its own glyph, and it always sits next to its label. */
export function StatusMark({ status }: { status: CardStatus }) {
  const fill = `var(--${status})`;
  return (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      {status === 'new' ? (
        <circle cx="7" cy="7" r="5.5" fill="none" stroke="var(--ink-3)" strokeWidth="1.5" strokeDasharray="2.2 1.6" />
      ) : (
        <circle cx="7" cy="7" r="6.5" fill={fill} />
      )}
      {status === 'solid' && <path d="m4.2 7.2 1.9 1.9 3.8-4" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
      {status === 'shaky' && <path d="M3.8 7.6c1-1.4 2-1.4 3.2 0s2.2 1.4 3.2 0" fill="none" stroke="#1f1b16" strokeWidth="1.5" strokeLinecap="round" />}
      {status === 'weak' && <path d="m4.8 4.8 4.4 4.4M9.2 4.8 4.8 9.2" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />}
    </svg>
  );
}

export const Logo = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="7" fill="var(--ink)" />
    <path d="M8 22.5 13.5 9h5L24 22.5" fill="none" stroke="var(--surface)" strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M11 17.5h10" stroke="var(--shaky)" strokeWidth="2.4" />
  </svg>
);
