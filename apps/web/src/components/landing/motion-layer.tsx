"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

/** Owns Lenis inertia, GSAP ScrollTrigger chapter sync and scroll-progress.
 *  Loaded with ssr:false from story-experience so it never runs on the server. */
export default function MotionLayer({ onChapterChange }: { onChapterChange: (index: number) => void }) {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const progress = document.querySelector<HTMLElement>("[data-scroll-progress]");

    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const percent = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
      if (progress) progress.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    updateProgress();

    let lenis: Lenis | null = null;
    const tick = (time: number) => lenis?.raf(time * 1000);

    if (!reduced) {
      lenis = new Lenis({
        duration: 1.15,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      lenis.on("scroll", () => {
        updateProgress();
        ScrollTrigger.update();
      });
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
    }

    const onAnchorClick = (event: MouseEvent) => {
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!link) return;
      const id = link.getAttribute("href");
      if (!id || id === "#") return;
      const target = document.querySelector<HTMLElement>(id);
      if (!target) return;
      event.preventDefault();
      if (lenis) lenis.scrollTo(target, { offset: -72 });
      else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    };
    document.addEventListener("click", onAnchorClick);

    const context = gsap.context(() => {
      document.querySelectorAll<HTMLElement>("[data-story-chapter]").forEach((element) => {
        const index = Number(element.dataset.storyChapter);
        ScrollTrigger.create({
          trigger: element,
          start: "top 58%",
          end: "bottom 42%",
          onEnter: () => onChapterChange(index),
          onEnterBack: () => onChapterChange(index),
        });
      });

      if (reduced) return;
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((element, index) => {
        gsap.from(element, {
          y: 32,
          opacity: 0,
          scale: 0.98,
          duration: 0.75,
          delay: (index % 3) * 0.06,
          ease: "power3.out",
          scrollTrigger: {
            trigger: element,
            start: "top 86%",
            toggleActions: "play none none reverse",
          },
        });
      });
    });

    ScrollTrigger.refresh();

    return () => {
      context.revert();
      document.removeEventListener("click", onAnchorClick);
      window.removeEventListener("scroll", updateProgress);
      if (lenis) {
        gsap.ticker.remove(tick);
        gsap.ticker.lagSmoothing(500, 33);
        lenis.destroy();
      }
    };
  }, [onChapterChange]);

  return null;
}
