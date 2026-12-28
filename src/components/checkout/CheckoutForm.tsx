"use client";
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/stores/auth-store";
import { useRouter } from "next/navigation";
import { useStore } from "@/stores/cart-store";
import { emptyCheckout, validateCheckout, type CheckoutValues } from "@/lib/validation/checkout";

const fields: [keyof CheckoutValues, string, string, string, boolean?][] = [
  ["name", "Full name", "text", "name", true],
  ["email", "Email", "email", "email"],
  ["phone", "Mobile number", "tel", "tel"],
  ["address", "Address", "text", "street-address", true],
  ["city", "City", "text", "address-level2"],
  ["state", "State", "text", "address-level1"],
  ["pin", "PIN code", "text", "postal-code"],
];

export function CheckoutForm() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const profile = useStore((s) => s.profile);
  const placeOrder = useStore((s) => s.placeOrder);
  const [values, setValues] = useState<CheckoutValues>(
    profile ?? { ...emptyCheckout, name: user?.name ?? "", email: user?.email ?? "", phone: user?.phone ?? "" });
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutValues, string>>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  return (
    <form noValidate className="space-y-6" onSubmit={async (e) => {
      e.preventDefault();
      if (submitting) return;
      setSubmitError("");
      const found = validateCheckout(values);
      setErrors(found);
      const first = Object.keys(found)[0];
      if (first) return document.getElementById(`co-${first}`)?.focus();
      const lines = useStore.getState().items.map(({ productId, size, qty }) => ({ productId, size, qty }));
      setSubmitting(true);
      const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `idem-${Date.now()}`;
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customer: values, items: lines, idempotencyKey }),
      }).catch(() => null);
      setSubmitting(false);
      if (!res || !res.ok) {
        const body = res ? await res.json().catch(() => null) : null;
        setSubmitError(body?.error ?? "Could not place order. Please sign in and try again.");
        return;
      }
      const result = await res.json().catch(() => null);
      const order = placeOrder(values, user?.email);
      if (order) {
        const orderId = result?.order?.order_number ?? order.id;
        router.push(`/order-confirmation?id=${orderId}`);
      }
    }}>
      {!user && <p className="rounded-lg bg-concrete p-3 text-sm">New here? <Link className="font-semibold underline" href="/register">Create an account</Link> or <Link className="font-semibold underline" href="/login">sign in</Link>. You can also continue as a guest.</p>}
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="display mb-3 text-2xl">Contact and shipping</legend>
        {fields.map(([key, label, type, auto, wide]) => (
          <div key={key} className={wide ? "sm:col-span-2" : ""}>
            <label htmlFor={`co-${key}`} className="mb-1 block text-sm font-semibold">{label}</label>
            <input id={`co-${key}`} className="field" type={type} autoComplete={auto} value={values[key]}
              aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `err-${key}` : undefined}
              onChange={(e) => { setValues({ ...values, [key]: e.target.value }); setErrors((x) => ({ ...x, [key]: undefined })); }} />
            {errors[key] && <p id={`err-${key}`} className="mt-1 text-sm text-red-700">{errors[key]}</p>}
          </div>
        ))}
      </fieldset>
      <fieldset>
        <legend className="display mb-3 text-2xl">Payment</legend>
        <div className="rounded-lg border-2 border-carbon bg-white p-4">
          <p className="font-semibold">Demo order — no payment is taken</p>
          <p className="text-sm text-graphite">Online payment (for example Razorpay) is not connected yet. No card or UPI details are collected.</p>
        </div>
      </fieldset>
      {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
      <button className="btn btn-lime w-full" disabled={submitting}>{submitting ? "Placing order…" : "Place demo order"}</button>
    </form>
  );
}
