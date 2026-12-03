import { afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { createToken } from "../src/auth/tokens.js";

// These tests write to the dev database, so every row they create uses
// this email domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@spots-hotspot.test";

async function cleanUp() {
    const users = await prisma.user.findMany({ where: { email: { endsWith: TEST_DOMAIN } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await prisma.review.deleteMany({ where: { userId: { in: ids } } });
    await prisma.spot.deleteMany({ where: { createdById: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

// One review per person per spot, so a spot with 6 reviews needs 6 users.
async function makeUsers(n) {
    const users = [];
    for (let i = 0; i < n; i++) {
        users.push(
            await prisma.user.create({
                data: { email: `u${i}${TEST_DOMAIN}`, username: `spots_hot_${i}`, passwordHash: "not-a-real-hash" },
            }),
        );
    }
    return users;
}

function makeSpot(user, name) {
    return prisma.spot.create({ data: { name, category: "Restaurant", address: "1 Test St", createdById: user.id } });
}

async function review(spot, users, ratings) {
    for (let i = 0; i < ratings.length; i++) {
        await prisma.review.create({ data: { userId: users[i].id, spotId: spot.id, rating: ratings[i] } });
    }
}

// The spot as GET /spots lists it (other test files may add spots at the same time).
async function fromList(spot) {
    const res = await request(app).get("/spots");
    expect(res.status).toBe(200);
    return res.body.find((s) => s.id === spot.id);
}

async function fromDetail(spot) {
    const res = await request(app).get(`/spots/${spot.id}`);
    expect(res.status).toBe(200);
    return res.body;
}

beforeEach(cleanUp);

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

describe("hotspot status on spot responses", () => {
    it("marks a spot exactly on the line (5 reviews, average 4.0) in the list and the detail", async () => {
        const users = await makeUsers(5);
        const spot = await makeSpot(users[0], "On The Line");
        await review(spot, users, [4, 4, 4, 4, 4]);

        const expected = { reviewCount: 5, averageRating: 4, isHotspot: true };
        expect(await fromList(spot)).toMatchObject(expected);
        expect(await fromDetail(spot)).toMatchObject(expected);
    });

    it("doesn't mark a spot with only 4 reviews, even perfect ones", async () => {
        const users = await makeUsers(4);
        const spot = await makeSpot(users[0], "Too New");
        await review(spot, users, [5, 5, 5, 5]);

        expect(await fromList(spot)).toMatchObject({ reviewCount: 4, isHotspot: false });
        expect(await fromDetail(spot)).toMatchObject({ reviewCount: 4, isHotspot: false });
    });

    it("drops a spot when a low review pulls its average under 4.0", async () => {
        const users = await makeUsers(6);
        const spot = await makeSpot(users[0], "Slipping");
        await review(spot, users.slice(0, 5), [4, 4, 4, 4, 4]);
        expect((await fromDetail(spot)).isHotspot).toBe(true);

        await prisma.review.create({ data: { userId: users[5].id, spotId: spot.id, rating: 1 } });

        expect(await fromDetail(spot)).toMatchObject({ reviewCount: 6, averageRating: 3.5, isHotspot: false });
        expect((await fromList(spot)).isHotspot).toBe(false);
    });

    it("gives a spot with no reviews the full shape: 0 reviews, no average, not a hotspot", async () => {
        const [user] = await makeUsers(1);
        const spot = await makeSpot(user, "Brand New");

        const expected = { reviewCount: 0, averageRating: null, isHotspot: false };
        expect(await fromList(spot)).toMatchObject(expected);
        expect(await fromDetail(spot)).toMatchObject(expected);
    });

    it("returns the rating fields from POST /spots, matching GET /spots/:id", async () => {
        const [user] = await makeUsers(1);
        const token = await createToken(user);

        const created = await request(app)
            .post("/spots")
            .set("Authorization", `Bearer ${token}`)
            .send({ name: "Fresh Spot", category: "Bar", address: "2 Test St" });

        expect(created.status).toBe(201);
        expect(created.body).toMatchObject({ reviewCount: 0, averageRating: null, isHotspot: false });
        expect(await fromDetail(created.body)).toEqual(created.body);
    });

    it("never shows the ranking score on any of the three routes", async () => {
        const users = await makeUsers(5);
        const token = await createToken(users[0]);
        const spot = await makeSpot(users[0], "Scored");
        await review(spot, users, [5, 5, 5, 5, 5]);

        const created = await request(app)
            .post("/spots")
            .set("Authorization", `Bearer ${token}`)
            .send({ name: "Also Scored", category: "Bar", address: "3 Test St" });

        for (const body of [await fromList(spot), await fromDetail(spot), created.body]) {
            expect(body).toHaveProperty("isHotspot");
            expect(body).not.toHaveProperty("score");
        }
    });
});
