// Showcase below the app: Buddy on WhatsApp as its own phone, with the agent mesh that works behind it.
// WhatsApp does only what Buddy inside the app does not: summaries pushed to the merchant, supplier orders,
// bill photos, shipping, ads and catalog. Questions and entries stay in the app.
// PROTOTYPE: nothing goes to WhatsApp. Summary, reorder and catalog use the shop's real
// records; shipping, ads and bill reading are hardcoded (README "What is simulated"). BUDDY_SIMULATOR=1 only.
import React, { useEffect, useRef, useState } from 'react'
import { authed } from './auth.jsx'
import { changed } from './Assist.jsx'
import { useDemo } from './Connect.jsx'
import Hub from './WaHub.jsx'
import { Composer, VoiceNote } from './WaVoice.jsx'
import { Card, Ico, EDITABLE, valid } from './WaCards.jsx'

const SAMPLE_BILL = 'name,qty,price,reorder\nHavells Steam Iron 1250W,6,1650,4\nAnchor 32A MCB (single pole),20,220,10\n'

const api = (path, body, lang) => authed(`/merchant/shop${path}`, body, lang)
const newId = () => globalThis.crypto?.randomUUID?.() || `r-${Date.now()}-${Math.random().toString(36).slice(2)}`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// Which tiles of the hub each job lights up
const TILES = { summary: [], buddy: [], stock: ['stock'], reorder: ['stock'], inventory: ['stock'], ask: ['stock'], udhaar: ['payments'], payments: ['payments'], ship: ['ship'], ads: ['meta', 'google'], catalog: ['catalog'], tally: ['tally'], support: ['support'] }
// "Prepare today's work": the day from the demo video (example numbers)
const DAY = [
  ['tally', 7, 'Invoices ready for Tally', 'बिल Tally के लिए तैयार'],
  ['ship', 12, '12 orders ready to ship', '12 ऑर्डर भेजने को तैयार'],
  ['stock', 1, 'Low stock: reorder drafted', 'कम स्टॉक: ऑर्डर तैयार'],
  ['support', 24, '38 customer replies drafted', '38 ग्राहक जवाब तैयार'],
  ['meta', 1, 'Diwali ad drafted: ₹2,000 budget', 'दिवाली विज्ञापन तैयार: ₹2,000'],
  ['payments', 2, 'Udhaar reminders drafted', 'उधार रिमाइंडर तैयार'],
]

const ASKS = [
  ['day', "Prepare today's work", 'आज का काम तैयार करो'],
  ['summary', "Today's summary", 'आज का हिसाब'],
  ['udhaar', 'Who owes me money?', 'उधार कितना है'],
  ['inventory', 'Show my stock', 'स्टॉक दिखाओ'],
  ['stock', 'Order from supplier', 'सप्लायर को ऑर्डर'],
  ['ship', 'Ship my orders', 'ऑर्डर भेज दो'],
  ['ads', 'Run a Diwali ad', 'दिवाली का विज्ञापन चलाओ'],
  ['catalog', 'Show my catalog', 'कैटलॉग दिखाओ'],
  ['tally', 'Tally sync', 'Tally सिंक'],
  ['support', 'Customer support', 'ग्राहक सहायता'],
  ['payments', 'Payments', 'पेमेंट'],
]

const CHIP = { day: 'bell', tally: 'receipt', support: 'chat', payments: 'in', inventory: 'box', summary: 'sales', udhaar: 'due', stock: 'box', ship: 'truck', ads: 'mega', catalog: 'tag' }

// Which agent a typed message is for. null = a Paytm problem, which belongs to Buddy in the app.
const route = (t) => (/sambhal|taiyaar|aaj ka kaam|today'?s work|काम (संभाल|तैयार)/i.test(t) ? 'day' : /tally|invoice|टैली/i.test(t) ? 'tally' : /support|queries|ग्राहक/i.test(t) ? 'support' : /\bupi\b|payments?\b|पेमेंट/i.test(t) && !/settlement|refund|utr|chargeback/i.test(t) ? 'payments' : /\bwhy\b|\bkyu?n?\b|क्यों|kahan ga|कहाँ ग|instead|history|when .*sold/i.test(t) && !/settlement|सेटलमेंट|edi|refund|chargeback|utr/i.test(t) ? 'ask'
  : /inventory|stock (dikhao|list|batao)|show (my )?stock|^stock\??$|इन्वेंटरी|स्टॉक (दिखाओ|बताओ)/i.test(t) ? 'inventory' : /settlement|सेटलमेंट|edi|refund|रिफंड|chargeback|soundbox|साउंडबॉक्स|utr/i.test(t) ? null
  : /udhaar|udhar|उधार|owes?\b|mile|मिले|\bko\b.*\d|को.*\d/i.test(t) ? 'udhaar' : /hisaab|summary|हिसाब|सार/i.test(t) ? 'summary'
  : /ship|parcel|पार्सल|pickup/i.test(t) ? 'ship' : /\bads?\b|diwali|offer|विज्ञापन|दिवाली/i.test(t) ? 'ads' : /catalog|price list|कैटलॉग/i.test(t) ? 'catalog'
  : /supplier|reorder|mangana|सप्लायर|मंगा/i.test(t) ? 'reorder' : 'ask')

export default function WaShowcase({ lang, StatusBar }) {
  const on = useDemo(lang)
  const hi = lang === 'hi'
  const [msgs, setMsgs] = useState([])
  const [active, setActive] = useState([])
  const [done, setDone] = useState([])
  const [busy, setBusy] = useState(false)
  const feed = useRef(null)
  const [count, setCount] = useState(0)
  const [tasks, setTasks] = useState([])
  const log = (tool, n, text) => { setCount((c) => c + n); setTasks((x) => [...x, { id: newId(), tool, text }]) }
  // Like a real chat app: the quick replies step aside while the merchant scrolls, and return when they stop.
  const [scrolling, setScrolling] = useState(false)
  const idle = useRef(0)
  const scrolled = () => {
    setScrolling(true); clearTimeout(idle.current)
    idle.current = setTimeout(() => {
      const f = feed.current
      const atEnd = f && f.scrollHeight - f.scrollTop - f.clientHeight < 60
      setScrolling(false)
      // the returning quick replies must not cover the last message the merchant was reading
      if (atEnd) setTimeout(() => f.scrollTo({ top: f.scrollHeight, behavior: 'smooth' }), 340)
    }, 450)
  }
  useEffect(() => () => clearTimeout(idle.current), [])
  const add = (m) => setMsgs((x) => [...x, { id: newId(), at: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }), ...m }])
  const patch = (id, change) => setMsgs((x) => x.map((m) => (m.id === id ? { ...m, ...change(m) } : m)))
  useEffect(() => {
    const f = feed.current
    if (!f) return
    const last = f.lastElementChild
    const tall = last && last.offsetHeight > f.clientHeight - 60
    f.scrollTop = tall ? last.offsetTop - f.offsetTop - 8 : f.scrollHeight
  }, [msgs.length, busy])

  // Light the mesh the way the work travels: Buddy hears, hands to one agent, then replies.
  const work = async (job, make) => {
    const tiles = TILES[job] || []
    setBusy(true); setDone([]); setActive(['buddy'])
    await wait(450)
    setActive(['buddy', ...tiles])
    let out
    try { [out] = await Promise.all([make(), wait(800)]) } catch (e) { out = { text: e.message } }
    setDone(tiles); setActive(['buddy'])
    await wait(300)
    const { more, ...first } = out
    add({ who: 'buddy', ...first })
    if (more) { await wait(500); add({ who: 'buddy', ...more }) }
    setActive([]); setBusy(false)
  }

  const reply = async (agent, said) => {
    const act = (label, job, done) => ({ label, agent: job, done })
    if (agent === 'tally' || agent === 'support' || agent === 'payments') return { card: { type: agent } }
    if (agent === 'summary') {
      const day = await api('/today', undefined, lang)
      const owed = await authed('/merchant/udhaar', undefined, lang)
      return { card: { type: 'summary', date: new Date().toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' }), sales: day.sales_paise, received: day.udhaar_received_paise, pending: owed.total_paise, alerts: day.alerts.length } }
    }
    if (agent === 'ship') return { card: { type: 'shipping' } }
    // the day's numbers first, then the new campaign waiting for a yes
    if (agent === 'ads') return { card: { type: 'marketing' }, more: { card: { type: 'ads' }, action: act(hi ? 'मंज़ूर करें' : 'Approve ad', 'ads', hi ? 'विज्ञापन चालू हो गया' : 'The ad is live') } }
    if (agent === 'inventory') {
      const items = await api('/products', undefined, lang) // read fresh every time: it is the stock right now
      return items.length ? { card: { type: 'inventory', items } } : { text: hi ? 'अभी स्टॉक में कुछ नहीं लिखा है।' : 'No stock is recorded yet.' }
    }
    if (agent === 'catalog') {
      const inStock = (await api('/products', undefined, lang)).filter((p) => p.stock - p.expired > 0)
      const items = inStock
      if (!items.length) return { text: hi ? 'पहले स्टॉक में सामान जोड़िए।' : 'Add items to your stock first.' }
      return { card: { type: 'catalog', items } } // the merchant's price list; nothing is sent to customers
    }
    if (agent === 'reorder') {
      const order = await api(`/reorder?lang=${lang}`, undefined, lang)
      return order.items.length ? { card: { type: 'order', items: order.items }, action: act(hi ? 'ऑर्डर भेजें' : 'Send order', 'stock', hi ? 'सप्लायर को ऑर्डर भेज दिया' : 'Order sent to your supplier') } : { text: hi ? 'कुछ भी कम नहीं है।' : 'Nothing is running low.' }
    }
    if (agent === 'udhaar' && !/\d/.test(said)) {
      const book = await authed('/merchant/udhaar', undefined, lang)
      const people = book.customers.filter((c) => c.balance_paise > 0).sort((a, b) => b.age_days - a.age_days)
      if (people.length) return { card: { type: 'udhaarday', total: book.total_paise, people } }
    }
    if (agent === 'udhaar' || agent === 'ask') {
      const r = await api('/ask', { text: said, lang }, lang)
      if (r.proposal) return { text: r.proposal.confirm, action: { label: hi ? 'हाँ' : 'Yes', agent: agent === 'ask' ? 'stock' : agent, plan: r.proposal, req: newId() } }
      if (r.history) return { card: { type: 'history', ...r.history }, text: r.answer }
      if (r.handled) return { text: r.answer }
    }
    return { text: agent === null ? (hi ? 'Paytm की दिक्कत ऐप में Buddy से पूछिए।' : 'For Paytm problems, ask Buddy in the Paytm app.') : (hi ? 'उधार, स्टॉक, बिल, ऑर्डर, शिपिंग या विज्ञापन के बारे में पूछिए।' : 'Ask me about udhaar, stock, bills, orders, shipping or ads.') }
  }

  const runDay = async () => {
    setBusy(true); setCount(0); setTasks([]); setDone([])
    const seen = []
    for (const [tool, n, en, h] of DAY) {
      setActive(['buddy', tool]); await wait(900)
      seen.push(tool); setDone([...seen]); log(tool, n, hi ? h : en)
    }
    setActive([])
    add({ who: 'buddy', text: hi ? 'आज: ₹48,200 की बिक्री · 12 ऑर्डर भेजने को तैयार · 38 जवाब तैयार।\nआपकी मंज़ूरी के बिना कुछ नहीं भेजा। कल का स्टॉक ऑर्डर मंज़ूर करें?' : 'Today: ₹48,200 sales · 12 orders ready to ship · 38 replies drafted.\nNothing is sent without your yes. Approve tomorrow’s stock order?', action: { label: hi ? 'मंज़ूर करें ✓' : 'Approve ✓', agent: 'stock', done: hi ? 'सप्लायर को ऑर्डर भेज दिया' : 'Order sent to your supplier' } })
    setBusy(false)
  }

  const quick = (key, label) => { // chips map to the same jobs a typed message does
    if (busy) return
    if (key === 'day') { add({ who: 'me', voice: { seconds: 4, say: label }, text: `“${label}”` }); runDay(); return }
    add({ who: 'me', text: label })
    const job = key === 'stock' ? 'reorder' : key
    work(job, () => reply(job, label))
  }
  const handle = (said) => {
    const agent = route(said)
    if (agent === 'day') { runDay(); return }
    work(agent || 'buddy', () => reply(agent, said))
  }
  const sendText = (said) => { if (busy) return; add({ who: 'me', text: said }); handle(said) }
  const sendVoice = ({ url, seconds, heard }) => {
    add({ who: 'me', voice: { url, seconds }, text: heard ? `“${heard}”` : '' })
    if (heard) handle(heard)
    else add({ who: 'buddy', text: hi ? 'आवाज़ समझ नहीं आई। एक बार फिर बोलिए या लिखकर भेजिए।' : 'I could not make out the words. Please say it again or type it.' })
  }
  // A photo of a supplier bill. The reading is hardcoded; stock changes only after Approve.
  const photo = (e) => {
    const picked = !!e.target.files[0]
    e.target.value = ''
    if (!picked || busy) return
    add({ who: 'me', text: hi ? 'बिल की फ़ोटो' : 'Bill photo' })
    work('stock', async () => {
      const requestId = newId().slice(0, 36)
      const seen = await api('/import', { text: SAMPLE_BILL, request_id: requestId }, lang)
      return { card: { type: 'bill', rows: seen.rows }, action: { label: hi ? 'स्टॉक में जोड़ें' : 'Add to stock', agent: 'stock', bill: requestId } }
    })
  }
  // The result is written on the card that was approved, so it can never read as a reply to something else.
  const approve = async (m) => {
    if (busy) return
    const a = m.action
    const tiles = TILES[a.agent] || []
    setBusy(true); setDone([]); setActive(['buddy', ...tiles])
    patch(m.id, () => ({ action: null }))
    let result
    let undo
    try {
      await wait(700)
      if (a.plan) {
        const p = a.plan
        if (p.action === 'given' || p.action === 'received') {
          const cid = p.id ?? (await authed('/merchant/udhaar/customers', { name: p.name }, lang)).id
          const saved = await authed('/merchant/udhaar/entries', { customer_id: cid, type: p.action, amount_paise: p.amount_paise, request_id: a.req }, lang)
          undo = `/merchant/udhaar/entries/${saved.entry_id}/void`
        } else {
          const saved = await api(`/products/${p.id}/moves`, { type: p.action === 'sale' ? 'sale' : 'in', qty: p.qty, request_id: a.req }, lang)
          undo = `/merchant/shop/moves/${saved.move_id}/void`
        }
        changed(); result = hi ? 'लिख लिया' : 'Saved'
      } else if (a.bill) {
        const csv = ['name,qty,price,reorder', ...m.card.rows.map((r) => `${r.name},${Number(r.qty)},${r.price_paise / 100},${r.reorder_level}`)].join('\n')
        await api('/import', { text: csv, request_id: a.bill, commit: true }, lang)
        changed(); result = hi ? 'स्टॉक में जोड़ दिया' : 'Added to your stock'
      } else result = a.done
      patch(m.id, (x) => ({ result, undo, editing: false, card: x.card?.type === 'ship' ? { ...x.card, booked: true } : x.card }))
    } catch (e) { patch(m.id, () => ({ action: a })); add({ who: 'buddy', text: e.message }) }
    if (tiles[0]) log(tiles[0], 1, result || a.label)
    setActive([]); setDone(tiles); setBusy(false)
  }

  const undoEntry = async (m) => {
    if (busy) return
    setBusy(true)
    try {
      await authed(m.undo, {}, lang)
      patch(m.id, () => ({ undo: null, undone: true })); changed()
    } catch (e) { add({ who: 'buddy', text: e.message }) }
    setBusy(false)
  }

  if (!on) return null
  return (
    <section className="wx">
      <div className="wx-head">
        <b>{hi ? 'WhatsApp पर Buddy' : 'Buddy on WhatsApp'}</b>
        <span>{hi ? 'दुकान का काम यहाँ: उधार, स्टॉक, शिपिंग, विज्ञापन, कैटलॉग। Paytm की दिक्कत ऐप में।' : 'Your shop work here: udhaar, stock, shipping, ads, catalog. Paytm problems stay in the app.'}</span>
      </div>
      <div className="wx-body">
        <div className="phone wx-iphone">
          <div className="notch" />
          <StatusBar />
          <div className="wx-bar"><img src="/brand/icon-180.png" alt="" /><div><b>Buddy</b><span>{busy ? (hi ? 'लिख रहा है…' : 'typing…') : 'online'}</span></div></div>
          <div className="wx-feed" ref={feed} onWheel={scrolled} onTouchMove={scrolled}>
            {msgs.length === 0 && <div className="wx-hint">{hi ? 'नीचे से कोई सवाल चुनिए' : 'Pick a message below'}</div>}
            {msgs.map((m) => (
              <div key={m.id} className={`wx-msg ${m.who} ${m.card ? 'rich' : ''}`}>
                {m.card && <Card card={m.card} hi={hi} editing={m.editing} onChange={(card) => patch(m.id, () => ({ card }))} />}
                {m.voice && <VoiceNote {...m.voice} lang={lang} />}
                {m.text && <div className={m.voice ? 'vn-text' : ''}>{m.text}</div>}
                {m.action && (
                  <div className="wc-actions">
                    {m.card && EDITABLE.includes(m.card.type) && <button disabled={busy || (m.editing && !valid(m.card))} onClick={() => patch(m.id, (x) => ({ editing: !x.editing }))}>{m.editing ? (hi ? 'ठीक है' : 'Done') : (hi ? 'बदलें' : 'Edit')}</button>}
                    <button disabled={busy || (m.card && !valid(m.card))} onClick={() => approve(m)}>{m.action.label}</button>
                  </div>
                )}
                {m.result && (
                  <div className={`wc-done ${m.undone ? 'off' : ''}`}>
                    <Ico n="check" size={14} /><span>{m.undone ? (hi ? 'हटा दिया' : 'Undone') : m.result}</span>
                    {m.undo && <button disabled={busy} onClick={() => undoEntry(m)}>{hi ? 'वापस लें' : 'Undo'}</button>}
                  </div>
                )}
                <time>{m.at}</time>
              </div>
            ))}
          </div>
          <div className={`wx-quick ${scrolling ? 'away' : ''}`}>{ASKS.map(([k, en, h]) => <button key={k} disabled={busy} onClick={() => quick(k, hi ? h : en)}><Ico n={CHIP[k]} size={14} />{hi ? h : en}</button>)}</div>
          <Composer lang={lang} busy={busy} onText={sendText} onVoice={sendVoice} onPhoto={photo} onError={(text) => add({ who: 'buddy', text })} />
          <div className="home-ind" />
        </div>
        <Hub active={active} done={done} count={count} tasks={tasks} hi={hi} />
      </div>
    </section>
  )
}
