"use client";
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/stores/cart-store";
import { getProductById, getProducts } from "@/lib/products";
import { Icon } from "@/components/shared/Icon";

export function ReviewSection() {
  const reviews = useStore((s) => s.reviews);
  const addReview = useStore((s) => s.addReview);
  const mode = useStore((s) => s.reviewMode);
  const setMode = useStore((s) => s.setReviewMode);
  const open = mode !== null;
  const setOpen = (v: boolean) => setMode(v ? "review" : null);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (mode === "photo") fileRef.current?.focus();
    else if (mode === "review") nameRef.current?.focus();
  }, [mode]);
  const pickPhoto = async (file?: File) => {
    setPhoto("");
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 10_000_000) return setError("Choose an image under 10 MB.");
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      setPhoto(c.toDataURL("image/jpeg", 0.8)); setError("");
    } catch { setError("That image could not be read. Try a JPG or PNG."); }
  };
  return (
    <section className="bg-concrete py-6" aria-labelledby="community">
      <div className="wrap">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 id="community" className="display text-3xl md:text-4xl"><span className="mr-2 text-xl italic">05/</span>The community speaks.</h2>
          <p className="flex items-center gap-3 text-sm"><Icon name="chat" size={28} />
            {reviews.length ? "Your reviews are saved on this device." : <>Be the first to review a WHELL product.<br />Your thoughts help the community grow.</>}
          </p>
          <button className="btn btn-dark" aria-expanded={open} onClick={() => setOpen(!open)}>Write a review</button>
        </div>
        {open && (
          <form className="mt-4 grid gap-3 rounded-lg bg-white p-4 md:grid-cols-2" onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const name = String(f.get("name")).trim(), text = String(f.get("text")).trim();
            if (!name || (text.length < 5 && !photo)) return setError("Add your name and a few words or a photo.");
            addReview({ name, text, image: photo || undefined, productId: String(f.get("product")) });
            setError(""); setPhoto(""); setOpen(false);
          }}>
            <input ref={nameRef} className="field" name="name" aria-label="Your name" placeholder="Your name" />
            <select className="field" name="product" aria-label="Product">{getProducts().map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <textarea className="field h-24 py-2 md:col-span-2" name="text" aria-label="Your review" placeholder="Your review" />
            <label className="text-sm md:col-span-2">Photo of your pair (optional)
              <input ref={fileRef} type="file" accept="image/*" className="field mt-1 !h-auto py-2" onChange={(e) => pickPhoto(e.target.files?.[0])} />
            </label>
            {photo && <img src={photo} alt="Your photo preview" className="h-28 rounded md:col-span-2" />}
            <p className="text-xs md:col-span-2">Demo: reviews stay in this browser. Public, moderated reviews need a backend.</p>
            <p role="alert" className="text-sm text-red-700">{error}</p>
            <button className="btn btn-lime justify-self-end">Save review</button>
          </form>
        )}
        {reviews.length > 0 && (
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {reviews.map((r) => (
              <li key={r.createdAt} className="rounded-lg bg-white p-4">
                {r.image && <img src={r.image} alt={`Photo from ${r.name}`} className="mb-2 max-h-48 w-full rounded object-cover" />}
                <p className="text-sm">{r.text}</p>
                <p className="mt-2 text-xs font-semibold">{r.name} · {getProductById(r.productId)?.name}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
