import { Route, Routes } from "react-router";
import Layout from "./components/Layout.jsx";
import AddSpotPage from "./pages/AddSpotPage.jsx";
import BrowsePage from "./pages/BrowsePage.jsx";
import HotspotsPage from "./pages/HotspotsPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";
import SignupPage from "./pages/SignupPage.jsx";
import SpotPage from "./pages/SpotPage.jsx";

// Every page shares the Layout (header and nav); the matching page renders
// where the Layout puts its <Outlet />.
export default function App() {
    return (
        <Routes>
            <Route element={<Layout />}>
                <Route index element={<BrowsePage />} />
                <Route path="hotspots" element={<HotspotsPage />} />
                {/* React Router ranks a fixed path above a :param, so /spots/new
                    always means "add a spot", never a spot with the id "new". */}
                <Route path="spots/new" element={<AddSpotPage />} />
                <Route path="spots/:id" element={<SpotPage />} />
                <Route path="login" element={<LoginPage />} />
                <Route path="signup" element={<SignupPage />} />
                <Route path="*" element={<NotFoundPage />} />
            </Route>
        </Routes>
    );
}
