// Showcase below the app: Buddy on WhatsApp as its own phone, with the agent mesh that works behind it.
// WhatsApp does only what Buddy inside the app does not: summaries pushed to the merchant, supplier orders,
// bill photos, shipping, ads, catalog and customer replies. Questions and entries stay in the app.
// PROTOTYPE: nothing goes to WhatsApp. Summary, reorder, catalog and customer replies use the shop's real
// records; shipping, ads and bill reading are hardcoded (README "What is simulated"). BUDDY_SIMULATOR=1 only.
import React, { useEffect, useRef, useState } from 'react'
import { authed } from './auth.jsx'
import { Avatar } from './Center.jsx'
import { changed } from './Assist.jsx'
import { useDemo } from './Connect.jsx'
import { Card, Ico, EDITABLE, valid } from './WaCards.jsx'

const SAMPLE_BILL = 'name,qty,price,reorder\nHavells Steam Iron 1250W,6,1650,4\nAnchor 32A MCB (single pole),20,220,10\n'

const api = (path, body, lang) => authed(`/merchant/shop${path}`, body, lang)
const newId = () => globalThis.crypto?.randomUUID?.() || `r-${Date.now()}-${Math.random().toString(36).slice(2)}`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

const NODES = {
  buddy: { n: { id: 'buddy' }, tone: 'blue', name: 'Buddy', job: 'Understands you', pos: [50, 50] },
  stock: { n: { id: 'risk' }, tone: 'amber', name: 'Inventory agent', job: 'Stock, orders, bills', pos: [50, 12] },
  udhaar: { n: { id: 'paytm-none', art: 'ledger' }, tone: 'green', name: 'Udhaar agent', job: 'Who owes you', pos: [50, 88] },
  ship: { n: { id: 'resolution' }, tone: 'sky', name: 'Shipping agent', job: 'Orders and pickup', pos: [84, 30] },
  customer: { n: { id: 'buddy-none', art: 'consent' }, tone: 'teal', name: 'Customer agent', job: 'Replies to buyers', pos: [84, 72] },
  catalog: { n: { id: 'consent' }, tone: 'teal', name: 'Catalog agent', job: 'Your price list', pos: [16, 72] },
  ads: { n: { id: 'intelligence' }, tone: 'indigo', name: 'Marketing agent', job: 'Ads and offers', pos: [16, 30] },
}

const ASKS = [
  ['summary', 'Aaj ka hisaab', 'आज का हिसाब'],
  ['udhaar', 'Udhaar kitna hai', 'उधार कितना है'],
  ['inventory', 'Stock dikhao', 'स्टॉक दिखाओ'],
  ['stock', 'Supplier ko order', 'सप्लायर को ऑर्डर'],
  ['ship', 'Orders ship karo', 'ऑर्डर भेज दो'],
  ['ads', 'Diwali ad chalao', 'दिवाली का विज्ञापन चलाओ'],
  ['catalog', 'Catalog dikhao', 'कैटलॉग दिखाओ'],
  ['customer', 'Customer: LED bulb hai?', 'ग्राहक: LED bulb है?'],
]

const CHIP = { inventory: 'box', summary: 'sales', udhaar: 'due', stock: 'box', ship: 'truck', ads: 'mega', catalog: 'tag', customer: 'chat' }

// Which agent a typed message is for. null = a Paytm problem, which belongs to Buddy in the app.
const route = (t) => (/^(customer|ग्राहक)\s*:/i.test(t) ? 'customer' : /\bwhy\b|\bkyu?n?\b|क्यों|kahan ga|कहाँ ग|instead|history|when .*sold/i.test(t) && !/settlement|सेटलमेंट|edi|refund|chargeback|utr/i.test(t) ? 'ask'
  : /inventory|stock (dikhao|list|batao)|^stock\??$|इन्वेंटरी|स्टॉक (दिखाओ|बताओ)/i.test(t) ? 'inventory' : /settlement|सेटलमेंट|edi|refund|रिफंड|chargeback|soundbox|साउंडबॉक्स|utr/i.test(t) ? null
  : /udhaar|udhar|उधार|owes?\b|mile|मिले|\bko\b.*\d|को.*\d/i.test(t) ? 'udhaar' : /hisaab|summary|हिसाब|सार/i.test(t) ? 'summary'
  : /ship|parcel|पार्सल|pickup/i.test(t) ? 'ship' : /\bads?\b|diwali|offer|विज्ञापन|दिवाली/i.test(t) ? 'ads' : /catalog|price list|कैटलॉग/i.test(t) ? 'catalog'
  : /supplier|reorder|mangana|सप्लायर|मंगा/i.test(t) ? 'reorder' : 'ask')
const WHO = { inventory: 'stock', summary: 'buddy', ask: 'stock', reorder: 'stock' } // which mesh node does each job

export default function WaShowcase({ lang, StatusBar }) {
  const on = useDemo(lang)
  const hi = lang === 'hi'
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [active, setActive] = useState([])
  const [done, setDone] = useState([])
  const [busy, setBusy] = useState(false)
  const feed = useRef(null)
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
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight }, [msgs, busy])

  // Light the mesh the way the work travels: Buddy hears, hands to one agent, then replies.
  const work = async (agent, make) => {
    setBusy(true); setDone([]); setActive(['buddy'])
    await wait(450)
    setActive(['buddy', agent])
    let out
    try { [out] = await Promise.all([make(), wait(800)]) } catch (e) { out = { text: e.message } }
    setDone([agent]); setActive(['buddy'])
    await wait(300)
    add({ who: 'buddy', ...out })
    setDone([agent, 'buddy']); setActive([]); setBusy(false)
  }

  const reply = async (agent, said) => {
    const act = (label, job, done) => ({ label, agent: job, done })
    if (agent === 'summary') {
      const day = await api('/today', undefined, lang)
      const owed = await authed('/merchant/udhaar', undefined, lang)
      return { card: { type: 'summary', date: new Date().toLocaleDateString(hi ? 'hi-IN' : 'en-IN', { day: 'numeric', month: 'short' }), sales: day.sales_paise, received: day.udhaar_received_paise, pending: owed.total_paise, alerts: day.alerts.length } }
    }
    if (agent === 'ship') return { card: { type: 'ship' }, text: hi ? '1 ऑर्डर तैयार है। पिकअप बुक करूँ?' : '1 order is ready. Book the pickup?', action: act(hi ? 'पिकअप बुक करें' : 'Book pickup', 'ship', hi ? 'पिकअप बुक · कल 11 बजे · AWB 1409218834' : 'Pickup booked · tomorrow 11 AM · AWB 1409218834') }
    if (agent === 'ads') return { card: { type: 'ads' }, action: act(hi ? 'मंज़ूर करें' : 'Approve ad', 'ads', hi ? 'विज्ञापन चालू हो गया' : 'The ad is live') }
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
    if (agent === 'customer') {
      const asked = said.replace(/^[^:]*:\s*/, '')
      const draft = await api('/support/reply', { message: asked.length > 1 ? asked : said, lang }, lang)
      return { card: { type: 'reply', asked, message: draft.message }, action: act(hi ? 'ग्राहक को भेजें' : 'Send to customer', 'customer', hi ? 'जवाब भेज दिया' : 'Reply sent') }
    }
    if (agent === 'udhaar' && !/\d/.test(said)) {
      const book = await authed('/merchant/udhaar', undefined, lang)
      const people = book.customers.filter((c) => c.balance_paise > 0).slice(0, 4)
      if (people.length) return { card: { type: 'udhaar', total: book.total_paise, people } }
    }
    if (agent === 'udhaar' || agent === 'ask') {
      const r = await api('/ask', { text: said, lang }, lang)
      if (r.proposal) return { text: r.proposal.confirm, action: { label: hi ? 'हाँ' : 'Yes', agent: agent === 'ask' ? 'stock' : agent, plan: r.proposal, req: newId() } }
      if (r.history) return { card: { type: 'history', ...r.history }, text: r.answer }
      if (r.handled) return { text: r.answer }
    }
    return { text: agent === null ? (hi ? 'Paytm की दिक्कत ऐप में Buddy से पूछिए।' : 'For Paytm problems, ask Buddy in the Paytm app.') : (hi ? 'उधार, स्टॉक, बिल, ऑर्डर, शिपिंग या विज्ञापन के बारे में पूछिए।' : 'Ask me about udhaar, stock, bills, orders, shipping or ads.') }
  }

  const quick = (key, label) => { // chips map to the same jobs a typed message does
    if (busy) return
    add({ who: 'me', text: label })
    const job = key === 'stock' ? 'reorder' : key
    work(WHO[job] || job, () => reply(job, label))
  }
  const send = (e) => {
    e.preventDefault()
    const said = text.trim()
    if (said.length < 2 || busy) return
    setText(''); add({ who: 'me', text: said })
    const agent = route(said)
    work(agent ? WHO[agent] || agent : 'buddy', () => reply(agent, said))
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
    setBusy(true); setDone([]); setActive(['buddy', a.agent])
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
    setActive([]); setDone([a.agent, 'buddy']); setBusy(false)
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
  const state = (k) => (active.includes(k) ? 'work' : done.includes(k) ? 'done' : 'idle')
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
                {m.text && <div>{m.text}</div>}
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
          <form className="wx-input" onSubmit={send}>
            <label aria-label="Bill photo"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.7-2.5h6.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></svg><input type="file" accept="image/*" hidden onChange={photo} /></label>
            <input value={text} maxLength={200} aria-label="Message" placeholder={hi ? 'संदेश' : 'Message'} onChange={(e) => setText(e.target.value)} />
            <button disabled={busy} aria-label="Send">➤</button>
          </form>
          <div className="home-ind" />
        </div>
        <div className="wx-mesh">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {Object.entries(NODES).filter(([k]) => k !== 'buddy').map(([k, v]) => <line key={k} x1="50" y1="50" x2={v.pos[0]} y2={v.pos[1]} className={state(k)} vectorEffect="non-scaling-stroke" />)}
          </svg>
          {Object.entries(NODES).map(([k, v]) => (
            <div key={k} className={`wx-n ${state(k)} t-${v.tone} ${k === 'buddy' ? 'hub' : ''}`} style={{ left: v.pos[0] + '%', top: v.pos[1] + '%' }}>
              <Avatar n={v.n} size={k === 'buddy' ? 64 : 50} />
              <b>{v.name}</b>
              <em>{state(k) === 'work' ? (hi ? 'काम कर रहा है' : 'Working') : v.job}</em>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
