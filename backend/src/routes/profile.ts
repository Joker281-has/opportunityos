import { Router, Request, Response } from "express";
import { initializeProfile } from "../services/opportunityGenerator";

const router = Router();

router.post("/init", async (req: Request, res: Response) => {
  try {
    const { email, name, skills, interests, userId } = req.body || {};

    if (!email || !name) {
      return res.status(400).json({ error: "email and name are required" });
    }

    const profile = await initializeProfile({
      id: userId,
      email,
      name,
      skills: Array.isArray(skills) ? skills : [],
      interests: Array.isArray(interests) ? interests : [],
    });

    res.status(200).json(profile);
  } catch (error) {
    console.error("Failed to initialize profile", error);
    res.status(500).json({ error: "Failed to initialize profile" });
  }
});

export default router;
