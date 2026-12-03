// The shop's own stock, bills, alerts and today's numbers. All of it comes from the merchant service.
import React, { useEffect, useRef, useState } from 'react'
import { I } from './icons.jsx'
import { authed, getToken } from './auth.jsx'
import { MERCHANT_URL } from './config.js'
import { Sheet } from './Udhaar.jsx'
import { DATA_EVENT, changed, Reorder, ImportStock } from './Assist.jsx'

const T = {
  en: { today: 'Today', sales: 'Sales', got: 'Udhaar received', given: 'Udhaar given', todo: 'Needs you', clear: 'Nothing needs you right now', later: 'Not today', udhaar: 'Udhaar', done: 'Done', count: 'Count stock', off: 'Cannot reach the Buddy server.', stock: 'Stock', bills: 'Bills to pay', export: 'Download records (CSV)',
    addItem: 'Add item', item: 'Item name', price: 'Selling price ₹ (optional)', reorder: 'Alert when this many are left', save: 'Save', cancel: 'Cancel', sold: 'Sold', came: 'Stock came', less: 'Damaged or lost', undo: 'Undo last', qty: 'How many', expiry: 'Expiry date (optional)', noItems: 'No items yet', left: (n) => `${n} left`, low: 'low', exp: (n) => `${n} expiring`, gone: (n) => `${n} expired`,
    addBill: 'Add bill', payee: 'Pay to', amount: 'Amount ₹', due: 'Due date', paid: 'Mark paid', unpaid: 'Not paid', isPaid: 'Paid', noBills: 'No bills yet', bad: 'Check the number you typed.',
    inDays: (d) => (d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'Due today' : d === 1 ? 'Due tomorrow' : `Due in ${d} days`),
    a: { bill: (a) => [`Pay ${a.name}`, `${money(a.amount_paise)} · ${T.en.inDays(a.days_left)}`], expired: (a) => [`${a.name} has expired`, `${a.qty} to remove`], expiring: (a) => [`${a.name} expires soon`, `${a.qty} by ${a.date}`], low_stock: (a) => [`${a.name} is running out`, `${a.qty} left`], udhaar: (a) => [`${a.name} owes ${money(a.amount_paise)}`, `${a.days} days old`], 'payment.received': (a) => (a.name ? [`${a.name} paid ${money(a.amount_paise)}`, 'Udhaar updated'] : [`${money(a.amount_paise)} received`, 'What did you sell? Tell Buddy']), 'edi.bounced': (a) => ['Loan EDI bounced', money(a.amount_paise)], 'settlement.short': (a) => ['Settlement came short', money(a.amount_paise)], 'chargeback.raised': (a) => ['A customer raised a dispute', money(a.amount_paise)], 'device.battery_low': () => ['Soundbox battery is low', 'Charge or replace it'] } },
  hi: { today: 'आज', sales: 'बिक्री', got: 'उधार वापस मिला', given: 'उधार दिया', todo: 'आपका ध्यान चाहिए', clear: 'अभी कोई काम बाकी नहीं', later: 'आज नहीं', udhaar: 'उधार', done: 'देख लिया', count: 'गिनती करें', off: 'Buddy सर्वर से संपर्क नहीं हो रहा।', stock: 'स्टॉक', bills: 'देने वाले बिल', export: 'हिसाब डाउनलोड करें (CSV)',
    addItem: 'सामान जोड़िए', item: 'सामान का नाम', price: 'बेचने का दाम ₹ (ज़रूरी नहीं)', reorder: 'कितने बचने पर बताएँ', save: 'सेव करें', cancel: 'रद्द करें', sold: 'बिका', came: 'माल आया', less: 'खराब या गुम', undo: 'आखिरी हटाएँ', qty: 'कितने', expiry: 'एक्सपायरी तारीख (ज़रूरी नहीं)', noItems: 'अभी कोई सामान नहीं', left: (n) => `${n} बचे`, low: 'कम', exp: (n) => `${n} जल्दी एक्सपायर`, gone: (n) => `${n} एक्सपायर`,
    addBill: 'बिल जोड़िए', payee: 'किसे देना है', amount: 'रकम ₹', due: 'आखिरी तारीख', paid: 'चुका दिया', unpaid: 'बाकी करें', isPaid: 'चुकाया', noBills: 'अभी कोई बिल नहीं', bad: 'लिखा हुआ नंबर जाँचिए।',
    inDays: (d) => (d < 0 ? `${-d} दिन देर` : d === 0 ? 'आज देना है' : d === 1 ? 'कल देना है' : `${d} दिन बाकी`),
    a: { bill: (a) => [`${a.name} को पैसे दीजिए`, `${money(a.amount_paise)} · ${T.hi.inDays(a.days_left)}`], expired: (a) => [`${a.name} एक्सपायर हो गया`, `${a.qty} हटाइए`], expiring: (a) => [`${a.name} जल्दी एक्सपायर होगा`, `${a.qty} · ${a.date} तक`], low_stock: (a) => [`${a.name} खत्म होने वाला है`, `${a.qty} बचे`], udhaar: (a) => [`${a.name} से ${money(a.amount_paise)} लेने हैं`, `${a.days} दिन पुराना`], 'payment.received': (a) => (a.name ? [`${a.name} ने ${money(a.amount_paise)} दिए`, 'उधार अपडेट हो गया'] : [`${money(a.amount_paise)} आए`, 'क्या बिका? Buddy को बताइए']), 'edi.bounced': (a) => ['लोन EDI फेल हुई', money(a.amount_paise)], 'settlement.short': (a) => ['सेटलमेंट कम आया', money(a.amount_paise)], 'chargeback.raised': (a) => ['ग्राहक ने विवाद किया', money(a.amount_paise)], 'device.battery_low': () => ['साउंडबॉक्स की बैटरी कम', 'चार्ज करें या बदलें'] } },
}

const money = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const newId = () => globalThis.crypto?.randomUUID?.() || `r-${Date.now()}-${Math.random().toString(36).slice(2)}`
const toPaise = (s) => (s.trim() === '' ? 0 : /^\d{1,8}(\.\d{1,2})?$/.test(s.trim()) ? Math.round(Number(s) * 100) : null)
const toCount = (s) => (/^\d{1,5}$/.test(s.trim()) ? Number(s) : null)
const api = (path, body, lang) => authed(`/merchant/shop${path}`, body, lang)

function useData(path, lang, every) {
  const [data, setData] = useState(null)
  const [down, setDown] = useState(false)
  const load = () => (getToken() ? api(path, undefined, lang).then((d) => { setData(d); setDown(false) }).catch(() => setDown(true)) : Promise.resolve())
  useEffect(() => {
    load()
    window.addEventListener(DATA_EVENT, load)
    const i = every ? setInterval(load, every) : 0
    return () => { window.removeEventListener(DATA_EVENT, load); clearInterval(i) }
  }, [path])
  return { data, setData, down, load }
}

// One save at a time, with the server's own message shown when it refuses.
function useSave(after) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const run = async (fn) => {
    if (busy) return
    setBusy(true); setErr('')
    try { await fn(); await after(); changed() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return { busy, err, setErr, run }
}

// Home shows only what cannot wait. Everything else is answered when the merchant asks Buddy.
export function UrgentAlerts({ lang, go }) {
  const t = T[lang] || T.en
  const { data, down, load } = useData('/today', lang, 15000)
  const to = { bill: 'bills', expired: 'stock', low_stock: 'stock' }
  const urgent = down || !data ? [] : data.alerts.filter((a) => a.urgent && a.event_id) // payment problems only
  if (!urgent.length) return null
  const dismiss = (a) => (a.event_id ? api(`/events/${a.event_id}/done`, {}, lang) : api('/alerts/snooze', { key: a.key }, lang)).then(load).catch(() => {})
  return (
    <div className="card sh-urgent">
      {urgent.map((a) => {
        const [title, sub] = t.a[a.kind](a)
        return (
          <div key={a.key} className="line row between sh-alert">
            <button className="sh-go" onClick={() => to[a.kind] && go(to[a.kind])}><span className="red">{title}</span><span className="muted sm">{sub}</span></button>
            <button className="pill-btn" onClick={() => dismiss(a)}>{a.event_id ? t.done : t.later}</button>
          </div>
        )
      })}
    </div>
  )
}

export function ShopLinks({ lang, go }) {
  const t = T[lang] || T.en
  return (
    <div className="card">
      {[['udhaar', t.udhaar], ['stock', t.stock], ['bills', t.bills]].map(([k, label]) => (
        <button key={k} className="line row between sh-go sh-nav" onClick={() => go(k)}><span>{label}</span><I.Chev size={14} /></button>
      ))}
    </div>
  )
}

function Page({ title, back, children }) {
  return (
    <div className="screen">
      <div className="hdr"><button className="icon-btn" onClick={back} aria-label="Back"><I.Back size={22} /></button><b>{title}</b><span style={{ width: 22 }} /></div>
      {children}
    </div>
  )
}

export async function downloadRecords() {
  const r = await fetch(`${MERCHANT_URL}/merchant/shop/export.csv`, { headers: { Authorization: `Bearer ${getToken()}` } })
  if (!r.ok) throw new Error(`Error ${r.status}`)
  const url = URL.createObjectURL(await r.blob())
  const a = Object.assign(document.createElement('a'), { href: url, download: 'buddy-records.csv' })
  a.click()
  URL.revokeObjectURL(url)
}
export const exportLabel = (lang) => (T[lang] || T.en).export

export function Stock({ lang, back }) {
  const t = T[lang] || T.en
  const { data, down, load } = useData('/products', lang)
  const { busy, err, setErr, run } = useSave(load)
  const [open, setOpen] = useState(null)
  const [form, setForm] = useState(null) // new item
  const [move, setMove] = useState(null) // { id, name, type, qty, expiry, requestId }
  const close = () => { setForm(null); setMove(null); setErr('') }
  const error = err && <div className="ud-err" role="alert">{err}</div>

  const saveItem = (e) => {
    e.preventDefault()
    const price = toPaise(form.price), reorder = form.reorder.trim() === '' ? 0 : toCount(form.reorder), qty = form.qty.trim() === '' ? 0 : toCount(form.qty)
    if (price === null || reorder === null || qty === null) return setErr(t.bad)
    run(async () => {
      const p = await api('/products', { name: form.name, price_paise: price, reorder_level: reorder }, lang)
      if (qty > 0) await api(`/products/${p.id}/moves`, { type: 'in', qty, expiry: form.expiry || null, request_id: form.requestId }, lang)
      setForm(null)
    })
  }
  const saveMove = (e) => {
    e.preventDefault()
    const qty = toCount(move.qty)
    if (qty === null || (qty === 0 && move.type !== 'count')) return setErr(t.bad)
    run(async () => {
      if (move.type === 'count') await api(`/products/${move.id}/count`, { count: qty, request_id: move.requestId }, lang)
      else await api(`/products/${move.id}/moves`, { type: move.type, qty, expiry: move.expiry || null, request_id: move.requestId }, lang)
      setMove(null)
    })
  }
  const input = (obj, set, key, label, extra) => <input placeholder={label} aria-label={label} value={obj[key]} onChange={(e) => set({ ...obj, [key]: e.target.value, requestId: newId() })} {...extra} />

  return (
    <Page title={t.stock} back={back}>
      {down ? <div className="card center-card"><div className="muted">{t.off}</div><button className="cta" onClick={load}>↻</button></div> : data && (
        <>
          {!form && !move && error}
          <div className="card">
            {data.length === 0 && <div className="muted sm">{t.noItems}</div>}
            {data.map((p) => (
              <div key={p.id} className="line">
                <button className="ud-line row between" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                  <span><span>{p.name}</span><span className="muted sm">{[p.low && t.low, p.expired > 0 && t.gone(p.expired), p.expiring > 0 && t.exp(p.expiring), p.price_paise > 0 && money(p.price_paise)].filter(Boolean).join(' · ')}</span></span>
                  <b className={p.low || p.expired ? 'red' : ''}>{t.left(p.stock)}</b>
                </button>
                {open === p.id && (
                  <div className="pills">
                    {[['sale', t.sold], ['in', t.came], ['less', t.less], ['count', t.count]].map(([type, label]) => <button key={type} className="pill-btn" onClick={() => setMove({ id: p.id, name: p.name, type, label, qty: type === 'sale' ? '1' : '', expiry: '', requestId: newId() })}>{label}</button>)}
                    <button className="pill-btn" disabled={busy} onClick={() => run(() => api(`/products/${p.id}/undo`, {}, lang))}>{t.undo}</button>
                  </div>
                )}
              </div>
            ))}
          </div>
          <div className="ud-add"><button className="cta" onClick={() => { setErr(''); setForm({ name: '', price: '', reorder: '', qty: '', expiry: '', requestId: newId() }) }}>{t.addItem}</button></div>
          <Reorder lang={lang} />
          <ImportStock lang={lang} done={load} />
        </>
      )}
      {form && (
        <Sheet title={t.addItem} close={close} closeLabel={t.cancel}>
          <form className="ud-form" onSubmit={saveItem}>
            {input(form, setForm, 'name', t.item, { required: true, autoFocus: true, maxLength: 60 })}
            {input(form, setForm, 'qty', t.qty, { inputMode: 'numeric' })}
            {input(form, setForm, 'price', t.price, { inputMode: 'decimal' })}
            {input(form, setForm, 'reorder', t.reorder, { inputMode: 'numeric' })}
            <label className="muted sm">{t.expiry}{input(form, setForm, 'expiry', t.expiry, { type: 'date' })}</label>
            {error}
            <button className="cta" disabled={busy}>{t.save}</button>
          </form>
        </Sheet>
      )}
      {move && (
        <Sheet title={`${move.label} · ${move.name}`} close={close} closeLabel={t.cancel}>
          <form className="ud-form" onSubmit={saveMove}>
            {input(move, setMove, 'qty', t.qty, { required: true, autoFocus: true, inputMode: 'numeric' })}
            {move.type === 'in' && <label className="muted sm">{t.expiry}{input(move, setMove, 'expiry', t.expiry, { type: 'date' })}</label>}
            {error}
            <button className="cta" disabled={busy}>{t.save}</button>
          </form>
        </Sheet>
      )}
    </Page>
  )
}

export function Bills({ lang, back }) {
  const t = T[lang] || T.en
  const { data, down, load } = useData('/bills', lang)
  const { busy, err, setErr, run } = useSave(load)
  const [form, setForm] = useState(null)
  const req = useRef(newId())
  const save = (e) => {
    e.preventDefault()
    const paise = toPaise(form.amount)
    if (!paise) return setErr(t.bad)
    run(async () => { await api('/bills', { name: form.name, amount_paise: paise, due: form.due, request_id: req.current }, lang); req.current = newId(); setForm(null) })
  }
  const field = (key, label, extra) => <input required placeholder={label} aria-label={label} value={form[key]} onChange={(e) => { req.current = newId(); setForm({ ...form, [key]: e.target.value }) }} {...extra} />
  const error = err && <div className="ud-err" role="alert">{err}</div>
  return (
    <Page title={t.bills} back={back}>
      {down ? <div className="card center-card"><div className="muted">{t.off}</div><button className="cta" onClick={load}>↻</button></div> : data && (
        <>
          {!form && error}
          <div className="card">
            {data.length === 0 && <div className="muted sm">{t.noBills}</div>}
            {data.map((b) => (
              <div key={b.id} className="line">
                <div className="row between"><span>{b.name}</span><b className={b.paid ? 'green' : b.days_left <= 0 ? 'red' : ''}>{money(b.amount_paise)}</b></div>
                <div className="row between">
                  <span className="muted sm">{b.paid ? t.isPaid : `${t.inDays(b.days_left)} · ${b.due}`}</span>
                  <button className="pill-btn" disabled={busy} onClick={() => run(() => api(`/bills/${b.id}/paid?paid=${!b.paid}`, {}, lang))}>{b.paid ? t.unpaid : t.paid}</button>
                </div>
              </div>
            ))}
          </div>
          <div className="ud-add"><button className="cta" onClick={() => { setErr(''); setForm({ name: '', amount: '', due: '' }) }}>{t.addBill}</button></div>
        </>
      )}
      {form && (
        <Sheet title={t.addBill} close={() => { setForm(null); setErr('') }} closeLabel={t.cancel}>
          <form className="ud-form" onSubmit={save}>
            {field('name', t.payee, { autoFocus: true, maxLength: 60 })}
            {field('amount', t.amount, { inputMode: 'decimal' })}
            <label className="muted sm">{t.due}{field('due', t.due, { type: 'date' })}</label>
            {error}
            <button className="cta" disabled={busy}>{t.save}</button>
          </form>
        </Sheet>
      )}
    </Page>
  )
}
