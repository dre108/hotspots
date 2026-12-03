import { Category } from "../generated/prisma/enums.ts";

// The category list comes from the Prisma schema, so it can't drift from the database.
const CATEGORIES = Object.values(Category);
const NAME_MAX = 100;
const ADDRESS_MAX = 200;

// Required, trimmed text with a maximum length. Length counts characters as
// people see them ([...text] splits by Unicode code point), like passwords do.
function checkText(value, label, max) {
    if (typeof value !== "string" || value.trim() === "") {
        return { error: `${label} is required.` };
    }
    const clean = value.trim();
    if ([...clean].length > max) {
        return { error: `${label} must be at most ${max} characters.` };
    }
    return { clean };
}

// Only name, category and address come from the user. Everything else on a spot
// (who created it, coordinates, the Google place id) is set by the server.
export function validateSpot(body) {
    const errors = {};
    // Express 5 leaves req.body undefined when no body is sent.
    const { name, category, address } = body ?? {};

    const checkedName = checkText(name, "Name", NAME_MAX);
    if (checkedName.error) errors.name = checkedName.error;

    const checkedAddress = checkText(address, "Address", ADDRESS_MAX);
    if (checkedAddress.error) errors.address = checkedAddress.error;

    // Exact match: the front end offers a fixed list, so "cafe" is a mistake to report.
    if (typeof category !== "string" || category === "") {
        errors.category = "Category is required.";
    } else if (!CATEGORIES.includes(category)) {
        errors.category = `Category must be one of: ${CATEGORIES.join(", ")}.`;
    }

    return {
        errors,
        data: { name: checkedName.clean, category, address: checkedAddress.clean },
    };
}

// Checks the search box and category filter on GET /spots.
// Both are optional: a missing or blank one just means "don't filter by it."
export function validateSpotSearch(query) {
    const errors = {};
    const { search, category } = query ?? {};
    const data = {};

    if (search !== undefined) {
        // ?search=a&search=b arrives as an array, not text.
        if (typeof search !== "string") {
            errors.search = "Search must be a single piece of text.";
        } else if ([...search.trim()].length > NAME_MAX) {
            errors.search = `Search must be at most ${NAME_MAX} characters.`;
        } else if (search.trim() !== "") {
            data.search = search.trim();
        }
    }

    if (category !== undefined && category !== "") {
        if (!CATEGORIES.includes(category)) {
            errors.category = `Category must be one of: ${CATEGORIES.join(", ")}.`;
        } else {
            data.category = category;
        }
    }

    return { errors, data };
}

export const HOTSPOTS_DEFAULT_LIMIT = 10;
export const HOTSPOTS_MAX_LIMIT = 50;

// Checks GET /hotspots: the same search and category filters as GET /spots,
// plus how many to return. A missing or blank limit means the default.
export function validateHotspotQuery(query) {
    const { errors, data } = validateSpotSearch(query);
    const { limit } = query ?? {};
    data.limit = HOTSPOTS_DEFAULT_LIMIT;

    if (limit !== undefined && limit !== "") {
        // Query values arrive as text, so accept digits only: "abc", "2.5",
        // "-1" and "1e2" are all mistakes, and ?limit=1&limit=2 is an array.
        const n = typeof limit === "string" && /^\d+$/.test(limit) ? Number(limit) : NaN;
        if (!(n >= 1 && n <= HOTSPOTS_MAX_LIMIT)) {
            errors.limit = `Limit must be a whole number from 1 to ${HOTSPOTS_MAX_LIMIT}.`;
        } else {
            data.limit = n;
        }
    }

    return { errors, data };
}
