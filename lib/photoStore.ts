/**
 * R2 access for festival dish photos.
 *
 * Only the three operations the photo routes need, against a minimal
 * interface, so tests can pass a plain object and no R2 type has to be in
 * scope at build time. Like getRatingsDb(), the binding comes from the
 * Cloudflare request context with a `process.env` fallback for tests, and is
 * null when absent, which every caller treats as "photos unavailable".
 */

import { getCloudflareContextEnv } from "./cloudflareEnv";

export interface PhotoObject {
  body: ReadableStream | null;
  size: number;
}

export interface PhotoBucket {
  put(
    key: string,
    value: Uint8Array | ArrayBuffer,
    options?: { httpMetadata?: { contentType?: string; cacheControl?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<PhotoObject | null>;
  delete(keys: string | string[]): Promise<void>;
}

export function getPhotoBucket(): PhotoBucket | null {
  const env =
    (getCloudflareContextEnv() as Record<string, unknown> | null) ??
    (globalThis as { process?: { env?: Record<string, unknown> } }).process?.env;
  const bucket = env?.PHOTOS as Partial<PhotoBucket> | undefined;
  return bucket &&
    typeof bucket.put === "function" &&
    typeof bucket.get === "function" &&
    typeof bucket.delete === "function"
    ? (bucket as PhotoBucket)
    : null;
}
