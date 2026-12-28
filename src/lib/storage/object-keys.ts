import { randomUUID } from "node:crypto";

export type MediaScope =
  | "products/gallery"
  | "products/thumbnails"
  | "products/features"
  | "products/models"
  | "products/layers"
  | "collections"
  | "branding"
  | "admin"
  | "temporary";

export type AllowedMediaKind = "image" | "glb";

export const ALLOWED_MEDIA_SCOPES = new Set<MediaScope>([
  "products/gallery",
  "products/thumbnails",
  "products/features",
  "products/models",
  "products/layers",
  "collections",
  "branding",
  "admin",
  "temporary",
]);

export const MEDIA_LIMITS = {
  imageMaxBytes: 8 * 1024 * 1024, // 8 MB
  glbMaxBytes: 50 * 1024 * 1024, // 50 MB
  maxObjectKeyLength: 256,
} as const;

export const ALLOWED_MIME_EXTENSIONS: Record<string, { ext: string; kind: AllowedMediaKind }> = {
  "image/webp": { ext: "webp", kind: "image" },
  "image/png": { ext: "png", kind: "image" },
  "image/jpeg": { ext: "jpg", kind: "image" },
  "image/avif": { ext: "avif", kind: "image" },
  "model/gltf-binary": { ext: "glb", kind: "glb" },
};

const ALLOWED_EXT_ALIASES: Record<string, Set<string>> = {
  "image/webp": new Set(["webp"]),
  "image/png": new Set(["png"]),
  "image/jpeg": new Set(["jpg", "jpeg"]),
  "image/avif": new Set(["avif"]),
  "model/gltf-binary": new Set(["glb"]),
};

const VALID_EXTS = new Set(Object.values(ALLOWED_MIME_EXTENSIONS).map((v) => v.ext));
const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SAFE_UID = /^[a-z0-9-]{8,36}$/;
const SAFE_R2_KEY = /^whell-products\/(products\/[a-z0-9][a-z0-9-]{0,63}\/(gallery|thumbnails|features|models|layers)|collections|branding|admin|temporary)\/[a-z0-9][a-z0-9-]{0,100}\.(webp|png|jpg|avif|glb)$/;

export function isValidMediaScope(scope: unknown): scope is MediaScope {
  return typeof scope === "string" && ALLOWED_MEDIA_SCOPES.has(scope as MediaScope);
}

export function scopeToCategory(scope: MediaScope): string {
  switch (scope) {
    case "products/gallery":
      return "gallery";
    case "products/thumbnails":
      return "thumbnail";
    case "products/features":
      return "feature";
    case "products/models":
      return "model";
    case "products/layers":
      return "layer";
    case "collections":
      return "collection";
    default:
      return scope;
  }
}

export function validateFilenameExtension(filename: unknown, mime: string): boolean {
  if (typeof filename !== "string") return false;
  const trimmed = filename.trim();
  if (!trimmed || trimmed.includes("..") || trimmed.includes("/") || trimmed.includes("\\")) {
    return false;
  }
  const match = /\.([a-z0-9]{2,5})$/i.exec(trimmed);
  if (!match) return false;
  const ext = match[1].toLowerCase();
  const allowed = ALLOWED_EXT_ALIASES[mime];
  return Boolean(allowed && allowed.has(ext));
}

export function isValidR2ObjectKey(key: unknown): key is string {
  if (typeof key !== "string") return false;
  if (key.length > MEDIA_LIMITS.maxObjectKeyLength || key.includes("..") || key.includes("\\")) {
    return false;
  }
  return SAFE_R2_KEY.test(key);
}

export function sanitizeFileSlug(filename: string): string {
  if (typeof filename !== "string") return "asset";
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const stem = base.replace(/\.[^.]*$/, "");
  return (
    stem
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "asset"
  );
}

export function validateUploadMetadata(input: {
  mime: string;
  sizeBytes: number;
  scope: MediaScope | string;
  productId?: string;
  filename?: string;
}): { ok: true; ext: string; kind: AllowedMediaKind; scope: MediaScope } | { ok: false; error: string } {
  if (!isValidMediaScope(input.scope)) {
    return { ok: false, error: "Invalid media scope." };
  }
  const spec = ALLOWED_MIME_EXTENSIONS[input.mime];
  if (!spec) {
    return { ok: false, error: "Unsupported media type. Only WebP, PNG, JPEG, AVIF, and GLB are allowed." };
  }
  if (input.filename !== undefined && !validateFilenameExtension(input.filename, input.mime)) {
    return { ok: false, error: "File extension does not match the declared media type." };
  }
  if (!Number.isFinite(input.sizeBytes) || !Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0) {
    return { ok: false, error: "Invalid file size." };
  }
  const max = spec.kind === "glb" ? MEDIA_LIMITS.glbMaxBytes : MEDIA_LIMITS.imageMaxBytes;
  if (input.sizeBytes > max) {
    return {
      ok: false,
      error: spec.kind === "glb" ? "3D models must be 50 MB or smaller." : "Images must be 8 MB or smaller.",
    };
  }
  if (input.scope.startsWith("products/")) {
    if (!input.productId || !SAFE_ID.test(input.productId)) {
      return { ok: false, error: "A valid product ID is required for product media." };
    }
  }
  return { ok: true, ext: spec.ext, kind: spec.kind, scope: input.scope };
}

/**
 * Builds a deterministic, traversal-safe R2 object key under `whell-products/`.
 * Independently validates scope, productId, extension, and unique suffix.
 */
export function buildR2ObjectKey(params: {
  scope: MediaScope | string;
  filename: string;
  ext: string;
  uniqueId?: string;
  productId?: string;
}): string {
  if (!isValidMediaScope(params.scope)) {
    throw new Error("Invalid media scope.");
  }
  if (!VALID_EXTS.has(params.ext)) {
    throw new Error("Invalid file extension.");
  }

  const slug = sanitizeFileSlug(params.filename);
  const rawUid = (params.uniqueId ?? randomUUID()).toLowerCase();
  if (!SAFE_UID.test(rawUid)) {
    throw new Error("Invalid unique object identifier.");
  }

  const leaf = `${slug}-${rawUid}.${params.ext}`;
  let key: string;

  if (params.scope.startsWith("products/")) {
    if (!params.productId || !SAFE_ID.test(params.productId)) {
      throw new Error("A valid product ID is required for product media.");
    }
    const category = params.scope.slice("products/".length);
    key = `whell-products/products/${params.productId}/${category}/${leaf}`;
  } else {
    key = `whell-products/${params.scope}/${leaf}`;
  }

  if (key.includes("..") || key.includes("\\") || key.length > MEDIA_LIMITS.maxObjectKeyLength) {
    throw new Error("Generated object key failed safety checks.");
  }
  return key;
}
