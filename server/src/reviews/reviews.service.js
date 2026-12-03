import { prisma } from "../db.js";

// Ranking spots fairly: a spot with one 5-star review shouldn't beat a spot
// with fifty reviews averaging 4.8. So every spot starts with a few imaginary
// "ghost" reviews at a neutral rating. With few real reviews, the ghosts keep
// the score near neutral; with many, the real reviews take over.
export const PRIOR_RATING = 3; // the ghost reviews' rating: the middle of 1-5
export const PRIOR_WEIGHT = 5; // how many ghost reviews each spot starts with

export function weightedRating(sum, count) {
    return (sum + PRIOR_WEIGHT * PRIOR_RATING) / (count + PRIOR_WEIGHT);
}

// The hotspot rule: enough reviews, and a high enough plain average.
// It uses the real reviews only, never the ghost reviews above: ghosts are
// for ranking, and they would drag a spot sitting exactly on the line
// (5 reviews averaging 4.0) down to a score of 3.5.
export const HOTSPOT_MIN_REVIEWS = 5;
export const HOTSPOT_MIN_AVERAGE = 4;

export function isHotspot(sum, count) {
    // "average >= 4" written as "sum >= 4 * count": the same test without
    // dividing, so a spot with no reviews needs no special case.
    return count >= HOTSPOT_MIN_REVIEWS && sum >= HOTSPOT_MIN_AVERAGE * count;
}

// Rating numbers for many spots in one database query.
// Returns a Map: spot id -> { reviewCount, averageRating, isHotspot, score }.
export async function getRatingStats(spotIds) {
    // Ask the database to group reviews by spot and add them up.
    const groups = await prisma.review.groupBy({
        by: ["spotId"],
        where: { spotId: { in: spotIds } },
        _sum: { rating: true },
        _count: { rating: true },
    });

    // Start every spot at "no reviews yet", because spots with no
    // reviews don't show up in the database's answer at all.
    const stats = new Map();
    for (const id of spotIds) {
        stats.set(id, {
            reviewCount: 0,
            averageRating: null,
            isHotspot: isHotspot(0, 0),
            score: weightedRating(0, 0),
        });
    }

    // Then fill in the spots that do have reviews.
    for (const group of groups) {
        const sum = group._sum.rating;
        const count = group._count.rating;
        stats.set(group.spotId, {
            reviewCount: count,
            averageRating: sum / count,
            isHotspot: isHotspot(sum, count),
            score: weightedRating(sum, count),
        });
    }

    return stats;
}
