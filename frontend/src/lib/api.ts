/** Thin fetch wrapper: JSON in/out, cookie auth, CSRF header, structured errors. */
export const API_BASE: string = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") || "/api";

export interface FieldError { field?: string; message: string }
export class ApiError extends Error {
  status: number; code: string; details: FieldError[];
  constructor(status: number, code: string, message: string, details: FieldError[] = []) {
    super(message); this.status = status; this.code = code; this.details = details;
  }
}

let memoryCsrf: string | null = null;
export const setCsrfToken = (t: string | null) => { memoryCsrf = t; };
function csrf(): string | null {
  const m = document.cookie.match(/(?:^|; )sc_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : memoryCsrf;
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };

async function toError(res: Response): Promise<ApiError> {
  let body: any = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  const e = body?.error;
  const msg = e?.message || (res.status >= 500 ? "Something went wrong on our side. Please try again." : "Something went wrong.");
  return new ApiError(res.status, e?.code || "error", msg, Array.isArray(e?.details) ? e.details : []);
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData; query?: Record<string, unknown>; signal?: AbortSignal; silent401?: boolean } = {}): Promise<T> {
  const method = opts.method || (opts.body || opts.form ? "POST" : "GET");
  let url = API_BASE + path;
  if (opts.query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
    const s = qs.toString(); if (s) url += "?" + s;
  }
  const headers: Record<string, string> = {};
  if (method !== "GET") { const t = csrf(); if (t) headers["X-CSRF-Token"] = t; }
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers["Content-Type"] = "application/json"; body = JSON.stringify(opts.body); }
  let res: Response;
  try { res = await fetch(url, { method, headers, body, credentials: "include", signal: opts.signal }); }
  catch (e: any) {
    if (e?.name === "AbortError") throw e;
    throw new ApiError(0, "network", "We couldn't reach the server. Check your connection and try again.");
  }
  if (!res.ok) {
    const err = await toError(res);
    if (res.status === 401 && !opts.silent401) onUnauthorized?.();
    throw err;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Upload with progress (fetch can't report upload progress, XHR can). */
export function upload<T = any>(path: string, form: FormData, onProgress?: (pct: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API_BASE + path);
    xhr.withCredentials = true;
    const t = csrf(); if (t) xhr.setRequestHeader("X-CSRF-Token", t);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100)); };
    xhr.onerror = () => reject(new ApiError(0, "network", "The upload was interrupted. Check your connection and try again."));
    xhr.onabort = () => reject(new ApiError(0, "aborted", "Upload cancelled."));
    xhr.onload = () => {
      let body: any = null; try { body = JSON.parse(xhr.responseText); } catch { /* ignore */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as T);
      const e = body?.error;
      reject(new ApiError(xhr.status, e?.code || "error", e?.message || "Upload failed.", e?.details || []));
    };
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(form);
  });
}

export const mediaUrl = (u: string | null | undefined): string | undefined => (u ? u : undefined);
export const errorMessage = (e: unknown): string => (e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Something went wrong.");
/** Map server field errors to form fields */
export function fieldErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (e instanceof ApiError) for (const d of e.details) if (d.field) out[d.field.split(".").pop()!] = d.message;
  return out;
}
