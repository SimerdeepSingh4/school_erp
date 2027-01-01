import crypto from "node:crypto";

/**
 * Attach a request ID to each request and response header.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export function requestContext(req, res, next) {
  const incomingId = req.get("x-request-id");
  const requestId =
    incomingId && incomingId.trim()
      ? incomingId.trim().slice(0, 64)
      : `req_${crypto.randomUUID()}`;

  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);
  next();
}

/**
 * Structured HTTP error for predictable client recovery.
 */
export class AppError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} code
   * @param {string} message
   * @param {Array<{ field: string, message: string }>} [fields]
   */
  constructor(statusCode, code, message, fields = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

/**
 * Handle unmatched routes with the standard error envelope.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: "The requested resource was not found.",
      requestId: req.requestId || null,
    },
  });
}

/**
 * Translate thrown errors into sanitized HTTP responses.
 * @param {unknown} err
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} _next
 */
export function errorHandler(err, req, res, _next) {
  const requestId = req.requestId || null;

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        requestId,
        ...(err.fields ? { fields: err.fields } : {}),
      },
    });
  }

  if (err && typeof err === "object" && err.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON.",
        requestId,
      },
    });
  }

  if (err && typeof err === "object" && err.type === "entity.too.large") {
    return res.status(413).json({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "The uploaded document exceeds the 10 MB limit.",
        requestId,
      },
    });
  }

  const unavailableCodes = new Set(["ENOTFOUND", "EREFUSED", "ETIMEDOUT", "ECONNREFUSED", "ECONNRESET"]);
  const databaseUnavailable =
    err?.name === "MongoServerSelectionError" ||
    err?.name === "MongoNetworkError" ||
    err?.name === "MongoNetworkTimeoutError" ||
    unavailableCodes.has(err?.code) ||
    unavailableCodes.has(err?.cause?.code);
  if (databaseUnavailable) {
    console.error("Database unavailable:", {
      requestId,
      method: req.method,
      route: req.route?.path,
      errorName: err?.name || "Error",
      errorCode: err?.code || err?.cause?.code || null,
    });
    return res.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "The school database is temporarily unavailable. Please retry shortly.",
        requestId,
      },
    });
  }

  console.error("Unhandled request error:", {
    requestId,
    method: req.method,
    route: req.route?.path,
    code: typeof err?.code === "string" ? err.code : "INTERNAL_ERROR",
    errorName: typeof err?.name === "string" ? err.name : "Error",
    // Keep the useful database failure detail in server logs, while removing
    // Mongo connection strings and bounding the value to avoid secret leakage.
    errorMessage: String(err?.message || "Unknown error")
      .replace(/mongodb(?:\+srv)?:\/\/[^\s"'`]+/gi, "[redacted MongoDB URI]")
      .slice(0, 500),
  });

  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      requestId,
    },
  });
}
