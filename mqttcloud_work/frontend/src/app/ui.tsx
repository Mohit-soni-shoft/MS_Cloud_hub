'use client';
import { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';

export type AnyRow = Record<string, any>;

/* ---------- Theme ---------- */
const THEMES = ['light', 'dark', 'midnight', 'graphite', 'ocean', 'white'] as const;
type ThemeName = typeof THEMES[number];
const THEME_LABELS: Record<ThemeName, string> = { light: 'Light', dark: 'Dark', midnight: 'Midnight Blue', graphite: 'Industrial Graphite', ocean: 'Ocean Teal', white: 'Professional White' };
export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeName>('light');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('mscloud-theme') as ThemeName | null;
      const initial = saved && THEMES.includes(saved) ? saved : 'light';
      document.documentElement.setAttribute('data-theme', initial); setTheme(initial);
    } catch { document.documentElement.setAttribute('data-theme', 'light'); }
  }, []);
  function change(next: ThemeName) {
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('mscloud-theme', next); } catch { /* theme remains active for this visit */ }
    setTheme(next);
  }
  return <label className="theme-picker" aria-label="Appearance theme"><span className="sr-only">Theme</span><select value={theme} onChange={e => change(e.target.value as ThemeName)} aria-label="Choose appearance theme">{THEMES.map(t => <option key={t} value={t}>{THEME_LABELS[t]}</option>)}</select></label>;
}

/* ---------- Status ---------- */
export type Tone = 'ok' | 'warn' | 'bad' | 'off';

export function Lamp({ tone }: { tone: Tone }) {
  return <span className={'lamp ' + tone} aria-hidden="true" />;
}

const STATE_MAP: Record<string, [Tone, string]> = {
  connected: ['ok', 'Connected'],
  connecting: ['warn', 'Connecting'],
  error: ['bad', 'Error'],
  disconnected: ['off', 'Disconnected'],
  active: ['ok', 'Active'],
  disabled: ['off', 'Disabled'],
};

export function StatusBadge({ state }: { state?: string }) {
  const key = String(state || '').toLowerCase();
  const [tone, label] = STATE_MAP[key] || ['off', state || 'Unknown'];
  return <span className="badge"><Lamp tone={tone} />{label}</span>;
}

export function PublishBadge({ published }: { published: boolean }) {
  return <span className="badge"><Lamp tone={published ? 'ok' : 'off'} />{published ? 'Published' : 'Draft'}</span>;
}

export function qualityTone(q?: string | null): Tone {
  if (!q) return 'off';
  return String(q).toLowerCase() === 'good' ? 'ok' : 'warn';
}

/* ---------- Form field with a real label ---------- */
export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="f">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  );
}

/* ---------- Time helpers (backend sends naive UTC timestamps) ---------- */
export function toDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : iso + 'Z');
  return isNaN(d.getTime()) ? null : d;
}
export function fmtTime(iso?: string | null): string {
  const d = toDate(iso);
  return d ? d.toLocaleString() : '—';
}
export function ago(iso?: string | null): string {
  const d = toDate(iso);
  if (!d) return 'No data yet';
  const s = Math.max(0, Math.round((Date.now() - d.getTime()) / 1000));
  if (s < 5) return 'Just now';
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

/* ---------- Brand logo (uploaded in About, or drop public/logo.png) ---------- */
export function BrandMark({ logo, size = 34 }: { logo?: string | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = logo || '/logo.png';
  useEffect(() => setBroken(false), [src]);
  if (!broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="brand-logo" src={src} alt="Logo" style={{ height: size }} onError={() => setBroken(true)} />;
  }
  return <span className="brand-mark" style={{ width: size, height: size }}><Activity size={Math.round(size * 0.58)} /></span>;
}
