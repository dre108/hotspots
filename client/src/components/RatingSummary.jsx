import { ratingText } from "../spots/rating.js";

// "★ 4.2 / 5 · 12 reviews" or "No reviews yet", for a spot as the API sends it.
export default function RatingSummary({ spot }) {
    return (
        <p className="spot-rating">
            {/* The star is decoration; screen readers skip it. */}
            {spot.reviewCount > 0 && <span aria-hidden="true">★ </span>}
            {ratingText(spot)}
        </p>
    );
}
