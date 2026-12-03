// Merchant login. The token only identifies the session; the server decides which shop it belongs to.
import React, { useState } from 'react'
import { MERCHANT_URL } from './config.js'
import { BuddyIcon } from './brand.jsx'

const KEY = 'buddy-token'
export const getToken = () => { try { return localStorage.getItem(KEY) || '' } catch { return '' } }
export const AUTH_EVENT = 'buddy-auth'
export const setToken = (t) => {
  try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY) } catch { /* private window: stays logged out after reload */ }
  window.dispatchEvent(new Event(AUTH_EVENT))
}

// fetch against the merchant service with the session attached. A 401 clears the session.
export async function authed(path, body, lang) {
  const headers = { Authorization: `Bearer ${getToken()}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const r = await fetch(`${MERCHANT_URL}${path}`, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) })
  const j = await r.json().catch(() => null)
  if (!r.ok) {
    const err = new Error(j?.detail?.[lang === 'hi' ? 'message_hi' : 'message'] || `Error ${r.status}`)
    err.status = r.status
    if (r.status === 401 && !path.endsWith('/login')) setToken('')
    throw err
  }
  return j
}

// On a public demo server there is no login: it hands out the sample shop. Elsewhere this returns false.
export async function openDemo() {
  try {
    const r = await authed('/merchant/auth/demo', {}, 'en')
    setToken(r.token)
    return true
  } catch { return false }
}

export async function logout(lang) {
  try { await authed('/merchant/auth/logout', {}, lang) } catch { /* the server may be down: still forget the token */ }
  setToken('')
}

const T = {
  en: { login: 'Log in', signup: 'Create account', sub: 'Your shop’s records are private to you.', phone: 'Mobile number', pin: '6-digit PIN', shop: 'Shop name', invite: 'Invite code', toSignup: 'New here? Create an account', toLogin: 'Have an account? Log in', off: 'Cannot reach the Buddy server.', hello: 'Welcome back', hi2: 'Set up your shop', show: 'Show', hide: 'Hide', safe: 'Only your shop can see your records', pts: ['Know who owes you', 'Remind in one tap', 'Hindi or English'], wait: 'Please wait…' },
  hi: { login: 'लॉग इन', signup: 'खाता बनाइए', sub: 'आपकी दुकान का हिसाब सिर्फ़ आपका है।', phone: 'मोबाइल नंबर', pin: '6 अंकों का PIN', shop: 'दुकान का नाम', invite: 'इनवाइट कोड', toSignup: 'नए हैं? खाता बनाइए', toLogin: 'खाता है? लॉग इन कीजिए', off: 'Buddy सर्वर से संपर्क नहीं हो रहा।', hello: 'फिर से स्वागत है', hi2: 'अपनी दुकान जोड़िए', show: 'दिखाएँ', hide: 'छिपाएँ', safe: 'आपका हिसाब सिर्फ़ आपकी दुकान देख सकती है', pts: ['किससे लेना है, जानिए', 'एक टैप में याद दिलाएँ', 'हिंदी या English'], wait: 'रुकिए…' },
}

const ICONS = {
  shop: <><path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9" /><path d="M3 9l1.8-5h14.4L21 9a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z" /><path d="M10 20v-5h4v5" /></>,
  phone: <><rect x="7" y="3" width="10" height="18" rx="2.5" /><path d="M11 18h2" /></>,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l8-8M16 7l3 3M14 9l2 2" /></>,
  login: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 16l4-4-4-4M14 12H4" /></>,
  plus: <><circle cx="10" cy="8" r="4" /><path d="M3 20a7 7 0 0 1 14 0M19 8v6M16 11h6" /></>,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3 6" /></>,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>,
}
const Ico = ({ n, size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[n]}</svg>

export function Login({ lang, onDone }) {
  const t = T[lang] || T.en
  const [isNew, setNew] = useState(false)
  const [f, setF] = useState({ phone: '', pin: '', shop_name: '', invite_code: '' })
  const [see, setSee] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const pick = (v) => { setNew(v); setErr(''); set('pin', '') }
  const ready = f.phone.replace(/\D/g, '').length >= 10 && f.pin.length === 6 && (!isNew || (f.shop_name.trim() && f.invite_code.trim()))

  const submit = async (e) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true); setErr('')
    try {
      const r = await authed(`/merchant/auth/${isNew ? 'signup' : 'login'}`, isNew ? f : { phone: f.phone, pin: f.pin }, lang)
      setToken(r.token)
      onDone(r.merchant)
    } catch (x) { setErr(x.status ? x.message : t.off) } finally { setBusy(false) }
  }

  return (
    <div className="lg-in">
      <div className="lg-in-hero">
        <BuddyIcon size={isNew ? 46 : 68} />
        <h1>{isNew ? t.hi2 : t.hello}</h1>
        <p>{t.sub}</p>
        {!isNew && <ul>{t.pts.map((p, k) => <li key={p}><Ico n={['people', 'bell', 'globe'][k]} size={14} />{p}</li>)}</ul>}
      </div>
      <div className="lg-in-card">
        <div className="lg-in-tabs" role="group">
          <button type="button" aria-pressed={!isNew} onClick={() => pick(false)}><Ico n="login" size={16} />{t.login}</button>
          <button type="button" aria-pressed={isNew} onClick={() => pick(true)}><Ico n="plus" size={16} />{t.signup}</button>
        </div>
        <form onSubmit={submit}>
          {isNew && <label>{t.shop}<span className="lg-in-box"><Ico n="shop" /><input required maxLength={60} autoComplete="organization" value={f.shop_name} onChange={(e) => set('shop_name', e.target.value)} /></span></label>}
          <label>{t.phone}<span className="lg-in-box"><Ico n="phone" /><i>+91</i><input required inputMode="tel" autoComplete="username" maxLength={14} value={f.phone} onChange={(e) => set('phone', e.target.value.replace(/[^\d+ ]/g, ''))} /></span></label>
          <label>
            <span className="lg-in-row"><span className="lg-in-lab"><Ico n="lock" size={15} />{t.pin}</span><button type="button" onClick={() => setSee(!see)}>{see ? t.hide : t.show}</button></span>
            <span className="lg-in-pin">
              <input required aria-label={t.pin} type={see ? 'text' : 'password'} inputMode="numeric" maxLength={6} autoComplete={isNew ? 'new-password' : 'current-password'} value={f.pin} onChange={(e) => set('pin', e.target.value.replace(/\D/g, '').slice(0, 6))} />
              {[0, 1, 2, 3, 4, 5].map((k) => <b key={k} aria-hidden="true" className={f.pin.length === k ? 'at' : ''}>{f.pin[k] ? (see ? f.pin[k] : '•') : ''}</b>)}
            </span>
          </label>
          {isNew && <label>{t.invite}<span className="lg-in-box"><Ico n="key" /><input required autoComplete="off" value={f.invite_code} onChange={(e) => set('invite_code', e.target.value)} /></span></label>}
          {err && <div className="lg-in-err" role="alert">{err}</div>}
          <button className="lg-in-go" disabled={!ready || busy}>{busy ? t.wait : isNew ? t.signup : t.login}</button>
        </form>
      </div>
      <div className="lg-in-safe">
        <Ico n="lock" size={15} />
        {t.safe}
      </div>
    </div>
  )
}
