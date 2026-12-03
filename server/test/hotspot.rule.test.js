import { describe, it, expect } from "vitest";
import {
    isHotspot,
    weightedRating,
    HOTSPOT_MIN_REVIEWS,
    HOTSPOT_MIN_AVERAGE,
} from "../src/reviews/reviews.service.js";

// Adds up a list of star ratings, so each test reads as real reviews.
const sumOf = (ratings) => ratings.reduce((total, rating) => total + rating, 0);
const check = (ratings) => isHotspot(sumOf(ratings), ratings.length);

describe("isHotspot", () => {
    it("uses the rule from the plan: 5 reviews and an average of 4.0", () => {
        expect(HOTSPOT_MIN_REVIEWS).toBe(5);
        expect(HOTSPOT_MIN_AVERAGE).toBe(4);
    });

    it("counts a spot exactly on both lines (5 reviews, average 4.0)", () => {
        expect(check([4, 4, 4, 4, 4])).toBe(true);
        expect(check([5, 5, 4, 3, 3])).toBe(true);
    });

    it("counts a spot well above both lines", () => {
        expect(check([5, 5, 5, 5, 5, 5, 5, 5])).toBe(true);
    });

    it("rejects a spot with too few reviews, even perfect ones", () => {
        expect(check([5, 5, 5, 5])).toBe(false);
    });

    it("rejects a spot with no reviews", () => {
        expect(isHotspot(0, 0)).toBe(false);
    });

    it("rejects a spot one star short of a 4.0 average", () => {
        // 19 stars over 5 reviews = 3.8
        expect(check([4, 4, 4, 4, 3])).toBe(false);
    });

    it("rejects a big spot whose average is just under 4.0", () => {
        // 399 stars over 100 reviews = 3.99
        expect(isHotspot(399, 100)).toBe(false);
        expect(isHotspot(400, 100)).toBe(true);
    });

    it("drops a spot when a low rating pulls its average under 4.0", () => {
        const ratings = [4, 4, 4, 4, 4];
        expect(check(ratings)).toBe(true);
        ratings.push(1); // 21 stars over 6 reviews = 3.5
        expect(check(ratings)).toBe(false);
    });

    it("judges by the plain average, not the ghost-weighted ranking score", () => {
        // On the line by the real reviews, but the ranking score is only 3.5.
        expect(weightedRating(20, 5)).toBe(3.5);
        expect(isHotspot(20, 5)).toBe(true);
    });
});
