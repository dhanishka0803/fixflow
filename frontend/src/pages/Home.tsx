import AiSection from '../components/AiSection'
import Categories from '../components/Categories'
import DistrictStrip from '../components/DistrictStrip'
import FinalCta from '../components/FinalCta'
import Footer from '../components/Footer'
import Hero from '../components/Hero'
import HowItWorks from '../components/HowItWorks'
import Navbar from '../components/Navbar'
import TechnicianSection from '../components/TechnicianSection'
import TrustStrip from '../components/TrustStrip'

function Home() {
  return (
    <div className="home-page min-h-screen bg-cream text-charcoal">
      <Navbar />
      <main>
        <Hero />
        <TrustStrip />
        <HowItWorks />
        <Categories />
        <DistrictStrip />
        <AiSection />
        <TechnicianSection />
        <FinalCta />
      </main>
      <Footer />
    </div>
  )
}

export default Home
