import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, useNavigate } from "react-router";
import App from "../App.jsx";
import AuthProvider from "../auth/AuthProvider.jsx";
import { DRE, bodiesSentTo, fakeApi, renderApp } from "../test/render-app.jsx";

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

    it("links to Google Maps directions to the spot, in a new tab", async () => {
        await renderSpot();
        const link = screen.getByRole("link", { name: "Get directions (opens in a new tab)" });
        const url = new URL(link.getAttribute("href"));
        expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
        expect(url.searchParams.get("api")).toBe("1");
        expect(url.searchParams.get("destination")).toBe("Joe's Pizza, 1 Main St");
        expect(link).toHaveAttribute("target", "_blank");
        expect(link).toHaveAttribute("rel", "noopener noreferrer");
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

// ---- Your review (A5.6) ----

// DRE's own review of PIZZA.
const MINE = {
    id: 22,
    rating: 3,
    comment: "Decent.",
    createdAt: "2026-12-04T12:00:00.000Z",
    updatedAt: "2026-12-04T12:00:00.000Z",
    user: { id: DRE.id, username: DRE.username },
};
const NOT_LOGGED_IN = { status: 401, body: { error: "Sign in required." } };

// Renders spot 7 logged in as DRE (or logged out with user: null).
async function renderAsDre({ reviews = [NEWER], handlers = {}, user = DRE } = {}) {
    const result = await renderApp("/spots/7", { user, handlers: { ...spotHandlers(PIZZA, reviews), ...handlers } });
    await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" });
    return result;
}

// The "Your review" section, whichever heading it has right now.
function yourReview() {
    return within(screen.getByRole("region", { name: /^(Your review|Write a review|Edit your review)$/ }));
}

async function chooseRating(user, value) {
    await user.click(yourReview().getByRole("radio", { name: value }));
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

describe("Spot page: who sees which review section", () => {
    it("asks a logged-out visitor to log in or sign up", async () => {
        await renderAsDre({ user: null });
        const section = yourReview();
        expect(screen.getByRole("region", { name: "Your review" })).toBeInTheDocument();
        expect(section.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
        expect(section.getByRole("link", { name: "sign up" })).toHaveAttribute("href", "/signup");
        expect(section.queryByRole("group", { name: "Rating" })).not.toBeInTheDocument();
    });

    it("gives a logged-in user with no review an empty form", async () => {
        await renderAsDre();
        expect(screen.getByRole("region", { name: "Write a review" })).toBeInTheDocument();
        const radios = within(yourReview().getByRole("group", { name: "Rating" })).getAllByRole("radio");
        expect(radios.map((r) => r.value)).toEqual(["1", "2", "3", "4", "5"]);
        for (const radio of radios) expect(radio).not.toBeChecked();
        expect(yourReview().getByLabelText("Comment (optional)")).toHaveValue("");
        expect(yourReview().getByRole("button", { name: "Post review" })).toBeEnabled();
        expect(yourReview().queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
    });

    it("reads the rating hint along with the group", async () => {
        await renderAsDre();
        expect(yourReview().getByRole("group", { name: "Rating" })).toHaveAccessibleDescription("1 is poor, 5 is great.");
    });

    it("limits the comment to 1,000 characters", async () => {
        await renderAsDre();
        expect(yourReview().getByLabelText("Comment (optional)")).toHaveAttribute("maxlength", "1000");
    });

    it("doesn't count someone else's review as yours", async () => {
        await renderAsDre({ reviews: [NEWER, OLDER_EDITED] });
        expect(screen.getByRole("region", { name: "Write a review" })).toBeInTheDocument();
    });

    it("shows your review with an Edit button instead of the form", async () => {
        await renderAsDre({ reviews: [NEWER, MINE] });
        const section = yourReview();
        expect(screen.getByRole("region", { name: "Your review" })).toBeInTheDocument();
        expect(section.getByRole("article")).toHaveTextContent(/^dre · ★ 3 \/ 5 · Dec 4, 2026Decent\.$/);
        expect(section.getByRole("button", { name: "Edit your review" })).toBeInTheDocument();
        expect(section.queryByRole("group", { name: "Rating" })).not.toBeInTheDocument();
    });

    it("shows the spot, and no review section yet, while it's still asking who's logged in", async () => {
        const slowMe = deferred();
        fakeApi({ "GET /auth/me": () => slowMe.promise, ...spotHandlers(PIZZA, [NEWER, MINE]) });
        render(
            <MemoryRouter initialEntries={["/spots/7"]}>
                <AuthProvider>
                    <App />
                </AuthProvider>
            </MemoryRouter>,
        );
        // The spot answered first: the page is up, with no log-in prompt or form
        // that might be wrong a moment later.
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { level: 2, name: "Reviews" })).toBeInTheDocument();
        expect(screen.queryByRole("region")).not.toBeInTheDocument();

        slowMe.resolve(ok(DRE));
        expect(await screen.findByRole("button", { name: "Edit your review" })).toBeInTheDocument();
    });

    it("fills the edit form with your review, and Cancel goes back without saving", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderAsDre({ reviews: [MINE] });
        await user.click(yourReview().getByRole("button", { name: "Edit your review" }));

        expect(screen.getByRole("region", { name: "Edit your review" })).toBeInTheDocument();
        expect(yourReview().getByRole("radio", { name: "3" })).toBeChecked();
        expect(yourReview().getByLabelText("Comment (optional)")).toHaveValue("Decent.");
        expect(yourReview().getByRole("button", { name: "Save changes" })).toBeInTheDocument();

        await user.click(yourReview().getByRole("button", { name: "Cancel" }));
        expect(screen.getByRole("region", { name: "Your review" })).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "PUT", "/spots/7/reviews/22")).toEqual([]);
    });

    it("fills an empty comment box when your review has no comment", async () => {
        const user = userEvent.setup();
        await renderAsDre({ reviews: [{ ...MINE, comment: null }] });
        await user.click(yourReview().getByRole("button", { name: "Edit your review" }));
        expect(yourReview().getByLabelText("Comment (optional)")).toHaveValue("");
    });
});

describe("Spot page: writing and editing a review", () => {
    it("posts the rating as a number, then shows your review and adds it to the top of the list", async () => {
        const user = userEvent.setup();
        const saved = { ...MINE, rating: 4, comment: "Great crust." };
        // Like the real server: once the review is saved, the list includes it.
        let reviews = [NEWER];
        const { fetchMock } = await renderAsDre({
            handlers: {
                "GET /spots/7/reviews": () => ok(reviews),
                "POST /spots/7/reviews": () => {
                    reviews = [saved, NEWER];
                    return { status: 201, body: saved };
                },
            },
        });
        await chooseRating(user, "4");
        await user.type(yourReview().getByLabelText("Comment (optional)"), "Great crust.");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        expect(await screen.findByRole("region", { name: "Your review" })).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "POST", "/spots/7/reviews")).toEqual([{ rating: 4, comment: "Great crust." }]);
        expect(yourReview().getByRole("article")).toHaveTextContent(/^dre · ★ 4 \/ 5/);
        const items = reviewItems();
        expect(items[0]).toHaveTextContent("Great crust.");
        expect(items[1]).toHaveTextContent("sam");
    });

    it("fetches the fresh rating after saving, without showing Loading", async () => {
        const user = userEvent.setup();
        const fresh = deferred();
        let spotCalls = 0;
        await renderAsDre({
            handlers: {
                "GET /spots/7": () => (++spotCalls === 1 ? ok(PIZZA) : fresh.promise),
                "POST /spots/7/reviews": { status: 201, body: MINE },
            },
        });
        await chooseRating(user, "3");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));
        await screen.findByRole("region", { name: "Your review" });

        // The refresh is on its way: the page stays, no Loading.
        expect(spotCalls).toBe(2);
        expect(screen.queryByText("Loading spot…")).not.toBeInTheDocument();
        expect(screen.getByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();

        fresh.resolve(ok({ ...PIZZA, reviewCount: 3, averageRating: 4, isHotspot: true }));
        expect(await screen.findByText(/4\.0 \/ 5 · 3 reviews$/)).toBeInTheDocument();
        expect(screen.getByText("Hotspot")).toBeInTheDocument();
    });

    it("keeps the page and your saved review when the refresh fails", async () => {
        const user = userEvent.setup();
        let spotCalls = 0;
        await renderAsDre({
            handlers: {
                "GET /spots/7": () => (++spotCalls === 1 ? ok(PIZZA) : OFFLINE),
                "POST /spots/7/reviews": { status: 201, body: MINE },
            },
        });
        await chooseRating(user, "3");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));
        await screen.findByRole("region", { name: "Your review" });
        await new Promise((r) => setTimeout(r, 20));

        expect(spotCalls).toBe(2);
        expect(screen.queryByRole("heading", { name: "Couldn't load this spot" })).not.toBeInTheDocument();
        expect(yourReview().getByText("Decent.")).toBeInTheDocument();
        expect(reviewItems()[0]).toHaveTextContent("Decent.");
    });

    it("saves an edit with PUT and updates the review where it is in the list", async () => {
        const user = userEvent.setup();
        const edited = { ...MINE, rating: 5, comment: "Better than I thought.", updatedAt: "2026-12-05T12:00:00.000Z" };
        let reviews = [NEWER, MINE];
        const { fetchMock } = await renderAsDre({
            handlers: {
                "GET /spots/7/reviews": () => ok(reviews),
                "PUT /spots/7/reviews/22": () => {
                    reviews = [NEWER, edited];
                    return ok(edited);
                },
            },
        });
        await user.click(yourReview().getByRole("button", { name: "Edit your review" }));
        await chooseRating(user, "5");
        const comment = yourReview().getByLabelText("Comment (optional)");
        await user.clear(comment);
        await user.type(comment, "Better than I thought.");
        await user.click(yourReview().getByRole("button", { name: "Save changes" }));

        expect(await screen.findByRole("region", { name: "Your review" })).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "PUT", "/spots/7/reviews/22")).toEqual([
            { rating: 5, comment: "Better than I thought." },
        ]);
        expect(bodiesSentTo(fetchMock, "POST", "/spots/7/reviews")).toEqual([]);
        const items = reviewItems();
        expect(items).toHaveLength(2);
        expect(items[1]).toHaveTextContent(/^dre · ★ 5 \/ 5 · Dec 4, 2026 \(edited\)Better than I thought\.$/);
    });

    it("sends no rating as null and shows the server's message on the rating", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderAsDre({
            handlers: {
                "POST /spots/7/reviews": { status: 400, body: { errors: { rating: "Rating is required." } } },
            },
        });
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        expect(await yourReview().findByText("Rating is required.")).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "POST", "/spots/7/reviews")).toEqual([{ rating: null, comment: "" }]);
        const group = yourReview().getByRole("group", { name: "Rating" });
        expect(group).toHaveAccessibleDescription("1 is poor, 5 is great. Rating is required.");
        for (const radio of within(group).getAllByRole("radio")) expect(radio).toHaveAttribute("aria-invalid", "true");
    });

    it("shows the server's message on the comment", async () => {
        const user = userEvent.setup();
        await renderAsDre({
            handlers: {
                "POST /spots/7/reviews": {
                    status: 400,
                    body: { errors: { comment: "Comment must be at most 1000 characters." } },
                },
            },
        });
        await chooseRating(user, "2");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        const comment = yourReview().getByLabelText("Comment (optional)");
        expect(await yourReview().findByText("Comment must be at most 1000 characters.")).toBeInTheDocument();
        expect(comment).toHaveAttribute("aria-invalid", "true");
        for (const radio of yourReview().getAllByRole("radio")) expect(radio).not.toHaveAttribute("aria-invalid");
    });

    it("disables the button while saving, so a double click posts one review", async () => {
        const user = userEvent.setup();
        const reply = deferred();
        const { fetchMock } = await renderAsDre({ handlers: { "POST /spots/7/reviews": () => reply.promise } });
        await chooseRating(user, "4");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        const button = yourReview().getByRole("button", { name: "Saving…" });
        expect(button).toBeDisabled();
        await user.click(button);
        expect(bodiesSentTo(fetchMock, "POST", "/spots/7/reviews")).toHaveLength(1);

        reply.resolve({ status: 201, body: MINE });
        expect(await screen.findByRole("region", { name: "Your review" })).toBeInTheDocument();
    });
});

describe("Spot page: when saving a review goes wrong", () => {
    it("logs you out and says so when your login expired", async () => {
        const user = userEvent.setup();
        await renderAsDre({ handlers: { "POST /spots/7/reviews": NOT_LOGGED_IN } });
        await chooseRating(user, "4");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        expect(await screen.findByRole("region", { name: "Your review" })).toBeInTheDocument();
        expect(yourReview().getByRole("alert")).toHaveTextContent(
            "Your login expired before the review was saved. Log in again to save it.",
        );
        expect(yourReview().getByRole("link", { name: "Log in" })).toBeInTheDocument();
        // The header has caught up, too.
        expect(within(screen.getByRole("navigation", { name: "Account" })).getByRole("link", { name: "Log in" })).toBeInTheDocument();
    });

    it("shows your existing review when you'd already reviewed it in another tab", async () => {
        const user = userEvent.setup();
        let reviewCalls = 0;
        await renderAsDre({
            handlers: {
                "GET /spots/7/reviews": () => (++reviewCalls === 1 ? ok([NEWER]) : ok([NEWER, MINE])),
                "POST /spots/7/reviews": { status: 409, body: { error: "You've already reviewed this spot." } },
            },
        });
        await chooseRating(user, "4");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        expect(await yourReview().findByRole("button", { name: "Edit your review" })).toBeInTheDocument();
        expect(yourReview().getByRole("alert")).toHaveTextContent("You've already reviewed this spot.");
        expect(yourReview().getByText("Decent.")).toBeInTheDocument();
    });

    it("shows the already-reviewed message straight away, before the reviews come back", async () => {
        const user = userEvent.setup();
        const slowReviews = deferred();
        let reviewCalls = 0;
        await renderAsDre({
            handlers: {
                "GET /spots/7/reviews": () => (++reviewCalls === 1 ? ok([NEWER]) : slowReviews.promise),
                "POST /spots/7/reviews": { status: 409, body: { error: "You've already reviewed this spot." } },
            },
        });
        await chooseRating(user, "4");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        // The refresh hasn't answered yet: the form is still up, with the message.
        expect(await yourReview().findByRole("alert")).toHaveTextContent("You've already reviewed this spot.");
        expect(screen.getByRole("region", { name: "Write a review" })).toBeInTheDocument();

        slowReviews.resolve(ok([NEWER, MINE]));
        expect(await yourReview().findByRole("button", { name: "Edit your review" })).toBeInTheDocument();
    });

    it("clears that message when you start editing", async () => {
        const user = userEvent.setup();
        let reviewCalls = 0;
        await renderAsDre({
            handlers: {
                "GET /spots/7/reviews": () => (++reviewCalls === 1 ? ok([]) : ok([MINE])),
                "POST /spots/7/reviews": { status: 409, body: { error: "You've already reviewed this spot." } },
            },
        });
        await chooseRating(user, "4");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));
        await user.click(await yourReview().findByRole("button", { name: "Edit your review" }));

        expect(yourReview().queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
        [403, "You can only edit your own review."],
        [404, "Review not found."],
    ])("shows the server's own message for a %i", async (status, error) => {
        const user = userEvent.setup();
        await renderAsDre({
            reviews: [MINE],
            handlers: { "PUT /spots/7/reviews/22": { status, body: { error } } },
        });
        await user.click(yourReview().getByRole("button", { name: "Edit your review" }));
        await user.click(yourReview().getByRole("button", { name: "Save changes" }));

        expect(await yourReview().findByRole("alert")).toHaveTextContent(error);
        expect(screen.getByRole("region", { name: "Edit your review" })).toBeInTheDocument();
    });

    it("keeps what you typed when the server can't be reached", async () => {
        const user = userEvent.setup();
        await renderAsDre({ handlers: { "POST /spots/7/reviews": OFFLINE } });
        await chooseRating(user, "4");
        await user.type(yourReview().getByLabelText("Comment (optional)"), "Great crust.");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        expect(await yourReview().findByRole("alert")).toHaveTextContent("Can't reach the server.");
        expect(yourReview().getByRole("radio", { name: "4" })).toBeChecked();
        expect(yourReview().getByLabelText("Comment (optional)")).toHaveValue("Great crust.");
        expect(yourReview().getByRole("button", { name: "Post review" })).toBeEnabled();
    });

    it("shows a general message for a server error", async () => {
        const user = userEvent.setup();
        await renderAsDre({
            handlers: { "POST /spots/7/reviews": { status: 500, body: { error: "Internal server error." } } },
        });
        await chooseRating(user, "4");
        await user.click(yourReview().getByRole("button", { name: "Post review" }));

        expect(await yourReview().findByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
    });
});

describe("Spot page: logging in to review", () => {
    it.each([
        ["Log in", async (user) => {
            await user.type(screen.getByLabelText("Email"), "dre@example.com");
            await user.type(screen.getByLabelText("Password"), "correct horse battery");
            await user.click(screen.getByRole("button", { name: "Log in" }));
        }],
        ["sign up", async (user) => {
            await user.type(screen.getByLabelText("Email"), "dre@example.com");
            await user.type(screen.getByLabelText("Username"), "dre");
            await user.type(screen.getByLabelText("Password"), "correct horse battery");
            await user.click(screen.getByRole("button", { name: "Sign up" }));
        }],
    ])("%s brings you back to the form, and Back then leaves the spot", async (linkName, finish) => {
        const user = userEvent.setup();
        fakeApi({
            "GET /auth/me": NOT_LOGGED_IN,
            "GET /spots": ok([]),
            "POST /auth/signup": { status: 201, body: DRE },
            "POST /auth/login": ok({ token: "t", user: DRE }),
            ...spotHandlers(PIZZA, [NEWER]),
        });
        render(
            <MemoryRouter initialEntries={["/", "/spots/7"]} initialIndex={1}>
                <AuthProvider>
                    <App />
                    <BackButton />
                </AuthProvider>
            </MemoryRouter>,
        );
        await screen.findByRole("region", { name: "Your review" });
        await user.click(yourReview().getByRole("link", { name: linkName }));
        await finish(user);

        expect(await screen.findByRole("region", { name: "Write a review" })).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Back" }));
        expect(await screen.findByRole("heading", { level: 1, name: "Browse spots" })).toBeInTheDocument();
    });
});
