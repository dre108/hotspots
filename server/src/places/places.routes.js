import { Router } from "express";
import { requireAuth } from "../middleware/require-auth.js";
import { PlacesNotConfiguredError, PlacesUnavailableError, searchPlaces } from "./places.client.js";

export const placesRouter = Router();

const QUERY_MIN = 2;
const QUERY_MAX = 100;

// Checks ?q=: required text, 2-100 characters after trimming. Length counts
// characters as people see them, like the spot fields do.
export function validatePlaceSearch(query) {
    const { q } = query ?? {};
    // ?q=a&q=b arrives as an array, not text.
    if (typeof q !== "string" || q.trim() === "") {
        return { errors: { q: "Search text is required." } };
    }
    const length = [...q.trim()].length;
    if (length < QUERY_MIN || length > QUERY_MAX) {
        return { errors: { q: `Search text must be ${QUERY_MIN} to ${QUERY_MAX} characters.` } };
    }
    return { errors: {}, data: { q: q.trim() } };
}

// GET /places/search?q=pizza+chicago: real businesses from Google, for the
// "add a spot" form. Signed-in users only: every search costs from the free
// monthly quota, so strangers can't spend it.
placesRouter.get("/search", requireAuth, async (req, res) => {
    const { errors, data } = validatePlaceSearch(req.query);
    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    try {
        res.json(await searchPlaces(data.q));
    } catch (err) {
        if (err instanceof PlacesNotConfiguredError) {
            // 503: the service exists but can't work yet (no key).
            return res.status(503).json({ error: "Place search isn't set up yet." });
        }
        if (err instanceof PlacesUnavailableError) {
            // 502: our server is fine, the service behind it failed.
            console.error(err.message);
            return res.status(502).json({ error: "Place search isn't available right now. Try again in a moment." });
        }
        throw err; // a bug: the error handler logs it and answers 500
    }
});
