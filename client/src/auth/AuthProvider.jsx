import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch, ApiError, isUnreachable } from "../api.js";
import { AuthContext } from "./auth-context.js";

export default function AuthProvider({ children }) {
    // undefined = still checking, null = logged out, object = logged in.
    const [user, setUser] = useState(undefined);

    // The page can't read the HttpOnly cookie, so on load it asks the server
    // who (if anyone) the cookie belongs to.
    useEffect(() => {
        let ignore = false; // set when React unmounts or re-runs this effect
        apiFetch("/auth/me")
            .then((me) => {
                if (!ignore) setUser(me);
            })
            .catch(() => {
                // 401 (no or expired cookie) or the API is down: either way,
                // show the logged-out header rather than a broken page.
                if (!ignore) setUser(null);
            });
        return () => {
            ignore = true;
        };
    }, []);

    const login = useCallback(async (email, password) => {
        const { user: loggedIn } = await apiFetch("/auth/login", {
            method: "POST",
            body: { email, password },
        });
        setUser(loggedIn);
        return loggedIn;
    }, []);

    // Signup creates the account but doesn't log in (the server sets no
    // cookie), so log in straight after with the same details.
    const signup = useCallback(
        async ({ email, username, password }) => {
            await apiFetch("/auth/signup", { method: "POST", body: { email, username, password } });
            return login(email, password);
        },
        [login],
    );

    const logout = useCallback(async () => {
        try {
            await apiFetch("/auth/logout", { method: "POST" });
        } catch (err) {
            // Only "can't reach the server" (including a proxy's 502/503/504)
            // is worth reporting: then the cookie is still alive, so we stay
            // logged in. Logout itself can't fail on the server side.
            if (!(err instanceof ApiError) || isUnreachable(err)) throw err;
        }
        setUser(null);
    }, []);

    // A page got a 401: the login cookie expired (it lasts an hour) or was
    // cleared. The server already treats us as logged out; this catches the
    // app up, so the header shows Log in and the Log in page doesn't bounce.
    const sessionExpired = useCallback(() => setUser(null), []);

    const value = useMemo(
        () => ({ user, login, signup, logout, sessionExpired }),
        [user, login, signup, logout, sessionExpired],
    );

    return <AuthContext value={value}>{children}</AuthContext>;
}
