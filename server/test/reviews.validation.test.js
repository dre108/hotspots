import { describe, it, expect } from "vitest";
import { validateReview } from "../src/reviews/reviews.validation.js";

describe("validateReview", () => {
    it("accepts a rating with a trimmed comment", () => {
        expect(validateReview({ rating: 4, comment: "  Great tacos  " })).toEqual({
            errors: {},
            data: { rating: 4, comment: "Great tacos" },
        });
    });

    it.each([1, 2, 3, 4, 5])("accepts the rating %i", (rating) => {
        expect(validateReview({ rating }).errors).toEqual({});
    });

    it.each([
        ["missing", undefined],
        ["null", null],
    ])("requires a rating (%s)", (_, rating) => {
        expect(validateReview({ rating }).errors).toEqual({ rating: "Rating is required." });
    });

    it.each([
        ["zero", 0],
        ["six", 6],
        ["negative", -1],
        ["a decimal", 4.5],
        ["a string", "5"],
        ["a boolean", true],
        ["not a number", Number.NaN],
    ])("rejects %s as a rating", (_, rating) => {
        expect(validateReview({ rating }).errors).toEqual({ rating: "Rating must be a whole number from 1 to 5." });
    });

    it("handles no body at all", () => {
        expect(validateReview(undefined).errors).toEqual({ rating: "Rating is required." });
    });

    it.each([
        ["missing", undefined],
        ["null", null],
        ["empty", ""],
        ["only spaces", "    "],
    ])("saves no comment when it's %s", (_, comment) => {
        expect(validateReview({ rating: 3, comment })).toEqual({ errors: {}, data: { rating: 3, comment: null } });
    });

    it.each([42, ["nice"], { text: "nice" }])("rejects a comment that isn't text: %j", (comment) => {
        expect(validateReview({ rating: 3, comment }).errors).toEqual({ comment: "Comment must be text." });
    });

    it("allows exactly 1000 characters in a comment, but not one more", () => {
        expect(validateReview({ rating: 3, comment: "a".repeat(1000) }).errors).toEqual({});
        expect(validateReview({ rating: 3, comment: "a".repeat(1001) }).errors).toEqual({
            comment: "Comment must be at most 1000 characters.",
        });
    });

    it("counts an emoji as one character, and checks length after trimming", () => {
        expect(validateReview({ rating: 3, comment: ` ${"🌮".repeat(1000)} ` }).errors).toEqual({});
    });

    it("reports both fields at once", () => {
        expect(Object.keys(validateReview({ rating: 9, comment: 1 }).errors).sort()).toEqual(["comment", "rating"]);
    });

    it("keeps only rating and comment, whatever else is sent", () => {
        const { data } = validateReview({ rating: 5, comment: "ok", userId: 1, spotId: 2, id: 3 });

        expect(Object.keys(data).sort()).toEqual(["comment", "rating"]);
    });
});
