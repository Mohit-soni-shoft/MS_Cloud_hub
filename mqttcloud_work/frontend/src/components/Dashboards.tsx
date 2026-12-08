'use client';
import { useState } from 'react';
import { Plus, Trash2, Copy, Pencil, Wand2 } from 'lucide-react';
import { AnyRow, Field, Lamp } from '@/app/ui';
import { Req, usePolling } from '@/lib/api';
import { ACCENTS, Widget, WidgetCfg, WIDGET_KINDS, suggestWidget, useTopicHistory } from './widgets';

type Notify = (k: 'ok' | 'bad', t: string) => void;
type Draft = { id?: number; title: string; widgets: WidgetCfg[]; published: boolean; enabled: boolean };

export default function Dashboards({ req, notify, customers }: { req: Req; notify: Notify; customers: AnyRow[] }) {
  const [cid, setCid] = useState('');
  const [list, setList] = useState<AnyRow[]>([]);
  const [topics, setTopics] = useState<AnyRow[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const history = useTopicHistory(topics);
  const fail = (e: any) => notify('bad', e?.message || 'Something went wrong');

  const load = async () => {
    try { const [d, t] = await Promise.all([req(`/api/dashboards?customer_id=${cid}`), req(`/api/mqtt/topics?customer_id=${cid}`)]); setList(d); setTopics(t.filter((x: AnyRow) => x.id > 0)); } catch (e) { fail(e); }
  };
  usePolling(load, 6000, !!cid, cid);

  const patch = async (id: number, body: AnyRow, msg: string) => { try { await req(`/api/dashboards/${id}`, { method: 'PATCH', body: JSON.stringify(body) }); notify('ok', msg); await load(); } catch (e) { fail(e); } };
  async function remove(d: AnyRow) {
    if (!window.confirm(`Delete dashboard "${d.title}"? This cannot be undone.`)) return;
    try { await req(`/api/dashboards/${d.id}`, { method: 'DELETE' }); notify('ok', 'Dashboard deleted.'); if (draft?.id === d.id) setDraft(null); await load(); } catch (e) { fail(e); }
  }
  async function save() {
    if (!draft) return;
    try {
      const widgets = draft.widgets.map(w => ({ ...w, min: Number(w.min ?? 0), max: Number(w.max ?? 100) }));
      if (draft.id) await req(`/api/dashboards/${draft.id}`, { method: 'PATCH', body: JSON.stringify({ title: draft.title, widgets }) });
      else await req('/api/dashboards', { method: 'POST', body: JSON.stringify({ customer_id: Number(cid), title: draft.title, widgets, published: draft.published, enabled: draft.enabled }) });
      notify('ok', 'Dashboard saved.'); setDraft(null); await load();
    } catch (e) { fail(e); }
  }
  const setW = (i: number, patchObj: Partial<WidgetCfg>) => setDraft(d => d && ({ ...d, widgets: d.widgets.map((w, k) => k === i ? { ...w, ...patchObj } : w) }));

  return (
    <>
      <section className="panel">
        <div className="picker">
          <label className="f"><span>Customer</span>
            <select className="field" value={cid} onChange={e => { setCid(e.target.value); setDraft(null); setList([]); setTopics([]); }}>
              <option value="">Select a customer</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          {cid && !draft && <button className="btn" onClick={() => setDraft({ title: 'Plant dashboard', widgets: [], published: false, enabled: true })}><Plus size={16} /> New dashboard</button>}
        </div>
        {!cid && <div className="empty">Choose a customer to see and build their dashboards.</div>}
      </section>

      {cid && !draft && (
        <section className="panel">
          <div className="panel-head"><h2>Dashboards</h2></div>
          <div className="dash-list">
            {list.map(d => (
              <article className={'dash-card' + (d.enabled ? '' : ' off')} key={d.id}>
                <div><b>{d.title}</b><div className="muted small">{d.widgets?.length || 0} widgets</div>
                  <div className="gw-badges" style={{ marginTop: 6 }}>
                    <span className="badge"><Lamp tone={d.enabled ? 'ok' : 'off'} />{d.enabled ? 'Enabled' : 'Disabled'}</span>
                    <span className="badge"><Lamp tone={d.published ? 'ok' : 'off'} />{d.published ? 'Published' : 'Draft'}</span></div></div>
                <div className="btn-row">
                  <button className="btn quiet sm" onClick={() => setDraft({ id: d.id, title: d.title, widgets: d.widgets || [], published: d.published, enabled: d.enabled })}><Pencil size={14} /> Edit</button>
                  <button className="btn quiet sm" onClick={() => patch(d.id, { enabled: !d.enabled }, d.enabled ? 'Dashboard disabled. The customer no longer sees it.' : 'Dashboard enabled.')}>{d.enabled ? 'Disable' : 'Enable'}</button>
                  <button className="btn quiet sm" onClick={() => patch(d.id, { published: !d.published }, d.published ? 'Dashboard unpublished.' : 'Published to the MS Client.')}>{d.published ? 'Unpublish' : 'Publish'}</button>
                  <button className="btn danger sm" onClick={() => remove(d)} aria-label="Delete dashboard"><Trash2 size={14} /></button>
                </div>
              </article>
            ))}
            {!list.length && <div className="empty">No dashboards for this customer yet. Select New dashboard to start.</div>}
          </div>
        </section>
      )}

      {cid && draft && (
        <>
          <section className="panel">
            <div className="panel-head"><h2>{draft.id ? 'Edit dashboard' : 'New dashboard'}</h2>
              <div className="btn-row"><button className="btn" onClick={save}>Save dashboard</button><button className="btn quiet" onClick={() => setDraft(null)}>Cancel</button></div></div>
            <Field label="Dashboard title"><input className="field" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></Field>
            {!draft.id && <div className="btn-row" style={{ marginTop: 12 }}>
              <label className="check"><input type="checkbox" checked={draft.published} onChange={e => setDraft({ ...draft, published: e.target.checked })} /> Publish to the customer when saved</label></div>}
            <div className="wd-edit-list">
              {draft.widgets.map((w, i) => (
                <div className="wd-edit" key={i}>
                  <Field label="Topic">
                    <select className="field" value={w.topic_id ?? ''} onChange={e => { const t = topics.find(x => x.id === Number(e.target.value)); setW(i, { topic_id: t?.id, title: w.title || t?.name }); }}>
                      <option value="">Select topic</option>{topics.map(t => <option key={t.id} value={t.id}>{t.name} ({t.topic})</option>)}</select></Field>
                  <Field label="Animation">
                    <select className="field" value={w.type} onChange={e => setW(i, { type: e.target.value })}>{WIDGET_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}: {k.hint}</option>)}</select></Field>
                  <Field label="Title"><input className="field" value={w.title || ''} onChange={e => setW(i, { title: e.target.value })} /></Field>
                  <Field label="Unit"><input className="field" value={w.unit || ''} placeholder="°C, bar, %" onChange={e => setW(i, { unit: e.target.value })} /></Field>
                  <Field label="Min"><input className="field" type="number" value={w.min ?? 0} onChange={e => setW(i, { min: Number(e.target.value) })} /></Field>
                  <Field label="Max"><input className="field" type="number" value={w.max ?? 100} onChange={e => setW(i, { max: Number(e.target.value) })} /></Field>
                  <Field label="Colour"><select className="field" value={w.color || 'teal'} onChange={e => setW(i, { color: e.target.value })}>{Object.keys(ACCENTS).map(c => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}</select></Field>
                  <div className="btn-row wd-edit-actions">
                    <button className="btn quiet sm" onClick={() => setDraft({ ...draft, widgets: [...draft.widgets.slice(0, i + 1), { ...w }, ...draft.widgets.slice(i + 1)] })} aria-label="Duplicate widget"><Copy size={14} /></button>
                    <button className="btn danger sm" onClick={() => setDraft({ ...draft, widgets: draft.widgets.filter((_, k) => k !== i) })} aria-label="Remove widget"><Trash2 size={14} /></button></div>
                </div>
              ))}
              {!draft.widgets.length && <div className="empty">No widgets yet. Add one, or add every topic at once.</div>}
            </div>
            <div className="btn-row" style={{ marginTop: 14 }}>
              <button className="btn quiet" disabled={!topics.length} onClick={() => setDraft({ ...draft, widgets: [...draft.widgets, { type: 'gauge', topic_id: topics[0]?.id, title: topics[0]?.name, min: 0, max: 100, color: 'teal' }] })}><Plus size={15} /> Add widget</button>
              <button className="btn quiet" disabled={!topics.length} onClick={() => setDraft({ ...draft, widgets: topics.map(suggestWidget) })}><Wand2 size={15} /> Add every topic</button>
            </div>
            {!topics.length && <p className="small muted">This customer has no topics yet. Connect a gateway under Gateways; topics appear when data arrives.</p>}
          </section>
          <section className="panel">
            <div className="panel-head"><h2>Live preview</h2><span className="muted">Exactly what the customer will see</span></div>
            <div className="wd-grid">
              {draft.widgets.map((w, i) => <Widget key={i} cfg={w} topic={topics.find(t => t.id === w.topic_id)} history={w.topic_id ? history[w.topic_id] : []} />)}
              {!draft.widgets.length && <div className="empty">The preview appears here.</div>}
            </div>
          </section>
        </>
      )}
    </>
  );
}
