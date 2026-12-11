import { Router } from "express";
import { prisma } from "../db.js";
import { parseId } from "../ids.js";
import { requireAuth } from "../middleware/require-auth.js";
import { getRatingStats } from "../reviews/reviews.service.js";
import { SPOT_FIELDS, rankSpots, withoutScore } from "./spots.service.js";
import { validateSpot, validateSpotSearch } from "./spots.validation.js";

export const spotsRouter = Router();

// One spot plus its rating numbers (reviewCount, averageRating, isHotspot),
// the same shape the list returns.
async function withRatingStats(spot) {
    const stats = await getRatingStats([spot.id]);
    return withoutScore({ ...spot, ...stats.get(spot.id) });
}

// GET /spots?search=pizza&category=Restaurant: best-rated first.
spotsRouter.get("/", async (req, res) => {
    const { errors, data } = validateSpotSearch(req.query);
    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    const ranked = await rankSpots(data);
    res.json(ranked.map(withoutScore));
});

// Signed-in users only: requireAuth answers 401 before this code runs.
spotsRouter.post("/", requireAuth, async (req, res) => {
    const { errors, data } = validateSpot(req.body);
    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    let spot;
    try {
        spot = await prisma.spot.create({
            // The creator comes from the verified token, never from the request body.
            data: { ...data, createdById: req.user.id },
            select: SPOT_FIELDS,
        });
    } catch (err) {
        // P2002 = a unique rule failed. The only unique column a new spot can
        // clash on is googlePlaceId: this place was already added. The
        // database decides, so two people adding it at once can't both win.
        if (err.code === "P2002" && data.googlePlaceId) {
            const existing = await prisma.spot.findUnique({
                where: { googlePlaceId: data.googlePlaceId },
                select: { id: true },
            });
            return res.status(409).json({ error: "This place is already on Hotspots.", spotId: existing?.id ?? null });
        }
        throw err; // anything else goes to the shared error handler (500)
    }

    // RFC 9110 section 15.3.2: a 201 names the new resource in the Location header.
    res.status(201).location(`/spots/${spot.id}`).json(await withRatingStats(spot));
});

spotsRouter.get("/:id", async (req, res) => {
    const id = parseId(req.params.id);
    if (id === null) {
        return res.status(400).json({ error: "Spot id must be a positive whole number." });
    }

    const spot = await prisma.spot.findUnique({ where: { id }, select: SPOT_FIELDS });
    if (!spot) {
        return res.status(404).json({ error: "Spot not found." });
    }

    res.json(await withRatingStats(spot));
});
