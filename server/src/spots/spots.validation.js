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

const PLACE_ID_MAX = 255;

// A spot picked from place search (B1.3) also sends Google's place id and
// its coordinates. Without a place id, coordinates are ignored: only a picked
// place has them. With one, they come as a pair, or not at all (Google can
// leave a place's location out). Returns the fields to save, or errors.
function checkPlace({ googlePlaceId, latitude, longitude }) {
    if (googlePlaceId === undefined || googlePlaceId === null) {
        return { data: {} };
    }
    const errors = {};
    const id = typeof googlePlaceId === "string" ? googlePlaceId.trim() : "";
    if (id === "" || id.length > PLACE_ID_MAX) {
        errors.googlePlaceId = `Place id must be text of 1 to ${PLACE_ID_MAX} characters.`;
    }

    const hasLat = latitude !== undefined && latitude !== null;
    const hasLng = longitude !== undefined && longitude !== null;
    if (hasLat !== hasLng) {
        errors.location = "Latitude and longitude must be sent together.";
    } else if (hasLat) {
        // typeof + isFinite: "41.9", NaN and Infinity are all mistakes.
        if (!(Number.isFinite(latitude) && latitude >= -90 && latitude <= 90)) {
            errors.latitude = "Latitude must be a number from -90 to 90.";
        }
        if (!(Number.isFinite(longitude) && longitude >= -180 && longitude <= 180)) {
            errors.longitude = "Longitude must be a number from -180 to 180.";
        }
    }

    return {
        errors,
        data: { googlePlaceId: id, latitude: hasLat ? latitude : null, longitude: hasLng ? longitude : null },
    };
}

// Name, category and address come from the user, plus the place fields when
// the spot was picked from place search. Everything else on a spot (who
// created it, when) is set by the server.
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

    const place = checkPlace(body ?? {});
    Object.assign(errors, place.errors);

    return {
        errors,
        data: { name: checkedName.clean, category, address: checkedAddress.clean, ...place.data },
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
