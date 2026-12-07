import { motion, useReducedMotion } from 'framer-motion'

export type ProblemKind =
  | 'not-draining'
  | 'not-spinning'
  | 'noise'
  | 'leak'
  | 'wont-start'
  | 'not-filling'
  | 'door'
  | 'vibration'

const ink = '#123C32'
const deep = '#092B25'
const cream = '#F7F5EE'
const sage = '#DCE7DD'
const lime = '#C8E56A'

function Machine({ x = 70, y = 90, scale = 1, spin = true }: { x?: number; y?: number; scale?: number; spin?: boolean }) {
  const reduceMotion = useReducedMotion()
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <rect x="0" y="0" width="172" height="226" rx="21" fill={cream} stroke={ink} strokeWidth="4" />
      <rect x="18" y="17" width="136" height="34" rx="10" fill={sage} />
      <rect x="29" y="28" width="55" height="9" rx="4" fill={ink} opacity=".7" />
      <circle cx="133" cy="34" r="8" fill={lime} stroke={ink} strokeWidth="2" />
      <circle cx="86" cy="137" r="63" fill={sage} stroke={ink} strokeWidth="4" />
      <motion.g
        style={{ transformOrigin: '86px 137px' }}
        animate={spin && !reduceMotion ? { rotate: 360 } : undefined}
        transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
      >
        <circle cx="86" cy="137" r="48" fill="#eff3ea" stroke={ink} strokeWidth="2" />
        <path d="M49 138c15-21 56-23 74 1-12 22-56 26-74-1Z" fill="#bdd5c7" />
        <path d="M56 126c15 12 46 13 61 1" fill="none" stroke={cream} strokeWidth="5" strokeLinecap="round" />
        <circle cx="64" cy="105" r="3" fill={lime} />
        <circle cx="111" cy="163" r="4" fill={lime} />
      </motion.g>
      <path d="M22 204h128" stroke={ink} strokeWidth="3" strokeLinecap="round" opacity=".3" />
    </g>
  )
}

function Pin({ x, y, delay = 0, color = ink }: { x: number; y: number; delay?: number; color?: string }) {
  const reduceMotion = useReducedMotion()
  return (
    <motion.g
      initial={reduceMotion ? false : { opacity: 0, scale: 0.6, y: 8 }}
      whileInView={reduceMotion ? undefined : { opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true }}
      animate={reduceMotion ? undefined : { y: [0, -3, 0] }}
      transition={{ delay, duration: 1.8, repeat: reduceMotion ? 0 : Infinity, ease: 'easeInOut' }}
      style={{ transformOrigin: `${x}px ${y}px` }}
    >
      <path d={`M${x} ${y + 22}c-9-13-15-20-15-29a15 15 0 1 1 30 0c0 9-6 16-15 29Z`} fill={color} />
      <circle cx={x} cy={y - 7} r="5" fill={lime} />
    </motion.g>
  )
}

export function HeroScene() {
  const reduceMotion = useReducedMotion()
  return (
    <svg viewBox="0 0 560 600" className="art-svg" role="img" aria-label="Washing machine and nearby repair technician illustration">
      <defs>
        <clipPath id="hero-arch"><path d="M48 600V256C48 116 138 32 280 32s232 84 232 224v344Z" /></clipPath>
      </defs>
      <path d="M48 600V256C48 116 138 32 280 32s232 84 232 224v344Z" fill={sage} />
      <g clipPath="url(#hero-arch)">
        <path d="M45 475c110-28 189 24 300 0s132-8 225-27v190H45Z" fill="#c6d9cd" />
        <motion.ellipse
          cx="276" cy="530" rx="190" ry="18" fill="none" stroke={lime} strokeWidth="5" opacity=".75"
          animate={reduceMotion ? undefined : { scaleX: [0.85, 1.08, 0.85], opacity: [.35, .8, .35] }}
          transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
        />
        <Machine x={74} y={172} scale={1.12} />
        <g transform="translate(356 185)">
          <circle cx="92" cy="52" r="29" fill="#c89170" />
          <path d="M63 48c4-26 49-41 62-4-20-4-37-15-62 4Z" fill={deep} />
          <path d="M45 152c2-46 17-70 47-70s47 24 49 70l18 94H26Z" fill={ink} />
          <path d="M54 112 22 161l39 18M130 112l33 43-27 21" fill="none" stroke="#c89170" strokeWidth="18" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M55 243 38 335m83-92 18 92" fill="none" stroke={deep} strokeWidth="24" strokeLinecap="round" />
          <path d="M22 340h48m55 0h44" stroke={deep} strokeWidth="13" strokeLinecap="round" />
          <rect x="145" y="264" width="57" height="43" rx="8" fill={lime} stroke={ink} strokeWidth="3" />
          <path d="M156 264v-10a18 18 0 0 1 36 0v10" fill="none" stroke={ink} strokeWidth="4" />
          <path d="M19 70a13 13 0 0 0 14 17l26 26 9-9-26-26a13 13 0 0 0-17-14l9 9-8 8Z" fill="none" stroke={lime} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        {[0, 1, 2, 3].map((bubble) => (
          <motion.circle
            key={bubble}
            cx={bubble % 2 ? 326 + bubble * 18 : 88 + bubble * 15}
            cy={440 - bubble * 23}
            r={5 + (bubble % 2) * 2}
            fill={cream}
            stroke="#91b4a1"
            strokeWidth="2"
            animate={reduceMotion ? undefined : { y: [0, -22, 0], opacity: [.3, .9, .3] }}
            transition={{ duration: 4 + bubble, delay: bubble * .6, repeat: Infinity, ease: 'easeInOut' }}
          />
        ))}
      </g>
      <path d="M48 600V256C48 116 138 32 280 32s232 84 232 224v344" fill="none" stroke={ink} strokeWidth="3" opacity=".12" />
    </svg>
  )
}

function StepArt({ step }: { step: 1 | 2 | 3 | 4 }) {
  const reduceMotion = useReducedMotion()
  const float = reduceMotion ? undefined : { y: [0, -4, 0] }
  const transition = { duration: 3.2, repeat: reduceMotion ? 0 : Infinity, ease: 'easeInOut' as const }

  if (step === 1) {
    return (
      <svg viewBox="0 0 280 180" className="art-svg" role="img" aria-label="Phone with a washing machine photo and repair description">
        <rect x="78" y="10" width="113" height="160" rx="22" fill={deep} />
        <rect x="85" y="20" width="99" height="140" rx="15" fill={cream} />
        <rect x="98" y="34" width="73" height="52" rx="8" fill={sage} />
        <rect x="119" y="42" width="31" height="39" rx="8" fill={cream} stroke={ink} strokeWidth="2" />
        <circle cx="134" cy="62" r="11" fill="none" stroke={ink} strokeWidth="2" />
        <rect x="98" y="98" width="64" height="8" rx="4" fill={ink} opacity=".2" />
        <motion.rect x="98" y="116" width="56" height="8" rx="4" fill={ink} opacity={0.48}
          initial={reduceMotion ? false : { scaleX: 0 }} animate={reduceMotion ? undefined : { scaleX: [0.35, 1, 1] }} style={{ transformOrigin: 'left' }}
          transition={{ duration: 3, repeat: Infinity, repeatDelay: 1 }} />
        <motion.rect x="98" y="133" width="39" height="7" rx="3" fill={lime}
          animate={reduceMotion ? undefined : { opacity: [.3, 1, .3] }} transition={{ duration: 2, repeat: Infinity }} />
        <motion.circle cx="218" cy="49" r="18" fill={lime} animate={float} transition={transition} />
        <path d="m210 49 6 6 11-13" fill="none" stroke={deep} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  if (step === 2) {
    return (
      <svg viewBox="0 0 280 180" className="art-svg" role="img" aria-label="Map with technician pins and a dotted distance route">
        <rect x="14" y="18" width="252" height="144" rx="22" fill={sage} />
        <path d="M28 115 83 63l46 32 46-53 65 41M54 31l22 48-18 67m86-113 8 50 56 48m-81-6-16 29" fill="none" stroke={cream} strokeWidth="12" strokeLinecap="round" />
        <path d="M70 111c32 1 39-41 80-31 31 8 38 26 70 4" fill="none" stroke={ink} strokeWidth="3" strokeDasharray="5 8" />
        <Pin x={72} y={71} delay={0} />
        <Pin x={149} y={40} delay={.25} color={deep} />
        <Pin x={219} y={76} delay={.5} />
        <motion.circle cx="150" cy="108" r="11" fill={lime} stroke={deep} strokeWidth="3"
          animate={reduceMotion ? undefined : { scale: [1, 1.22, 1] }} transition={{ duration: 2.2, repeat: Infinity }} />
      </svg>
    )
  }
  if (step === 3) {
    return (
      <svg viewBox="0 0 280 180" className="art-svg" role="img" aria-label="Customer and technician chat bubbles">
        <motion.g initial={reduceMotion ? false : { opacity: 0, x: -12 }} whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }} transition={{ duration: .6 }}>
          <rect x="22" y="27" width="155" height="67" rx="18" fill={sage} />
          <path d="m54 91-8 18 28-17" fill={sage} />
          <rect x="42" y="47" width="101" height="7" rx="3" fill={ink} opacity=".55" />
          <rect x="42" y="64" width="74" height="7" rx="3" fill={ink} opacity=".24" />
        </motion.g>
        <motion.g initial={reduceMotion ? false : { opacity: 0, x: 12 }} whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }} transition={{ duration: .6, delay: .45 }}>
          <rect x="104" y="103" width="154" height="57" rx="18" fill={ink} />
          <path d="m226 156 9 15-27-13" fill={ink} />
          <rect x="124" y="122" width="95" height="7" rx="3" fill={cream} opacity=".9" />
          <rect x="124" y="138" width="65" height="7" rx="3" fill={lime} />
        </motion.g>
        <motion.circle cx="238" cy="42" r="8" fill={lime}
          animate={reduceMotion ? undefined : { scale: [1, 1.4, 1] }} transition={{ duration: 2, repeat: Infinity }} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 280 180" className="art-svg" role="img" aria-label="Repair progress tracker with four steps">
      <path d="M43 85h194" stroke={ink} strokeWidth="4" opacity=".2" />
      <motion.path d="M43 85h194" stroke={ink} strokeWidth="4"
        initial={reduceMotion ? false : { pathLength: 0 }}
        whileInView={reduceMotion ? undefined : { pathLength: 1 }}
        viewport={{ once: true }} transition={{ duration: reduceMotion ? 0 : 1.7 }} />
      {[0, 1, 2, 3].map((item) => (
        <motion.g key={item} initial={reduceMotion ? false : { scale: .6, opacity: .35 }}
          whileInView={{ scale: 1, opacity: 1 }} viewport={{ once: true }}
          transition={{ delay: reduceMotion ? 0 : item * .35, duration: reduceMotion ? 0 : .4 }}
          style={{ transformOrigin: `${43 + item * 64}px 85px` }}>
          <circle cx={43 + item * 64} cy="85" r="15" fill={item < 3 ? lime : cream} stroke={ink} strokeWidth="3" />
          <path d={`m${37 + item * 64} 85 5 5 9-11`} fill="none" stroke={ink} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </motion.g>
      ))}
      <text x="140" y="137" textAnchor="middle" fill={ink} fontFamily="Manrope, sans-serif" fontSize="12" fontWeight="700">SUBMITTED · ACCEPTED · REPAIR · COMPLETE</text>
    </svg>
  )
}

export function StepArt1() { return <StepArt step={1} /> }
export function StepArt2() { return <StepArt step={2} /> }
export function StepArt3() { return <StepArt step={3} /> }
export function StepArt4() { return <StepArt step={4} /> }

export function ProblemArt({ kind }: { kind: ProblemKind }) {
  const reduceMotion = useReducedMotion()
  return (
    <svg viewBox="0 0 300 220" className="art-svg" role="img" aria-label={`Illustration: ${kind.replaceAll('-', ' ')}`}>
      <circle cx="150" cy="110" r="92" fill={sage} />
      <motion.g
        animate={kind === 'vibration' && !reduceMotion ? { x: [-2, 2, -2] } : undefined}
        transition={{ duration: .2, repeat: Infinity }}
      >
        <Machine x={76} y={8} scale={.86} spin={false} />
      </motion.g>
      {kind === 'not-draining' && (
        <>
          <path d="M111 126h78v28h-78Z" fill="#86b9a2" opacity=".8" />
          <motion.path d="M111 126h78v28h-78Z" fill="#86b9a2"
            animate={reduceMotion ? undefined : { y: [0, -2, 0] }} transition={{ duration: 3, repeat: Infinity }} />
          <path d="M213 144h25m-8-8 8 8-8 8" stroke={deep} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'not-spinning' && (
        <>
          <path d="M218 89a29 29 0 0 1-3 45m0 0 1-13m-1 13 12-4" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="224" y="56" width="8" height="18" rx="3" fill={deep} />
          <rect x="238" y="56" width="8" height="18" rx="3" fill={deep} />
        </>
      )}
      {kind === 'noise' && (
        <motion.g animate={reduceMotion ? undefined : { opacity: [.3, 1, .3] }} transition={{ duration: 1.7, repeat: Infinity }}>
          <path d="M218 89q20 16 0 32m9-45q38 29 0 58m10-72q55 43 0 86" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </motion.g>
      )}
      {kind === 'leak' && [0, 1, 2].map((drop) => (
        <motion.path key={drop} d={`M${121 + drop * 27} 190q-8 12 0 18 8-6 0-18Z`} fill="#76a993"
          animate={reduceMotion ? undefined : { y: [0, 6, 0], opacity: [.4, 1, .4] }}
          transition={{ duration: 1.8, delay: drop * .35, repeat: Infinity }} />
      ))}
      {kind === 'wont-start' && (
        <motion.g animate={reduceMotion ? undefined : { opacity: [1, .25, 1] }} transition={{ duration: 1.3, repeat: Infinity }}>
          <circle cx="224" cy="70" r="20" fill={lime} stroke={ink} strokeWidth="3" />
          <path d="M224 57v14m-9-4a14 14 0 1 0 18 0" fill="none" stroke={deep} strokeWidth="3" strokeLinecap="round" />
        </motion.g>
      )}
      {kind === 'not-filling' && (
        <>
          <path d="M99 18h38v10h-13v16h-11V28H99Zm25 26v14" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M124 58h30" stroke={ink} strokeWidth="4" strokeDasharray="3 7" />
        </>
      )}
      {kind === 'door' && (
        <>
          <rect x="214" y="58" width="34" height="32" rx="6" fill={lime} stroke={ink} strokeWidth="3" />
          <path d="M221 58v-7a10 10 0 0 1 20 0v7m-10 12v8" fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" />
        </>
      )}
      {kind === 'vibration' && (
        <path d="M55 83h-9m9 12h-14m14 12h-9m200-24h9m-9 12h14m-14 12h9" stroke={ink} strokeWidth="3" strokeLinecap="round" />
      )}
    </svg>
  )
}

export function FindTechniciansArt() {
  const reduceMotion = useReducedMotion()
  return (
    <svg viewBox="0 0 520 340" className="art-svg" role="img" aria-label="Map of nearby approved washing machine technicians">
      <rect x="16" y="18" width="488" height="304" rx="42" fill={sage} />
      <path d="m34 92 85-54 76 63 94-66 105 53 89-47M28 211l87-42 71 65 87-61 91 43 117-74M135 37l-2 80 46 57-40 116m152-285 10 107 75 54 4 116m85-278-12 64-77 44" fill="none" stroke={cream} strokeWidth="16" strokeLinecap="round" />
      {[55, 102, 160].map((radius) => (
        <motion.circle key={radius} cx="259" cy="177" r={radius} fill="none" stroke={ink} strokeWidth="2" opacity=".18"
          animate={reduceMotion ? undefined : { opacity: [.1, .35, .1] }}
          transition={{ duration: 4, delay: radius / 100, repeat: Infinity }} />
      ))}
      <Pin x={110} y={100} delay={0} />
      <Pin x={205} y={59} delay={.2} color={deep} />
      <Pin x={370} y={106} delay={.4} />
      <Pin x={402} y={220} delay={.6} color={deep} />
      <Pin x={166} y={238} delay={.8} />
      <motion.circle cx="259" cy="177" r="14" fill={lime} stroke={deep} strokeWidth="4"
        animate={reduceMotion ? undefined : { scale: [1, 1.12, 1] }} transition={{ duration: 2.4, repeat: Infinity }} />
    </svg>
  )
}

export function TechnicianArt() {
  const reduceMotion = useReducedMotion()
  return (
    <svg viewBox="0 0 560 390" className="art-svg" role="img" aria-label="Technician servicing a washing machine while a customer request arrives">
      <path d="M18 331h420M54 336v34m190-34v34" stroke={ink} strokeWidth="5" strokeLinecap="round" opacity=".25" />
      <rect x="38" y="123" width="205" height="208" rx="22" fill={cream} stroke={ink} strokeWidth="4" />
      <rect x="54" y="140" width="173" height="30" rx="9" fill={sage} />
      <circle cx="140" cy="245" r="58" fill={sage} stroke={ink} strokeWidth="4" />
      <circle cx="140" cy="245" r="43" fill="#f3f5ed" stroke={ink} strokeWidth="2" />
      <path d="M109 245c15-22 49-22 63 0-14 21-48 21-63 0Z" fill="#abcab8" />
      <circle cx="140" cy="245" r="8" fill={lime} />
      <path d="M83 207c-25-3-38 12-36 35 2 22 15 36 38 32" fill={cream} stroke={ink} strokeWidth="4" />
      <ellipse cx="67" cy="242" rx="11" ry="17" fill={sage} stroke={ink} strokeWidth="3" />
      <g transform="translate(260 82)">
        <circle cx="80" cy="40" r="27" fill="#c89170" />
        <path d="M54 39c4-24 47-34 55-2-19-2-32-14-55 2Z" fill={deep} />
        <path d="M39 141c3-44 17-65 42-65s42 21 44 65l15 93H22Z" fill={ink} />
        <path d="M46 111 15 147l41 22m67-56 31 33-29 21" fill="none" stroke="#c89170" strokeWidth="15" strokeLinecap="round" />
        <path d="m91 109 15-20 18 17-17 16" fill="none" stroke={lime} strokeWidth="6" strokeLinejoin="round" />
        <path d="M15 240h51m52 0h44" stroke={deep} strokeWidth="13" strokeLinecap="round" />
      </g>
      <motion.g animate={reduceMotion ? undefined : { y: [0, -5, 0] }} transition={{ duration: 4, repeat: Infinity }}>
        <rect x="345" y="36" width="192" height="108" rx="18" fill={cream} stroke={ink} strokeWidth="2" />
        <circle cx="371" cy="63" r="10" fill={lime} />
        <rect x="390" y="57" width="119" height="8" rx="4" fill={ink} opacity=".7" />
        <rect x="365" y="84" width="145" height="7" rx="3" fill={ink} opacity=".18" />
        <rect x="365" y="100" width="97" height="7" rx="3" fill={ink} opacity=".18" />
        <rect x="365" y="119" width="66" height="14" rx="7" fill={sage} />
        <text x="398" y="129" textAnchor="middle" fill={deep} fontSize="8" fontFamily="Manrope, sans-serif" fontWeight="700">NEW REQUEST</text>
      </motion.g>
      <motion.g animate={reduceMotion ? undefined : { x: [0, 4, 0] }} transition={{ duration: 3, repeat: Infinity }}>
        <path d="M421 192h104a16 16 0 0 1 16 16v34a16 16 0 0 1-16 16h-34l-19 18v-18h-51a16 16 0 0 1-16-16v-34a16 16 0 0 1 16-16Z" fill={lime} />
        <circle cx="448" cy="226" r="4" fill={deep} /><circle cx="472" cy="226" r="4" fill={deep} /><circle cx="496" cy="226" r="4" fill={deep} />
      </motion.g>
    </svg>
  )
}

export function SmartHelpArt() {
  const reduceMotion = useReducedMotion()
  return (
    <svg viewBox="0 0 520 360" className="art-svg" role="img" aria-label="Symptom suggestion and similar repair record cards">
      <rect x="36" y="30" width="340" height="150" rx="24" fill={cream} />
      <text x="64" y="68" fill={deep} fontSize="13" fontFamily="Manrope, sans-serif" fontWeight="700">CUSTOMER DESCRIPTION</text>
      <rect x="60" y="91" width="249" height="42" rx="11" fill={sage} />
      <text x="77" y="118" fill={ink} fontSize="18" fontFamily="Manrope, sans-serif" fontWeight="700">not spinning</text>
      <motion.rect x="74" y="99" width="139" height="30" rx="7" fill={lime} opacity=".62"
        initial={{ x: 0 }} animate={reduceMotion ? undefined : { x: [0, 137, 0] }}
        transition={{ duration: 5, repeat: Infinity, repeatDelay: 1 }} />
      <motion.g initial={reduceMotion ? false : { opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }} transition={{ duration: .7, delay: .3 }}>
        <rect x="286" y="126" width="194" height="55" rx="14" fill={lime} stroke={ink} strokeWidth="2" />
        <text x="383" y="150" textAnchor="middle" fill={deep} fontSize="12" fontFamily="Manrope, sans-serif" fontWeight="800">POSSIBLE SYMPTOM</text>
        <text x="383" y="168" textAnchor="middle" fill={ink} fontSize="10" fontFamily="Manrope, sans-serif">Technician verifies in person</text>
      </motion.g>
      <motion.g initial={reduceMotion ? false : { y: 18, opacity: 0 }} whileInView={{ y: 0, opacity: 1 }}
        viewport={{ once: true }} transition={{ duration: .7, delay: .8 }}>
        <rect x="93" y="218" width="354" height="113" rx="22" fill={ink} />
        <circle cx="127" cy="253" r="13" fill={lime} />
        <path d="m121 253 4 4 8-9" fill="none" stroke={deep} strokeWidth="2.5" strokeLinecap="round" />
        <text x="153" y="250" fill={cream} fontSize="12" fontFamily="Manrope, sans-serif" fontWeight="700">SIMILAR PAST REPAIR</text>
        <rect x="119" y="274" width="265" height="7" rx="4" fill={cream} opacity=".7" />
        <rect x="119" y="291" width="213" height="7" rx="4" fill={cream} opacity=".35" />
      </motion.g>
    </svg>
  )
}

export function FinalCtaArt() {
  const reduceMotion = useReducedMotion()
  return (
    <svg viewBox="0 0 370 250" className="art-svg" role="img" aria-label="Washing machine with a completed repair check mark">
      <ellipse cx="176" cy="223" rx="132" ry="12" fill={ink} opacity=".1" />
      <Machine x={77} y={6} scale={1.08} />
      <motion.g initial={reduceMotion ? false : { scale: .4, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }}
        viewport={{ once: true }} transition={{ type: 'spring', stiffness: 180, damping: 12, delay: .25 }}
        style={{ transformOrigin: '271px 64px' }}>
        <circle cx="271" cy="64" r="36" fill={lime} stroke={deep} strokeWidth="4" />
        <path d="m254 64 12 12 23-26" fill="none" stroke={deep} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </motion.g>
    </svg>
  )
}
