import { ApiError, isUnreachable } from "../api.js";

// Turns a failed form submit (login, signup, add a spot, a review) into what
// the form shows:
// - fields: the server's per-field messages from a 400 ({ errors: {...} })
// - message: one line for the whole form (wrong password, taken, not yours,
//   not found, offline...)
const OWN_MESSAGE_STATUSES = [401, 403, 404, 409];

export function formErrorsFrom(err) {
    if (err instanceof ApiError && err.status === 400 && err.data?.errors) {
        return { fields: err.data.errors, message: null };
    }
    if (err instanceof ApiError && isUnreachable(err)) {
        return { fields: {}, message: "Can't reach the server. Check your connection and try again." };
    }
    if (err instanceof ApiError && OWN_MESSAGE_STATUSES.includes(err.status) && err.data?.error) {
        return { fields: {}, message: err.data.error };
    }
    return { fields: {}, message: "Something went wrong. Please try again." };
}
