import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountView } from "@/components/views/AccountView";
import { AdminApp } from "@/components/admin/AdminApp";
import { AdminSessionSync } from "@/components/admin/AdminSessionSync";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, isAdminRole } from "@/lib/supabase/roles";

export const metadata = { title: "Account" };

export default async function Page() {
  if (!isSupabaseConfigured()) {
    return <AccountView />;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    redirect("/login?next=/account");
  }

  const verified = await fetchVerifiedRole(supabase, data.user.id);
  if (!verified) {
    return (
      <div className="wrap max-w-md py-16 text-center">
        <h1 className="display text-4xl">Access denied</h1>
        <p className="mt-3 text-sm text-graphite">
          Your account does not have an active role assignment.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="btn btn-lime">
            Back to login
          </Link>
          <Link href="/" className="btn btn-dark">
            Back to store
          </Link>
        </div>
      </div>
    );
  }

  if (isAdminRole(verified.role)) {
    const meta = data.user.user_metadata ?? {};
    const email = data.user.email ?? "";
    const name =
      typeof meta.name === "string" && meta.name.trim() ? meta.name : email.split("@")[0];
    return (
      <div className="whell-admin">
        <AdminSessionSync user={{ name, email, role: verified.role }}>
          <AdminApp />
        </AdminSessionSync>
      </div>
    );
  }

  return <AccountView />;
}
