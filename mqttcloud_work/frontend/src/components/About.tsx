'use client';
import { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { AnyRow, BrandMark, Field } from '@/app/ui';
import { Req } from '@/lib/api';

type Notify = (k: 'ok' | 'bad', t: string) => void;

export default function About({ req, notify, onBrandChange, onCredentialsChanged }: { req: Req; notify: Notify; onBrandChange: () => void; onCredentialsChanged: (token: string, username: string) => void }) {
  const [info, setInfo] = useState<AnyRow>({});
  const [company, setCompany] = useState(''); const [tagline, setTagline] = useState('');
  const [logo, setLogo] = useState<string | null>(null);
  const [acct, setAcct] = useState({ current: '', username: '', password: '', confirm: '' });
  const fail = (e: any) => notify('bad', e?.message || 'Something went wrong');

  useEffect(() => { req('/api/about').then(d => { setInfo(d); setCompany(d.company); setTagline(d.tagline); setLogo(d.logo); setAcct(a => ({ ...a, username: d.admin_username })); }).catch(fail); }, []);

  function pick(file?: File) {
    if (!file) return;
    if (file.size > 500_000) { notify('bad', 'Logo is larger than 500 KB. Use a smaller image.'); return; }
    const r = new FileReader(); r.onload = () => setLogo(String(r.result)); r.readAsDataURL(file);
  }
  async function saveAbout(e: React.FormEvent) {
    e.preventDefault();
    try {
      await req('/api/about', { method: 'PATCH', body: JSON.stringify({ company, tagline, ...(logo ? (logo !== info.logo ? { logo } : {}) : { remove_logo: true }) }) });
      notify('ok', 'About details saved.'); onBrandChange();
      setInfo(await req('/api/about'));
    } catch (err) { fail(err); }
  }
  async function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (acct.password && acct.password !== acct.confirm) { notify('bad', 'The two new passwords do not match.'); return; }
    try {
      const body: AnyRow = { current_password: acct.current };
      if (acct.username && acct.username !== info.admin_username) body.new_username = acct.username;
      if (acct.password) body.new_password = acct.password;
      const d = await req('/api/auth/change-credentials', { method: 'POST', body: JSON.stringify(body) });
      onCredentialsChanged(d.access_token, d.username);
      setInfo((i: AnyRow) => ({ ...i, admin_username: d.username })); setAcct({ current: '', username: d.username, password: '', confirm: '' });
      notify('ok', 'Sign-in details saved. Use them next time you log in.');
    } catch (err) { fail(err); }
  }

  return (
    <div className="about-grid">
      <section className="panel">
        <div className="panel-head"><h2>Company and logo</h2></div>
        <form className="stack" onSubmit={saveAbout}>
          <div className="logo-pick">
            <div className="logo-preview"><BrandMark logo={logo} size={56} /></div>
            <div className="btn-row">
              <label className="btn quiet sm" style={{ cursor: 'pointer' }}><Upload size={14} /> Upload logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={e => pick(e.target.files?.[0])} /></label>
              {logo && <button type="button" className="btn quiet sm" onClick={() => setLogo(null)}>Remove logo</button>}
            </div>
            <small className="muted">Use the MS-900 logo. PNG, JPG, WEBP or SVG, up to 500 KB. It shows on both login screens.</small>
          </div>
          <Field label="Company name"><input className="field" required value={company} onChange={e => setCompany(e.target.value)} /></Field>
          <Field label="Tagline"><input className="field" value={tagline} onChange={e => setTagline(e.target.value)} /></Field>
          <div><button className="btn">Save about</button></div>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head"><h2>Admin sign-in</h2></div>
        <form className="stack" onSubmit={saveAccount}>
          <Field label="Login ID"><input className="field" autoComplete="username" value={acct.username} onChange={e => setAcct({ ...acct, username: e.target.value })} /></Field>
          <Field label="New password" hint="At least 10 characters. Blank keeps the current one"><input className="field" type="password" minLength={10} autoComplete="new-password" value={acct.password} onChange={e => setAcct({ ...acct, password: e.target.value })} /></Field>
          {acct.password && <Field label="Repeat new password"><input className="field" type="password" autoComplete="new-password" value={acct.confirm} onChange={e => setAcct({ ...acct, confirm: e.target.value })} /></Field>}
          <Field label="Current password" hint="Needed to confirm any change"><input className="field" type="password" required autoComplete="current-password" value={acct.current} onChange={e => setAcct({ ...acct, current: e.target.value })} /></Field>
          <div><button className="btn">Save sign-in details</button></div>
        </form>
      </section>

      <section className="panel about-wide">
        <div className="panel-head"><h2>MS Cloud {info.version || '2.5.0'}</h2></div>
        <dl className="facts">
          <dt>Made by</dt><dd>{info.company || 'Mohit Soni Innovation'}</dd>
          <dt>PLC counts as online</dt><dd>When data arrived in the last {info.plc_timeout_seconds ?? 60} seconds</dd>
          <dt>Message log</dt><dd>Newest {info.message_log_limit ?? 5} messages per topic. Older ones are deleted automatically.</dd>
          <dt>Use</dt><dd>Monitoring only. Never rely on this software for PLC safety or control.</dd>
        </dl>
      </section>
    </div>
  );
}
