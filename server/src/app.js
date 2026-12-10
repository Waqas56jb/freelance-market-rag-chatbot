import path from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { requireAdmin } from "./middleware/auth.js";
import { cronRoutes } from "./routes/cron.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { authRoutes } from "./routes/admin/auth.js";
import { knowledgeRoutes } from "./routes/admin/knowledge.js";
import { reportRoutes } from "./routes/admin/reports.js";
import { settingsRoutes } from "./routes/admin/settings.js";
import { withMarket } from "./routes/admin/shared.js";
import { publicRoutes } from "./routes/public.js";

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (config.TRUST_PROXY) app.set("trust proxy", config.TRUST_PROXY);

  app.use(
    helmet({
      /* widget.js is loaded by other websites. */
      crossOriginResourcePolicy: { policy: "cross-origin" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", "data:"],
          frameAncestors: ["'none'"],
        },
      },
    })
  );

  /* Browsers may only call the API from the allowed sites. Requests without an Origin (curl, uptime checks) pass. */
  const allowed = new Set(config.corsOrigins);
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || allowed.has(origin)),
      methods: ["GET", "POST", "PUT", "PATCH", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"],
      exposedHeaders: ["Content-Disposition"], // the admin names the CSV download from it
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: "16kb" }));

  app.use(
    express.static(PUBLIC_DIR, {
      index: false,
      setHeaders: (res, file) => {
        if (file.endsWith("widget.js")) res.set("Cache-Control", "public, max-age=300");
      },
    })
  );

  app.use(publicRoutes());
  app.use(cronRoutes());

  const admin = express.Router();
  admin.use(authRoutes());
  admin.use(requireAdmin, withMarket);
  admin.use(reportRoutes());
  admin.use(knowledgeRoutes());
  admin.use(settingsRoutes());
  app.use("/api/admin", admin);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
