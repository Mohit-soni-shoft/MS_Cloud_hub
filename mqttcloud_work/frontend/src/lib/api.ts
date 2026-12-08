'use client';
import { useEffect, useRef, useState } from 'react';

// Where the browser sends API calls.
//  - Render / any online host: the website and the API share one address, so calls go to "/api/...".
//  - Local (START.bat): NEXT_PUBLIC_API_URL=http://localhost:8000, or localhost / LAN IP -> port 8000.
function guessApi(): string {
  if (typeof window === 'undefined') return '';
  const h = window.location.hostname;
  const local = h === 'localhost' || h === '127.0.0.1' || h.endsWith('.local') || /^\d{1,3}(\.\d{1,3}){3}$/.test(h);
  return local ? `http://${h}:8000` : '';
}
export const API = process.env.NEXT_PUBLIC_API_URL || guessApi();

export type Req = (path: string, opts?: RequestInit) => Promise<any>;

function errorText(detail: any, status: number): string {
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length) {
    const d = detail[0];
    const field = Array.isArray(d?.loc) ? d.loc[d.loc.length - 1] : '';
    return (field ? field + ': ' : '') + (d?.msg || 'Invalid value');
  }
  return `Request failed (${status})`;
}

/** Builds a fetch helper that sends the login token and reports expired sessions. */
export function makeRequest(token: string, onExpired?: () => void): Req {
  return async (path, opts = {}) => {
    const r = await fetch(API + path, {
      ...opts,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && token) onExpired?.();
    if (!r.ok) throw new Error(errorText(data.detail, r.status));
    return data;
  };
}

/** Runs `fn` now and then every `ms`. Pauses while the browser tab is hidden so the server stays quiet. */
export function usePolling(fn: () => void | Promise<void>, ms: number, active = true, key: any = 0) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    const tick = () => { if (!document.hidden) ref.current(); };
    tick();
    const id = setInterval(tick, ms);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [ms, active, key]);
}

/* Small wrapper: "keep me signed in" uses localStorage, otherwise sessionStorage. */
export const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k) ?? sessionStorage.getItem(k); } catch { return null; }
  },
  set(k: string, v: string, persist = true) {
    try { (persist ? localStorage : sessionStorage).setItem(k, v); (persist ? sessionStorage : localStorage).removeItem(k); } catch { /* ignore */ }
  },
  del(k: string) { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch { /* ignore */ } },
};

export type Branding = { app_name: string; version: string; company: string; tagline: string; logo: string | null };
const DEFAULT_BRANDING: Branding = { app_name: 'MS Cloud', version: '2.5.0', company: 'Mohit Soni Innovation', tagline: 'Industrial IoT Cloud', logo: null };

export function useBranding(): [Branding, () => void] {
  const [b, setB] = useState<Branding>(DEFAULT_BRANDING);
  const load = () => { fetch(API + '/api/branding').then(r => r.json()).then(d => setB({ ...DEFAULT_BRANDING, ...d })).catch(() => {}); };
  useEffect(load, []);
  return [b, load];
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const el = document.createElement('textarea'); el.value = text; document.body.appendChild(el); el.select();
      const ok = document.execCommand('copy'); document.body.removeChild(el); return ok;
    } catch { return false; }
  }
}
