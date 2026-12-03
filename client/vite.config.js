import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// https://vite.dev/config/
export default defineConfig({
    plugins: [react()],
    server: {
        // In development the browser only talks to Vite. Anything under /api is
        // passed on to the Express server with the /api prefix removed, so
        // fetch("/api/spots") reaches http://localhost:3000/spots. One origin
        // for the browser means no CORS setup is needed while developing.
        proxy: {
            "/api": {
                target: "http://localhost:3000",
                rewrite: (path) => path.replace(/^\/api/, ""),
            },
        },
    },
    test: {
        // Components need a browser-like document; jsdom provides one in Node.
        environment: "jsdom",
        setupFiles: ["./src/test/setup.js"],
    },
});
