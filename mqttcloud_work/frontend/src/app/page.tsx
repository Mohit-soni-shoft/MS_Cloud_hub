'use client';
import { useEffect, useMemo, useState } from 'react';
import { LogOut, RefreshCw, ExternalLink, LayoutDashboard, Users, RadioTower, MessageSquareText, LayoutGrid, Info, TriangleAlert } from 'lucide-react';
import { AnyRow, ThemeToggle, Lamp, Field, BrandMark } from './ui';
import { makeRequest, store, useBranding } from '@/lib/api';
import Overview from '@/components/Overview';
import Customers from '@/components/Customers';
import Gateways from '@/components/Gateways';
import LiveData from '@/components/LiveData';
import Dashboards from '@/components/Dashboards';
import About from '@/components/About';

type Notice = { kind: 'ok' | 'bad'; text: string } | null;
const TOKEN_KEY = 'mscloud-admin-token', USER_KEY = 'mscloud-admin-user';
const NAV = [
  { name: 'Overview', icon: LayoutDashboard, info: 'A quick summary of your cloud.' },
  { name: 'Customers', icon: Users, info: 'Create customers and manage their login details.' },
  { name: 'Gateways', icon: RadioTower, info: 'Connect each customer to the broker and topics their MS-900 publishes to.' },
  { name: 'Live Data', icon: MessageSquareText, info: 'Pick a customer to see their topics, values and recent messages.' },
  { name: 'Dashboards', icon: LayoutGrid, info: 'Build animated dashboards and publish them to the MS Client.' },
  { name: 'About', icon: Info, info: 'Company details, logo, version and admin sign-in.' },
] as const;

export default function AdminHome() {
  const [branding, reloadBranding] = useBranding();
  const [token, setToken] = useState('');
  const [ready, setReady] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [keep, setKeep] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const [defaultPw, setDefaultPw] = useState(false);
  const [tab, setTab] = useState<(typeof NAV)[number]['name']>('Overview');
  const [notice, setNotice] = useState<Notice>(null);
  const [customers, setCustomers] = useState<AnyRow[]>([]);

  const notify = (kind: 'ok' | 'bad', text: string) => setNotice({ kind, text });
  const logout = (msg?: string) => { store.del(TOKEN_KEY); setToken(''); setPassword(''); setNotice(null); setTab('Overview'); setCustomers([]); if (msg) setLoginError(msg); };
  const req = useMemo(() => makeRequest(token, () => logout('Your session ended. Please sign in again.')), [token]);

  // Restore the last username and, if the person chose to stay signed in, the session.
  useEffect(() => {
    setUsername(store.get(USER_KEY) || '');
    const saved = store.get(TOKEN_KEY);
    if (!saved) { setReady(true); return; }
    makeRequest(saved)('/api/auth/me').then(d => { if (d.role === 'admin') setToken(saved); else store.del(TOKEN_KEY); }).catch(() => store.del(TOKEN_KEY)).finally(() => setReady(true));
  }, []);

  const loadCustomers = async () => { try { setCustomers(await req('/api/customers')); } catch (e: any) { notify('bad', e.message); } };
  useEffect(() => { if (token) loadCustomers(); }, [token]);
  useEffect(() => { if (!notice || notice.kind !== 'ok') return; const t = setTimeout(() => setNotice(null), 5000); return () => clearTimeout(t); }, [notice]);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setLoginError(''); setBusy(true);
    try {
      const r = await fetch((await import('@/lib/api')).API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: username.trim(), password }) });
      const d = await r.json();
      if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'Login failed');
      if (d.role !== 'admin') throw new Error('This is a customer login. Please use the MS Client.');
      store.set(USER_KEY, username.trim(), true);       // remembered, so next time only the password is needed
      store.set(TOKEN_KEY, d.access_token, keep);
      setDefaultPw(!!d.default_password); setToken(d.access_token);
    } catch (err: any) { setLoginError(err.message); } finally { setBusy(false); }
  }

  if (!ready) return <div className="splash"><BrandMark logo={branding.logo} size={48} /></div>;

  /* ---------------- Login ---------------- */
  if (!token) {
    return (
      <div className="login">
        <aside className="login-side">
          <div className="brand"><BrandMark logo={branding.logo} size={40} /><span>{branding.app_name}<small>{branding.company}</small></span></div>
          <div>
            <h2>Every gateway, one clear view.</h2>
            <p>Manage customers, connect their MS-900 gateways and publish live, animated dashboards.</p>
          </div>
          <div className="login-lamps">
            <div><Lamp tone="ok" /> Customers and logins</div><div><Lamp tone="ok" /> MQTT gateways and topics</div><div><Lamp tone="ok" /> Animated dashboards</div>
          </div>
        </aside>
        <main className="login-main">
          <div className="login-theme"><ThemeToggle /></div>
          <form className="login-card" onSubmit={login}>
            <div className="login-brand-small"><div className="brand"><BrandMark logo={branding.logo} size={36} /><span>{branding.app_name}</span></div></div>
            <h1>Admin sign in</h1>
            <p>Enter your login ID and password.</p>
            <Field label="Login ID"><input className="field" required value={username} autoComplete="username" onChange={e => setUsername(e.target.value)} /></Field>
            <Field label="Password"><input className="field" type="password" required value={password} autoComplete="current-password" onChange={e => setPassword(e.target.value)} /></Field>
            <label className="check"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> Keep me signed in on this device</label>
            <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
            {loginError && <div className="notice bad" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>{loginError}</div>}
            <a className="login-switch" href="/portal">Open MS Client</a>
          </form>
        </main>
      </div>
    );
  }

  /* ---------------- Workspace ---------------- */
  const current = NAV.find(n => n.name === tab)!;
  return (
    <div className="app">
      <aside className="rail">
        <div className="brand"><BrandMark logo={branding.logo} size={36} /><span>{branding.app_name}<small>{branding.company}</small></span></div>
        <nav className="rail-nav" aria-label="Admin sections">
          {NAV.map(({ name, icon: Icon }) => (
            <button key={name} className="rail-item" aria-current={tab === name ? 'page' : undefined} onClick={() => { setTab(name); setNotice(null); }}><Icon /><span>{name}</span></button>
          ))}
        </nav>
        <div className="rail-foot"><b>MS Cloud {branding.version}</b><br />{branding.company}</div>
      </aside>

      <main className="main">
        <header className="topbar">
          <span className="topbar-title">{branding.tagline}</span>
          <div className="topbar-actions">
            <a className="btn quiet sm" href="/portal" target="_blank" rel="noreferrer"><ExternalLink size={15} /><span>MS Client</span></a>
            <button className="btn quiet sm" onClick={() => { loadCustomers(); setTab(t => t); }}><RefreshCw size={15} /><span>Refresh</span></button>
            <button className="btn quiet sm" onClick={() => logout()}><LogOut size={15} /><span>Logout</span></button>
            <ThemeToggle />
          </div>
        </header>

        <div className="page">
          <div className="page-head"><h1>{tab}</h1><p>{current.info}</p></div>
          {defaultPw && tab !== 'About' && <div className="notice warn"><span><TriangleAlert size={15} style={{ verticalAlign: '-3px' }} /> You are using the first-run password. Open <button className="linkbtn" onClick={() => setTab('About')}>About</button> and set your own login ID and password.</span></div>}
          {notice && <div className={'notice ' + notice.kind} role={notice.kind === 'bad' ? 'alert' : 'status'}><span>{notice.text}</span><button onClick={() => setNotice(null)} aria-label="Dismiss message">×</button></div>}

          {tab === 'Overview' && <Overview req={req} />}
          {tab === 'Customers' && <Customers req={req} notify={notify} customers={customers} reload={loadCustomers} />}
          {tab === 'Gateways' && <Gateways req={req} notify={notify} customers={customers} />}
          {tab === 'Live Data' && <LiveData req={req} customers={customers} />}
          {tab === 'Dashboards' && <Dashboards req={req} notify={notify} customers={customers} />}
          {tab === 'About' && <About req={req} notify={notify} onBrandChange={reloadBranding}
            onCredentialsChanged={(t, u) => { store.set(TOKEN_KEY, t, !!localStorage.getItem(TOKEN_KEY)); store.set(USER_KEY, u, true); setToken(t); setDefaultPw(false); }} />}
        </div>
      </main>
    </div>
  );
}
