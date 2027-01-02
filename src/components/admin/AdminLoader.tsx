"use client";
import dynamic from "next/dynamic";
import type { VerifiedAdminUser } from "./AdminSessionSync";

const AdminSessionSync = dynamic(
  () => import("./AdminSessionSync").then((m) => m.AdminSessionSync),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-screen items-center justify-center bg-[#0D0E11] text-xs text-[#9CA3AF]">
        Loading Command Center…
      </div>
    ),
  }
);

const AdminApp = dynamic(() => import("./AdminApp").then((m) => m.AdminApp), {
  ssr: false,
});

export function AdminLoader({ user }: { user: VerifiedAdminUser }) {
  return (
    <div className="whell-admin">
      <AdminSessionSync user={user}>
        <AdminApp />
      </AdminSessionSync>
    </div>
  );
}
