import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import FormField from "../components/FormField.jsx";
import { useAuth } from "../auth/auth-context.js";
import { formErrorsFrom } from "../auth/form-errors.js";
import { returnPath } from "../auth/return-path.js";

const NO_ERRORS = { fields: {}, message: null };

export default function SignupPage() {
    const { user, signup } = useAuth();
    // Set when a page sent us here to log in first (see return-path.js).
    const { state } = useLocation();
    const [form, setForm] = useState({ email: "", username: "", password: "" });
    const [errors, setErrors] = useState(NO_ERRORS);
    const [submitting, setSubmitting] = useState(false);

    // Logged in (already, or by the signup that just succeeded): go back to
    // the page that sent us here, or to Browse.
    if (user) {
        return <Navigate to={returnPath(state)} replace />;
    }

    // One handler for all three inputs: each input's name says which field.
    function handleChange(event) {
        setForm({ ...form, [event.target.name]: event.target.value });
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setSubmitting(true);
        setErrors(NO_ERRORS);
        try {
            await signup(form); // success re-renders with user set (see above)
        } catch (err) {
            setErrors(formErrorsFrom(err));
            setSubmitting(false);
        }
    }

    return (
        <section>
            <h1>Sign up</h1>
            <form onSubmit={handleSubmit} noValidate>
                {errors.message && (
                    <p role="alert" className="form-error">
                        {errors.message}
                    </p>
                )}
                <FormField
                    label="Email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={handleChange}
                    error={errors.fields.email}
                />
                <FormField
                    label="Username"
                    name="username"
                    autoComplete="username"
                    hint="3-20 characters: letters, numbers, or underscores."
                    value={form.username}
                    onChange={handleChange}
                    error={errors.fields.username}
                />
                <FormField
                    label="Password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    hint="At least 15 characters. A few random words work well."
                    value={form.password}
                    onChange={handleChange}
                    error={errors.fields.password}
                />
                <button type="submit" disabled={submitting}>
                    {submitting ? "Creating account..." : "Sign up"}
                </button>
            </form>
            <p>
                Already have an account?{" "}
                <Link to="/login" state={state}>
                    Log in
                </Link>
            </p>
        </section>
    );
}
