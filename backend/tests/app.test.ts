import request from "supertest";

describe("standalone production API", () => {
  const originalNodeEnv = process.env.NODE_ENV;
  const originalServeFrontend = process.env.SERVE_FRONTEND;

  beforeAll(() => {
    process.env.NODE_ENV = "production";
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

    jest.resetModules();
  });

  it("serves the API welcome route without requiring a frontend build", async () => {
    const { default: app } = await import("../src/app");
    const response = await request(app).get("/");

    expect(response.status).toBe(200);
    expect(response.text).toBe("Welcome to Social Media Platform API");
  });
});
