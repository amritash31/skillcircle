import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, renderApp, session, unauth } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

describe("authentication & navigation", () => {
  it("landing page offers working sign-up and log-in links", async () => {
    mockApi({ "GET /auth/me": unauth });
    renderApp("/");
    expect(await screen.findByRole("heading", { level: 1, name: /Your skills are/i })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Join the Community" })[0]).toHaveAttribute("href", "/signup");
    expect(screen.getAllByRole("link", { name: "Log In" })[0]).toHaveAttribute("href", "/login");
    for (const t of ["About Us", "Help", "Feedback", "Community Guidelines", "Privacy", "Contact"]) expect(screen.getByRole("link", { name: t })).toBeInTheDocument();
  });

  it("redirects signed-out visitors from private routes to /login", async () => {
    mockApi({ "GET /auth/me": unauth });
    renderApp("/messages");
    expect(await screen.findByRole("heading", { name: /Welcome back/i })).toBeInTheDocument();
  });

  it("validates the sign-up form before calling the API", async () => {
    const calls = mockApi({ "GET /auth/me": unauth });
    renderApp("/signup");
    await userEvent.type(await screen.findByLabelText("Email"), "not-an-email");
    await userEvent.type(screen.getByLabelText("Password"), "short");
    await userEvent.type(screen.getByLabelText("Confirm password"), "different");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByText(/doesn't look like an email/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();
    expect(calls.some((c) => c.path === "/auth/register")).toBe(false);
  });

  it("sign-up sends a new member to onboarding", async () => {
    mockApi({
      "GET /auth/me": unauth,
      "POST /auth/register": () => ({ status: 201, body: session({ onboarding_completed: false }) }),
      "GET /onboarding/progress": () => ({ body: { steps: [{ key: "name", title: "What should we call you?", completed: false }], completed_steps: [], current_step: "name", completed: false, draft: {} } }),
      "GET /profiles/me": () => ({ body: { photo_url: null, verification: { status: "unverified" } } }),
      "GET /profiles/me/videos": () => ({ body: [] }),
    });
    renderApp("/signup");
    await userEvent.type(await screen.findByLabelText("Email"), "new@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "a-long-enough-pass");
    await userEvent.type(screen.getByLabelText("Confirm password"), "a-long-enough-pass");
    await userEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("heading", { name: /What should we call you/i })).toBeInTheDocument();
  });

  it("shows the server's message when log-in fails", async () => {
    mockApi({ "GET /auth/me": unauth, "POST /auth/login": () => ({ status: 401, body: { error: { code: "invalid_credentials", message: "That email and password don't match." } } }) });
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "a@b.co");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Log In" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That email and password don't match.");
  });

  it("restores a completed session straight into discovery", async () => {
    mockApi({ "GET /auth/me": () => ({ body: session() }), "GET /profiles/me": () => ({ body: {} }), "GET /conversations/unread-count": () => ({ body: { unread: 3 } }),
      "GET /discovery": () => ({ body: { items: [], total: 0, page: 1, page_size: 12, has_more: false, viewer_has_location: true, radius_km: 25 } }) });
    renderApp("/login");
    expect(await screen.findByPlaceholderText("What would you like to learn?")).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByLabelText("3 unread")[0]).toBeInTheDocument()); // unread count in the nav
  });

  it("sends an incomplete profile back to onboarding even from /discover", async () => {
    mockApi({ "GET /auth/me": () => ({ body: session({ onboarding_completed: false }) }),
      "GET /onboarding/progress": () => ({ body: { steps: [{ key: "name", title: "What should we call you?", completed: false }], completed_steps: [], current_step: "name", completed: false, draft: {} } }),
      "GET /profiles/me": () => ({ body: { photo_url: null, verification: { status: "unverified" } } }), "GET /profiles/me/videos": () => ({ body: [] }) });
    renderApp("/discover");
    expect(await screen.findByRole("heading", { name: /What should we call you/i })).toBeInTheDocument();
  });
});
