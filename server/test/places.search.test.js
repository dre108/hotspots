import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { createToken } from "../src/auth/tokens.js";
import { SEARCH_RESULT_LIMIT } from "../src/places/places.client.js";

// No request ever reaches Google: fetch is replaced in every test, and the
// answers copy the shapes in Google's Text Search (New) and Place docs.
const FAKE_KEY = "test-places-key-123";
const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

const JOES = {
    id: "ChIJjoes",
    displayName: { text: "Joe's Pizza", languageCode: "en" },
    formattedAddress: "1 Main St, Chicago, IL 60601, USA",
    location: { latitude: 41.88, longitude: -87.63 },
};
const SALT = {
    id: "ChIJsalt",
    displayName: { text: "Salt & Straw", languageCode: "en" },
    formattedAddress: "838 NW 23rd Ave, Portland, OR 97210, USA",
    location: { latitude: 45.53, longitude: -122.7 },
};

function googleAnswers(status, body) {
    return new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
    });
}

let token;
let fetchMock;
let consoleError;

beforeEach(async () => {
    token = await createToken({ id: 1, username: "places_test" });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GOOGLE_PLACES_API_KEY", FAKE_KEY);
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

function search(q, { auth = true } = {}) {
    const req = request(app).get("/places/search");
    if (q !== undefined) req.query(typeof q === "string" ? { q } : q);
    return auth ? req.set("Authorization", `Bearer ${token}`) : req;
}

// Everything we logged, as one string, to check the key never appears.
function logged() {
    return consoleError.mock.calls.flat().map(String).join("\n");
}

describe("GET /places/search: who and what", () => {
    it("needs a login, and doesn't ask Google without one", async () => {
        const res = await search("pizza", { auth: false });
        expect(res.status).toBe(401);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([
        ["missing", undefined, "Search text is required."],
        ["blank", "   ", "Search text is required."],
        ["one character", "a", "Search text must be 2 to 100 characters."],
        ["101 characters", "p".repeat(101), "Search text must be 2 to 100 characters."],
        ["sent twice (an array)", { q: ["pizza", "tacos"] }, "Search text is required."],
    ])("rejects search text that's %s, without asking Google", async (_, q, message) => {
        const res = await search(q);
        expect(res.status).toBe(400);
        expect(res.body).toEqual({ errors: { q: message } });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("accepts 2 and 100 characters, counted as people see them", async () => {
        fetchMock.mockImplementation(async () => googleAnswers(200, { places: [] }));
        expect((await search("ab")).status).toBe(200);
        // 100 emoji: 200 UTF-16 units, but 100 characters.
        expect((await search("🍕".repeat(100))).status).toBe(200);
    });
});

describe("GET /places/search: asking Google", () => {
    it("sends a POST with the key and field mask in headers, never in the URL", async () => {
        fetchMock.mockResolvedValue(googleAnswers(200, { places: [] }));
        await search("  pizza near downtown Chicago  ");

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe(SEARCH_URL);
        expect(init.method).toBe("POST");
        expect(init.headers["X-Goog-Api-Key"]).toBe(FAKE_KEY);
        expect(init.headers["X-Goog-FieldMask"]).toBe(
            "places.id,places.displayName,places.formattedAddress,places.location",
        );
        expect(init.headers["Content-Type"]).toBe("application/json");
        // Trimmed text, and at most 5 results.
        expect(JSON.parse(init.body)).toEqual({ textQuery: "pizza near downtown Chicago", pageSize: 5 });
        expect(SEARCH_RESULT_LIMIT).toBe(5);
        expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it("returns each place in our Spot shape", async () => {
        fetchMock.mockResolvedValue(googleAnswers(200, { places: [JOES, SALT] }));
        const res = await search("pizza");

        expect(res.status).toBe(200);
        expect(res.body).toEqual([
            {
                googlePlaceId: "ChIJjoes",
                name: "Joe's Pizza",
                address: "1 Main St, Chicago, IL 60601, USA",
                latitude: 41.88,
                longitude: -87.63,
            },
            {
                googlePlaceId: "ChIJsalt",
                name: "Salt & Straw",
                address: "838 NW 23rd Ave, Portland, OR 97210, USA",
                latitude: 45.53,
                longitude: -122.7,
            },
        ]);
        expect(JSON.stringify(res.body)).not.toContain(FAKE_KEY);
    });

    it.each([
        ["an empty list", { places: [] }],
        ["no list at all", {}],
    ])("returns [] when Google sends %s", async (_, body) => {
        fetchMock.mockResolvedValue(googleAnswers(200, body));
        const res = await search("zzzz no such place");
        expect(res.status).toBe(200);
        expect(res.body).toEqual([]);
    });

    it("uses null coordinates and empty text when a place leaves fields out", async () => {
        fetchMock.mockResolvedValue(googleAnswers(200, { places: [{ id: "ChIJbare" }] }));
        const res = await search("bare");
        expect(res.body).toEqual([{ googlePlaceId: "ChIJbare", name: "", address: "", latitude: null, longitude: null }]);
    });
});

describe("GET /places/search: when it can't work", () => {
    it.each([
        ["missing", undefined],
        ["empty", ""],
        ["only spaces", "   "],
    ])("answers 503 without asking Google when the key is %s", async (_, value) => {
        if (value === undefined) delete process.env.GOOGLE_PLACES_API_KEY;
        else vi.stubEnv("GOOGLE_PLACES_API_KEY", value);

        const res = await search("pizza");
        expect(res.status).toBe(503);
        expect(res.body).toEqual({ error: "Place search isn't set up yet." });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    const UNAVAILABLE = { error: "Place search isn't available right now. Try again in a moment." };

    it("answers 502 when Google rejects the request, logging the status but never the key", async () => {
        fetchMock.mockResolvedValue(
            googleAnswers(403, {
                error: { code: 403, message: `Key ${FAKE_KEY} is not allowed.`, status: "PERMISSION_DENIED" },
            }),
        );
        const res = await search("pizza");

        expect(res.status).toBe(502);
        expect(res.body).toEqual(UNAVAILABLE);
        expect(logged()).toContain("403 (PERMISSION_DENIED)");
        expect(logged()).not.toContain(FAKE_KEY);
        expect(JSON.stringify(res.body)).not.toContain(FAKE_KEY);
    });

    it("answers 502 when Google's error has no JSON body", async () => {
        fetchMock.mockResolvedValue(googleAnswers(500, "<html>oops</html>"));
        const res = await search("pizza");
        expect(res.status).toBe(502);
        expect(logged()).toContain("500 (no error body)");
    });

    it("answers 502 when Google can't be reached", async () => {
        fetchMock.mockRejectedValue(new TypeError("fetch failed"));
        const res = await search("pizza");
        expect(res.status).toBe(502);
        expect(res.body).toEqual(UNAVAILABLE);
        expect(logged()).toContain("Couldn't reach Google Places (TypeError)");
    });

    it("answers 502 when Google is too slow (the timeout fires)", async () => {
        fetchMock.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));
        const res = await search("pizza");
        expect(res.status).toBe(502);
        expect(logged()).toContain("Couldn't reach Google Places (TimeoutError)");
    });

    it("answers 502 when Google's 200 isn't JSON", async () => {
        fetchMock.mockResolvedValue(googleAnswers(200, "not json"));
        const res = await search("pizza");
        expect(res.status).toBe(502);
        expect(logged()).toContain("isn't JSON");
    });
});
