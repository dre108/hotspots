import { Link, useSearchParams } from "react-router";
import { isUnreachable } from "../api.js";
import FormField from "../components/FormField.jsx";
import SpotCard from "../components/SpotCard.jsx";
import { CATEGORIES } from "../spots/categories.js";
import { useApiGet } from "../use-api-get.js";

// The server's limit for the search text (server/src/spots/spots.validation.js).
const SEARCH_MAX = 100;

export default function BrowsePage() {
    // The search lives in the URL (/?search=pizza&category=Cafe), so a refresh
    // keeps it, Back undoes it, and the link can be shared.
    const [searchParams, setSearchParams] = useSearchParams();
    const search = (searchParams.get("search") ?? "").trim();
    const category = searchParams.get("category") ?? "";

    const apiQuery = new URLSearchParams();
    if (search) apiQuery.set("search", search);
    if (category) apiQuery.set("category", category);
    const queryString = apiQuery.toString();

    const { loading, data: spots, error, retry } = useApiGet(queryString ? `/spots?${queryString}` : "/spots");

    function handleSubmit(event) {
        event.preventDefault(); // stop the browser's full-page form submit
        // Values go into the URL as typed (blank ones left out); reading the
        // URL above trims them, which also covers a pasted link with spaces.
        const form = new FormData(event.currentTarget);
        const next = new URLSearchParams();
        for (const name of ["search", "category"]) {
            if (form.get(name)) next.set(name, form.get(name));
        }
        setSearchParams(next);
    }

    return (
        <section>
            <h1>Browse spots</h1>
            <p>Search local spots by name or category, best-rated first.</p>

            {/* key: a new search in the URL (Back, a link, Clear search) rebuilds
                the form, so the inputs always show the search being displayed. */}
            <form key={queryString} className="search-form" role="search" onSubmit={handleSubmit}>
                <FormField
                    label="Search by name"
                    name="search"
                    type="search"
                    defaultValue={search}
                    maxLength={SEARCH_MAX}
                />
                <div className="form-field">
                    <label htmlFor="browse-category">Category</label>
                    <select id="browse-category" name="category" defaultValue={category}>
                        <option value="">All categories</option>
                        {CATEGORIES.map((name) => (
                            <option key={name} value={name}>
                                {name}
                            </option>
                        ))}
                    </select>
                </div>
                <button type="submit">Search</button>
            </form>

            <Results loading={loading} spots={spots} error={error} filtered={queryString !== ""} onRetry={retry} />
        </section>
    );
}

function Results({ loading, spots, error, filtered, onRetry }) {
    if (loading) {
        return <p role="status">Loading spots…</p>;
    }

    if (error) {
        return (
            <div role="alert">
                <p className="form-error">{errorMessage(error)}</p>
                {/* A 400 means the search itself was rejected: asking again
                    would fail the same way, so offer a fresh start instead. */}
                {error.status === 400 ? (
                    <Link to="/">Clear search</Link>
                ) : (
                    <button type="button" onClick={onRetry}>
                        Try again
                    </button>
                )}
            </div>
        );
    }

    if (spots.length === 0) {
        return filtered ? (
            <p role="status">
                No spots match your search. <Link to="/">Clear search</Link>
            </p>
        ) : (
            <p role="status">
                No spots yet. <Link to="/spots/new">Add the first one</Link>
            </p>
        );
    }

    return (
        <>
            <p role="status">{spots.length === 1 ? "1 spot" : `${spots.length} spots`}</p>
            <ul className="spot-list">
                {spots.map((spot) => (
                    <li key={spot.id}>
                        <SpotCard spot={spot} />
                    </li>
                ))}
            </ul>
        </>
    );
}

function errorMessage(error) {
    if (isUnreachable(error)) {
        return "Can't reach the server. Check your connection and try again.";
    }
    // 400: the server says which filter it rejected, e.g. an unknown category.
    if (error.status === 400 && error.data?.errors) {
        return Object.values(error.data.errors).join(" ");
    }
    return "Something went wrong loading spots. Please try again.";
}
