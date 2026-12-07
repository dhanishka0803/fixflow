const statusSteps = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'technician_on_the_way', label: 'On the way' },
  { key: 'arrived', label: 'Arrived' },
  { key: 'in_progress', label: 'In progress' },
  { key: 'completed', label: 'Completed' },
]

function StatusTracker({ status }: { status: string }) {
  if (status === 'cancelled') {
    return (
      <div className="status-tracker-cancelled" role="status" aria-label="Repair status: cancelled">
        <span className="tracker-marker">✕</span>
        <span>Cancelled</span>
      </div>
    )
  }
  const currentIndex = statusSteps.findIndex((step) => step.key === status)
  return (
    <ol className="status-tracker" aria-label={`Repair status: ${status.replaceAll('_', ' ')}`}>
      {statusSteps.map((step, index) => (
        <li
          key={step.key}
          className={[
            index < currentIndex ? 'tracker-done' : '',
            index === currentIndex ? 'tracker-current' : '',
          ].filter(Boolean).join(' ')}
          aria-current={index === currentIndex ? 'step' : undefined}
        >
          <span className="tracker-marker">{index < currentIndex ? '✓' : index + 1}</span>
          <span>{step.label}</span>
        </li>
      ))}
    </ol>
  )
}

export default StatusTracker
