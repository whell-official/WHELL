export type ErrorCategory = "auth" | "database" | "storage" | "checkout" | "validation" | "unknown";

export interface AppError {
  category: ErrorCategory;
  code: string;
  message: string;
  status: number;
}

/**
 * Normalizes internal/SDK errors into safe user-facing messages.
 * Never exposes stack traces, tokens, service_role keys, or raw SQL internals.
 */
export function normalizeError(
  err: unknown,
  category: ErrorCategory = "unknown",
  fallback = "Something went wrong. Please try again."
): AppError {
  if (!err || typeof err !== "object") {
    return { category, code: "UNKNOWN", message: fallback, status: 500 };
  }

  const record = err as { code?: unknown; message?: unknown; status?: unknown };
  const rawCode = typeof record.code === "string" ? record.code : "ERROR";
  const rawMsg = typeof record.message === "string" ? record.message : "";
  const lower = rawMsg.toLowerCase();
  const status = typeof record.status === "number" ? record.status : 400;

  if (lower.includes("email rate limit") || rawCode === "over_email_send_rate_limit" || status === 429) {
    return {
      category: "auth",
      code: "RATE_LIMITED",
      message: "Too many email requests. Please wait a bit and try again.",
      status: 429,
    };
  }
  if (lower.includes("email not confirmed")) {
    return {
      category: "auth",
      code: "EMAIL_NOT_CONFIRMED",
      message: "Please confirm your email address before signing in.",
      status: 403,
    };
  }
  if (lower.includes("invalid login credentials")) {
    return {
      category: "auth",
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password.",
      status: 401,
    };
  }
  if (lower.includes("already registered") || lower.includes("already exists")) {
    return {
      category: "auth",
      code: "ALREADY_EXISTS",
      message: "An account with this email already exists. Sign in instead.",
      status: 409,
    };
  }
  if (rawCode === "42501" || lower.includes("row-level security") || lower.includes("permission denied")) {
    return {
      category: "database",
      code: "FORBIDDEN",
      message: "You do not have permission to perform this action.",
      status: 403,
    };
  }

  return {
    category,
    code: rawCode,
    message: fallback,
    status: status >= 400 && status < 600 ? status : 500,
  };
}
