import { afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";

// These tests write to the dev database, so every row they create uses
// this email domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@spots-search.test";

async function cleanUp() {
    const users = await prisma.user.findMany({ where: { email: { endsWith: TEST_DOMAIN } }, select: { id: true } });
    const ids = users.map((u) => u.id);
    await prisma.review.deleteMany({ where: { userId: { in: ids } } });
    await prisma.spot.deleteMany({ where: { createdById: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

async function makeUsers(n) {
    const users = [];
    for (let i = 0; i < n; i++) {
        users.push(
            await prisma.user.create({
                data: { email: `u${i}${TEST_DOMAIN}`, username: `spots_search_${i}`, passwordHash: "not-a-real-hash" },
            }),
        );
    }
    return users;
}

function makeSpot(user, name, category = "Restaurant") {
    return prisma.spot.create({ data: { name, category, address: "1 Test St", createdById: user.id } });
}

async function review(spot, users, ratings) {
    for (let i = 0; i < ratings.length; i++) {
        await prisma.review.create({ data: { userId: users[i].id, spotId: spot.id, rating: ratings[i] } });
    }
}

// Other test files may add spots at the same time, so look only at ours.
function ours(res, users) {
    const mine = new Set(users.map((u) => u.id));
    return res.body.filter((s) => mine.has(s.createdBy.id));
}

beforeEach(cleanUp);

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

describe("GET /spots search and ranking", () => {
    it("ranks by weighted rating: three good reviews beat one perfect review", async () => {
        const users = await makeUsers(3);
        const lone = await makeSpot(users[0], "Lone Five");
        const steady = await makeSpot(users[0], "Steady Four");
        const none = await makeSpot(users[0], "No Reviews");
        const bad = await makeSpot(users[0], "Low Rated");
        await review(lone, users, [5]); // score 20/6 = 3.33
        await review(steady, users, [5, 4, 4]); // score 28/8 = 3.5
        await review(bad, users, [1, 1]); // score 17/7 = 2.43, below an unreviewed spot (3)

        const res = await request(app).get("/spots");

        expect(res.status).toBe(200);
        expect(ours(res, users).map((s) => s.name)).toEqual(["Steady Four", "Lone Five", "No Reviews", "Low Rated"]);
    });

    it("adds reviewCount and the plain averageRating, and never the score", async () => {
        const users = await makeUsers(2);
        const spot = await makeSpot(users[0], "Averaged");
        const empty = await makeSpot(users[0], "Empty");
        await review(spot, users, [5, 4]);

        const res = await request(app).get("/spots");
        const byName = Object.fromEntries(ours(res, users).map((s) => [s.name, s]));

        expect(byName.Averaged).toMatchObject({ reviewCount: 2, averageRating: 4.5 });
        expect(byName.Empty).toMatchObject({ reviewCount: 0, averageRating: null });
        expect(byName.Averaged).not.toHaveProperty("score");
    });

    it("searches names, ignoring case and outer spaces", async () => {
        const users = await makeUsers(1);
        await makeSpot(users[0], "Joe's Pizza");
        await makeSpot(users[0], "Pizza Palace");
        await makeSpot(users[0], "Taco Town");

        const res = await request(app).get("/spots").query({ search: "  PIZZA " });

        expect(res.status).toBe(200);
        expect(ours(res, users).map((s) => s.name).sort()).toEqual(["Joe's Pizza", "Pizza Palace"]);
    });

    it("treats % and _ in a search as plain characters, not wildcards", async () => {
        const users = await makeUsers(1);
        await makeSpot(users[0], "50% Off Wings");
        await makeSpot(users[0], "Plain Name");
        await makeSpot(users[0], "Under_score Cafe");
        await makeSpot(users[0], "Back\\slash Bar");

        const pct = await request(app).get("/spots").query({ search: "%" });
        const under = await request(app).get("/spots").query({ search: "_" });
        const slash = await request(app).get("/spots").query({ search: "\\" });

        expect(ours(pct, users).map((s) => s.name)).toEqual(["50% Off Wings"]);
        expect(ours(under, users).map((s) => s.name)).toEqual(["Under_score Cafe"]);
        expect(ours(slash, users).map((s) => s.name)).toEqual(["Back\\slash Bar"]);
    });

    it("filters by category, and combines with search", async () => {
        const users = await makeUsers(1);
        await makeSpot(users[0], "Corner Cafe", "Cafe");
        await makeSpot(users[0], "Corner Bar", "Bar");
        await makeSpot(users[0], "Big Park", "Park");

        const cafes = await request(app).get("/spots").query({ category: "Cafe" });
        const both = await request(app).get("/spots").query({ search: "corner", category: "Bar" });

        expect(ours(cafes, users).map((s) => s.name)).toEqual(["Corner Cafe"]);
        expect(ours(both, users).map((s) => s.name)).toEqual(["Corner Bar"]);
    });

    it("treats a blank search or category as no filter", async () => {
        const users = await makeUsers(1);
        await makeSpot(users[0], "Only Spot");

        const res = await request(app).get("/spots?search=%20%20&category=");

        expect(res.status).toBe(200);
        expect(ours(res, users).map((s) => s.name)).toEqual(["Only Spot"]);
    });

    it.each([
        ["/spots?category=cafe", "category"],
        ["/spots?search=a&search=b", "search"],
        [`/spots?search=${"x".repeat(101)}`, "search"],
    ])("returns 400 for %s", async (url, field) => {
        const res = await request(app).get(url);

        expect(res.status).toBe(400);
        expect(Object.keys(res.body.errors)).toEqual([field]);
    });
});
