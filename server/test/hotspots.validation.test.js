import { describe, it, expect } from "vitest";
import {
    validateHotspotQuery,
    HOTSPOTS_DEFAULT_LIMIT,
    HOTSPOTS_MAX_LIMIT,
} from "../src/spots/spots.validation.js";

const LIMIT_ERROR = "Limit must be a whole number from 1 to 50.";

describe("validateHotspotQuery", () => {
    it("uses 10 as the default and 50 as the most", () => {
        expect(HOTSPOTS_DEFAULT_LIMIT).toBe(10);
        expect(HOTSPOTS_MAX_LIMIT).toBe(50);
    });

    it("defaults the limit when none is given", () => {
        expect(validateHotspotQuery({})).toEqual({ errors: {}, data: { limit: 10 } });
        expect(validateHotspotQuery(undefined)).toEqual({ errors: {}, data: { limit: 10 } });
    });

    it("treats a blank limit as no limit", () => {
        expect(validateHotspotQuery({ limit: "" }).data.limit).toBe(10);
    });

    it.each([
        ["1", 1],
        ["25", 25],
        ["50", 50],
        ["007", 7],
    ])("accepts the limit %s", (limit, expected) => {
        const { errors, data } = validateHotspotQuery({ limit });
        expect(errors).toEqual({});
        expect(data.limit).toBe(expected);
    });

    it.each(["0", "51", "abc", "2.5", "-1", "1e2", " 5", "5 ", "999999999999"])(
        "rejects the limit %j",
        (limit) => {
            expect(validateHotspotQuery({ limit }).errors).toEqual({ limit: LIMIT_ERROR });
        },
    );

    it("rejects a limit sent twice (?limit=1&limit=2 arrives as an array)", () => {
        expect(validateHotspotQuery({ limit: ["1", "2"] }).errors).toEqual({ limit: LIMIT_ERROR });
    });

    it("keeps the search and category filters from GET /spots", () => {
        expect(validateHotspotQuery({ search: "  pizza ", category: "Restaurant", limit: "5" })).toEqual({
            errors: {},
            data: { search: "pizza", category: "Restaurant", limit: 5 },
        });
    });

    it("reports a bad category and a bad limit together", () => {
        expect(Object.keys(validateHotspotQuery({ category: "cafe", limit: "0" }).errors).sort()).toEqual([
            "category",
            "limit",
        ]);
    });
});
