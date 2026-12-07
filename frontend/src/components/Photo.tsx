import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { ReactNode } from 'react'

type PhotoProps = {
  src?: string
  alt: string
  fallback: ReactNode
  className?: string
  reveal?: boolean
}

function Photo({ src, alt, fallback, className = '', reveal = false }: PhotoProps) {
  const [loaded, setLoaded] = useState(false)
  const [missing, setMissing] = useState(!src)
  const reduceMotion = useReducedMotion()
  return (
    <motion.figure
      className={`photo${className ? ` ${className}` : ''}`}
      initial={reveal && !reduceMotion ? { clipPath: 'inset(0 0 100% 0)' } : false}
      animate={reveal && !reduceMotion ? { clipPath: 'inset(0 0 0 0)' } : undefined}
      transition={{ duration: 1.1, ease: [0.2, 0.7, 0.2, 1] }}
      whileHover={reduceMotion ? undefined : { y: -2 }}
    >
      {src && !missing && (
        <img
          src={src}
          alt={loaded ? alt : ''}
          aria-hidden={!loaded}
          loading="lazy"
          decoding="async"
          className={loaded ? 'photo-loaded' : 'photo-loading'}
          onLoad={() => setLoaded(true)}
          onError={() => setMissing(true)}
        />
      )}
      {(!loaded || missing) && (
        <div className="photo-fallback" aria-hidden={loaded}>
          {fallback}
        </div>
      )}
    </motion.figure>
  )
}

export default Photo
