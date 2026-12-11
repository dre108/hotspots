// A Google Maps link that opens directions to the spot. Maps URLs need no
// API key and cost nothing (developers.google.com/maps/documentation/urls).
// api=1 is required: without it Google Maps ignores every other parameter.
// The name goes in with the address so Maps finds the business, not just
// the building. encodeURIComponent keeps characters like & and # in an
// address from breaking the link.
// A spot picked from place search also has Google's place id: Google calls
// destination_place_id the surest way to land on the right business, and it
// only works alongside destination, so both are sent.
export function directionsUrl({ name, address, googlePlaceId }) {
    const destination = encodeURIComponent(`${name}, ${address}`);
    const url = `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
    return googlePlaceId ? `${url}&destination_place_id=${encodeURIComponent(googlePlaceId)}` : url;
}
