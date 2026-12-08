'use client';
import { useEffect, useMemo, useState } from 'react';
import { LogOut, RefreshCw, Cpu } from 'lucide-react';
import { AnyRow, ThemeToggle, Lamp, Field, BrandMark, ago, fmtTime } from '../ui';
import { API, makeRequest, store, useBranding, usePolling } from '@/lib/api';
import { Widget, WidgetCfg, isOn, suggestWidget, useTopicHistory } from '@/components/widgets';

const TOKEN_KEY = 'msclient-token', USER_KEY = 'msclient-user';

/** Animated sample values for the login screen only. */
function DemoPanel() {
  const [t, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT(x => x + 1), 1800); return () => clearInterval(id); }, []);
  const wave = (a: number, b: number, ph: number) => Math.round(a + (b - a) * (0.5 + 0.5 * Math.sin(t * 0.7 + ph)));
  const rows: [WidgetCfg, AnyRow][] = [
    [{ type: 'gauge', title: 'Pressure', unit: 'bar', min: 0, max: 10 }, { live_value: wave(3, 8, 0) }],
    [{ type: 'tank', title: 'Tank level', unit: '%', min: 0, max: 100 }, { live_value: wave(25, 90, 2) }],
    [{ type: 'motor', title: 'Pump motor' }, { live_value: t % 6 < 4 ? 1 : 0 }],
  ];
  return <div className="demo-panel" aria-hidden="true">{rows.map(([cfg, topic], i) => <Widget key={i} cfg={cfg} topic={topic} demo />)}</div>;
}

function cpuChips(topics: AnyRow[]) {
  const seen = new Map<number, { enableTopic?: AnyRow; any: boolean }>();
  for (const t of topics) {
    const m = /cpu[\s_\-/]*0*([1-9])(?![0-9])/i.exec(t.topic); if (!m) continue;
    const n = Number(m[1]); const cur = seen.get(n) || { any: false };
    cur.any = true; if (/enable/i.test(t.topic) && !cur.enableTopic) cur.enableTopic = t;
    seen.set(n, cur);
  }
  return Array.from(seen.entries()).sort((a, b) => a[0] - b[0]).map(([n, v]) => ({ n, state: v.enableTopic ? (isOn(v.enableTopic.live_value) ? 'Enabled' : 'Disabled') : 'Reporting', tone: v.enableTopic ? (isOn(v.enableTopic.live_value) ? 'ok' : 'off') : 'ok' }));
}

export default function Portal() {
  const [branding] = useBranding();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [keep, setKeep] = useState(false);
  const [token, setToken] = useState('');
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<AnyRow>({});
  const [dashboards, setDashboards] = useState<AnyRow[]>([]);
  const [topics, setTopics] = useState<AnyRow[]>([]);
  const [gateways, setGateways] = useState<AnyRow[]>([]);
  const [tags, setTags] = useState<AnyRow[]>([]);
  const [active, setActive] = useState(0);
  const [err, setErr] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const history = useTopicHistory(topics);

  const logout = () => { store.del(TOKEN_KEY); setToken(''); setPassword(''); setDashboards([]); setTopics([]); setGateways([]); setErr(''); setUpdatedAt(null); };
  const req = useMemo(() => makeRequest(token, () => { logout(); setLoginErr('Your session ended. Please sign in again.'); }), [token]);

  useEffect(() => {
    setUsername(store.get(USER_KEY) || '');
    const saved = store.get(TOKEN_KEY);
    if (!saved) { setReady(true); return; }
    makeRequest(saved)('/api/auth/me').then(d => { if (d.role === 'customer') { setMe(d); setToken(saved); } else store.del(TOKEN_KEY); }).catch(() => store.del(TOKEN_KEY)).finally(() => setReady(true));
  }, []);

  async function login(e: React.FormEvent) {
    e.preventDefault(); setLoginErr(''); setBusy(true);
    try {
      const r = await fetch(API + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: username.trim(), password }) });
      const d = await r.json();
      if (!r.ok) throw new Error(typeof d.detail === 'string' ? d.detail : 'Login failed');
      if (d.role !== 'customer') throw new Error('This login belongs to an administrator.');
      store.set(USER_KEY, username.trim(), true); store.set(TOKEN_KEY, d.access_token, keep);
      setMe(await makeRequest(d.access_token)('/api/auth/me')); setToken(d.access_token);
    } catch (e: any) { setLoginErr(e.message); } finally { setBusy(false); }
  }

  usePolling(async () => {
    try {
      const [d, t, g] = await Promise.all([req('/api/dashboards'), req('/api/mqtt/topics'), req('/api/gateways')]);
      setDashboards(d); setTopics(t); setGateways(g);
      if (d.some((x: AnyRow) => (x.widgets || []).some((w: AnyRow) => w.tag_id && !w.topic_id))) setTags(await req('/api/tags'));
      setErr(''); setUpdatedAt(new Date().toISOString());
    } catch (e: any) { setErr(e.message); }
  }, 4000, !!token);

  const findTopic = (w: AnyRow) => {
    if (w.topic_id) return topics.find(t => t.id === w.topic_id);
    if (w.tag_id) { const tag = tags.find(x => x.id === w.tag_id); return tag ? topics.find(t => t.topic === tag.topic) : undefined; }
    return undefined;
  };

  if (!ready) return <div className="splash"><BrandMark logo={branding.logo} size={48} /></div>;

  /* ---------------- Login ---------------- */
  if (!token) {
    return (
      <div className="login client">
        <aside className="login-side">
          <div className="brand"><BrandMark logo={branding.logo} size={40} /><span>MS Client<small>{branding.company}</small></span></div>
          <div><h2>Your plant, live.</h2><p>See the latest values, motors, tanks and connection status from your site on any device.</p></div>
          <DemoPanel />
          <div className="login-lamps"><div><Lamp tone="ok" /> Live values</div><div><Lamp tone="ok" /> PLC and CPU status</div><div><Lamp tone="ok" /> Works on mobile</div></div>
        </aside>
        <main className="login-main">
          <div className="login-theme"><ThemeToggle /></div>
          <form className="login-card" onSubmit={login}>
            <div className="login-brand-small"><div className="brand"><BrandMark logo={branding.logo} size={36} /><span>MS Client</span></div></div>
            <h1>Customer sign in</h1>
            <p>Use the Customer ID or login ID and the password from your administrator.</p>
            <Field label="Customer ID or login ID"><input className="field" required value={username} autoComplete="username" onChange={e => setUsername(e.target.value)} /></Field>
            <Field label="Password"><input className="field" type="password" required value={password} autoComplete="current-password" onChange={e => setPassword(e.target.value)} /></Field>
            <label className="check"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> Keep me signed in on this device</label>
            <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Open my dashboard'}</button>
            {loginErr && <div className="notice bad" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>{loginErr}</div>}
          </form>
        </main>
      </div>
    );
  }

  /* ---------------- Dashboard ---------------- */
  const online = gateways.filter(g => g.plc_status === 'ONLINE').length;
  const cpus = cpuChips(topics);
  const dash = dashboards[Math.min(active, Math.max(0, dashboards.length - 1))];
  const fallback: WidgetCfg[] = topics.map(suggestWidget);

  return (
    <div>
      <header className="portal-top">
        <div className="brand"><BrandMark logo={branding.logo} size={34} /><span className="brand-text">{me.customer_name || 'MS Client'}<small>{me.site || branding.company}</small></span></div>
        <div className="topbar-actions">
          <span className="live" role="status"><Lamp tone={err ? 'bad' : 'ok'} />{err ? 'Connection problem' : 'Live · ' + ago(updatedAt)}</span>
          <button className="btn quiet sm" onClick={() => window.location.reload()}><RefreshCw size={15} /><span>Refresh</span></button>
          <button className="btn quiet sm" onClick={logout}><LogOut size={15} /><span>Logout</span></button>
          <ThemeToggle />
        </div>
      </header>

      <div className="page">
        {err && <div className="notice bad" role="alert"><span>{err}. Retrying automatically.</span></div>}

        <section className="status-strip" aria-label="Plant status">
          <div className={'status-main ' + (online ? 'ok' : 'bad')}>
            <Lamp tone={online ? 'ok' : 'bad'} />
            <div><b>{gateways.length ? (online ? 'PLC online' : 'PLC offline') : 'No gateway yet'}</b><small>{gateways.length ? `${online} of ${gateways.length} gateway${gateways.length > 1 ? 's' : ''} sending data` : 'Your administrator has not connected a gateway'}</small></div>
          </div>
          {gateways.map(g => (
            <div className="status-gw" key={g.id}><Lamp tone={g.plc_status === 'ONLINE' ? 'ok' : 'bad'} /><div><b>{g.name}</b><small title={fmtTime(g.last_message_at)}>{g.plc_status === 'ONLINE' ? 'Online' : 'Offline'} · {g.last_message_at ? ago(g.last_message_at) : 'no data yet'}</small></div></div>
          ))}
          {cpus.length > 0 && <div className="cpu-row" aria-label="CPU status">{cpus.map(c => <span className={'cpu-chip ' + c.tone} key={c.n}><Cpu size={14} />CPU {c.n}<b>{c.state}</b></span>)}</div>}
        </section>

        {dashboards.length > 1 && <div className="pills" role="tablist">{dashboards.map((d, i) => <button key={d.id} role="tab" aria-selected={i === active} className={'pill' + (i === active ? ' on' : '')} onClick={() => setActive(i)}>{d.title}</button>)}</div>}

        {dash ? (
          <section className="dash">
            <h2>{dash.title}</h2>
            {(dash.widgets || []).length ? <div className="wd-grid">{dash.widgets.map((w: AnyRow, i: number) => { const t = findTopic(w); return <Widget key={i} cfg={w as WidgetCfg} topic={t} history={t ? history[t.id] : []} />; })}</div> : <div className="panel"><div className="empty">This dashboard has no widgets yet.</div></div>}
          </section>
        ) : topics.length ? (
          <section className="dash">
            <h2>Live data</h2><p className="muted" style={{ margin: '-6px 0 12px' }}>Your administrator has not published a dashboard yet. Showing every value received.</p>
            <div className="wd-grid">{fallback.map((w, i) => { const t = topics.find(x => x.id === w.topic_id); return <Widget key={i} cfg={w} topic={t} history={t ? history[t.id] : []} />; })}</div>
          </section>
        ) : <div className="panel"><div className="empty">No data received yet. Please contact your administrator.</div></div>}
        <p className="small muted foot-note">Last refresh: {updatedAt ? fmtTime(updatedAt) : '—'} · Monitoring only</p>
      </div>
    </div>
  );
}
