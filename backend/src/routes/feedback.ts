import { Router, Request, Response } from "express";
import { submitFeedback } from "../services/opportunityGenerator";

const router = Router();

router.post("/:id/feedback", async (req: Request, res: Response) => {
  try {
    const opportunityId = req.params.id;
    const { rating, feedback } = req.body || {};

    if (!rating || Number.isNaN(Number(rating))) {
      return res.status(400).json({ error: "rating is required and must be numeric" });
    }

    const result = await submitFeedback({
      opportunityId,
      rating: Number(rating),
      feedback: feedback ?? "",
    });

    res.status(201).json(result);
  } catch (error) {
    console.error("Failed to submit feedback", error);
    res.status(500).json({ error: "Failed to submit feedback" });
  }
});

export default router;
