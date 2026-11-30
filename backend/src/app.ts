import { randomUUID } from "node:crypto";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { config } from "./config.js";
import { prisma } from "./lib/prisma.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { authRouter } from "./routes/auth.js";
import { productsRouter } from "./routes/products.js";
import { ordersRouter } from "./routes/orders.js";

export function createApp() {
  const app = express();

  // Do not trust forwarded headers by default. Configure the exact proxy-hop
  // count only when the application is deployed behind known reverse proxies.
  app.set("trust proxy", config.TRUST_PROXY_HOPS);

  app.use(helmet());
  app.use((req,res,next)=>{
    res.set("X-Request-ID",randomUUID());
    if (!["GET","HEAD","OPTIONS"].includes(req.method)) {
      const origin=req.get("Origin");
      const allowed=config.CORS_ORIGIN.split(",").map(x=>x.trim());
      if (req.get("Sec-Fetch-Site")==="cross-site" || (origin && !allowed.includes(origin))) {
        res.status(403).json({error:"Origem da requisição inválida"});return;
      }
    }
    next();
  });
  app.use(
    cors({
      origin: config.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.get("/api/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "error", error: "Banco de dados indisponível" });
    }
  });

  app.get("/api/health/live", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/products", productsRouter);
  app.use("/api/orders", ordersRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
