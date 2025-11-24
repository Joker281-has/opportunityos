import { Router, Request, Response } from "express";
import { getDiscoveryPulse } from "../services/discovery";

const router = Router();

router.get("/pulse", async (_req: Request, res: Response) => {
  try {
    const pulse = await getDiscoveryPulse();
    res.json(pulse);
  } catch (error) {
    console.error("[Discovery] Failed to compute pulse", error);
    res.status(500).json({ error: "Failed to compute discovery pulse" });
  }
});

export default router;
