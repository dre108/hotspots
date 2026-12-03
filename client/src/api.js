// Thrown for any request that didn't succeed. status is the HTTP status, or 0
// when the server couldn't be reached at all; data is the parsed JSON body
// (for example { errors: { email: "Email is required." } }), or null.
export class ApiError extends Error {
    constructor(status, data) {
        super(data?.error ?? `Request failed with status ${status}.`);
        this.name = "ApiError";
        this.status = status;
        this.data = data;
    }
}

// True when the API itself couldn't be reached: no answer at all (status 0),
// or 502/503/504 from a proxy in front of it (Vite's dev proxy answers 502
// with an empty body when the API is down; hosts like Render do the same).
export function isUnreachable(error) {
    return [0, 502, 503, 504].includes(error?.status);
}

// Every call to the Express API goes through here. In development Vite passes
// /api/... on to the API (see vite.config.js). The login cookie rides along on
// its own: the browser sends it with same-origin requests, and page code never
// sees it (it's HttpOnly).
export async function apiFetch(path, { method = "GET", body } = {}) {
    const options = { method, credentials: "same-origin" };
    if (body !== undefined) {
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(`/api${path}`, options);
    } catch {
        throw new ApiError(0, null); // offline, or the API isn't running
    }

    const data = await readJson(response);
    if (!response.ok) {
        throw new ApiError(response.status, data);
    }
    return data;
}

// 204 replies have no body, and an error page from a proxy may not be JSON.
async function readJson(response) {
    const text = await response.text();
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}
