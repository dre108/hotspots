import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import App from "./App.jsx";

// MemoryRouter keeps the URL in memory instead of the browser's address bar,
// so each test can start the app at any page.
function renderAt(path) {
    return render(
        <MemoryRouter initialEntries={[path]}>
            <App />
        </MemoryRouter>,
    );
}

function pageHeading() {
    return screen.getByRole("heading", { level: 1 });
}

describe("page routing", () => {
    it.each([
        ["/", "Browse spots"],
        ["/hotspots", "Top Hotspots"],
        ["/spots/new", "Add a spot"],
        ["/spots/12", "Spot 12"],
        ["/login", "Log in"],
        ["/signup", "Sign up"],
    ])("shows the right page at %s", (path, heading) => {
        renderAt(path);
        expect(pageHeading()).toHaveTextContent(heading);
    });

    it("treats /spots/new as the add-a-spot page, not a spot with the id 'new'", () => {
        renderAt("/spots/new");
        expect(pageHeading()).toHaveTextContent("Add a spot");
        expect(screen.queryByText("Spot new")).not.toBeInTheDocument();
    });

    it.each(["/nope", "/spot/1", "/spots", "/hotspots/extra"])("shows Page not found at %s", (path) => {
        renderAt(path);
        expect(pageHeading()).toHaveTextContent("Page not found");
        expect(screen.getByRole("link", { name: "Browse spots" })).toHaveAttribute("href", "/");
    });

    it("shows the header and nav on every page, including Page not found", () => {
        for (const path of ["/", "/spots/3", "/nope"]) {
            const { unmount } = renderAt(path);
            expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
            expect(screen.getByRole("link", { name: "Hotspots" })).toHaveAttribute("href", "/");
            unmount();
        }
    });
});

describe("navigation", () => {
    it.each([
        ["Browse", "/"],
        ["Top Hotspots", "/hotspots"],
        ["Add a spot", "/spots/new"],
        ["Log in", "/login"],
        ["Sign up", "/signup"],
    ])("links %s to %s", (name, href) => {
        renderAt("/nope");
        const nav = screen.getByRole("navigation", { name: "Main" });
        expect(within(nav).getByRole("link", { name })).toHaveAttribute("href", href);
    });

    it("marks only the current page's link as active", () => {
        renderAt("/hotspots");
        const nav = screen.getByRole("navigation", { name: "Main" });

        expect(screen.getByRole("link", { name: "Top Hotspots" })).toHaveClass("active");
        // The "/" link must not light up on other pages.
        expect(screen.getByRole("link", { name: "Browse" })).not.toHaveClass("active");
        expect(nav.querySelectorAll("a.active")).toHaveLength(1);
    });

    it("moves to another page when a nav link is clicked", async () => {
        const user = userEvent.setup();
        renderAt("/");

        await user.click(screen.getByRole("link", { name: "Add a spot" }));

        expect(pageHeading()).toHaveTextContent("Add a spot");
        expect(screen.getByRole("link", { name: "Add a spot" })).toHaveClass("active");
    });
});
