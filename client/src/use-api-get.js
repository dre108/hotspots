import { useEffect, useState } from "react";
import { apiFetch } from "./api.js";

// Loads one GET request for a page: useApiGet("/hotspots?category=Cafe").
// Returns { loading, data, error, retry }:
//   loading: true until the answer for the current path (and attempt) arrives
//   data:    the parsed JSON, or null after an error
//   error:   the ApiError, or null
//   retry:   asks again for the same path ("Try again")
export function useApiGet(path) {
    // Bumped by retry() to repeat the same request.
    const [attempt, setAttempt] = useState(0);
    const requestKey = `${path}#${attempt}`;

    // The last answer and which request it belongs to. While the newest
    // request hasn't answered yet, loading is true, so the page shows
    // "Loading" instead of results for an older path.
    const [result, setResult] = useState({ key: null, data: null, error: null });

    useEffect(() => {
        let ignore = false; // set when the path changes before this answer arrives
        apiFetch(path)
            .then((data) => {
                if (!ignore) setResult({ key: requestKey, data, error: null });
            })
            .catch((error) => {
                if (!ignore) setResult({ key: requestKey, data: null, error });
            });
        return () => {
            ignore = true;
        };
    }, [path, requestKey]);

    return {
        loading: result.key !== requestKey,
        data: result.data,
        error: result.error,
        retry: () => setAttempt((n) => n + 1),
    };
}
