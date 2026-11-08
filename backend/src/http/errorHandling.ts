/**
 * FILE: src/http/errorHandling.ts
 * PURPOSE: One consistent JSON answer for unknown API addresses and
 * for anything a route didn't handle itself.
 *
 * Express 5 passes errors thrown in async handlers here, so a route
 * only needs its own try/catch when it wants a more specific answer.
 * Every error response has the shape { "error": "<message>" }, and
 * internal details (stack traces, SQL) are logged, never sent.
 */

import type { NextFunction, Request, Response } from "express";

export function apiNotFound(_req: Request, res: Response): void {
  res.status(404).json({ error: "Not found." });
}

type BodyParserError = Error & { type?: string; status?: number };

export function apiErrorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // Headers already sent: let Express close the connection.
  if (res.headersSent) {
    next(error);
    return;
  }

  const parserError = error as BodyParserError;
  if (parserError?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Request body must be valid JSON." });
    return;
  }
  if (parserError?.type === "entity.too.large") {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }

  console.error(`Unhandled error on ${req.method} ${req.originalUrl}:`, error);
  res.status(500).json({ error: "Something went wrong. Please try again." });
}
