import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "./test/render-app.jsx";

// renderApp starts the app at any URL (React Router's MemoryRouter keeps the
// URL in memory instead of the address bar), logged out unless told otherwise.

function pageHeading() {
    return screen.getByRole("heading", { level: 1 });
}

describe("page routing", () => {
    it.each([
        ["/", "Browse spots"],
        ["/hotspots", "Top Hotspots"],
        ["/spots/new", "Add a spot"],
        ["/login", "Log in"],
        ["/signup", "Sign up"],
    ])("shows the right page at %s", async (path, heading) => {
        await renderApp(path);
        expect(pageHeading()).toHaveTextContent(heading);
    });

    it("shows a spot's page at /spots/:id, asking the API for that id", async () => {
        const spot = {
            id: 12,
            name: "Spot Twelve",
            category: "Park",
            address: "12 Elm Rd",
            createdAt: "2026-12-01T12:00:00.000Z",
            createdBy: { id: 1, username: "dre" },
            reviewCount: 0,
            averageRating: null,
            isHotspot: false,
        };
        await renderApp("/spots/12", {
            handlers: { "GET /spots/12": { status: 200, body: spot }, "GET /spots/12/reviews": { status: 200, body: [] } },
        });
        expect(await screen.findByRole("heading", { level: 1, name: "Spot Twelve" })).toBeInTheDocument();
    });

    it("treats /spots/new as the add-a-spot page, not a spot with the id 'new'", async () => {
        await renderApp("/spots/new");
        expect(pageHeading()).toHaveTextContent("Add a spot");
        expect(screen.queryByText("Spot new")).not.toBeInTheDocument();
    });

    it.each(["/nope", "/spot/1", "/spots", "/hotspots/extra"])("shows Page not found at %s", async (path) => {
        await renderApp(path);
        expect(pageHeading()).toHaveTextContent("Page not found");
        expect(within(screen.getByRole("main")).getByRole("link", { name: "Browse spots" })).toHaveAttribute("href", "/");
    });

    it("shows the header and nav on every page, including Page not found", async () => {
        for (const path of ["/", "/spots/3", "/nope"]) {
            const { unmount } = await renderApp(path);
            expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
            expect(screen.getByRole("link", { name: "Hotspots" })).toHaveAttribute("href", "/");
            unmount();
        }
    });
});

describe("navigation", () => {
    it.each([
        ["Main", "Browse", "/"],
        ["Main", "Top Hotspots", "/hotspots"],
        ["Main", "Add a spot", "/spots/new"],
        ["Account", "Log in", "/login"],
        ["Account", "Sign up", "/signup"],
    ])("the %s nav links %s to %s", async (navName, name, href) => {
        await renderApp("/nope");
        const nav = screen.getByRole("navigation", { name: navName });
        expect(within(nav).getByRole("link", { name })).toHaveAttribute("href", href);
    });

    it("marks only the current page's link as active", async () => {
        await renderApp("/hotspots");

        expect(screen.getByRole("link", { name: "Top Hotspots" })).toHaveClass("active");
        // The "/" link must not light up on other pages.
        expect(screen.getByRole("link", { name: "Browse" })).not.toHaveClass("active");
        expect(document.querySelectorAll("header a.active")).toHaveLength(1);
    });

    it("moves to another page when a nav link is clicked", async () => {
        const user = userEvent.setup();
        await renderApp("/");

        await user.click(screen.getByRole("link", { name: "Add a spot" }));

        expect(pageHeading()).toHaveTextContent("Add a spot");
        expect(screen.getByRole("link", { name: "Add a spot" })).toHaveClass("active");
    });
});
