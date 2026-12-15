import {
  thanksIoConfiguredBlockers,
  thanksIoMode,
} from "@/lib/mail/thanksio-activation";

export type OperationalMailSlug = "postgrid" | "thanksio";

export type ReadinessState = {
  key: "implemented" | "configured" | "mode" | "active";
  label: string;
  state: "yes" | "no" | "unverified";
  detail: string;
};

export type MailProviderAdminCard = {
  slug: OperationalMailSlug;
  name: string;
  active: boolean;
  operational: boolean;
  blockers: string[];
  format: string;
  artwork: string;
  executionMode: string;
  readiness: ReadinessState[];
};

export type ConnectionTestStatus = {
  available: true;
  configured: boolean;
  operation: "POST /api/v2/estimate/postcard";
  chargeable: false;
  createsMail: false;
  reason: string;
};

export function connectionTestStatus(
  env: Record<string, string | undefined> = process.env
): ConnectionTestStatus {
  const configured = Boolean(env.THANKS_IO_API_KEY?.trim());
  return {
    available: true,
    configured,
    operation: "POST /api/v2/estimate/postcard",
    chargeable: false,
    createsMail: false,
    reason: configured
      ? "POST /api/v2/estimate/postcard prices a postcard without mailing or charging. Account Test Mode is reported by this check; it is not controlled by Everlia THANKS_IO_MODE."
      : "THANKS_IO_API_KEY is not configured.",
  };
}

export function activeExecutionModeLabel(
  slug: string | null,
  environment: string
): string {
  if (slug === "thanksio") {
    return environment === "live"
      ? "Thanks.io live mode (Everlia). Account Test Mode is separate on Thanks.io."
      : "Thanks.io test mode (Everlia). Account Test Mode is separate on Thanks.io.";
  }
  return environment === "live" ? "PostGrid live mode" : "PostGrid test mode";
}

export function serverSwitchEnvironment(
  slug: OperationalMailSlug,
  env: Record<string, string | undefined> = process.env
): "test" | "live" {
  if (slug === "thanksio") return thanksIoMode(env);
  return env.POSTGRID_MODE === "live" ? "live" : "test";
}

export function switchBlockers(
  slug: string,
  env: Record<string, string | undefined> = process.env
): string[] {
  if (slug === "thanksio") {
    return thanksIoConfiguredBlockers(env);
  }
  if (slug === "postgrid") {
    return env.POSTGRID_API_KEY?.trim()
      ? []
      : ["POSTGRID_API_KEY is not configured"];
  }
  return [`${slug} is registered but is not an operational fulfillment provider.`];
}

export function postgridAdminCard(
  active: boolean,
  env: Record<string, string | undefined> = process.env
): MailProviderAdminCard {
  const configured = Boolean(env.POSTGRID_API_KEY?.trim());
  const mode = env.POSTGRID_MODE === "live" ? "live" : "test";
  return {
    slug: "postgrid",
    name: "PostGrid",
    active,
    operational: configured,
    blockers: switchBlockers("postgrid", env),
    format: "6×4 postcard",
    artwork: "Everlia master front/back + PDF",
    executionMode: mode,
    readiness: [
      {
        key: "implemented",
        label: "Implemented",
        state: "yes",
        detail: "PostGrid adapter is registered.",
      },
      {
        key: "configured",
        label: "Configured",
        state: configured ? "yes" : "no",
        detail: configured
          ? "POSTGRID_API_KEY is set. The key is not shown."
          : "POSTGRID_API_KEY is not configured.",
      },
      {
        key: "mode",
        label: "Env mode",
        state: "yes",
        detail: `POSTGRID_MODE=${mode}. Switching does not change this; edit env.`,
      },
      {
        key: "active",
        label: "Active",
        state: active ? "yes" : "no",
        detail: active
          ? "New mailings and artwork generation use PostGrid."
          : "Not the active provider.",
      },
    ],
  };
}

export function thanksIoAdminCard(
  active: boolean,
  env: Record<string, string | undefined> = process.env
): MailProviderAdminCard {
  const configured = Boolean(env.THANKS_IO_API_KEY?.trim());
  const mode = thanksIoMode(env);
  const blockers = switchBlockers("thanksio", env);
  return {
    slug: "thanksio",
    name: "Thanks.io",
    active,
    operational: blockers.length === 0,
    blockers,
    format: "4×6 postcard",
    artwork: "Approach A+ front and back (provider placement)",
    executionMode: mode,
    readiness: [
      {
        key: "implemented",
        label: "Implemented",
        state: "yes",
        detail: "Thanks.io adapter is registered.",
      },
      {
        key: "configured",
        label: "Configured",
        state: configured ? "yes" : "no",
        detail: configured
          ? "THANKS_IO_API_KEY is set. The key is not shown."
          : "THANKS_IO_API_KEY is not configured.",
      },
      {
        key: "mode",
        label: "Env mode",
        state: "yes",
        detail: `THANKS_IO_MODE=${mode}. Account Test Mode on Thanks.io is separate and controls physical print behavior.`,
      },
      {
        key: "active",
        label: "Active",
        state: active ? "yes" : "no",
        detail: active
          ? "New mailings and artwork generation use Thanks.io Approach A+."
          : "Not the active provider.",
      },
    ],
  };
}

export function providerOrderMatchesCard(
  raw: unknown,
  greetingCardId: string
): boolean {
  const expected = greetingCardId.trim();
  if (!expected) return false;
  return readGreetingCardId(raw) === expected;
}

function readGreetingCardId(value: unknown, depth = 0): string | null {
  if (depth > 5 || !value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = readGreetingCardId(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.greeting_card_id === "string" && record.greeting_card_id.trim()) {
    return record.greeting_card_id.trim();
  }
  const metadata = record.metadata;
  if (metadata && typeof metadata === "object" && !Array.isArray(metadata)) {
    const nested = (metadata as Record<string, unknown>).greeting_card_id;
    if (typeof nested === "string" && nested.trim()) return nested.trim();
  }
  for (const key of ["order", "data", "postcard"]) {
    const found = readGreetingCardId(record[key], depth + 1);
    if (found) return found;
  }
  return null;
}

export function reviewFailureReason(
  providerStatusRaw: string | null,
  responsePayload: unknown
): string {
  const status = (providerStatusRaw ?? "").trim().toLowerCase();
  const message = readSafeMessage(responsePayload);
  if (message) return message;
  if (status === "reserved") {
    return "Reserved before a provider response was stored. The reservation was not released.";
  }
  if (status === "uncertain") {
    return "The provider outcome is uncertain. Automatic retry is blocked.";
  }
  return status || "Review required";
}

function readSafeMessage(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const direct = record.message;
  if (typeof direct === "string" && direct.trim()) return direct.trim().slice(0, 180);
  const error = record.error;
  if (error && typeof error === "object" && !Array.isArray(error)) {
    const nested = (error as Record<string, unknown>).message;
    if (typeof nested === "string" && nested.trim()) return nested.trim().slice(0, 180);
  }
  return null;
}
