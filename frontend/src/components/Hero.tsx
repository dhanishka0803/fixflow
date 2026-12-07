import ActionLink from './ActionLink'
import Photo from './Photo'
import { HeroScene } from './art/Scenes'

function Hero() {
  return (
    <section className="wrap hero" id="top">
      <div className="hero-copy">
        <p className="eyebrow">SMARTER APPLIANCE REPAIRS</p>
        <h1>
          Appliance problems? Let’s fix them <em>smarter.</em>
        </h1>
        <p className="hero-intro">
          From describing the problem to finding a nearby technician, FixFlow AI makes appliance
          repairs simpler, smarter and more convenient.
        </p>
        <div className="actions hero-actions">
          <ActionLink href="/register" filled>
            Find a technician <span aria-hidden="true">↗</span>
          </ActionLink>
          <ActionLink href="/register-technician">
            I'm a technician
          </ActionLink>
        </div>
      </div>
      <div className="hero-visual">
        <Photo
          src="/images/hero-technician-washer.jpg"
          alt="Washing machine repair technician working in a customer's home"
          fallback={<HeroScene />}
          className="hero-photo"
          reveal
        />
        <div className="hero-chip">
          <span className="pulse-dot" aria-hidden="true" />
          Technicians near you
        </div>
      </div>
    </section>
  )
}

export default Hero
