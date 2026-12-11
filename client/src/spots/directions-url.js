// A Google Maps link that opens directions to the spot. Maps URLs need no
// API key and cost nothing (developers.google.com/maps/documentation/urls).
// api=1 is required: without it Google Maps ignores every other parameter.
// The name goes in with the address so Maps finds the business, not just
// the building. encodeURIComponent keeps characters like & and # in an
// address from breaking the link.
export function directionsUrl({ name, address }) {
    const destination = encodeURIComponent(`${name}, ${address}`);
    return `https://www.google.com/maps/dir/?api=1&destination=${destination}`;
}
