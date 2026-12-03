import { afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { createToken } from "../src/auth/tokens.js";

// These tests write to the dev database, so every row they create uses
// this email domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@reviews-write.test";

let amy;
let ben;
let spot;
let otherSpot;
let amyToken;
let benToken;

async function cleanUp() {
    const ours = { email: { endsWith: TEST_DOMAIN } };
    await prisma.review.deleteMany({ where: { user: ours } });
    await prisma.spot.deleteMany({ where: { createdBy: ours } });
    await prisma.user.deleteMany({ where: ours });
}

async function makeUser(name) {
    return prisma.user.create({
        data: { email: `${name}${TEST_DOMAIN}`, username: `${name}_review_write`, passwordHash: "not-a-real-hash" },
    });
}

beforeEach(async () => {
    await cleanUp();
    amy = await makeUser("amy");
    ben = await makeUser("ben");
    spot = await prisma.spot.create({
        data: { name: "Test Tacos", category: "Restaurant", address: "30 Test St", createdById: amy.id },
    });
    otherSpot = await prisma.spot.create({
        data: { name: "Test Park", category: "Park", address: "31 Test St", createdById: amy.id },
    });
    amyToken = await createToken(amy);
    benToken = await createToken(ben);
});

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

function postReview(spotId, body, token = amyToken) {
    const req = request(app).post(`/spots/${spotId}/reviews`);
    return (token ? req.set("Authorization", `Bearer ${token}`) : req).send(body);
}

function putReview(spotId, reviewId, body, token = amyToken) {
    const req = request(app).put(`/spots/${spotId}/reviews/${reviewId}`);
    return (token ? req.set("Authorization", `Bearer ${token}`) : req).send(body);
}

function countOurReviews() {
    return prisma.review.count({ where: { user: { email: { endsWith: TEST_DOMAIN } } } });
}

async function amysReview() {
    return prisma.review.create({ data: { rating: 4, comment: "Good", userId: amy.id, spotId: spot.id } });
}

describe("POST /spots/:spotId/reviews", () => {
    it("saves the review for the signed-in user", async () => {
        const res = await postReview(spot.id, { rating: 5, comment: " Best tacos " });

        expect(res.status).toBe(201);
        expect(res.body).toMatchObject({ rating: 5, comment: "Best tacos", user: { id: amy.id, username: "amy_review_write" } });
        // Same shape as GET: the reviewer is only id and username.
        expect(Object.keys(res.body.user).sort()).toEqual(["id", "username"]);

        const saved = await prisma.review.findUnique({ where: { id: res.body.id } });
        expect(saved).toMatchObject({ userId: amy.id, spotId: spot.id, rating: 5, comment: "Best tacos" });
    });

    it("ignores a userId or spotId in the body: they come from the token and the URL", async () => {
        const res = await postReview(spot.id, { rating: 3, userId: ben.id, spotId: otherSpot.id });

        expect(res.status).toBe(201);
        const saved = await prisma.review.findUnique({ where: { id: res.body.id } });
        expect(saved).toMatchObject({ userId: amy.id, spotId: spot.id });
    });

    it("refuses a second review of the same spot with 409, and keeps the first", async () => {
        await postReview(spot.id, { rating: 4, comment: "First" });

        const res = await postReview(spot.id, { rating: 1, comment: "Second" });

        expect(res.status).toBe(409);
        expect(res.body).toEqual({ error: "You've already reviewed this spot." });
        const saved = await prisma.review.findMany({ where: { userId: amy.id } });
        expect(saved).toHaveLength(1);
        expect(saved[0].comment).toBe("First");
    });

    it("lets the same user review a different spot, and another user review the same spot", async () => {
        expect((await postReview(spot.id, { rating: 4 })).status).toBe(201);
        expect((await postReview(otherSpot.id, { rating: 2 })).status).toBe(201);
        expect((await postReview(spot.id, { rating: 3 }, benToken)).status).toBe(201);
    });

    it("refuses a request without a token and saves nothing", async () => {
        const res = await postReview(spot.id, { rating: 5 }, null);

        expect(res.status).toBe(401);
        expect(await countOurReviews()).toBe(0);
    });

    it("returns 400 for a bad rating, and saves nothing", async () => {
        const res = await postReview(spot.id, { rating: 7 });

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ errors: { rating: "Rating must be a whole number from 1 to 5." } });
        expect(await countOurReviews()).toBe(0);
    });

    it("returns 400 when no body is sent at all", async () => {
        const res = await request(app).post(`/spots/${spot.id}/reviews`).set("Authorization", `Bearer ${amyToken}`);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({ errors: { rating: "Rating is required." } });
    });

    it("returns 400 for a bad spot id and 404 for a spot that doesn't exist", async () => {
        const bad = await postReview("abc", { rating: 5 });
        expect(bad.status).toBe(400);

        const missing = await postReview(2147483647, { rating: 5 });
        expect(missing.status).toBe(404);
        expect(missing.body).toEqual({ error: "Spot not found." });
        expect(await countOurReviews()).toBe(0);
    });

    it("shows the new review in GET /spots/:spotId/reviews", async () => {
        const created = (await postReview(spot.id, { rating: 5, comment: "Listed" })).body;

        const list = await request(app).get(`/spots/${spot.id}/reviews`);

        expect(list.body).toContainEqual(created);
    });
});

describe("PUT /spots/:spotId/reviews/:reviewId", () => {
    it("lets the author replace their review", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 2, comment: " Went downhill " });

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ id: review.id, rating: 2, comment: "Went downhill", user: { id: amy.id } });
        const saved = await prisma.review.findUnique({ where: { id: review.id } });
        expect(saved).toMatchObject({ rating: 2, comment: "Went downhill" });
        expect(saved.updatedAt.getTime()).toBeGreaterThan(review.updatedAt.getTime());
    });

    it("clears the comment when the edit leaves it out (the whole review is replaced)", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 5 });

        expect(res.status).toBe(200);
        expect((await prisma.review.findUnique({ where: { id: review.id } })).comment).toBeNull();
    });

    it("refuses another user with 403 and leaves the review unchanged", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 1, comment: "Hacked" }, benToken);

        expect(res.status).toBe(403);
        expect(res.body).toEqual({ error: "You can only edit your own review." });
        const saved = await prisma.review.findUnique({ where: { id: review.id } });
        expect(saved).toMatchObject({ rating: 4, comment: "Good", userId: amy.id });
    });

    it("refuses another user even when their edit is invalid (403 before 400)", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 99 }, benToken);

        expect(res.status).toBe(403);
    });

    it("ignores a userId in the body, so the author can't hand the review to someone else", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 3, userId: ben.id });

        expect(res.status).toBe(200);
        expect((await prisma.review.findUnique({ where: { id: review.id } })).userId).toBe(amy.id);
    });

    it("refuses a request without a token and leaves the review unchanged", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 1 }, null);

        expect(res.status).toBe(401);
        expect((await prisma.review.findUnique({ where: { id: review.id } })).rating).toBe(4);
    });

    it("returns 404 for a review that doesn't exist", async () => {
        const res = await putReview(spot.id, 2147483647, { rating: 3 });

        expect(res.status).toBe(404);
        expect(res.body).toEqual({ error: "Review not found." });
    });

    it("returns 404 when the review belongs to a different spot than the URL says", async () => {
        const review = await amysReview();

        const res = await putReview(otherSpot.id, review.id, { rating: 1 });

        expect(res.status).toBe(404);
        expect((await prisma.review.findUnique({ where: { id: review.id } })).rating).toBe(4);
    });

    it.each([
        ["spot", "abc", 1],
        ["review", 1, "abc"],
    ])("returns 400 for a bad %s id", async (_, spotId, reviewId) => {
        const res = await putReview(spotId, reviewId, { rating: 3 });

        expect(res.status).toBe(400);
    });

    it("returns 400 for an invalid edit by the author, and leaves the review unchanged", async () => {
        const review = await amysReview();

        const res = await putReview(spot.id, review.id, { rating: 0 });

        expect(res.status).toBe(400);
        expect((await prisma.review.findUnique({ where: { id: review.id } })).rating).toBe(4);
    });
});
