// "Tell Buddy" (type or speak an entry), the day's summary, stock import, reorder draft and the demo simulator.
import React, { useEffect, useRef, useState } from 'react'
import { authed } from './auth.jsx'
import { Sheet } from './Udhaar.jsx'

export const DATA_EVENT = 'buddy-data' // something was saved: screens that show numbers reload
export const changed = () => window.dispatchEvent(new Event(DATA_EVENT))

const T = {
  en: { tell: 'Tell Buddy', hint: 'Ramesh ko 500 udhaar · 2 milk bika', go: 'OK', mic: 'Speak', listening: 'Listening…', noMic: 'Could not hear you. Type it instead.', yes: 'Yes, save', cancel: 'Cancel', saved: 'Saved', brief: 'Today’s summary', send: 'Share on WhatsApp',
    upload: 'Upload stock list (CSV)', cols: 'Columns: name, qty, price, reorder, expiry (YYYY-MM-DD)', found: (n) => `${n} items found`, saveAll: 'Add these items', reorder: 'Reorder list', noLow: 'Nothing is running low', open: 'Open WhatsApp',
    sim: 'Send a test event', not: 'Not saved', reply: 'Reply to a customer', asked: 'What did the customer ask?', make: 'Write reply', nAsk: 'Turn on notifications', nOn: 'Notifications are on', nBlocked: 'Notifications are blocked in the browser', urgent: (n) => (n ? `${n} needs your attention` : 'Something needs your attention'), ev: { 'payment.received': 'Payment received', 'edi.bounced': 'EDI bounced', 'settlement.short': 'Short settlement', 'chargeback.raised': 'Chargeback', 'device.battery_low': 'Low battery' } },
  hi: { tell: 'Buddy को बताइए', hint: 'रमेश को 500 उधार · 2 दूध बिके', go: 'ठीक', mic: 'बोलिए', listening: 'सुन रहा हूँ…', noMic: 'सुनाई नहीं दिया। लिखकर बताइए।', yes: 'हाँ, सेव करें', cancel: 'रद्द करें', saved: 'सेव हो गया', brief: 'आज का सार', send: 'WhatsApp पर भेजें',
    upload: 'स्टॉक सूची डालें (CSV)', cols: 'कॉलम: name, qty, price, reorder, expiry (YYYY-MM-DD)', found: (n) => `${n} सामान मिले`, saveAll: 'ये सामान जोड़ें', reorder: 'मंगाने की सूची', noLow: 'कुछ भी कम नहीं है', open: 'WhatsApp खोलें',
    sim: 'टेस्ट इवेंट भेजें', not: 'सेव नहीं किया', reply: 'ग्राहक को जवाब', asked: 'ग्राहक ने क्या पूछा?', make: 'जवाब लिखें', nAsk: 'नोटिफ़िकेशन चालू करें', nOn: 'नोटिफ़िकेशन चालू हैं', nBlocked: 'ब्राउज़र में नोटिफ़िकेशन बंद हैं', urgent: (n) => (n ? `${n} पर ध्यान दीजिए` : 'एक काम पर ध्यान दीजिए'), ev: { 'payment.received': 'पेमेंट आया', 'edi.bounced': 'EDI फेल', 'settlement.short': 'कम सेटलमेंट', 'chargeback.raised': 'चार्जबैक', 'device.battery_low': 'बैटरी कम' } },
}
const newId = () => globalThis.crypto?.randomUUID?.() || `r-${Date.now()}-${Math.random().toString(36).slice(2)}`
// Run exactly the proposal the merchant saw, through the same routes a tap uses.
async function save(p, id, lang) {
  if (p.action === 'given' || p.action === 'received') {
    const cid = p.id ?? (await authed('/merchant/udhaar/customers', { name: p.name }, lang)).id
    return authed('/merchant/udhaar/entries', { customer_id: cid, type: p.action, amount_paise: p.amount_paise, request_id: id }, lang)
  }
  return authed(`/merchant/shop/products/${p.id}/moves`, { type: p.action === 'sale' ? 'sale' : 'in', qty: p.qty, request_id: id }, lang)
}

// The merchant said an entry in the Buddy chat: show exactly what will be written, then save on yes.
export function EntryConfirm({ plan, lang, done }) {
  const t = T[lang] || T.en
  const [busy, setBusy] = useState(false)
  const req = useRef(newId())
  const yes = async () => {
    if (busy) return
    setBusy(true)
    try { await save(plan, req.current, lang); changed(); done(t.saved) } catch (e) { done(e.message) }
  }
  return (
    <Sheet title={plan.confirm} close={() => done(t.not)} closeLabel={t.cancel}>
      <div className="ud-form"><button className="cta" disabled={busy} onClick={yes}>{t.yes}</button></div>
    </Sheet>
  )
}

const canNotify = typeof window !== 'undefined' && 'Notification' in window

// While the app is open, a new urgent problem also shows as a device notification (if the merchant allowed it).
export function useUrgentNotices(lang) {
  const seen = useRef(null)
  useEffect(() => {
    const check = () => authed('/merchant/shop/today', undefined, lang).then((d) => {
      const urgent = d.alerts.filter((a) => a.urgent && a.event_id)
      if (seen.current && urgent.some((a) => !seen.current.has(a.key))) changed() // the Home screen reloads and shows it
      if (seen.current && canNotify && Notification.permission === 'granted') {
        urgent.filter((a) => !seen.current.has(a.key)).forEach((a) => { try { new Notification('Buddy', { body: (T[lang] || T.en).urgent(a.name || ''), tag: a.key }) } catch { /* some phones allow this only from an installed app */ } })
      }
      seen.current = new Set(urgent.map((a) => a.key))
    }).catch(() => {})
    check()
    const i = setInterval(check, 8000)
    return () => clearInterval(i)
  }, [lang])
}

export function NotifyButton({ lang }) {
  const t = T[lang] || T.en
  const [state, setState] = useState(canNotify ? Notification.permission : 'unsupported')
  if (state === 'unsupported') return null
  return (
    <div className="ud-add">
      <button className="pill-btn as-wide" disabled={state !== 'default'} onClick={() => Notification.requestPermission().then(setState)}>
        {state === 'granted' ? t.nOn : state === 'denied' ? t.nBlocked : t.nAsk}
      </button>
    </div>
  )
}

// A button that opens a ready-to-send draft. Nothing is sent from here.
function Draft({ path, label, empty, lang, send }) {
  const t = T[lang] || T.en
  const [d, setD] = useState(null)
  const [err, setErr] = useState('')
  const open = () => authed(`/merchant/shop/${path}?lang=${lang}`, undefined, lang).then((x) => { setD(x); setErr('') }).catch((e) => setErr(e.message))
  return (
    <div className="ud-add">
      <button className="pill-btn as-wide" onClick={open}>{label}</button>
      {err && <div className="ud-err" role="alert">{err}</div>}
      {d && (
        <Sheet title={label} close={() => setD(null)} closeLabel={t.cancel}>
          <div className="ud-form">
            <div className="as-text">{d.message || empty}</div>
            {d.message && <a className="cta as-link" href={d.whatsapp_link} target="_blank" rel="noopener noreferrer">{send}</a>}
          </div>
        </Sheet>
      )}
    </div>
  )
}
export const Reorder = ({ lang }) => { const t = T[lang] || T.en; return <Draft path="reorder" label={t.reorder} empty={t.noLow} lang={lang} send={t.open} /> }

export function ImportStock({ lang, done }) {
  const t = T[lang] || T.en
  const [view, setView] = useState(null) // { text, requestId, count, rows, errors }
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const pick = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setErr('')
    try {
      const text = await file.text(), requestId = newId().slice(0, 36)
      setView({ text, requestId, ...(await authed('/merchant/shop/import', { text, request_id: requestId }, lang)) })
    } catch (x) { setErr(x.message) }
  }
  const commit = async () => {
    setBusy(true)
    try { await authed('/merchant/shop/import', { text: view.text, request_id: view.requestId, commit: true }, lang); setView(null); await done(); changed() } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  return (
    <div className="ud-add">
      <label className="pill-btn as-wide">{t.upload}<input type="file" accept=".csv,text/csv" hidden onChange={pick} /></label>
      <div className="muted sm as-help">{t.cols}</div>
      {err && <div className="ud-err" role="alert">{err}</div>}
      {view && (
        <Sheet title={t.found(view.count)} close={() => setView(null)} closeLabel={t.cancel}>
          <div className="ud-form">
            {view.errors.map((x) => <div key={x} className="ud-err">{x}</div>)}
            {view.rows.slice(0, 6).map((r, i) => <div key={i} className="row between"><span>{r.name}</span><b>{r.qty}</b></div>)}
            {view.errors.length === 0 && view.count > 0 && <button className="cta" disabled={busy} onClick={commit}>{t.saveAll}</button>}
          </div>
        </Sheet>
      )}
    </div>
  )
}

export function Simulator({ lang }) {
  const t = T[lang] || T.en
  const [on, setOn] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => { authed('/merchant/shop/simulator', undefined, lang).then((r) => setOn(r.on)).catch(() => setOn(false)) }, [])
  if (!on) return null
  const send = (type) => authed('/merchant/shop/simulate', { type }, lang).then((r) => { setNote(r.status); changed() }).catch((e) => setNote(e.message))
  return (
    <div className="card">
      <b>{t.sim}</b>
      <div className="pills">{Object.entries(t.ev).map(([k, label]) => <button key={k} className="pill-btn" onClick={() => send(k)}>{label}</button>)}</div>
      {note && <div className="muted sm" role="status">{note}</div>}
    </div>
  )
}
