import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";
// Adds DOM checks such as toBeInTheDocument() and toHaveClass() to expect().
import "@testing-library/jest-dom/vitest";

// Testing Library only cleans up on its own when Vitest's globals are on.
// They're off here, so unmount whatever each test rendered.
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals(); // put the real fetch back after tests that faked it
});
