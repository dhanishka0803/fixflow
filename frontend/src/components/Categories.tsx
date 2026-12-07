import { useNavigate } from 'react-router-dom'
import Reveal from './Reveal'
import Photo from './Photo'

const appliances = [
  {
    key: 'washing-machine',
    title: 'Washing Machine',
    description: 'Not draining, noisy or not spinning.',
    image: 'washing-machines.jpg',
    icon: '▣',
  },
  {
    key: 'television',
    title: 'Television',
    description: 'No picture, sound issues or flickering.',
    icon: '▱',
  },
  {
    key: 'refrigerator',
    title: 'Refrigerator',
    description: 'Not cooling, leaking or making unusual noise.',
    image: 'refrigerators.jpg',
    icon: '▯',
  },
  {
    key: 'fan',
    title: 'Fan',
    description: 'Not spinning, noisy or wobbling.',
    icon: '✳',
  },
  {
    key: 'air-conditioner',
    title: 'Air Conditioner',
    description: 'Weak cooling, leaking or not starting.',
    image: 'air-conditioners.jpg',
    icon: '❄',
  },
  {
    key: 'microwave-oven',
    title: 'Microwave Oven',
    description: 'Not heating, sparking or door problems.',
    icon: '▣',
  },
] as const

function ApplianceArt({ icon, title }: { icon: string; title: string }) {
  return (
    <svg viewBox="0 0 300 220" className="art-svg" role="img" aria-label={`${title} illustration`}>
      <rect x="28" y="24" width="244" height="172" rx="34" fill="#DCE7DD" />
      <circle cx="150" cy="110" r="67" fill="#F7F5EE" />
      <text
        x="150"
        y="134"
        textAnchor="middle"
        fill="#123C32"
        fontFamily="Manrope, sans-serif"
        fontSize="76"
        fontWeight="700"
      >
        {icon}
      </text>
    </svg>
  )
}

function Categories() {
  const navigate = useNavigate()

  return (
    <section className="problems-section" id="services">
      <div className="wrap">
        <Reveal>
          <p className="eyebrow">APPLIANCE REPAIR, MADE SIMPLER</p>
          <h2 className="section-title">
            Find the right <em>expert.</em>
          </h2>
        </Reveal>
        <div className="appliance-category-grid">
          {appliances.map((appliance) => (
            <Reveal className="problem-reveal" key={appliance.key}>
              <div className="problem-card appliance-cat-card">
                <Photo
                  src={'image' in appliance ? `/images/${appliance.image}` : undefined}
                  alt={`${appliance.title} repair`}
                  fallback={<ApplianceArt icon={appliance.icon} title={appliance.title} />}
                  className="problem-photo appliance-cat-photo"
                />
                <div className="problem-copy">
                  <h3>{appliance.title}</h3>
                  <p>{appliance.description}</p>
                  <button
                    type="button"
                    className="appliance-cat-btn"
                    onClick={() => navigate('/register')}
                  >
                    Find technicians ↗
                  </button>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export default Categories
