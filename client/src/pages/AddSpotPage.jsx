import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, apiFetch } from "../api.js";
import FormField from "../components/FormField.jsx";
import { useAuth } from "../auth/auth-context.js";
import { formErrorsFrom } from "../auth/form-errors.js";
import { CATEGORIES } from "../spots/categories.js";

const NO_ERRORS = { fields: {}, message: null };
const EMPTY_SPOT = { name: "", category: "", address: "" };

// Sent along to Log in / Sign up so they bring the user back here after.
const BACK_HERE = { from: "/spots/new" };

export default function AddSpotPage() {
    const { user, sessionExpired } = useAuth();
    const navigate = useNavigate();
    const [form, setForm] = useState(EMPTY_SPOT);
    const [errors, setErrors] = useState(NO_ERRORS);
    const [submitting, setSubmitting] = useState(false);
    // True after the server said the login ran out while saving.
    const [expired, setExpired] = useState(false);

    // Still asking the server who's logged in.
    if (user === undefined) {
        return (
            <section>
                <h1>Add a spot</h1>
                <p role="status">Loading…</p>
            </section>
        );
    }

    if (user === null) {
        return (
            <section>
                <h1>Add a spot</h1>
                {expired && (
                    <p role="alert" className="form-error">
                        Your login expired before the spot was saved. Log in again to add it.
                    </p>
                )}
                {/* replace: this screen is only a stop on the way, so the login
                    page takes its place in the history. Otherwise Back from the
                    new spot would pass through the form a second time. */}
                <p>
                    <Link to="/login" state={BACK_HERE} replace>
                        Log in
                    </Link>{" "}
                    or{" "}
                    <Link to="/signup" state={BACK_HERE} replace>
                        sign up
                    </Link>{" "}
                    to add a spot.
                </p>
            </section>
        );
    }

    // One handler for all three fields: each one's name says which it is.
    function handleChange(event) {
        setForm({ ...form, [event.target.name]: event.target.value });
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setSubmitting(true);
        setErrors(NO_ERRORS);
        try {
            // Sent as typed: the server trims and checks every field.
            const spot = await apiFetch("/spots", { method: "POST", body: form });
            // replace: Back skips the used form, so it can't be sent again by accident.
            navigate(`/spots/${spot.id}`, { replace: true });
        } catch (err) {
            setSubmitting(false);
            if (err instanceof ApiError && err.status === 401) {
                setExpired(true);
                sessionExpired(); // the page re-renders as logged out (above)
                return;
            }
            setErrors(formErrorsFrom(err));
        }
    }

    return (
        <section>
            <h1>Add a spot</h1>
            <p>Know a place worth rating? Add it here.</p>
            {/* noValidate: the server's messages are the only rules shown. */}
            <form onSubmit={handleSubmit} noValidate>
                {errors.message && (
                    <p role="alert" className="form-error">
                        {errors.message}
                    </p>
                )}
                <FormField
                    label="Name"
                    name="name"
                    maxLength={100}
                    value={form.name}
                    onChange={handleChange}
                    error={errors.fields.name}
                />
                <FormField
                    as="select"
                    label="Category"
                    name="category"
                    value={form.category}
                    onChange={handleChange}
                    error={errors.fields.category}
                >
                    <option value="">Choose a category</option>
                    {CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                            {category}
                        </option>
                    ))}
                </FormField>
                <FormField
                    label="Address"
                    name="address"
                    autoComplete="street-address"
                    maxLength={200}
                    value={form.address}
                    onChange={handleChange}
                    error={errors.fields.address}
                />
                <button type="submit" disabled={submitting}>
                    {submitting ? "Adding spot…" : "Add spot"}
                </button>
            </form>
        </section>
    );
}
