// "4.2 / 5 · 12 reviews", or "No reviews yet". The server sends averageRating
// as null for a spot with no reviews, and as a plain number otherwise.
export function ratingText({ averageRating, reviewCount }) {
    if (!reviewCount) {
        return "No reviews yet";
    }
    const reviews = reviewCount === 1 ? "1 review" : `${reviewCount} reviews`;
    return `${averageRating.toFixed(1)} / 5 · ${reviews}`;
}
