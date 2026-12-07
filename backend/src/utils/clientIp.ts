import type { Request } from "express";
import { AppError } from "./AppError";

/** Uses Express's proxy-aware IP resolution; never read X-Forwarded-For directly. */
export const getClientIp = (req: Request): string => {
  const ip = req.ip || req.socket.remoteAddress;
  if (!ip) throw new AppError(400, "Could not determine the client IP address");
  return ip;
};
