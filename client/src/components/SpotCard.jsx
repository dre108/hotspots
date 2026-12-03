import { Link } from "react-router";
import RatingSummary from "./RatingSummary.jsx";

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
            <RatingSummary spot={spot} />
        </article>
    );
}
