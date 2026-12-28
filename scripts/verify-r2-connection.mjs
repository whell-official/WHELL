import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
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
  console.log("R2_CONFIG: NOT_CONFIGURED");
  process.exit(1);
}
if (!/^[a-f0-9]{32}$/i.test(accountId)) {
  console.error("R2_CONFIG: FAIL (invalid R2_ACCOUNT_ID)");
  process.exit(1);
}
if (bucketName !== "whell-products") {
  console.error("R2_CONFIG: FAIL (unexpected R2_BUCKET_NAME)");
  process.exit(1);
}
try {
  const u = new URL(publicUrl);
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash) {
    throw new Error("Invalid R2_PUBLIC_URL");
  }
} catch {
  console.error("R2_CONFIG: FAIL (invalid R2_PUBLIC_URL)");
  process.exit(1);
}

const client = new S3Client({
  region: "auto",
  endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId, secretAccessKey },
});

const key = `whell-products/temporary/connection-test-${randomUUID()}.txt`;
const payload = Buffer.from(`whell-r2-connection-test ${new Date().toISOString()}`, "utf8");
let uploaded = false;
let failed = false;

try {
  // Test A — Authentication and bucket access (never prints existing object names)
  const listRes = await client.send(
    new ListObjectsV2Command({ Bucket: bucketName, MaxKeys: 1 })
  );
  console.log("TEST_A_BUCKET_AUTH:", listRes.$metadata?.httpStatusCode === 200 ? "PASS" : "FAIL");

  // Test B — Temporary object upload
  await client.send(
    new PutObjectCommand({
      Bucket: bucketName,
      Key: key,
      Body: payload,
      ContentType: "text/plain",
      ContentLength: payload.byteLength,
    })
  );
  uploaded = true;
  console.log("TEST_B_UPLOAD: PASS", key);

  // Test C — Object HEAD verification
  const head = await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
  const headOk =
    head.ContentLength === payload.byteLength &&
    head.ContentType === "text/plain" &&
    Boolean(head.ETag);
  console.log("TEST_C_HEAD:", headOk ? "PASS" : "FAIL", {
    contentLength: head.ContentLength,
    contentType: head.ContentType,
    hasETag: Boolean(head.ETag),
  });
  if (!headOk) failed = true;

  // Task 4 — Public delivery verification against R2_PUBLIC_URL
  const isR2Dev = new URL(publicUrl).hostname.endsWith(".r2.dev");
  try {
    const cdnRes = await fetch(`${publicUrl}/${key}`);
    const cdnBody = cdnRes.ok ? await cdnRes.text() : "";
    console.log(
      "TASK_4_PUBLIC_DELIVERY:",
      cdnRes.ok && cdnBody === payload.toString("utf8") ? "PASS" : "FAIL",
      { status: cdnRes.status, isR2Dev }
    );
  } catch (err) {
    console.log("TASK_4_PUBLIC_DELIVERY: FAIL", err?.message ?? "network error");
  }
} catch (err) {
  failed = true;
  console.error("R2_TEST_ERROR:", err?.name ?? "Error", `httpStatus=${err?.$metadata?.httpStatusCode ?? "unknown"}`);
} finally {
  if (uploaded) {
    try {
      // Test D — Object deletion
      await client.send(new DeleteObjectCommand({ Bucket: bucketName, Key: key }));
      console.log("TEST_D_DELETE: PASS");

      // Test E — Deletion verification
      let missing = false;
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
      } catch (err) {
        const status = err?.$metadata?.httpStatusCode;
        if (status === 404 || err?.name === "NotFound") missing = true;
      }
      console.log("TEST_E_DELETE_VERIFY:", missing ? "PASS" : "FAIL");
      if (!missing) failed = true;
    } catch (cleanupErr) {
      failed = true;
      console.error("CLEANUP_ERROR:", cleanupErr?.name ?? "Error");
    }
  }
}

if (failed) process.exit(1);
