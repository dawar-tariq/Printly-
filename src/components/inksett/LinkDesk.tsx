'use client';
import { useState } from 'react';
import { Smartphone, Mail } from 'lucide-react';
import { PrintlyMailDesk } from './MailDesk';
import { PairBox, Modal } from './Checkout';
export function LinkDesk({ shopId }: { shopId?: string }) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [code, setCode] = useState<{ code: string; expires: number }>();
  const [message, setMessage] = useState('');
  const [showMail, setShowMail] = useState(false);
  const phone = process.env.NEXT_PUBLIC_INKSETT_DESK === '1',
    gmail = process.env.NEXT_PUBLIC_INKSETT_GMAIL === '1';
  if ((!phone && !gmail) || process.env.NEXT_PUBLIC_PRINTLY_ISOLATED_TEST === '1') return null;
  const apk = process.env.NEXT_PUBLIC_INKSETT_APK;
  async function run(action: 'create' | 'revoke') {
    if (
      busy ||
      !window.confirm(
        action === 'create'
          ? 'Only pair your own receiving phone. This revokes the previous phone. If phone approvals are enabled, this phone can confirm credits for this account. Continue?'
          : 'Disconnect the phone and revoke unused codes?',
      )
    )
      return;
    setBusy(true);
    setMessage('');
    setCode(undefined);
    try {
      const res = await fetch('/api/inksett/link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, shopId: shopId || null }),
      });
      const body = await res.json();
      if (!res.ok) throw Error(body?.error?.message || 'Could not update access.');
      if (action === 'create') setCode(body);
      else setMessage('Phone access revoked.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Check your connection.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="ik-style ik-mail-tools" dir="ltr">
      {phone && (
        <button
          type="button"
          className="ik-link"
          onClick={() => {
            setCode(undefined);
            setMessage('');
            setOpen(true);
          }}
        >
          <Smartphone size={16} />
          Inksett Desk · {shopId ? 'Pair shop Android' : 'Pair admin Android'}
        </button>
      )}
      {gmail && (
        <button type="button" className="ik-link" onClick={() => setShowMail(true)}>
          <Mail size={16} />
          Gmail alerts · {shopId ? 'shop credits' : 'subscriptions'}
        </button>
      )}
      {gmail && showMail && (
        <PrintlyMailDesk key={shopId || 'admin'} shopId={shopId} close={() => setShowMail(false)} />
      )}
      {phone && open && (
        <Modal
          title={shopId ? 'Pair this shop' : 'Pair subscription admin'}
          onClose={() => !busy && setOpen(false)}
        >
          <PairBox
            code={code?.code}
            until={code?.expires}
            download={apk?.startsWith('https://') || apk === '/inksett-desk.apk' ? apk : undefined}
          />
          <p>
            One phone per account. Access lasts seven days. A new code disconnects the previous phone
            immediately.
          </p>
          <button type="button" className="ik-btn ik-main" disabled={busy} onClick={() => void run('create')}>
            Generate pairing code
          </button>
          <button type="button" className="ik-link" disabled={busy} onClick={() => void run('revoke')}>
            Disconnect phone
          </button>
          {message && <p role="status">{message}</p>}
        </Modal>
      )}
    </div>
  );
}
