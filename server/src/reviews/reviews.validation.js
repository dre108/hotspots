// Rating 1-5 also has a CHECK constraint in the database (add_reviews migration);
// this check is the friendly 400, the database is the safety net.
const RATING_MIN = 1;
const RATING_MAX = 5;
const COMMENT_MAX = 1000;

// Used for writing a review and for editing one: an edit sends the whole review,
// so a missing comment means "no comment".
export function validateReview(body) {
    const errors = {};
    // Express 5 leaves req.body undefined when no body is sent.
    const { rating, comment } = body ?? {};

    // A real JSON number only: "5" (a string) and 4.5 are both rejected.
    if (rating === undefined || rating === null) {
        errors.rating = "Rating is required.";
    } else if (!Number.isInteger(rating) || rating < RATING_MIN || rating > RATING_MAX) {
        errors.rating = `Rating must be a whole number from ${RATING_MIN} to ${RATING_MAX}.`;
    }

    // Optional. Blank or missing becomes null, so "   " isn't saved as a comment.
    let cleanComment = null;
    if (comment !== undefined && comment !== null) {
        if (typeof comment !== "string") {
            errors.comment = "Comment must be text.";
        } else {
            cleanComment = comment.trim() || null;
            // Counted by code point, like spot names: an emoji is one character.
            if (cleanComment && [...cleanComment].length > COMMENT_MAX) {
                errors.comment = `Comment must be at most ${COMMENT_MAX} characters.`;
            }
        }
    }

    return { errors, data: { rating, comment: cleanComment } };
}
