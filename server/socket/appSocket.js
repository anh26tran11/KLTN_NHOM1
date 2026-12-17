import { createAdapter } from "@socket.io/mongo-adapter";
import BookingModel from "../models/booking.model.js";
import OrderModel from "../models/order.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import {
    verifyAccessTokenUser,
    isValidObjectIdStr,
    createRateLimiter,
    hashToken,
    safeEqual,
} from "../utils/validation.js";
import {
    isValidShareCode,
    sanitizePublicTrackingPayload,
    loadActiveTableOrderForBooking,
    findMatchingBookingForTableOrder,
} from "../utils/publicTracking.js";

let ioInstance = null;

const STAFF_ROLES = new Set(["MANAGER", "WAITER", "CASHIER", "CHEF"]);
const NON_USER_ALL_TYPES = new Set(["NEW_ORDER", "DISH_DONE", "PAYMENT_REQUEST"]);
const NON_CHEF_STAFF_TYPES = new Set(["PAYMENT", "DISH_DONE", "PAYMENT_REQUEST", "BOOKING"]);
const PAYMENT_CODE_REGEX = /^RSH[A-Z0-9]{4,29}$/i;

const socketEventLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 20,
    maxKeys: 10_000,
});

function allowSocketEvent(socket, eventName) {
    if (process.env.DISABLE_RATE_LIMIT === "true") return true;
    return socketEventLimiter.checkKey(`${socket.id}:${eventName}`).allowed;
}

export async function resolveSocketUser(socket, payloadToken) {
    try {
        let token =
            typeof payloadToken === "string" && payloadToken.trim()
                ? payloadToken.trim()
                : null;
        if (!token && typeof socket.handshake?.auth?.token === "string") {
            token = socket.handshake.auth.token.trim() || null;
        }
        if (!token && typeof socket.handshake?.headers?.cookie === "string") {
            const match = socket.handshake.headers.cookie.match(/(?:^|;\s*)accessToken=([^;]+)/);
            if (match) {
                try {
                    token = decodeURIComponent(match[1]).trim() || null;
                } catch {
                    return null;
                }
            }
        }
        if (!token) return null;
        return await verifyAccessTokenUser(token);
    } catch {
        return null;
    }
}

function normalizeTableRoom(tableNumber) {
    if (typeof tableNumber !== "string" && typeof tableNumber !== "number") return null;
    const normalized = String(tableNumber).trim().toUpperCase();
    return normalized ? `table:${normalized}` : null;
}

function leaveRoomsMatching(socket, predicate) {
    for (const room of [...socket.rooms]) {
        if (room !== socket.id && predicate(room)) {
            socket.leave(room);
        }
    }
}

const MONGO_ADAPTER_COLLECTION = "socket.io-adapter-events";
const REPLICA_TOPOLOGY_TYPES = new Set([
    "ReplicaSetWithPrimary",
    "ReplicaSetNoPrimary",
    "Sharded",
]);
// Delay room eviction/disconnect slightly so MongoAdapter broadcast finishes publishing before local sockets leave
const ADAPTER_EVICT_DELAY_MS = 150;

export async function attachMongoSocketAdapter(io, mongooseConnection, options = {}) {
    if (!io || !mongooseConnection?.db) {
        return { attached: false, reason: "no_db" };
    }

    const topologyType = mongooseConnection.getClient?.()?.topology?.description?.type;
    if (topologyType && !REPLICA_TOPOLOGY_TYPES.has(topologyType)) {
        console.warn(
            `⚠️ [Socket.IO] Standalone MongoDB (${topologyType}) does not support Change Streams; keeping in-memory adapter`
        );
        return { attached: false, reason: "standalone" };
    }

    const collectionName = options.collectionName || MONGO_ADAPTER_COLLECTION;
    try {
        let collection;
        try {
            collection = await mongooseConnection.db.createCollection(collectionName, {
                capped: true,
                size: 1_000_000,
                max: 10_000,
            });
        } catch (err) {
            // MongoDB error code 48 = NamespaceExists (collection already created by another instance)
            if (err?.code === 48 || err?.codeName === "NamespaceExists") {
                collection = mongooseConnection.db.collection(collectionName);
            } else {
                throw err;
            }
        }

        // shortcut: Atlas M0 free tier shares ops/bandwidth with app queries; upgrade to @socket.io/redis-adapter under high realtime traffic
        io.adapter(
            createAdapter(collection, {
                heartbeatInterval: 30_000,
                heartbeatTimeout: 65_000,
                // Keep below connectDB socketTimeoutMS (20s) so idle Change Streams don't timeout/reconnect
                changeStreamOptions: { maxAwaitTimeMS: 10_000 },
                ...options.adapterOptions,
            })
        );
        console.log(`✅ [Socket.IO] MongoDB multi-node adapter attached (${collectionName})`);
        return { attached: true, collectionName };
    } catch (err) {
        console.warn(
            "⚠️ [Socket.IO] Failed to attach MongoDB adapter, falling back to in-memory:",
            err?.message || err
        );
        return { attached: false, reason: "error", error: err };
    }
}

export function evictTableRoomCustomers(tableNumber) {
    if (!ioInstance) return;
    const tableRoom = normalizeTableRoom(tableNumber);
    if (!tableRoom) return;

    const timer = setTimeout(() => {
        if (!ioInstance) return;
        ioInstance.in(tableRoom).except("all_staff").socketsLeave(tableRoom);
    }, ADAPTER_EVICT_DELAY_MS);
    timer.unref?.();
}

export function initAppSocket(io) {
    ioInstance = io;

    io.on("connection", (socket) => {
        // User registers their identity to join personal & role rooms (verified via JWT)
        socket.on("user:register", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!allowSocketEvent(socket, "user:register")) return;

                const verifiedUser = await resolveSocketUser(socket, data.token);
                if (!verifiedUser) return;

                leaveRoomsMatching(
                    socket,
                    (room) => room.startsWith("user:") || room.startsWith("role:") || room === "all_staff"
                );

                const userId = String(verifiedUser._id);
                const role = verifiedUser.role;
                socket.userId = userId;
                socket.userRole = role;

                socket.join(`user:${userId}`);
                if (role) {
                    socket.join(`role:${role}`);
                    if (role === "WAITER" || role === "CASHIER") {
                        socket.join("role:STAFF");
                    }
                    if (role === "MANAGER") {
                        socket.join("role:MANAGEMENT");
                    }
                    if (STAFF_ROLES.has(role)) {
                        socket.join("all_staff");
                    }
                }
            } catch (err) {
                console.error("[AppSocket] user:register error:", err?.message || err);
            }
        });

        // Table join room (authenticated staff or owner of active table order only)
        socket.on("table:join", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!allowSocketEvent(socket, "table:join")) return;

                const verifiedUser = await resolveSocketUser(socket, data.token);
                if (!verifiedUser) return;

                const hasTableId =
                    data.tableId !== undefined && data.tableId !== null && data.tableId !== "";
                const hasTableNumber =
                    data.tableNumber !== undefined && data.tableNumber !== null && data.tableNumber !== "";
                if (!hasTableId && !hasTableNumber) return;

                if (hasTableId && !isValidObjectIdStr(data.tableId)) return;

                let normalizedTableNumber = null;
                if (hasTableNumber) {
                    if (typeof data.tableNumber !== "string") return;
                    const trimmed = data.tableNumber.trim();
                    if (!trimmed || trimmed.length > 30) return;
                    normalizedTableNumber = trimmed.toUpperCase();
                }

                const orderQuery = {
                    status: { $in: ["active", "ending"] },
                };
                if (hasTableId) orderQuery.tableId = data.tableId;
                if (normalizedTableNumber) orderQuery.tableNumber = normalizedTableNumber;

                if (!STAFF_ROLES.has(verifiedUser.role)) {
                    orderQuery.userId = verifiedUser._id;
                }

                const matchedOrder = await TableOrderModel.findOne(orderQuery)
                    .select("tableNumber")
                    .lean();
                if (!matchedOrder?.tableNumber) return;

                socket.userId = String(verifiedUser._id);
                socket.userRole = verifiedUser.role;
                socket.join(`user:${socket.userId}`);
                if (STAFF_ROLES.has(verifiedUser.role)) {
                    socket.join("all_staff");
                }

                leaveRoomsMatching(socket, (room) => room.startsWith("table:"));
                const room = normalizeTableRoom(matchedOrder.tableNumber);
                if (room) socket.join(room);
            } catch (err) {
                console.error("[AppSocket] table:join error:", err?.message || err);
            }
        });

        // Join scoped room for a single payment code after verifying ownership or guest cancelToken
        socket.on("payment:join", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!allowSocketEvent(socket, "payment:join")) return;

                if (typeof data.paymentCode !== "string") {
                    socket.emit("payment:error", { message: "Mã thanh toán không hợp lệ" });
                    return;
                }
                const code = data.paymentCode.trim().toUpperCase();
                if (!PAYMENT_CODE_REGEX.test(code)) {
                    socket.emit("payment:error", { message: "Mã thanh toán không hợp lệ" });
                    return;
                }

                const verifiedUser = await resolveSocketUser(socket, data.token);
                const isStaff = Boolean(verifiedUser && STAFF_ROLES.has(verifiedUser.role));
                const rawCancelToken =
                    typeof data.cancelToken === "string" ? data.cancelToken.trim() : "";

                let authorized = false;

                // Match webhook lookup precedence: booking -> tableOrder -> order
                const booking = await BookingModel.findOne({ paymentIntentId: code })
                    .select("userId +cancelTokenHash")
                    .lean();
                if (booking) {
                    if (isStaff) {
                        authorized = true;
                    } else if (booking.userId) {
                        authorized = Boolean(
                            verifiedUser && String(verifiedUser._id) === String(booking.userId)
                        );
                    } else if (booking.cancelTokenHash && rawCancelToken) {
                        authorized = safeEqual(booking.cancelTokenHash, hashToken(rawCancelToken));
                    }
                } else {
                    const tableOrder = await TableOrderModel.findOne({ paymentId: code })
                        .select("userId")
                        .lean();
                    if (tableOrder) {
                        authorized = Boolean(
                            isStaff ||
                                (tableOrder.userId &&
                                    verifiedUser &&
                                    String(verifiedUser._id) === String(tableOrder.userId))
                        );
                    } else {
                        const order = await OrderModel.findOne({
                            paymentId: code,
                            is_deleted: { $ne: true },
                        })
                            .select("userId")
                            .lean();
                        if (order) {
                            authorized = Boolean(
                                isStaff ||
                                    (order.userId &&
                                        verifiedUser &&
                                        String(verifiedUser._id) === String(order.userId))
                            );
                        }
                    }
                }

                if (!authorized) {
                    socket.emit("payment:error", {
                        message: "Không có quyền theo dõi giao dịch này",
                    });
                    return;
                }

                if (verifiedUser) {
                    socket.userId = String(verifiedUser._id);
                    socket.userRole = verifiedUser.role;
                    socket.join(`user:${socket.userId}`);
                }

                leaveRoomsMatching(socket, (room) => room.startsWith("payment:"));
                socket.join(`payment:${code}`);
                socket.emit("payment:joined", { paymentCode: code });
            } catch (err) {
                console.error("[AppSocket] payment:join error:", err?.message || err);
                socket.emit("payment:error", { message: "Không thể tham gia phòng thanh toán" });
            }
        });

        // Public tracking room join (/track/:code — no login required, strictly validates shareCode & shareEnabled)
        socket.on("track:join", async (payload) => {
            try {
                const data = payload && typeof payload === "object" ? payload : {};
                if (!allowSocketEvent(socket, "track:join")) return;
                const rawCode = typeof data.shareCode === "string" ? data.shareCode.trim() : "";
                if (!isValidShareCode(rawCode)) return;

                const booking = await BookingModel.findOne({
                    shareCode: rawCode,
                    shareEnabled: true,
                })
                    .select("_id shareCode")
                    .lean();
                if (!booking) return;

                leaveRoomsMatching(socket, (room) => room.startsWith("track:"));
                socket.join(`track:${rawCode}`);
                socket.emit("track:joined", { shareCode: rawCode });
            } catch (err) {
                console.error("[AppSocket] track:join error:", err?.message || err);
            }
        });
    });
}

export function getIO() {
    return ioInstance;
}

export function emitAccountRevoked(
    userId,
    message = "Tài khoản của bạn đã bị khóa hoặc tạm ngưng hoạt động."
) {
    if (!ioInstance || !userId) return;
    const uid = String(userId);
    const roomName = `user:${uid}`;

    const payload = {
        userId: uid,
        code: "TOKEN_REVOKED",
        message,
    };

    ioInstance.to(roomName).emit("account:revoked", payload);

    const extraLocalSockets = [];
    for (const sock of ioInstance.sockets?.sockets?.values() || []) {
        if (sock.userId === uid && !sock.rooms.has(roomName)) {
            sock.emit("account:revoked", payload);
            extraLocalSockets.push(sock);
        }
    }

    const timer = setTimeout(() => {
        if (!ioInstance) return;
        ioInstance.in(roomName).disconnectSockets(true);
        for (const sock of extraLocalSockets) {
            leaveRoomsMatching(sock, () => true);
            sock.disconnect(true);
        }
    }, ADAPTER_EVICT_DELAY_MS);
    timer.unref?.();
}

export function emitNotification(notification) {
    if (!ioInstance || !notification) return;

    const plain = typeof notification.toObject === "function" ? notification.toObject() : notification;
    const safe = { ...plain };
    delete safe.readBy;

    const recipientId = safe.recipient?._id
        ? String(safe.recipient._id)
        : (safe.recipient ? String(safe.recipient) : null);

    if (recipientId) {
        ioInstance.to(`user:${recipientId}`).emit("notification:new", safe);
        const senderId = safe.sender?._id
            ? String(safe.sender._id)
            : (safe.sender ? String(safe.sender) : null);
        if (senderId && senderId !== recipientId) {
            ioInstance.to(`user:${senderId}`).emit("notification:sent", safe);
        }
        return;
    }

    const role = safe.targetRole;
    if (!role) return;

    if (role === "ALL") {
        let target = ioInstance.to("all_staff");
        if (!NON_USER_ALL_TYPES.has(safe.type)) {
            target = target.to("role:USER");
        }
        target.emit("notification:new", safe);
    } else if (role === "ALL_STAFF") {
        if (NON_CHEF_STAFF_TYPES.has(safe.type)) {
            ioInstance
                .to("role:MANAGER")
                .to("role:WAITER")
                .to("role:CASHIER")
                .emit("notification:new", safe);
        } else {
            ioInstance.to("all_staff").emit("notification:new", safe);
        }
    } else if (role === "STAFF") {
        ioInstance
            .to("role:WAITER")
            .to("role:CASHIER")
            .to("role:MANAGER")
            .emit("notification:new", safe);
    } else if (role === "MANAGER") {
        ioInstance.to("role:MANAGER").emit("notification:new", safe);
    } else if (role === "WAITER" || role === "CASHIER" || role === "CHEF") {
        ioInstance.to(`role:${role}`).to("role:MANAGER").emit("notification:new", safe);
    } else if (role === "USER") {
        ioInstance.to("role:USER").emit("notification:new", safe);
    }
}

export function emitKitchenNewOrder(orderData) {
    if (!ioInstance) return;
    ioInstance.to("role:CHEF").to("role:MANAGER").emit("kitchen:new_order", orderData);
}

export function emitDishReady(dishData) {
    if (!ioInstance) return;
    ioInstance
        .to("role:WAITER")
        .to("role:CASHIER")
        .to("role:MANAGER")
        .emit("dish:ready", dishData);
}

export function emitTableOrderUpdated(orderData) {
    if (!ioInstance) return;
    const tableRoom = normalizeTableRoom(orderData?.tableNumber);
    let target = ioInstance.to("all_staff");
    if (tableRoom) {
        target = target.to(tableRoom);
    }
    const customerUserId = orderData?.userId?._id || orderData?.userId;
    if (customerUserId) {
        target = target.to(`user:${customerUserId}`);
    }
    target.emit("table_order:updated", orderData);

    if (tableRoom) {
        ioInstance.to(tableRoom).emit("table:order_status", orderData);
        if (orderData?.status === "paid" || orderData?.status === "cancelled") {
            evictTableRoomCustomers(orderData.tableNumber);
        }
    }

    // Sync live dish progress to public /track/:code viewers (direct bookingId OR matching today's confirmed booking)
    if (orderData?.bookingId || orderData?.tableId) {
        const publicOrder = orderData?.status === "cancelled" ? null : orderData;
        findMatchingBookingForTableOrder(orderData)
            .then((result) => {
                const booking = result?.booking;
                if (!booking) return;
                if (booking.shareCode && booking.shareEnabled !== false) {
                    emitPublicTrackingUpdated(booking, publicOrder);
                }
                const bookingUserId = booking.userId?._id || booking.userId;
                if (
                    result.isOwnershipMatch &&
                    bookingUserId &&
                    String(bookingUserId) !== String(customerUserId || "")
                ) {
                    ioInstance.to(`user:${bookingUserId}`).emit("table_order:updated", orderData);
                }
            })
            .catch(() => {});
    }
}

export function emitOrderPaid(orderData) {
    if (!ioInstance) return;
    let target = ioInstance.to("all_staff");
    const uid = orderData?.userId?._id || orderData?.userId;
    if (uid) {
        target = target.to(`user:${uid}`);
    }
    const rawCode = orderData?.paymentCode || orderData?.orderId;
    if (typeof rawCode === "string" && rawCode.trim()) {
        target = target.to(`payment:${rawCode.trim().toUpperCase()}`);
    }
    target.emit("order:paid", orderData);
}

export function emitBookingUpdated(bookingData) {
    if (!ioInstance) return;
    let target = ioInstance.to("all_staff");
    const customerUserId = bookingData?.userId?._id || bookingData?.userId;
    if (customerUserId) {
        target = target.to(`user:${customerUserId}`);
    }
    target.emit("booking:updated", bookingData);

    // Scoped to authenticated rooms to avoid unauthenticated global broadcasts
    ioInstance.to("all_staff").to("role:USER").emit("booking:availability_changed", {
        bookingDate: bookingData?.bookingDate || null,
        bookingTime: bookingData?.bookingTime || null,
        tableId: bookingData?.tableId?._id || bookingData?.tableId || null,
        status: bookingData?.status || null,
    });

    if (bookingData?.shareCode && bookingData.shareEnabled !== false) {
        loadActiveTableOrderForBooking(bookingData)
            .then((activeOrder) => emitPublicTrackingUpdated(bookingData, activeOrder))
            .catch(() => emitPublicTrackingUpdated(bookingData, null));
    }
}

export function emitPublicTrackingUpdated(bookingData, activeTableOrder = null) {
    if (!ioInstance || !bookingData?.shareCode) return;
    if (bookingData.shareEnabled === false) {
        emitPublicTrackingRevoked(bookingData.shareCode);
        return;
    }
    const safe = sanitizePublicTrackingPayload(bookingData, activeTableOrder);
    if (safe) {
        ioInstance.to(`track:${bookingData.shareCode}`).emit("tracking:updated", safe);
    }
}

export function emitPublicTrackingRevoked(shareCode) {
    if (!ioInstance || !shareCode) return;
    const room = `track:${shareCode}`;
    ioInstance.to(room).emit("tracking:revoked", { revoked: true });
    const timer = setTimeout(() => {
        if (!ioInstance) return;
        ioInstance.in(room).socketsLeave(room);
    }, ADAPTER_EVICT_DELAY_MS);
    timer.unref?.();
}

export function emitBookingDepositPaid(bookingData) {
    if (!ioInstance) return;
    ioInstance.to("all_staff").emit("booking:deposit_paid", bookingData);

    const publicPayload = {
        _id: bookingData?._id,
        paymentIntentId: bookingData?.paymentIntentId,
        depositPaid: Boolean(bookingData?.depositPaid ?? true),
        status: bookingData?.status,
    };

    const uid = bookingData?.userId?._id || bookingData?.userId;
    const rawCode = bookingData?.paymentIntentId;
    const code = typeof rawCode === "string" && rawCode.trim() ? rawCode.trim().toUpperCase() : null;

    let publicTarget = null;
    if (uid) {
        publicTarget = ioInstance.to(`user:${uid}`);
    }
    if (code) {
        publicTarget = publicTarget ? publicTarget.to(`payment:${code}`) : ioInstance.to(`payment:${code}`);
    }
    if (publicTarget) {
        publicTarget.emit("booking:deposit_paid", publicPayload);
    }

    if (bookingData?.shareCode && bookingData.shareEnabled !== false) {
        loadActiveTableOrderForBooking(bookingData)
            .then((activeOrder) => emitPublicTrackingUpdated(bookingData, activeOrder))
            .catch(() => emitPublicTrackingUpdated(bookingData, null));
    }
}

export function emitTableUpdated(tableData) {
    if (!ioInstance) return;
    ioInstance.to("all_staff").emit("table:updated", {
        _id: tableData?._id || null,
        tableNumber: tableData?.tableNumber || null,
        status: tableData?.status || null,
        deleted: Boolean(tableData?.deleted),
    });
}

export function emitProductUpdated(productData) {
    if (!ioInstance || !productData) return;
    ioInstance.emit("product:updated", {
        _id: productData?._id || null,
        status: productData?.status || null,
        publish: productData?.publish,
        stock: productData?.stock,
        isDeleted: Boolean(productData?.isDeleted),
    });
}
