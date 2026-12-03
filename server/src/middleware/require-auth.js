import { errors } from "jose";
import { verifyToken } from "../auth/tokens.js";
import { AUTH_COOKIE } from "../auth/cookie.js";

// "Bearer", any letter case (RFC 9110 section 11.1: the scheme is case-insensitive),
// then one or more spaces and the token (RFC 6750 section 2.1).
const BEARER_PATTERN = /^Bearer +(\S+)$/i;

export function signInRequired(res) {
    // RFC 6750 section 3: a 401 for a missing or bad token MUST say which scheme to use.
    res.set("WWW-Authenticate", "Bearer");
    return res.status(401).json({ error: "Sign in required." });
}

// Two ways to send the token: the browser app uses the HttpOnly login cookie;
// other clients (tests, curl) use an Authorization: Bearer header. A request
// that sends an Authorization header is judged on that header alone, so a bad
// header is never rescued by a cookie. Returns null when there's no token.
function findToken(req) {
    const header = req.get("Authorization");
    if (header !== undefined) {
        return BEARER_PATTERN.exec(header.trim())?.[1] ?? null;
    }
    // req.cookies is filled in by cookie-parser (registered in app.js).
    return req.cookies?.[AUTH_COOKIE] || null;
}

// Put this in front of any route that needs a signed-in user. On success the
// route can read req.user ({ id, username }); otherwise the request stops here.
export async function requireAuth(req, res, next) {
    const token = findToken(req);
    if (!token) {
        return signInRequired(res);
    }

    let payload;
    try {
        payload = await verifyToken(token);
    } catch (err) {
        // Expired, edited, wrong key, wrong algorithm, garbled: all the same 401.
        if (err instanceof errors.JOSEError) {
            return signInRequired(res);
        }
        // Anything else is a bug, not a bad token: let the error handler log it as a 500.
        throw err;
    }

    req.user = { id: Number(payload.sub), username: payload.username };
    next();
}
