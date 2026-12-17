import type { ApiResponse } from "@/lib/types/auth";

export class ApiClientError extends Error {
  code: string;
  status: number;
  details: Record<string, unknown> | null;

  constructor(
    message: string,
    code: string,
    status: number,
    details: Record<string, unknown> | null = null
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
};

async function parseJson<T>(response: Response): Promise<ApiResponse<T>> {
  try {
    return (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiClientError("Invalid server response", "PARSE_ERROR", response.status);
  }
}

export async function apiClient<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { body, headers, ...rest } = options;

  const response = await fetch(path, {
    ...rest,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const payload = await parseJson<T>(response);

  if (!payload.success) {
    throw new ApiClientError(
      payload.error.message,
      payload.error.code,
      response.status,
      payload.error.details ?? null
    );
  }

  return payload.data;
}

export async function apiUpload<T>(
  path: string,
  formData: FormData,
  options: Omit<RequestInit, "body"> = {}
): Promise<T> {
  const response = await fetch(path, {
    method: "POST",
    ...options,
    credentials: "include",
    body: formData,
  });

  const payload = await parseJson<T>(response);

  if (!payload.success) {
    throw new ApiClientError(
      payload.error.message,
      payload.error.code,
      response.status,
      payload.error.details ?? null
    );
  }

  return payload.data;
}
