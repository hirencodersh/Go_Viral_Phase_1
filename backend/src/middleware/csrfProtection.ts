import type { RequestHandler } from "express";
import { AppError } from "../utils/AppError";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (safeMethods.has(req.method)) {
    next();
    return;
  }

  const configuredOrigin = new URL(
    process.env.CLIENT_URL || "http://localhost:5173"
  );
  const allowedOrigins = new Set([configuredOrigin.origin]);
  if (
    process.env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1"].includes(configuredOrigin.hostname)
  ) {
    for (const hostname of ["localhost", "127.0.0.1"]) {
      const localOrigin = new URL(configuredOrigin);
      localOrigin.hostname = hostname;
      allowedOrigins.add(localOrigin.origin);
    }
  }
  const requestOrigin = req.get("origin");
  const fetchSite = req.get("sec-fetch-site");

  if (
    (requestOrigin && !allowedOrigins.has(requestOrigin)) ||
    (!requestOrigin && fetchSite === "cross-site")
  ) {
    next(new AppError(403, "Request origin is not allowed"));
    return;
  }

  next();
};
