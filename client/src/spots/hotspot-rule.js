// The hotspot rule, for explaining it on the page. The server decides who's a
// hotspot (server/src/reviews/reviews.service.js, HOTSPOT_MIN_REVIEWS and
// HOTSPOT_MIN_AVERAGE); these are copies, so change both together.
export const HOTSPOT_MIN_REVIEWS = 5;
export const HOTSPOT_MIN_AVERAGE = 4;

export const HOTSPOT_RULE = `A spot becomes a hotspot with at least ${HOTSPOT_MIN_REVIEWS} reviews averaging ${HOTSPOT_MIN_AVERAGE} stars or more.`;
