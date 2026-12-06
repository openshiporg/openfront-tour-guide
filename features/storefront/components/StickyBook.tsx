'use client'

import React from 'react'

// Phone-width booking bar: stays at the bottom of a tour page until the booking card scrolls into view.
export function StickyBook({ price, unit }: { price: string; unit: string }) {
  const [show, setShow] = React.useState(false)
  React.useEffect(() => {
    const el = document.getElementById('book')
    if (!el) return
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top > 0))
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div aria-hidden={!show} className={`fixed inset-x-0 bottom-0 z-30 border-t border-[#14213d]/10 bg-white/95 px-5 py-3 shadow-[0_-12px_30px_-18px_rgba(14,22,38,.5)] backdrop-blur transition-transform duration-300 lg:hidden ${show ? 'translate-y-0' : 'translate-y-full'}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <p className="min-w-0"><span className="block text-xs text-[#14213d]/60">From</span><span className="text-lg font-semibold">{price}</span> <span className="text-xs text-[#14213d]/60">{unit}</span></p>
        <a href="#book" tabIndex={show ? 0 : -1} className="gold-btn inline-flex min-h-12 items-center rounded-xl px-6 text-sm font-semibold">See times</a>
      </div>
    </div>
  )
}
