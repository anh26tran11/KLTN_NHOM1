import { Router } from "express";
import {
    chatController,
    planMenuController,
    extractChatClientToken,
    canAccessSupportChat,
    resolveOptionalRequestUser,
} from "../controllers/chat.controller.js";
import SupportChat from "../models/supportChat.model.js";
import { isUuidV4, handleControllerError } from "../utils/validation.js";

const chatRouter = Router();

// Public route — không cần đăng nhập (ownership enforced if conversationId exists)
chatRouter.post("/message", chatController);

// AI Party / Budget Menu Planner (PB22 / US22 — live MongoDB Product & Voucher, server-side math)
chatRouter.post("/plan-menu", planMenuController);

// Lấy lịch sử hội thoại cho khách hàng (yêu cầu JWT chủ sở hữu / MANAGER hoặc clientToken hợp lệ)
chatRouter.get("/conversation/:conversationId", async (req, res) => {
    try {
        const rawId = req.params?.conversationId;
        if (!isUuidV4(rawId)) {
            return res.status(400).json({
                success: false,
                message: "Mã hội thoại không hợp lệ",
                error: true,
            });
        }
        const conversationId = rawId.trim();

        const authUser = await resolveOptionalRequestUser(req);
        const rawClientToken = extractChatClientToken(req, conversationId);

        if (!authUser && !rawClientToken) {
            return res.status(401).json({
                success: false,
                message: "Yêu cầu xác thực để xem lịch sử hội thoại",
                error: true,
            });
        }

        const chat = await SupportChat.findOne({ conversationId })
            .select("+clientTokenHash")
            .lean();

        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy hội thoại",
                error: true,
            });
        }

        if (!canAccessSupportChat(chat, authUser, rawClientToken)) {
            return res.status(403).json({
                success: false,
                message: "Bạn không có quyền truy cập hội thoại này",
                error: true,
            });
        }

        return res.json({
            success: true,
            data: {
                conversationId: chat.conversationId,
                messages: (chat.messages || []).slice(-200),
                status: chat.status,
                chatMode: chat.chatMode || "ai",
            },
        });
    } catch (error) {
        return handleControllerError(res, error, "Không thể tải lịch sử hội thoại");
    }
});

export default chatRouter;
