import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import App from "../App.jsx";
import AuthProvider from "./AuthProvider.jsx";
import { useAuth } from "./auth-context.js";
import { DRE, bodiesSentTo, fakeApi, renderApp } from "../test/render-app.jsx";

const WRONG_LOGIN = { status: 401, body: { error: "Wrong email or password." } };
const OFFLINE = new TypeError("Failed to fetch");

function pageHeading() {
    return screen.getByRole("heading", { level: 1 });
}

// After a login, signup or logout the page changes a moment later (React
// Router's <Navigate> and navigate() update after the current render), so
// wait for Browse instead of checking right away.
async function expectBrowsePage() {
    expect(await screen.findByRole("heading", { level: 1, name: "Browse spots" })).toBeInTheDocument();
}

function account() {
    return screen.getByRole("banner"); // the <header>
}

// Resolves a fake API reply only when the test says so, to look at the
// "waiting" state in between.
function deferred() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

describe("header", () => {
    it("offers Log in and Sign up when nobody is logged in", async () => {
        await renderApp("/");

        const nav = screen.getByRole("navigation", { name: "Account" });
        expect(within(nav).getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
        expect(within(nav).getByRole("link", { name: "Sign up" })).toHaveAttribute("href", "/signup");
        expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();
    });

    it("shows who is logged in and a Log out button", async () => {
        await renderApp("/", { user: DRE });

        expect(account()).toHaveTextContent("Logged in as dre");
        expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "Sign up" })).not.toBeInTheDocument();
    });

    it("shows neither while it's still asking the server", async () => {
        const reply = deferred();
        fakeApi({ "GET /auth/me": () => reply.promise });
        render(
            <MemoryRouter>
                <AuthProvider>
                    <App />
                </AuthProvider>
            </MemoryRouter>,
        );

        expect(screen.queryByRole("link", { name: "Log in" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Log out" })).not.toBeInTheDocument();

        reply.resolve({ status: 200, body: DRE });
        expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
    });

    it("falls back to logged out when the server can't be reached", async () => {
        await renderApp("/", { handlers: { "GET /auth/me": OFFLINE } });

        expect(screen.getByRole("link", { name: "Log in" })).toBeInTheDocument();
    });

    it("logs out: tells the server, shows Log in again and goes to Browse", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/hotspots", {
            user: DRE,
            handlers: { "POST /auth/logout": { status: 204 } },
        });

        await user.click(screen.getByRole("button", { name: "Log out" }));

        expect(await screen.findByRole("link", { name: "Log in" })).toBeInTheDocument();
        expect(bodiesSentTo(fetchMock, "POST", "/auth/logout")).toHaveLength(1);
        expect(account()).not.toHaveTextContent("Logged in as");
        await expectBrowsePage();
    });

    it("stays logged in and says so when logout can't reach the server", async () => {
        const user = userEvent.setup();
        await renderApp("/", { user: DRE, handlers: { "POST /auth/logout": OFFLINE } });

        await user.click(screen.getByRole("button", { name: "Log out" }));

        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't log out");
        expect(account()).toHaveTextContent("Logged in as dre");
    });

    it.each([502, 503, 504])("stays logged in when logout gets a %i from the proxy", async (status) => {
        // Vite's dev proxy answers 502 when the API is down: the cookie was
        // never cleared, so showing "logged out" would be wrong.
        const user = userEvent.setup();
        await renderApp("/", { user: DRE, handlers: { "POST /auth/logout": { status } } });

        await user.click(screen.getByRole("button", { name: "Log out" }));

        expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't log out");
        expect(account()).toHaveTextContent("Logged in as dre");
    });
});

describe("log in page", () => {
    async function fillAndSubmit(user, { email = "dre@example.com", password = "correct horse battery" } = {}) {
        if (email) await user.type(screen.getByLabelText("Email"), email);
        if (password) await user.type(screen.getByLabelText("Password"), password);
        await user.click(screen.getByRole("button", { name: "Log in" }));
    }

    it("logs in, then shows Browse with the user in the header", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/login", {
            handlers: { "POST /auth/login": { status: 200, body: { token: "ignored", user: DRE } } },
        });

        await fillAndSubmit(user);

        expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
        await expectBrowsePage();
        expect(account()).toHaveTextContent("Logged in as dre");
        expect(bodiesSentTo(fetchMock, "POST", "/auth/login")).toEqual([
            { email: "dre@example.com", password: "correct horse battery" },
        ]);
    });

    it("shows the server's message for a wrong email or password and stays on the page", async () => {
        const user = userEvent.setup();
        await renderApp("/login", { handlers: { "POST /auth/login": WRONG_LOGIN } });

        await fillAndSubmit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent("Wrong email or password.");
        expect(pageHeading()).toHaveTextContent("Log in");
        expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
    });

    it("shows each field's message next to that field", async () => {
        const user = userEvent.setup();
        await renderApp("/login", {
            handlers: {
                "POST /auth/login": {
                    status: 400,
                    body: { errors: { email: "Email is required.", password: "Password is required." } },
                },
            },
        });

        await fillAndSubmit(user, { email: "", password: "" });

        const email = await screen.findByLabelText("Email");
        await screen.findByText("Email is required.");
        expect(email).toHaveAccessibleDescription("Email is required.");
        expect(email).toHaveAttribute("aria-invalid", "true");
        expect(screen.getByLabelText("Password")).toHaveAccessibleDescription("Password is required.");
        expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("clears the old message as soon as the next try starts", async () => {
        const user = userEvent.setup();
        const secondReply = deferred();
        let tries = 0;
        await renderApp("/login", {
            handlers: { "POST /auth/login": () => (++tries === 1 ? WRONG_LOGIN : secondReply.promise) },
        });

        await fillAndSubmit(user);
        await screen.findByRole("alert");
        await user.click(screen.getByRole("button", { name: "Log in" }));

        // Still waiting on the second try: the first try's message must be gone.
        expect(screen.getByRole("button", { name: "Logging in..." })).toBeDisabled();
        expect(screen.queryByText("Wrong email or password.")).not.toBeInTheDocument();

        secondReply.resolve({ status: 200, body: { token: "t", user: DRE } });
        expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
    });

    it.each([
        ["the server can't be reached", OFFLINE, "Can't reach the server."],
        ["the proxy answers 502 (API down)", { status: 502 }, "Can't reach the server."],
        ["the server fails", { status: 500, body: { error: "Something went wrong." } }, "Something went wrong. Please try again."],
    ])("says so when %s", async (_, reply, message) => {
        const user = userEvent.setup();
        await renderApp("/login", { handlers: { "POST /auth/login": reply } });

        await fillAndSubmit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent(message);
    });

    it("disables the button while logging in, so it can't be sent twice", async () => {
        const user = userEvent.setup();
        const reply = deferred();
        await renderApp("/login", { handlers: { "POST /auth/login": () => reply.promise } });

        await fillAndSubmit(user);

        expect(screen.getByRole("button", { name: "Logging in..." })).toBeDisabled();
        reply.resolve({ status: 200, body: { token: "t", user: DRE } });
        expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
    });

    it("goes to Browse, not another site, when the way back isn't a page in the app", async () => {
        const user = userEvent.setup();
        fakeApi({
            "GET /auth/me": { status: 401, body: { error: "Sign in required." } },
            "GET /spots": { status: 200, body: [] },
            "POST /auth/login": { status: 200, body: { token: "t", user: DRE } },
        });
        render(
            <MemoryRouter initialEntries={[{ pathname: "/login", state: { from: "//evil.example/" } }]}>
                <AuthProvider>
                    <App />
                </AuthProvider>
            </MemoryRouter>,
        );
        await screen.findByRole("navigation", { name: "Account" });

        await fillAndSubmit(user);

        await expectBrowsePage();
    });

    it("sends someone who is already logged in to Browse", async () => {
        await renderApp("/login", { user: DRE });

        // findBy waits: <Navigate> redirects just after the render that shows it.
        expect(await screen.findByRole("heading", { name: "Browse spots" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Log in" })).not.toBeInTheDocument();
    });
});

describe("sign up page", () => {
    const NEW_ACCOUNT = { email: "dre@example.com", username: "dre", password: "correct horse battery" };

    async function fillAndSubmit(user, fields = NEW_ACCOUNT) {
        await user.type(screen.getByLabelText("Email"), fields.email);
        await user.type(screen.getByLabelText("Username"), fields.username);
        await user.type(screen.getByLabelText("Password"), fields.password);
        await user.click(screen.getByRole("button", { name: "Sign up" }));
    }

    it("creates the account, logs straight in and shows Browse", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/signup", {
            handlers: {
                "POST /auth/signup": { status: 201, body: DRE },
                "POST /auth/login": { status: 200, body: { token: "t", user: DRE } },
            },
        });

        await fillAndSubmit(user);

        expect(await screen.findByRole("button", { name: "Log out" })).toBeInTheDocument();
        await expectBrowsePage();
        expect(bodiesSentTo(fetchMock, "POST", "/auth/signup")).toEqual([NEW_ACCOUNT]);
        expect(bodiesSentTo(fetchMock, "POST", "/auth/login")).toEqual([
            { email: NEW_ACCOUNT.email, password: NEW_ACCOUNT.password },
        ]);
    });

    it("shows the server's message when the email or username is taken, without logging in", async () => {
        const user = userEvent.setup();
        const { fetchMock } = await renderApp("/signup", {
            handlers: { "POST /auth/signup": { status: 409, body: { error: "Email or username is already taken." } } },
        });

        await fillAndSubmit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent("Email or username is already taken.");
        expect(bodiesSentTo(fetchMock, "POST", "/auth/login")).toHaveLength(0);
        expect(pageHeading()).toHaveTextContent("Sign up");
    });

    it("shows each field's message next to that field, after the field's hint", async () => {
        const user = userEvent.setup();
        await renderApp("/signup", {
            handlers: {
                "POST /auth/signup": {
                    status: 400,
                    body: {
                        errors: {
                            username: "Username must be 3-20 characters: letters, numbers, or underscores.",
                            password: "Password must be 15-128 characters.",
                        },
                    },
                },
            },
        });

        await fillAndSubmit(user, { email: "dre@example.com", username: "d!", password: "short" });

        await screen.findByText("Password must be 15-128 characters.");
        expect(screen.getByLabelText("Username")).toHaveAccessibleDescription(
            "3-20 characters: letters, numbers, or underscores. Username must be 3-20 characters: letters, numbers, or underscores.",
        );
        expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(
            "At least 15 characters. A few random words work well. Password must be 15-128 characters.",
        );
        expect(screen.getByLabelText("Email")).not.toHaveAttribute("aria-invalid");
    });

    it("says can't reach the server when the proxy answers 502", async () => {
        const user = userEvent.setup();
        await renderApp("/signup", { handlers: { "POST /auth/signup": { status: 502 } } });

        await fillAndSubmit(user);

        expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server.");
    });

    it("sends someone who is already logged in to Browse", async () => {
        await renderApp("/signup", { user: DRE });

        expect(await screen.findByRole("heading", { name: "Browse spots" })).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Sign up" })).not.toBeInTheDocument();
    });
});

describe("useAuth", () => {
    it("explains the mistake when used outside <AuthProvider>", () => {
        function Orphan() {
            useAuth();
            return null;
        }
        // React logs the thrown error; keep the test output clean.
        const consoleError = console.error;
        console.error = () => {};
        try {
            expect(() => render(<Orphan />)).toThrow("useAuth must be used inside <AuthProvider>.");
        } finally {
            console.error = consoleError;
        }
    });
});
