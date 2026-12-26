import { json } from "./_shared.js";

// GET /api/health -> { live: true, mode: "byok" }
export const onRequestGet = () => json({ live: true, mode: "byok" });
