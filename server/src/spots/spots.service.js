import { prisma } from "../db.js";
import { getRatingStats } from "../reviews/reviews.service.js";

// What a spot looks like in every response. The creator is limited to id and
// username so an email or password hash can never leak through these routes.
export const SPOT_FIELDS = {
    id: true,
    name: true,
    category: true,
    address: true,
    latitude: true,
    longitude: true,
    googlePlaceId: true,
    createdAt: true,
    createdBy: { select: { id: true, username: true } },
};

// Prisma's `contains` becomes SQL LIKE, where % means "anything" and _ means
// "any one character". Put a backslash in front of them (and of backslash
// itself) so a search for "50%" finds the text "50%", not every spot.
function escapeLike(text) {
    return text.replace(/[\\%_]/g, "\\$&");
}

// Every spot matching the filters, with its rating numbers, best first.
// Shared by GET /spots and GET /hotspots so both rank spots the same way.
// Each spot still carries its `score`: callers remove it before responding.
export async function rankSpots({ search, category } = {}) {
    // Only filter by what was actually given.
    const where = {};
    if (search) where.name = { contains: escapeLike(search), mode: "insensitive" };
    if (category) where.category = category;

    const spots = await prisma.spot.findMany({
        where,
        select: SPOT_FIELDS,
        // Newest first; id breaks ties when two spots share a timestamp.
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    const stats = await getRatingStats(spots.map((spot) => spot.id));
    const ranked = spots.map((spot) => ({ ...spot, ...stats.get(spot.id) }));

    // Best weighted score first, then the most reviews. JavaScript's sort is
    // stable, so spots that tie on both keep the newest-first order from above.
    ranked.sort((a, b) => b.score - a.score || b.reviewCount - a.reviewCount);
    return ranked;
}

// The score is only for sorting; responses show the plain average.
export function withoutScore({ score, ...spot }) {
    return spot;
}
