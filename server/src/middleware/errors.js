import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/* Wraps an async route so thrown errors reach the error handler. */
export const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function notFound(req, res) {
  res.status(404).json({ error: "not_found", message: "This endpoint does not exist." });
}

/* JSON errors with the right status. Never sends stack traces. */
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      error: "validation_error",
      message: "Some fields are missing or invalid.",
      fields: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }
  if (err.type === "entity.too.large") return res.status(413).json({ error: "too_large", message: "The request is too large." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "invalid_json", message: "The request body is not valid JSON." });

  const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
  if (status >= 500 && process.env.NODE_ENV !== "test") console.error(`[${new Date().toISOString()}] ${req.method} ${req.path}: ${err.message}`);
  res.status(status).json({
    error: status >= 500 ? "server_error" : "request_error",
    message: status >= 500 ? "Something went wrong. Please try again." : err.message,
    ...(err.details ? { details: err.details } : {}),
  });
}
