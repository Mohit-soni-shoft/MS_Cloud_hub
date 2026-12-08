'use client';
import { useState } from 'react';
import { Plus, X, Trash2, Pencil, Plug, PlugZap, FlaskConical } from 'lucide-react';
import { AnyRow, Field, StatusBadge, Lamp, fmtTime, ago } from '@/app/ui';
import { Req, usePolling } from '@/lib/api';

type Notify = (k: 'ok' | 'bad', t: string) => void;

/** Chip input: type a topic, press Enter or comma. One customer can listen to many topics. */
function TopicInput({ value, onChange, placeholder, max = 20 }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(/[,\n;]+/).map(x => x.trim().replace(/^\/+|\/+$/g, '')).filter(Boolean);
    if (parts.length) onChange(Array.from(new Set([...value, ...parts])).slice(0, max));
    setDraft('');
  };
  return (
    <div className="chips-box">
      {value.map(t => <span className="chip" key={t}>{t}<button type="button" onClick={() => onChange(value.filter(x => x !== t))} aria-label={`Remove ${t}`}><X size={12} /></button></span>)}
      <input value={draft} placeholder={value.length ? 'Add another topic' : (placeholder || 'e.g. ms900/plant1')} onChange={e => setDraft(e.target.value)} onBlur={add}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } else if (e.key === 'Backspace' && !draft && value.length) onChange(value.slice(0, -1)); }} />
    </div>
  );
}

const BLANK = { customer_id: '', name: 'MS-900 Gateway', broker_host: '', broker_port: '1883', tls: false, username: '', password: '', client_id: '', topics: ['ms900'] as string[], online_topics: [] as string[], connect: true };

function GatewayForm({ initial, customers, editing, onSubmit, onCancel }: { initial: AnyRow; customers: AnyRow[]; editing: boolean; onSubmit: (v: AnyRow) => void; onCancel?: () => void }) {
  const [v, setV] = useState<AnyRow>(initial);
  const set = (k: string, val: any) => setV(p => ({ ...p, [k]: val }));
  return (
    <form className="gw-form" onSubmit={e => { e.preventDefault(); onSubmit(v); }}>
      <div className="gw-col">
        <h3>Customer</h3>
        <Field label="Customer">
          <select className="field" required disabled={editing} value={v.customer_id} onChange={e => set('customer_id', e.target.value)}>
            <option value="">Select customer</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name} ({c.customer_id})</option>)}
          </select>
        </Field>
        <Field label="Gateway name"><input className="field" value={v.name} onChange={e => set('name', e.target.value)} /></Field>
        <Field label="Topics for this customer" hint="Press Enter after each one. The gateway listens to every topic and everything under it."><TopicInput value={v.topics} onChange={t => set('topics', t)} /></Field>
        <Field label="Online topic ID (optional)" hint="PLC shows Online only while this topic keeps sending a non-offline value (within the timeout). Payload OFFLINE / stopped / false / 0 = offline. Leave empty = any topic keeps it online. Example: plc-gateway-demo-741/device/state"><TopicInput value={v.online_topics || []} onChange={t => set('online_topics', t)} placeholder="e.g. ms900/status" max={5} /></Field>
      </div>
      <div className="gw-col">
        <h3>Broker</h3>
        <div className="two"><Field label="Host / IP"><input className="field" required value={v.broker_host} onChange={e => set('broker_host', e.target.value)} /></Field>
          <Field label="Port"><input className="field" type="number" value={v.broker_port} onChange={e => set('broker_port', e.target.value)} /></Field></div>
        <label className="check"><input type="checkbox" checked={!!v.tls} onChange={e => set('tls', e.target.checked)} /> Use TLS (secure connection)</label>
        <details className="adv"><summary>Broker login and client ID (optional)</summary>
          <Field label="MQTT username"><input className="field" value={v.username || ''} onChange={e => set('username', e.target.value)} /></Field>
          <Field label={editing ? 'New MQTT password' : 'MQTT password'} hint={editing ? 'Blank keeps the saved password' : undefined}><input className="field" type="password" autoComplete="new-password" value={v.password || ''} onChange={e => set('password', e.target.value)} /></Field>
          <Field label="Client ID" hint="Blank = generated"><input className="field" value={v.client_id || ''} onChange={e => set('client_id', e.target.value)} /></Field>
        </details>
        {!editing && <label className="check"><input type="checkbox" checked={!!v.connect} onChange={e => set('connect', e.target.checked)} /> Connect right after saving</label>}
        <div className="btn-row" style={{ marginTop: 6 }}><button className="btn">{editing ? 'Update gateway' : 'Save gateway'}</button>{onCancel && <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>}</div>
      </div>
    </form>
  );
}

export default function Gateways({ req, notify, customers }: { req: Req; notify: Notify; customers: AnyRow[] }) {
  const [gateways, setGateways] = useState<AnyRow[]>([]);
  const [edit, setEdit] = useState<AnyRow | null>(null);
  const [filter, setFilter] = useState('');
  const fail = (e: any) => notify('bad', e?.message || 'Something went wrong');
  const load = async () => { try { setGateways(await req('/api/gateways')); } catch (e) { fail(e); } };
  usePolling(load, 8000);

  async function create(v: AnyRow) {
    try {
      const g = await req('/api/gateways', { method: 'POST', body: JSON.stringify({ customer_id: Number(v.customer_id), name: v.name, broker_host: v.broker_host.trim(), broker_port: Number(v.broker_port) || 1883, username: v.username || null, password: v.password || null, client_id: v.client_id || null, base_topic: v.topics.join(','), online_topic: (v.online_topics || []).join(','), tls: v.tls }) });
      if (v.connect) await req(`/api/gateways/${g.id}/connect`, { method: 'POST' });
      notify('ok', v.connect ? 'Gateway saved and connecting.' : 'Gateway saved.'); await load();
    } catch (e) { fail(e); }
  }
  async function update(v: AnyRow) {
    try {
      const body: AnyRow = { name: v.name, broker_host: v.broker_host.trim(), broker_port: Number(v.broker_port) || 1883, username: v.username || '', client_id: v.client_id || undefined, base_topic: v.topics.join(','), online_topic: (v.online_topics || []).join(','), tls: !!v.tls };
      if (v.password) body.password = v.password;
      await req(`/api/gateways/${v.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setEdit(null); notify('ok', 'Gateway updated.'); await load();
    } catch (e) { fail(e); }
  }
  async function act(id: number, a: string) { try { await req(`/api/gateways/${id}/${a}`, { method: 'POST' }); await load(); } catch (e) { fail(e); } }
  async function test(id: number) { try { const d = await req(`/api/gateways/${id}/test`, { method: 'POST' }); notify(d.success ? 'ok' : 'bad', d.message + (d.hint ? ' ' + d.hint : '')); } catch (e) { fail(e); } }
  async function remove(id: number) {
    if (!window.confirm('Delete this gateway? Its topics and message log are removed too. The customer stays.')) return;
    try { await req(`/api/gateways/${id}`, { method: 'DELETE' }); notify('ok', 'Gateway deleted.'); await load(); } catch (e) { fail(e); }
  }
  const shown = gateways.filter(g => !filter || String(g.customer_id) === filter);

  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>Add gateway</h2></div>
        <GatewayForm initial={BLANK} customers={customers} editing={false} onSubmit={create} key={gateways.length} />
      </section>
      {edit && <section className="panel"><div className="panel-head"><h2>Edit {edit.name}</h2></div>
        <GatewayForm key={edit.id} initial={{ ...edit, broker_port: String(edit.broker_port), password: '', topics: edit.topics?.length ? edit.topics : [edit.base_topic], online_topics: edit.online_topics || [] }} customers={customers} editing onSubmit={update} onCancel={() => setEdit(null)} /></section>}
      <section className="panel">
        <div className="panel-head"><h2>Gateways</h2>
          <select className="field slim" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter by customer"><option value="">All customers</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="gw-list">
          {shown.map(g => (
            <article className="gw-card" key={g.id}>
              <div className="gw-top">
                <div><b>{g.name}</b><div className="muted small">{customers.find(c => c.id === g.customer_id)?.name || 'Customer ' + g.customer_id} · {g.broker_host}:{g.broker_port}{g.tls ? ' (TLS)' : ''}</div></div>
                <div className="gw-badges"><StatusBadge state={g.connection_state} /><span className="badge"><Lamp tone={g.plc_status === 'ONLINE' ? 'ok' : 'bad'} />PLC {g.plc_status === 'ONLINE' ? 'online' : 'offline'}</span></div>
              </div>
              <div className="chips-row">{(g.topics || [g.base_topic]).map((t: string) => <span className="chip ro" key={t}>{t}</span>)}</div>
              {g.online_topics?.length ? <div className="muted small">Online status from: {g.online_topics.map((t: string) => <span className="chip ro" key={t} style={{ marginLeft: 4 }}>{t}</span>)}</div> : null}
              {g.last_error ? <div className="err-line">{g.last_error}</div> : null}
              <div className="gw-meta small muted"><span>{g.messages_received || 0} messages</span>{g.online_topics?.length
                  ? <span title={fmtTime(g.last_online_at)}>Last online signal: {g.last_online_at ? ago(g.last_online_at) : 'none yet'}</span>
                  : <span title={fmtTime(g.last_message_at)}>Last data: {g.last_message_at ? ago(g.last_message_at) : 'none yet'}</span>}</div>
              <div className="btn-row">
                <button className="btn quiet sm" onClick={() => act(g.id, g.connection_state === 'connected' ? 'disconnect' : 'connect')}>{g.connection_state === 'connected' ? <><PlugZap size={14} /> Disconnect</> : <><Plug size={14} /> Connect</>}</button>
                <button className="btn quiet sm" onClick={() => test(g.id)}><FlaskConical size={14} /> Test</button>
                <button className="btn quiet sm" onClick={() => { setEdit(g); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil size={14} /> Edit</button>
                <button className="btn danger sm" onClick={() => remove(g.id)} aria-label="Delete gateway"><Trash2 size={14} /></button>
              </div>
            </article>
          ))}
          {!shown.length && <div className="empty">No gateways yet. Add one above.</div>}
        </div>
      </section>
    </>
  );
}
