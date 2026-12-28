import "server-only";
import { GetObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  ALLOWED_MIME_EXTENSIONS,
  isValidR2ObjectKey,
  sanitizeFileSlug,
} from "./object-keys";

export const PRIVATE_GET_EXPIRES_SECONDS = 120;
export const PUBLIC_GET_EXPIRES_SECONDS = 300;
export const PUBLIC_REDIRECT_MAX_AGE_SECONDS = 60;

const PRIVATE_ONLY_CATEGORIES = new Set(["admin", "temporary"]);

export function isPrivateOnlyCategory(category: string | null | undefined): boolean {
  return !category || PRIVATE_ONLY_CATEGORIES.has(category.toLowerCase());
}

export function buildSafeInlineDisposition(filename: string, mime: string): string {
  const spec = ALLOWED_MIME_EXTENSIONS[mime];
  if (!spec) {
    throw new Error("Unsupported media MIME type.");
  }
  const slug = sanitizeFileSlug(filename);
  return `inline; filename="${slug}.${spec.ext}"`;
}

/**
 * Generates a short-lived presigned GetObject URL after validating object key,
 * MIME allowlist, and sanitized Content-Disposition filename.
 * Never logs signed URLs or credentials.
 */
export async function createPresignedGetUrl(params: {
  client: S3Client;
  bucketName: string;
  objectKey: string;
  mime: string;
  filename: string;
  expiresIn: number;
}): Promise<string> {
  if (!isValidR2ObjectKey(params.objectKey)) {
    throw new Error("Invalid storage object key.");
  }
  const normalizedMime = params.mime.trim().toLowerCase();
  const spec = ALLOWED_MIME_EXTENSIONS[normalizedMime];
  if (!spec) {
    throw new Error("Unsupported media MIME type.");
  }

  const command = new GetObjectCommand({
    Bucket: params.bucketName,
    Key: params.objectKey,
    ResponseContentType: normalizedMime,
    ResponseContentDisposition: buildSafeInlineDisposition(params.filename, normalizedMime),
  });

  return getSignedUrl(params.client, command, { expiresIn: params.expiresIn });
}

export interface MediaAssetRowLike {
  id: string;
  name: string;
  object_key: string;
  url?: string | null;
  kind: string;
  mime: string;
  size_bytes: number;
  category: string;
  status: string;
  is_public: boolean;
  [key: string]: unknown;
}

/**
 * Strips raw R2 storage URLs from API responses and exposes controlled delivery paths.
 */
export function toSafeMediaResponse<T extends MediaAssetRowLike>(row: T) {
  const { url: _rawUrl, ...safeFields } = row;
  const canPublic =
    row.status === "active" &&
    row.is_public === true &&
    !isPrivateOnlyCategory(row.category);

  return {
    ...safeFields,
    previewUrl: `/api/admin/media/${row.id}/url`,
    publicUrl: canPublic ? `/api/media/public/${row.id}` : null,
  };
}
