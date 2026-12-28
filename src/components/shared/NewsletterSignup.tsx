"use client";
import { useState } from "react";
import { useStore } from "@/stores/cart-store";
import { isEmail } from "@/lib/validation/checkout";
import { Icon } from "./Icon";

export function NewsletterSignup() {
  const subscribe = useStore((s) => s.subscribe);
  const setReviewMode = useStore((s) => s.setReviewMode);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState("");
  const go = (mode: "review" | "photo") => {
    setReviewMode(mode);
    document.getElementById("community")?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <section className="bg-lime text-carbon" aria-labelledby="loop">
      <div className="wrap grid gap-5 py-8 md:grid-cols-2 md:items-start">
        <div>
          <h2 id="loop" className="display text-4xl italic md:text-5xl">Stay in the loop.</h2>
          <p className="mt-2 max-w-sm text-sm">Hear about new WHELL drops and releases first.</p>
        </div>
        <div>
          <form noValidate onSubmit={(e) => {
            e.preventDefault();
            if (!isEmail(email)) return setMsg("Enter a valid email address.");
            subscribe(email.trim()); setEmail("");
            setMsg("Thanks. Saved on this device only; no emails are sent in this demo.");
          }}>
            <div className="flex">
              <input className="field rounded-r-none" type="email" autoComplete="email" aria-label="Email address"
                placeholder="Your email address" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="btn btn-dark rounded-l-none" aria-label="Subscribe"><Icon name="arrow" /></button>
            </div>
            <p role="status" className="mt-1 min-h-5 text-sm">{msg}</p>
          </form>
          <div className="mt-2 border-t border-carbon/25 pt-3">
            <p className="display mb-2 text-lg">Share your WHELL experience</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-dark !min-h-11 !text-base" onClick={() => go("review")}>
                <Icon name="chat" size={18} /> Review a product
              </button>
              <button type="button" className="btn !min-h-11 border-2 border-carbon !text-base" onClick={() => go("photo")}>
                <Icon name="plus" size={18} /> Upload a photo
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
