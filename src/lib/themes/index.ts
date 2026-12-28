import type { CSSProperties } from "react";
import type { FontKey, ProductTheme } from "@/types/theme";

export const approvedFonts: Record<FontKey, string> = {
  barlow: "'Barlow Condensed', 'Arial Narrow', sans-serif",
  space: "'Space Grotesk Variable', sans-serif",
  archivo: "'Archivo Variable', sans-serif",
  inter: "'Inter Variable', system-ui, sans-serif",
};

export function themeToCssVars(t: ProductTheme): CSSProperties {
  return {
    "--product-bg": t.backgroundColor,
    "--product-text": t.textColor,
    "--product-muted": t.secondaryTextColor,
    "--product-accent": t.accentColor,
    "--gallery-bg": t.galleryBackground,
    "--gallery-text": t.galleryTextColor,
    "--product-font-heading": approvedFonts[t.headingFont],
    "--product-font-body": approvedFonts[t.bodyFont],
    "--product-button-bg": t.buttonBackground,
    "--product-button-text": t.buttonTextColor,
    "--product-button-radius": `${t.buttonRadius}px`,
    colorScheme: t.themeMode,
  } as CSSProperties;
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** For the future theme editor: list every pairing below WCAG AA 4.5:1. */
export function contrastWarnings(t: ProductTheme): string[] {
  const pairs: [string, string, string][] = [
    ["Body text", t.textColor, t.backgroundColor],
    ["Secondary text", t.secondaryTextColor, t.backgroundColor],
    ["Gallery text", t.galleryTextColor, t.galleryBackground],
    ["Button text", t.buttonTextColor, t.buttonBackground],
  ];
  return pairs.filter(([, f, b]) => contrastRatio(f, b) < 4.5).map(([n]) => `${n} contrast is below 4.5:1`);
}
