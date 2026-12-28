/** Resolves a public path. The standalone preview build injects inline copies. */
export const asset = (path: string): string =>
  (globalThis as { __ASSETS?: Record<string, string> }).__ASSETS?.[path] ?? path;
