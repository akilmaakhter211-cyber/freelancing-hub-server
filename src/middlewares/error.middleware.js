import { ApiError } from "../utils/api-error.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: "Resource not found",
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const isMulterError = error.name === "MulterError";
  const statusCode = error instanceof ApiError
    ? error.statusCode
    : isMulterError
      ? error.code === "LIMIT_FILE_SIZE"
        ? 413
        : 400
      : error.statusCode || 500;
  const message = isMulterError
    ? error.code === "LIMIT_FILE_SIZE"
      ? "Image files must be 5 MB or smaller"
      : "Image upload contains too many files or an unexpected file field"
    : error.message;

  res.status(statusCode).json({
    success: false,
    message:
      statusCode === 500
        ? "Internal server error"
        : message,
    ...(error.details ? { details: error.details } : {}),
  });
}
