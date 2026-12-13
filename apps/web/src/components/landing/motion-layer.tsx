"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/** Owns GSAP reveals, chapter sync and scroll-progress.
 *  Loaded with ssr:false from story-experience so it never runs on the server. */
export default function MotionLayer({ onChapterChange, reduced }: { onChapterChange: (index: number) => void; reduced: boolean }) {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);

    const progress = document.querySelector<HTMLElement>("[data-scroll-progress]");

    const updateProgress = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const percent = scrollable > 0 ? (window.scrollY / scrollable) * 100 : 0;
      if (progress) progress.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    updateProgress();

    const onAnchorClick = (event: MouseEvent) => {
      const link = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href^="#"]');
      if (!link) return;
      const id = link.getAttribute("href");
      if (!id || id === "#") return;
      const target = document.querySelector<HTMLElement>(id);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    };
    document.addEventListener("click", onAnchorClick);

    const pitch = document.querySelector<HTMLElement>("[data-story-pitch]");
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-story-chapter]"));
    const wide = window.matchMedia("(min-width: 64rem)");
    let current = -1;

    // On narrow screens the sticky pitch covers the top of the reading area.
    // Use the remaining space to decide which card controls the scene.
    const syncChapter = () => {
      if (!pitch || !cards.length) return;
      const top = wide.matches ? 0 : parseFloat(getComputedStyle(pitch).top) + pitch.offsetHeight;
      const line = top + Math.max(24, (window.innerHeight - top) * 0.5);
      let next = 0;
      for (let i = 1; i < cards.length; i++) {
        if (cards[i].getBoundingClientRect().top > line) break;
        next = i;
      }
      if (next !== current) {
        current = next;
        onChapterChange(next);
      }
    };
    const observer = new ResizeObserver(syncChapter);
    if (pitch) observer.observe(pitch);
    cards.forEach((card) => observer.observe(card));
    window.addEventListener("scroll", syncChapter, { passive: true });
    window.addEventListener("resize", syncChapter);
    syncChapter();

    const context = gsap.context(() => {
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
      observer.disconnect();
      window.removeEventListener("scroll", syncChapter);
      window.removeEventListener("resize", syncChapter);
      context.revert();
      document.removeEventListener("click", onAnchorClick);
      window.removeEventListener("scroll", updateProgress);
    };
  }, [onChapterChange, reduced]);

  return null;
}
