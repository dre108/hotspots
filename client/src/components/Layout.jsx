import { useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useAuth } from "../auth/auth-context.js";

// NavLink adds the "active" class to the link for the current page. A link
// also counts as active on the pages below it (/spots/new would light up a
// /spots link), but React Router never does that for "/": its check needs the
// next character after "/" to be another "/", so Browse is only active on "/".
const NAV_LINKS = [
    { to: "/", label: "Browse" },
    { to: "/hotspots", label: "Top Hotspots" },
    { to: "/spots/new", label: "Add a spot" },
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
                <AccountArea />
            </header>
            <main>
                <Outlet />
            </main>
        </>
    );
}

function AccountArea() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [logoutFailed, setLogoutFailed] = useState(false);

    // Still asking the server: show nothing rather than flash "Log in" at
    // someone who is logged in.
    if (user === undefined) {
        return <div className="account" />;
    }

    if (user === null) {
        return (
            <nav aria-label="Account" className="account">
                <NavLink to="/login">Log in</NavLink>
                <NavLink to="/signup">Sign up</NavLink>
            </nav>
        );
    }

    async function handleLogout() {
        setLogoutFailed(false);
        try {
            await logout();
            navigate("/");
        } catch {
            setLogoutFailed(true);
        }
    }

    return (
        <div className="account">
            <span>
                Logged in as <strong>{user.username}</strong>
            </span>
            <button type="button" onClick={handleLogout}>
                Log out
            </button>
            {logoutFailed && (
                <span role="alert" className="form-error">
                    Couldn't log out: can't reach the server.
                </span>
            )}
        </div>
    );
}
