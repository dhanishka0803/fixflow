import Photo from './Photo'
import Reveal from './Reveal'
import { StepArt1, StepArt2, StepArt3, StepArt4 } from './art/Scenes'

const steps = [
  {
    title: 'Describe the problem',
    description: 'Choose your appliance, add a photo and explain what is happening.',
    image: 'step-describe.jpg',
    art: <StepArt1 />,
    alt: 'Customer adding an appliance symptom and photo',
  },
  {
    title: 'Find technicians near you',
    description: 'Find technicians who match your appliance and location.',
    image: 'step-nearby.jpg',
    art: <StepArt2 />,
    alt: 'Map showing nearby technicians with distance indicators',
  },
  {
    title: 'Chat and book',
    description: 'Send your request, talk to the technician and agree a time.',
    image: 'step-chat.jpg',
    art: <StepArt3 />,
    alt: 'Customer and technician discussing an appliance repair',
  },
  {
    title: 'Track the repair',
    description: 'Follow each status update and keep your service record.',
    image: 'step-track.jpg',
    art: <StepArt4 />,
    alt: 'Repair progress tracker showing completed steps',
  },
]

function HowItWorks() {
  return (
    <section className="how-section" id="how">
      <div className="wrap">
        <Reveal>
          <p className="eyebrow">A CLEARER WAY TO GET IT FIXED</p>
          <h2 className="section-title">
            How it <em>works.</em>
          </h2>
        </Reveal>
        <div className="steps">
          {steps.map((step, index) => (
            <Reveal className="step-reveal" key={step.title}>
              <article className="step">
                <Photo
                  src={`/images/${step.image}`}
                  alt={step.alt}
                  fallback={step.art}
                  className="step-photo"
                />
                <div className="step-heading">
                  <span className="step-number">{String(index + 1).padStart(2, '0')}</span>
                  <h3>{step.title}</h3>
                </div>
                <p>{step.description}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export default HowItWorks
