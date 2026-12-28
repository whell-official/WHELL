import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, resolveLoginRedirect, safeRedirectPath } from "@/lib/supabase/roles";

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const otpType = searchParams.get("type");
  const nextRaw = safeRedirectPath(searchParams.get("next"));

  if (oauthError) {
    const errorCode = oauthError === "access_denied" ? "oauth_cancelled" : "oauth_failed";
    return NextResponse.redirect(`${origin}/login?error=${errorCode}`);
  }

  if (isSupabaseConfigured()) {
    const supabase = await createClient();
    let verifiedUserId: string | null = null;

    if (code) {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error && data.user) {
        verifiedUserId = data.user.id;
      }
    } else if (tokenHash && otpType && VALID_OTP_TYPES.has(otpType as EmailOtpType)) {
      const { data, error } = await supabase.auth.verifyOtp({
        type: otpType as EmailOtpType,
        token_hash: tokenHash,
      });
      if (!error && data.user) {
        verifiedUserId = data.user.id;
      }
    }

    if (verifiedUserId) {
      if (otpType === "recovery" || nextRaw === "/reset-password") {
        return NextResponse.redirect(`${origin}/reset-password`);
      }
      const verified = await fetchVerifiedRole(supabase, verifiedUserId);
      const destination =
        resolveLoginRedirect(verified?.role, nextRaw) ?? "/login?error=no_role";
      return NextResponse.redirect(`${origin}${destination}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback`);
}
