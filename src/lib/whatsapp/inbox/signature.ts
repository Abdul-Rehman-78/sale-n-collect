import { createHmac, timingSafeEqual } from "node:crypto";
export function equalSecret(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function validSignature(raw: string, signature: string, secret: string) {
  return equalSecret(
    signature,
    `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`,
  );
}
