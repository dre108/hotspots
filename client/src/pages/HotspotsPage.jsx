import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { apiFetch, isUnreachable } from "../api.js";
import SpotCard from "../components/SpotCard.jsx";
import { CATEGORIES } from "../spots/categories.js";
import { HOTSPOT_RULE } from "../spots/hotspot-rule.js";

export default function HotspotsPage() {
    // The filter lives in the URL (/hotspots?category=Cafe), so a refresh keeps
    // it, Back undoes it, and the link can be shared (same idea as Browse).
    const [searchParams, setSearchParams] = useSearchParams();
    const category = searchParams.get("category") ?? "";
    // The server's default is the top 10, so no limit is sent.
    const path = category ? `/hotspots?${new URLSearchParams({ category })}` : "/hotspots";

    // Bumped by "Try again" to repeat the same request.
    const [attempt, setAttempt] = useState(0);
    const requestKey = `${path}#${attempt}`;

    // The last answer and which request it belongs to (see BrowsePage).
    const [result, setResult] = useState({ key: null, spots: null, error: null });

    useEffect(() => {
        let ignore = false; // set when the filter changes before this answer arrives
        apiFetch(path)
            .then((spots) => {
                if (!ignore) setResult({ key: requestKey, spots, error: null });
            })
            .catch((error) => {
                if (!ignore) setResult({ key: requestKey, spots: null, error });
            });
        return () => {
            ignore = true;
        };
    }, [path, requestKey]);

    function handleSubmit(event) {
        event.preventDefault(); // stop the browser's full-page form submit
        const chosen = new FormData(event.currentTarget).get("category");
        setSearchParams(chosen ? { category: chosen } : {});
    }

    return (
        <section>
            <h1>Top Hotspots</h1>
            <p>The best-rated spots right now. {HOTSPOT_RULE}</p>

            {/* key: when the URL's filter changes (Back, a link), the form is
                rebuilt so the dropdown shows the filter being displayed. */}
            <form key={category} className="search-form" onSubmit={handleSubmit}>
                <div className="form-field">
                    <label htmlFor="hotspots-category">Category</label>
                    <select id="hotspots-category" name="category" defaultValue={category}>
                        <option value="">All categories</option>
                        {CATEGORIES.map((name) => (
                            <option key={name} value={name}>
                                {name}
                            </option>
                        ))}
                    </select>
                </div>
                <button type="submit">Show</button>
            </form>

            <Results
                loading={result.key !== requestKey}
                spots={result.spots}
                error={result.error}
                category={category}
                onRetry={() => setAttempt((n) => n + 1)}
            />
        </section>
    );
}

function Results({ loading, spots, error, category, onRetry }) {
    if (loading) {
        return <p role="status">Loading hotspots…</p>;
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
        return category ? (
            <p role="status">
                No {category} hotspots yet. <Link to="/hotspots">See all categories</Link>
            </p>
        ) : (
            <p role="status">
                No hotspots yet. <Link to="/">Browse spots</Link> and review your favorites.
            </p>
        );
    }

    // An ordered list: the position is the rank, and screen readers announce it.
    return (
        <ol className="spot-list hotspot-ranking">
            {spots.map((spot) => (
                <li key={spot.id}>
                    <SpotCard spot={spot} />
                </li>
            ))}
        </ol>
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
    return "Something went wrong loading hotspots. Please try again.";
}
