import rateLimit, { ipKeyGenerator } from "express-rate-limit";

export const watchRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: 24,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.auth?.userId || ipKeyGenerator(req.ip || "0.0.0.0"),
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      message: "Too many video watch signals. Try again shortly.",
    });
  },
});
