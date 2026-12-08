'use client';
import { useState } from 'react';
import { Plus, Eye, EyeOff, Copy } from 'lucide-react';
import { AnyRow, Field, StatusBadge } from '@/app/ui';
import { Req, copyText } from '@/lib/api';

type Notify = (k: 'ok' | 'bad', t: string) => void;
const EMPTY = { cid: '', customer_id: '', username: '', password: '' };

export default function Customers({ req, notify, customers, reload }: { req: Req; notify: Notify; customers: AnyRow[]; reload: () => Promise<void> }) {
  const [form, setForm] = useState({ name: '', email: '', site: '', username: '', password: '' });
  const [created, setCreated] = useState<AnyRow | null>(null);
  const [cred, setCred] = useState(EMPTY);
  const [pw, setPw] = useState<Record<number, string | null>>({});   // undefined = hidden
  const fail = (e: any) => notify('bad', e?.message || 'Something went wrong');

  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body: AnyRow = { name: form.name, email: form.email || null, site: form.site || null };
      if (form.username) body.username = form.username;
      if (form.password) body.password = form.password;
      setCreated(await req('/api/customers', { method: 'POST', body: JSON.stringify(body) }));
      setForm({ name: '', email: '', site: '', username: '', password: '' }); await reload();
    } catch (err) { fail(err); }
  }
  async function reveal(id: number) {
    if (id in pw) { setPw(({ [id]: _, ...rest }) => rest); return; }
    try { const d = await req(`/api/customers/${id}/password`); setPw(p => ({ ...p, [id]: d.password })); } catch (err) { fail(err); }
  }
  async function revealAll() {
    const next: Record<number, string | null> = {};
    await Promise.all(customers.map(async c => { try { next[c.id] = (await req(`/api/customers/${c.id}/password`)).password; } catch { /* skip */ } }));
    setPw(next);
  }
  async function copy(text: string, what: string) { const ok = await copyText(text); notify(ok ? 'ok' : 'bad', ok ? `${what} copied` : 'Could not copy'); }
  async function saveCred(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body: AnyRow = {};
      if (cred.customer_id) body.customer_id = cred.customer_id;
      if (cred.username) body.username = cred.username;
      if (cred.password) body.password = cred.password;
      const d = await req(`/api/customers/${cred.cid}/credentials`, { method: 'PATCH', body: JSON.stringify(body) });
      notify('ok', `Saved. Customer ID ${d.customer_id}, login ${d.login_username}`);
      setPw({}); setCred(EMPTY); await reload();
    } catch (err) { fail(err); }
  }
  async function setStatus(id: number, status: string) {
    try { await req(`/api/customers/${id}/status?status_value=${status}`, { method: 'PATCH' }); notify('ok', status === 'disabled' ? 'Customer disabled. They can no longer sign in.' : 'Customer enabled.'); await reload(); } catch (err) { fail(err); }
  }
  async function archive(id: number) {
    if (!window.confirm('Archive this customer? Their login stops working. Gateways and data are kept.')) return;
    try { await req(`/api/customers/${id}`, { method: 'DELETE' }); notify('ok', 'Customer archived. Data is kept.'); await reload(); } catch (err) { fail(err); }
  }

  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>New customer</h2></div>
        <form className="form-grid" onSubmit={add}>
          <Field label="Company / customer name"><input className="field" required placeholder="e.g. Shree Steel Works" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Plant / site"><input className="field" placeholder="Optional" value={form.site} onChange={e => setForm({ ...form, site: e.target.value })} /></Field>
          <Field label="Contact email"><input className="field" placeholder="Optional" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Login ID" hint="Blank = generated from the customer ID"><input className="field" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} /></Field>
          <Field label="Password" hint="Blank = a strong one is generated"><input className="field" autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></Field>
          <button className="btn"><Plus size={16} /> Create customer</button>
        </form>
        {created && (
          <div className="credbox" role="status">
            <b>Customer created. These details stay visible in the customer list.</b>
            <dl><dt>Customer ID</dt><dd>{created.customer_id}</dd><dt>Login ID</dt><dd>{created.login_username}</dd><dt>Password</dt><dd>{created.temporary_password}</dd></dl>
            <button className="btn quiet sm" onClick={() => setCreated(null)}>Close</button>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Customers</h2><button className="btn quiet sm" onClick={revealAll}><Eye size={14} /> Show all passwords</button></div>
        <div className="tablewrap">
          <table className="table">
            <thead><tr><th>Customer ID</th><th>Name</th><th>Login ID</th><th>Password</th><th>Status</th><th>Gateways</th><th>Dashboards</th><th>Actions</th></tr></thead>
            <tbody>
              {customers.map(c => (
                <tr key={c.id}>
                  <td className="id"><span className="copyable" title="Copy" onClick={() => copy(c.customer_id, 'Customer ID')}>{c.customer_id}</span></td>
                  <td>{c.name}{c.site ? <small className="cell-sub">{c.site}</small> : null}</td>
                  <td className="id"><span className="copyable" title="Copy" onClick={() => c.login_username && copy(c.login_username, 'Login ID')}>{c.login_username || '—'}</span></td>
                  <td>
                    <span className="pwcell">
                      <code className="pw">{c.id in pw ? (pw[c.id] ?? 'Not stored') : '••••••••'}</code>
                      <button className="icon-btn sm" onClick={() => reveal(c.id)} aria-label={c.id in pw ? 'Hide password' : 'Show password'}>{c.id in pw ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                      {c.id in pw && pw[c.id] ? <button className="icon-btn sm" onClick={() => copy(pw[c.id] as string, 'Password')} aria-label="Copy password"><Copy size={14} /></button> : null}
                    </span>
                    {!c.has_password && <small className="cell-sub">Set it once under Credentials</small>}
                  </td>
                  <td><StatusBadge state={c.status} /></td><td>{c.gateways}</td><td>{c.dashboards}</td>
                  <td><div className="btn-row">
                    <button className="btn quiet sm" onClick={() => setCred({ cid: String(c.id), customer_id: c.customer_id, username: '', password: '' })}>Credentials</button>
                    <button className="btn quiet sm" onClick={() => setStatus(c.id, c.status === 'active' ? 'disabled' : 'active')}>{c.status === 'active' ? 'Disable' : 'Enable'}</button>
                    <button className="btn danger sm" onClick={() => archive(c.id)}>Archive</button>
                  </div></td>
                </tr>
              ))}
              {!customers.length && <tr><td colSpan={8} className="empty">No customers yet. Create the first one above.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {cred.cid && (
        <section className="panel">
          <div className="panel-head"><h2>Change customer ID, login ID or password</h2></div>
          <form className="form-grid" onSubmit={saveCred}>
            <Field label="Customer ID"><input className="field" value={cred.customer_id} onChange={e => setCred({ ...cred, customer_id: e.target.value })} /></Field>
            <Field label="New login ID" hint="Blank keeps the current one"><input className="field" value={cred.username} onChange={e => setCred({ ...cred, username: e.target.value })} /></Field>
            <Field label="New password" hint="At least 10 characters. Blank keeps the current one"><input className="field" minLength={10} autoComplete="new-password" value={cred.password} onChange={e => setCred({ ...cred, password: e.target.value })} /></Field>
            <div className="btn-row"><button className="btn">Save</button><button type="button" className="btn quiet" onClick={() => setCred(EMPTY)}>Cancel</button></div>
          </form>
        </section>
      )}
    </>
  );
}
