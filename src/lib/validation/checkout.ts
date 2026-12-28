export interface CheckoutValues {
  name: string; email: string; phone: string; address: string; city: string; state: string; pin: string;
}
export const emptyCheckout: CheckoutValues = { name: "", email: "", phone: "", address: "", city: "", state: "", pin: "" };
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

export function validateCheckout(v: CheckoutValues): Partial<Record<keyof CheckoutValues, string>> {
  const e: Partial<Record<keyof CheckoutValues, string>> = {};
  if (v.name.trim().length < 2) e.name = "Enter your full name.";
  if (!isEmail(v.email)) e.email = "Enter a valid email address.";
  if (!/^(\+91)?[6-9]\d{9}$/.test(v.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a 10-digit Indian mobile number.";
  if (v.address.trim().length < 8) e.address = "Enter your house number, street and area.";
  if (!v.city.trim()) e.city = "Enter your city.";
  if (!v.state.trim()) e.state = "Enter your state.";
  if (!/^[1-9]\d{5}$/.test(v.pin.trim())) e.pin = "Enter a 6-digit PIN code.";
  return e;
}
