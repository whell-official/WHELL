import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

function loadEnvLocal() {
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}

loadEnvLocal();

const accountId = process.env.R2_ACCOUNT_ID?.trim() ?? "";
const bucketName = process.env.R2_BUCKET_NAME?.trim() ?? "";
const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() ?? "";
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
const publicUrl = process.env.R2_PUBLIC_URL?.trim().replace(/\/+$/, "") ?? "";

if (!accountId || !bucketName || !accessKeyId || !secretAccessKey || !publicUrl) {
  console.log("R2_STATUS: NOT_CONFIGURED");
  console.log("Missing one or more required server-only env vars in .env.local (R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PUBLIC_URL).");
  process.exit(0);
}

if (!/^[a-f0-9]{32}$/i.test(accountId)) {
  console.error("R2_STATUS: INVALID_CONFIG (R2_ACCOUNT_ID must be 32 hex characters).");
  process.exit(1);
}
if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucketName)) {
  console.error("R2_STATUS: INVALID_CONFIG (R2_BUCKET_NAME is invalid).");
  process.exit(1);
}
let parsedPublic;
try {
  parsedPublic = new URL(publicUrl);
  if (parsedPublic.protocol !== "https:" || parsedPublic.username || parsedPublic.password || parsedPublic.search || parsedPublic.hash) {
    throw new Error("Invalid R2_PUBLIC_URL");
  }
} catch {
  console.error("R2_STATUS: INVALID_CONFIG (R2_PUBLIC_URL must be a clean https:// URL).");
  process.exit(1);
}

const client = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
});

const key = `whell-products/temporary/connectivity-check-${randomUUID()}.txt`;
const body = Buffer.from(`whell-r2-connectivity-check ${new Date().toISOString()}`, "utf8");

try {
  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: body,
      ContentType: "text/plain",
      ContentLength: body.byteLength,
    })
  );
  console.log("PUT_OBJECT: PASS", key);

  const head = await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
  console.log("HEAD_OBJECT: PASS", {
    contentLength: head.ContentLength,
    contentType: head.ContentType,
    hasETag: Boolean(head.ETag),
  });

  await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
  console.log("DELETE_OBJECT: PASS");

  let deletedConfirmed = false;
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
  } catch (err) {
    const status = err?.$metadata?.httpStatusCode;
    if (status === 404 || err?.name === "NotFound") deletedConfirmed = true;
  }
  console.log("CLEANUP_VERIFIED:", deletedConfirmed ? "PASS" : "FAIL");
  if (!deletedConfirmed) process.exit(1);
} catch (err) {
  const status = err?.$metadata?.httpStatusCode ?? "unknown";
  console.error("R2_CONNECTIVITY_FAILED:", err?.name ?? "Error", `httpStatus=${status}`);
  process.exit(1);
}
