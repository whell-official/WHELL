import "server-only";

export interface R2Config {
  accountId: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string;
  endpoint: string;
}

const ACCOUNT_ID_RE = /^[a-f0-9]{32}$/i;
const BUCKET_NAME_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

function parseSafeHttpsUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    if (parsed.search || parsed.hash) return null;
    return parsed.href.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

/**
 * Reads and strictly validates Cloudflare R2 configuration from server-only env vars.
 * Returns null when configuration is absent or malformed. Never logs credentials.
 */
export function getR2Config(): R2Config | null {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() ?? "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const rawPublicUrl = process.env.R2_PUBLIC_URL?.trim() ?? "";

  if (!accountId || !bucketName || !accessKeyId || !secretAccessKey || !rawPublicUrl) {
    return null;
  }
  if (!ACCOUNT_ID_RE.test(accountId)) return null;
  if (!BUCKET_NAME_RE.test(bucketName)) return null;

  const publicUrl = parseSafeHttpsUrl(rawPublicUrl);
  if (!publicUrl) return null;

  return {
    accountId,
    bucketName,
    accessKeyId,
    secretAccessKey,
    publicUrl,
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}
