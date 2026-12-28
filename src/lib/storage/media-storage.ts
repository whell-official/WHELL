import "server-only";
import { getR2Config, isR2Configured } from "./r2-config";

export type StorageBackend = "local" | "r2";

export interface StorageBackendStatus {
  activeBackend: StorageBackend;
  r2Configured: boolean;
  publicBaseUrl: string | null;
  reason: string | null;
}

/**
 * Explicit storage backend resolver.
 * Never fakes R2 availability or silently rewrites existing local media URLs.
 */
export function getStorageBackendStatus(): StorageBackendStatus {
  const r2 = getR2Config();
  if (!r2) {
    return {
      activeBackend: "local",
      r2Configured: false,
      publicBaseUrl: null,
      reason: "R2 credentials are not configured; using existing local media paths.",
    };
  }
  return {
    activeBackend: "r2",
    r2Configured: true,
    publicBaseUrl: r2.publicUrl,
    reason: null,
  };
}

export function resolveStorageMode(): StorageBackend {
  return isR2Configured() ? "r2" : "local";
}
