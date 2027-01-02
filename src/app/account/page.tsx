import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountView } from "@/components/views/AccountView";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, isAdminRole } from "@/lib/supabase/roles";

export const metadata = { title: "Account" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ panel?: string }>;
}) {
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

  const { panel } = await searchParams;
  if (panel && isAdminRole(verified.role)) {
    redirect(`/admin?panel=${encodeURIComponent(panel)}`);
  }

  return <AccountView />;
}
