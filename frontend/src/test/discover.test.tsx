import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, person, renderApp, session } from "./helpers";

afterEach(() => vi.unstubAllGlobals());
const page = (items: any[], over = {}) => ({ items, total: items.length, page: 1, page_size: 12, has_more: false, viewer_has_location: true, radius_km: 25, ...over });
const base = { "GET /auth/me": () => ({ body: session() }), "GET /profiles/me": () => ({ body: { latitude: 12.97, longitude: 77.59, location_label: "Bengaluru", discovery_radius_km: 25, has_location: true } }), "GET /conversations/unread-count": () => ({ body: { unread: 0 } }), "GET /skills": () => ({ body: [] }) };

describe("discovery page", () => {
  it("shows a loading state, then profile cards with skills, distance and match", async () => {
    mockApi({ ...base, "GET /discovery": () => ({ delay: 150, body: page([person("a", "Asha"), person("b", "Ben")]) }) });
    renderApp("/discover");
    expect(await screen.findByText(/Finding people near you/i)).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Asha" })).toHaveAttribute("href", "/profiles/a");
    expect(screen.getAllByText("Guitar").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/About 3 km away/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Good skill match").length).toBe(2);
    expect(screen.getAllByText("Demo account").length).toBe(2); // demo content is labelled
  });

  it("searches by skill and sends the right query (people who teach it)", async () => {
    const calls = mockApi({ ...base, "GET /discovery": () => ({ body: page([person("a", "Asha")]) }) });
    renderApp("/discover");
    await screen.findByRole("link", { name: "Asha" });
    await userEvent.selectOptions(screen.getByLabelText("Who to look for"), "teach");
    await userEvent.type(screen.getByLabelText(/Search by skill/i), "guitar");
    await waitFor(() => expect(calls.some((c) => c.path === "/discovery" && c.url.searchParams.get("teaches") === "guitar")).toBe(true));
  });

  it("applies filters", async () => {
    const calls = mockApi({ ...base, "GET /discovery": () => ({ body: page([person("a", "Asha")]) }) });
    renderApp("/discover");
    await screen.findByRole("link", { name: "Asha" });
    await userEvent.click(screen.getByRole("button", { name: /Filters/ }));
    await userEvent.selectOptions(screen.getByLabelText("Exchange format"), "online");
    await userEvent.selectOptions(screen.getByLabelText("Skill category"), "arts");
    await waitFor(() => expect(calls.some((c) => c.url.searchParams.get("format") === "online" && c.url.searchParams.get("category") === "arts")).toBe(true));
  });

  it("shows a friendly empty state with a way out", async () => {
    mockApi({ ...base, "GET /discovery": () => ({ body: page([]) }) });
    renderApp("/discover");
    expect(await screen.findByText("No one matches yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument();
  });

  it("shows an error with retry when the API fails, and recovers", async () => {
    let fail = true;
    mockApi({ ...base, "GET /discovery": () => (fail ? { status: 500, body: { error: { code: "server_error", message: "Boom" } } } : { body: page([person("a", "Asha")]) }) });
    renderApp("/discover");
    expect(await screen.findByText(/couldn't load the community/i)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Asha" })).toBeInTheDocument();
  });

  it("falls back to a clearly-labelled demo map when no Google Maps key is set", async () => {
    mockApi({ ...base, "GET /discovery": () => ({ body: page([person("a", "Asha", { approx_location: { latitude: 12.98, longitude: 77.6, note: "" } })]) }) });
    renderApp("/discover");
    await screen.findByRole("link", { name: "Asha" });
    await userEvent.click(screen.getByRole("button", { name: /^map$/ }));
    expect(await screen.findByText(/Demo map: not Google Maps/i)).toBeInTheDocument();
    expect(screen.getByText(/Google Maps isn't configured/i)).toBeInTheDocument();
  });
});
