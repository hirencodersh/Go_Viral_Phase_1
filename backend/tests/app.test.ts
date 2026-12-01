import request from "supertest";

jest.setTimeout(15_000);

describe("standalone production API", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalServeFrontend = process.env.SERVE_FRONTEND;
  const originalClientUrl = process.env.CLIENT_URL;

  beforeAll(() => {
    process.env.NODE_ENV = "production";
    process.env.CLIENT_URL = "http://localhost:5173";
    delete process.env.SERVE_FRONTEND;
    jest.resetModules();
  });

  afterAll(() => {
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }

    if (originalServeFrontend === undefined) {
      delete process.env.SERVE_FRONTEND;
    } else {
      process.env.SERVE_FRONTEND = originalServeFrontend;
    }

    if (originalClientUrl === undefined) {
      delete process.env.CLIENT_URL;
    } else {
      process.env.CLIENT_URL = originalClientUrl;
    }

    jest.resetModules();
  });

  it("serves the API welcome route without requiring a frontend build", async () => {
    const { default: app } = await import("../src/app");
    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.text).toBe("Welcome to Social Media Platform API");
  });

  it("trusts Render's proxy hop and rejects cross-origin state changes", async () => {
    const { default: app } = await import("../src/app");

    expect(app.get("trust proxy")).toBe(1);

    const blocked = await request(app)
      .post("/api/auth/forgot-password")
      .set("Origin", "https://attacker.example")
      .set("X-Forwarded-For", "203.0.113.10")
      .send({ email: "person@example.test" });

    expect(blocked.status).toBe(403);

    const allowed = await request(app)
      .post("/api/auth/forgot-password")
      .set("Origin", "http://localhost:5173")
      .set("X-Forwarded-For", "203.0.113.11")
      .send({});

    expect(allowed.status).toBe(400);
  });
});
