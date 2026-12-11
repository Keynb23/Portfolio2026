import { useRef } from "react";
import Nav from "./components/Nav";
import Hero from "./components/Hero";
import Experience from "./components/Experience";
import Projects from "./components/Projects";
import Skills from "./components/Skills";
import Podcast from "./components/Podcast";
import Contact from "./components/Contact";
import Footer from "./components/Footer";
import ResumeDialog from "./components/ResumeDialog";
import SpaceApp from "./space/SpaceApp";
import { prefersReducedMotion } from "./animation/motion";

// Everyone gets the 3D flight through space, except people who asked the
// OS for reduced motion: they get the flat, static version of the site.
const useSpace = !prefersReducedMotion();

export default function App() {
  const resumeRef = useRef(null);
  const openResume = () => resumeRef.current?.showModal();

  return (
    <>
      {useSpace ? (
        <SpaceApp onOpenResume={openResume} />
      ) : (
        <>
          <Nav onOpenResume={openResume} />
          <main>
            <Hero onOpenResume={openResume} />
            <Experience />
            <Projects />
            <Skills />
            <Podcast />
            <Contact onOpenResume={openResume} />
          </main>
          <Footer />
        </>
      )}
      <ResumeDialog ref={resumeRef} />
    </>
  );
}
