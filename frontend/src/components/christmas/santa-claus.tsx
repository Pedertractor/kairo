import { cn } from '@/lib/utils'

interface SantaClausProps {
  /** Santa peeks with his eyes closed while the timer is paused. */
  sleeping?: boolean
  className?: string
}

const SKIN = '#f6c9a8'
const RED = '#d42a2a'
const RED_DARK = '#a51d1d'
const SNOW = '#fbfbf8'
const SNOW_SHADE = '#e4e6ea'
const MITTEN = '#2f6b3a'
const MITTEN_DARK = '#245530'
const EYE = '#3b2a20'

/** Santa climbing up behind the card, peeking over its edge and sliding back down. */
export function SantaClaus({ sleeping = false, className }: SantaClausProps) {
  return (
    <div
      aria-hidden='true'
      className={cn('pointer-events-none select-none', className)}
    >
      {/* Clip box: its bottom edge is the card's top edge, so Santa hides behind it */}
      <div className='absolute inset-0 overflow-hidden'>
        <svg viewBox='0 0 72 64' className='xmas-peek h-full w-full'>
          {/* Body */}
          <path d='M10 64 C10 52 18 46 31 46 C44 46 52 52 52 64 Z' fill={RED} />
          <rect x='27.5' y='48' width='7' height='16' fill={SNOW} />

          {/* Hat */}
          <path
            d='M14 26 C15 12 26 4 38 6 C47 8 53 13 56 22 L50 24 C47 18 44 16 40 16 L48 26 Z'
            fill={RED}
          />
          <path d='M38 8 C44 9 48 12 50 16 C46 14 42 13 38 13 Z' fill={RED_DARK} opacity='0.5' />
          <circle cx='54' cy='24' r='4.5' fill={SNOW} />

          {/* Face */}
          <ellipse cx='31' cy='35' rx='13' ry='11' fill={SKIN} />
          <circle cx='22' cy='39' r='2.6' fill='#f08a8a' opacity='0.6' />
          <circle cx='40' cy='39' r='2.6' fill='#f08a8a' opacity='0.6' />

          {sleeping ? (
            <>
              <path d='M23.5 34 q2.5 2.2 5 0' stroke={EYE} strokeWidth='1.4' fill='none' strokeLinecap='round' />
              <path d='M33.5 34 q2.5 2.2 5 0' stroke={EYE} strokeWidth='1.4' fill='none' strokeLinecap='round' />
            </>
          ) : (
            <>
              {/* Eyes dart side to side (and blink) while he peeks */}
              <g className='xmas-look'>
                <g className='xmas-blink'>
                  <circle cx='26' cy='34' r='1.7' fill={EYE} />
                  <circle cx='36' cy='34' r='1.7' fill={EYE} />
                  <circle cx='26.6' cy='33.4' r='0.5' fill='white' />
                  <circle cx='36.6' cy='33.4' r='0.5' fill='white' />
                </g>
              </g>
              <path d='M23 30.5 q3 -2 6 0' stroke={SNOW} strokeWidth='1.6' fill='none' strokeLinecap='round' />
              <path d='M33 30.5 q3 -2 6 0' stroke={SNOW} strokeWidth='1.6' fill='none' strokeLinecap='round' />
            </>
          )}

          {/* Beard & mustache */}
          <path
            d='M16 36 C14 48 21 58 31 59 C41 58 48 48 46 36 C42 43 37 45 31 45 C25 45 20 43 16 36 Z'
            fill={SNOW}
            stroke={SNOW_SHADE}
            strokeWidth='0.8'
          />
          <path d='M31 41 C27 38 21 39 20 43 C24 45 28 44 31 42 Z' fill={SNOW} stroke={SNOW_SHADE} strokeWidth='0.6' />
          <path d='M31 41 C35 38 41 39 42 43 C38 45 34 44 31 42 Z' fill={SNOW} stroke={SNOW_SHADE} strokeWidth='0.6' />
          <circle cx='31' cy='39' r='2.7' fill='#e8766b' />

          {/* Hat brim */}
          <rect x='12' y='23' width='38' height='7.5' rx='3.75' fill={SNOW} />
          <rect x='12' y='27' width='38' height='3.5' rx='1.75' fill={SNOW_SHADE} opacity='0.6' />
        </svg>

        {/* Hands gripping the card edge the whole time he is up */}
        <svg viewBox='0 0 72 64' className='xmas-grip absolute inset-0 h-full w-full'>
          {[
            { x: 10, thumb: 1 },
            { x: 54, thumb: -1 },
          ].map(({ x, thumb }) => (
            <g key={x}>
              <rect x={x - 5.5} y='60' width='11' height='4' fill={RED} />
              <rect x={x - 6.5} y='56.5' width='13' height='4.5' rx='2.25' fill={SNOW} />
              <path
                d={`M${x - 6} 57 C${x - 6.5} 50 ${x + 6.5} 50 ${x + 6} 57 Z`}
                fill={MITTEN}
              />
              <ellipse
                cx={x + thumb * 6}
                cy='54.5'
                rx='2'
                ry='2.8'
                fill={MITTEN_DARK}
                transform={`rotate(${thumb * 25} ${x + thumb * 6} 54.5)`}
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}
