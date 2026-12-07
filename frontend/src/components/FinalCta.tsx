import ActionLink from './ActionLink'
import Photo from './Photo'
import Reveal from './Reveal'
import { FinalCtaArt } from './art/Scenes'

function FinalCta() {
  return (
    <section className="final-cta" id="start">
      <div className="wrap final-layout">
        <Reveal className="final-copy">
          <p className="eyebrow">READY WHEN YOU ARE</p>
          <h2>
            Your next repair <em>starts here.</em>
          </h2>
          <div className="actions final-actions">
            <ActionLink href="/register" filled>
              Find a technician <span aria-hidden="true">↗</span>
            </ActionLink>
            <ActionLink href="#how">See how it works</ActionLink>
          </div>
        </Reveal>
        <Reveal className="final-art">
          <Photo
            src="/images/final-cta.jpg"
            alt="Washing machine with a green check mark for a completed repair"
            fallback={<FinalCtaArt />}
            className="final-photo"
          />
        </Reveal>
      </div>
    </section>
  )
}

export default FinalCta
