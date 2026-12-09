import { Link, useSearchParams } from "react-router";
import { isUnreachable } from "../api.js";
import SpotCard from "../components/SpotCard.jsx";
import { CATEGORIES } from "../spots/categories.js";
import { HOTSPOT_RULE } from "../spots/hotspot-rule.js";
import { useApiGet } from "../use-api-get.js";

export default function HotspotsPage() {
    // The filter lives in the URL (/hotspots?category=Cafe), so a refresh keeps
    // it, Back undoes it, and the link can be shared (same idea as Browse).
    const [searchParams, setSearchParams] = useSearchParams();
    const category = searchParams.get("category") ?? "";
    // The server's default is the top 10, so no limit is sent.
    const path = category ? `/hotspots?${new URLSearchParams({ category })}` : "/hotspots";
    const { loading, data: spots, error, retry } = useApiGet(path);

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

            <Results loading={loading} spots={spots} error={error} category={category} onRetry={retry} />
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
                {/* A 400 means the filter itself was rejected: asking again
                    would fail the same way, so offer the unfiltered list. */}
                {error.status === 400 ? (
                    <Link to="/hotspots">See all categories</Link>
                ) : (
                    <button type="button" onClick={onRetry}>
                        Try again
                    </button>
                )}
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
