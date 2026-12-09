import { describe, it, expect } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router";
import App from "../App.jsx";
import AuthProvider from "../auth/AuthProvider.jsx";
import { fakeApi, renderApp } from "../test/render-app.jsx";

// Hotspots as GET /hotspots sends them, already in the server's ranked order.
const PIZZA = { id: 7, name: "Joe's Pizza", category: "Restaurant", address: "1 Main St", reviewCount: 12, averageRating: 4.6, isHotspot: true };
const BREW = { id: 4, name: "Brew Lab", category: "Cafe", address: "5 Oak Ave", reviewCount: 6, averageRating: 4.5, isHotspot: true };
const TAPS = { id: 11, name: "Tap Room", category: "Bar", address: "9 Elm Rd", reviewCount: 5, averageRating: 4.2, isHotspot: true };
const TOP = [PIZZA, BREW, TAPS];

const ok = (body) => ({ status: 200, body });
const OFFLINE = new TypeError("Failed to fetch");
const NOT_LOGGED_IN = { status: 401, body: { error: "Sign in required." } };

function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

// Renders the page and waits for the first answer to replace Loading.
async function renderHotspots(path = "/hotspots", handlers = { "GET /hotspots": ok(TOP) }) {
    const result = await renderApp(path, { handlers });
    await waitForResults();
    return result;
}

async function waitForResults() {
    // Loading is replaced by the list, an empty message or an error.
    await waitFor(() => expect(screen.queryByText("Loading hotspots…")).not.toBeInTheDocument());
}

function rankedNames() {
    return within(screen.getByRole("list")).getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
}

function categorySelect() {
    return screen.getByRole("combobox", { name: "Category" });
}

function requestedUrls(fetchMock) {
    return fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/hotspots"));
}

async function filterBy(user, category) {
    await user.selectOptions(categorySelect(), category);
    await user.click(screen.getByRole("button", { name: "Show" }));
}

// A stand-in for the browser's Back button.
function BackButton() {
    const navigate = useNavigate();
    return (
        <button type="button" onClick={() => navigate(-1)}>
            Back
        </button>
    );
}

describe("Top Hotspots: the list", () => {
    it("asks for the top hotspots with no filter", async () => {
        const { fetchMock } = await renderHotspots();
        expect(requestedUrls(fetchMock)).toEqual(["/api/hotspots"]);
    });

    it("numbers the hotspots in the order the server ranked them", async () => {
        await renderHotspots();
        const list = screen.getByRole("list");
        expect(list.tagName).toBe("OL");
        expect(list).toHaveClass("hotspot-ranking");
        expect(rankedNames()).toEqual(["Joe's Pizza", "Brew Lab", "Tap Room"]);
    });

    it("links each hotspot to its page", async () => {
        await renderHotspots();
        expect(screen.getByRole("link", { name: "Brew Lab" })).toHaveAttribute("href", "/spots/4");
    });

    it("explains how a spot becomes a hotspot", async () => {
        await renderHotspots();
        expect(screen.getByText(/A spot becomes a hotspot with at least 5 reviews averaging 4 stars or more\./)).toBeInTheDocument();
    });

    it("shows Loading until the server answers", async () => {
        const slow = deferred();
        await renderApp("/hotspots", { handlers: { "GET /hotspots": () => slow.promise } });
        expect(screen.getByRole("status")).toHaveTextContent("Loading hotspots…");

        slow.resolve(ok(TOP));
        expect(await screen.findByText("Joe's Pizza")).toBeInTheDocument();
        expect(screen.queryByText("Loading hotspots…")).not.toBeInTheDocument();
    });
});

describe("Top Hotspots: the category filter", () => {
    it("filters by the chosen category", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderHotspots("/hotspots", {
            "GET /hotspots": ok(TOP),
            "GET /hotspots?category=Cafe": ok([BREW]),
        });
        await filterBy(user, "Cafe");

        expect(await screen.findByRole("list")).toBeInTheDocument();
        await screen.findByText("Brew Lab");
        expect(rankedNames()).toEqual(["Brew Lab"]);
        expect(requestedUrls(fetchMock)).toEqual(["/api/hotspots", "/api/hotspots?category=Cafe"]);
        expect(categorySelect()).toHaveValue("Cafe");
    });

    it("goes back to every category when All categories is chosen", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderHotspots("/hotspots?category=Cafe", {
            "GET /hotspots": ok(TOP),
            "GET /hotspots?category=Cafe": ok([BREW]),
        });
        await filterBy(user, "All categories");

        await screen.findByText("Joe's Pizza");
        expect(requestedUrls(fetchMock)).toEqual(["/api/hotspots?category=Cafe", "/api/hotspots"]);
    });

    it("uses the category from a pasted link", async () => {
        const { fetchMock } = await renderHotspots("/hotspots?category=Bar", { "GET /hotspots?category=Bar": ok([TAPS]) });
        expect(requestedUrls(fetchMock)).toEqual(["/api/hotspots?category=Bar"]);
        expect(categorySelect()).toHaveValue("Bar");
        expect(rankedNames()).toEqual(["Tap Room"]);
    });

    it("Back undoes the filter, list and dropdown both", async () => {
        const user = userEvent.setup();
        fakeApi({
            "GET /auth/me": NOT_LOGGED_IN,
            "GET /hotspots": ok(TOP),
            "GET /hotspots?category=Cafe": ok([BREW]),
        });
        render(
            <MemoryRouter initialEntries={["/hotspots"]}>
                <AuthProvider>
                    <App />
                    <BackButton />
                </AuthProvider>
            </MemoryRouter>,
        );
        await screen.findByText("Joe's Pizza");
        await filterBy(user, "Cafe");
        await screen.findByText("Brew Lab");
        expect(screen.queryByText("Joe's Pizza")).not.toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Back" }));
        expect(await screen.findByText("Joe's Pizza")).toBeInTheDocument();
        expect(categorySelect()).toHaveValue("");
    });

    it("shows Loading, not the old list, while a new filter loads", async () => {
        const user = userEvent.setup();
        const slowCafe = deferred();
        await renderHotspots("/hotspots", {
            "GET /hotspots": ok(TOP),
            "GET /hotspots?category=Cafe": () => slowCafe.promise,
        });
        await filterBy(user, "Cafe");

        expect(await screen.findByText("Loading hotspots…")).toBeInTheDocument();
        expect(screen.queryByText("Joe's Pizza")).not.toBeInTheDocument();

        slowCafe.resolve(ok([BREW]));
        expect(await screen.findByText("Brew Lab")).toBeInTheDocument();
    });

    it("ignores a slow answer for a filter you've already changed", async () => {
        const user = userEvent.setup();
        const slowCafe = deferred();
        await renderHotspots("/hotspots", {
            "GET /hotspots": ok(TOP),
            "GET /hotspots?category=Cafe": () => slowCafe.promise,
            "GET /hotspots?category=Bar": ok([TAPS]),
        });
        await filterBy(user, "Cafe");
        await filterBy(user, "Bar");
        await screen.findByText("Tap Room");

        slowCafe.resolve(ok([BREW])); // the Cafe answer turns up late
        await new Promise((r) => setTimeout(r, 20));
        expect(rankedNames()).toEqual(["Tap Room"]);
    });
});

describe("Top Hotspots: nothing to show", () => {
    it("says there are no hotspots yet and points to Browse", async () => {
        await renderHotspots("/hotspots", { "GET /hotspots": ok([]) });
        const status = screen.getByRole("status");
        expect(status).toHaveTextContent("No hotspots yet. Browse spots and review your favorites.");
        expect(within(status).getByRole("link", { name: "Browse spots" })).toHaveAttribute("href", "/");
        expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });

    it("names the category when a filter finds none, with a way back to all", async () => {
        const user = userEvent.setup();
        await renderHotspots("/hotspots?category=Park", {
            "GET /hotspots?category=Park": ok([]),
            "GET /hotspots": ok(TOP),
        });
        const status = screen.getByRole("status");
        expect(status).toHaveTextContent("No Park hotspots yet.");

        await user.click(within(status).getByRole("link", { name: "See all categories" }));
        expect(await screen.findByText("Joe's Pizza")).toBeInTheDocument();
        expect(categorySelect()).toHaveValue("");
    });
});

describe("Top Hotspots: when things go wrong", () => {
    it("says it can't reach the server when the API is down", async () => {
        await renderHotspots("/hotspots", { "GET /hotspots": OFFLINE });
        expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server. Check your connection and try again.");
    });

    it.each([502, 503, 504])("treats a %i from the proxy as can't reach the server", async (status) => {
        await renderHotspots("/hotspots", { "GET /hotspots": { status } });
        expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
    });

    it("shows the server's reason for a filter it rejects", async () => {
        const message = "Category must be one of: Restaurant, Cafe, Bar, Park, Shop, Entertainment, Other.";
        await renderHotspots("/hotspots?category=Zoo", {
            "GET /hotspots?category=Zoo": { status: 400, body: { errors: { category: message } } },
        });
        expect(screen.getByRole("alert")).toHaveTextContent(message);
    });

    it("offers See all categories instead of Try again when the server rejects the filter", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderHotspots("/hotspots?category=Zoo", {
            "GET /hotspots?category=Zoo": { status: 400, body: { errors: { category: "Category must be one of: …" } } },
            "GET /hotspots": ok(TOP),
        });
        const alert = screen.getByRole("alert");
        // Asking again would send the same rejected filter.
        expect(within(alert).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();

        await user.click(within(alert).getByRole("link", { name: "See all categories" }));
        expect(await screen.findByText("Joe's Pizza")).toBeInTheDocument();
        expect(requestedUrls(fetchMock)).toEqual(["/api/hotspots?category=Zoo", "/api/hotspots"]);
        expect(categorySelect()).toHaveValue("");
    });

    it("offers Try again, not See all categories, for errors that asking again can fix", async () => {
        await renderHotspots("/hotspots?category=Cafe", { "GET /hotspots?category=Cafe": OFFLINE });
        const alert = screen.getByRole("alert");
        expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
        expect(within(alert).queryByRole("link", { name: "See all categories" })).not.toBeInTheDocument();
    });

    it("shows a general message for a server error", async () => {
        await renderHotspots("/hotspots", { "GET /hotspots": { status: 500, body: { error: "Internal server error." } } });
        expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong loading hotspots. Please try again.");
    });

    it("tries again when asked", async () => {
        const user = userEvent.setup();
        let calls = 0;
        await renderHotspots("/hotspots", { "GET /hotspots": () => (++calls === 1 ? OFFLINE : ok(TOP)) });
        await user.click(screen.getByRole("button", { name: "Try again" }));

        expect(await screen.findByText("Joe's Pizza")).toBeInTheDocument();
        expect(calls).toBe(2);
    });
});
