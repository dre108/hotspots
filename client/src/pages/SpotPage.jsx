import { useEffect, useId, useState } from "react";
import { Link, useParams } from "react-router";
import { apiFetch, isUnreachable } from "../api.js";
import { useAuth } from "../auth/auth-context.js";
import RatingSummary from "../components/RatingSummary.jsx";
import ReviewForm from "../components/ReviewForm.jsx";
import { formatDate } from "../format.js";
import { directionsUrl } from "../spots/directions-url.js";

export default function SpotPage() {
    // The :id part of the URL, as text: /spots/12 gives "12".
    const { id } = useParams();

    // Bumped by "Try again" to repeat the same requests.
    const [attempt, setAttempt] = useState(0);
    const requestKey = `${id}#${attempt}`;
    // Bumped after a review is saved, to fetch fresh numbers (the server
    // works out the average and hotspot status). It isn't part of
    // requestKey, so the page stays on screen instead of showing Loading.
    const [refreshes, setRefreshes] = useState(0);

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
                if (ignore) return;
                // A failed refresh keeps the page that's already showing: the
                // review was saved, only the fresh numbers didn't arrive.
                setResult((shown) =>
                    shown.key === requestKey && !shown.error
                        ? shown
                        : { key: requestKey, spot: null, reviews: null, error },
                );
            });
        return () => {
            ignore = true;
        };
    }, [id, requestKey, refreshes]);

    // Show the saved review straight away, then fetch the fresh numbers.
    function handleSaved(saved) {
        setResult((shown) => ({ ...shown, reviews: withReview(shown.reviews, saved) }));
        setRefreshes((n) => n + 1);
    }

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
            <p>
                {/* A new tab keeps Hotspots open behind Maps. noopener: the
                    Maps tab can't reach back into this page (window.opener);
                    noreferrer: the spot's URL isn't sent to Google. */}
                <a href={directionsUrl(spot)} target="_blank" rel="noopener noreferrer">
                    Get directions (opens in a new tab)
                </a>
            </p>
            <RatingSummary spot={spot} />
            <p className="spot-meta">
                Added by {spot.createdBy.username} on {formatDate(spot.createdAt)}
            </p>

            <YourReview
                spotId={spot.id}
                reviews={reviews}
                onSaved={handleSaved}
                onRefresh={() => setRefreshes((n) => n + 1)}
            />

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

// An edited review replaces the old copy where it was; a new one goes
// first, since the list is newest first.
function withReview(reviews, saved) {
    return reviews.some((r) => r.id === saved.id)
        ? reviews.map((r) => (r.id === saved.id ? saved : r))
        : [saved, ...reviews];
}

// What the logged-in user can do with their own review of this spot.
function YourReview({ spotId, reviews, onSaved, onRefresh }) {
    const { user, sessionExpired } = useAuth();
    const [editing, setEditing] = useState(false);
    // One line about what just happened (login expired, already reviewed).
    // Kept here, not in the form, so it survives the form disappearing.
    const [notice, setNotice] = useState(null);
    // Names the section after its heading, for screen readers.
    const headingId = useId();

    // Still asking the server who's logged in: show nothing rather than a
    // "log in" prompt that might flash and vanish.
    if (user === undefined) return null;

    const noticeLine = notice && (
        <p role="alert" className="form-error">
            {notice}
        </p>
    );

    if (user === null) {
        // Log in / Sign up bring the user back to this spot. replace: the
        // login page takes this entry's place and then hands it back, so
        // after logging in Back doesn't show this spot a second time.
        const backHere = { from: `/spots/${spotId}` };
        return (
            <section className="your-review" aria-labelledby={headingId}>
                <h2 id={headingId}>Your review</h2>
                {noticeLine}
                <p>
                    <Link to="/login" state={backHere} replace>
                        Log in
                    </Link>{" "}
                    or{" "}
                    <Link to="/signup" state={backHere} replace>
                        sign up
                    </Link>{" "}
                    to review this spot.
                </p>
            </section>
        );
    }

    const mine = reviews.find((review) => review.user.id === user.id);

    if (mine && !editing) {
        return (
            <section className="your-review" aria-labelledby={headingId}>
                <h2 id={headingId}>Your review</h2>
                {noticeLine}
                <Review review={mine} />
                <button
                    type="button"
                    onClick={() => {
                        setNotice(null);
                        setEditing(true);
                    }}
                >
                    Edit your review
                </button>
            </section>
        );
    }

    return (
        <section className="your-review" aria-labelledby={headingId}>
            <h2 id={headingId}>{mine ? "Edit your review" : "Write a review"}</h2>
            {noticeLine}
            <ReviewForm
                spotId={spotId}
                review={mine}
                onSaved={(saved) => {
                    setEditing(false);
                    onSaved(saved);
                }}
                onCancel={mine ? () => setEditing(false) : undefined}
                onExpired={() => {
                    setNotice("Your login expired before the review was saved. Log in again to save it.");
                    sessionExpired(); // this section re-renders as logged out
                }}
                onConflict={(message) => {
                    // Reviewed in another tab: fetch the reviews, which brings
                    // that review in, and this section switches to showing it.
                    setNotice(message);
                    onRefresh();
                }}
            />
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
