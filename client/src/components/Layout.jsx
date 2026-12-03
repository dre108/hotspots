import { Link, NavLink, Outlet } from "react-router";

// NavLink adds the "active" class to the link for the current page. A link
// also counts as active on the pages below it (/spots/new would light up a
// /spots link), but React Router never does that for "/": its check needs the
// next character after "/" to be another "/", so Browse is only active on "/".
const NAV_LINKS = [
    { to: "/", label: "Browse" },
    { to: "/hotspots", label: "Top Hotspots" },
    { to: "/spots/new", label: "Add a spot" },
    { to: "/login", label: "Log in" },
    { to: "/signup", label: "Sign up" },
];

export default function Layout() {
    return (
        <>
            <header className="site-header">
                <Link to="/" className="brand">
                    Hotspots
                </Link>
                <nav aria-label="Main">
                    {NAV_LINKS.map(({ to, label }) => (
                        <NavLink key={to} to={to}>
                            {label}
                        </NavLink>
                    ))}
                </nav>
            </header>
            <main>
                <Outlet />
            </main>
        </>
    );
}
