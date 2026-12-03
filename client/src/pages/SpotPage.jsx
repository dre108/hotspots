import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { apiFetch, isUnreachable } from "../api.js";
import RatingSummary from "../components/RatingSummary.jsx";
import { formatDate } from "../format.js";

export default function SpotPage() {
    // The :id part of the URL, as text: /spots/12 gives "12".
    const { id } = useParams();

    // Bumped by "Try again" to repeat the same requests.
    const [attempt, setAttempt] = useState(0);
    const requestKey = `${id}#${attempt}`;

    // The last answer and which request it belongs to (see BrowsePage).
    const [result, setResult] = useState({ key: null, spot: null, reviews: null, error: null });

    useEffect(() => {
        let ignore = false; // set when the id changes before this answer arrives
        // encodeURIComponent: an id like "1/reviews" stays one path segment.
        const path = `/spots/${encodeURIComponent(id)}`;
        // Both requests at once. Promise.all fails as soon as either fails, so
        // the page never shows a spot without its reviews or the other way round.
        Promise.all([apiFetch(path), apiFetch(`${path}/reviews`)])
            .then(([spot, reviews]) => {
                if (!ignore) setResult({ key: requestKey, spot, reviews, error: null });
            })
            .catch((error) => {
                if (!ignore) setResult({ key: requestKey, spot: null, reviews: null, error });
            });
        return () => {
            ignore = true;
        };
    }, [id, requestKey]);

    if (result.key !== requestKey) {
        return (
            <section>
                <p role="status">Loading spot…</p>
            </section>
        );
    }

    if (result.error) {
        return <LoadError error={result.error} onRetry={() => setAttempt((n) => n + 1)} />;
    }

    const { spot, reviews } = result;
    return (
        <section>
            <h1>{spot.name}</h1>
            {spot.isHotspot && <p className="hotspot-badge">Hotspot</p>}
            <p className="spot-meta">
                {spot.category} · {spot.address}
            </p>
            <RatingSummary spot={spot} />
            <p className="spot-meta">
                Added by {spot.createdBy.username} on {formatDate(spot.createdAt)}
            </p>

            <h2>Reviews</h2>
            {reviews.length === 0 ? (
                <p>No one has reviewed this spot yet.</p>
            ) : (
                <ul className="review-list">
                    {reviews.map((review) => (
                        <li key={review.id}>
                            <Review review={review} />
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}

function Review({ review }) {
    // Both times are set together when a review is written, so they only
    // differ after an edit.
    const edited = review.updatedAt !== review.createdAt;
    return (
        <article className="review">
            <p className="review-head">
                <strong>{review.user.username}</strong> · <span aria-hidden="true">★ </span>
                {review.rating} / 5 · <time dateTime={review.createdAt}>{formatDate(review.createdAt)}</time>
                {edited && " (edited)"}
            </p>
            {review.comment && <p className="review-comment">{review.comment}</p>}
        </article>
    );
}

function LoadError({ error, onRetry }) {
    // 404: no such spot. 400: the id isn't a number (/spots/abc), so it can't
    // be a spot either. Both get the same page.
    if (error.status === 404 || error.status === 400) {
        return (
            <section>
                <h1>Spot not found</h1>
                <p>
                    This spot doesn't exist or was removed. <Link to="/">Browse spots</Link>
                </p>
            </section>
        );
    }

    return (
        <section>
            <h1>Couldn't load this spot</h1>
            <div role="alert">
                <p className="form-error">
                    {isUnreachable(error)
                        ? "Can't reach the server. Check your connection and try again."
                        : "Something went wrong loading this spot. Please try again."}
                </p>
                <button type="button" onClick={onRetry}>
                    Try again
                </button>
            </div>
        </section>
    );
}
