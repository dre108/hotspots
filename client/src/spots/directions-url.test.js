import { describe, it, expect } from "vitest";
import { directionsUrl } from "./directions-url.js";

// Reads the destination back the way a browser would, so the tests check
// what Google Maps receives, not how it happens to be encoded.
function destinationOf(url) {
    return new URL(url).searchParams.get("destination");
}

describe("directionsUrl", () => {
    it("points at Google Maps directions with api=1", () => {
        const url = new URL(directionsUrl({ name: "Joe's Pizza", address: "1 Main St" }));
        expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
        expect(url.searchParams.get("api")).toBe("1");
    });

    it("sends the name and address as the destination", () => {
        expect(destinationOf(directionsUrl({ name: "Joe's Pizza", address: "1 Main St" }))).toBe(
            "Joe's Pizza, 1 Main St",
        );
    });

    it("keeps & and # in the destination instead of breaking the link", () => {
        const url = directionsUrl({ name: "Salt & Straw", address: "12 Oak Ave #3" });
        expect(destinationOf(url)).toBe("Salt & Straw, 12 Oak Ave #3");
        // A raw & would start a new parameter and a raw # would end the query.
        const params = new URL(url).searchParams;
        expect([...params.keys()]).toEqual(["api", "destination"]);
    });

    it("keeps accented letters and line breaks", () => {
        const url = directionsUrl({ name: "Café Olé", address: "5 Elm St\nChicago, IL" });
        expect(destinationOf(url)).toBe("Café Olé, 5 Elm St\nChicago, IL");
    });

    it("adds the place id next to the destination when the spot has one", () => {
        const params = new URL(directionsUrl({ name: "Joe's Pizza", address: "1 Main St", googlePlaceId: "ChIJ+a/b" }))
            .searchParams;
        expect(params.get("destination")).toBe("Joe's Pizza, 1 Main St");
        expect(params.get("destination_place_id")).toBe("ChIJ+a/b");
    });

    it("leaves the place id out when the spot has none (typed in by hand)", () => {
        for (const googlePlaceId of [null, undefined, ""]) {
            const params = new URL(directionsUrl({ name: "Joe's Pizza", address: "1 Main St", googlePlaceId }))
                .searchParams;
            expect([...params.keys()]).toEqual(["api", "destination"]);
        }
    });
});
