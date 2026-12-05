import NotificationModel from "../models/notification.model.js";
import UserModel from "../models/user.model.js";
import { emitNotification } from "../socket/appSocket.js";
import {
    isValidObjectIdStr,
    handleControllerError,
} from "../utils/validation.js";

const VALID_TYPES = [
    "ANNOUNCEMENT",
    "DISH_DONE",
    "NEW_ORDER",
    "PAYMENT",
    "PAYMENT_REQUEST",
    "BOOKING",
    "GENERAL",
];

const VALID_ROLES = [
    "ALL",
    "ALL_STAFF",
    "STAFF",
    "WAITER",
    "CASHIER",
    "CHEF",
    "MANAGER",
    "USER",
];

function serializeNotification(doc, userId) {
    const plain = typeof doc?.toObject === "function" ? doc.toObject() : doc;
    const { readBy, ...rest } = plain;
    return {
        ...rest,
        isRead: Array.isArray(readBy) && readBy.some((id) => String(id) === String(userId)),
    };
}

// Manager sends notification/announcement
export async function sendNotification(request, response) {
    try {
        const sender = request.user;
        const userId = sender?._id || request.userId;

        if (!sender || sender.role !== "MANAGER") {
            return response.status(403).json({
                message: "Chỉ quản lý mới có quyền tạo thông báo",
                error: true,
                success: false,
            });
        }

        const { title, message, targetRole, recipientId, type } = request.body || {};

        if (typeof title !== "string" || typeof message !== "string") {
            return response.status(400).json({
                message: "Tiêu đề và nội dung thông báo phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false,
            });
        }

        const cleanTitle = title.trim();
        const cleanMessage = message.trim();

        if (cleanTitle.length === 0 || cleanTitle.length > 200) {
            return response.status(400).json({
                message: "Tiêu đề thông báo phải có độ dài từ 1 đến 200 ký tự",
                error: true,
                success: false,
            });
        }

        if (cleanMessage.length === 0 || cleanMessage.length > 2000) {
            return response.status(400).json({
                message: "Nội dung thông báo phải có độ dài từ 1 đến 2000 ký tự",
                error: true,
                success: false,
            });
        }

        const resolvedType =
            type === undefined || type === null || type === "" ? "ANNOUNCEMENT" : type;
        if (typeof resolvedType !== "string" || !VALID_TYPES.includes(resolvedType)) {
            return response.status(400).json({
                message: "Loại thông báo không hợp lệ",
                error: true,
                success: false,
            });
        }

        const hasRecipient =
            recipientId !== undefined && recipientId !== null && recipientId !== "";
        let targetRoleToSave;
        let resolvedRecipientId = null;

        if (hasRecipient) {
            if (!isValidObjectIdStr(recipientId)) {
                return response.status(400).json({
                    message: "ID người nhận thông báo không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            const recipientUser = await UserModel.findById(recipientId).select("role").lean();
            if (!recipientUser) {
                return response.status(404).json({
                    message: "Không tìm thấy người nhận thông báo",
                    error: true,
                    success: false,
                });
            }
            if (!VALID_ROLES.includes(recipientUser.role)) {
                return response.status(400).json({
                    message: "Vai trò người nhận không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            targetRoleToSave = recipientUser.role;
            resolvedRecipientId = recipientId;
        } else {
            const rawTargetRole =
                targetRole === undefined || targetRole === null || targetRole === ""
                    ? "ALL"
                    : targetRole;
            if (typeof rawTargetRole !== "string" || !VALID_ROLES.includes(rawTargetRole)) {
                return response.status(400).json({
                    message: "Đối tượng nhận thông báo (targetRole) không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            targetRoleToSave = rawTargetRole;
        }

        // Do not auto-mark as read when the sender sends a direct notification to themselves
        const isSelfTargeted =
            resolvedRecipientId !== null && String(resolvedRecipientId) === String(userId);

        const newNotification = await NotificationModel.create({
            title: cleanTitle,
            message: cleanMessage,
            type: resolvedType,
            sender: userId,
            targetRole: targetRoleToSave,
            recipient: resolvedRecipientId,
            readBy: isSelfTargeted ? [] : [userId],
        });

        const populatedNotification = await NotificationModel.findById(newNotification._id)
            .populate("sender", "name role avatar")
            .populate("recipient", "name role email")
            .lean();

        emitNotification(populatedNotification);

        return response.status(200).json({
            message: "Gửi thông báo thành công",
            error: false,
            success: true,
            data: serializeNotification(populatedNotification, userId),
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi gửi thông báo");
    }
}

// Helper to build strict role-based notification query (fail-closed default)
export function buildNotificationQuery(user) {
    const userId = user._id;

    if (user.role === "USER") {
        return {
            $or: [
                { recipient: userId },
                {
                    targetRole: { $in: ["ALL", "USER"] },
                    recipient: null,
                    type: { $nin: ["DISH_DONE", "NEW_ORDER", "PAYMENT_REQUEST"] },
                },
            ],
        };
    }

    if (user.role === "CHEF") {
        return {
            $or: [
                { recipient: userId },
                {
                    targetRole: { $in: ["ALL", "ALL_STAFF", "CHEF"] },
                    recipient: null,
                    type: { $in: ["NEW_ORDER", "ANNOUNCEMENT", "GENERAL"] },
                },
            ],
        };
    }

    if (user.role === "WAITER" || user.role === "CASHIER") {
        return {
            $or: [
                { recipient: userId },
                {
                    targetRole: { $in: ["ALL", "ALL_STAFF", "STAFF", user.role] },
                    recipient: null,
                    type: {
                        $in: [
                            "DISH_DONE",
                            "NEW_ORDER",
                            "PAYMENT",
                            "PAYMENT_REQUEST",
                            "BOOKING",
                            "ANNOUNCEMENT",
                            "GENERAL",
                        ],
                    },
                },
            ],
        };
    }

    if (user.role === "MANAGER") {
        return {
            $or: [
                { sender: userId },
                { recipient: userId },
                {
                    recipient: null,
                    targetRole: { $in: VALID_ROLES },
                },
            ],
        };
    }

    // Fail-closed fallback for any unexpected role
    return { recipient: userId };
}

// Get notifications for current user (strips raw readBy array, exposes boolean isRead)
export async function getMyNotifications(request, response) {
    try {
        const user = request.user;
        if (!user) {
            return response.status(401).json({
                message: "Người dùng không tồn tại",
                error: true,
                success: false,
            });
        }

        const userId = user._id;
        const query = buildNotificationQuery(user);

        const [notifications, unreadCount] = await Promise.all([
            NotificationModel.find(query)
                .sort({ createdAt: -1 })
                .limit(100)
                .populate("sender", "name role avatar")
                .populate("recipient", "name role email")
                .lean(),
            NotificationModel.countDocuments({
                ...query,
                readBy: { $ne: userId },
            }),
        ]);

        const items = notifications.map((n) => serializeNotification(n, userId));

        return response.status(200).json({
            message: "Lấy thông báo thành công",
            error: false,
            success: true,
            data: {
                items,
                unreadCount,
            },
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy thông báo");
    }
}

// Mark single notification as read
export async function markAsRead(request, response) {
    try {
        const user = request.user;
        if (!user) {
            return response.status(401).json({
                message: "Không tìm thấy người dùng",
                error: true,
                success: false,
            });
        }

        const { id } = request.params;
        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID thông báo không hợp lệ",
                error: true,
                success: false,
            });
        }

        const accessQuery = buildNotificationQuery(user);
        const updated = await NotificationModel.findOneAndUpdate(
            { _id: id, ...accessQuery },
            { $addToSet: { readBy: user._id } },
            { new: true }
        );

        if (!updated) {
            return response.status(404).json({
                message: "Không tìm thấy thông báo hoặc không có quyền truy cập",
                error: true,
                success: false,
            });
        }

        return response.status(200).json({
            message: "Đã đánh dấu đã đọc",
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi cập nhật thông báo");
    }
}

// Mark all notifications as read
export async function markAllAsRead(request, response) {
    try {
        const user = request.user;
        if (!user) {
            return response.status(401).json({
                message: "Không tìm thấy người dùng",
                error: true,
                success: false,
            });
        }

        const query = buildNotificationQuery(user);
        await NotificationModel.updateMany(
            {
                ...query,
                readBy: { $ne: user._id },
            },
            {
                $addToSet: { readBy: user._id },
            }
        );

        return response.status(200).json({
            message: "Đã đánh dấu tất cả thông báo là đã đọc",
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi cập nhật thông báo");
    }
}

// Delete notification (Manager)
export async function deleteNotification(request, response) {
    try {
        const user = request.user;
        if (!user || user.role !== "MANAGER") {
            return response.status(403).json({
                message: "Không có quyền xóa thông báo",
                error: true,
                success: false,
            });
        }

        const { id } = request.params;
        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID thông báo không hợp lệ",
                error: true,
                success: false,
            });
        }

        const deleted = await NotificationModel.findByIdAndDelete(id);
        if (!deleted) {
            return response.status(404).json({
                message: "Không tìm thấy thông báo",
                error: true,
                success: false,
            });
        }

        return response.status(200).json({
            message: "Đã xóa thông báo",
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xóa thông báo");
    }
}
