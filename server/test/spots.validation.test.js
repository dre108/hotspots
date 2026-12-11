import { describe, it, expect } from "vitest";
import { validateSpot } from "../src/spots/spots.validation.js";

const VALID = { name: "Joe's Pizza", category: "Restaurant", address: "1 Main St, Chicago" };

describe("validateSpot", () => {
    it("accepts a valid spot and trims name and address", () => {
        const { errors, data } = validateSpot({ name: "  Joe's Pizza ", category: "Restaurant", address: " 1 Main St, Chicago  " });

        expect(errors).toEqual({});
        expect(data).toEqual(VALID);
    });

    it("keeps only name, category and address (and place fields), whatever else is sent", () => {
        const { data } = validateSpot({ ...VALID, createdById: 1, id: 7, createdAt: "2020-01-01" });
        expect(Object.keys(data).sort()).toEqual(["address", "category", "name"]);

        const picked = validateSpot({ ...VALID, googlePlaceId: "ChIJ", latitude: 1, longitude: 2, createdById: 1 });
        expect(Object.keys(picked.data).sort()).toEqual([
            "address",
            "category",
            "googlePlaceId",
            "latitude",
            "longitude",
            "name",
        ]);
    });

    it("names every missing field, and handles no body at all", () => {
        const required = {
            name: "Name is required.",
            category: "Category is required.",
            address: "Address is required.",
        };
        expect(validateSpot({}).errors).toEqual(required);
        expect(validateSpot(undefined).errors).toEqual(required);
    });

    it.each([
        ["blank strings", { name: "   ", address: "  " }],
        ["numbers", { name: 42, address: 7 }],
        ["arrays", { name: ["Joe's"], address: ["1 Main St"] }],
    ])("treats %s as missing", (_, fields) => {
        const { errors } = validateSpot({ ...VALID, ...fields });

        expect(errors).toEqual({ name: "Name is required.", address: "Address is required." });
    });

    it("allows exactly 100 characters in a name and 200 in an address, but not one more", () => {
        expect(validateSpot({ ...VALID, name: "a".repeat(100), address: "b".repeat(200) }).errors).toEqual({});
        expect(validateSpot({ ...VALID, name: "a".repeat(101), address: "b".repeat(201) }).errors).toEqual({
            name: "Name must be at most 100 characters.",
            address: "Address must be at most 200 characters.",
        });
    });

    it("counts an emoji as one character, not two", () => {
        // "🍕".length is 2 in JavaScript (UTF-16), but a person sees one character.
        expect(validateSpot({ ...VALID, name: "🍕".repeat(100) }).errors).toEqual({});
    });

    it("checks length after trimming", () => {
        expect(validateSpot({ ...VALID, name: ` ${"a".repeat(100)} ` }).errors).toEqual({});
    });

    it.each(["cafe", "CAFE", "Coffee", " Cafe"])("rejects the category %j and lists the valid ones", (category) => {
        const { errors } = validateSpot({ ...VALID, category });

        expect(errors).toEqual({
            category: "Category must be one of: Restaurant, Cafe, Bar, Park, Shop, Entertainment, Other.",
        });
    });

    it("accepts every category in the schema", () => {
        for (const category of ["Restaurant", "Cafe", "Bar", "Park", "Shop", "Entertainment", "Other"]) {
            expect(validateSpot({ ...VALID, category }).errors).toEqual({});
        }
    });
});

describe("validateSpot: a place picked from search", () => {
    const PLACE = { googlePlaceId: "ChIJjoes", latitude: 41.88, longitude: -87.63 };

    it("keeps the trimmed place id and the coordinates", () => {
        const { errors, data } = validateSpot({ ...VALID, ...PLACE, googlePlaceId: "  ChIJjoes " });
        expect(errors).toEqual({});
        expect(data).toEqual({ ...VALID, ...PLACE });
    });

    it("accepts a place with no coordinates at all (Google can leave them out)", () => {
        const { errors, data } = validateSpot({ ...VALID, googlePlaceId: "ChIJjoes", latitude: null });
        expect(errors).toEqual({});
        expect(data).toEqual({ ...VALID, googlePlaceId: "ChIJjoes", latitude: null, longitude: null });
    });

    it("accepts the edges of the map: ±90 and ±180", () => {
        for (const [latitude, longitude] of [
            [90, 180],
            [-90, -180],
            [0, 0],
        ]) {
            expect(validateSpot({ ...VALID, ...PLACE, latitude, longitude }).errors).toEqual({});
        }
    });

    it.each([
        ["blank", "   "],
        ["a number", 12345],
        ["256 characters", "x".repeat(256)],
    ])("rejects a place id that's %s", (_, googlePlaceId) => {
        expect(validateSpot({ ...VALID, ...PLACE, googlePlaceId }).errors).toEqual({
            googlePlaceId: "Place id must be text of 1 to 255 characters.",
        });
    });

    it("allows a place id of exactly 255 characters", () => {
        expect(validateSpot({ ...VALID, ...PLACE, googlePlaceId: "x".repeat(255) }).errors).toEqual({});
    });

    it.each([
        ["91", 91],
        ["-90.5", -90.5],
        ["text", "41.88"],
        ["NaN", NaN],
        ["Infinity", Infinity],
    ])("rejects a latitude of %s", (_, latitude) => {
        expect(validateSpot({ ...VALID, ...PLACE, latitude }).errors).toEqual({
            latitude: "Latitude must be a number from -90 to 90.",
        });
    });

    it.each([
        ["181", 181],
        ["-180.5", -180.5],
        ["text", "-87.63"],
    ])("rejects a longitude of %s", (_, longitude) => {
        expect(validateSpot({ ...VALID, ...PLACE, longitude }).errors).toEqual({
            longitude: "Longitude must be a number from -180 to 180.",
        });
    });

    it("rejects half a pair of coordinates", () => {
        const message = { location: "Latitude and longitude must be sent together." };
        expect(validateSpot({ ...VALID, googlePlaceId: "ChIJjoes", latitude: 41.88 }).errors).toEqual(message);
        expect(validateSpot({ ...VALID, googlePlaceId: "ChIJjoes", longitude: -87.63, latitude: null }).errors).toEqual(
            message,
        );
    });

    it("ignores coordinates when no place id is sent", () => {
        const { errors, data } = validateSpot({ ...VALID, latitude: 41.88, longitude: -87.63, googlePlaceId: null });
        expect(errors).toEqual({});
        expect(data).toEqual(VALID);
    });
});
