import Photo from './Photo'
import Reveal from './Reveal'
import { SmartHelpArt } from './art/Scenes'

const features = [
  {
    title: 'Symptom suggestions',
    description: 'Our AI suggests the likely problem category from your description.',
  },
  {
    title: 'Similar past repairs',
    description: 'Technicians see comparable completed cases.',
  },
  {
    title: 'Safe checks',
    description: 'Simple external checks you can try while you wait.',
  },
]

function AiSection() {
  return (
    <section className="ai-section" aria-labelledby="smart-help-title">
      <div className="wrap ai-layout">
        <Reveal className="ai-copy">
          <p className="eyebrow">SMART SUPPORT, REAL PEOPLE</p>
          <h2 className="section-title" id="smart-help-title">
            Smart help, <em>human experts.</em>
          </h2>
          <div className="ai-features">
            {features.map((feature) => (
              <article className="ai-row" key={feature.title}>
                <span className="ai-dot" aria-hidden="true">✓</span>
                <div>
                  <h3>{feature.title}</h3>
                  <p>{feature.description}</p>
                </div>
              </article>
            ))}
          </div>
          <p className="ai-note">
            AI suggestions are preliminary. A qualified technician will confirm
            the actual fault.
          </p>
        </Reveal>
        <Reveal className="ai-art">
          <Photo
            alt="AI highlights a possible symptom for a technician to review, alongside a similar repair"
            fallback={<SmartHelpArt />}
            className="smart-help-photo"
          />
        </Reveal>
      </div>
    </section>
  )
}

export default AiSection
