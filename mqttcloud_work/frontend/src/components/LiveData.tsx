'use client';
import { useMemo, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { AnyRow, Lamp, fmtTime, ago, qualityTone } from '@/app/ui';
import { Req, usePolling } from '@/lib/api';

export default function LiveData({ req, customers }: { req: Req; customers: AnyRow[] }) {
  const [cid, setCid] = useState('');
  const [topics, setTopics] = useState<AnyRow[]>([]);
  const [messages, setMessages] = useState<AnyRow[]>([]);
  const [gateways, setGateways] = useState<AnyRow[]>([]);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const [err, setErr] = useState('');

  // Nothing is loaded until a customer is chosen, so this page costs the server nothing while idle.
  usePolling(async () => {
    try {
      const [t, m, g] = await Promise.all([req(`/api/mqtt/topics?customer_id=${cid}`), req(`/api/mqtt/messages?customer_id=${cid}&limit=500`), req(`/api/gateways?customer_id=${cid}`)]);
      setTopics(t); setMessages(m); setGateways(g); setErr('');
    } catch (e: any) { setErr(e.message); }
  }, 5000, !!cid, cid);

  const logs = useMemo(() => {
    const by: Record<string, AnyRow[]> = {};
    for (const m of messages) (by[m.gateway_id + '|' + m.topic] ||= []).push(m);
    return by;
  }, [messages]);
  const shown = topics.filter(t => !q || (t.topic + ' ' + t.name).toLowerCase().includes(q.toLowerCase()));
  const customer = customers.find(c => String(c.id) === cid);

  return (
    <>
      <section className="panel">
        <div className="picker">
          <label className="f"><span>Customer</span>
            <select className="field" value={cid} onChange={e => { setCid(e.target.value); setTopics([]); setMessages([]); setGateways([]); }}>
              <option value="">Select a customer to see their topics</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name} ({c.customer_id})</option>)}
            </select></label>
          {cid && <label className="f"><span>Search topics</span><input className="field" value={q} placeholder="Name or topic path" onChange={e => setQ(e.target.value)} /></label>}
        </div>
        {!cid && <div className="empty">Choose a customer. Their gateways, topics and the last 5 messages of each topic appear here.</div>}
      </section>

      {cid && (
        <>
          {err && <div className="notice bad"><span>{err}</span></div>}
          <div className="gw-strip">
            {gateways.map(g => (
              <div className="gw-chip" key={g.id}><Lamp tone={g.plc_status === 'ONLINE' ? 'ok' : 'bad'} /><div><b>{g.name}</b><small>PLC {g.plc_status === 'ONLINE' ? 'online' : 'offline'} · {g.topics?.length || 1} topic{(g.topics?.length || 1) > 1 ? 's' : ''} · {g.last_message_at ? ago(g.last_message_at) : 'no data'}</small></div></div>
            ))}
            {!gateways.length && <div className="muted small">{customer?.name} has no gateway yet. Add one under Gateways.</div>}
          </div>
          <section className="panel">
            <div className="panel-head"><h2>{customer?.name}: topics</h2><span className="muted">Refreshes every 5 seconds. Only the newest 5 messages per topic are kept.</span></div>
            <div className="topic-list">
              {shown.map(t => {
                const log = logs[t.gateway_id + '|' + t.topic] || [];
                const isOpen = !!open[t.id];
                return (
                  <article className="topic-card" key={t.id}>
                    <button className="topic-head" onClick={() => setOpen({ ...open, [t.id]: !isOpen })} aria-expanded={isOpen}>
                      <div className="topic-name"><b>{t.name}</b><code>{t.topic}</code></div>
                      <div className="topic-val">{String(t.live_value ?? t.value ?? '—')}</div>
                      <div className="topic-state">
                        <span className="badge"><Lamp tone={t.plc_status === 'ONLINE' ? 'ok' : 'bad'} />{t.plc_status === 'ONLINE' ? 'Online' : 'Offline'}</span>
                        <span className="badge"><Lamp tone={qualityTone(t.quality)} />{t.quality || '—'}</span>
                        <small className="muted" title={fmtTime(t.last_seen)}>{t.last_seen ? ago(t.last_seen) : 'no data'}</small>
                      </div>
                      <ChevronDown size={16} className={'chev' + (isOpen ? ' open' : '')} />
                    </button>
                    {isOpen && (
                      <div className="topic-log">
                        {log.length ? <table className="table mini"><thead><tr><th>Received</th><th>Payload</th></tr></thead><tbody>{log.map(m => <tr key={m.id}><td className="id">{fmtTime(m.received_at)}</td><td><code>{m.payload}</code></td></tr>)}</tbody></table> : <div className="muted small">No stored messages for this topic.</div>}
                      </div>
                    )}
                  </article>
                );
              })}
              {!shown.length && <div className="empty">{topics.length ? 'No topic matches your search.' : 'No data received yet. Check that the gateway is connected and publishing to one of its topics.'}</div>}
            </div>
          </section>
        </>
      )}
    </>
  );
}
