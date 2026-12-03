// Runs only when no route matched the request. Without it, Express answers an
// unknown URL with its own HTML "Cannot GET" page, while every other error
// from this API is JSON. Register it after every route, before the error handler.
export function notFound(req, res) {
    res.status(404).json({ error: "Not found." });
}
