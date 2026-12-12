import React, {useEffect,useState} from 'react';
import { api, formatPaise } from '../lib/api.js';
export function CardSyncPanel() {
  const [status,setStatus] = useState<Awaited<ReturnType<typeof api.cardSyncStatus>> | null>(null);
  const [token,setToken] = useState('');
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const refresh = async () => { try { setStatus(await api.cardSyncStatus()); setError(''); } catch(e) { setError(e instanceof Error ? e.message : 'Card sync unavailable'); } };
  useEffect(() => { void refresh(); },[]);
  const action = async (work:()=>Promise<void>) => { setBusy(true); setError(''); try { await work(); await refresh(); } catch(e) { setError(e instanceof Error ? e.message : 'Request failed'); } finally { setBusy(false); } };
  return <section className="p-4 rounded-xl border border-slate-200 dark:border-[#313131] space-y-3">
    <h2 className="font-semibold">Automatic credit card tracking (beta)</h2>
    <p className="text-sm">Axis and ICICI purchase alerts with a recognized date and masked card number. Add your card with bank name and last four digits before enabling. Unsupported alerts, repayments and refunds are not automatically posted.</p>
    <p className="text-sm">{status?.connected ? 'Token active until '+status.expires_at?.slice(0,10) : 'Not connected'}</p>
    <div className="flex flex-wrap gap-3">
      <button type="button" disabled={busy} className="underline" onClick={()=>void action(async()=>{setToken((await api.createCardSyncToken()).token);})}>{status?.connected?'Replace token':'Create iPhone sync token'}</button>
      {status?.connected && <button type="button" disabled={busy} className="underline" onClick={()=>void action(async()=>{await api.revokeCardSyncToken();setToken('');})}>Revoke</button>}
      <button type="button" className="underline" onClick={()=>void refresh()}>Refresh</button>
    </div>
    {token && <div className="space-y-2"><p className="text-sm">Copy once into Shortcuts; do not share it. Replacing the token invalidates the old token.</p><input aria-label="Ingestion token" readOnly value={token} className="w-full border rounded p-2 font-mono text-xs"/><button type="button" className="underline" onClick={()=>setToken('')}>Hide token</button></div>}
    <details><summary className="cursor-pointer text-sm font-medium">iPhone setup</summary><p className="text-sm mt-2">Create a Messages personal automation for your bank sender. Use Get Contents of URL, POST JSON to {window.location.origin}/api/v1/card-sync/ingest. Header Authorization: Bearer YOUR_TOKEN. JSON field message: incoming message text (if available on your iOS version). Do not send OTPs. Test a sanitized alert before enabling. Select Run Immediately if available.</p></details>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {status?.alerts.map(a=><div key={a.id} className="border-t pt-2 text-sm"><div>{a.merchant} · {formatPaise(a.amount_paise)} · {a.bank} ••{a.last4} · {a.transaction_date}</div><div>{a.status}{a.reason?' — '+a.reason:''}</div>{a.status==='REVIEW'&&<><p className="text-xs">If not already recorded, add the transaction manually to the correct card before dismissing.</p><button type="button" disabled={busy} className="underline" onClick={()=>void action(async()=>{await api.dismissCardSyncAlert(a.id);})}>Dismiss</button></>}</div>)}
  </section>;
}
