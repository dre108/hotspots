// Everything Google-specific lives in this file, so switching place providers
// means rewriting this file only. Format from Google's Text Search (New) docs:
// developers.google.com/maps/documentation/places/web-service/text-search
const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";

// Google requires a field mask (no mask = an error) and bills each request at
// the highest-priced field asked for. These four are all "Text Search Pro".
const FIELD_MASK = "places.id,places.displayName,places.formattedAddress,places.location";

// Enough to pick from; Google allows 1-20 per page (pageSize).
export const SEARCH_RESULT_LIMIT = 5;

// A slow Google must not hang our request.
const TIMEOUT_MS = 5000;

// No key in server/.env yet: place search is switched off, not broken.
export class PlacesNotConfiguredError extends Error {}

// Google couldn't be reached, timed out, or answered with an error.
export class PlacesUnavailableError extends Error {}

// Searches real businesses by text ("pizza near downtown Chicago") and returns
// them in the shape our Spot model uses.
export async function searchPlaces(query) {
    // Read on every call, so adding the key only needs a server restart.
    const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
    if (!key) {
        throw new PlacesNotConfiguredError("GOOGLE_PLACES_API_KEY is not set.");
    }

    let response;
    try {
        response = await fetch(SEARCH_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                // In a header, not the URL: URLs end up in logs.
                "X-Goog-Api-Key": key,
                "X-Goog-FieldMask": FIELD_MASK,
            },
            body: JSON.stringify({ textQuery: query, pageSize: SEARCH_RESULT_LIMIT }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
    } catch (err) {
        // Network failure or the timeout above.
        throw new PlacesUnavailableError(`Couldn't reach Google Places (${err.name}).`, { cause: err });
    }

    if (!response.ok) {
        // Google's errors look like { error: { code, message, status } }.
        // Only the status name goes in our log: never the key, and the message
        // isn't needed to tell a bad key (PERMISSION_DENIED etc.) from an outage.
        const body = await response.json().catch(() => null);
        const status = body?.error?.status ?? "no error body";
        throw new PlacesUnavailableError(`Google Places answered ${response.status} (${status}).`);
    }

    let body;
    try {
        body = await response.json();
    } catch (err) {
        throw new PlacesUnavailableError("Google Places sent a response that isn't JSON.", { cause: err });
    }

    // The docs don't say whether "no matches" is an empty list or no list at
    // all, so both mean no results.
    return (body?.places ?? []).map(toSpotFields);
}

// Google's Place → the fields a Hotspots spot needs. displayName is an object
// ({ text, languageCode }); location is { latitude, longitude } in degrees.
function toSpotFields(place) {
    return {
        googlePlaceId: place.id,
        name: place.displayName?.text ?? "",
        address: place.formattedAddress ?? "",
        latitude: place.location?.latitude ?? null,
        longitude: place.location?.longitude ?? null,
    };
}
