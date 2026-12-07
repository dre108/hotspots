import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import FormField from "../components/FormField.jsx";
import { useAuth } from "../auth/auth-context.js";
import { formErrorsFrom } from "../auth/form-errors.js";
import { returnPath } from "../auth/return-path.js";

const NO_ERRORS = { fields: {}, message: null };

export default function LoginPage() {
    const { user, login } = useAuth();
    // Set when a page sent us here to log in first (see return-path.js).
    const { state } = useLocation();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errors, setErrors] = useState(NO_ERRORS);
    const [submitting, setSubmitting] = useState(false);

    // Logged in: go back to the page that sent us here, or to Browse. This
    // covers both arriving here already logged in and a login that just
    // succeeded (login() updates user). "replace" swaps this page out of the
    // history, so Back doesn't return to the form.
    if (user) {
        return <Navigate to={returnPath(state)} replace />;
    }

    async function handleSubmit(event) {
        event.preventDefault(); // stop the browser's full-page form post
        setSubmitting(true);
        setErrors(NO_ERRORS);
        try {
            await login(email, password); // success re-renders with user set (see above)
        } catch (err) {
            setErrors(formErrorsFrom(err));
            setSubmitting(false);
        }
    }

    return (
        <section>
            <h1>Log in</h1>
            {/* noValidate: the server's messages are the only rules shown, so
                the browser's own pop-ups don't contradict them. */}
            <form onSubmit={handleSubmit} noValidate>
                {errors.message && (
                    <p role="alert" className="form-error">
                        {errors.message}
                    </p>
                )}
                <FormField
                    label="Email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    error={errors.fields.email}
                />
                <FormField
                    label="Password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={errors.fields.password}
                />
                <button type="submit" disabled={submitting}>
                    {submitting ? "Logging in..." : "Log in"}
                </button>
            </form>
            <p>
                {/* state passes the way back along, in case they sign up instead. */}
                New here?{" "}
                <Link to="/signup" state={state}>
                    Create an account
                </Link>
            </p>
        </section>
    );
}
