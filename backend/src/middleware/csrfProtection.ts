import type { RequestHandler } from "express";
import { AppError } from "../utils/AppError";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export const csrfProtection: RequestHandler = (req, _res, next) => {
  if (safeMethods.has(req.method)) {
    next();
    return;
  }

  const allowedOrigin = new URL(
    process.env.CLIENT_URL || "http://localhost:5173"
  ).origin;
  const requestOrigin = req.get("origin");
  const fetchSite = req.get("sec-fetch-site");

  if (
    (requestOrigin && requestOrigin !== allowedOrigin) ||
    (!requestOrigin && fetchSite === "cross-site")
  ) {
    next(new AppError(403, "Request origin is not allowed"));
    return;
  }

  next();
};
