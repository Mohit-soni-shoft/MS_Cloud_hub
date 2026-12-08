'use client';
import { useState } from 'react';
import { Users, ShieldCheck, RadioTower, Server, Tags, LayoutDashboard } from 'lucide-react';
import { AnyRow, Lamp } from '@/app/ui';
import { Req, usePolling } from '@/lib/api';

// One small request every 20 seconds: cheap enough to run on a small cloud server.
export default function Overview({ req }: { req: Req }) {
  const [o, setO] = useState<AnyRow>({});
  usePolling(async () => { try { setO(await req('/api/overview')); } catch { /* shown by other screens */ } }, 20000);
  const tiles: [string, any, any, string?][] = [
    ['Customers', o.customers, Users, `${o.active_customers ?? 0} active`],
    ['Gateways', o.gateways, RadioTower, `${o.connected_gateways ?? 0} connected to broker`],
    ['PLC online', o.online_gateways, Server, 'Sending fresh data'],
    ['PLC offline', o.offline_gateways, Server, 'No data in the last minute'],
    ['Topics', o.topics, Tags, 'Found automatically'],
    ['Dashboards', o.dashboards, LayoutDashboard, 'Across all customers'],
  ];
  return (
    <>
      <div className="stats">
        {tiles.map(([label, val, Icon, sub]) => (
          <div className="stat" key={label}>
            <div className="stat-top"><span>{label}</span><Icon size={18} /></div>
            <div className="stat-value">{val ?? 0}</div>
            <div className="stat-sub">{sub}</div>
          </div>
        ))}
      </div>
      <section className="panel">
        <div className="panel-head"><h2>How to add a new plant</h2></div>
        <ol className="steps">
          <li><b>Customers</b>: create the customer and copy the login that is generated.</li>
          <li><b>Gateways</b>: add the broker details and one or more topics for that customer, then connect.</li>
          <li><b>Live Data</b>: pick the customer and check that every topic shows a value.</li>
          <li><b>Dashboards</b>: add animated widgets for the topics and publish to the MS Client.</li>
        </ol>
        <p className="small muted" style={{ margin: '14px 0 0' }}><ShieldCheck size={13} style={{ verticalAlign: '-2px' }} /> <Lamp tone="ok" /> Only the newest 5 messages per topic are stored, so the database stays small.</p>
      </section>
    </>
  );
}
