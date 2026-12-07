type LoadingSkeletonProps = {
  label?: string
}

function LoadingSkeleton({ label = 'Loading content' }: LoadingSkeletonProps) {
  return (
    <div className="loading-skeleton-group" aria-label={label} role="status">
      <span className="loading-skeleton loading-skeleton-heading" />
      <span className="loading-skeleton" />
      <span className="loading-skeleton" />
      <span className="loading-skeleton loading-skeleton-short" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

export default LoadingSkeleton
