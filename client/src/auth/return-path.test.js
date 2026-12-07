import { describe, it, expect } from "vitest";
import { returnPath } from "./return-path.js";

describe("returnPath", () => {
    it("goes back to a page inside the app", () => {
        expect(returnPath({ from: "/spots/new" })).toBe("/spots/new");
    });

    it.each([
        ["no state", null],
        ["state without from", {}],
        ["a from that isn't text", { from: ["/spots/new"] }],
        ["another site's full address", { from: "https://evil.example/" }],
        ["a protocol-relative address", { from: "//evil.example/" }],
        ["a relative path", { from: "spots/new" }],
    ])("goes to Browse for %s", (_, state) => {
        expect(returnPath(state)).toBe("/");
    });
});
