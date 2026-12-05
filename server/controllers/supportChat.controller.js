import SupportChat from "../models/supportChat.model.js";
import { getIO } from "../socket/appSocket.js";
import {
    isUuidV4,
    parsePagination,
    handleControllerError,
} from "../utils/validation.js";

export const supportRoom = (id) => `support:${id}`;
const SAFE_LEGACY_CONV_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const MAX_CHAT_MSG_LEN = 2000;
const DEDUP_TTL_MS = 2 * 60 * 1000;
const DEDUP_MAX_ENTRIES = 2000;

// shortcut: in-memory dedup map (2 min TTL), move to Redis or unique message field on multi-instance deploy
const recentAdminMessages = new Map();

function pruneRecentAdminMessages(now = Date.now()) {
    for (const [key, entry] of recentAdminMessages.entries()) {
        if (now >= entry.expiresAt) recentAdminMessages.delete(key);
    }
    while (recentAdminMessages.size >= DEDUP_MAX_ENTRIES) {
        const oldest = recentAdminMessages.keys().next().value;
        if (oldest === undefined) break;
        recentAdminMessages.delete(oldest);
    }
}

export function isSafeConversationId(val) {
    if (typeof val !== "string") return false;
    const trimmed = val.trim();
    return isUuidV4(trimmed) || SAFE_LEGACY_CONV_ID_REGEX.test(trimmed);
}

const SUMMARY_PROJECTION = {
    conversationId: 1,
    customerName: 1,
    customerId: 1,
    status: 1,
    chatMode: 1,
    lastMessage: 1,
    lastMessageAt: 1,
    unreadByAdmin: 1,
};

export function toConversationSummary(chat) {
    return {
        conversationId: chat.conversationId,
        customerName: chat.customerName,
        customerId: chat.customerId,
        status: chat.status,
        chatMode: chat.chatMode,
        lastMessage: chat.lastMessage,
        lastMessageAt: chat.lastMessageAt,
        unreadByAdmin: chat.unreadByAdmin,
    };
}

export function toPlainMessage(msg, conversationId) {
    const plain = typeof msg?.toObject === "function" ? msg.toObject() : msg;
    return {
        ...plain,
        ...(plain?._id ? { _id: String(plain._id) } : {}),
        conversationId,
    };
}

// Shared persistence + broadcast helper used by both Socket.IO (admin:message) and REST fallback
export async function appendAdminMessage({
    conversationId: rawId,
    adminUser,
    text,
    clientMessageId,
    io = getIO(),
    joinSocket = null,
}) {
    if (!isSafeConversationId(rawId)) {
        return { ok: false, status: 400, message: "Mã hội thoại không hợp lệ" };
    }
    if (typeof text !== "string") {
        return { ok: false, status: 400, message: "Tin nhắn phải là chuỗi ký tự hợp lệ" };
    }
    const trimmedText = text.trim();
    if (trimmedText.length === 0 || trimmedText.length > MAX_CHAT_MSG_LEN) {
        return {
            ok: false,
            status: 400,
            message: `Tin nhắn phải từ 1 đến ${MAX_CHAT_MSG_LEN} ký tự`,
        };
    }

    const conversationId = rawId.trim();
    const adminId = String(adminUser._id);
    const adminName = adminUser.name?.trim().slice(0, 120) || "Quản lý";

    const cleanClientMsgId =
        typeof clientMessageId === "string" &&
        clientMessageId.trim().length > 0 &&
        clientMessageId.trim().length <= 128
            ? clientMessageId.trim()
            : null;
    const dedupKey = cleanClientMsgId
        ? `${conversationId}:${adminId}:${cleanClientMsgId}`
        : null;

    if (dedupKey) {
        const cached = recentAdminMessages.get(dedupKey);
        if (cached && Date.now() < cached.expiresAt) {
            return {
                ok: true,
                duplicate: true,
                message: cached.message,
                conversation: cached.conversation,
            };
        }
    }

    const existing = await SupportChat.findOne({ conversationId })
        .select("chatMode")
        .lean();
    if (!existing) {
        return { ok: false, status: 404, message: "Hội thoại không tồn tại" };
    }

    const now = new Date();
    const newMsg = {
        sender: adminId,
        senderName: adminName,
        senderRole: "admin",
        text: trimmedText,
        createdAt: now,
    };

    const chat = await SupportChat.findOneAndUpdate(
        { conversationId },
        {
            $set: {
                status: "open",
                chatMode: "manager",
                lastMessage: trimmedText.slice(0, 500),
                lastMessageAt: now,
                unreadByAdmin: 0,
            },
            $push: { messages: newMsg },
        },
        { new: true, projection: { ...SUMMARY_PROJECTION, messages: { $slice: -1 } } }
    );
    if (!chat) {
        return { ok: false, status: 404, message: "Hội thoại không tồn tại" };
    }

    const savedMsg = toPlainMessage(chat.messages[chat.messages.length - 1], conversationId);
    const summary = toConversationSummary(chat);
    const room = supportRoom(conversationId);

    if (joinSocket) {
        if (joinSocket.currentConversationId && joinSocket.currentConversationId !== conversationId) {
            joinSocket.leave(supportRoom(joinSocket.currentConversationId));
        }
        joinSocket.join(room);
        joinSocket.currentConversationId = conversationId;
    }

    if (dedupKey) {
        pruneRecentAdminMessages();
        recentAdminMessages.set(dedupKey, {
            expiresAt: Date.now() + DEDUP_TTL_MS,
            message: savedMsg,
            conversation: summary,
        });
    }

    if (io) {
        if (existing.chatMode === "ai") {
            io.to(room).emit("mode:changed", { conversationId, chatMode: "manager" });
        }
        io.to(room).emit("message:new", savedMsg);
        io.to("admin_room").emit("admin:conversationUpdated", summary);
    }

    return { ok: true, duplicate: false, message: savedMsg, conversation: summary };
}

// Admin: lấy tất cả conversations (không kèm full messages), mới nhất trước
export async function getConversations(req, res) {
    try {
        const pagination = parsePagination(req.query?.page, req.query?.limit, {
            defaultLimit: 100,
            maxLimit: 100,
        });
        if (pagination.error) {
            return res.status(400).json({
                success: false,
                message: pagination.error,
                error: true,
            });
        }

        const { page, limit, skip } = pagination;
        const [conversations, total] = await Promise.all([
            SupportChat.find()
                .select("-messages -clientTokenHash")
                .sort({ lastMessageAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean(),
            SupportChat.countDocuments(),
        ]);

        return res.json({
            success: true,
            data: conversations,
            pagination: { page, limit, total },
            error: false,
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi lấy danh sách hội thoại");
    }
}

// Lấy 1 conversation kèm tối đa 200 tin nhắn gần nhất
export async function getConversationById(req, res) {
    try {
        const rawId = req.params?.id;
        if (!isSafeConversationId(rawId)) {
            return res.status(400).json({
                success: false,
                message: "Mã hội thoại không hợp lệ",
                error: true,
            });
        }
        const id = rawId.trim();

        const chat = await SupportChat.findOne({ conversationId: id })
            .select({ messages: { $slice: -200 } })
            .lean();
        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy hội thoại",
                error: true,
            });
        }
        delete chat.clientTokenHash;

        return res.json({ success: true, data: chat, error: false });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi tải chi tiết hội thoại");
    }
}

// Admin: đóng ticket (đồng bộ với socket: closed + ai + unreadByAdmin: 0)
export async function closeConversation(req, res) {
    try {
        const rawId = req.params?.id;
        if (!isSafeConversationId(rawId)) {
            return res.status(400).json({
                success: false,
                message: "Mã hội thoại không hợp lệ",
                error: true,
            });
        }
        const id = rawId.trim();

        const chat = await SupportChat.findOneAndUpdate(
            { conversationId: id },
            { $set: { status: "closed", chatMode: "ai", unreadByAdmin: 0 } },
            { new: true }
        )
            .select("-messages -clientTokenHash")
            .lean();

        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy hội thoại",
                error: true,
            });
        }

        const io = getIO();
        if (io) {
            io.to(supportRoom(chat.conversationId)).emit("conversation:closed", {
                conversationId: chat.conversationId,
            });
            io.to("admin_room").emit("admin:conversationUpdated", {
                conversationId: chat.conversationId,
                status: chat.status,
                chatMode: chat.chatMode,
                unreadByAdmin: 0,
            });
        }

        return res.json({ success: true, data: chat, error: false });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi đóng hội thoại");
    }
}

// Admin: đánh dấu đã đọc
export async function markAsRead(req, res) {
    try {
        const rawId = req.params?.id;
        if (!isSafeConversationId(rawId)) {
            return res.status(400).json({
                success: false,
                message: "Mã hội thoại không hợp lệ",
                error: true,
            });
        }
        const id = rawId.trim();

        const chat = await SupportChat.findOneAndUpdate(
            { conversationId: id },
            { $set: { unreadByAdmin: 0 } },
            { new: true }
        )
            .select("-messages -clientTokenHash")
            .lean();

        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy hội thoại",
                error: true,
            });
        }

        const io = getIO();
        if (io) {
            io.to("admin_room").emit("admin:conversationUpdated", {
                conversationId: chat.conversationId,
                unreadByAdmin: 0,
            });
        }

        return res.json({ success: true, error: false });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi cập nhật trạng thái đã đọc");
    }
}

// Admin: đổi chế độ cuộc hội thoại ('ai' hoặc 'manager')
export async function switchMode(req, res) {
    try {
        const rawId = req.params?.id;
        if (!isSafeConversationId(rawId)) {
            return res.status(400).json({
                success: false,
                message: "Mã hội thoại không hợp lệ",
                error: true,
            });
        }
        const id = rawId.trim();

        const { mode } = req.body || {};
        if (!["ai", "manager"].includes(mode)) {
            return res.status(400).json({
                success: false,
                message: "Chế độ không hợp lệ",
                error: true,
            });
        }

        const chat = await SupportChat.findOneAndUpdate(
            { conversationId: id },
            { $set: { chatMode: mode } },
            { new: true }
        )
            .select("-messages -clientTokenHash")
            .lean();

        if (!chat) {
            return res.status(404).json({
                success: false,
                message: "Không tìm thấy hội thoại",
                error: true,
            });
        }

        const io = getIO();
        if (io) {
            io.to(supportRoom(chat.conversationId)).emit("mode:changed", {
                conversationId: chat.conversationId,
                chatMode: mode,
            });
            io.to("admin_room").emit("admin:conversationUpdated", {
                conversationId: chat.conversationId,
                chatMode: mode,
            });
        }

        return res.json({ success: true, data: chat, error: false });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi chuyển chế độ hội thoại");
    }
}

// Admin: gửi tin nhắn qua REST (dùng chung logic + phát Socket.IO realtime, chống trùng bằng clientMessageId)
export async function sendAdminMessage(req, res) {
    try {
        const result = await appendAdminMessage({
            conversationId: req.params?.id,
            adminUser: req.user,
            text: req.body?.text,
            clientMessageId: req.body?.clientMessageId,
        });
        if (!result.ok) {
            return res.status(result.status || 400).json({
                success: false,
                message: result.message,
                error: true,
            });
        }
        return res.status(result.duplicate ? 200 : 201).json({
            success: true,
            error: false,
            duplicate: Boolean(result.duplicate),
            data: {
                message: result.message,
                conversation: result.conversation,
            },
        });
    } catch (error) {
        return handleControllerError(res, error, "Lỗi khi gửi tin nhắn hỗ trợ");
    }
}
