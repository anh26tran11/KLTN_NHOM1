import { Router } from "express";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";
import {
    listKnowledgeDocsController,
    createKnowledgeDocController,
    updateKnowledgeDocController,
    toggleKnowledgeDocController,
    deleteKnowledgeDocController,
    seedKnowledgeDocsController,
} from "../controllers/knowledge.controller.js";

const knowledgeRouter = Router();

// Strictly MANAGER-only RBAC across all KnowledgeDoc management endpoints (US26 / PB26)
knowledgeRouter.use(auth, requireRole("MANAGER"));

knowledgeRouter.get("/", listKnowledgeDocsController);
knowledgeRouter.post("/", createKnowledgeDocController);
knowledgeRouter.post("/seed", seedKnowledgeDocsController);
knowledgeRouter.put("/:id", updateKnowledgeDocController);
knowledgeRouter.patch("/:id/toggle", toggleKnowledgeDocController);
knowledgeRouter.delete("/:id", deleteKnowledgeDocController);

export default knowledgeRouter;
