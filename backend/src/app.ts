
import express, { Application, Response } from "express";
import path from "path";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import apiRoutes from "./routes";
import { errorHandler } from "./middleware/errorHandler";
import { notFoundHandler } from "./middleware/notFound";
import { csrfProtection } from "./middleware/csrfProtection";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "./docs/openapi";

const app: Application = express();

// Production is deployed behind one hosting proxy. Express resolves req.ip
// through that single trusted hop; controllers never parse X-Forwarded-For.
app.set("trust proxy", process.env.NODE_ENV === "production" ? 1 : false);
app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:5173",
    credentials: true,
  })
);

app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());
app.use(
  "/uploads",
  helmet.crossOriginResourcePolicy({ policy: "cross-origin" }),
  express.static(path.resolve(process.env.UPLOAD_DIR || "uploads"))
);

app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));

app.use(
  "/api-docs",
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
      },
    },
  }),
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    explorer: true,
    customSiteTitle: "Social Media Platform API - Swagger UI",
  })
);

app.get("/api-docs.json", (_req, res) => {
  res.status(200).json(openApiDocument);
});

app.use("/api", csrfProtection, apiRoutes);

if (
  process.env.NODE_ENV === "production" &&
  process.env.VERCEL !== "1" &&
  process.env.SERVE_FRONTEND === "true"
) {
  const frontendDistPath = path.resolve(__dirname, "../../frontend/dist");
  app.use(express.static(frontendDistPath));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api")) {
      return next();
    }

    res.sendFile(path.join(frontendDistPath, "index.html"), (error) => {
      if (error) {
        next(error);
      }
    });
  });
}

app.get("/", (_req, res: Response) => {
  res.send("Welcome to Social Media Platform API");
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
