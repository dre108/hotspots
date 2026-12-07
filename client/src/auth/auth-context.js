import { createContext, useContext } from "react";

// Shared login state, filled in by <AuthProvider>. Kept apart from the
// provider component so that file exports only a component (what Vite's
// hot reload needs to swap it in place).
export const AuthContext = createContext(null);

// { user, login, signup, logout, sessionExpired }. user is undefined while the app is still
// asking the server, null when logged out, or { id, email, username, createdAt }.
export function useAuth() {
    const auth = useContext(AuthContext);
    if (auth === null) {
        throw new Error("useAuth must be used inside <AuthProvider>.");
    }
    return auth;
}
