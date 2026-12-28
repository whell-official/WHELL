import type { AppRole } from "@/lib/supabase/roles";
import { isEmail } from "./checkout";

export interface RegisterValues { name: string; email: string; phone: string; password: string; confirm: string; updates: boolean }
export interface PublicUser { name: string; email: string; phone: string; updates: boolean; role?: AppRole }
export type FieldErrors = Partial<Record<keyof RegisterValues, string>>;

/** Shared by the form and the server; the server never trusts the form. */
export function validateRegister(v: RegisterValues): FieldErrors {
  const e: FieldErrors = {};
  if (v.name.trim().length < 2 || v.name.length > 80) e.name = "Enter your full name.";
  if (!isEmail(v.email) || v.email.length > 254) e.email = "Enter a valid email address.";
  if (v.phone.trim() && !/^(\+91)?[6-9]\d{9}$/.test(v.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a 10-digit mobile number, or leave it empty.";
  if (v.password.length < 8 || v.password.length > 128 || !/[a-z]/i.test(v.password) || !/\d/.test(v.password))
    e.password = "Use at least 8 characters with a letter and a number.";
  if (v.confirm !== v.password) e.confirm = "The passwords do not match.";
  return e;
}
