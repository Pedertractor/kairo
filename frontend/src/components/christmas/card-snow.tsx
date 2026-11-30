import type { CSSProperties } from 'react'

// Fixed layout (left %, size px, duration s, delay s, drift px, opacity) so it never reshuffles.
const FLAKES: [number, number, number, number, number, number][] = [
  [4, 2, 5.5, -1.2, 6, 0.5],
  [11, 3, 7, -4.1, -4, 0.35],
  [19, 2, 6.2, -2.7, 5, 0.45],
  [27, 2.5, 8, -6.3, -6, 0.3],
  [35, 2, 5.8, -0.4, 4, 0.4],
  [43, 3, 7.4, -3.5, -5, 0.3],
  [51, 2, 6.6, -5.2, 6, 0.45],
  [59, 2.5, 5.4, -2.1, -3, 0.35],
  [67, 2, 7.8, -6.8, 5, 0.4],
  [75, 3, 6.1, -1.7, -6, 0.3],
  [83, 2, 7.2, -4.6, 4, 0.45],
  [91, 2.5, 5.9, -3.0, -4, 0.35],
  [97, 2, 6.8, -5.7, 3, 0.4],
]

/** A light snowfall inside the active timer card, behind its content. */
export function CardSnow() {
  return (
    <div
      aria-hidden='true'
      className='pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]'
    >
      {FLAKES.map(([left, size, duration, delay, drift, opacity]) => (
        <span
          key={left}
          className='xmas-card-flake'
          style={
            {
              left: `${left}%`,
              width: size,
              height: size,
              opacity,
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
              '--drift': `${drift}px`,
            } as CSSProperties
          }
        />
      ))}
      {/* Faint frost settling along the bottom edge */}
      <div className='absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-white/[0.06] to-transparent' />
    </div>
  )
}
