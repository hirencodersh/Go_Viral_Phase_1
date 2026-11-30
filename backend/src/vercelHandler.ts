import type { Request, Response } from "express";
import { ZodError } from "zod";
import app from "./app";
import connectDB from "./config/database";
import { getConfig } from "./config/env";

let initialization: Promise<void> | undefined;

const initialize = (): Promise<void> => {
  if (!initialization) {
    initialization = (async () => {
      getConfig();
      await connectDB();
    })().catch((error: unknown) => {
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
};

const vercelHandler = async (req: Request, res: Response): Promise<void> => {
  try {
    await initialize();
    app(req, res);
  } catch (error) {
    const details =
      error instanceof ZodError
        ? error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ")
        : error instanceof Error
          ? error.message
          : "Unknown startup error";
    console.error("Vercel API initialization failed:", details);
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({
      success: false,
      message: "API service is unavailable",
    }));
  }
};

export default vercelHandler;
