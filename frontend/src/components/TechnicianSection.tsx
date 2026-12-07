import ActionLink from './ActionLink'
import Photo from './Photo'
import Reveal from './Reveal'
import { TechnicianArt } from './art/Scenes'

function TechnicianSection() {
  return (
    <section className="technician-section" id="technicians">
      <div className="wrap technician">
        <Reveal className="technician-visual">
          <Photo
            src="/images/technician-workshop.jpg"
            alt="Appliance technician at a workbench with a new service request"
            fallback={<TechnicianArt />}
            className="technician-photo"
            reveal
          />
        </Reveal>
        <Reveal className="technician-copy">
          <p className="eyebrow">BUILT FOR THE PEOPLE WHO FIX IT</p>
          <h2 className="section-title">
            Good technicians deserve more customers and better tools.
          </h2>
          <p>
            Get discovered by customers in your area, chat with them, manage requests and keep every repair on record.
          </p>
          <ActionLink href="/register-technician" filled>
            Join as a technician <span aria-hidden="true">↗</span>
          </ActionLink>
        </Reveal>
      </div>
    </section>
  )
}

export default TechnicianSection
