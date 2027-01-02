import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoader } from "@/components/admin/AdminLoader";
import { AccountView } from "@/components/views/AccountView";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, isAdminRole } from "@/lib/supabase/roles";

export const metadata = { title: "Admin Command Center" };

export default async function AdminPage() {
  if (!isSupabaseConfigured()) {
    return <AccountView />;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    redirect("/login?next=/admin");
  }

  const verified = await fetchVerifiedRole(supabase, data.user.id);
  if (!verified || !isAdminRole(verified.role)) {
    return (
      <div className="wrap max-w-md py-16 text-center">
        <h1 className="display text-4xl">Access denied</h1>
        <p className="mt-3 text-sm text-graphite">
          Administrator permissions are required to access the Command Center.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/account" className="btn btn-lime">
            My account
          </Link>
          <Link href="/" className="btn btn-dark">
            Back to store
          </Link>
        </div>
      </div>
    );
  }

  const meta = data.user.user_metadata ?? {};
  const email = data.user.email ?? "";
  const name =
    typeof meta.name === "string" && meta.name.trim() ? meta.name : email.split("@")[0];

  return <AdminLoader user={{ name, email, role: verified.role }} />;
}
