'use client';
import { useCallback, useState } from 'react';
import { ShieldCheck, Users } from 'lucide-react';
type Grant = { user_id: string; email: string; changed_at: string };
type Activity = {
  actor_id: string;
  target_id: string | null;
  event: 'granted' | 'revoked' | 'plan_changed' | 'receiver_changed';
  created_at: string;
};
const date = (time: string) => new Date(time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
export function BillingTeam() {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [email, setEmail] = useState(''),
    [target, setTarget] = useState('');
  const [issue, setIssue] = useState(''),
    [data, setData] = useState<{ grants: Grant[]; activity: Activity[] } | null>(null);
  const load = useCallback(async () => {
    const response = await fetch('/api/admin/billing', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok || !result.grants || !Array.isArray(result.activity))
      throw Error('Team unavailable. Check your permissions, billing deployment flags and migration.');
    setData(result);
  }, []);
  const update = async (action: 'grant' | 'revoke' | 'read', id?: string, who?: string) => {
    if (busy) return;
    if (
      action !== 'read' &&
      !window.confirm(
        `${action === 'grant' ? 'Grant subscription pricing, receiving UPI and review access to' : 'Revoke billing access for'} ${who} (${id})? This does not change the shop or platform admin role.`,
      )
    )
      return;
    setBusy(true);
    setIssue('');
    try {
      if (action !== 'read') {
        const r = await fetch('/api/admin/billing', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action, target: id, ...(action === 'grant' ? { email: who } : {}) }),
        });
        if (!r.ok)
          throw Error((await r.json()).error?.message || 'Could not confirm the change. Refresh first.');
        setEmail('');
        setTarget('');
      }
      await load();
    } catch (e) {
      setData(null);
      setIssue(e instanceof Error ? e.message : 'Unavailable. Refresh before retrying.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-extrabold">
            <Users size={19} className="text-indigo-600" />
            Billing team
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            Dedicated subscription admins can edit prices and the platform UPI ID and review purchases,
            without access to shop orders.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost min-h-10 px-3 text-sm"
          onClick={() => {
            if (!open) void update('read');
            setOpen(!open);
          }}
        >
          {open ? 'Close' : 'Manage team'}
        </button>
      </div>
      {open && (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-950">
            Grant only to trusted billing staff. Use a separate confirmed Auth account with a customer
            profile, no shop access and no platform admin role. They sign in through /admin/login. Never paste
            a password or API key.
          </div>
          {issue && (
            <p role="alert" className="text-sm text-red-700">
              {issue}
            </p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void update('read')}
            className="btn btn-ghost min-h-9 px-2 text-xs"
          >
            Refresh team
          </button>
          {data && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void update('grant', target.trim(), email.trim());
                }}
                className="grid items-end gap-3 sm:grid-cols-3"
              >
                <label className="text-xs font-bold">
                  Auth user ID
                  <input
                    className="input mt-1 w-full"
                    maxLength={36}
                    value={target}
                    placeholder="User UUID"
                    required
                    onChange={(e) => setTarget(e.target.value)}
                  />
                </label>
                <label className="text-xs font-bold">
                  Verified email
                  <input
                    type="email"
                    className="input mt-1 w-full"
                    maxLength={254}
                    value={email}
                    required
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary min-h-11 px-3 text-sm" disabled={busy}>
                  <ShieldCheck size={16} />
                  Grant billing access
                </button>
              </form>
              {data.grants.map((g) => (
                <div
                  key={g.user_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3"
                >
                  <div className="min-w-0 break-all text-sm font-bold">
                    {g.email}
                    <p className="font-mono text-xs font-normal text-neutral-600">
                      {g.user_id} · {date(g.changed_at)} IST
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost min-h-10 px-3 text-xs text-red-700"
                    disabled={busy}
                    onClick={() => void update('revoke', g.user_id, g.email)}
                  >
                    Revoke
                  </button>
                </div>
              ))}
              {!data.grants.length && <p className="text-sm text-neutral-600">No billing grants.</p>}
              <details>
                <summary className="cursor-pointer text-sm font-bold">Recent team and plan changes</summary>
                {data.activity.map((a, i) => (
                  <div key={i} className="break-all border-b py-2 text-xs">
                    {date(a.created_at)} IST · {a.event.replace('_', ' ')} · by {a.actor_id}
                    {a.target_id ? ' → ' + a.target_id : ''}
                  </div>
                ))}
              </details>
            </>
          )}
        </div>
      )}
    </section>
  );
}
