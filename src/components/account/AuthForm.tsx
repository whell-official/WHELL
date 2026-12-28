"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/stores/auth-store";
import { useStore } from "@/stores/cart-store";
import { authApi, isDemoAuth } from "@/lib/auth/client";
import { resolveLoginRedirect } from "@/lib/supabase/roles";
import { validateRegister, type FieldErrors, type RegisterValues } from "@/lib/validation/auth";

const empty: RegisterValues = { name: "", email: "", phone: "", password: "", confirm: "", updates: false };
type TextKey = Exclude<keyof RegisterValues, "updates">;
type Mode = "register" | "login" | "forgot";

export function AuthForm({
  initialMode = "register",
  loginOnly = false,
}: {
  initialMode?: "register" | "login";
  loginOnly?: boolean;
}) {
  const router = useRouter();
  const { register, login, resendConfirmation, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [v, setV] = useState(empty);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [unconfirmedEmail, setUnconfirmedEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const hashError = hashParams.get("error_description") || hashParams.get("error");
    if (hashError) {
      setMessage(hashError.replace(/\+/g, " "));
    } else if (err === "oauth_cancelled") {
      setMessage("Google sign-in was cancelled. You can try again or sign in with email.");
    } else if (err === "oauth_failed") {
      setMessage("Could not complete Google sign-in. Please try again.");
    } else if (err === "auth_callback") {
      setMessage("Your confirmation or recovery link is invalid or has expired. Please try again.");
    } else if (err === "no_role") {
      setMessage("Your account does not have an active role assignment.");
    }
  }, []);

  const anyBusy = busy || oauthBusy;

  const handleGoogleAuth = async () => {
    if (anyBusy) return;
    clearFeedback();
    setOauthBusy(true);
    const nextParam =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null;
    const res = await authApi.signInWithGoogle(nextParam);
    if (!res.ok) {
      setOauthBusy(false);
      setMessage(res.error ?? "Could not start Google sign-in.");
    }
  };

  const joining = mode === "register";
  const recovering = mode === "forgot";

  const clearFeedback = () => {
    setErrors({});
    setMessage("");
    setNotice("");
    setUnconfirmedEmail("");
  };

  const handleResend = async () => {
    if (!unconfirmedEmail || resending) return;
    setResending(true);
    const res = await resendConfirmation(unconfirmedEmail);
    setResending(false);
    if (res.ok) {
      setMessage("");
      setNotice(res.message);
    } else {
      setMessage(res.message);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setMessage("");
    setNotice("");
    setUnconfirmedEmail("");

    if (recovering) {
      if (!v.email.trim()) {
        setErrors({ email: "Enter your email." });
        return document.getElementById("auth-email")?.focus();
      }
      setBusy(true);
      const res = await requestPasswordReset(v.email);
      setBusy(false);
      if (res.ok) setNotice(res.message);
      else setMessage(res.message);
      return;
    }

    const found: FieldErrors = joining
      ? validateRegister(v)
      : {
          ...(v.email.trim() ? {} : { email: "Enter your email." }),
          ...(v.password ? {} : { password: "Enter your password." }),
        };
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) return document.getElementById(`auth-${first}`)?.focus();

    setBusy(true);
    const result = joining ? await register(v) : await login(v.email, v.password);
    setBusy(false);

    if (result.needsConfirmation) {
      if (result.unconfirmedEmail) setUnconfirmedEmail(result.unconfirmedEmail);
      if (result.notice) {
        setNotice(result.notice);
        setV((prev) => ({ ...prev, password: "", confirm: "" }));
      }
      if (result.error) setMessage(result.error);
      return;
    }

    if (!result.user) return setMessage(result.error ?? "Something went wrong. Try again.");

    if (joining && v.updates) useStore.getState().subscribe(result.user.email);

    const nextParam =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null;
    const destination = resolveLoginRedirect(result.user.role, nextParam);
    if (!destination) {
      return setMessage("Access denied. Your account does not have an active authorized role.");
    }
    router.replace(destination);
    router.refresh();
  };

  const field = (key: TextKey, label: string, type: string, auto: string) => (
    <div>
      <label htmlFor={`auth-${key}`} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <input
        id={`auth-${key}`}
        name={key}
        className="field"
        type={type === "password" && show ? "text" : type}
        autoComplete={auto}
        value={v[key]}
        disabled={anyBusy}
        onChange={(e) => {
          setV({ ...v, [key]: e.target.value });
          setErrors((x) => ({ ...x, [key]: undefined }));
        }}
        aria-invalid={Boolean(errors[key])}
        aria-describedby={errors[key] ? `auth-err-${key}` : undefined}
      />
      {errors[key] && (
        <p id={`auth-err-${key}`} className="mt-1 text-sm text-red-700">
          {errors[key]}
        </p>
      )}
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-md rounded-lg bg-white p-6 shadow-sm">
      {!loginOnly && !recovering && (
        <div className="mb-5 grid grid-cols-2 border-b border-black/15">
          {(["register", "login"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => {
                setMode(m);
                clearFeedback();
              }}
              className="display border-b-4 border-transparent py-2 text-xl aria-pressed:border-lime"
            >
              {m === "register" ? "New user" : "Sign in"}
            </button>
          ))}
        </div>
      )}
      <h1 className="display mb-4 text-4xl">
        {recovering ? "Reset password." : joining ? "Join WHELL." : "Welcome back."}
      </h1>
      {!recovering && (
        <div className="mb-4 space-y-4">
          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={anyBusy}
            aria-busy={oauthBusy}
            className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded border border-black/25 bg-white px-4 text-sm font-semibold text-carbon transition hover:bg-concrete disabled:opacity-60"
          >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>
              {oauthBusy
                ? "Redirecting to Google…"
                : joining
                  ? "Sign up with Google"
                  : "Continue with Google"}
            </span>
          </button>
          <div className="flex items-center gap-3 text-xs font-semibold tracking-widest text-graphite">
            <span className="h-px flex-1 bg-black/15" />
            <span>OR</span>
            <span className="h-px flex-1 bg-black/15" />
          </div>
        </div>
      )}
      <form noValidate method="post" onSubmit={submit} className="space-y-4">
        {joining && field("name", "Full name", "text", "name")}
        {field("email", "Email", "email", "email")}
        {joining && field("phone", "Mobile number (optional)", "tel", "tel")}
        {!recovering &&
          field("password", "Password", "password", joining ? "new-password" : "current-password")}
        {joining && field("confirm", "Confirm password", "password", "new-password")}
        {!recovering && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4 accent-carbon"
                checked={show}
                onChange={(e) => setShow(e.target.checked)}
              />
              Show password
            </label>
            {mode === "login" && (
              <button
                type="button"
                className="underline hover:text-black"
                onClick={() => {
                  setMode("forgot");
                  clearFeedback();
                }}
              >
                Forgot password?
              </button>
            )}
          </div>
        )}
        {joining && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-carbon"
              checked={v.updates}
              onChange={(e) => setV({ ...v, updates: e.target.checked })}
            />
            Send me news about WHELL drops
          </label>
        )}
        {isDemoAuth && (
          <p className="rounded bg-concrete p-3 text-xs">
            Preview mode: your name and email stay in this browser. Passwords are not saved or
            checked, so please use a made-up one.
          </p>
        )}
        {message && (
          <p role="alert" className="text-sm text-red-700">
            {message}
          </p>
        )}
        {notice && (
          <div role="status" className="rounded border border-black/15 bg-concrete p-3 text-sm">
            <p>{notice}</p>
          </div>
        )}
        {unconfirmedEmail && (
          <button
            type="button"
            disabled={resending}
            onClick={handleResend}
            className="w-full text-left text-sm font-semibold underline disabled:opacity-50"
          >
            {resending ? "Sending confirmation email…" : "Resend confirmation email"}
          </button>
        )}
        <button className="btn btn-lime w-full" disabled={anyBusy}>
          {busy
            ? "Please wait…"
            : recovering
              ? "Send recovery link"
              : joining
                ? "Create account"
                : "Sign in"}
        </button>
        {recovering && (
          <button
            type="button"
            className="w-full text-center text-sm underline"
            onClick={() => {
              setMode("login");
              clearFeedback();
            }}
          >
            Back to sign in
          </button>
        )}
      </form>
    </div>
  );
}
