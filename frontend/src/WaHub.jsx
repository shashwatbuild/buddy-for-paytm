// The tool hub from the demo video: Buddy in the middle, plugged into what the shop already uses.
// Buddy is not affiliated with these companies.
import React from 'react'
import { Avatar } from './Center.jsx'

// The AI agent behind each tool: [name, face, colour]
const AGENTS = {
  tally: ['Accounts agent', 'ledger', 'green'], ship: ['Shipping agent', 'resolution', 'sky'], payments: ['Udhaar agent', 'consent', 'teal'],
  stock: ['Inventory agent', 'risk', 'amber'], support: ['Support agent', 'intelligence', 'indigo'], meta: ['Meta ads agent', 'intelligence', 'indigo'],
  google: ['Google ads agent', 'resolution', 'sky'], catalog: ['Catalog agent', 'consent', 'teal'],
}

// Official marks of each tool, cropped from the demo's hub artwork (they belong to those companies).
export const Mark = ({ id, size = 48 }) => <img className="tool-mark" src={`/brand/tools/${id}.png`} width={size} height={size} alt="" />

export const TOOLS = {
  tally: ['Tally', 50, 12], ship: ['Shiprocket', 79, 22], payments: ['Payments / UPI', 87, 49], stock: ['Warehouse', 79, 76],
  support: ['Customer Support', 50, 86], meta: ['Meta Ads', 21, 76], google: ['Google Ads', 13, 49], catalog: ['WhatsApp Catalog', 21, 22],
}

export default function Hub({ active, done, count, tasks, hi }) {
  const state = (k) => (active.includes(k) ? 'work' : done.includes(k) ? 'done' : 'idle')
  return (
    <div className="hub">
      <div className="hub-count"><span>{hi ? 'आज के काम' : 'Tasks done today'}</span><b>{count}</b></div>
      <div className="hub-graph">
        <svg className="hub-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {Object.entries(TOOLS).map(([k, [, x, y]]) => <line key={k} x1="50" y1="49" x2={x} y2={y} className={state(k)} vectorEffect="non-scaling-stroke" />)}
        </svg>
        <span className={`hub-orb ${active.length ? 'work' : ''}`}><i /></span>
        {Object.entries(TOOLS).map(([k, [, x, y]]) => {
          const [name, face, tone] = AGENTS[k]
          return (
            <div key={'a' + k} className={`hub-a ${state(k)}`} style={{ left: 50 + (x - 50) * 0.53 + '%', top: 49 + (y - 49) * 0.53 + '%' }}>
              <span className={`t-${tone}`}><Avatar n={{ id: face }} size={36} /></span>
              <em>{state(k) === 'work' ? (hi ? 'काम कर रहा है' : 'Working') : name}</em>
            </div>
          )
        })}
        {Object.entries(TOOLS).map(([k, [name, x, y]]) => (
          <div key={k} className={`hub-t ${state(k)}`} style={{ left: x + '%', top: y + '%' }}>
            <span><Mark id={k} size={68} /></span>
            <em>{name}</em>
          </div>
        ))}
      </div>
      <div className="hub-tasks">
        {tasks.slice(-3).map((x) => <div key={x.id}><Mark id={x.tool} size={30} /><span>{x.text}</span><i>✓</i></div>)}
        {!tasks.length && <p>{hi ? 'आप पहले से जो टूल चलाते हैं, Buddy उन्हीं से जुड़ता है' : 'Plugs into the tools you already use'}</p>}
      </div>
    </div>
  )
}
