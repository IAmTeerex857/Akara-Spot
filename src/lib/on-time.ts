import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

const hash = (s: string) => createHash("sha256").update(s).digest();
/** Whether one of our own timers is calling, with the secret only it and we know. */
export function onTime(request: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && timingSafeEqual(hash(request.headers.get("authorization") ?? ""), hash(`Bearer ${secret}`));
}
