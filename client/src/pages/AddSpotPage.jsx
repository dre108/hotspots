import { useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ApiError, apiFetch, isUnreachable } from "../api.js";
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
    // True after the server said the login ran out while saving or searching.
    const [expired, setExpired] = useState(false);
    // The business picked from place search, or null when typing by hand.
    const [picked, setPicked] = useState(null);
    // After a 409: the spot that already has this place, to link to.
    const [duplicateId, setDuplicateId] = useState(null);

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
                        Your login expired, so the spot wasn't added. Log in again to add it.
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

    function handleExpired() {
        setExpired(true);
        sessionExpired(); // the page re-renders as logged out (above)
    }

    // One handler for all three fields: each one's name says which it is.
    function handleChange(event) {
        setForm({ ...form, [event.target.name]: event.target.value });
    }

    // Picking a business fills in its name and address (locked while picked);
    // the category is still the user's choice.
    function handlePick(place) {
        setPicked(place);
        setForm({ ...form, name: place.name, address: place.address });
        setErrors(NO_ERRORS);
        setDuplicateId(null);
    }

    // "Change": back to searching or typing, with the picked details cleared.
    function handleUnpick() {
        setPicked(null);
        setForm({ ...form, name: "", address: "" });
        setErrors(NO_ERRORS);
        setDuplicateId(null);
    }

    async function handleSubmit(event) {
        event.preventDefault();
        setSubmitting(true);
        setErrors(NO_ERRORS);
        setDuplicateId(null);
        // A picked business also sends Google's id and coordinates, so the
        // server can store them and refuse the same place twice.
        const body = picked
            ? { ...form, googlePlaceId: picked.googlePlaceId, latitude: picked.latitude, longitude: picked.longitude }
            : form;
        try {
            // Sent as typed: the server trims and checks every field.
            const spot = await apiFetch("/spots", { method: "POST", body });
            // replace: Back skips the used form, so it can't be sent again by accident.
            navigate(`/spots/${spot.id}`, { replace: true });
        } catch (err) {
            setSubmitting(false);
            if (err instanceof ApiError && err.status === 401) {
                handleExpired();
                return;
            }
            if (err instanceof ApiError && err.status === 409) {
                setDuplicateId(err.data?.spotId ?? null);
            }
            setErrors(formErrorsFrom(err));
        }
    }

    return (
        <section>
            <h1>Add a spot</h1>
            <p>Know a place worth rating? Find it below, or type in its details yourself.</p>
            <PlaceSearch picked={picked} onPick={handlePick} onUnpick={handleUnpick} onExpired={handleExpired} />

            <h2>Spot details</h2>
            {/* noValidate: the server's messages are the only rules shown. */}
            <form onSubmit={handleSubmit} noValidate>
                {errors.message && (
                    <p role="alert" className="form-error">
                        {errors.message}
                        {duplicateId && (
                            <>
                                {" "}
                                <Link to={`/spots/${duplicateId}`}>See it on Hotspots</Link>
                            </>
                        )}
                    </p>
                )}
                <FormField
                    label="Name"
                    name="name"
                    maxLength={100}
                    value={form.name}
                    onChange={handleChange}
                    readOnly={picked !== null}
                    hint={picked ? "From the business you picked." : undefined}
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
                    readOnly={picked !== null}
                    hint={picked ? "From the business you picked." : undefined}
                    error={errors.fields.address}
                />
                <button type="submit" disabled={submitting}>
                    {submitting ? "Adding spot…" : "Add spot"}
                </button>
            </form>
        </section>
    );
}

const SEARCH_IDLE = { status: "idle", results: [], message: null, fieldError: null };
const UNAVAILABLE = "Business search isn't available right now. Enter the details below.";

// Search real businesses (GET /places/search) and pick one. When search
// can't work (no Google key yet: 503; Google down: 502; offline), it says so
// and the details form below still works by hand.
function PlaceSearch({ picked, onPick, onUnpick, onExpired }) {
    const [query, setQuery] = useState("");
    const [search, setSearch] = useState(SEARCH_IDLE);
    // Counts searches, so an older, slower answer can't replace a newer one.
    const latest = useRef(0);
    const headingId = useId();

    async function handleSearch(event) {
        event.preventDefault();
        const thisSearch = ++latest.current;
        setSearch({ ...SEARCH_IDLE, status: "loading" });
        try {
            // Sent as typed: the server trims and checks it.
            const results = await apiFetch(`/places/search?q=${encodeURIComponent(query)}`);
            if (thisSearch !== latest.current) return;
            setSearch({ ...SEARCH_IDLE, status: "done", results });
        } catch (err) {
            if (thisSearch !== latest.current) return;
            if (err instanceof ApiError && err.status === 401) {
                setSearch(SEARCH_IDLE);
                onExpired();
                return;
            }
            if (err instanceof ApiError && err.status === 400 && err.data?.errors?.q) {
                setSearch({ ...SEARCH_IDLE, fieldError: err.data.errors.q });
                return;
            }
            setSearch({
                ...SEARCH_IDLE,
                status: "failed",
                message: isUnreachable(err)
                    ? UNAVAILABLE
                    : "Something went wrong searching. Try again, or enter the details below.",
            });
        }
    }

    if (picked) {
        return (
            <section className="place-search" aria-labelledby={headingId}>
                <h2 id={headingId}>Find the business</h2>
                <p>
                    Picked: <strong>{picked.name}</strong>, {picked.address}
                </p>
                <button type="button" onClick={onUnpick}>
                    Change
                </button>
            </section>
        );
    }

    return (
        <section className="place-search" aria-labelledby={headingId}>
            <h2 id={headingId}>Find the business</h2>
            <form role="search" aria-labelledby={headingId} onSubmit={handleSearch} noValidate>
                <FormField
                    label="Business name and area"
                    name="q"
                    hint={'For example "pizza near downtown Chicago".'}
                    maxLength={100}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    error={search.fieldError}
                />
                {/* Not disabled while searching: fixing a typo and searching
                    again is fine, the newest search wins (see latest above). */}
                <button type="submit">Search</button>
            </form>
            {search.status === "loading" && <p role="status">Searching…</p>}
            {search.status === "failed" && (
                <p role="alert" className="form-error">
                    {search.message}
                </p>
            )}
            {search.status === "done" && search.results.length === 0 && (
                <p role="status">No businesses found. Try different words, or enter the details below.</p>
            )}
            {search.status === "done" && search.results.length > 0 && (
                <ul className="place-results" aria-label="Matching businesses">
                    {search.results.map((place) => (
                        <li key={place.googlePlaceId}>
                            <button type="button" onClick={() => onPick(place)}>
                                <strong>{place.name}</strong> <span>{place.address}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
