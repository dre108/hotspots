import { afterAll, afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import request from "supertest";
import { hash } from "@node-rs/argon2";
import { decodeJwt } from "jose";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { createToken } from "../src/auth/tokens.js";

// These tests write to the dev database, so the account uses this email
// domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@cookie.test";
const EMAIL = `dre${TEST_DOMAIN}`;
const PASSWORD = "correct horse battery";
const SIGN_IN_REQUIRED = { error: "Sign in required." };

let user;

async function cleanUp() {
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_DOMAIN } } });
}

beforeEach(async () => {
    await cleanUp();
    user = await prisma.user.create({
        data: { email: EMAIL, username: "cookie_test", passwordHash: await hash(PASSWORD) },
    });
});

afterEach(() => {
    vi.unstubAllEnvs();
});

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

// "hotspots_token=abc; Max-Age=3600; Path=/; HttpOnly" →
// { name: "hotspots_token", value: "abc", attributes: { "max-age": "3600", path: "/", httponly: true } }
function parseSetCookie(res) {
    const headers = res.headers["set-cookie"] ?? [];
    expect(headers).toHaveLength(1);
    const [pair, ...parts] = headers[0].split(";").map((part) => part.trim());
    const [name, value] = pair.split("=");
    const attributes = {};
    for (const part of parts) {
        const [key, ...rest] = part.split("=");
        attributes[key.toLowerCase()] = rest.length > 0 ? rest.join("=") : true;
    }
    return { name, value, attributes };
}

// An agent keeps cookies between requests, the way a browser does.
async function loggedInAgent() {
    const agent = request.agent(app);
    const res = await agent.post("/auth/login").send({ email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(200);
    return agent;
}

describe("POST /auth/login cookie", () => {
    it("sets the token in an HttpOnly, SameSite=Strict cookie that lasts as long as the token", async () => {
        const res = await request(app).post("/auth/login").send({ email: EMAIL, password: PASSWORD });

        const cookie = parseSetCookie(res);
        expect(cookie.name).toBe("hotspots_token");
        expect(cookie.value).toBe(res.body.token);
        expect(cookie.attributes.httponly).toBe(true);
        expect(cookie.attributes.samesite).toBe("Strict");
        expect(cookie.attributes.path).toBe("/");
        expect(cookie.attributes["max-age"]).toBe("3600");

        const { iat, exp } = decodeJwt(cookie.value);
        expect(exp - iat).toBe(3600);
    });

    it("leaves Secure off outside production, so it works on http://localhost", async () => {
        const res = await request(app).post("/auth/login").send({ email: EMAIL, password: PASSWORD });

        expect(parseSetCookie(res).attributes).not.toHaveProperty("secure");
    });

    it("marks the cookie Secure in production", async () => {
        vi.stubEnv("NODE_ENV", "production");

        const res = await request(app).post("/auth/login").send({ email: EMAIL, password: PASSWORD });

        expect(parseSetCookie(res).attributes.secure).toBe(true);
    });

    it.each([
        ["a wrong password", { email: EMAIL, password: "not the right password" }],
        ["an invalid body", {}],
    ])("sets no cookie for %s", async (_, body) => {
        const res = await request(app).post("/auth/login").send(body);

        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(res.headers["set-cookie"]).toBeUndefined();
    });
});

describe("GET /auth/me", () => {
    it("returns the logged-in user from the cookie, without the password hash", async () => {
        const agent = await loggedInAgent();

        const res = await agent.get("/auth/me");

        expect(res.status).toBe(200);
        expect(res.body).toEqual({
            id: user.id,
            email: EMAIL,
            username: "cookie_test",
            createdAt: user.createdAt.toISOString(),
        });
    });

    it("also accepts a Bearer header", async () => {
        const res = await request(app)
            .get("/auth/me")
            .set("Authorization", `Bearer ${await createToken(user)}`);

        expect(res.status).toBe(200);
        expect(res.body.id).toBe(user.id);
    });

    it.each([
        ["no cookie", undefined],
        ["a garbled cookie", "hotspots_token=not-a-real-token"],
    ])("returns 401 for %s", async (_, cookie) => {
        const req = request(app).get("/auth/me");
        const res = await (cookie === undefined ? req : req.set("Cookie", cookie));

        expect(res.status).toBe(401);
        expect(res.body).toEqual(SIGN_IN_REQUIRED);
    });

    it("returns 401 and clears the cookie when the account no longer exists", async () => {
        const agent = await loggedInAgent();
        await prisma.user.delete({ where: { id: user.id } });

        const res = await agent.get("/auth/me");

        expect(res.status).toBe(401);
        expect(res.body).toEqual(SIGN_IN_REQUIRED);
        const cookie = parseSetCookie(res);
        expect(cookie.name).toBe("hotspots_token");
        expect(new Date(cookie.attributes.expires).getTime()).toBeLessThan(Date.now());
    });
});

describe("POST /auth/logout", () => {
    it("clears the cookie with the same flags it was set with, so /auth/me stops working", async () => {
        const agent = await loggedInAgent();

        const res = await agent.post("/auth/logout");

        expect(res.status).toBe(204);
        const cookie = parseSetCookie(res);
        expect(cookie.name).toBe("hotspots_token");
        expect(cookie.value).toBe("");
        expect(new Date(cookie.attributes.expires).getTime()).toBeLessThan(Date.now());
        expect(cookie.attributes.httponly).toBe(true);
        expect(cookie.attributes.samesite).toBe("Strict");
        expect(cookie.attributes.path).toBe("/");

        expect((await agent.get("/auth/me")).status).toBe(401);
    });

    it("answers 204 even when nobody is logged in", async () => {
        const res = await request(app).post("/auth/logout");

        expect(res.status).toBe(204);
    });
});

describe("protected routes", () => {
    it("accept the login cookie (POST /spots)", async () => {
        const agent = await loggedInAgent();

        const res = await agent.post("/spots").send({ name: "Cookie Cafe", category: "Restaurant", address: "1 Main St, Chicago" });

        expect(res.status).toBe(201);
        await prisma.spot.delete({ where: { id: res.body.id } });
    });
});
