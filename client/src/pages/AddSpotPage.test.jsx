import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router";
import App from "../App.jsx";
import AuthProvider from "../auth/AuthProvider.jsx";
import { CATEGORIES } from "../spots/categories.js";
import { DRE, bodiesSentTo, fakeApi, renderApp } from "../test/render-app.jsx";

const NEW_SPOT = {
    id: 42,
    name: "Joe's Pizza",
    category: "Restaurant",
    address: "1 Main St",
    createdAt: "2026-12-06T12:00:00.000Z",
    createdBy: { id: DRE.id, username: DRE.username },
    reviewCount: 0,
    averageRating: null,
    isHotspot: false,
};
// What the new spot's page asks for after the redirect.
const NEW_SPOT_PAGE = {
    "GET /spots/42": { status: 200, body: NEW_SPOT },
    "GET /spots/42/reviews": { status: 200, body: [] },
};
const OFFLINE = new TypeError("Failed to fetch");
const NOT_LOGGED_IN = { status: 401, body: { error: "Sign in required." } };

function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

function main() {
    return within(screen.getByRole("main"));
}

// Types into each field that has a value, then presses Add spot.
async function fillAndSubmit(user, { name = "  Joe's Pizza ", category = "Restaurant", address = "1 Main St" } = {}) {
    if (name) await user.type(screen.getByLabelText("Name"), name);
    if (category) await user.selectOptions(screen.getByLabelText("Category"), category);
    if (address) await user.type(screen.getByLabelText("Address"), address);
    await user.click(screen.getByRole("button", { name: "Add spot" }));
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

describe("Add a spot: who can see the form", () => {
    it("shows Loading while it's still asking who's logged in", async () => {
        const me = deferred();
        fakeApi({ "GET /auth/me": () => me.promise });
        render(
            <MemoryRouter initialEntries={["/spots/new"]}>
                <AuthProvider>
                    <App />
                </AuthProvider>
            </MemoryRouter>,
        );

        expect(screen.getByRole("status")).toHaveTextContent("Loading…");
        expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
        expect(screen.queryByText(/to add a spot/)).not.toBeInTheDocument();

        me.resolve({ status: 200, body: DRE });
        expect(await screen.findByLabelText("Name")).toBeInTheDocument();
    });

    it("asks someone logged out to log in or sign up, with no form", async () => {
        await renderApp("/spots/new");

        expect(screen.getByRole("heading", { level: 1, name: "Add a spot" })).toBeInTheDocument();
        expect(main().getByText(/to add a spot\.$/)).toBeInTheDocument();
        expect(main().getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
        expect(main().getByRole("link", { name: "sign up" })).toHaveAttribute("href", "/signup");
        expect(screen.queryByRole("button", { name: "Add spot" })).not.toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("brings them back to the form after logging in", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            handlers: { "POST /auth/login": { status: 200, body: { token: "t", user: DRE } } },
        });

        await user.click(main().getByRole("link", { name: "Log in" }));
        await user.type(screen.getByLabelText("Email"), "dre@example.com");
        await user.type(screen.getByLabelText("Password"), "correct horse battery");
        await user.click(screen.getByRole("button", { name: "Log in" }));

        expect(await screen.findByLabelText("Name")).toBeInTheDocument();
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Add a spot");
    });

    it("brings them back after signing up, even via Log in → Create an account", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            handlers: {
                "POST /auth/signup": { status: 201, body: DRE },
                "POST /auth/login": { status: 200, body: { token: "t", user: DRE } },
            },
        });

        await user.click(main().getByRole("link", { name: "Log in" }));
        await user.click(screen.getByRole("link", { name: "Create an account" }));
        await user.type(screen.getByLabelText("Email"), "dre@example.com");
        await user.type(screen.getByLabelText("Username"), "dre");
        await user.type(screen.getByLabelText("Password"), "correct horse battery");
        await user.click(screen.getByRole("button", { name: "Sign up" }));

        expect(await screen.findByLabelText("Name")).toBeInTheDocument();
    });

    it("brings them back after Sign up → Log in too", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            handlers: { "POST /auth/login": { status: 200, body: { token: "t", user: DRE } } },
        });

        await user.click(main().getByRole("link", { name: "sign up" }));
        await user.click(main().getByRole("link", { name: "Log in" }));
        await user.type(screen.getByLabelText("Email"), "dre@example.com");
        await user.type(screen.getByLabelText("Password"), "correct horse battery");
        await user.click(screen.getByRole("button", { name: "Log in" }));

        expect(await screen.findByLabelText("Name")).toBeInTheDocument();
    });
});

describe("Add a spot: the form", () => {
    it("has a name, a category list and an address", async () => {
        await renderApp("/spots/new", { user: DRE });

        expect(screen.getByLabelText("Name")).toHaveAttribute("maxlength", "100");
        expect(screen.getByLabelText("Address")).toHaveAttribute("maxlength", "200");
        const category = screen.getByLabelText("Category");
        expect(category).toHaveValue("");
        const options = within(category).getAllByRole("option");
        expect(options.map((o) => o.textContent)).toEqual(["Choose a category", ...CATEGORIES]);
        expect(options[0]).toHaveValue("");
    });

    it("sends the spot as typed, then shows the new spot's page", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/spots/new", {
            user: DRE,
            handlers: { "POST /spots": { status: 201, body: NEW_SPOT }, ...NEW_SPOT_PAGE },
        });

        await fillAndSubmit(user);

        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
        // The server trims; the client doesn't second-guess it.
        expect(bodiesSentTo(fetchMock, "POST", "/spots")).toEqual([
            { name: "  Joe's Pizza ", category: "Restaurant", address: "1 Main St" },
        ]);
    });

    it("replaces the form in the history, so Back skips it", async () => {
        const user = userEvent.setup();
        fakeApi({
            "GET /auth/me": { status: 200, body: DRE },
            "GET /spots": { status: 200, body: [] },
            "POST /spots": { status: 201, body: NEW_SPOT },
            ...NEW_SPOT_PAGE,
        });
        render(
            <MemoryRouter initialEntries={["/", "/spots/new"]} initialIndex={1}>
                <AuthProvider>
                    <App />
                    <BackButton />
                </AuthProvider>
            </MemoryRouter>,
        );
        await screen.findByLabelText("Name");

        await fillAndSubmit(user);
        await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" });
        await user.click(screen.getByRole("button", { name: "Back" }));

        expect(await screen.findByRole("heading", { level: 1, name: "Browse spots" })).toBeInTheDocument();
    });

    it("after a log-in detour, Back from the new spot still goes to the page before the form", async () => {
        const user = userEvent.setup();
        fakeApi({
            "GET /auth/me": NOT_LOGGED_IN,
            "GET /spots": { status: 200, body: [] },
            "POST /auth/login": { status: 200, body: { token: "t", user: DRE } },
            "POST /spots": { status: 201, body: NEW_SPOT },
            ...NEW_SPOT_PAGE,
        });
        render(
            <MemoryRouter initialEntries={["/", "/spots/new"]} initialIndex={1}>
                <AuthProvider>
                    <App />
                    <BackButton />
                </AuthProvider>
            </MemoryRouter>,
        );
        await user.click(await main().findByRole("link", { name: "Log in" }));
        await user.type(screen.getByLabelText("Email"), "dre@example.com");
        await user.type(screen.getByLabelText("Password"), "correct horse battery");
        await user.click(screen.getByRole("button", { name: "Log in" }));
        await screen.findByLabelText("Name");

        await fillAndSubmit(user);
        await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" });
        await user.click(screen.getByRole("button", { name: "Back" }));

        expect(await screen.findByRole("heading", { level: 1, name: "Browse spots" })).toBeInTheDocument();
    });

    it("after a sign-up detour, Back from the new spot still goes to the page before the form", async () => {
        const user = userEvent.setup();
        fakeApi({
            "GET /auth/me": NOT_LOGGED_IN,
            "GET /spots": { status: 200, body: [] },
            "POST /auth/signup": { status: 201, body: DRE },
            "POST /auth/login": { status: 200, body: { token: "t", user: DRE } },
            "POST /spots": { status: 201, body: NEW_SPOT },
            ...NEW_SPOT_PAGE,
        });
        render(
            <MemoryRouter initialEntries={["/", "/spots/new"]} initialIndex={1}>
                <AuthProvider>
                    <App />
                    <BackButton />
                </AuthProvider>
            </MemoryRouter>,
        );
        await user.click(await main().findByRole("link", { name: "sign up" }));
        await user.type(screen.getByLabelText("Email"), "dre@example.com");
        await user.type(screen.getByLabelText("Username"), "dre");
        await user.type(screen.getByLabelText("Password"), "correct horse battery");
        await user.click(screen.getByRole("button", { name: "Sign up" }));
        await screen.findByLabelText("Name");

        await fillAndSubmit(user);
        await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" });
        await user.click(screen.getByRole("button", { name: "Back" }));

        expect(await screen.findByRole("heading", { level: 1, name: "Browse spots" })).toBeInTheDocument();
    });

    it("disables the button while saving, so a double click adds one spot", async () => {
        const user = userEvent.setup();
        const reply = deferred();
        const { fetchMock } = await renderApp("/spots/new", {
            user: DRE,
            handlers: { "POST /spots": () => reply.promise, ...NEW_SPOT_PAGE },
        });

        await fillAndSubmit(user);
        const button = screen.getByRole("button", { name: "Adding spot…" });
        expect(button).toBeDisabled();
        await user.click(button);
        expect(bodiesSentTo(fetchMock, "POST", "/spots")).toHaveLength(1);

        reply.resolve({ status: 201, body: NEW_SPOT });
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
    });
});

describe("Add a spot: when it doesn't save", () => {
    it("shows each field's message next to that field, keeping what was typed", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                "POST /spots": {
                    status: 400,
                    body: { errors: { category: "Category is required.", address: "Address is required." } },
                },
            },
        });

        await fillAndSubmit(user, { category: "", address: "" });

        await screen.findByText("Address is required.");
        const category = screen.getByLabelText("Category");
        expect(category).toHaveAccessibleDescription("Category is required.");
        expect(category).toHaveAttribute("aria-invalid", "true");
        expect(screen.getByLabelText("Address")).toHaveAccessibleDescription("Address is required.");
        expect(screen.getByLabelText("Name")).not.toHaveAttribute("aria-invalid");
        expect(screen.getByLabelText("Name")).toHaveValue("  Joe's Pizza ");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Add spot" })).toBeEnabled();
    });

    it.each([
        ["the server can't be reached", OFFLINE, "Can't reach the server."],
        ["the proxy answers 502 (API down)", { status: 502 }, "Can't reach the server."],
        ["the server fails", { status: 500, body: { error: "Internal server error." } }, "Something went wrong. Please try again."],
    ])("says so when %s, keeping what was typed", async (_, reply, message) => {
        const user = userEvent.setup();
        await renderApp("/spots/new", { user: DRE, handlers: { "POST /spots": reply } });

        await fillAndSubmit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent(message);
        expect(screen.getByLabelText("Name")).toHaveValue("  Joe's Pizza ");
        expect(screen.getByLabelText("Category")).toHaveValue("Restaurant");
        expect(screen.getByLabelText("Address")).toHaveValue("1 Main St");
        expect(screen.getByRole("button", { name: "Add spot" })).toBeEnabled();
    });

    it("clears the old message as soon as the next try starts", async () => {
        const user = userEvent.setup();
        const second = deferred();
        let tries = 0;
        await renderApp("/spots/new", {
            user: DRE,
            handlers: { "POST /spots": () => (++tries === 1 ? OFFLINE : second.promise), ...NEW_SPOT_PAGE },
        });

        await fillAndSubmit(user);
        await screen.findByRole("alert");
        await user.click(screen.getByRole("button", { name: "Add spot" }));

        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
        second.resolve({ status: 201, body: NEW_SPOT });
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
    });

    it("says the login expired, shows logged out, and comes back here after logging in", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                "POST /spots": NOT_LOGGED_IN,
                "POST /auth/login": { status: 200, body: { token: "t", user: DRE } },
            },
        });

        await fillAndSubmit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent("Your login expired");
        expect(screen.getByRole("banner")).not.toHaveTextContent("Logged in as");
        expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();

        // The Log in page must not bounce them away as if still logged in.
        await user.click(main().getByRole("link", { name: "Log in" }));
        expect(await screen.findByRole("heading", { level: 1, name: "Log in" })).toBeInTheDocument();
        await user.type(screen.getByLabelText("Email"), "dre@example.com");
        await user.type(screen.getByLabelText("Password"), "correct horse battery");
        await user.click(screen.getByRole("button", { name: "Log in" }));

        expect(await screen.findByLabelText("Name")).toBeInTheDocument();
        expect(screen.queryByText(/Your login expired/)).not.toBeInTheDocument();
    });
});

// Place search (B1.3): find a real business and pick it.
const JOES_PLACE = {
    googlePlaceId: "ChIJjoes",
    name: "Joe's Pizza",
    address: "1 Main St, Chicago, IL 60601, USA",
    latitude: 41.88,
    longitude: -87.63,
};
const SALT_PLACE = {
    googlePlaceId: "ChIJsalt",
    name: "Salt & Straw",
    address: "838 NW 23rd Ave, Portland, OR 97210, USA",
    latitude: 45.53,
    longitude: -122.7,
};
const searchKey = (q) => `GET /places/search?q=${encodeURIComponent(q)}`;

async function searchFor(user, q) {
    await user.type(screen.getByLabelText("Business name and area"), q);
    await user.click(screen.getByRole("button", { name: "Search" }));
}

function results() {
    return within(screen.getByRole("list", { name: "Matching businesses" }));
}

describe("Add a spot: finding the business", () => {
    it("searches with what was typed and lists the matches", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/spots/new", {
            user: DRE,
            handlers: { [searchKey("pizza & more")]: { status: 200, body: [JOES_PLACE, SALT_PLACE] } },
        });

        await searchFor(user, "pizza & more");

        const buttons = await results().findAllByRole("button");
        expect(buttons.map((b) => b.textContent)).toEqual([
            "Joe's Pizza 1 Main St, Chicago, IL 60601, USA",
            "Salt & Straw 838 NW 23rd Ave, Portland, OR 97210, USA",
        ]);
        // & is encoded, so it can't start a second query parameter.
        expect(fetchMock.mock.calls.some(([url]) => url === "/api/places/search?q=pizza%20%26%20more")).toBe(true);
    });

    it("picking one fills in and locks the name and address, and the save sends its place fields", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("joes")]: { status: 200, body: [JOES_PLACE] },
                "POST /spots": { status: 201, body: NEW_SPOT },
                ...NEW_SPOT_PAGE,
            },
        });

        await searchFor(user, "joes");
        await user.click(await results().findByRole("button", { name: /Joe's Pizza/ }));

        // The line is split across elements (the name is bold), so match the whole paragraph.
        const pickedLine = screen.getByText((_, el) => el.tagName === "P" && el.textContent.startsWith("Picked:"));
        expect(pickedLine).toHaveTextContent("Picked: Joe's Pizza, 1 Main St, Chicago, IL 60601, USA");
        expect(screen.queryByRole("list", { name: "Matching businesses" })).not.toBeInTheDocument();
        expect(screen.getByLabelText("Name")).toHaveValue("Joe's Pizza");
        expect(screen.getByLabelText("Name")).toHaveAttribute("readonly");
        expect(screen.getByLabelText("Address")).toHaveValue("1 Main St, Chicago, IL 60601, USA");
        expect(screen.getByLabelText("Address")).toHaveAttribute("readonly");

        await user.selectOptions(screen.getByLabelText("Category"), "Restaurant");
        await user.click(screen.getByRole("button", { name: "Add spot" }));

        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "POST", "/spots")).toEqual([
            {
                name: "Joe's Pizza",
                category: "Restaurant",
                address: "1 Main St, Chicago, IL 60601, USA",
                googlePlaceId: "ChIJjoes",
                latitude: 41.88,
                longitude: -87.63,
            },
        ]);
    });

    it("Change clears the pick, unlocks the fields, keeps the category, and shows the matches again", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("joes")]: { status: 200, body: [JOES_PLACE, SALT_PLACE] },
                "POST /spots": { status: 201, body: NEW_SPOT },
                ...NEW_SPOT_PAGE,
            },
        });

        await searchFor(user, "joes");
        await user.selectOptions(screen.getByLabelText("Category"), "Cafe");
        await user.click(await results().findByRole("button", { name: /Joe's Pizza/ }));
        await user.click(screen.getByRole("button", { name: "Change" }));

        expect(screen.getByLabelText("Name")).toHaveValue("");
        expect(screen.getByLabelText("Name")).not.toHaveAttribute("readonly");
        expect(screen.getByLabelText("Address")).toHaveValue("");
        expect(screen.getByLabelText("Category")).toHaveValue("Cafe");
        expect(results().getAllByRole("button")).toHaveLength(2);

        // Typed by hand after Change: no place fields go with it.
        await user.type(screen.getByLabelText("Name"), "My Spot");
        await user.type(screen.getByLabelText("Address"), "2 Elm St");
        await user.click(screen.getByRole("button", { name: "Add spot" }));
        await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" });
        expect(bodiesSentTo(fetchMock, "POST", "/spots")).toEqual([
            { name: "My Spot", category: "Cafe", address: "2 Elm St" },
        ]);
    });

    it("says when nothing matched, and the form still works by hand", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", { user: DRE, handlers: { [searchKey("zzzz")]: { status: 200, body: [] } } });

        await searchFor(user, "zzzz");

        expect(await screen.findByText(/No businesses found/)).toBeInTheDocument();
        expect(screen.getByLabelText("Name")).not.toHaveAttribute("readonly");
    });

    it("shows Searching… while it waits, then the matches", async () => {
        const user = userEvent.setup();
        const slow = deferred();
        await renderApp("/spots/new", { user: DRE, handlers: { [searchKey("joes")]: () => slow.promise } });

        await searchFor(user, "joes");

        expect(screen.getByRole("status")).toHaveTextContent("Searching…");
        slow.resolve({ status: 200, body: [JOES_PLACE] });
        await screen.findByRole("list", { name: "Matching businesses" });
        expect(results().getByRole("button", { name: /Joe's Pizza/ })).toBeInTheDocument();
        expect(screen.queryByText("Searching…")).not.toBeInTheDocument();
    });

    it("shows only the newest search's matches when an older answer arrives late", async () => {
        const user = userEvent.setup();
        const slowFirst = deferred();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("pizza")]: () => slowFirst.promise,
                [searchKey("pizzasalt")]: { status: 200, body: [SALT_PLACE] },
            },
        });

        await searchFor(user, "pizza");
        // The first search is still waiting when the second one is sent.
        await user.type(screen.getByLabelText("Business name and area"), "salt");
        await user.click(screen.getByRole("button", { name: "Search" }));
        expect(await results().findByRole("button", { name: /Salt & Straw/ })).toBeInTheDocument();

        slowFirst.resolve({ status: 200, body: [JOES_PLACE] });
        await new Promise((r) => setTimeout(r, 20));
        expect(results().queryByRole("button", { name: /Joe's Pizza/ })).not.toBeInTheDocument();
        expect(results().getByRole("button", { name: /Salt & Straw/ })).toBeInTheDocument();
    });
});

describe("Add a spot: when finding the business doesn't work", () => {
    const UNAVAILABLE = "Business search isn't available right now. Enter the details below.";

    it.each([
        ["not set up yet (503)", { status: 503, body: { error: "Place search isn't set up yet." } }],
        ["Google failing (502)", { status: 502, body: { error: "Place search isn't available right now." } }],
        ["offline", OFFLINE],
    ])("says search isn't available when it's %s, and adding by hand still works", async (_, reply) => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("joes")]: reply,
                "POST /spots": { status: 201, body: NEW_SPOT },
                ...NEW_SPOT_PAGE,
            },
        });

        await searchFor(user, "joes");
        expect(await screen.findByRole("alert")).toHaveTextContent(UNAVAILABLE);

        await fillAndSubmit(user);
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "POST", "/spots")).toEqual([
            { name: "  Joe's Pizza ", category: "Restaurant", address: "1 Main St" },
        ]);
    });

    it("shows a general message for any other error", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: { [searchKey("joes")]: { status: 500, body: { error: "Something went wrong." } } },
        });

        await searchFor(user, "joes");
        expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong searching.");
    });

    it("shows the server's message on the search box for bad search text", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("a")]: { status: 400, body: { errors: { q: "Search text must be 2 to 100 characters." } } },
            },
        });

        await searchFor(user, "a");
        const box = screen.getByLabelText("Business name and area");
        expect(await screen.findByText("Search text must be 2 to 100 characters.")).toBeInTheDocument();
        expect(box).toHaveAttribute("aria-invalid", "true");
    });

    it("logs you out and says so when the login expired during a search", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", { user: DRE, handlers: { [searchKey("joes")]: NOT_LOGGED_IN } });

        await searchFor(user, "joes");

        expect(await screen.findByRole("alert")).toHaveTextContent("Your login expired");
        expect(screen.queryByLabelText("Business name and area")).not.toBeInTheDocument();
    });
});

describe("Add a spot: a place that's already on Hotspots", () => {
    it("says so and links to the existing spot", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("joes")]: { status: 200, body: [JOES_PLACE] },
                "POST /spots": { status: 409, body: { error: "This place is already on Hotspots.", spotId: 42 } },
                ...NEW_SPOT_PAGE,
            },
        });

        await searchFor(user, "joes");
        await user.click(await results().findByRole("button", { name: /Joe's Pizza/ }));
        await user.selectOptions(screen.getByLabelText("Category"), "Restaurant");
        await user.click(screen.getByRole("button", { name: "Add spot" }));

        const alert = await screen.findByRole("alert");
        expect(alert).toHaveTextContent("This place is already on Hotspots.");
        await user.click(within(alert).getByRole("link", { name: "See it on Hotspots" }));
        expect(await screen.findByRole("heading", { level: 1, name: "Joe's Pizza" })).toBeInTheDocument();
    });

    it("drops the link once you pick a different place", async () => {
        const user = userEvent.setup();
        await renderApp("/spots/new", {
            user: DRE,
            handlers: {
                [searchKey("joes")]: { status: 200, body: [JOES_PLACE, SALT_PLACE] },
                "POST /spots": { status: 409, body: { error: "This place is already on Hotspots.", spotId: 42 } },
            },
        });

        await searchFor(user, "joes");
        await user.click(await results().findByRole("button", { name: /Joe's Pizza/ }));
        await user.selectOptions(screen.getByLabelText("Category"), "Restaurant");
        await user.click(screen.getByRole("button", { name: "Add spot" }));
        await screen.findByRole("link", { name: "See it on Hotspots" });

        await user.click(screen.getByRole("button", { name: "Change" }));
        expect(screen.queryByRole("link", { name: "See it on Hotspots" })).not.toBeInTheDocument();
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
});
