import { describe, it, expect, vi } from "vitest";
import { apiFetch, ApiError } from "./api.js";

function stubFetch(response) {
    const fetchMock = vi.fn(async () => (response instanceof Error ? Promise.reject(response) : response));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
}

function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

describe("apiFetch", () => {
    it("GETs /api + path with the login cookie allowed, and returns the parsed JSON", async () => {
        const fetchMock = stubFetch(jsonResponse(200, { status: "ok" }));

        const data = await apiFetch("/health");

        expect(data).toEqual({ status: "ok" });
        expect(fetchMock).toHaveBeenCalledWith("/api/health", { method: "GET", credentials: "same-origin" });
    });

    it("sends a body as JSON", async () => {
        const fetchMock = stubFetch(jsonResponse(200, {}));

        await apiFetch("/auth/login", { method: "POST", body: { email: "a@b.co", password: "pw" } });

        const [, options] = fetchMock.mock.calls[0];
        expect(options.method).toBe("POST");
        expect(options.headers).toEqual({ "Content-Type": "application/json" });
        expect(JSON.parse(options.body)).toEqual({ email: "a@b.co", password: "pw" });
    });

    it("returns null for a reply with no body (204)", async () => {
        stubFetch(new Response(null, { status: 204 }));

        await expect(apiFetch("/auth/logout", { method: "POST" })).resolves.toBeNull();
    });

    it("throws an ApiError carrying the status and the server's JSON", async () => {
        stubFetch(jsonResponse(400, { errors: { email: "Email is required." } }));

        const err = await apiFetch("/auth/login", { method: "POST", body: {} }).catch((e) => e);

        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(400);
        expect(err.data).toEqual({ errors: { email: "Email is required." } });
    });

    it("uses the server's error text as the message", async () => {
        stubFetch(jsonResponse(401, { error: "Wrong email or password." }));

        await expect(apiFetch("/auth/login", { method: "POST", body: {} })).rejects.toThrow("Wrong email or password.");
    });

    it("copes with an error reply that isn't JSON (for example a proxy's error page)", async () => {
        stubFetch(new Response("<html>Bad Gateway</html>", { status: 502 }));

        const err = await apiFetch("/hotspots").catch((e) => e);

        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(502);
        expect(err.data).toBeNull();
    });

    it("throws an ApiError with status 0 when the server can't be reached", async () => {
        stubFetch(new TypeError("Failed to fetch"));

        const err = await apiFetch("/auth/me").catch((e) => e);

        expect(err).toBeInstanceOf(ApiError);
        expect(err.status).toBe(0);
    });
});
