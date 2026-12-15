import { ThanksIoProviderError } from "@/lib/mail/thanksio-request";

export const THANKS_IO_REQUESTS_PER_MINUTE = 60;

const windowMs = 60_000;
const localHits: number[] = [];

function takeLocalSlot(now: number): void {
  while (localHits.length > 0 && localHits[0]! <= now - windowMs) {
    localHits.shift();
  }
  if (localHits.length >= THANKS_IO_REQUESTS_PER_MINUTE) {
    throw new ThanksIoProviderError(
      "rate_limited",
      "Thanks.io rate limit reached",
      { retryable: true }
    );
  }
  localHits.push(now);
}

async function takeSharedSlot(url: string, token: string, now: number): Promise<void> {
  const bucket = Math.floor(now / windowMs);
  const key = `thanksio:rpm:${bucket}`;
  const response = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([
      ["INCR", key],
      ["EXPIRE", key, 70, "NX"],
    ]),
  });
  if (!response.ok) {
    throw new ThanksIoProviderError(
      "rate_limited",
      "Thanks.io shared rate limiter is unavailable",
      { retryable: true }
    );
  }
  const payload = (await response.json()) as Array<{ result?: unknown }>;
  const count = payload[0]?.result;
  if (typeof count === "number" && count > THANKS_IO_REQUESTS_PER_MINUTE) {
    throw new ThanksIoProviderError(
      "rate_limited",
      "Thanks.io rate limit reached",
      { retryable: true }
    );
  }
}

export async function acquireThanksIoRateLimit(now = Date.now()): Promise<void> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (url && token) {
    await takeSharedSlot(url, token, now);
    return;
  }
  takeLocalSlot(now);
}

export function resetThanksIoRateLimitForTests(): void {
  localHits.splice(0, localHits.length);
}
