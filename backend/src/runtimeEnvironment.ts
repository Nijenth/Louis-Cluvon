import "dotenv/config";

import { validateEnvironment } from "./environment.js";

export const runtimeEnvironment = validateEnvironment(process.env);
