import { useLayoutEffect, useRef, useState } from 'react'
import type { Link } from '../data/blueprint'

/**
 * Draws lines between elements marked with data-node inside the parent element.
 * A node nested in a data-box (an ERD column) uses the box's side edges and its own height.
 */
export function Connectors({ links }: { links: Link[] }) {
  const ref = useRef<SVGSVGElement>(null)
  const [paths, setPaths] = useState<string[]>([])

  useLayoutEffect(() => {
    const parent = ref.current!.parentElement!
    const measure = () => {
      const origin = parent.getBoundingClientRect()
      const rect = (id: string) => {
        const node = parent.querySelector(`[data-node="${id}"]`)!
        const row = node.getBoundingClientRect()
        const box = (node.closest('[data-box]') ?? node).getBoundingClientRect()
        return {
          left: box.left - origin.left, right: box.right - origin.left, center: (box.left + box.right) / 2 - origin.left,
          top: row.top - origin.top, bottom: row.bottom - origin.top, middle: (row.top + row.bottom) / 2 - origin.top, width: box.width,
        }
      }
      setPaths(links.map((link) => draw(link, rect(link.from), rect(link.to))))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [links])

  return (
    <svg ref={ref} className="connectors" aria-hidden="true">
      {paths.map((d, i) => <path key={i} d={d} />)}
    </svg>
  )
}

type Rect = Record<'left' | 'right' | 'center' | 'top' | 'bottom' | 'middle' | 'width', number>

function draw({ kind, end, at = 0.5 }: Link, a: Rect, b: Rect) {
  if (kind === 'side') {
    const mid = (a.right + b.left) / 2
    return `M${a.right} ${a.middle}H${mid}V${b.middle}H${b.left}` + tip(end, b.left, b.middle, 'right')
  }
  if (kind === 'vertical') return `M${b.center} ${a.bottom}V${b.top}` + tip(end, b.center, b.top, 'down')
  if (kind === 'over') {
    const y = Math.min(a.top, b.top) - 12
    return `M${a.center} ${a.top}V${y}H${b.center}V${b.top}` + tip(end, b.center, b.top, 'down')
  }
  const x = a.left + a.width * at
  const y = (a.bottom + b.top) / 2
  return `M${x} ${a.bottom}V${y}H${b.center}V${b.top}` + tip(end, b.center, b.top, 'down')
}

/** Arrowhead, crow's foot (many), or a single bar (one) where the line meets the target. */
function tip(end: Link['end'], x: number, y: number, dir: 'right' | 'down') {
  // `back` runs away from the target along the line, `side` runs across it.
  const p = (back: number, side: number) => (dir === 'right' ? `${x - back} ${y + side}` : `${x + side} ${y - back}`)
  if (end === 'arrow') return `M${p(5, -4)}L${p(0, 0)}L${p(5, 4)}`
  if (end === 'many') return `M${p(0, -5)}L${p(9, 0)}L${p(0, 5)}`
  return `M${p(6, -5)}L${p(6, 5)}`
}
