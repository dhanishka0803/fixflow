import Photo from './Photo'
import Reveal from './Reveal'
import { FindTechniciansArt } from './art/Scenes'

const districts = ['Chennai', 'Coimbatore', 'Madurai', 'Salem', 'Tiruchirappalli', 'Tirunelveli']

function DistrictStrip() {
  return (
    <section className="district-section" aria-labelledby="district-title">
      <div className="wrap district-layout">
        <Reveal className="district-copy">
          <p className="eyebrow">LOCAL KNOW-HOW, CLOSER TO HOME</p>
          <h2 className="section-title" id="district-title">
            Find technicians <em>by district.</em>
          </h2>
          <p className="district-intro">
            Find appliance repair professionals serving your district and town.
          </p>
          <nav className="district-chips" aria-label="Example Tamil Nadu districts">
            {districts.map((district) => (
              <a href="/register" key={district}>{district}</a>
            ))}
          </nav>
        </Reveal>
        <Reveal className="district-art">
          <Photo
            alt="Map showing a customer's location and nearby technician markers"
            fallback={<FindTechniciansArt />}
            className="district-photo"
          />
        </Reveal>
      </div>
    </section>
  )
}

export default DistrictStrip
