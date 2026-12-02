import type { RequestHandler } from "express";
import { assertCreatorRole } from "../services/roleAuthorization.service";
import { AppError } from "../utils/AppError";
import { asyncHandler } from "../utils/asyncHandler";

export const requireCreator: RequestHandler = asyncHandler(
  async (req, _res, next) => {
    if (!req.auth) {
      throw new AppError(401, "Authentication required");
    }

    await assertCreatorRole(req.auth.userId);
    next();
  }
);
