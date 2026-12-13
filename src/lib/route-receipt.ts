import { createHmac, timingSafeEqual } from "node:crypto";
import type { RouteFact } from "./route-options";
import { freshRoute } from "./route-options";
export type RouteReceipt = { fact: RouteFact; from: string; to: string; version: number; journeyId: string };
function signature(account: string, payload: string, secret: string) {
  if (secret.length < 32) throw new Error("Authentication is not configured.");
  return createHmac("sha256", secret)
    .update("biotrip:route:v1:" + account + ":" + payload)
    .digest();
}
export function issueRoute(account: string, receipt: RouteReceipt, secret = process.env.AUTH_SECRET ?? "") {
  const payload = Buffer.from(JSON.stringify(receipt)).toString("base64url");
  return payload + "." + signature(account, payload, secret).toString("base64url");
}
export function openRoute(
  account: string,
  token: unknown,
  journeyId: string,
  version: number,
  now = Date.now(),
  secret = process.env.AUTH_SECRET ?? "",
): RouteReceipt | null {
  if (typeof token !== "string" || token.length > 12000 || !/^[\w-]+\.[\w-]{43}$/.test(token)) return null;
  const [payload, mac] = token.split(".");
  const actual = Buffer.from(mac, "base64url"),
    expected = signature(account, payload, secret);
  if (
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected) ||
    actual.toString("base64url") !== mac
  )
    return null;
  const result = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as RouteReceipt;
  if (result.version !== version || result.journeyId !== journeyId || !freshRoute(result.fact.checkedAt, now))
    return null;
  return result;
}
