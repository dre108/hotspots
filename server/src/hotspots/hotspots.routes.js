import { Router } from "express";
import { rankSpots, withoutScore } from "../spots/spots.service.js";
import { validateHotspotQuery } from "../spots/spots.validation.js";

export const hotspotsRouter = Router();

// GET /hotspots?category=Restaurant&search=pizza&limit=10: the top hotspots,
// ranked the same way as GET /spots. Hotspot status is computed live from the
// reviews (never stored), so a spot drops off this list as soon as it slips.
hotspotsRouter.get("/", async (req, res) => {
    const { errors, data } = validateHotspotQuery(req.query);
    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    const ranked = await rankSpots(data);
    const hotspots = ranked.filter((spot) => spot.isHotspot).slice(0, data.limit);
    res.json(hotspots.map(withoutScore));
});
