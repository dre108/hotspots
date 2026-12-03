import express from "express";
import { authRouter } from "./auth/auth.routes.js";
import { spotsRouter } from "./spots/spots.routes.js";
import { reviewsRouter } from "./reviews/reviews.routes.js";
import { hotspotsRouter } from "./hotspots/hotspots.routes.js";
import { notFound } from "./middleware/not-found.js";
import { errorHandler } from "./middleware/error-handler.js";

export const app = express();

app.use(express.json());

app.use("/auth", authRouter);
app.use("/spots", spotsRouter);
app.use("/spots/:spotId/reviews", reviewsRouter);
app.use("/hotspots", hotspotsRouter);

app.get("/health", (req, res) => {
    res.json({ status: "ok"});
});

// After every route: anything that reaches this line matched nothing above.
app.use(notFound);

// Must stay last: Express only sends errors to handlers registered after the routes.
app.use(errorHandler);

