import { useMemo, type CSSProperties } from 'react'

import { useTheme } from '@/hooks/use-theme'

const FLAKE_COUNT = 55

/** Deterministic pseudo-random so the snow layout is stable across renders. */
function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 9301 + 49297) % 233280
    return value / 233280
  }
}

function Snowfall() {
  const flakes = useMemo(() => {
    const random = seeded(42)
    return Array.from({ length: FLAKE_COUNT }, (_, index) => {
      const size = 2 + random() * 5
      const duration = 9 + random() * 12
      return {
        id: index,
        style: {
          left: `${random() * 100}%`,
          width: size,
          height: size,
          opacity: 0.45 + random() * 0.5,
          animationDuration: `${duration}s`,
          animationDelay: `${-random() * duration}s`,
          filter: size > 5 ? 'blur(0.6px)' : undefined,
          '--drift': `${(random() - 0.5) * 80}px`,
        } as CSSProperties,
        swayDuration: `${3 + random() * 3}s`,
      }
    })
  }, [])

  return (
    <div
      aria-hidden='true'
      className='pointer-events-none fixed inset-0 z-30 overflow-hidden'
    >
      {flakes.map((flake) => (
        <div key={flake.id} className='xmas-flake' style={flake.style}>
          <span style={{ animationDuration: flake.swayDuration }} />
        </div>
      ))}
    </div>
  )
}

/** Falling snow, shown only while the Christmas palette is active. */
export function ChristmasDecorations() {
  const { palette } = useTheme()
  if (palette !== 'christmas') {
    return null
  }

  return <Snowfall />
}
