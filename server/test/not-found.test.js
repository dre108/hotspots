import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";

const NOT_FOUND = { error: "Not found." };

function expectJsonNotFound(res) {
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/^application\/json/);
    expect(res.body).toEqual(NOT_FOUND);
}

describe("unknown routes", () => {
    it.each([
        ["an unknown path", "/nope"],
        ["a typo of a real path", "/spot/1"],
        ["an unknown path inside a router", "/spots/1/nonsense"],
        ["an unknown path under reviews", "/spots/1/reviews/2/extra"],
        ["the removed demo route", "/hello/dre"],
    ])("answers %s with a 404 JSON error, not an HTML page", async (_, path) => {
        expectJsonNotFound(await request(app).get(path));
    });

    it("answers a method a real path doesn't have with the same 404", async () => {
        expectJsonNotFound(await request(app).delete("/spots"));
    });

    it("answers a POST with a body to an unknown path with the same 404", async () => {
        expectJsonNotFound(await request(app).post("/nope").send({ any: "thing" }));
    });

    it("leaves malformed JSON to the error handler's 400, even on an unknown path", async () => {
        const res = await request(app).post("/nope").set("Content-Type", "application/json").send("{ not json");

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ error: "Request body must be valid JSON." });
    });
});

describe("real routes keep their own answers", () => {
    it("still serves /health", async () => {
        const res = await request(app).get("/health");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ status: "ok" });
    });

    it("keeps a route's own 400 and 404 messages", async () => {
        const badId = await request(app).get("/spots/abc");
        const missing = await request(app).get("/spots/2147483647");

        expect(badId.status).toBe(400);
        expect(badId.body).toEqual({ error: "Spot id must be a positive whole number." });
        expect(missing.status).toBe(404);
        expect(missing.body).toEqual({ error: "Spot not found." });
    });
});
