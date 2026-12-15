import { Router } from "express";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";
import { createRateLimiter } from "../utils/validation.js";
import {
    listKnowledgeDocsController,
    createKnowledgeDocController,
    updateKnowledgeDocController,
    toggleKnowledgeDocController,
    deleteKnowledgeDocController,
    seedKnowledgeDocsController,
    syncKnowledgeVectorsController,
    generateKnowledgeKeywordsController,
} from "../controllers/knowledge.controller.js";

const knowledgeRouter = Router();

const generateKeywordsLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    message: "Bạn tạo từ khóa quá nhanh, vui lòng thử lại sau ít giây.",
    keyGenerator: (req) => String(req.userId || req.ip || "unknown"),
});

// Strictly MANAGER-only RBAC across all KnowledgeDoc management endpoints (US26 / PB26)
knowledgeRouter.use(auth, requireRole("MANAGER"));

knowledgeRouter.get("/", listKnowledgeDocsController);
knowledgeRouter.post("/", createKnowledgeDocController);
knowledgeRouter.post("/seed", seedKnowledgeDocsController);
knowledgeRouter.post("/sync-vectors", syncKnowledgeVectorsController);
knowledgeRouter.post("/generate-keywords", generateKeywordsLimiter, generateKnowledgeKeywordsController);
knowledgeRouter.put("/:id", updateKnowledgeDocController);
knowledgeRouter.patch("/:id/toggle", toggleKnowledgeDocController);
knowledgeRouter.delete("/:id", deleteKnowledgeDocController);

export default knowledgeRouter;
