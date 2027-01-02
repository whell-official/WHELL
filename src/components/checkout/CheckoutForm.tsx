"use client";
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/stores/auth-store";
import { useRouter } from "next/navigation";
import { useStore } from "@/stores/cart-store";
import { emptyCheckout, validateCheckout, type CheckoutValues } from "@/lib/validation/checkout";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: unknown) => void) => void;
    };
  }
}

const fields: [keyof CheckoutValues, string, string, string, boolean?][] = [
  ["name", "Full name", "text", "name", true],
  ["email", "Email", "email", "email"],
  ["phone", "Mobile number", "tel", "tel"],
  ["address", "Address", "text", "street-address", true],
  ["city", "City", "text", "address-level2"],
  ["state", "State", "text", "address-level1"],
  ["pin", "PIN code", "text", "postal-code"],
];

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

type PaymentMethod = "razorpay_test" | "demo";
type PaymentUiPhase = "idle" | "creating" | "checkout" | "verifying" | "cancelled" | "failed" | "pending";

export function CheckoutForm() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const profile = useStore((s) => s.profile);
  const placeOrder = useStore((s) => s.placeOrder);
  const [values, setValues] = useState<CheckoutValues>(
    profile ?? { ...emptyCheckout, name: user?.name ?? "", email: user?.email ?? "", phone: user?.phone ?? "" }
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("razorpay_test");
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutValues, string>>>({});
  const [submitError, setSubmitError] = useState("");
  const [phase, setPhase] = useState<PaymentUiPhase>("idle");
  const [pendingOrder, setPendingOrder] = useState<{ orderId: string; orderNumber: string } | null>(null);
  const [idemKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `idem-${Date.now()}`
  );

  const busy = phase === "creating" || phase === "checkout" || phase === "verifying";

  const startRazorpayCheckout = async (orderId: string, orderNumber: string) => {
    setPhase("creating");
    setSubmitError("");

    const initRes = await fetch("/api/payments/razorpay/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId }),
    }).catch(() => null);

    const initData = initRes ? await initRes.json().catch(() => null) : null;
    if (!initRes || !initRes.ok || !initData?.ok) {
      setPhase("failed");
      setSubmitError(initData?.error ?? "Could not initialize Razorpay test payment.");
      return;
    }

    const loaded = await loadRazorpayCheckoutScript();
    if (!loaded || !window.Razorpay) {
      setPhase("failed");
      setSubmitError("Could not load Razorpay Checkout script. Please check your connection and retry.");
      return;
    }

    setPhase("checkout");
    const rzp = new window.Razorpay({
      key: initData.keyId,
      amount: initData.amountPaise,
      currency: "INR",
      name: "WHELL (TEST MODE)",
      description: `Test order ${orderNumber}`,
      order_id: initData.razorpayOrderId,
      prefill: {
        name: values.name,
        email: values.email,
        contact: values.phone,
      },
      theme: { color: "#17191c" },
      handler: async (response: {
        razorpay_order_id?: string;
        razorpay_payment_id?: string;
        razorpay_signature?: string;
      }) => {
        setPhase("verifying");
        const verifyRes = await fetch("/api/payments/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          }),
        }).catch(() => null);

        const verifyData = verifyRes ? await verifyRes.json().catch(() => null) : null;
        if (!verifyRes || !verifyRes.ok || !verifyData?.ok) {
          setPhase(verifyData?.pending ? "pending" : "failed");
          setSubmitError(
            verifyData?.error ?? "Payment verification could not be completed. Please retry or check your account."
          );
          return;
        }

        placeOrder(values, user?.email);
        router.push(`/order-confirmation?id=${encodeURIComponent(orderNumber)}&payment=verified&mode=test`);
      },
      modal: {
        ondismiss: () => {
          setPhase((cur) => (cur === "verifying" ? cur : "cancelled"));
          setSubmitError("Payment window closed. Your order is saved as pending — you can retry payment below.");
        },
      },
    });

    rzp.on("payment.failed", (evt: unknown) => {
      const desc = (evt as { error?: { description?: string } })?.error?.description;
      setPhase("failed");
      setSubmitError(desc || "Test payment failed. You can retry payment.");
    });

    rzp.open();
  };

  return (
    <form
      noValidate
      className="space-y-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setSubmitError("");

        if (pendingOrder && paymentMethod === "razorpay_test") {
          await startRazorpayCheckout(pendingOrder.orderId, pendingOrder.orderNumber);
          return;
        }

        const found = validateCheckout(values);
        setErrors(found);
        const first = Object.keys(found)[0];
        if (first) return document.getElementById(`co-${first}`)?.focus();

        const lines = useStore.getState().items.map(({ productId, size, qty }) => ({ productId, size, qty }));
        setPhase("creating");
        const res = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer: values,
            items: lines,
            idempotencyKey: idemKey,
            paymentMode: paymentMethod,
          }),
        }).catch(() => null);

        if (!res || !res.ok) {
          const body = res ? await res.json().catch(() => null) : null;
          setPhase("failed");
          setSubmitError(body?.error ?? "Could not place order. Please sign in and try again.");
          return;
        }

        const result = await res.json().catch(() => null);
        const serverOrderId = result?.order?.order_id as string | undefined;
        const serverOrderNumber = (result?.order?.order_number as string | undefined) ?? `ORD-${Date.now()}`;

        if (paymentMethod === "razorpay_test" && serverOrderId) {
          setPendingOrder({ orderId: serverOrderId, orderNumber: serverOrderNumber });
          await startRazorpayCheckout(serverOrderId, serverOrderNumber);
          return;
        }

        setPhase("idle");
        const order = placeOrder(values, user?.email);
        if (order) {
          router.push(`/order-confirmation?id=${encodeURIComponent(serverOrderNumber || order.id)}`);
        }
      }}
    >
      {!user && (
        <p className="rounded-lg bg-concrete p-3 text-sm">
          Sign in required for checkout. <Link className="font-semibold underline" href="/login?next=/checkout">Sign in</Link> or{" "}
          <Link className="font-semibold underline" href="/register?next=/checkout">create an account</Link>.
        </p>
      )}
      <fieldset className="grid gap-4 sm:grid-cols-2" disabled={Boolean(pendingOrder)}>
        <legend className="display mb-3 text-2xl">Contact and shipping</legend>
        {fields.map(([key, label, type, auto, wide]) => (
          <div key={key} className={wide ? "sm:col-span-2" : ""}>
            <label htmlFor={`co-${key}`} className="mb-1 block text-sm font-semibold">{label}</label>
            <input
              id={`co-${key}`}
              className="field"
              type={type}
              autoComplete={auto}
              value={values[key]}
              aria-invalid={Boolean(errors[key])}
              aria-describedby={errors[key] ? `err-${key}` : undefined}
              onChange={(e) => {
                setValues({ ...values, [key]: e.target.value });
                setErrors((x) => ({ ...x, [key]: undefined }));
              }}
            />
            {errors[key] && <p id={`err-${key}`} className="mt-1 text-sm text-red-700">{errors[key]}</p>}
          </div>
        ))}
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="display mb-2 text-2xl">Payment</legend>
        <label className={`flex cursor-pointer items-start gap-3 rounded-lg border-2 p-4 ${paymentMethod === "razorpay_test" ? "border-carbon bg-white" : "border-black/15 bg-concrete/40"}`}>
          <input
            type="radio"
            name="paymentMethod"
            value="razorpay_test"
            checked={paymentMethod === "razorpay_test"}
            disabled={Boolean(pendingOrder)}
            onChange={() => setPaymentMethod("razorpay_test")}
            className="mt-1"
          />
          <div>
            <p className="font-semibold">
              Razorpay Standard Checkout <span className="ml-2 rounded bg-lime px-2 py-0.5 text-xs font-bold uppercase text-carbon">TEST MODE</span>
            </p>
            <p className="text-sm text-graphite">Simulated test-mode UPI, card, or netbanking via Razorpay. No real money is charged.</p>
          </div>
        </label>
        <label className={`flex cursor-pointer items-start gap-3 rounded-lg border-2 p-4 ${paymentMethod === "demo" ? "border-carbon bg-white" : "border-black/15 bg-concrete/40"}`}>
          <input
            type="radio"
            name="paymentMethod"
            value="demo"
            checked={paymentMethod === "demo"}
            disabled={Boolean(pendingOrder)}
            onChange={() => setPaymentMethod("demo")}
            className="mt-1"
          />
          <div>
            <p className="font-semibold">Instant demo order (no gateway)</p>
            <p className="text-sm text-graphite">Records a local demo order without calling Razorpay.</p>
          </div>
        </label>
      </fieldset>
      {phase === "verifying" && (
        <p role="status" className="rounded-lg bg-concrete p-3 text-sm font-semibold">
          Verifying payment signature with server…
        </p>
      )}
      {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
      <button className="btn btn-lime w-full" disabled={busy}>
        {phase === "creating"
          ? "Initializing order…"
          : phase === "checkout"
            ? "Complete payment in Razorpay…"
            : phase === "verifying"
              ? "Verifying payment…"
              : pendingOrder
                ? `Retry test payment (${pendingOrder.orderNumber})`
                : paymentMethod === "razorpay_test"
                  ? "Pay with Razorpay (Test Mode)"
                  : "Place demo order"}
      </button>
    </form>
  );
}
