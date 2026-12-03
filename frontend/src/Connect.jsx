// useDemo: the WhatsApp showcase appears only when the server has BUDDY_SIMULATOR=1.
import { useEffect, useState } from 'react'
import { authed, getToken } from './auth.jsx'
import { MERCHANT_URL } from './config.js'

export function useDemo(lang) {
  const [on, setOn] = useState(false)
  useEffect(() => { authed('/merchant/shop/simulator', undefined, lang).then((r) => setOn(r.on)).catch(() => setOn(false)) }, [])
  return on
}

export async function downloadTally() {
  const r = await fetch(`${MERCHANT_URL}/merchant/shop/export.xml`, { headers: { Authorization: `Bearer ${getToken()}` } })
  if (!r.ok) throw new Error(`Error ${r.status}`)
  const url = URL.createObjectURL(await r.blob())
  Object.assign(document.createElement('a'), { href: url, download: 'buddy-tally.xml' }).click()
  URL.revokeObjectURL(url)
}
