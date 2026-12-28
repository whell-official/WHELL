import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { getR2Config, type R2Config } from "./r2-config";

let cachedClient: S3Client | null = null;
let cachedSignature = "";

/**
 * Returns a server-only S3-compatible Cloudflare R2 client,
 * or null if R2 configuration is missing or invalid.
 */
export function getR2Client(): { client: S3Client; config: R2Config } | null {
  const config = getR2Config();
  if (!config) {
    cachedClient = null;
    cachedSignature = "";
    return null;
  }

  const signature = `${config.accountId}:${config.bucketName}:${config.accessKeyId}`;
  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = new S3Client({
      region: "auto",
      endpoint: config.endpoint,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    cachedSignature = signature;
  }

  return { client: cachedClient, config };
}
