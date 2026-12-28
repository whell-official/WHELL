export type FontKey = "barlow" | "space" | "archivo" | "inter";

export interface ProductTheme {
  backgroundColor: string;
  textColor: string;
  secondaryTextColor: string;
  accentColor: string;
  galleryBackground: string;
  galleryTextColor: string;
  buttonBackground: string;
  buttonTextColor: string;
  headingFont: FontKey;
  bodyFont: FontKey;
  buttonRadius: number;
  themeMode: "light" | "dark";
}
