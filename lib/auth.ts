import { createHash, timingSafeEqual } from "node:crypto";

/** True when OPERATOR_KEY is configured and `candidate` matches it (constant-time). */
export function isOperator(candidate: unknown): boolean {
  const key = process.env.OPERATOR_KEY;
  if (!key || typeof candidate !== "string" || candidate.length === 0) return false;
  const a = createHash("sha256").update(candidate).digest();
  const b = createHash("sha256").update(key).digest();
  return timingSafeEqual(a, b);
}
