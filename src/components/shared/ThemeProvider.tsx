import type { ReactNode } from "react";
import { themeToCssVars } from "@/lib/themes";
import type { ProductTheme } from "@/types/theme";

/** Server-renderable: variables are in the HTML, so the theme applies before first paint. */
export function ThemeProvider({ theme, children }: { theme: ProductTheme; children: ReactNode }) {
  return <div className="product-theme" style={themeToCssVars(theme)}>{children}</div>;
}
