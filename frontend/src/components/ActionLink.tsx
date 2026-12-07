import { motion, useReducedMotion } from 'framer-motion'
import type { MouseEventHandler, ReactNode } from 'react'

type ActionLinkProps = {
  children: ReactNode
  filled?: boolean
  href: string
  className?: string
  onClick?: MouseEventHandler<HTMLAnchorElement>
}

function ActionLink({
  children,
  className = '',
  filled = false,
  ...props
}: ActionLinkProps) {
  const reduceMotion = useReducedMotion()
  const classes = `btn${filled ? ' btn-fill' : ''}${className ? ` ${className}` : ''}`

  return (
    <motion.a
      {...props}
      className={classes}
      whileHover={reduceMotion ? undefined : { y: -2 }}
      whileTap={reduceMotion ? undefined : { scale: 0.98 }}
    >
      {children}
    </motion.a>
  )
}

export default ActionLink
