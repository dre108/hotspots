import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter } from "react-router";
import App from "../App.jsx";
import AuthProvider from "../auth/AuthProvider.jsx";
import { fakeApi, renderApp } from "../test/render-app.jsx";

// Times are midday UTC so the shown date is the same in any time zone the
// tests run in (Dec 1 12:00 UTC is Dec 1 from UTC-11 to UTC+11).
const PIZZA = {
    id: 7,
    name: "Joe's Pizza",
    category: "Restaurant",
    address: "1 Main St",
    createdAt: "2026-12-01T12:00:00.000Z",
    createdBy: { id: 1, username: "dre" },
    reviewCount: 2,
    averageRating: 4.5,
    isHotspot: false,
};
const NEWER = {
    id: 21,
    rating: 5,
    comment: "Best slice in town.\nGo early.",
    createdAt: "2026-12-03T12:00:00.000Z",
    updatedAt: "2026-12-03T12:00:00.000Z",
    user: { id: 2, username: "sam" },
};
const OLDER_EDITED = {
    id: 20,
    rating: 4,
    comment: null,
    createdAt: "2026-12-02T12:00:00.000Z",
    updatedAt: "2026-12-02T15:30:00.000Z",
    user: { id: 3, username: "lee" },
};

const ok = (body) => ({ status: 200, body });
const OFFLINE = new TypeError("Failed to fetch");

function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

function spotHandlers(spot = PIZZA, reviews = [NEWER, OLDER_EDITED]) {
    return { [`GET /spots/${spot.id}`]: ok(spot), [`GET /spots/${spot.id}/reviews`]: ok(reviews) };
}

async function renderSpot(path = "/spots/7", handlers = spotHandlers()) {
    const result = await renderApp(path, { handlers });
    // Loading is replaced by the spot's name or an error heading.
    await screen.findByRole("heading", { level: 1 });
    return result;
}

function reviewItems() {
    return within(screen.getByRole("list")).getAllByRole("listitem");
}

describe("Spot page: details", () => {
    it("shows the name, category, address, rating and who added it", async () => {
        await renderSpot();
        expect(screen.getByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
        expect(screen.getByText("Restaurant · 1 Main St")).toBeInTheDocument();
        expect(screen.getByText(/4\.5 \/ 5 · 2 reviews$/)).toBeInTheDocument();
        expect(screen.getByText("Added by dre on Dec 1, 2026")).toBeInTheDocument();
    });

    it("badges a hotspot", async () => {
        await renderSpot("/spots/7", spotHandlers({ ...PIZZA, isHotspot: true }));
        expect(screen.getByText("Hotspot")).toBeInTheDocument();
    });

    it("has no badge when the spot isn't a hotspot", async () => {
        await renderSpot();
        expect(screen.queryByText("Hotspot")).not.toBeInTheDocument();
    });

    it("asks the API for the spot and its reviews", async () => {
        const { fetchMock } = await renderSpot();
        const urls = fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/spots"));
        expect(urls.sort()).toEqual(["/api/spots/7", "/api/spots/7/reviews"]);
    });

    it("shows Loading until both answers are in", async () => {
        const slowReviews = deferred();
        await renderApp("/spots/7", {
            handlers: { "GET /spots/7": ok(PIZZA), "GET /spots/7/reviews": () => slowReviews.promise },
        });
        // The spot has answered, but it waits for the reviews: never half a page.
        await new Promise((r) => setTimeout(r, 20));
        expect(screen.getByRole("status")).toHaveTextContent("Loading spot…");
        expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();

        slowReviews.resolve(ok([NEWER]));
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
    });
});

describe("Spot page: reviews", () => {
    it("lists reviews in the order the server sent them (newest first)", async () => {
        await renderSpot();
        const items = reviewItems();
        expect(items).toHaveLength(2);
        expect(items[0]).toHaveTextContent("sam");
        expect(items[1]).toHaveTextContent("lee");
    });

    it("shows each review's author, rating, date and comment", async () => {
        await renderSpot();
        const [newer] = reviewItems();
        expect(newer).toHaveTextContent(/^sam · ★ 5 \/ 5 · Dec 3, 2026/);
        expect(within(newer).getByText(/Best slice in town/)).toHaveTextContent("Best slice in town. Go early.");
        // The date is a <time> with the exact moment for browsers and screen readers.
        expect(within(newer).getByText("Dec 3, 2026")).toHaveAttribute("datetime", "2026-12-03T12:00:00.000Z");
    });

    it("keeps the line breaks in a comment", async () => {
        await renderSpot();
        const comment = within(reviewItems()[0]).getByText(/Best slice in town/);
        expect(comment.textContent).toBe("Best slice in town.\nGo early.");
        expect(comment).toHaveClass("review-comment");
    });

    it("leaves out the comment line when there's no comment", async () => {
        await renderSpot();
        const older = reviewItems()[1];
        expect(older.querySelectorAll("p")).toHaveLength(1);
    });

    it("marks a review as edited only when it changed after it was written", async () => {
        await renderSpot();
        const [newer, older] = reviewItems();
        expect(newer).not.toHaveTextContent("(edited)");
        expect(older).toHaveTextContent(/Dec 2, 2026 \(edited\)$/);
    });

    it("hides the decorative stars from screen readers", async () => {
        await renderSpot();
        for (const star of within(reviewItems()[0]).getAllByText("★", { exact: false })) {
            expect(star).toHaveAttribute("aria-hidden", "true");
        }
    });

    it("says when there are no reviews yet", async () => {
        await renderSpot("/spots/7", spotHandlers({ ...PIZZA, reviewCount: 0, averageRating: null }, []));
        expect(screen.getByText("No one has reviewed this spot yet.")).toBeInTheDocument();
        expect(screen.queryByRole("list")).not.toBeInTheDocument();
    });
});

describe("Spot page: when things go wrong", () => {
    it("says Spot not found for a spot that doesn't exist", async () => {
        await renderSpot("/spots/999", {
            "GET /spots/999": { status: 404, body: { error: "Spot not found." } },
            "GET /spots/999/reviews": { status: 404, body: { error: "Spot not found." } },
        });
        expect(screen.getByRole("heading", { level: 1, name: "Spot not found" })).toBeInTheDocument();
        expect(within(screen.getByRole("main")).getByRole("link", { name: "Browse spots" })).toHaveAttribute("href", "/");
    });

    it("says Spot not found for an id that isn't a number", async () => {
        await renderSpot("/spots/abc", {
            "GET /spots/abc": { status: 400, body: { error: "Spot id must be a positive whole number." } },
            "GET /spots/abc/reviews": { status: 400, body: { error: "Spot id must be a positive whole number." } },
        });
        expect(screen.getByRole("heading", { level: 1, name: "Spot not found" })).toBeInTheDocument();
    });

    it("keeps an id with a slash in it as one part of the API path", async () => {
        // /spots/1%2Freviews: the id is "1/reviews", which must not turn into
        // a request for spot 1's reviews.
        await renderSpot("/spots/1%2Freviews", {
            "GET /spots/1%2Freviews": { status: 400, body: { error: "Spot id must be a positive whole number." } },
            "GET /spots/1%2Freviews/reviews": { status: 400, body: { error: "Spot id must be a positive whole number." } },
        });
        expect(screen.getByRole("heading", { level: 1, name: "Spot not found" })).toBeInTheDocument();
    });

    it("shows an error, not half a page, when only the reviews fail", async () => {
        await renderSpot("/spots/7", { "GET /spots/7": ok(PIZZA), "GET /spots/7/reviews": OFFLINE });
        expect(screen.getByRole("heading", { level: 1, name: "Couldn't load this spot" })).toBeInTheDocument();
        expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
        expect(screen.queryByText("Joe's Pizza")).not.toBeInTheDocument();
    });

    it.each([502, 503, 504])("treats a %i from the proxy as can't reach the server", async (status) => {
        await renderSpot("/spots/7", { "GET /spots/7": { status }, "GET /spots/7/reviews": { status } });
        expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server.");
    });

    it("shows a general message for a server error", async () => {
        await renderSpot("/spots/7", {
            "GET /spots/7": { status: 500, body: { error: "Internal server error." } },
            "GET /spots/7/reviews": ok([]),
        });
        expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong loading this spot. Please try again.");
    });

    it("tries again when asked", async () => {
        const user = userEvent.setup();
        let calls = 0;
        await renderSpot("/spots/7", {
            "GET /spots/7": () => (++calls === 1 ? OFFLINE : ok(PIZZA)),
            "GET /spots/7/reviews": ok([NEWER]),
        });
        await user.click(screen.getByRole("button", { name: "Try again" }));

        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
        expect(calls).toBe(2);
    });
});

describe("Spot page: moving between spots", () => {
    it("shows Loading, not the old spot, while the next spot loads", async () => {
        const user = userEvent.setup();
        const PARK = { ...PIZZA, id: 3, name: "Quiet Park" };
        const slowPark = deferred();
        fakeApi({
            "GET /auth/me": { status: 401, body: { error: "Sign in required." } },
            ...spotHandlers(PIZZA, []),
            "GET /spots/3": () => slowPark.promise,
            "GET /spots/3/reviews": ok([]),
        });
        render(
            <MemoryRouter initialEntries={["/spots/7"]}>
                <AuthProvider>
                    <App />
                    <Link to="/spots/3">go to spot 3</Link>
                </AuthProvider>
            </MemoryRouter>,
        );
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();

        await user.click(screen.getByRole("link", { name: "go to spot 3" }));
        expect(await screen.findByText("Loading spot…")).toBeInTheDocument();
        expect(screen.queryByText("Joe's Pizza")).not.toBeInTheDocument();

        slowPark.resolve(ok(PARK));
        expect(await screen.findByRole("heading", { level: 1, name: "Quiet Park" })).toBeInTheDocument();
    });

    it("ignores a slow answer for the spot you just left", async () => {
        const user = userEvent.setup();
        const PARK = { ...PIZZA, id: 3, name: "Quiet Park" };
        const slowPizza = deferred();
        fakeApi({
            "GET /auth/me": { status: 401, body: { error: "Sign in required." } },
            "GET /spots/7": () => slowPizza.promise,
            "GET /spots/7/reviews": ok([]),
            ...spotHandlers(PARK, []),
        });
        // In the browser this is Back/Forward between two spot pages: the
        // same page component stays on screen and only the id changes.
        render(
            <MemoryRouter initialEntries={["/spots/7"]}>
                <AuthProvider>
                    <App />
                    <Link to="/spots/3">go to spot 3</Link>
                </AuthProvider>
            </MemoryRouter>,
        );

        await user.click(screen.getByRole("link", { name: "go to spot 3" }));
        expect(await screen.findByRole("heading", { level: 1, name: "Quiet Park" })).toBeInTheDocument();

        slowPizza.resolve(ok(PIZZA)); // spot 7's answer turns up late
        await new Promise((r) => setTimeout(r, 20));
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Quiet Park");
    });
});
