
export class ThanksIoNotActivatedError extends Error {
  readonly unsafeToRetry = true;
  readonly code = "THANKS_IO_NOT_ACTIVATED";
  readonly blockers: string[];

  constructor(blockers: string[]) {
    super(
      blockers.length === 1
        ? blockers[0]!
        : `Thanks.io is not ready. ${blockers.join("; ")}`
    );
    this.name = "ThanksIoNotActivatedError";
    this.blockers = blockers;
  }
}

export function thanksIoMode(
  env: Record<string, string | undefined> = process.env
): "test" | "live" {
  return env.THANKS_IO_MODE === "live" ? "live" : "test";
}

export function thanksIoConfiguredBlockers(
  env: Record<string, string | undefined> = process.env
): string[] {
  if (!env.THANKS_IO_API_KEY?.trim()) {
    return ["THANKS_IO_API_KEY is not configured"];
  }
  return [];
}

export function providerActivationDecision(
  slug: string,
  env: Record<string, string | undefined> = process.env
):
  | { ok: true }
  | { ok: false; code: string; message: string } {
  if (slug === "thanksio") {
    const blockers = thanksIoConfiguredBlockers(env);
    if (blockers.length > 0) {
      return {
        ok: false,
        code: "PROVIDER_NOT_ACTIVATED",
        message: `Thanks.io cannot be activated. Missing requirements: ${blockers.join("; ")}`,
      };
    }
  }
  if (slug === "lob" || slug === "click2mail") {
    return {
      ok: false,
      code: "PROVIDER_NOT_OPERATIONAL",
      message: `${slug} is registered but is not an operational fulfillment provider.`,
    };
  }
  return { ok: true };
}

export function assertThanksIoFulfillmentEnabled(
  env: Record<string, string | undefined> = process.env
): void {
  const blockers = thanksIoConfiguredBlockers(env);
  if (blockers.length) {
    throw new ThanksIoNotActivatedError(blockers);
  }
}
