import { TOKEN_LIFETIME_SECONDS } from "./tokens.js";

export const AUTH_COOKIE = "hotspots_token";

// Built on each call (not once at startup) so NODE_ENV is read when it's used.
// - httpOnly: page JavaScript can't read the cookie, so a cross-site scripting
//   bug can't steal the token (OWASP Session Management cheat sheet).
// - sameSite "strict": the browser leaves the cookie off requests that start on
//   another site, which blocks cross-site request forgery.
// - secure: only sent over HTTPS. Off in development, where the app runs on
//   plain http://localhost.
function cookieOptions() {
    return {
        httpOnly: true,
        sameSite: "strict",
        secure: process.env.NODE_ENV === "production",
        path: "/",
    };
}

export function setAuthCookie(res, token) {
    // Express takes maxAge in milliseconds and writes Max-Age in seconds.
    res.cookie(AUTH_COOKIE, token, { ...cookieOptions(), maxAge: TOKEN_LIFETIME_SECONDS * 1000 });
}

export function clearAuthCookie(res) {
    // The browser only removes a cookie when the name, path and flags match the
    // ones it was set with, so this reuses the same options.
    res.clearCookie(AUTH_COOKIE, cookieOptions());
}
