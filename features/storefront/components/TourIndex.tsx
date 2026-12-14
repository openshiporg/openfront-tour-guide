'use client'

import { useState, type ReactNode } from 'react'

export function TourIndex({ items }: { items: { id: string; kind: string; card: ReactNode }[] }) {
  const [filter, setFilter] = useState('')
  const kinds = [...new Set(items.map(item => item.kind))]
  return (
    <section className="frame collection" id="tours">
      <div className="collection-top">
        <h2>Explore tours</h2>
        {kinds.length > 1 && <div className="filters" role="group" aria-label="Filter tours">
          {['', ...kinds].map(kind => <button key={kind} type="button" onClick={() => setFilter(kind)} aria-pressed={filter === kind}>{kind || 'All tours'}</button>)}
        </div>}
      </div>
      <ul className="trips" aria-live="polite">
        {items.filter(item => !filter || item.kind === filter).map(item => <li key={item.id}>{item.card}</li>)}
      </ul>
    </section>
  )
}
