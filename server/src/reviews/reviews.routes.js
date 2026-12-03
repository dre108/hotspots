import { Router } from "express";
import { prisma } from "../db.js";
import { parseId } from "../ids.js";
import { requireAuth } from "../middleware/require-auth.js";
import { validateReview } from "./reviews.validation.js";

// Mounted at /spots/:spotId/reviews. mergeParams lets these routes read
// :spotId, which lives in the mount path, not in the route path.
export const reviewsRouter = Router({ mergeParams: true });

// What a review looks like in every response. The reviewer is limited to id
// and username so an email or password hash can never leak through this route.
const REVIEW_FIELDS = {
    id: true,
    rating: true,
    comment: true,
    createdAt: true,
    updatedAt: true,
    user: { select: { id: true, username: true } },
};

reviewsRouter.get("/", async (req, res) => {
    const spotId = parseId(req.params.spotId);
    if (spotId === null) {
        return res.status(400).json({ error: "Spot id must be a positive whole number." });
    }

    // A missing spot (404) is different from a spot with no reviews yet (200 + []).
    const spot = await prisma.spot.findUnique({ where: { id: spotId }, select: { id: true } });
    if (!spot) {
        return res.status(404).json({ error: "Spot not found." });
    }

    const reviews = await prisma.review.findMany({
        where: { spotId },
        select: REVIEW_FIELDS,
        // Newest first; id breaks ties when two reviews share a timestamp.
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    res.json(reviews);
});

// Write a review. Signed-in users only; one review per person per spot.
reviewsRouter.post("/", requireAuth, async (req, res) => {
    const spotId = parseId(req.params.spotId);
    if (spotId === null) {
        return res.status(400).json({ error: "Spot id must be a positive whole number." });
    }

    const { errors, data } = validateReview(req.body);
    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    const spot = await prisma.spot.findUnique({ where: { id: spotId }, select: { id: true } });
    if (!spot) {
        return res.status(404).json({ error: "Spot not found." });
    }

    try {
        const review = await prisma.review.create({
            // The reviewer comes from the verified token, never from the request body.
            data: { ...data, spotId, userId: req.user.id },
            select: REVIEW_FIELDS,
        });
        return res.status(201).json(review);
    } catch (err) {
        // P2002 = the one-review-per-person-per-spot rule. The database decides,
        // so two requests at the same instant can't both get in.
        if (err.code === "P2002") {
            return res.status(409).json({ error: "You've already reviewed this spot." });
        }
        throw err; // anything else goes to the shared error handler (500)
    }
});

// Edit a review: the whole review is replaced (rating + comment), and only by its author.
reviewsRouter.put("/:reviewId", requireAuth, async (req, res) => {
    const spotId = parseId(req.params.spotId);
    const reviewId = parseId(req.params.reviewId);
    if (spotId === null || reviewId === null) {
        return res.status(400).json({ error: "Spot and review ids must be positive whole numbers." });
    }

    // A review id that belongs to a different spot is "not found" here, too.
    const review = await prisma.review.findUnique({ where: { id: reviewId }, select: { userId: true, spotId: true } });
    if (!review || review.spotId !== spotId) {
        return res.status(404).json({ error: "Review not found." });
    }
    // Reviews are public, so saying it exists hides nothing: 403, not 404.
    if (review.userId !== req.user.id) {
        return res.status(403).json({ error: "You can only edit your own review." });
    }

    const { errors, data } = validateReview(req.body);
    if (Object.keys(errors).length > 0) {
        return res.status(400).json({ errors });
    }

    const updated = await prisma.review.update({ where: { id: reviewId }, data, select: REVIEW_FIELDS });
    res.json(updated);
});
