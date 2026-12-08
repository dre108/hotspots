import { useId, useState } from "react";
import { ApiError, apiFetch } from "../api.js";
import FormField from "./FormField.jsx";
import { formErrorsFrom } from "../auth/form-errors.js";

const NO_ERRORS = { fields: {}, message: null };
const RATINGS = ["1", "2", "3", "4", "5"];

// Writes a new review (no `review` given) or edits the user's own one.
// The page decides what happens next through the callbacks:
// - onSaved(review): the server accepted it
// - onCancel: leave edit mode (only offered when editing)
// - onExpired: the server said the login ran out (401)
// - onConflict(message): a new review hit "already reviewed" (409),
//   for example after reviewing in another tab
export default function ReviewForm({ spotId, review, onSaved, onCancel, onExpired, onConflict }) {
    // Radio values are text, so the rating is kept as text until it's sent.
    const [rating, setRating] = useState(review ? String(review.rating) : "");
    const [comment, setComment] = useState(review?.comment ?? "");
    const [errors, setErrors] = useState(NO_ERRORS);
    const [submitting, setSubmitting] = useState(false);
    const ids = useId();
    const hintId = `${ids}-hint`;
    const ratingErrorId = `${ids}-rating-error`;

    async function handleSubmit(event) {
        event.preventDefault();
        setSubmitting(true);
        setErrors(NO_ERRORS);
        // The server only takes a real number: "4" as text gets a 400. No
        // choice yet is sent as null, so the server says "Rating is required."
        const body = { rating: rating === "" ? null : Number(rating), comment };
        try {
            const saved = review
                ? await apiFetch(`/spots/${spotId}/reviews/${review.id}`, { method: "PUT", body })
                : await apiFetch(`/spots/${spotId}/reviews`, { method: "POST", body });
            onSaved(saved);
        } catch (err) {
            setSubmitting(false);
            if (err instanceof ApiError && err.status === 401) {
                onExpired();
                return;
            }
            if (err instanceof ApiError && err.status === 409) {
                onConflict(err.data?.error ?? "You've already reviewed this spot.");
                return;
            }
            setErrors(formErrorsFrom(err));
        }
    }

    const ratingError = errors.fields.rating;
    return (
        // noValidate: the server's messages are the only rules shown.
        <form className="review-form" onSubmit={handleSubmit} noValidate>
            {errors.message && (
                <p role="alert" className="form-error">
                    {errors.message}
                </p>
            )}
            {/* A fieldset groups the five radio buttons, and its legend names
                the group, so a screen reader says "Rating, 4 of 5" rather
                than a bare "4". */}
            <fieldset
                className="rating-field"
                aria-describedby={[hintId, ratingError && ratingErrorId].filter(Boolean).join(" ")}
            >
                <legend>Rating</legend>
                <p id={hintId} className="form-hint">
                    1 is poor, 5 is great.
                </p>
                <div className="rating-options">
                    {RATINGS.map((value) => (
                        <label key={value}>
                            <input
                                type="radio"
                                name="rating"
                                value={value}
                                checked={rating === value}
                                onChange={(e) => setRating(e.target.value)}
                                aria-invalid={ratingError ? true : undefined}
                            />
                            {value}
                        </label>
                    ))}
                </div>
                {ratingError && (
                    <p id={ratingErrorId} className="form-error">
                        {ratingError}
                    </p>
                )}
            </fieldset>
            {/* maxLength counts UTF-16 units, the server counts characters, so
                the browser's limit is the stricter one (an emoji uses two). */}
            <FormField
                as="textarea"
                label="Comment (optional)"
                name="comment"
                rows={4}
                maxLength={1000}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                error={errors.fields.comment}
            />
            <div className="form-actions">
                <button type="submit" disabled={submitting}>
                    {submitting ? "Saving…" : review ? "Save changes" : "Post review"}
                </button>
                {onCancel && (
                    <button type="button" onClick={onCancel} disabled={submitting}>
                        Cancel
                    </button>
                )}
            </div>
        </form>
    );
}
