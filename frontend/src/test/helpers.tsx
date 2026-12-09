import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import App from "../App";
import { ToastProvider } from "../components/ui";
import { AuthProvider } from "../lib/auth";

export const CONFIG = {
  app_name: "SkillCircle", demo_mode: true, donation_url: null, verification_provider: "demo", verification_is_simulated: true,
  limits: { max_image_mb: 8, max_video_mb: 100, max_video_seconds: 90, video_formats: ["mp4", "webm", "mov"], max_videos: 6, password_min_length: 10 },
  options: {
    genders: [{ value: "prefer_not_to_say", label: "Prefer not to say" }], sexualities: [], pronouns: [{ value: "they/them", label: "they/them" }, { value: "custom", label: "Use my own" }],
    availability: [{ value: "weekends", label: "Weekends" }], exchange_formats: [{ value: "both", label: "Both" }], skill_levels: [{ value: "beginner", label: "Beginner" }],
    skill_categories: [{ value: "arts", label: "Arts" }], report_reasons: [{ value: "spam", label: "Spam" }], feedback_categories: [{ value: "idea", label: "Idea" }],
  },
};
export const session = (over = {}) => ({ user_id: "u1", email: "me@example.com", profile_id: "p1", display_name: "Me", photo_url: null, onboarding_completed: true, is_demo: false, csrf_token: "t", ...over });
export const person = (id: string, name: string, over = {}) => ({
  id, display_name: name, bio: `${name} bio`, pronouns: null, gender: null, sexuality: null, age: null, photo_url: null, photo_preview_url: null, initials: name[0],
  verification: { status: "unverified", provider: null, is_simulated: false, verified_at: null }, offers: [{ skill: { id: 1, name: "Guitar", slug: "guitar", category: "music" }, level: "advanced", description: null }],
  wants: [{ skill: { id: 2, name: "Painting", slug: "painting", category: "arts" }, level: null, description: null }], exchange_format: "both", availability: ["weekends"], learning_arrangements: null, requirements: null,
  interests: [], location_label: "Test City", distance_label: "About 3 km away", distance_km: 3, approx_location: null, videos: [], match: { label: "Good skill match", score: 50, reciprocal: false, they_teach_you: [], you_teach_them: [], reasons: [] }, has_conversation: false, is_demo: true, ...over,
});

type Handler = (url: URL, init?: RequestInit) => { status?: number; body?: unknown; delay?: number } | undefined;
/** Replace fetch with a router of fake API handlers. Unmatched calls fail loudly. */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: { method: string; path: string; url: URL; body?: any }[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init?.method || "GET").toUpperCase();
    const path = url.pathname.replace(/^\/api/, "");
    calls.push({ method, path, url, body: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined });
    const h = handlers[`${method} ${path}`] ?? (path === "/config" ? () => ({ body: CONFIG }) : undefined);
    if (!h) return new Response(JSON.stringify({ error: { code: "unmocked", message: `Unmocked ${method} ${path}` } }), { status: 599 });
    const r = h(url, init) ?? {};
    if (r.delay) await new Promise((res) => setTimeout(res, r.delay));
    return new Response(JSON.stringify(r.body ?? {}), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}
export const unauth = () => ({ status: 401, body: { error: { code: "not_authenticated", message: "Please log in." } } });

export function renderApp(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider></MemoryRouter>);
}
