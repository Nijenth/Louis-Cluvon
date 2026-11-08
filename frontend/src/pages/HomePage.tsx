// ============================================================
// FILE: frontend/src/pages/HomePage.tsx
//
// PURPOSE:
// Assemble the sections of your original Louis Cluvon homepage.
// ============================================================

// SECTION 1: Import our existing homepage components.
import HomeHero from "../components/HomeHero";
import HomeCollections from "../components/HomeCollections";
import HomeServices from "../components/HomeServices";
import HomeNewsletter from "../components/HomeNewsletter";
import HomeFooter from "../components/HomeFooter";
import { usePageTitle } from "../utils/usePageTitle";

// SECTION 2: Define the homepage.
export default function HomePage() {
  usePageTitle(null);
  return (
    <>
      <main>
        <HomeHero />
        <HomeCollections />
        <HomeServices />
        <HomeNewsletter />
      </main>
      <HomeFooter />
    </>
  );
}