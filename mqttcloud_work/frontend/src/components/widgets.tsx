'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { AnyRow, Lamp, ago } from '@/app/ui';

export const WIDGET_KINDS = [
  { id: 'value', label: 'Number', hint: 'Big number that counts up or down' },
  { id: 'gauge', label: 'Gauge', hint: 'Dial with a moving needle' },
  { id: 'tank', label: 'Tank level', hint: 'Liquid that fills and drains' },
  { id: 'bar', label: 'Progress bar', hint: 'Bar that grows with the value' },
  { id: 'trend', label: 'Live trend', hint: 'Line that draws as data arrives' },
  { id: 'motor', label: 'Motor / fan', hint: 'Spins while the value is ON' },
  { id: 'flow', label: 'Pipe flow', hint: 'Liquid moves while the value is ON' },
  { id: 'status', label: 'Status lamp', hint: 'Glowing ON / OFF light' },
] as const;

export const ACCENTS: Record<string, string> = { teal: '#0e8aa0', amber: '#e8940c', green: '#1f9d62', red: '#d6382e', blue: '#2f6fd6' };

export type WidgetCfg = { type: string; title?: string; topic_id?: number; tag_id?: number; unit?: string; min?: number; max?: number; color?: string };

const ON = ['true', '1', 'on', 'run', 'running', 'enabled', 'enable', 'yes'];
export function toNumber(raw: any): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') return isFinite(raw) ? raw : null;
  if (typeof raw === 'boolean') return raw ? 1 : 0;
  const t = String(raw).trim().replace(/^"|"$/g, '');
  if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(t)) return parseFloat(t);
  const k = t.toLowerCase();
  if (ON.includes(k)) return 1;
  if (['false', 'off', 'stop', 'stopped', 'disabled', 'no'].includes(k)) return 0;
  return null;
}
export function isOn(raw: any): boolean { const n = toNumber(raw); return n !== null && n > 0; }
function decimalsOf(raw: any): number {
  const m = /\.(\d+)/.exec(String(raw ?? '')); return m ? Math.min(2, m[1].length) : 0;
}

/** Eases a displayed number toward its target so values visibly move instead of jumping. */
function useTween(target: number | null, ms = 700): number | null {
  const [shown, setShown] = useState<number | null>(target);
  const from = useRef<number | null>(target);
  useEffect(() => {
    if (target === null) { setShown(null); from.current = null; return; }
    const start = from.current ?? target; const t0 = performance.now(); let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms); const e = 1 - Math.pow(1 - p, 3);
      const v = start + (target - start) * e; setShown(v); from.current = v;
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

/** Keeps the last few numeric readings per topic in the browser (used by the trend widget). */
export function useTopicHistory(topics: AnyRow[], size = 40): Record<number, number[]> {
  const [h, setH] = useState<Record<number, number[]>>({});
  useEffect(() => {
    setH(prev => {
      const next = { ...prev };
      for (const t of topics) {
        const n = toNumber(t.live_value); if (n === null) continue;
        next[t.id] = [...(prev[t.id] || []), n].slice(-size);
      }
      return next;
    });
  }, [topics, size]);
  return h;
}

type Props = { cfg: WidgetCfg; topic?: AnyRow | null; history?: number[]; demo?: boolean };

export function Widget({ cfg, topic, history = [], demo }: Props) {
  const uid = useId().replace(/:/g, '');
  const raw = topic ? topic.live_value : null;
  const num = toNumber(raw);
  const offline = !demo && (!topic || topic.plc_status === 'OFFLINE');
  const min = Number.isFinite(cfg.min) ? Number(cfg.min) : 0;
  const max = Number.isFinite(cfg.max) && Number(cfg.max) > min ? Number(cfg.max) : min + 100;
  const frac = num === null ? 0 : Math.max(0, Math.min(1, (num - min) / (max - min)));
  const tweened = useTween(num);
  const fracT = tweened === null ? 0 : Math.max(0, Math.min(1, (tweened - min) / (max - min)));
  const dec = decimalsOf(raw);
  const unit = cfg.unit ?? '';
  const title = cfg.title || topic?.name || 'Data point';
  const accent = ACCENTS[cfg.color || 'teal'] || ACCENTS.teal;
  const shownText = num === null ? (raw === null || raw === undefined || raw === '' ? '—' : String(raw).replace(/^"|"$/g, '')) : (tweened ?? num).toFixed(dec);
  const on = isOn(raw) && !offline;

  let body: React.ReactNode;
  switch (cfg.type) {
    case 'gauge': {
      const len = Math.PI * 80;
      body = (
        <svg viewBox="0 0 200 122" className="wd-svg" role="img" aria-label={`${title} ${shownText}${unit}`}>
          <path d="M 20 100 A 80 80 0 0 1 180 100" className="g-track" />
          <path d="M 20 100 A 80 80 0 0 1 180 100" className="g-fill" strokeDasharray={len} strokeDashoffset={len * (1 - frac)} />
          <g className="g-needle" style={{ transform: `rotate(${-90 + frac * 180}deg)` }}><line x1="100" y1="100" x2="100" y2="34" /><circle cx="100" cy="100" r="6" /></g>
          <text x="20" y="116" className="g-lim">{min}</text><text x="180" y="116" className="g-lim" textAnchor="end">{max}</text>
          <text x="100" y="84" textAnchor="middle" className="g-val">{shownText}<tspan className="g-unit"> {unit}</tspan></text>
        </svg>
      );
      break;
    }
    case 'tank': {
      body = (
        <div className="tank-row">
          <svg viewBox="0 0 120 140" className="wd-svg tank-svg" role="img" aria-label={`${title} ${shownText}${unit}`}>
            <defs><clipPath id={'tk' + uid}><rect x="14" y="8" width="92" height="124" rx="12" /></clipPath></defs>
            <g clipPath={`url(#tk${uid})`}>
              <g style={{ transform: `translateY(${(1 - frac) * 124}px)`, transition: 'transform .9s cubic-bezier(.3,.7,.2,1)' }}>
                <g className="tank-wave"><path d="M -120 14 q 30 -10 60 0 t 60 0 t 60 0 t 60 0 t 60 0 t 60 0 V 140 H -120 Z" /></g>
                <rect x="0" y="12" width="120" height="140" className="tank-body" />
              </g>
            </g>
            <rect x="14" y="8" width="92" height="124" rx="12" className="tank-wall" />
            {[0.25, 0.5, 0.75].map(f => <line key={f} x1="14" x2="26" y1={8 + 124 * f} y2={8 + 124 * f} className="tank-tick" />)}
          </svg>
          <div className="tank-read"><b>{shownText}</b><span>{unit}</span></div>
        </div>
      );
      break;
    }
    case 'bar':
      body = (
        <div className="bar-wrap">
          <div className="big-num"><span>{shownText}</span><span className="unit">{unit}</span></div>
          <div className="bar-track"><div className={'bar-fill' + (frac > 0 ? ' live' : '')} style={{ width: fracT * 100 + '%' }} /></div>
          <div className="bar-lim"><span>{min}</span><span>{max}</span></div>
        </div>
      );
      break;
    case 'trend':
    case 'chart': {
      const pts = history.length ? history : num !== null ? [num] : [];
      const lo = Math.min(...pts, min === 0 && max === 100 ? Infinity : min), hi = Math.max(...pts, min === 0 && max === 100 ? -Infinity : max);
      const a = isFinite(lo) ? lo : 0, b = isFinite(hi) && hi > a ? hi : a + 1;
      const xy = pts.map((v, i) => [pts.length === 1 ? 150 : (i / (pts.length - 1)) * 300, 70 - ((v - a) / (b - a)) * 60 - 5]);
      const line = xy.map(p => p.join(',')).join(' ');
      body = (
        <div className="trend-wrap">
          <div className="big-num sm"><span>{shownText}</span><span className="unit">{unit}</span></div>
          <svg viewBox="0 0 300 70" preserveAspectRatio="none" className="trend-svg" role="img" aria-label={`${title} trend`}>
            <defs><linearGradient id={'tg' + uid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={accent} stopOpacity=".35" /><stop offset="1" stopColor={accent} stopOpacity="0" /></linearGradient></defs>
            {xy.length > 1 && <polygon points={`0,70 ${line} 300,70`} fill={`url(#tg${uid})`} />}
            {xy.length > 1 && <polyline points={line} className="trend-line" />}
          </svg>
        </div>
      );
      break;
    }
    case 'motor': {
      const dur = num !== null && num > 1 ? Math.max(0.35, 2.2 - 1.8 * frac) : 1;
      body = (
        <div className="motor-row">
          <svg viewBox="0 0 100 100" className="wd-svg motor-svg" role="img" aria-label={`${title} ${on ? 'running' : 'stopped'}`}>
            <circle cx="50" cy="50" r="44" className="motor-ring" />
            <g className="motor-rotor" style={{ animationDuration: dur + 's', animationPlayState: on ? 'running' : 'paused' }}>
              {[0, 120, 240].map(r => <path key={r} transform={`rotate(${r} 50 50)`} d="M50 50 C 42 30, 50 12, 62 16 C 70 28, 62 42, 50 50 Z" />)}
              <circle cx="50" cy="50" r="7" className="motor-hub" />
            </g>
          </svg>
          <div className="motor-state"><Lamp tone={on ? 'ok' : 'off'} />{on ? 'Running' : 'Stopped'}</div>
        </div>
      );
      break;
    }
    case 'flow':
      body = (
        <div className="flow-row">
          <svg viewBox="0 0 240 70" className="wd-svg" role="img" aria-label={`${title} ${on ? 'flowing' : 'no flow'}`}>
            <rect x="6" y="22" width="228" height="26" rx="13" className="pipe" />
            <line x1="20" y1="35" x2="220" y2="35" className={'pipe-flow' + (on ? ' go' : '')} />
            <circle cx="120" cy="35" r="15" className={'valve' + (on ? ' open' : '')} /><path d="M112 35h16" className="valve-bar" />
          </svg>
          <div className="motor-state"><Lamp tone={on ? 'ok' : 'off'} />{on ? 'Flowing' : 'No flow'}</div>
        </div>
      );
      break;
    case 'status':
      body = (
        <div className="status-row">
          <span className={'status-lamp' + (on ? ' on' : '')} />
          <b>{num === null ? shownText : on ? 'ON' : 'OFF'}</b>
        </div>
      );
      break;
    default:
      body = <div className="big-num"><span>{shownText}</span><span className="unit">{unit}</span></div>;
  }

  return (
    <article className={'wd' + (offline ? ' offline' : '') + (cfg.type === 'trend' || cfg.type === 'chart' ? ' wide' : '')} style={{ ['--wd' as any]: accent }}>
      <header className="wd-title">{title}</header>
      <div className="wd-body">{body}</div>
      <footer className="wd-foot">
        <span className="badge"><Lamp tone={offline ? 'bad' : 'ok'} />{demo ? 'Demo' : offline ? 'Offline' : 'Live'}</span>
        <span>{topic?.last_seen ? ago(topic.last_seen) : ''}</span>
      </footer>
    </article>
  );
}

/** Suggests a sensible widget for a topic: ON/OFF values become status lamps, numbers become big numbers. */
export function suggestWidget(t: AnyRow): WidgetCfg {
  const v = String(t.value ?? '').trim().toLowerCase();
  const boolish = ['true', 'false', 'on', 'off'].includes(v);
  return { type: boolish ? 'status' : 'value', title: t.name, topic_id: t.id, unit: '', min: 0, max: 100, color: 'teal' };
}
