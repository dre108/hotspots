import { afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { prisma } from "../src/db.js";
import { createToken } from "../src/auth/tokens.js";

// A spot's whole hotspot life, driven only through the real API: create it,
// review it, edit a review. No rows are written straight to the database
// except the users, so this proves the status is recalculated on every change.
//
// These tests write to the dev database, so every row they create uses
// this email domain and gets deleted before each test and at the end.
const TEST_DOMAIN = "@hotspot-lifecycle.test";
const SPOT_NAME = "Lifecycle Tacos";

let reviewers; // [{ user, token }] - one review per person per spot, so 5 people
let spotId;

async function cleanUp() {
    const ours = { email: { endsWith: TEST_DOMAIN } };
    await prisma.review.deleteMany({ where: { user: ours } });
    await prisma.spot.deleteMany({ where: { createdBy: ours } });
    await prisma.user.deleteMany({ where: ours });
}

function as(token, req) {
    return req.set("Authorization", `Bearer ${token}`);
}

async function postReview(reviewer, rating) {
    const res = await as(reviewer.token, request(app).post(`/spots/${spotId}/reviews`)).send({ rating });
    expect(res.status).toBe(201);
    return res.body;
}

async function editReview(reviewer, reviewId, rating) {
    const res = await as(reviewer.token, request(app).put(`/spots/${spotId}/reviews/${reviewId}`)).send({ rating });
    expect(res.status).toBe(200);
    return res.body;
}

// What a visitor would see: the spot page and the top hotspots list.
async function status() {
    const detail = await request(app).get(`/spots/${spotId}`);
    const top = await request(app).get(`/hotspots?search=${encodeURIComponent(SPOT_NAME)}&limit=50`);
    expect(detail.status).toBe(200);
    expect(top.status).toBe(200);
    return {
        reviewCount: detail.body.reviewCount,
        averageRating: detail.body.averageRating,
        isHotspot: detail.body.isHotspot,
        onTopList: top.body.some((spot) => spot.id === spotId),
    };
}

beforeEach(async () => {
    await cleanUp();
    reviewers = [];
    for (let i = 0; i < 5; i++) {
        const user = await prisma.user.create({
            data: { email: `r${i}${TEST_DOMAIN}`, username: `lifecycle_${i}`, passwordHash: "not-a-real-hash" },
        });
        reviewers.push({ user, token: await createToken(user) });
    }

    const created = await as(reviewers[0].token, request(app).post("/spots")).send({
        name: SPOT_NAME,
        category: "Restaurant",
        address: "40 Test St",
    });
    expect(created.status).toBe(201);
    spotId = created.body.id;
});

afterAll(async () => {
    await cleanUp();
    await prisma.$disconnect();
});

describe("a spot's hotspot status through the API", () => {
    it("becomes a hotspot when the 5th review is posted", async () => {
        for (const reviewer of reviewers.slice(0, 4)) await postReview(reviewer, 4);
        expect(await status()).toEqual({ reviewCount: 4, averageRating: 4, isHotspot: false, onTopList: false });

        await postReview(reviewers[4], 4);

        expect(await status()).toEqual({ reviewCount: 5, averageRating: 4, isHotspot: true, onTopList: true });
    });

    it("loses its status when a reviewer edits 4 down to 3, though the count stays 5", async () => {
        const reviews = [];
        for (const reviewer of reviewers) reviews.push(await postReview(reviewer, 4));
        expect((await status()).isHotspot).toBe(true);

        await editReview(reviewers[2], reviews[2].id, 3);

        expect(await status()).toEqual({ reviewCount: 5, averageRating: 3.8, isHotspot: false, onTopList: false });
    });

    it("gets its status back when that review is edited back up", async () => {
        const reviews = [];
        for (const reviewer of reviewers) reviews.push(await postReview(reviewer, 4));
        await editReview(reviewers[2], reviews[2].id, 3);
        expect((await status()).isHotspot).toBe(false);

        await editReview(reviewers[2], reviews[2].id, 5);

        expect(await status()).toEqual({ reviewCount: 5, averageRating: 4.2, isHotspot: true, onTopList: true });
    });
});
