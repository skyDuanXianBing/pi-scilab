import { demoApiFetch } from "./demoAdapter";

export interface ApiError extends Error {
  status?: number;
  authRequired?: boolean;
}

let staticDemoMode =
  typeof window !== "undefined" && window.location.hostname.endsWith("github.io");

export function isStaticDemoMode(): boolean {
  return staticDemoMode;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  if (staticDemoMode) {
    return (await demoApiFetch(path, options)) as T;
  }

  try {
    const res = await fetch(path, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      ...options
    });
    const text = await res.text();
    let data: Record<string, unknown> = {};
    try {
      data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      if (path.startsWith("/api/bootstrap")) {
        staticDemoMode = true;
        return (await demoApiFetch(path, options)) as T;
      }
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
    }

    if (!res.ok) {
      const err = new Error(String(data?.error || `HTTP ${res.status}`)) as ApiError;
      err.status = res.status;
      err.authRequired = Boolean(data?.authRequired);
      throw err;
    }

    return data as T;
  } catch (err) {
    if (path.startsWith("/api/bootstrap") && err instanceof TypeError) {
      staticDemoMode = true;
      return (await demoApiFetch(path, options)) as T;
    }
    throw err;
  }
}
