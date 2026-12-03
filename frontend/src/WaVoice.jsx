// WhatsApp-style message bar and voice notes. Recording stays in the page; where the browser offers speech
// recognition it turns the words into text (the browser maker may process that audio).
import React, { useEffect, useRef, useState } from 'react'

const Speech = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const Svg = ({ children, size = 22 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
const Mic = (p) => <Svg {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Svg>
const BARS = [5, 9, 14, 8, 18, 22, 13, 7, 16, 20, 11, 6, 15, 19, 12, 8, 17, 10, 6, 13, 21, 9, 5, 11, 15, 7]

// The green voice-note bubble: play, waveform with progress, length.
export function VoiceNote({ seconds, url, say, lang }) {
  const [playing, setPlaying] = useState(false)
  const [done, setDone] = useState(0) // 0..1
  const audio = useRef(null)
  const timer = useRef(0)
  const stop = () => { clearInterval(timer.current); audio.current?.pause(); if (!url) window.speechSynthesis?.cancel(); setPlaying(false); setDone(0) }
  useEffect(() => () => { clearInterval(timer.current); audio.current?.pause() }, [])
  const play = () => {
    if (playing) return stop()
    setPlaying(true)
    if (url) { audio.current = new Audio(url); audio.current.play().catch(stop) } else if (say && window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(say); u.lang = lang === 'hi' ? 'hi-IN' : 'en-IN'; window.speechSynthesis.speak(u)
    }
    const start = Date.now()
    timer.current = setInterval(() => { const p = (Date.now() - start) / (Math.max(seconds, 1) * 1000); if (p >= 1) stop(); else setDone(p) }, 80)
  }
  return (
    <div className="vn">
      <button type="button" className="vn-play" onClick={play} aria-label={playing ? 'Pause voice note' : 'Play voice note'}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5l11 7-11 7z" />}</svg>
      </button>
      <div className="vn-mid">
        <div className="vn-wave">{BARS.map((h, i) => <i key={i} className={i / BARS.length < done ? 'on' : ''} style={{ height: h }} />)}</div>
        <em>{clock(playing ? Math.ceil(done * seconds) : seconds)}</em>
      </div>
    </div>
  )
}

export function Composer({ lang, busy, onText, onVoice, onPhoto, onError }) {
  const hi = lang === 'hi'
  const [text, setText] = useState('')
  const [rec, setRec] = useState(null) // seconds while recording, else null
  const live = useRef({})
  const release = () => { clearInterval(live.current.timer); live.current.speech?.abort?.(); live.current.stream?.getTracks().forEach((t) => t.stop()); live.current = {}; setRec(null) }
  useEffect(() => release, [])

  const start = async () => {
    let stream
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { return onError(hi ? 'माइक की अनुमति नहीं मिली। लिखकर भेजिए।' : 'Microphone is not allowed. Type your message instead.') }
    const media = new MediaRecorder(stream)
    const chunks = []
    media.ondataavailable = (e) => chunks.push(e.data)
    const state = { stream, media, chunks, heard: '', seconds: 0 }
    if (Speech) {
      const s = new Speech()
      s.lang = hi ? 'hi-IN' : 'en-IN'; s.continuous = true
      s.onresult = (e) => { state.heard = Array.from(e.results).map((r) => r[0].transcript).join(' ') }
      s.onerror = () => {}
      try { s.start(); state.speech = s } catch { /* recognition unavailable: the note is still recorded */ }
    }
    media.start()
    state.timer = setInterval(() => { state.seconds += 1; setRec(state.seconds) }, 1000)
    live.current = state
    setRec(0)
  }
  const finish = () => {
    const s = live.current
    if (!s.media) return
    s.speech?.stop?.()
    s.media.onstop = () => {
      const url = URL.createObjectURL(new Blob(s.chunks, { type: s.media.mimeType }))
      setTimeout(() => { const heard = s.heard.trim(); release(); onVoice({ url, seconds: Math.max(s.seconds, 1), heard }) }, 600) // let the last words arrive
    }
    s.media.stop()
  }
  const send = (e) => {
    e.preventDefault()
    if (text.trim().length < 2 || busy) return
    onText(text.trim()); setText('')
  }

  if (rec !== null) {
    return (
      <div className="cm">
        <div className="cm-rec">
          <button type="button" onClick={release} aria-label={hi ? 'हटाएँ' : 'Delete recording'}><Svg size={20}><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></Svg></button>
          <b /><span>{clock(rec)}</span>
          <div className="cm-live">{BARS.slice(0, 18).map((h, i) => <i key={i} style={{ '--h': h + 'px', animationDelay: `${i * 60}ms` }} />)}</div>
        </div>
        <button type="button" className="cm-go" onClick={finish} aria-label={hi ? 'भेजें' : 'Send voice note'}><Svg size={20}><path d="M4 12l16-8-6 16-3-7z" /></Svg></button>
      </div>
    )
  }
  return (
    <form className="cm" onSubmit={send}>
      <div className="cm-box">
        <input value={text} maxLength={200} aria-label="Message" placeholder={hi ? 'संदेश' : 'Message'} onChange={(e) => setText(e.target.value)} />
        <label aria-label="Bill photo"><Svg size={21}><path d="M4 8h3l1.7-2.5h6.6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></Svg><input type="file" accept="image/*" hidden onChange={onPhoto} /></label>
      </div>
      {text.trim() ? <button className="cm-go" disabled={busy} aria-label="Send"><Svg size={20}><path d="M4 12l16-8-6 16-3-7z" /></Svg></button>
        : <button type="button" className="cm-go" disabled={busy} onClick={start} aria-label={hi ? 'बोलकर भेजें' : 'Record voice note'}><Mic /></button>}
    </form>
  )
}
