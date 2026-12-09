import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp, session } from "./helpers";

afterEach(() => vi.unstubAllGlobals());
const steps = ["name", "birthdate", "videos"].map((key, i) => ({ key, title: ["What should we call you?", "When were you born?", "Show us your skill"][i], completed: false }));
const progress = (current: string, extra = {}) => ({ steps, completed_steps: [], current_step: current, completed: false, draft: { name: { display_name: "" }, birthdate: { date_of_birth: "", age_confirmed: false }, ...extra } });
const base = { "GET /auth/me": () => ({ body: session({ onboarding_completed: false }) }), "GET /profiles/me": () => ({ body: { photo_url: null, verification: { status: "unverified" } } }), "GET /profiles/me/videos": () => ({ body: [] }) };

describe("onboarding", () => {
  it("resumes at the saved step", async () => {
    mockApi({ ...base, "GET /onboarding/progress": () => ({ body: progress("birthdate") }) });
    renderApp("/onboarding");
    expect(await screen.findByRole("heading", { name: "When were you born?" })).toBeInTheDocument();
  });

  it("validates inline and does not call the API until the step is valid", async () => {
    const calls = mockApi({ ...base, "GET /onboarding/progress": () => ({ body: progress("name") }) });
    renderApp("/onboarding");
    await screen.findByRole("heading", { name: /What should we call you/i });
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 2 characters/i);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("saves a step to the backend and moves on; Back returns", async () => {
    const calls = mockApi({ ...base, "GET /onboarding/progress": () => ({ body: progress("name") }), "POST /onboarding/steps": () => ({ body: { steps: steps.map((s, i) => ({ ...s, completed: i === 0 })), completed_steps: ["name"] } }) });
    renderApp("/onboarding");
    await userEvent.type(await screen.findByLabelText("Display name"), "Asha");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "When were you born?" })).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST" && c.path === "/onboarding/steps")?.body).toEqual({ step: "name", data: { display_name: "Asha" } });
    await userEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(await screen.findByRole("heading", { name: /What should we call you/i })).toBeInTheDocument();
  });

  it("cannot finish without a skill video", async () => {
    mockApi({ ...base, "GET /onboarding/progress": () => ({ body: progress("videos") }) });
    renderApp("/onboarding");
    await screen.findByRole("heading", { name: "Show us your skill" });
    expect(screen.getByRole("button", { name: /Finish/ })).toBeDisabled();
    expect(screen.getByText(/Videos can show your face/i)).toBeInTheDocument(); // privacy warning
  });

  it("goes to discovery once the server says onboarding is complete", async () => {
    let me = 0;
    mockApi({ ...base, "GET /auth/me": () => ({ body: session({ onboarding_completed: me++ > 0 }) }), "GET /onboarding/progress": () => ({ body: { ...progress("videos"), completed: true } }),
      "GET /discovery": () => ({ body: { items: [], total: 0, page: 1, page_size: 12, has_more: false, viewer_has_location: true, radius_km: 25 } }), "GET /conversations/unread-count": () => ({ body: { unread: 0 } }) });
    renderApp("/onboarding");
    expect(await screen.findByPlaceholderText("What would you like to learn?")).toBeInTheDocument();
  });
});
