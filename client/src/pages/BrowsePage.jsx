import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { apiFetch } from "../api.js";
import FormField from "../components/FormField.jsx";
import SpotCard from "../components/SpotCard.jsx";
import { CATEGORIES } from "../spots/categories.js";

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

    // Bumped by "Try again" to repeat the same request.
    const [attempt, setAttempt] = useState(0);
    const requestKey = `${queryString}#${attempt}`;

    // The last answer and which request it belongs to. While the newest
    // request hasn't answered yet, the page shows "Loading" instead of
    // results for an older search.
    const [result, setResult] = useState({ key: null, spots: null, error: null });

    useEffect(() => {
        let ignore = false; // set when the search changes before this answer arrives
        apiFetch(queryString ? `/spots?${queryString}` : "/spots")
            .then((spots) => {
                if (!ignore) setResult({ key: requestKey, spots, error: null });
            })
            .catch((error) => {
                if (!ignore) setResult({ key: requestKey, spots: null, error });
            });
        return () => {
            ignore = true;
        };
    }, [queryString, requestKey]);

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

            <Results
                loading={result.key !== requestKey}
                spots={result.spots}
                error={result.error}
                filtered={queryString !== ""}
                onRetry={() => setAttempt((n) => n + 1)}
            />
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
                <button type="button" onClick={onRetry}>
                    Try again
                </button>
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

// 502, 503 and 504 come from a proxy in front of the API when the API doesn't
// answer: Vite's dev proxy (a 502 with an empty body) or a host like Render.
const UNREACHABLE = [0, 502, 503, 504];

function errorMessage(error) {
    if (UNREACHABLE.includes(error.status)) {
        return "Can't reach the server. Check your connection and try again.";
    }
    // 400: the server says which filter it rejected, e.g. an unknown category.
    if (error.status === 400 && error.data?.errors) {
        return Object.values(error.data.errors).join(" ");
    }
    return "Something went wrong loading spots. Please try again.";
}
