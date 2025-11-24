import { Router, Request, Response } from "express";
import {
  proposeNewFields,
  getProposalById,
  evaluateSchemaProposal,
  applySafeMigrations,
} from "../services/evolution";

const router = Router();

router.get("/proposals", async (_req: Request, res: Response) => {
  try {
    const proposals = await proposeNewFields();
    res.json({ proposals });
  } catch (error) {
    console.error("[Evolution] Failed to generate proposals", error);
    res.status(500).json({ error: "Failed to generate schema proposals" });
  }
});

router.post("/apply", async (req: Request, res: Response) => {
  try {
    const { proposalId, columns } = req.body ?? {};
    if (!proposalId || typeof proposalId !== "string") {
      return res.status(400).json({ error: "proposalId is required" });
    }

    const proposals = await proposeNewFields();
    const proposal = getProposalById(proposalId) ?? proposals.find((entry) => entry.id === proposalId);
    if (!proposal) {
      return res.status(404).json({ error: "Schema proposal not found" });
    }

    const columnList = Array.isArray(columns)
      ? columns
          .map((value) => (typeof value === "string" ? value : null))
          .filter((value): value is string => Boolean(value))
      : undefined;

    const evaluation = evaluateSchemaProposal(proposal, columnList);
    if (!evaluation.safe) {
      return res.status(400).json({ error: "Proposal failed safety checks", evaluation });
    }

    const migration = await applySafeMigrations(proposal, columnList);
    res.json({ evaluation, migration });
  } catch (error) {
    console.error("[Evolution] Failed to draft migration", error);
    res.status(500).json({ error: "Failed to draft migration" });
  }
});

export default router;
