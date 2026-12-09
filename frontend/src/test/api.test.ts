import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, fieldErrors } from "../lib/api";

afterEach(() => vi.unstubAllGlobals());
describe("api client", () => {
  it("turns structured server errors into ApiError with field details", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { code: "validation_error", message: "Bad", details: [{ field: "body.email", message: "Taken" }] } }), { status: 422 })));
    const e = await api("/x").catch((x) => x);
    expect(e).toBeInstanceOf(ApiError); expect(e.status).toBe(422); expect(fieldErrors(e)).toEqual({ email: "Taken" });
  });
  it("reports network failures in plain words", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("fail"); }));
    const e = await api("/x").catch((x) => x);
    expect(e.code).toBe("network"); expect(e.message).toMatch(/couldn't reach the server/i);
  });
  it("sends the CSRF token on writes only, and always includes cookies", async () => {
    document.cookie = "sc_csrf=abc123";
    const f = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", f);
    await api("/a"); await api("/b", { body: { x: 1 } });
    const [get, post] = f.mock.calls as any[];
    expect(get[1].headers["X-CSRF-Token"]).toBeUndefined(); expect(post[1].headers["X-CSRF-Token"]).toBe("abc123"); expect(post[1].credentials).toBe("include");
  });
});
