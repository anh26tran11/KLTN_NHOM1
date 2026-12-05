import { Router } from "express";
import {
    getConversations,
    getConversationById,
    closeConversation,
    markAsRead,
    switchMode,
    sendAdminMessage,
} from "../controllers/supportChat.controller.js";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";

const supportChatRouter = Router();

supportChatRouter.get("/conversations", auth, requireRole('MANAGER'), getConversations);
supportChatRouter.get("/conversations/:id", auth, requireRole('MANAGER'), getConversationById);
supportChatRouter.post("/conversations/:id/messages", auth, requireRole('MANAGER'), sendAdminMessage);
supportChatRouter.patch("/conversations/:id/close", auth, requireRole('MANAGER'), closeConversation);
supportChatRouter.patch("/conversations/:id/read", auth, requireRole('MANAGER'), markAsRead);
supportChatRouter.patch("/conversations/:id/mode", auth, requireRole('MANAGER'), switchMode);

export default supportChatRouter;
