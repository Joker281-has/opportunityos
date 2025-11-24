import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import profileRouter from "./routes/profile";
import opportunitiesRouter from "./routes/opportunities";
import feedbackRouter from "./routes/feedback";
import graphRouter from "./routes/graph";
import billingRouter from "./routes/billing";
import marketRouter from "./routes/market";
import communityRouter from "./routes/community";
import discoveryRouter from "./routes/discovery";
import agentsRouter from "./routes/agents";
import evolutionRouter from "./routes/evolution";
import multiAgentRouter from "./routes/multiAgent";

export const createServer = () => {
  const app = express();

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok" });
  });

  app.use("/profile", profileRouter);
  app.use("/opportunities", opportunitiesRouter);
  app.use("/opportunities", feedbackRouter);
  app.use("/billing", billingRouter);
  app.use("/graph", graphRouter);
  app.use("/market", marketRouter);
  app.use("/community", communityRouter);
  app.use("/discovery", discoveryRouter);
  app.use("/agents", agentsRouter);
  app.use("/evolution", evolutionRouter);
  app.use("/multi-agent", multiAgentRouter);

  app.use(
    (err: Error, _req: Request, res: Response, _next: NextFunction) => {
      console.error("Unhandled error", err);
      res.status(500).json({ error: "Internal Server Error" });
    }
  );

  return app;
};
