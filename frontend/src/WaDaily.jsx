// What a merchant would see from each agent on an ordinary day. PROTOTYPE: shipping, marketing and catalog
// numbers are hardcoded examples, and "sent" or "booked" only changes the screen (README "What is simulated").
// Udhaar names and balances come from the shop's records; the notes beside them are examples.
import React, { useState } from 'react'
import { Brand, Ico } from './WaCards.jsx'

const money = (p) => '₹' + Math.round(p / 100).toLocaleString('en-IN')
const Stats = ({ items }) => <div className="wd-stats">{items.map(([v, k, tone]) => <div key={k} className={tone || ''}><b>{v}</b><span>{k}</span></div>)}</div>
const Title = ({ children }) => <div className="wd-title">{children}</div>
// A one-tap job on a row: the button turns into its result.
function Act({ label, done }) {
  const [ok, setOk] = useState(false)
  return ok ? <em className="wd-ok"><Ico n="check" size={12} />{done}</em> : <span role="button" tabIndex={0} className="wd-btn" onClick={() => setOk(true)} onKeyDown={(e) => { if (e.key === 'Enter') setOk(true) }}>{label}</span>
}
function Row({ title, sub, right, tag, tone, act }) {
  return (
    <div className="wd-row">
      <div className="wd-top"><b>{title}</b>{right && <strong>{right}</strong>}</div>
      <div className="wd-bot"><span>{sub}</span>{tag && <i className={`wd-tag ${tone || ''}`}>{tag}</i>}{act && <Act {...act} />}</div>
    </div>
  )
}

export function ShippingDay({ hi }) {
  const t = (en, h) => (hi ? h : en)
  return (
    <>
      <Brand id="shiprocket" />
      <Stats items={[['3', t('to pick up', 'पिकअप बाकी'), 'warn'], ['5', t('on the way', 'रास्ते में')], ['12', t('delivered this week', 'इस हफ़्ते पहुँचे'), 'ok'], ['1', t('delayed', 'देरी'), 'bad']]} />
      <Title>{t('Ready to ship', 'भेजने को तैयार')}</Title>
      <Row title="Philips 10W LED Bulb × 4" sub="Pooja Kapoor · Sector 14" right="₹1,000" act={{ label: t('Book pickup', 'पिकअप बुक'), done: t('Booked, 11 AM', 'बुक, 11 बजे') }} />
      <Row title="Havells Extension Board × 2" sub="Sunil Verma · Sadar Bazar" right="₹998" act={{ label: t('Book pickup', 'पिकअप बुक'), done: t('Booked, 11 AM', 'बुक, 11 बजे') }} />
      <Row title="Crompton Ceiling Fan × 1" sub="Deepak Arora · Palam Vihar" right="₹2,150" act={{ label: t('Book pickup', 'पिकअप बुक'), done: t('Booked, 4 PM', 'बुक, 4 बजे') }} />
      <Title>{t('Needs you', 'आपका ध्यान')}</Title>
      <Row title="SR-1037 · boAt Airdopes" sub={t('Stuck in Delhi hub for 2 days', '2 दिन से दिल्ली हब पर अटका')} tag={t('Delayed', 'देरी')} tone="bad" act={{ label: t('Raise with courier', 'कूरियर से पूछें'), done: t('Complaint raised', 'शिकायत दर्ज') }} />
      <Row title="SR-1031 · USB-C Charger" sub={t('Customer refused the parcel', 'ग्राहक ने पार्सल लौटाया')} tag={t('Return', 'वापसी')} tone="warn" />
      <Title>{t('Money', 'पैसा')}</Title>
      <Row title={t('Cash on delivery to receive', 'कैश ऑन डिलीवरी आना बाकी')} sub={t('4 orders · expected Friday', '4 ऑर्डर · शुक्रवार तक')} right="₹6,420" />
      <Row title={t('Shipping charges this week', 'इस हफ़्ते का शिपिंग खर्च')} sub={t('18 parcels · ₹64 average', '18 पार्सल · औसत ₹64')} right="₹1,152" />
    </>
  )
}

const NOTES = [['Said they will pay Friday', 'शुक्रवार को देने को कहा'], ['No reply to the last reminder', 'पिछले रिमाइंडर का जवाब नहीं'], ['Pays in parts, last ₹2,000', 'किस्तों में देते हैं, पिछली ₹2,000'], ['Site job ends this month', 'इस महीने साइट का काम पूरा होगा']]
export function UdhaarDay({ total, people, hi }) {
  const t = (en, h) => (hi ? h : en)
  const [all, setAll] = useState(false)
  const old = people.filter((p) => p.age_days >= 30)
  const sum = (list) => list.reduce((a, p) => a + p.balance_paise, 0)
  const shown = all ? people : people.slice(0, 4)
  return (
    <>
      <div className="wd-hero"><span>{t('Udhaar to collect', 'वसूलना बाकी')}</span><b>{money(total)}</b><em>{t(`${people.length} customers`, `${people.length} ग्राहक`)}</em></div>
      <Stats items={[[money(sum(old)), t('over 30 days', '30 दिन से पुराना'), 'bad'], [money(total - sum(old)), t('newer', 'नया'), 'warn'], ['₹18,500', t('got back this month', 'इस महीने वापस'), 'ok']]} />
      <Title>{t('Ask these first', 'पहले इनसे लें')}</Title>
      {shown.map((p, i) => (
        <div key={p.id} className="wd-person">
          <i className="wc-av">{p.name.split(' ').map((w) => w[0]).join('').slice(0, 2)}</i>
          <div>
            <div className="wd-top"><b>{p.name}</b><strong>{money(p.balance_paise)}</strong></div>
            <div className="wd-bot"><span className={p.age_days >= 30 ? 'late' : ''}>{t(`${p.age_days} days`, `${p.age_days} दिन`)}</span><Act label={t('Remind', 'याद दिलाएँ')} done={t('Reminder sent', 'भेज दिया')} /></div>
            <div className="wd-note">{NOTES[i % NOTES.length][hi ? 1 : 0]}</div>
          </div>
        </div>
      ))}
      {people.length > 4 && <span role="button" tabIndex={0} className="wc-more" onClick={() => setAll(!all)}>{all ? t('Show less', 'कम दिखाएँ') : t(`Show all ${people.length}`, `सभी ${people.length} देखें`)}</span>}
    </>
  )
}

export function MarketingDay({ hi }) {
  const t = (en, h) => (hi ? h : en)
  return (
    <>
      <div className="wc-brands"><Brand id="meta" /><Brand id="google" /></div>
      <Stats items={[['₹640', t('spent this week', 'इस हफ़्ते खर्च')], ['5,820', t('people saw it', 'ने देखा')], ['43', t('enquiries', 'पूछताछ'), 'ok'], ['9', t('came to buy', 'खरीदने आए'), 'ok']]} />
      <Title>{t('Running now', 'अभी चालू')}</Title>
      <Row title="LED bulbs near you" sub={t('Meta · ₹100 a day · 31 enquiries', 'Meta · ₹100 रोज़ · 31 पूछताछ')} tag={t('Doing well', 'अच्छा चल रहा')} tone="ok" act={{ label: t('Add ₹500', '₹500 बढ़ाएँ'), done: t('Budget added', 'बजट बढ़ा') }} />
      <Row title="Electrician supplies" sub={t('Google · ₹80 a day · 12 enquiries', 'Google · ₹80 रोज़ · 12 पूछताछ')} tag={t('Costly', 'महँगा')} tone="warn" act={{ label: t('Pause', 'रोकें'), done: t('Paused', 'रोक दिया') }} />
      <Title>{t('Buddy suggests', 'Buddy का सुझाव')}</Title>
      <Row title={t('Fri–Sun sells the most', 'शुक्र–रवि सबसे ज़्यादा बिक्री')} sub={t('Run the offer before the weekend', 'वीकेंड से पहले ऑफ़र चलाएँ')} />
    </>
  )
}

export function CatalogDay({ hi }) {
  const t = (en, h) => (hi ? h : en)
  return (
    <>
      <Stats items={[['214', t('views this week', 'इस हफ़्ते देखा')], ['17', t('price questions', 'दाम पूछे'), 'ok'], ['3', t('need an update', 'अपडेट बाकी'), 'warn']]} />
      <Title>{t('Most viewed', 'सबसे ज़्यादा देखे')}</Title>
      <Row title="Xiaomi 32-inch Smart LED TV" sub={t('58 views · 6 asked the price', '58 बार देखा · 6 ने दाम पूछा')} right="₹14,500" />
      <Row title="boAt Airdopes 141" sub={t('41 views · 4 asked the price', '41 बार देखा · 4 ने दाम पूछा')} right="₹1,299" />
      <Title>{t('Fix these', 'इन्हें ठीक करें')}</Title>
      <Row title="Usha 400mm Table Fan" sub={t('Only 2 left, still shown as available', 'सिर्फ़ 2 बचे, फिर भी उपलब्ध दिख रहा')} act={{ label: t('Mark low', 'कम बताएँ'), done: t('Updated', 'अपडेट हुआ') }} />
      <Row title="3 items have no photo" sub={t('Items with photos get more questions', 'फ़ोटो वाले सामान पर ज़्यादा पूछताछ')} act={{ label: t('Remind me tonight', 'रात को याद दिलाएँ'), done: t('Reminder set', 'रिमाइंडर लगा') }} />
    </>
  )
}

export function TallyDay({ hi }) {
  const t = (en, h) => (hi ? h : en)
  return (
    <>
      <Title>Tally</Title>
      <Stats items={[['27', t('invoices synced', 'बिल जोड़े'), 'ok'], ['2', t('need a check', 'जाँच बाकी'), 'warn'], [t('10 min', '10 मिनट'), t('last sync', 'पिछला सिंक')]]} />
      <Title>{t('Today', 'आज')}</Title>
      <Row title={t('Sales vouchers', 'बिक्री वाउचर')} sub={t('19 bills posted', '19 बिल दर्ज')} right="₹48,200" />
      <Row title={t('GST on fees (input credit)', 'शुल्क पर GST (क्रेडिट)')} sub={t('Added to your GST sheet', 'GST शीट में जोड़ा')} right="₹261" />
      <Row title="Gupta Electricals" sub={t('Bill GE-2291 has no GSTIN', 'बिल GE-2291 में GSTIN नहीं')} tag={t('Check', 'जाँचें')} tone="warn" act={{ label: t('Ask supplier', 'सप्लायर से पूछें'), done: t('Asked', 'पूछ लिया') }} />
      <Row title={t('Month-end file for your CA', 'CA के लिए महीने की फ़ाइल')} sub={t('Ready to send', 'भेजने को तैयार')} act={{ label: t('Send to CA', 'CA को भेजें'), done: t('Sent', 'भेज दी') }} />
    </>
  )
}

export function SupportDay({ hi }) {
  const t = (en, h) => (hi ? h : en)
  return (
    <>
      <Title>{t('Customer support', 'ग्राहक सहायता')}</Title>
      <Stats items={[['38', t('answered in Hindi', 'हिंदी में जवाब'), 'ok'], ['3', t('need you', 'आपका ध्यान'), 'warn'], [t('40 sec', '40 सेकंड'), t('average reply', 'औसत जवाब')]]} />
      <Title>{t('Handled by Buddy', 'Buddy ने संभाले')}</Title>
      <Row title={t('Price and stock questions', 'दाम और स्टॉक के सवाल')} sub={t('24 answered from your stock', 'स्टॉक से 24 जवाब')} />
      <Row title={t('“Where is my order?”', '“मेरा ऑर्डर कहाँ है?”')} sub={t('9 tracking links sent', '9 ट्रैकिंग लिंक भेजे')} />
      <Title>{t('Waiting for you', 'आपका इंतज़ार')}</Title>
      <Row title={t('Warranty claim · Havells iron', 'वारंटी · Havells प्रेस')} sub="Payal Yadav" act={{ label: t('Call back', 'कॉल करें'), done: t('Added to calls', 'सूची में जोड़ा') }} />
      <Row title={t('Bulk price for 50 bulbs', '50 बल्ब का थोक दाम')} sub="Sunil Verma" act={{ label: t('Send ₹230 each', '₹230 प्रति भेजें'), done: t('Quote sent', 'भाव भेज दिया') }} />
    </>
  )
}

export function PaymentsDay({ hi }) {
  const t = (en, h) => (hi ? h : en)
  return (
    <>
      <Title>{t('Payments / UPI', 'पेमेंट / UPI')}</Title>
      <Stats items={[['₹48,200', t('received today', 'आज आया'), 'ok'], ['₹2,400', t('pending', 'अटका'), 'warn'], ['1', t('looks fake', 'नकली लगता है'), 'bad']]} />
      <Row title="UPI" sub={t('31 payments', '31 पेमेंट')} right="₹36,900" />
      <Row title={t('Card and wallet', 'कार्ड और वॉलेट')} sub={t('6 payments', '6 पेमेंट')} right="₹11,300" />
      <Row title={t('Udhaar reminders', 'उधार रिमाइंडर')} sub={t('4 customers over 15 days', '15 दिन से पुराने 4 ग्राहक')} act={{ label: t('Send all', 'सबको भेजें'), done: t('Sent to 4', '4 को भेजे') }} />
    </>
  )
}
