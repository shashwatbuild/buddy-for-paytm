// Udhaar: real records kept by the merchant service. Nothing here is demo data, and nothing is faked
// when the service is unreachable.
import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { I } from './icons.jsx'
import { MERCHANT_URL } from './config.js'

const T = {
  en: { title: 'Udhaar', pending: 'Money pending', from: (n) => `from ${n} customer${n === 1 ? '' : 's'}`, none: 'No udhaar pending', late: (n) => `${n} overdue`, open: 'Open udhaar book',
    off: 'Cannot reach the Buddy server, so udhaar records are not shown.', retry: 'Try again', add: 'Add udhaar', name: 'Customer name', phone: 'Mobile (optional)', amount: 'Amount ₹', save: 'Save',
    got: 'Got money', gave: 'Gave more', remind: 'Remind', history: 'History', undo: 'Undo', days: (n) => `${n} day${n === 1 ? '' : 's'} old`, clear: 'All paid', send: 'Open WhatsApp', cancel: 'Cancel',
    bad: 'Enter an amount like 500 or 450.50', given: 'Given', received: 'Received', empty: 'No customers yet', emptySub: 'Add your first udhaar. Buddy will track it and help you collect it.', newT: 'New udhaar', who: 'Who took udhaar?', all: 'All', lateTab: 'Overdue', paidTab: 'Paid', nothing: 'Nothing here.', full: 'Full amount', today: 'Added today', reminded: 'Reminder drafted', close: 'Close' },
  hi: { title: 'उधार', pending: 'बाकी पैसा', from: (n) => `${n} ग्राहकों से`, none: 'कोई उधार बाकी नहीं', late: (n) => `${n} पुराने`, open: 'उधार खाता खोलिए',
    off: 'Buddy सर्वर से संपर्क नहीं हो रहा, इसलिए उधार नहीं दिख रहा।', retry: 'फिर कोशिश करें', add: 'उधार जोड़िए', name: 'ग्राहक का नाम', phone: 'मोबाइल (ज़रूरी नहीं)', amount: 'रकम ₹', save: 'सेव करें',
    got: 'पैसा मिला', gave: 'और दिया', remind: 'याद दिलाएँ', history: 'हिसाब', undo: 'हटाएँ', days: (n) => `${n} दिन पुराना`, clear: 'पूरा चुका दिया', send: 'WhatsApp खोलें', cancel: 'रद्द करें',
    bad: 'रकम ऐसे लिखिए: 500 या 450.50', given: 'दिया', received: 'मिला', empty: 'अभी कोई ग्राहक नहीं', emptySub: 'पहला उधार जोड़िए। Buddy हिसाब रखेगा और पैसा वापस लाने में मदद करेगा।', newT: 'नया उधार', who: 'किसने उधार लिया?', all: 'सभी', lateTab: 'पुराने', paidTab: 'चुकाए', nothing: 'यहाँ कुछ नहीं है।', full: 'पूरी रकम', today: 'आज जोड़ा', reminded: 'याद दिलाने का संदेश', close: 'बंद करें' },
}

const money = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const newId = () => (globalThis.crypto?.randomUUID?.() || `r-${Date.now()}-${Math.random().toString(36).slice(2)}`)
const toPaise = (s) => (/^\d{1,8}(\.\d{1,2})?$/.test(s.trim()) && Number(s) > 0 ? Math.round(Number(s) * 100) : null)

async function api(path, body, lang) {
  const r = await fetch(`${MERCHANT_URL}/merchant/udhaar${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.detail?.[lang === 'hi' ? 'message_hi' : 'message'] || `Error ${r.status}`)
  return j
}

function useSummary(mid, lang) {
  const [data, setData] = useState(null)
  const [down, setDown] = useState(false)
  const load = () => api(`?mid=${encodeURIComponent(mid)}`, undefined, lang).then((d) => { setData(d); setDown(false) }).catch(() => setDown(true))
  useEffect(() => { load() }, [mid])
  return { data, down, load }
}

export function UdhaarCard({ mid, lang, onOpen }) {
  const t = T[lang] || T.en
  const { data, down } = useSummary(mid, lang)
  return (
    <button className="card ud-card row between" onClick={onOpen}>
      <span>
        <b>{t.title}</b>
        <span className="muted sm">{down ? t.off : !data ? '…' : data.total_paise > 0 ? `${money(data.total_paise)} · ${t.from(data.owing_count)}` : t.none}</span>
      </span>
      <I.Chev size={16} />
    </button>
  )
}

// Same bottom sheet as the app's "send a photo" sheet.
function Sheet({ title, close, closeLabel, children }) {
  return createPortal(
    <div className="attach-sheet ud-veil" onClick={close}>
      <div className="as-card" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="as-h">{title}</div>
        {children}
        <button type="button" className="as-cancel" onClick={close}>{closeLabel}</button>
      </div>
    </div>, document.querySelector('.phone') || document.body)
}

export default function Udhaar({ mid, shop, lang, back }) {
  const t = T[lang] || T.en
  const { data, down, load } = useSummary(mid, lang)
  const [form, setForm] = useState({ name: '', phone: '', amount: '' })
  const [act, setAct] = useState(null) // { id, type, amount, requestId }
  const [draft, setDraft] = useState(null) // { id, message, whatsapp_link }
  const [hist, setHist] = useState(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(false)
  const newReq = useRef(newId()) // kept until the save succeeds, so a retry cannot record twice

  const run = async (fn) => {
    if (busy) return
    setBusy(true); setErr('')
    try { await fn(); await load() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  const addNew = (e) => {
    e.preventDefault()
    const paise = toPaise(form.amount)
    if (!paise) return setErr(t.bad)
    run(async () => {
      const c = await api('/customers', { mid, name: form.name, phone: form.phone || null }, lang)
      await api('/entries', { mid, customer_id: c.id, type: 'given', amount_paise: paise, request_id: newReq.current }, lang)
      newReq.current = newId(); setForm({ name: '', phone: '', amount: '' }); setAdding(false); setOpen(c.id)
    })
  }
  const saveAct = (e) => {
    e.preventDefault()
    const paise = toPaise(act.amount)
    if (!paise) return setErr(t.bad)
    run(async () => {
      await api('/entries', { mid, customer_id: act.id, type: act.type, amount_paise: paise, request_id: act.requestId }, lang)
      setAct(null); setHist(null); setDraft(null)
    })
  }
  const remind = (c) => run(async () => setDraft({ id: c.id, ...(await api(`/customers/${c.id}/reminder`, { mid, lang, shop_name: shop }, lang)) }))
  const history = (id) => run(async () => setHist(hist?.id === id ? null : await api(`/customers/${id}?mid=${encodeURIComponent(mid)}`, undefined, lang)))
  const undo = (entry, id) => run(async () => { await api(`/entries/${entry}/void?mid=${encodeURIComponent(mid)}`, {}, lang); setHist(await api(`/customers/${id}?mid=${encodeURIComponent(mid)}`, undefined, lang)) })

  const closeAdd = () => { setAdding(false); setErr('') }
  const closeAct = () => { setAct(null); setErr('') }
  const who = act && data?.customers.find((c) => c.id === act.id)
  const error = err && <div className="ud-err" role="alert">{err}</div>

  return (
    <div className="screen">
      <div className="hdr">
        <button className="icon-btn" onClick={back} aria-label="Back"><I.Back size={22} /></button>
        <b>{t.title}</b>
        <span style={{ width: 22 }} />
      </div>
      {down ? (
        <div className="card center-card"><div className="muted">{t.off}</div><button className="cta" onClick={load}>{t.retry}</button></div>
      ) : !data ? null : (
        <>
          <div className="card loan">
            <div className="muted">{t.pending}</div>
            <div className="big">{money(data.total_paise)}</div>
            <div className="muted sm">{t.from(data.owing_count)}{data.overdue_count > 0 && ` · ${t.late(data.overdue_count)}`}</div>
          </div>
          {!adding && !act && error}
          <div className="card">
            {data.customers.length === 0 && <div className="muted sm">{t.empty}</div>}
            {data.customers.map((c) => (
              <div key={c.id} className="line">
                <button className="ud-line row between" aria-expanded={open === c.id} onClick={() => { setOpen(open === c.id ? null : c.id); setDraft(null); setHist(null) }}>
                  <span><span>{c.name}</span><span className="muted sm">{c.balance_paise <= 0 ? t.clear : c.age_days === 0 ? t.today : t.days(c.age_days)}</span></span>
                  <b className={c.balance_paise <= 0 ? 'green' : c.overdue ? 'red' : ''}>{money(c.balance_paise)}</b>
                </button>
                {open === c.id && (
                  <>
                    <div className="pills">
                      {c.balance_paise > 0 && <button className="pill-btn" onClick={() => setAct({ id: c.id, type: 'received', amount: String(c.balance_paise / 100), requestId: newId() })}>{t.got}</button>}
                      <button className="pill-btn" onClick={() => setAct({ id: c.id, type: 'given', amount: '', requestId: newId() })}>{t.gave}</button>
                      {c.balance_paise > 0 && <button className="pill-btn" disabled={busy} onClick={() => remind(c)}>{t.remind}</button>}
                      <button className="pill-btn" disabled={busy} onClick={() => history(c.id)}>{t.history}</button>
                    </div>
                    {draft?.id === c.id && (
                      <div className="ud-draft"><div className="muted sm">{draft.message}</div><a className="cta" href={draft.whatsapp_link} target="_blank" rel="noopener noreferrer">{t.send}</a></div>
                    )}
                    {hist?.id === c.id && hist.entries.map((x) => (
                      <div key={x.id} className="row between ud-hist">
                        <span className="muted sm">{t[x.type]} · {new Date(x.created_at).toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' })}</span>
                        <span><b>{money(x.amount_paise)}</b><button className="pill-btn" disabled={busy} onClick={() => undo(x.id, c.id)}>{t.undo}</button></span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="ud-add"><button className="cta" onClick={() => { setErr(''); setAdding(true) }}>{t.add}</button></div>
        </>
      )}

      {adding && (
        <Sheet title={t.add} close={closeAdd} closeLabel={t.cancel}>
          <form className="ud-form" onSubmit={addNew}>
            <input autoFocus required maxLength={60} placeholder={t.name} aria-label={t.name} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input inputMode="tel" placeholder={t.phone} aria-label={t.phone} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <input required inputMode="decimal" placeholder={t.amount} aria-label={t.amount} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            {error}
            <button className="cta" disabled={busy}>{t.save}</button>
          </form>
        </Sheet>
      )}
      {act && who && (
        <Sheet title={`${act.type === 'received' ? t.got : t.gave} · ${who.name}`} close={closeAct} closeLabel={t.cancel}>
          <form className="ud-form" onSubmit={saveAct}>
            <input autoFocus inputMode="decimal" placeholder={t.amount} aria-label={t.amount} value={act.amount} onChange={(e) => setAct({ ...act, amount: e.target.value, requestId: newId() })} />
            {error}
            <button className="cta" disabled={busy}>{t.save}</button>
          </form>
        </Sheet>
      )}
    </div>
  )
}
