import crypto from "crypto";
import SupportChat from "../models/supportChat.model.js";
import { generateAiReplyDetailed, checkAiRateLimit } from "../controllers/chat.controller.js";
import {
    supportRoom,
    isSafeConversationId,
    toConversationSummary,
    toPlainMessage,
    appendAdminMessage,
} from "../controllers/supportChat.controller.js";
import { resolveSocketUser } from "./appSocket.js";
import { isUuidV4, hashToken, safeEqual } from "../utils/validation.js";
import { moderateChatMessage } from "../utils/contentModeration.js";

const SUMMARY_FIELDS = {
    conversationId: 1,
    customerName: 1,
    customerId: 1,
    status: 1,
    chatMode: 1,
    lastMessage: 1,
    lastMessageAt: 1,
    unreadByAdmin: 1,
};

async function authorizeAdminUser(socket, payloadToken) {
    const user = await resolveSocketUser(socket, payloadToken);
    if (!user || user.role !== "MANAGER") return null;
    return user;
}

export function registerSupportChatSocket(io) {
    io.on("connection", (socket) => {
        console.log(`[Socket] Connected: ${socket.id}`);

        // ─── CUSTOMER ────────────────────────────────────────────────────────
        socket.on("customer:join", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                const rawConvId = data.conversationId;
                const hasConvId =
                    rawConvId !== undefined && rawConvId !== null && rawConvId !== "";

                if (hasConvId && !isUuidV4(rawConvId)) {
                    socket.emit("chat:error", { message: "Mã hội thoại không hợp lệ" });
                    return;
                }

                const conversationIdToUse = hasConvId ? rawConvId.trim() : crypto.randomUUID();
                const rawPayloadToken = typeof data.token === "string" ? data.token.trim() : "";
                const rawHandshakeToken =
                    typeof socket.handshake?.auth?.token === "string"
                        ? socket.handshake.auth.token.trim()
                        : "";
                const hasProvidedToken = Boolean(rawPayloadToken || rawHandshakeToken);
                const authUser = await resolveSocketUser(socket, rawPayloadToken || undefined);
                if (hasProvidedToken && !authUser) {
                    socket.emit("chat:error", {
                        code: "INVALID_TOKEN",
                        message: "Phiên đăng nhập không hợp lệ hoặc đã hết hạn",
                    });
                    return;
                }
                if (authUser) {
                    socket.userId = String(authUser._id);
                    socket.userRole = authUser.role;
                    socket.join(`user:${socket.userId}`);
                }

                let chat = hasConvId
                    ? await SupportChat.findOne({ conversationId: conversationIdToUse }).select("+clientTokenHash")
                    : null;

                const createdNew = !chat;
                let metadataUpdated = false;
                let issuedClientToken = null;

                if (!chat) {
                    const resolvedName = authUser?.name
                        ? authUser.name.trim().slice(0, 120)
                        : (typeof data.customerName === "string" && data.customerName.trim()
                            ? data.customerName.trim().slice(0, 120)
                            : "Khách vãng lai");

                    const verifiedCustomerId = authUser ? String(authUser._id) : null;
                    if (!verifiedCustomerId) {
                        issuedClientToken = crypto.randomBytes(24).toString("hex");
                    }

                    chat = await SupportChat.create({
                        conversationId: conversationIdToUse,
                        customerName: resolvedName,
                        customerId: verifiedCustomerId,
                        clientTokenHash: issuedClientToken ? hashToken(issuedClientToken) : null,
                        chatMode: "ai",
                        messages: [],
                    });
                    console.log(`[Socket] New conversation created: ${conversationIdToUse}`);
                } else {
                    const isManager = authUser?.role === "MANAGER";
                    if (chat.customerId) {
                        const isOwner = authUser && String(authUser._id) === String(chat.customerId);
                        if (!isOwner && !isManager) {
                            socket.emit("chat:error", { message: "Bạn không có quyền truy cập hội thoại này" });
                            return;
                        }
                    } else if (chat.clientTokenHash) {
                        const validGuestToken =
                            typeof data.clientToken === "string" &&
                            data.clientToken.length > 0 &&
                            safeEqual(chat.clientTokenHash, hashToken(data.clientToken));
                        if (!validGuestToken && !isManager) {
                            socket.emit("chat:error", { message: "Bạn không có quyền truy cập hội thoại này" });
                            return;
                        }
                    } else if (!isManager) {
                        socket.emit("chat:error", { message: "Bạn không có quyền truy cập hội thoại này" });
                        return;
                    }

                    const updates = {};
                    if (authUser && !isManager && !chat.customerId) {
                        updates.customerId = String(authUser._id);
                    }
                    if (authUser?.name && !isManager) {
                        const verifiedName = authUser.name.trim().slice(0, 120);
                        if (verifiedName && chat.customerName !== verifiedName) {
                            updates.customerName = verifiedName;
                        }
                    } else if (
                        !authUser &&
                        typeof data.customerName === "string" &&
                        data.customerName.trim() &&
                        data.customerName.trim() !== "Khách vãng lai"
                    ) {
                        const guestName = data.customerName.trim().slice(0, 120);
                        if (chat.customerName !== guestName) {
                            updates.customerName = guestName;
                        }
                    }

                    if (Object.keys(updates).length > 0) {
                        metadataUpdated = true;
                        const updated = await SupportChat.findOneAndUpdate(
                            { conversationId: conversationIdToUse },
                            { $set: updates },
                            { new: true }
                        );
                        if (updated) chat = updated;
                    }
                }

                const targetRoom = supportRoom(conversationIdToUse);
                const alreadyInRoom =
                    socket.conversationId === conversationIdToUse && socket.rooms.has(targetRoom);

                if (socket.conversationId && socket.conversationId !== conversationIdToUse) {
                    socket.leave(supportRoom(socket.conversationId));
                }

                if (!alreadyInRoom) {
                    socket.join(targetRoom);
                }
                socket.conversationId = conversationIdToUse;
                socket.customerName = chat.customerName;
                socket.joinedAsAuthUser = Boolean(chat.customerId);

                const joinedPayload = {
                    conversationId: conversationIdToUse,
                    messages: (chat.messages || []).slice(-200),
                    status: chat.status || "open",
                    chatMode: chat.chatMode || "ai",
                };
                if (issuedClientToken) {
                    joinedPayload.clientToken = issuedClientToken;
                }
                socket.emit("conversation:joined", joinedPayload);

                if (createdNew || metadataUpdated || !alreadyInRoom) {
                    io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(chat));
                }
            } catch (err) {
                console.error("[Socket] customer:join error:", err?.message || err);
                socket.emit("chat:error", { message: "Không thể kết nối hỗ trợ" });
            }
        });

        socket.on("customer:switchToManager", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!isUuidV4(data.conversationId)) {
                    socket.emit("chat:error", { message: "Mã hội thoại không hợp lệ" });
                    return;
                }
                const conversationId = data.conversationId.trim();
                if (socket.conversationId !== conversationId) {
                    socket.emit("chat:error", { message: "Bạn chưa tham gia hội thoại này" });
                    return;
                }
                if (socket.joinedAsAuthUser) {
                    const authUser = await resolveSocketUser(socket, data.token);
                    if (!authUser) {
                        socket.emit("chat:error", {
                            code: "INVALID_TOKEN",
                            message: "Phiên đăng nhập đã hết hạn",
                        });
                        return;
                    }
                }

                const now = new Date();
                const systemMsg = {
                    sender: "system",
                    senderName: "Hệ thống",
                    senderRole: "system",
                    text: "Yêu cầu của bạn đã được gửi đi. Vui lòng đợi trong giây lát, Quản lý sẽ phản hồi bạn sớm nhất!",
                    createdAt: now,
                };

                const chat = await SupportChat.findOneAndUpdate(
                    { conversationId },
                    {
                        $set: {
                            chatMode: "manager",
                            status: "open",
                            lastMessage: "Khách hàng yêu cầu hỗ trợ từ Quản lý",
                            lastMessageAt: now,
                        },
                        $inc: { unreadByAdmin: 1 },
                        $push: { messages: systemMsg },
                    },
                    { new: true, projection: { ...SUMMARY_FIELDS, messages: { $slice: -1 } } }
                );
                if (!chat) return;

                const savedMsg = chat.messages[chat.messages.length - 1];
                const room = supportRoom(conversationId);

                io.to(room).emit("mode:changed", { conversationId, chatMode: "manager" });
                io.to(room).emit("message:new", toPlainMessage(savedMsg, conversationId));

                io.to("admin_room").emit("admin:messageNotification", {
                    conversationId,
                    customerName: chat.customerName,
                    lastMessage: chat.lastMessage,
                    unreadByAdmin: chat.unreadByAdmin,
                });
                io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(chat));
            } catch (err) {
                console.error("[Socket] customer:switchToManager error:", err?.message || err);
            }
        });

        socket.on("customer:switchToAi", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!isUuidV4(data.conversationId)) {
                    socket.emit("chat:error", { message: "Mã hội thoại không hợp lệ" });
                    return;
                }
                const conversationId = data.conversationId.trim();
                if (socket.conversationId !== conversationId) {
                    socket.emit("chat:error", { message: "Bạn chưa tham gia hội thoại này" });
                    return;
                }
                if (socket.joinedAsAuthUser) {
                    const authUser = await resolveSocketUser(socket, data.token);
                    if (!authUser) {
                        socket.emit("chat:error", {
                            code: "INVALID_TOKEN",
                            message: "Phiên đăng nhập đã hết hạn",
                        });
                        return;
                    }
                }

                const now = new Date();
                const systemMsg = {
                    sender: "system",
                    senderName: "Hệ thống",
                    senderRole: "system",
                    text: "Đã chuyển về chế độ Trợ lý AI. Bạn có thể tiếp tục trò chuyện với AI.",
                    createdAt: now,
                };

                const chat = await SupportChat.findOneAndUpdate(
                    { conversationId },
                    {
                        $set: {
                            chatMode: "ai",
                            lastMessage: "Chuyển về Trợ lý AI",
                            lastMessageAt: now,
                        },
                        $push: { messages: systemMsg },
                    },
                    { new: true, projection: { ...SUMMARY_FIELDS, messages: { $slice: -1 } } }
                );
                if (!chat) return;

                const savedMsg = chat.messages[chat.messages.length - 1];
                const room = supportRoom(conversationId);

                io.to(room).emit("mode:changed", { conversationId, chatMode: "ai" });
                io.to(room).emit("message:new", toPlainMessage(savedMsg, conversationId));
                io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(chat));
            } catch (err) {
                console.error("[Socket] customer:switchToAi error:", err?.message || err);
            }
        });

        socket.on("customer:message", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!isUuidV4(data.conversationId)) {
                    socket.emit("chat:error", { message: "Mã hội thoại không hợp lệ" });
                    return;
                }
                const conversationId = data.conversationId.trim();
                if (socket.conversationId !== conversationId) {
                    socket.emit("chat:error", { message: "Bạn chưa tham gia hội thoại này" });
                    return;
                }

                if (typeof data.text !== "string") {
                    socket.emit("chat:error", { message: "Tin nhắn phải là chuỗi ký tự hợp lệ" });
                    return;
                }
                const trimmedText = data.text.trim();
                if (trimmedText.length === 0 || trimmedText.length > 1000) {
                    socket.emit("chat:error", { message: "Tin nhắn phải từ 1 đến 1000 ký tự" });
                    return;
                }

                const moderation = moderateChatMessage(trimmedText);
                if (!moderation.ok) {
                    socket.emit("chat:error", {
                        code: "CONTENT_VIOLATION",
                        message: moderation.message,
                        maskedText: moderation.maskedText,
                    });
                    return;
                }

                const authUser = await resolveSocketUser(socket, data.token);
                if (socket.joinedAsAuthUser && !authUser) {
                    socket.emit("chat:error", {
                        code: "INVALID_TOKEN",
                        message: "Phiên đăng nhập đã hết hạn",
                    });
                    return;
                }

                const senderId = authUser ? String(authUser._id) : "guest";
                const senderName = authUser?.name
                    ? authUser.name.trim().slice(0, 120)
                    : (typeof data.senderName === "string" && data.senderName.trim()
                        ? data.senderName.trim().slice(0, 120)
                        : (socket.customerName || "Khách"));

                const now = new Date();
                const customerMsg = {
                    sender: senderId,
                    senderName,
                    senderRole: "customer",
                    text: trimmedText,
                    createdAt: now,
                };

                const room = supportRoom(conversationId);

                // Atomic path for manager mode first so unreadByAdmin increments accurately
                let chat = await SupportChat.findOneAndUpdate(
                    { conversationId, chatMode: "manager" },
                    {
                        $set: {
                            status: "open",
                            lastMessage: trimmedText.slice(0, 500),
                            lastMessageAt: now,
                        },
                        $inc: { unreadByAdmin: 1 },
                        $push: { messages: customerMsg },
                    },
                    { new: true, projection: { ...SUMMARY_FIELDS, messages: { $slice: -1 } } }
                );

                if (chat) {
                    const savedCustomerMsg = chat.messages[chat.messages.length - 1];
                    io.to(room).emit("message:new", toPlainMessage(savedCustomerMsg, conversationId));
                    io.to("admin_room").emit("admin:messageNotification", {
                        conversationId,
                        customerName: chat.customerName,
                        lastMessage: chat.lastMessage,
                        unreadByAdmin: chat.unreadByAdmin,
                    });
                    io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(chat));
                    return;
                }

                // Atomic path for AI mode (fetches only last 17 messages for bounded context)
                chat = await SupportChat.findOneAndUpdate(
                    { conversationId },
                    {
                        $set: {
                            status: "open",
                            lastMessage: trimmedText.slice(0, 500),
                            lastMessageAt: now,
                        },
                        $push: { messages: customerMsg },
                    },
                    { new: true, projection: { ...SUMMARY_FIELDS, messages: { $slice: -17 } } }
                );

                if (!chat) {
                    socket.emit("chat:error", { message: "Hội thoại không tồn tại" });
                    return;
                }

                const savedCustomerMsg = chat.messages[chat.messages.length - 1];
                io.to(room).emit("message:new", toPlainMessage(savedCustomerMsg, conversationId));

                // Handle race where manager mode was enabled between the two updates
                if (chat.chatMode === "manager") {
                    const bumped = await SupportChat.findOneAndUpdate(
                        { conversationId },
                        { $inc: { unreadByAdmin: 1 } },
                        { new: true, projection: SUMMARY_FIELDS }
                    );
                    const summaryDoc = bumped || chat;
                    io.to("admin_room").emit("admin:messageNotification", {
                        conversationId,
                        customerName: summaryDoc.customerName,
                        lastMessage: summaryDoc.lastMessage,
                        unreadByAdmin: summaryDoc.unreadByAdmin,
                    });
                    io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(summaryDoc));
                    return;
                }

                io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(chat));

                // Rate-limit AI calls per socket
                const rateCheck = checkAiRateLimit(`socket:${socket.id}`);
                if (!rateCheck.allowed) {
                    socket.emit("chat:error", {
                        message: "Bạn gửi tin quá nhanh. Vui lòng chờ vài giây trước khi thử lại.",
                    });
                    return;
                }

                const lang = data.lang === "en" ? "en" : "vi";
                io.to(room).emit("ai:typing", true);

                try {
                    const history = (chat.messages || []).slice(-17, -1);
                    const aiResult = await generateAiReplyDetailed(trimmedText, history, { user: authUser, lang });
                    const safeReply = aiResult.text.slice(0, 4000);
                    const cleanSources =
                        Array.isArray(aiResult.sources) && aiResult.sources.length > 0
                            ? aiResult.sources.slice(0, 8)
                            : undefined;
                    const aiNow = new Date();

                    const aiMsg = {
                        sender: "ai",
                        senderName: lang === "en" ? "AI Assistant" : "Trợ lý AI",
                        senderRole: "ai",
                        text: safeReply,
                        ...(cleanSources ? { sources: cleanSources } : {}),
                        createdAt: aiNow,
                    };

                    const updatedChat = await SupportChat.findOneAndUpdate(
                        { conversationId, chatMode: "ai" },
                        {
                            $push: { messages: aiMsg },
                            $set: { lastMessage: safeReply.slice(0, 500), lastMessageAt: aiNow },
                        },
                        { new: true, projection: { ...SUMMARY_FIELDS, messages: { $slice: -1 } } }
                    );

                    io.to(room).emit("ai:typing", false);

                    if (updatedChat) {
                        const savedAiMsg = updatedChat.messages[updatedChat.messages.length - 1];
                        io.to(room).emit("message:new", toPlainMessage(savedAiMsg, conversationId));
                        io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(updatedChat));
                    }
                } catch (aiErr) {
                    console.error("[Socket] AI reply error:", aiErr?.message || aiErr);
                    io.to(room).emit("ai:typing", false);

                    const fallbackMsg = {
                        sender: "ai",
                        senderName: lang === "en" ? "AI Assistant" : "Trợ lý AI",
                        senderRole: "ai",
                        text:
                            lang === "en"
                                ? "Sorry, I ran into a temporary issue replying right now. Please try again or click 'Chat with Manager' for live help! 🙏"
                                : "Xin lỗi, hiện tại tôi đang gặp chút sự cố khi phản hồi. Bạn có thể thử lại hoặc nhấn nút 'Chat với quản lý' để được nhân viên hỗ trợ trực tiếp nhé! 🙏",
                        createdAt: new Date(),
                    };
                    const updatedFallback = await SupportChat.findOneAndUpdate(
                        { conversationId, chatMode: "ai" },
                        { $push: { messages: fallbackMsg } },
                        { new: true, projection: { messages: { $slice: -1 } } }
                    );
                    if (updatedFallback?.messages?.length) {
                        const lastFallback = updatedFallback.messages[updatedFallback.messages.length - 1];
                        io.to(room).emit("message:new", toPlainMessage(lastFallback, conversationId));
                    }
                }
            } catch (err) {
                console.error("[Socket] customer:message error:", err?.message || err);
            }
        });

        // ─── ADMIN ───────────────────────────────────────────────────────────
        socket.on("admin:join", async (payload, ack) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                const adminUser = await authorizeAdminUser(socket, data.token);
                if (!adminUser) {
                    const errMsg = "Yêu cầu quyền quản lý";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }

                const adminId = String(adminUser._id);
                socket.join("admin_room");
                socket.join(`user:${adminId}`);
                socket.isAdmin = true;
                socket.userId = adminId;
                socket.userRole = adminUser.role;
                socket.join(`user:${adminId}`);
                socket.adminName = adminUser.name?.trim().slice(0, 120) || "Quản lý";
                console.log(`[Socket] Admin joined: ${socket.id}`);
                socket.emit("admin:joined", { message: "Đã kết nối admin panel" });
                if (typeof ack === "function") ack({ ok: true });
            } catch (err) {
                console.error("[Socket] admin:join error:", err?.message || err);
                if (typeof ack === "function") ack({ ok: false, message: "Không thể kết nối admin panel" });
            }
        });

        socket.on("admin:joinConversation", async (payload, ack) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                const adminUser = await authorizeAdminUser(socket, data.token);
                if (!adminUser) {
                    const errMsg = "Yêu cầu quyền quản lý";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }
                if (!isSafeConversationId(data.conversationId)) {
                    const errMsg = "Mã hội thoại không hợp lệ";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }
                const conversationId = data.conversationId.trim();
                const exists = await SupportChat.exists({ conversationId });
                if (!exists) {
                    const errMsg = "Hội thoại không tồn tại";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }
                if (socket.currentConversationId && socket.currentConversationId !== conversationId) {
                    socket.leave(supportRoom(socket.currentConversationId));
                }
                socket.join(supportRoom(conversationId));
                socket.currentConversationId = conversationId;
                socket.isAdmin = true;
                socket.userId = String(adminUser._id);
                socket.userRole = adminUser.role;
                if (typeof ack === "function") ack({ ok: true, conversationId });
            } catch (err) {
                console.error("[Socket] admin:joinConversation error:", err?.message || err);
                if (typeof ack === "function") ack({ ok: false, message: "Không thể mở phòng hội thoại" });
            }
        });

        socket.on("admin:message", async (payload, ack) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                const adminUser = await authorizeAdminUser(socket, data.token);
                if (!adminUser) {
                    const errMsg = "Phiên quản lý đã hết hạn hoặc không đủ quyền. Vui lòng tải lại trang hoặc đăng nhập lại.";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }

                socket.userId = String(adminUser._id);
                socket.userRole = adminUser.role;
                socket.adminName = adminUser.name?.trim().slice(0, 120) || socket.adminName || "Quản lý";

                const result = await appendAdminMessage({
                    conversationId: data.conversationId,
                    adminUser,
                    text: data.text,
                    clientMessageId: data.clientMessageId,
                    io,
                    joinSocket: socket,
                });

                if (!result.ok) {
                    socket.emit("admin:error", { message: result.message });
                    if (typeof ack === "function") ack({ ok: false, message: result.message });
                    return;
                }

                if (typeof ack === "function") {
                    ack({
                        ok: true,
                        duplicate: Boolean(result.duplicate),
                        message: result.message,
                        conversation: result.conversation,
                    });
                }
            } catch (err) {
                console.error("[Socket] admin:message error:", err?.message || err);
                const errMsg = "Không thể gửi tin nhắn lúc này";
                socket.emit("admin:error", { message: errMsg });
                if (typeof ack === "function") ack({ ok: false, message: errMsg });
            }
        });

        socket.on("admin:switchMode", async (payload, ack) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                const adminUser = await authorizeAdminUser(socket, data.token);
                if (!adminUser) {
                    const errMsg = "Yêu cầu quyền quản lý";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }
                if (!isSafeConversationId(data.conversationId)) {
                    const errMsg = "Mã hội thoại không hợp lệ";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }
                if (data.mode !== "ai" && data.mode !== "manager") {
                    const errMsg = "Chế độ không hợp lệ";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }

                const conversationId = data.conversationId.trim();
                const note =
                    data.mode === "manager"
                        ? "Quản lý đã tiếp nhận cuộc trò chuyện."
                        : "Quản lý đã chuyển cuộc trò chuyện về cho Trợ lý AI.";

                const systemMsg = {
                    sender: "system",
                    senderName: "Hệ thống",
                    senderRole: "system",
                    text: note,
                    createdAt: new Date(),
                };

                const chat = await SupportChat.findOneAndUpdate(
                    { conversationId },
                    {
                        $set: { chatMode: data.mode },
                        $push: { messages: systemMsg },
                    },
                    { new: true, projection: { ...SUMMARY_FIELDS, messages: { $slice: -1 } } }
                );
                if (!chat) {
                    const errMsg = "Hội thoại không tồn tại";
                    socket.emit("admin:error", { message: errMsg });
                    if (typeof ack === "function") ack({ ok: false, message: errMsg });
                    return;
                }

                const room = supportRoom(conversationId);
                socket.join(room);
                socket.currentConversationId = conversationId;
                io.to(room).emit("mode:changed", { conversationId, chatMode: data.mode });
                const lastSystemMsg = chat.messages[chat.messages.length - 1];
                io.to(room).emit("message:new", toPlainMessage(lastSystemMsg, conversationId));
                io.to("admin_room").emit("admin:conversationUpdated", toConversationSummary(chat));
                if (typeof ack === "function") ack({ ok: true, chatMode: data.mode });
            } catch (err) {
                console.error("[Socket] admin:switchMode error:", err?.message || err);
                if (typeof ack === "function") ack({ ok: false, message: "Không thể chuyển chế độ hội thoại" });
            }
        });

        // ─── DISCONNECT ──────────────────────────────────────────────────────
        socket.on("disconnect", () => {
            try {
                socket.conversationId = null;
                socket.currentConversationId = null;
                socket.isAdmin = false;
                console.log(`[Socket] Disconnected: ${socket.id}`);
            } catch (err) {
                console.error("[Socket] disconnect error:", err?.message || err);
            }
        });
    });
}
