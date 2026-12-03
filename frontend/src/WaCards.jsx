// The rich cards inside the WhatsApp showcase. Brand marks are simple drawings for the prototype; Buddy is
// not affiliated with those companies. Shipping, ads and bill data are examples (README "What is simulated").
import React, { useState } from 'react'

const P = {
  sales: <path d="M4 19V5M4 19h16M8 15l3-4 3 2 5-6" />,
  in: <path d="M12 4v12M7 11l5 5 5-5M5 20h14" />,
  due: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M17 8v4l2 2" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></>,
  box: <><path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><path d="M4 8l8 4 8-4M12 12v8" /></>,
  truck: <><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7z" /><circle cx="7" cy="18" r="1.8" /><circle cx="17" cy="18" r="1.8" /></>,
  mega: <path d="M4 10v4h3l8 5V5L7 10zM18 9a4 4 0 0 1 0 6" />,
  tag: <><path d="M3 12V4h8l10 10-8 8z" /><circle cx="8" cy="9" r="1.4" /></>,
  chat: <path d="M4 5h16v11H9l-5 4z" />,
  receipt: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  check: <path d="M5 12l5 5 9-10" />,
}
export const Ico = ({ n, size = 16 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>

const BRANDS = {
  shiprocket: ['Shiprocket', <><path d="M6 3l14 9-14 9z" fill="none" stroke="#5b2d8e" strokeWidth="2.4" strokeLinejoin="round" /><path d="M9 8.5l6 3.5-6 3.5z" fill="#2fbf71" /></>],
  meta: ['Meta Ads', <path d="M3 15c0-4 1.8-8 4.2-8 3.6 0 6 10 9.6 10 2 0 3.2-1.6 3.2-4s-1.6-6-4-6c-3.6 0-6 10-9.4 10C4.4 17 3 16.4 3 15z" fill="none" stroke="#0866ff" strokeWidth="2.2" />],
  google: ['Google Ads', <><path d="M14 4l6 12" stroke="#4285f4" strokeWidth="5" strokeLinecap="round" /><path d="M10 6L5 16" stroke="#fbbc04" strokeWidth="5" strokeLinecap="round" /><circle cx="5.5" cy="17" r="3" fill="#34a853" /></>],
}
export const Brand = ({ id }) => (
  <span className="wc-brand"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">{BRANDS[id][1]}</svg>{BRANDS[id][0]}</span>
)

const supplier = (n) => (/Havells|Philips|Syska|Anchor|Crompton/i.test(n) ? 'Gupta Electricals' : /Usha|Samsung|Fan/i.test(n) ? 'Jain Distributors' : 'Gaffar Market')
const rupees = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
// A number box used while a draft is being edited.
const Num = ({ value, onChange, label }) => <input className="wc-num" inputMode="numeric" aria-label={label} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} />
export const EDITABLE = ['order', 'ads', 'reply', 'bill']
export const valid = (c) => (c.type === 'order' ? c.items.every((i) => Number(i.suggest) > 0) : c.type === 'bill' ? c.rows.every((r) => Number(r.qty) > 0)
  : c.type === 'ads' ? Number(c.budget ?? 2000) >= 100 && Number(c.days ?? 5) >= 1 : c.type === 'reply' ? c.message.trim().length > 1 : true)
const Head = ({ icon, title, right }) => <div className="wc-head"><span className="wc-ic"><Ico n={icon} /></span><b>{title}</b>{right}</div>

// Product groups for the compact catalog, matched on the item name.
const GROUPS = [
  ['Lights', 'लाइट', /bulb|batten|tube|\blamp|downlight|panel/i],
  ['Mobile & audio', 'मोबाइल और ऑडियो', /charger|cable|earbud|earphone|airdopes|bassheads|galaxy|phone|screen guard|power ?bank|speaker|neckband|redmi|xiaomi|boat|portronics|samsung/i],
  ['Fans & appliances', 'पंखे और उपकरण', /fan|iron|heater|geyser|mixer|kettle|cooler|toaster|stove|cooktop|purifier|grinder/i],
  ['Wiring & switches', 'वायरिंग और स्विच', /wire|cable|switch|socket|mcb|board|plug|holder|conduit|tape|regulator/i],
]
const groupOf = (name) => GROUPS.findIndex((g) => g[2].test(name))

// One line per product, grouped, so the whole catalog fits in the chat.
function Catalog({ items, hi, stock = false }) {
  const [open, setOpen] = useState(() => new Set([0]))
  const names = [...GROUPS.map((g) => (hi ? g[1] : g[0])), hi ? 'अन्य' : 'Other']
  const groups = names.map((title, k) => ({ title, k, list: items.filter((p) => (groupOf(p.name) < 0 ? names.length - 1 : groupOf(p.name)) === k) })).filter((g) => g.list.length)
  const all = groups.every((g) => open.has(g.k))
  const flip = (k) => setOpen((x) => { const n = new Set(x); if (n.has(k)) n.delete(k); else n.add(k); return n })
  return (
    <>
      <Head icon={stock ? 'box' : 'tag'} title={stock ? (hi ? 'अभी का स्टॉक' : 'Stock right now') : hi ? 'आपका कैटलॉग' : 'Your catalog'} right={<em>{items.length}</em>} />
      {stock && <div className="wc-sub">{hi ? `कुल ${items.reduce((a, p) => a + p.stock, 0)} पीस · ${items.filter((p) => p.low).length} सामान कम` : `${items.reduce((a, p) => a + p.stock, 0)} units in all · ${items.filter((p) => p.low).length} running low`}</div>}
      {groups.map((g) => (
        <div key={g.k} className="wc-group">
          <span role="button" tabIndex={0} aria-expanded={open.has(g.k)} className="wc-gh" onClick={() => flip(g.k)} onKeyDown={(e) => { if (e.key === 'Enter') flip(g.k) }}>
            <b>{g.title}</b><em>{g.list.length}</em><i>{open.has(g.k) ? '−' : '+'}</i>
          </span>
          {open.has(g.k) && g.list.map((p) => <div key={p.id} className="wc-item"><span title={p.name}>{p.name}</span><b className={stock && p.low ? 'wc-minus' : ''}>{stock ? (hi ? `${p.stock} बचे` : `${p.stock} left`) : p.price_paise ? rupees(p.price_paise) : '—'}</b></div>)}
        </div>
      ))}
      <span role="button" tabIndex={0} className="wc-more" onClick={() => setOpen(new Set(all ? [] : groups.map((g) => g.k)))}>{all ? (hi ? 'सब बंद करें' : 'Close all') : (hi ? `सभी ${items.length} देखें` : `Show all ${items.length}`)}</span>
    </>
  )
}

export function Card({ card, hi, editing, onChange }) {
  const t = (en, h) => (hi ? h : en)
  if (card.type === 'summary') {
    const tiles = [['sales', t('Sales today', 'आज की बिक्री'), rupees(card.sales)], ['in', t('Udhaar received', 'उधार मिला'), rupees(card.received)], ['due', t('Udhaar pending', 'उधार बाकी'), rupees(card.pending)], ['bell', t('Need you', 'ध्यान चाहिए'), card.alerts]]
    return (
      <>
        <Head icon="sales" title={t('Today’s summary', 'आज का हिसाब')} right={<em>{card.date}</em>} />
        <div className="wc-tiles">{tiles.map(([i, k, v]) => <div key={k}><Ico n={i} /><b>{v}</b><span>{k}</span></div>)}</div>
      </>
    )
  }
  if (card.type === 'udhaar') {
    return (
      <>
        <Head icon="due" title={t('Udhaar pending', 'उधार बाकी')} right={<strong>{rupees(card.total)}</strong>} />
        {card.people.map((p) => (
          <div key={p.id} className="wc-row"><i className="wc-av">{Array.from(p.name)[0].toUpperCase()}</i><span><b>{p.name}</b><em>{p.age_days ? t(`${p.age_days} days old`, `${p.age_days} दिन पुराना`) : t('today', 'आज')}</em></span><strong>{rupees(p.balance_paise)}</strong></div>
        ))}
      </>
    )
  }
  if (card.type === 'order') {
    return (
      <>
        <Head icon="box" title={t('Supplier order', 'सप्लायर ऑर्डर')} right={<em>{t('draft', 'ड्राफ़्ट')}</em>} />
        <div className="wc-sub">{[...new Set(card.items.slice(0, 5).map((i) => supplier(i.name)))].join(' · ')} · {t('delivery in 2 days', '2 दिन में डिलीवरी')}</div>
        {card.items.map((i) => <div key={i.name} className="wc-row"><span><b>{i.name}</b><em>{t(`${i.stock} left`, `${i.stock} बचे`)}</em></span>{editing ? <Num label={i.name} value={i.suggest} onChange={(v) => onChange({ ...card, items: card.items.map((x) => (x === i ? { ...x, suggest: v } : x)) })} /> : <strong>× {i.suggest}</strong>}</div>)}
      </>
    )
  }
  if (card.type === 'ship') {
    const steps = [t('Packed', 'पैक'), t('Pickup', 'पिकअप'), t('Transit', 'रास्ते में'), t('Delivered', 'पहुँचा')]
    return (
      <>
        <Brand id="shiprocket" />
        <div className="wc-row"><span><b>Philips 10W LED Bulb × 4</b><em>SR-1042 · Pooja Kapoor, Sector 14, Gurugram</em></span><strong>₹1,000</strong></div>
        <div className="wc-pairs"><span>{t('Courier', 'कूरियर')}<b>Delhivery Surface</b></span><span>{t('Charge', 'शुल्क')}<b>₹68</b></span><span>{t('Arrives', 'पहुँचेगा')}<b>{t('2–3 days', '2–3 दिन')}</b></span></div>
        <div className="wc-steps">{steps.map((s, i) => <span key={s} className={i <= (card.booked ? 1 : 0) ? 'on' : ''}><i />{s}</span>)}</div>
      </>
    )
  }
  if (card.type === 'ads') {
    return (
      <>
        <div className="wc-brands"><Brand id="meta" /><Brand id="google" /></div>
        <div className="wc-ad"><b>{t('Diwali Light Sale', 'दिवाली लाइट सेल')}</b><span>{t('Philips LED bulbs ₹250 · Sharma Electronics', 'Philips LED बल्ब ₹250 · शर्मा इलेक्ट्रॉनिक्स')}</span></div>
        <div className="wc-pairs">
          <span>{t('Budget ₹', 'बजट ₹')}{editing ? <Num label="Budget" value={card.budget ?? 2000} onChange={(v) => onChange({ ...card, budget: v })} /> : <b>₹{Number(card.budget ?? 2000).toLocaleString('en-IN')}</b>}</span>
          <span>{t('Reach', 'पहुँच')}<b>{(Number(card.budget ?? 2000) * 2).toLocaleString('en-IN')}–{(Number(card.budget ?? 2000) * 3).toLocaleString('en-IN')}</b></span>
          <span>{t('Days', 'दिन')}{editing ? <Num label="Days" value={card.days ?? 5} onChange={(v) => onChange({ ...card, days: v })} /> : <b>{card.days ?? 5}</b>}</span>
        </div>
        <div className="wc-sub">{t('Within 5 km of your shop · age 22–55', 'दुकान से 5 km · उम्र 22–55')}</div>
      </>
    )
  }
  if (card.type === 'catalog') return <Catalog items={card.items} hi={hi} />
  if (card.type === 'inventory') return <Catalog items={card.items} hi={hi} stock />
  if (card.type === 'history') {
    const word = { in: t('came in', 'आए'), sale: t('sold', 'बिके'), less: t('damaged / missing', 'खराब / गुम') }
    return (
      <>
        <Head icon="box" title={card.name} />
        <div className="wc-pairs"><span>{t('Received', 'आए')}<b>{card.received}</b></span><span>{t('Gone', 'गए')}<b>{card.received - card.stock}</b></span><span>{t('Left now', 'अभी बचे')}<b>{card.stock}</b></span></div>
        {card.moves.map((x, i) => <div key={i} className="wc-row"><span><b>{x.qty} {word[x.type]}</b><em>{x.when}</em></span><strong className={x.type === 'in' ? 'wc-plus' : 'wc-minus'}>{x.type === 'in' ? '+' : '−'}{x.qty}</strong></div>)}
      </>
    )
  }
  if (card.type === 'bill') {
    return (
      <>
        <Head icon="receipt" title={t('Bill read', 'बिल पढ़ लिया')} right={<em>GE-2291</em>} />
        {card.rows.map((r) => <div key={r.name} className="wc-row"><span><b>{r.name}</b><em>{rupees(r.price_paise)}</em></span>{editing ? <Num label={r.name} value={r.qty} onChange={(v) => onChange({ ...card, rows: card.rows.map((x) => (x === r ? { ...x, qty: v } : x)) })} /> : <strong>× {r.qty}</strong>}</div>)}
      </>
    )
  }
  return (
    <>
      <Head icon="chat" title={t('Reply for your customer', 'ग्राहक के लिए जवाब')} />
      <div className="wc-quote">{card.asked}</div>
      {editing ? <textarea className="wc-area" rows={5} maxLength={600} aria-label="Reply" value={card.message} onChange={(e) => onChange({ ...card, message: e.target.value })} /> : <div className="wc-text">{card.message}</div>}
    </>
  )
}
