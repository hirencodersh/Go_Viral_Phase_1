import { createServer, type Server } from "http";
import type { Request, Response } from "express";
import request from "supertest";
import connectDB from "../src/config/database";
import vercelHandler from "../src/vercelHandler";

jest.mock("../src/config/database", () => ({
  __esModule: true,
  default: jest.fn(),
}));

const database = jest.mocked(connectDB);

describe("Vercel API handler", () => {
  const previousEnvironment = {
    nodeEnv: process.env.NODE_ENV,
    mongoUri: process.env.MONGO_URI,
    jwtSecret: process.env.JWT_SECRET,
    clientUrl: process.env.CLIENT_URL,
  };

  afterAll(() => {
    if (previousEnvironment.nodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previousEnvironment.nodeEnv;
    }
    if (previousEnvironment.mongoUri === undefined) {
      delete process.env.MONGO_URI;
    } else {
      process.env.MONGO_URI = previousEnvironment.mongoUri;
    }
    if (previousEnvironment.jwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousEnvironment.jwtSecret;
    }
    if (previousEnvironment.clientUrl === undefined) {
      delete process.env.CLIENT_URL;
    } else {
      process.env.CLIENT_URL = previousEnvironment.clientUrl;
    }
  });

  it("returns a visible startup error, then reuses a successful DB connection", async () => {
    process.env.NODE_ENV = "test";
    process.env.MONGO_URI = "mongodb://localhost/test";
    process.env.JWT_SECRET = "test-secret-with-more-than-thirty-two-characters";
    process.env.CLIENT_URL = "http://localhost:5173";
    database
      .mockRejectedValueOnce(new Error("database unavailable"))
      .mockResolvedValue(undefined);
    const consoleError = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const server: Server = createServer((req, res) => {
      void vercelHandler(req as Request, res as Response);
    });

    try {
      const failed = await request(server).get("/api/health");
      const recovered = await request(server).get("/api/health");
      const warm = await request(server).get("/api/health");
      const nestedRoute = await request(server).get(
        "/api/[...path]?__path=auth/me"
      );

      expect(failed.status).toBe(503);
      expect(failed.body.message).toBe("API service is unavailable");
      expect(recovered.status).toBe(200);
      expect(warm.status).toBe(200);
      expect(nestedRoute.status).toBe(401);
      expect(nestedRoute.body.message).toBe("Authentication required");
      expect(database).toHaveBeenCalledTimes(2);
      expect(consoleError).toHaveBeenCalledWith(
        "Vercel API initialization failed:",
        "database unavailable"
      );
    } finally {
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });
      }
      consoleError.mockRestore();
      database.mockReset();
    }
  });
});
