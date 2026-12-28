"use client";
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/stores/auth-store";

export function ResetPasswordForm() {
  const updatePassword = useAuth((s) => s.updatePassword);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError("");
    setDone("");
    if (password.length < 8 || password.length > 128 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
      return setError("Use at least 8 characters with a letter and a number.");
    }
    if (confirm !== password) {
      return setError("The passwords do not match.");
    }
    setBusy(true);
    const res = await updatePassword(password);
    setBusy(false);
    if (res.ok) {
      setDone(res.message);
      setPassword("");
      setConfirm("");
    } else {
      setError(res.message);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md rounded-lg bg-white p-6 shadow-sm">
      <h1 className="display mb-4 text-4xl">Set new password.</h1>
      <form noValidate onSubmit={submit} className="space-y-4">
        <div>
          <label htmlFor="reset-password" className="mb-1 block text-sm font-semibold">
            New password
          </label>
          <input
            id="reset-password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            className="field"
            value={password}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="reset-confirm" className="mb-1 block text-sm font-semibold">
            Confirm new password
          </label>
          <input
            id="reset-confirm"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            className="field"
            value={confirm}
            disabled={busy}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4 accent-carbon"
            checked={show}
            onChange={(e) => setShow(e.target.checked)}
          />
          Show password
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="rounded bg-concrete p-3 text-sm">
            {done} <Link className="font-semibold underline" href="/login">Sign in</Link>
          </p>
        )}
        <button className="btn btn-lime w-full" disabled={busy}>
          {busy ? "Updating…" : "Update password"}
        </button>
      </form>
    </div>
  );
}
