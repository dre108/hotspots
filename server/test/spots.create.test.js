import { afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { createToken } from "../src/auth/tokens.js";

// These tests write to the dev database, so every row they create uses
// this email domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@spots-create.test";
const NEW_SPOT = { name: "Joe's Pizza", category: "Restaurant", address: "1 Main St, Chicago" };

let user;
let otherUser;
let token;

async function cleanUp() {
    await prisma.spot.deleteMany({ where: { createdBy: { email: { endsWith: TEST_DOMAIN } } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_DOMAIN } } });
}

beforeEach(async () => {
    await cleanUp();
    user = await prisma.user.create({
        data: { email: `maker${TEST_DOMAIN}`, username: "spot_maker", passwordHash: "not-a-real-hash" },
    });
    otherUser = await prisma.user.create({
        data: { email: `other${TEST_DOMAIN}`, username: "spot_other", passwordHash: "not-a-real-hash" },
    });
    token = await createToken(user);
});

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

function postSpot(body, authToken = token) {
    const req = request(app).post("/spots");
    return (authToken ? req.set("Authorization", `Bearer ${authToken}`) : req).send(body);
}

function countMySpots() {
    return prisma.spot.count({ where: { createdBy: { email: { endsWith: TEST_DOMAIN } } } });
}

describe("POST /spots", () => {
    it("creates the spot for the signed-in user and says where it lives", async () => {
        const res = await postSpot(NEW_SPOT);

        expect(res.status).toBe(201);
        expect(res.headers.location).toBe(`/spots/${res.body.id}`);
        expect(res.body).toMatchObject({
            ...NEW_SPOT,
            latitude: null,
            longitude: null,
            googlePlaceId: null,
            createdBy: { id: user.id, username: "spot_maker" },
        });
        // Same shape as GET: the creator never includes an email or hash.
        expect(Object.keys(res.body.createdBy).sort()).toEqual(["id", "username"]);

        const saved = await prisma.spot.findUnique({ where: { id: res.body.id } });
        expect(saved.createdById).toBe(user.id);
    });

    it("saves trimmed values", async () => {
        const res = await postSpot({ name: "  Joe's Pizza ", category: "Restaurant", address: " 1 Main St, Chicago " });

        expect(res.status).toBe(201);
        const saved = await prisma.spot.findUnique({ where: { id: res.body.id } });
        expect(saved).toMatchObject(NEW_SPOT);
    });

    it("ignores a createdById in the body: the creator comes from the token", async () => {
        const res = await postSpot({ ...NEW_SPOT, createdById: otherUser.id });

        expect(res.status).toBe(201);
        expect(res.body.createdBy.id).toBe(user.id);
        const saved = await prisma.spot.findUnique({ where: { id: res.body.id } });
        expect(saved.createdById).toBe(user.id);
    });

    it("ignores coordinates sent without a place id (only a picked place has them)", async () => {
        const res = await postSpot({ ...NEW_SPOT, latitude: 41.88, longitude: -87.63 });

        expect(res.status).toBe(201);
        const saved = await prisma.spot.findUnique({ where: { id: res.body.id } });
        expect(saved).toMatchObject({ latitude: null, longitude: null, googlePlaceId: null });
    });

    it("saves a place picked from search with its place id and coordinates", async () => {
        const res = await postSpot({ ...NEW_SPOT, googlePlaceId: " ChIJ-create-1 ", latitude: 41.88, longitude: -87.63 });

        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({ googlePlaceId: "ChIJ-create-1", latitude: 41.88, longitude: -87.63 });
        const saved = await prisma.spot.findUnique({ where: { id: res.body.id } });
        expect(saved).toMatchObject({ googlePlaceId: "ChIJ-create-1", latitude: 41.88, longitude: -87.63 });
    });

    it("refuses the same place twice with 409 and the existing spot's id", async () => {
        const first = await postSpot({ ...NEW_SPOT, googlePlaceId: "ChIJ-create-dup", latitude: 1, longitude: 2 });
        const second = await postSpot(
            { ...NEW_SPOT, name: "Joe's again", googlePlaceId: "ChIJ-create-dup", latitude: 1, longitude: 2 },
            await createToken(otherUser),
        );

        expect(second.status).toBe(409);
        expect(second.body).toEqual({ error: "This place is already on Hotspots.", spotId: first.body.id });
        expect(await countMySpots()).toBe(1);
    });

    it("still allows any number of typed-in spots (no place id) with the same name and address", async () => {
        expect((await postSpot(NEW_SPOT)).status).toBe(201);
        expect((await postSpot(NEW_SPOT)).status).toBe(201);
        expect(await countMySpots()).toBe(2);
    });

    it("returns 400 for bad place fields, and saves nothing", async () => {
        const res = await postSpot({ ...NEW_SPOT, googlePlaceId: "ChIJ-create-bad", latitude: 91, longitude: -87.63 });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ errors: { latitude: "Latitude must be a number from -90 to 90." } });
        expect(await countMySpots()).toBe(0);
    });

    it("refuses a request without a token and saves nothing", async () => {
        const res = await postSpot(NEW_SPOT, null);

        expect(res.status).toBe(401);
        expect(res.body).toEqual({ error: "Sign in required." });
        expect(await countMySpots()).toBe(0);
    });

    it("refuses a bad token and saves nothing", async () => {
        const res = await postSpot(NEW_SPOT, `${token}x`);

        expect(res.status).toBe(401);
        expect(await countMySpots()).toBe(0);
    });

    it("returns 400 naming every missing field, and saves nothing", async () => {
        const res = await postSpot({});

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
            errors: {
                name: "Name is required.",
                category: "Category is required.",
                address: "Address is required.",
            },
        });
        expect(await countMySpots()).toBe(0);
    });

    it("returns 400 for an unknown category, and saves nothing", async () => {
        const res = await postSpot({ ...NEW_SPOT, category: "cafe" });

        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors)).toEqual(["category"]);
        expect(await countMySpots()).toBe(0);
    });

    it("returns 400 when no body is sent at all", async () => {
        const res = await request(app).post("/spots").set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors).sort()).toEqual(["address", "category", "name"]);
    });

    it("shows the new spot in GET /spots and GET /spots/:id", async () => {
        const created = (await postSpot(NEW_SPOT)).body;

        const list = await request(app).get("/spots");
        expect(list.body.map((spot) => spot.id)).toContain(created.id);

        const one = await request(app).get(`/spots/${created.id}`);
        expect(one.status).toBe(200);
        expect(one.body).toEqual(created);
    });
});
