const benefits = [
  'Technicians near your town',
  'Chat directly with the technician',
  'Track your repair step by step',
  'A digital record of every repair',
]

function TrustStrip() {
  return (
    <aside className="trust-strip" aria-label="FixFlow benefits">
      <ul className="wrap trust-grid">
        {benefits.map((benefit) => (
          <li key={benefit}>
            <span className="trust-check" aria-hidden="true">✓</span>
            {benefit}
          </li>
        ))}
      </ul>
    </aside>
  )
}

export default TrustStrip
