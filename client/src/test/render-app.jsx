import { vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import App from "../App.jsx";
import AuthProvider from "../auth/AuthProvider.jsx";

export const DRE = { id: 1, email: "dre@example.com", username: "dre", createdAt: "2026-12-03T12:00:00.000Z" };

// Replaces fetch with a fake API. handlers maps "METHOD /path" (without the
// /api prefix) to a reply { status, body }, a function that gets the parsed
// request body and returns a reply (or a promise of one), or an Error to
// simulate "can't reach the server". Returns the mock so tests can check calls.
export function fakeApi(handlers) {
    const fetchMock = vi.fn(async (url, options = {}) => {
        const key = `${options.method ?? "GET"} ${url.replace(/^\/api/, "")}`;
        if (!(key in handlers)) {
            throw new Error(`Test didn't expect a request to ${key}`);
        }
        const handler = handlers[key];
        const reply = typeof handler === "function" ? await handler(options.body && JSON.parse(options.body)) : handler;
        if (reply instanceof Error) {
            throw reply;
        }
        const body = reply.body === undefined ? null : JSON.stringify(reply.body);
        return new Response(body, { status: reply.status, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

// The parsed JSON bodies sent to one endpoint, in order.
export function bodiesSentTo(fetchMock, method, path) {
    return fetchMock.mock.calls
        .filter(([url, options = {}]) => url === `/api${path}` && (options.method ?? "GET") === method)
        .map(([, options]) => (options.body ? JSON.parse(options.body) : undefined));
}

// Renders the whole app at a URL, logged in as `user` (or logged out), and
// waits until the header has finished asking the server who's logged in.
export async function renderApp(path, { user = null, handlers = {} } = {}) {
    const fetchMock = fakeApi({
        "GET /auth/me": user ? { status: 200, body: user } : { status: 401, body: { error: "Sign in required." } },
        // Browse (the "/" page) and Top Hotspots fetch their lists as soon as
        // they show; by default both are empty. Tests that care pass their own.
        "GET /spots": { status: 200, body: [] },
        "GET /hotspots": { status: 200, body: [] },
        ...handlers,
    });
    const result = render(
        <MemoryRouter initialEntries={[path]}>
            <AuthProvider>
                <App />
            </AuthProvider>
        </MemoryRouter>,
    );
    if (user) {
        await screen.findByRole("button", { name: "Log out" });
    } else {
        await screen.findByRole("navigation", { name: "Account" });
    }
    return { ...result, fetchMock };
}
