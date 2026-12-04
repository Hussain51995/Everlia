export const cardKeys = {
  all: ["cards"] as const,
  list: (organizationId?: string | null, ownerId?: string | null) =>
    [
      ...cardKeys.all,
      "list",
      organizationId ?? "none",
      ownerId ?? "none",
    ] as const,
  detail: (
    id: string,
    organizationId?: string | null,
    ownerId?: string | null
  ) =>
    [
      ...cardKeys.all,
      "detail",
      organizationId ?? "none",
      ownerId ?? "none",
      id,
    ] as const,
  status: (
    id: string,
    organizationId?: string | null,
    ownerId?: string | null
  ) =>
    [
      ...cardKeys.all,
      "status",
      organizationId ?? "none",
      ownerId ?? "none",
      id,
    ] as const,
};

export const templateKeys = {
  all: ["templates"] as const,
  list: (organizationId?: string | null, extras?: string) =>
    [
      ...templateKeys.all,
      "list",
      organizationId ?? "none",
      extras ?? "",
    ] as const,
  detail: (id: string, organizationId?: string | null) =>
    [...templateKeys.all, "detail", organizationId ?? "none", id] as const,
};

export const campaignKeys = {
  all: ["campaigns"] as const,
  list: (
    organizationId?: string | null,
    extras?: string,
    ownerId?: string | null
  ) =>
    [
      ...campaignKeys.all,
      "list",
      organizationId ?? "none",
      ownerId ?? "none",
      extras ?? "",
    ] as const,
  detail: (
    id: string,
    organizationId?: string | null,
    ownerId?: string | null
  ) =>
    [
      ...campaignKeys.all,
      "detail",
      organizationId ?? "none",
      ownerId ?? "none",
      id,
    ] as const,
  mailings: (
    id: string,
    organizationId?: string | null,
    scope?: string,
    ownerId?: string | null
  ) =>
    [
      ...campaignKeys.all,
      "mailings",
      organizationId ?? "none",
      ownerId ?? "none",
      id,
      scope ?? "all",
    ] as const,
  activity: (
    id: string,
    organizationId?: string | null,
    ownerId?: string | null
  ) =>
    [
      ...campaignKeys.all,
      "activity",
      organizationId ?? "none",
      ownerId ?? "none",
      id,
    ] as const,
};

export const customerKeys = {
  all: ["customers"] as const,
  list: (organizationId?: string | null, ownerId?: string | null) =>
    [
      ...customerKeys.all,
      "list",
      organizationId ?? "none",
      ownerId ?? "none",
    ] as const,
  milestones: (
    customerId: string,
    organizationId?: string | null,
    ownerId?: string | null
  ) =>
    [
      ...customerKeys.all,
      "milestones",
      organizationId ?? "none",
      ownerId ?? "none",
      customerId,
    ] as const,
};

export const occasionKeys = {
  all: ["occasions"] as const,
  list: (organizationId?: string | null, extras?: string) =>
    [...occasionKeys.all, "list", organizationId ?? "none", extras ?? ""] as const,
};

export const orgMessageKeys = {
  all: ["org-occasion-messages"] as const,
  list: (organizationId?: string | null) =>
    [...orgMessageKeys.all, "list", organizationId ?? "none"] as const,
};

export const responseKeys = {
  all: ["responses"] as const,
  list: (organizationId?: string | null, ownerId?: string | null) =>
    [
      ...responseKeys.all,
      "list",
      organizationId ?? "none",
      ownerId ?? "none",
    ] as const,
};

export const orgScopedKeys = [
  cardKeys.all,
  templateKeys.all,
  customerKeys.all,
  responseKeys.all,
  campaignKeys.all,
  occasionKeys.all,
  orgMessageKeys.all,
] as const;
