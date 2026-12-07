// Where to go after logging in or signing up. A page that needs a login links
// to /login with state={{ from: "/spots/new" }}; that state lives in the
// browser's history entry, not the URL, so a link from another site can't set
// it. Still, only a path inside this app is accepted ("//evil.example" would
// be another site), and anything else means Browse.
export function returnPath(state) {
    const from = state?.from;
    return typeof from === "string" && from.startsWith("/") && !from.startsWith("//") ? from : "/";
}
