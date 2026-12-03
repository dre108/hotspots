import { Link } from "react-router";
import { ratingText } from "../spots/rating.js";

// One spot in a list: name (links to its page), hotspot badge, category,
// address and rating. Takes a spot as GET /spots and GET /hotspots send it.
export default function SpotCard({ spot }) {
    return (
        <article className="spot-card">
            <h2>
                <Link to={`/spots/${spot.id}`}>{spot.name}</Link>
            </h2>
            {spot.isHotspot && <p className="hotspot-badge">Hotspot</p>}
            <p className="spot-meta">
                {spot.category} · {spot.address}
            </p>
            <p className="spot-rating">
                {/* The star is decoration; screen readers skip it. */}
                {spot.reviewCount > 0 && <span aria-hidden="true">★ </span>}
                {ratingText(spot)}
            </p>
        </article>
    );
}
