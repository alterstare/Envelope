// Touch screens on a PC (a Windows tablet / touch laptop): a finger can't
// hover, so while the last pointer was a finger <html> carries `touch` —
// controls that show on hover are shown (env.css end), what a hover opens a
// tap opens (음량), tooltips stay off. Moving a mouse takes it away again
// (laptops with both).
import { useEffect, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'

let touch = false
const subs = new Set<(t: boolean) => void>()
let watching = false

export const isTouch = (): boolean => touch

function set(t: boolean): void {
  if (t === touch) return
  touch = t
  document.documentElement.classList.toggle('touch', t)
  subs.forEach((f) => f(t))
}

export function watchPointer(): void {
  if (watching) return
  watching = true
  window.addEventListener('pointerdown', (e) => set(e.pointerType === 'touch'), true)
  // a finger also sends pointermove (type touch); only a real mouse moving ends touch mode
  window.addEventListener('pointermove', (e) => e.pointerType === 'mouse' && set(false), true)
  watchLongPress()
}

// Press and hold with a finger = right click (context menus on cards, tabs,
// tracks …): a held finger that hasn't moved opens the menu where it is. A
// menu the system opens for the same hold right after is dropped (no two
// menus), and lifting the finger isn't a click.
const HOLD_MS = 550
function watchLongPress(): void {
  let timer = 0
  let start: { x: number; y: number; target: EventTarget | null } | null = null
  let fired = 0
  let lifted = 0
  const cancel = (): void => {
    window.clearTimeout(timer)
    start = null
  }
  window.addEventListener(
    'pointerdown',
    (e) => {
      cancel()
      // a new finger down = a new gesture: the last hold's lift is over
      if (fired && lifted) fired = lifted = 0
      if (e.pointerType !== 'touch' || !e.isPrimary) return
      // text fields keep the system's own menu (copy / paste)
      if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return
      start = { x: e.clientX, y: e.clientY, target: e.target }
      timer = window.setTimeout(() => {
        const s = start
        start = null
        if (!s || !(s.target instanceof Element) || !s.target.isConnected) return
        fired = Date.now()
        s.target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: s.x, clientY: s.y, button: 2, buttons: 0 }))
      }, HOLD_MS)
    },
    true
  )
  window.addEventListener('pointermove', (e) => start && e.pointerType === 'touch' && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10 && cancel(), true)
  // the hold that opened a menu ends: its lift is swallowed (below), later taps aren't
  window.addEventListener(
    'pointerup',
    (e) => {
      cancel()
      if (fired && !lifted && e.pointerType === 'touch') lifted = Date.now()
    },
    true
  )
  window.addEventListener('pointercancel', cancel, true)
  window.addEventListener(
    'contextmenu',
    (e) => {
      // Windows' own press-and-hold menu comes as the finger lifts
      if (!e.isTrusted || !fired || (lifted && Date.now() - lifted > 300)) return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true
  )
  // the lift's mouse events (a tap's) would close the menu again
  for (const type of ['mousedown', 'mouseup', 'click'] as const)
    window.addEventListener(
      type,
      (e) => {
        if (!fired) return
        if (lifted && Date.now() - lifted > 300) {
          fired = lifted = 0
          return
        }
        e.preventDefault()
        e.stopImmediatePropagation()
      },
      true
    )
}


export function useTouch(): boolean {
  const [t, setT] = useState(touch)
  useEffect(() => {
    subs.add(setT)
    return () => void subs.delete(setT)
  }, [])
  return t
}

// Long press then drag (a finger has no HTML drag-and-drop): `onMove` with
// the element under the finger as it moves, `onDrop` when it lifts. Returns
// a pointerdown handler.
export function longPressDrag<T extends HTMLElement>(
  onStart: () => void,
  onMove: (under: Element | null) => void,
  onDrop: (under: Element | null) => void,
  ms = 400
): (e: ReactPointerEvent<T>) => void {
  return (e) => {
    if (e.pointerType !== 'touch') return
    const el = e.currentTarget
    const x0 = e.clientX
    const y0 = e.clientY
    let dragging = false
    const timer = window.setTimeout(() => {
      dragging = true
      onStart()
    }, ms)
    const under = (ev: PointerEvent): Element | null => document.elementFromPoint(ev.clientX, ev.clientY)
    const move = (ev: PointerEvent): void => {
      if (!dragging) {
        // moved before the press was long: a scroll, not a drag
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) end()
        return
      }
      ev.preventDefault()
      onMove(under(ev))
    }
    const up = (ev: PointerEvent): void => {
      if (dragging) {
        onDrop(under(ev))
        // the lift after a drag isn't a tap
        el.addEventListener('click', stop, true)
        window.setTimeout(() => el.removeEventListener('click', stop, true), 400)
      }
      end()
    }
    const stop = (c: Event): void => c.stopPropagation()
    const end = (): void => {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', end, true)
    }
    window.addEventListener('pointermove', move, { capture: true, passive: false })
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', end, true)
  }
}
