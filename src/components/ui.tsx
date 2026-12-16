import { useState, type ReactNode } from 'react';
import { usePlugin } from '@remnote/plugin-sdk';

/**
 * Shared look for Course Autopilot, built on RemNote's own theme.
 * RemNote injects its color classes (rn-clr-*) and CSS variables (--rn-clr-*) into plugin iframes;
 * the official plugins use the same ones, so light and dark mode follow the user's theme.
 * Every var() has a fallback in case a variable is missing.
 */
export const UI_CSS = `
.ca *, .ca *::before, .ca *::after { box-sizing: border-box; }
.ca { font-size: 13px; color: var(--rn-clr-content-primary, #1f2328); }
.ca h1 { font-size: 16px; font-weight: 700; margin: 0; }
.ca h2 { font-size: 14px; font-weight: 700; margin: 12px 0 4px; }
.ca h3 { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em;
  color: var(--rn-clr-content-tertiary, #8a8f98); margin: 16px 0 6px; }
.ca-muted { color: var(--rn-clr-content-secondary, #6b7280); font-size: 12px; }
.ca-btn { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px;
  border-radius: 6px; font-size: 13px; font-weight: 500; cursor: pointer; white-space: nowrap;
  border: 1px solid var(--rn-clr-border-state-disabled, #d9dce1);
  background: var(--rn-clr-background-primary, #fff); color: var(--rn-clr-content-primary, #1f2328);
  transition: background .12s, border-color .12s, transform .05s; text-decoration: none; }
.ca-btn:hover:not(:disabled) { background: var(--rn-clr-background--hovered, #f1f3f5); }
.ca-btn:active:not(:disabled) { transform: translateY(1px); }
.ca-btn:disabled { opacity: .45; cursor: default; }
.ca-btn svg { width: 14px; height: 14px; flex-shrink: 0; }
.ca-btn-primary { background: var(--rn-clr-background-accent, #4c6ef5); border-color: transparent; color: #fff; }
.ca-btn-primary:hover:not(:disabled) { background: var(--rn-clr-background-accent, #4c6ef5); filter: brightness(1.08); }
.ca-btn-ghost { border-color: transparent; background: transparent; }
.ca-btn-sm { height: 24px; padding: 0 8px; font-size: 12px; }
.ca-btn-block { width: 100%; justify-content: center; }
.ca-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.ca-card { border: 1px solid var(--rn-clr-border-state-disabled, #e5e7eb); border-radius: 8px; padding: 10px;
  margin: 8px 0; background: var(--rn-clr-background-secondary, #fafbfc); }
.ca-tabs { display: flex; gap: 2px; padding: 3px; border-radius: 8px; margin: 10px 0;
  background: var(--rn-clr-background-secondary, #f1f3f5); }
.ca-tab { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 26px;
  border-radius: 6px; border: 0; background: transparent; font-size: 12px; font-weight: 500; cursor: pointer;
  color: var(--rn-clr-content-secondary, #6b7280); }
.ca-tab svg { width: 13px; height: 13px; }
.ca-tab.active { background: var(--rn-clr-background-primary, #fff); color: var(--rn-clr-content-primary, #1f2328);
  box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.ca-input, .ca-textarea, .ca-select { border: 1px solid var(--rn-clr-border-state-disabled, #d9dce1); border-radius: 6px;
  background: var(--rn-clr-background-primary, #fff); color: inherit; font-size: 12px; padding: 3px 6px; }
.ca-textarea { width: 100%; font-family: ui-monospace, Menlo, monospace; resize: vertical; }
.ca-step { display: flex; gap: 10px; margin: 12px 0; }
.ca-step-num { width: 22px; height: 22px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center;
  justify-content: center; font-size: 12px; font-weight: 700; color: #fff; background: var(--rn-clr-background-accent, #4c6ef5); }
.ca-step-num.done { background: #3a9d5d; }
.ca-step-body { flex: 1; min-width: 0; }
.ca-step-title { font-weight: 600; margin-bottom: 2px; }
.ca-ok { color: #3a9d5d; font-size: 12px; }
.ca-err { color: #d0574b; font-size: 12px; }
.ca-link { cursor: pointer; border-radius: 6px; padding: 4px 6px; margin: 0 -6px; }
.ca-link:hover { background: var(--rn-clr-background--hovered, #f1f3f5); }
.ca-big { font-size: 28px; font-weight: 700; line-height: 1; }
`;

export const Styles = () => <style>{UI_CSS}</style>;

// Icons: 24px stroke paths in the style of Lucide (ISC license), drawn inline so nothing is fetched.
const P: Record<string, ReactNode> = {
  copy: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  check: <path d="M20 6 9 17l-5-5" />,
  external: (
    <>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </>
  ),
  refresh: (
    <>
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M3 21v-5h5" />
    </>
  ),
  inbox: (
    <>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </>
  ),
  sparkles: (
    <>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
    </>
  ),
  doc: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M16 13H8M16 17H8M10 9H8" />
    </>
  ),
  back: <path d="m15 18-6-6 6-6" />,
  chart: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 16v-4M12 16V8M17 16v-7" />
    </>
  ),
  link: (
    <>
      <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
    </>
  ),
  download: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </>
  ),
  shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  clipboard: (
    <>
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
    </>
  ),
};
export type IconName = keyof typeof P;

export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {P[name]}
  </svg>
);

type BtnProps = {
  icon?: IconName;
  children?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost';
  small?: boolean;
  block?: boolean;
  title?: string;
};

export function Button({ icon, children, onClick, disabled, variant = 'secondary', small, block, title }: BtnProps) {
  const cls = ['ca-btn', variant !== 'secondary' && `ca-btn-${variant}`, small && 'ca-btn-sm', block && 'ca-btn-block'].filter(Boolean).join(' ');
  return (
    <button className={cls} onClick={onClick} disabled={disabled} title={title}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Link that opens in the system browser. Shows the URL as a tooltip in case the click is blocked. */
export const LinkButton = ({ href, icon = 'external', children, variant = 'secondary' }: { href: string; icon?: IconName; children: ReactNode; variant?: 'primary' | 'secondary' }) => (
  <a className={`ca-btn ${variant === 'primary' ? 'ca-btn-primary' : ''}`} href={href} target="_blank" rel="noopener noreferrer" title={href}>
    <Icon name={icon} />
    {children}
  </a>
);

/**
 * Copy text to the clipboard. The plugin runs in a sandboxed iframe, where navigator.clipboard can be
 * refused, so fall back to a hidden textarea and execCommand('copy').
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

/** A Copy button that turns into "Copied" for two seconds. If copying fails, shows the text to copy by hand. */
export function CopyButton({ text, label, variant = 'primary', toast, small }: { text: string; label: string; variant?: 'primary' | 'secondary'; toast?: string; small?: boolean }) {
  const plugin = usePlugin();
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  return (
    <>
      <Button
        icon={state === 'copied' ? 'check' : 'copy'}
        variant={variant}
        small={small}
        onClick={async () => {
          const ok = await copyText(text);
          setState(ok ? 'copied' : 'failed');
          if (ok && toast) await plugin.app.toast(toast);
          if (ok) setTimeout(() => setState('idle'), 2000);
        }}
      >
        {state === 'copied' ? 'Copied' : label}
      </Button>
      {state === 'failed' && (
        <div style={{ width: '100%' }}>
          <p className="ca-err">Copying was blocked. Select the text below and press Cmd+C.</p>
          <textarea className="ca-textarea" style={{ height: 120 }} readOnly value={text} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
    </>
  );
}
