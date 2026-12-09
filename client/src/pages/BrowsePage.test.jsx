import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderApp } from "../test/render-app.jsx";

// Spots as GET /spots sends them, already in the server's best-first order.
const PIZZA = {
    id: 7,
    name: "Joe's Pizza",
    category: "Restaurant",
    address: "1 Main St",
    reviewCount: 12,
    averageRating: 4.6,
    isHotspot: true,
};
const PARK = { id: 3, name: "Quiet Park", category: "Park", address: "Elm Rd", reviewCount: 1, averageRating: 4, isHotspot: false };
const CAFE = { id: 9, name: "New Cafe", category: "Cafe", address: "2 Oak Ave", reviewCount: 0, averageRating: null, isHotspot: false };
const ALL = [PIZZA, PARK, CAFE];

const ok = (body) => ({ status: 200, body });
const OFFLINE = new TypeError("Failed to fetch");

function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

// Renders Browse at a URL and waits for the first answer to show.
async function renderBrowse(path = "/", handlers = { "GET /spots": ok(ALL) }) {
    const result = await renderApp(path, { handlers });
    await waitForResults();
    return result;
}

async function waitForResults() {
    // Loading is replaced by a count, an empty message or an error.
    await screen.findByText(/^(\d+ spots?|No spots|Can't reach|Something went wrong|Category must)/);
}

function card(name) {
    return screen.getByRole("heading", { level: 2, name }).closest("article");
}

function searchBox() {
    return screen.getByRole("searchbox", { name: "Search by name" });
}

function categorySelect() {
    return screen.getByRole("combobox", { name: "Category" });
}

function spotNames() {
    return screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent);
}

function requestedUrls(fetchMock) {
    return fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/spots"));
}

describe("Browse: the list", () => {
    it("lists spots in the order the server ranked them", async () => {
        await renderBrowse();
        expect(spotNames()).toEqual(["Joe's Pizza", "Quiet Park", "New Cafe"]);
        expect(screen.getByRole("status")).toHaveTextContent("3 spots");
    });

    it("links each spot's name to its page", async () => {
        await renderBrowse();
        expect(screen.getByRole("link", { name: "Joe's Pizza" })).toHaveAttribute("href", "/spots/7");
        expect(screen.getByRole("link", { name: "New Cafe" })).toHaveAttribute("href", "/spots/9");
    });

    it("shows category, address and rating on each card", async () => {
        await renderBrowse();
        expect(card("Joe's Pizza")).toHaveTextContent("Restaurant · 1 Main St");
        expect(card("Joe's Pizza")).toHaveTextContent("★ 4.6 / 5 · 12 reviews");
        // A whole-number average still shows one decimal, and one review is
        // singular (anchored: "1 reviews" would contain "1 review").
        expect(card("Quiet Park")).toHaveTextContent(/★ 4\.0 \/ 5 · 1 review$/);
        expect(card("New Cafe")).toHaveTextContent("No reviews yet");
        expect(card("New Cafe")).not.toHaveTextContent("★");
    });

    it("hides the decorative star from screen readers", async () => {
        await renderBrowse();
        expect(within(card("Joe's Pizza")).getByText("★", { exact: false })).toHaveAttribute("aria-hidden", "true");
    });

    it("badges hotspots and only hotspots", async () => {
        await renderBrowse();
        expect(within(card("Joe's Pizza")).getByText("Hotspot")).toBeInTheDocument();
        expect(within(card("Quiet Park")).queryByText("Hotspot")).not.toBeInTheDocument();
        expect(within(card("New Cafe")).queryByText("Hotspot")).not.toBeInTheDocument();
    });

    it("says 1 spot, not 1 spots", async () => {
        await renderBrowse("/", { "GET /spots": ok([PARK]) });
        expect(screen.getByRole("status")).toHaveTextContent(/^1 spot$/);
    });

    it("shows Loading until the server answers", async () => {
        const reply = deferred();
        await renderApp("/", { handlers: { "GET /spots": () => reply.promise } });
        expect(screen.getByRole("status")).toHaveTextContent("Loading spots…");

        reply.resolve(ok(ALL));
        expect(await screen.findByText("3 spots")).toBeInTheDocument();
        expect(screen.queryByText("Loading spots…")).not.toBeInTheDocument();
    });

    it("invites the first spot when there are none", async () => {
        await renderBrowse("/", { "GET /spots": ok([]) });
        expect(screen.getByText(/No spots yet/)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "Add the first one" })).toHaveAttribute("href", "/spots/new");
    });
});

describe("Browse: searching", () => {
    it("offers All categories plus every category", async () => {
        await renderBrowse();
        const options = within(categorySelect()).getAllByRole("option").map((o) => o.textContent);
        expect(options).toEqual(["All categories", "Restaurant", "Cafe", "Bar", "Park", "Shop", "Entertainment", "Other"]);
        expect(categorySelect()).toHaveValue("");
    });

    it("limits the search box to the server's 100 characters", async () => {
        await renderBrowse();
        expect(searchBox()).toHaveAttribute("maxLength", "100");
    });

    it("searches by name when the form is submitted", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderBrowse("/", { "GET /spots": ok(ALL), "GET /spots?search=pizza": ok([PIZZA]) });

        await user.type(searchBox(), "  pizza  {Enter}");

        expect(await screen.findByText("1 spot")).toBeInTheDocument();
        expect(spotNames()).toEqual(["Joe's Pizza"]);
        // Trimmed, and nothing is sent while typing: one request for the page, one for the search.
        expect(requestedUrls(fetchMock)).toEqual(["/api/spots", "/api/spots?search=pizza"]);
        expect(searchBox()).toHaveValue("pizza");
    });

    it("filters by category with the Search button", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderBrowse("/", { "GET /spots": ok(ALL), "GET /spots?category=Cafe": ok([CAFE]) });

        await user.selectOptions(categorySelect(), "Cafe");
        expect(requestedUrls(fetchMock)).toEqual(["/api/spots"]); // not yet: only on submit
        await user.click(screen.getByRole("button", { name: "Search" }));

        expect(await screen.findByText("1 spot")).toBeInTheDocument();
        expect(spotNames()).toEqual(["New Cafe"]);
        expect(categorySelect()).toHaveValue("Cafe");
    });

    it("sends name and category together", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderBrowse("/", {
            "GET /spots": ok(ALL),
            "GET /spots?search=joe&category=Restaurant": ok([PIZZA]),
        });

        await user.type(searchBox(), "joe");
        await user.selectOptions(categorySelect(), "Restaurant");
        await user.click(screen.getByRole("button", { name: "Search" }));

        expect(await screen.findByText("1 spot")).toBeInTheDocument();
        expect(requestedUrls(fetchMock).at(-1)).toBe("/api/spots?search=joe&category=Restaurant");
    });

    it("treats a blank search as no search", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderBrowse("/?search=pizza", {
            "GET /spots?search=pizza": ok([PIZZA]),
            "GET /spots": ok(ALL),
        });

        await user.clear(searchBox());
        await user.type(searchBox(), "   {Enter}");

        expect(await screen.findByText("3 spots")).toBeInTheDocument();
        expect(requestedUrls(fetchMock)).toEqual(["/api/spots?search=pizza", "/api/spots"]);
    });

    it("opens a shared search link with the form filled in", async () => {
        const { fetchMock } = await renderBrowse("/?search=joe&category=Restaurant", {
            "GET /spots?search=joe&category=Restaurant": ok([PIZZA]),
        });

        expect(searchBox()).toHaveValue("joe");
        expect(categorySelect()).toHaveValue("Restaurant");
        expect(requestedUrls(fetchMock)).toEqual(["/api/spots?search=joe&category=Restaurant"]);
    });

    it("says when nothing matches, and Clear search shows everything again", async () => {
        const user = userEvent.setup();
        await renderBrowse("/?search=tacos&category=Bar", {
            "GET /spots?search=tacos&category=Bar": ok([]),
            "GET /spots": ok(ALL),
        });

        expect(screen.getByText(/No spots match your search/)).toBeInTheDocument();
        await user.click(screen.getByRole("link", { name: "Clear search" }));

        expect(await screen.findByText("3 spots")).toBeInTheDocument();
        expect(searchBox()).toHaveValue("");
        expect(categorySelect()).toHaveValue("");
    });

    it("ignores an older search's answer that arrives after a newer one", async () => {
        const user = userEvent.setup();
        const slowPizza = deferred();
        await renderBrowse("/", {
            "GET /spots": ok(ALL),
            "GET /spots?search=pizza": () => slowPizza.promise,
            "GET /spots?search=park": ok([PARK]),
        });

        await user.type(searchBox(), "pizza{Enter}");
        await user.clear(searchBox());
        await user.type(searchBox(), "park{Enter}");
        expect(await screen.findByText("1 spot")).toBeInTheDocument();

        slowPizza.resolve(ok([PIZZA])); // the old answer turns up late
        await new Promise((r) => setTimeout(r, 20));
        expect(spotNames()).toEqual(["Quiet Park"]);
        expect(searchBox()).toHaveValue("park");
    });

    it("ignores an older search's failure that arrives after a newer answer", async () => {
        const user = userEvent.setup();
        const slowPizza = deferred();
        await renderBrowse("/", {
            "GET /spots": ok(ALL),
            "GET /spots?search=pizza": () => slowPizza.promise,
            "GET /spots?search=park": ok([PARK]),
        });

        await user.type(searchBox(), "pizza{Enter}");
        await user.clear(searchBox());
        await user.type(searchBox(), "park{Enter}");
        expect(await screen.findByText("1 spot")).toBeInTheDocument();

        slowPizza.resolve(OFFLINE); // the old search fails, late
        await new Promise((r) => setTimeout(r, 20));
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(spotNames()).toEqual(["Quiet Park"]);
    });

    it("replaces the old results with Loading while a new search runs", async () => {
        const user = userEvent.setup();
        const slowPark = deferred();
        await renderBrowse("/", { "GET /spots": ok(ALL), "GET /spots?search=park": () => slowPark.promise });

        await user.type(searchBox(), "park{Enter}");
        expect(await screen.findByText("Loading spots…")).toBeInTheDocument();
        expect(spotNames()).toEqual([]); // no stale results under the new search

        slowPark.resolve(ok([PARK]));
        expect(await screen.findByText("1 spot")).toBeInTheDocument();
    });
});

describe("Browse: when things go wrong", () => {
    it("says the server can't be reached, and Try again asks again", async () => {
        const user = userEvent.setup();
        let calls = 0;
        await renderBrowse("/", { "GET /spots": () => (++calls === 1 ? OFFLINE : ok(ALL)) });

        expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
        await user.click(screen.getByRole("button", { name: "Try again" }));

        expect(await screen.findByText("3 spots")).toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(calls).toBe(2);
    });

    it.each([502, 503, 504])("treats a %i from the proxy as can't reach the server", async (status) => {
        // Vite's dev proxy answers 502 with an empty body when the API is down.
        await renderBrowse("/", { "GET /spots": { status } });
        expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
    });

    it("shows a general message for a server error", async () => {
        await renderBrowse("/", { "GET /spots": { status: 500, body: { error: "Internal server error." } } });
        expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong loading spots. Please try again.");
    });

    it("shows the server's reason when it rejects a filter", async () => {
        const message = "Category must be one of: Restaurant, Cafe, Bar, Park, Shop, Entertainment, Other.";
        await renderBrowse("/?category=Bakery", {
            "GET /spots?category=Bakery": { status: 400, body: { errors: { category: message } } },
        });
        expect(screen.getByRole("alert")).toHaveTextContent(message);
    });

    it("offers Clear search instead of Try again when the server rejects the search", async () => {
        const user = userEvent.setup();
        const message = "Category must be one of: Restaurant, Cafe, Bar, Park, Shop, Entertainment, Other.";
        const { fetchMock } = await renderBrowse("/?search=pizza&category=Bakery", {
            "GET /spots?search=pizza&category=Bakery": { status: 400, body: { errors: { category: message } } },
            "GET /spots": ok(ALL),
        });
        const alert = screen.getByRole("alert");
        // Asking again would send the same rejected search.
        expect(within(alert).queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();

        await user.click(within(alert).getByRole("link", { name: "Clear search" }));
        expect(await screen.findByText("3 spots")).toBeInTheDocument();
        expect(requestedUrls(fetchMock)).toEqual(["/api/spots?search=pizza&category=Bakery", "/api/spots"]);
        expect(searchBox()).toHaveValue("");
        expect(categorySelect()).toHaveValue("");
    });

    it("offers Try again, not Clear search, for errors that asking again can fix", async () => {
        await renderBrowse("/?category=Cafe", { "GET /spots?category=Cafe": { status: 500, body: { error: "Internal server error." } } });
        const alert = screen.getByRole("alert");
        expect(within(alert).getByRole("button", { name: "Try again" })).toBeInTheDocument();
        expect(within(alert).queryByRole("link", { name: "Clear search" })).not.toBeInTheDocument();
    });
});
