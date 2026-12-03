import { afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";

// These tests write to the dev database, so every row they create uses
// this email domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@hotspots-routes.test";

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
                data: { email: `u${i}${TEST_DOMAIN}`, username: `hotspots_rt_${i}`, passwordHash: "not-a-real-hash" },
            }),
        );
    }
    return users;
}

async function makeSpot(users, name, ratings, category = "Restaurant") {
    const spot = await prisma.spot.create({
        data: { name, category, address: "1 Test St", createdById: users[0].id },
    });
    await prisma.review.createMany({
        data: ratings.map((rating, i) => ({ userId: users[i].id, spotId: spot.id, rating })),
    });
    return spot;
}

// Other test files may add spots at the same time, so look only at ours.
function ours(res, users) {
    const mine = new Set(users.map((u) => u.id));
    return res.body.filter((s) => mine.has(s.createdBy.id));
}

const FIVE_FOURS = [4, 4, 4, 4, 4];

beforeEach(cleanUp);

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

describe("GET /hotspots", () => {
    it("returns only hotspots", async () => {
        const users = await makeUsers(5);
        await makeSpot(users, "Hot", FIVE_FOURS);
        await makeSpot(users, "Too Few", [5, 5, 5, 5]);
        await makeSpot(users, "Too Low", [4, 4, 4, 4, 3]);
        await makeSpot(users, "Unreviewed", []);

        const res = await request(app).get("/hotspots?limit=50");

        expect(res.status).toBe(200);
        expect(ours(res, users).map((s) => s.name)).toEqual(["Hot"]);
        expect(res.body.every((s) => s.isHotspot === true)).toBe(true);
    });

    it("lists the best first: weighted score, then review count", async () => {
        const users = await makeUsers(6);
        await makeSpot(users, "Good", FIVE_FOURS); // score 35/10 = 3.5
        await makeSpot(users, "Great", [5, 5, 5, 5, 5]); // score 40/10 = 4.0
        await makeSpot(users, "Good, More Reviews", [4, 4, 4, 4, 4, 4]); // score 39/11 = 3.55

        const res = await request(app).get("/hotspots?limit=50");

        expect(ours(res, users).map((s) => s.name)).toEqual(["Great", "Good, More Reviews", "Good"]);
    });

    it("breaks a score tie with the review count, not the newest spot", async () => {
        const users = await makeUsers(15);
        // Both score exactly 4.0: (65 + 15) / (15 + 5) and (25 + 15) / (5 + 5).
        // The 15-review spot is created first, so newest-first alone would put it last.
        const fifteen = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5];
        await makeSpot(users, "Fifteen Reviews", fifteen);
        await makeSpot(users, "Five Perfect", [5, 5, 5, 5, 5]);

        const res = await request(app).get("/hotspots?limit=50");

        expect(ours(res, users).map((s) => s.name)).toEqual(["Fifteen Reviews", "Five Perfect"]);
    });

    it("returns the same shape as GET /spots, without the score", async () => {
        const users = await makeUsers(5);
        const spot = await makeSpot(users, "Shaped", FIVE_FOURS);

        const hot = (await request(app).get("/hotspots?limit=50")).body.find((s) => s.id === spot.id);
        const listed = (await request(app).get("/spots")).body.find((s) => s.id === spot.id);

        expect(hot).toEqual(listed);
        expect(hot).toMatchObject({ reviewCount: 5, averageRating: 4, isHotspot: true });
        expect(hot).not.toHaveProperty("score");
        expect(Object.keys(hot.createdBy).sort()).toEqual(["id", "username"]);
    });

    it("filters by category and by search", async () => {
        const users = await makeUsers(5);
        await makeSpot(users, "Pizza Place", FIVE_FOURS, "Restaurant");
        await makeSpot(users, "Pizza Bar", FIVE_FOURS, "Bar");
        await makeSpot(users, "Taco Stand", FIVE_FOURS, "Restaurant");

        const bars = await request(app).get("/hotspots?category=Bar&limit=50");
        const pizza = await request(app).get("/hotspots?search=pizza&category=Restaurant&limit=50");

        expect(ours(bars, users).map((s) => s.name)).toEqual(["Pizza Bar"]);
        expect(ours(pizza, users).map((s) => s.name)).toEqual(["Pizza Place"]);
    });

    it("returns 10 by default and honours a smaller limit", async () => {
        const users = await makeUsers(5);
        for (let i = 0; i < 11; i++) await makeSpot(users, `Hot ${i}`, FIVE_FOURS);

        const byDefault = await request(app).get("/hotspots");
        const two = await request(app).get("/hotspots?limit=2");

        expect(byDefault.status).toBe(200);
        expect(byDefault.body).toHaveLength(10);
        expect(two.body).toHaveLength(2);
    });

    it("applies the limit after removing non-hotspots, even ones that rank higher", async () => {
        const users = await makeUsers(5);
        await makeSpot(users, "Zq Almost", [5, 5, 5, 5]); // not a hotspot, but score 35/9 = 3.89
        const hot = await makeSpot(users, "Zq Hot", FIVE_FOURS); // a hotspot, score 3.5

        const res = await request(app).get("/hotspots?search=Zq&limit=1");

        expect(res.body.map((s) => s.id)).toEqual([hot.id]);
    });

    it("drops a spot as soon as a low review pulls it under the line", async () => {
        const users = await makeUsers(6);
        const spot = await makeSpot(users, "Slipping", FIVE_FOURS);
        expect(ours(await request(app).get("/hotspots?limit=50"), users).map((s) => s.id)).toEqual([spot.id]);

        await prisma.review.create({ data: { userId: users[5].id, spotId: spot.id, rating: 1 } });

        expect(ours(await request(app).get("/hotspots?limit=50"), users)).toEqual([]);
    });

    it("returns an empty list, not an error, when nothing qualifies", async () => {
        const users = await makeUsers(1);
        await makeSpot(users, "Lonely", [5]);

        const res = await request(app).get("/hotspots?search=Lonely&limit=50");

        expect(res.status).toBe(200);
        expect(ours(res, users)).toEqual([]);
    });

    it.each(["0", "51", "abc"])("returns 400 for ?limit=%s", async (limit) => {
        const res = await request(app).get(`/hotspots?limit=${limit}`);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ errors: { limit: "Limit must be a whole number from 1 to 50." } });
    });

    it("returns 400 for an unknown category", async () => {
        const res = await request(app).get("/hotspots?category=cafe");

        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors)).toEqual(["category"]);
    });
});
