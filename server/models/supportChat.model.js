import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
    {
        sender: { type: String, required: true, maxlength: 100 },
        senderName: { type: String, required: true, maxlength: 120 },
        senderRole: { type: String, enum: ["customer", "admin", "ai", "system"], required: true },
        text: { type: String, required: true, maxlength: 4000 },
        sources: { type: [mongoose.Schema.Types.Mixed], default: undefined },
    },
    { timestamps: true }
);

const supportChatSchema = new mongoose.Schema(
    {
        conversationId: { type: String, unique: true, required: true, maxlength: 64 },
        customerName: { type: String, required: true, maxlength: 120 },
        customerId: { type: String, default: null, maxlength: 64 }, // null if guest
        clientTokenHash: { type: String, default: null, select: false },
        messages: [messageSchema],
        status: { type: String, enum: ["open", "closed"], default: "open" },
        chatMode: { type: String, enum: ["ai", "manager"], default: "ai" },
        unreadByAdmin: { type: Number, default: 0, min: 0 },
        lastMessage: { type: String, default: "", maxlength: 500 },
        lastMessageAt: { type: Date, default: Date.now },
    },
    { timestamps: true }
);

supportChatSchema.index({ lastMessageAt: -1 });
supportChatSchema.index({ status: 1, lastMessageAt: -1 });
supportChatSchema.index({ customerId: 1 });

const SupportChat = mongoose.model("SupportChat", supportChatSchema);
export default SupportChat;
