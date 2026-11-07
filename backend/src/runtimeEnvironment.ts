import { validateEnvironment } from "./environment.js";

// Environment files are loaded by entry points, not here.
// See src/server.ts and docs/adr/0001.
export const runtimeEnvironment = validateEnvironment(process.env);
