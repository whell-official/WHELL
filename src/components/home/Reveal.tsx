"use client";
import { useEffect, useRef, type ReactNode } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

/** One restrained scroll reveal per section; skipped for reduced motion. */
export function Reveal({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (ref.current.getBoundingClientRect().top < innerHeight) return;
    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.from(ref.current, { y: 28, opacity: 0, duration: 0.6, ease: "power2.out", scrollTrigger: { trigger: ref.current, start: "top 92%", once: true } });
    });
    return () => ctx.revert();
  }, []);
  return <div ref={ref}>{children}</div>;
}
