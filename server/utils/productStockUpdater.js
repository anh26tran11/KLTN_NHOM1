import ProductModel from "../models/product.model.js";
import OrderModel from "../models/order.model.js";
import UserModel from "../models/user.model.js";
import { isTransientTransactionError } from "./transaction.js";

let cacheInvalidator = null;
export function registerProductCacheInvalidator(fn) {
    cacheInvalidator = typeof fn === "function" ? fn : null;
}

function invalidateCache() {
    try {
        if (cacheInvalidator) cacheInvalidator();
    } catch (err) {
        console.error("Failed to clear product cache:", err);
    }
}

/**
 * Atomically deducts product stock for orders that have not yet had stockDeducted=true.
 * Supports both top-level order.productId and legacy booking order.preOrderItems.
 */
export async function updateProductStock(orderIds, session) {
    try {
        if (!Array.isArray(orderIds) || orderIds.length === 0) {
            return { success: true, message: "Không có đơn hàng cần cập nhật tồn kho" };
        }

        const query = OrderModel.find({
            _id: { $in: orderIds },
            stockDeducted: { $ne: true },
        });
        if (session) query.session(session);
        const orders = await query;

        if (orders.length === 0) {
            return { success: true, message: "Tồn kho đã được cập nhật trước đó (idempotent)" };
        }

        const productUpdates = new Map();
        const addQty = (rawPid, rawQty) => {
            const pid = (rawPid?._id || rawPid)?.toString();
            const qty = Number(rawQty);
            if (!pid) return "Thiếu mã sản phẩm trong đơn hàng";
            if (!Number.isInteger(qty) || qty <= 0) {
                return `Số lượng sản phẩm không hợp lệ (${rawQty})`;
            }
            productUpdates.set(pid, (productUpdates.get(pid) || 0) + qty);
            return null;
        };

        for (const order of orders) {
            if (Array.isArray(order.preOrderItems) && order.preOrderItems.length > 0) {
                for (const item of order.preOrderItems) {
                    const err = addQty(item.productId, item.quantity);
                    if (err) return { success: false, message: err };
                }
            } else if (order.productId) {
                const err = addQty(order.productId, order.quantity);
                if (err) return { success: false, message: err };
            } else {
                return { success: false, message: `Đơn hàng ${order.orderId || order._id} thiếu thông tin sản phẩm` };
            }
        }

        const pids = [...productUpdates.keys()];
        const prodQuery = ProductModel.find({ _id: { $in: pids }, isDeleted: { $ne: true } }).select("name stock");
        if (session) prodQuery.session(session);
        const dbProducts = await prodQuery;
        const prodMap = new Map(dbProducts.map((p) => [p._id.toString(), p]));

        for (const [pid, neededQty] of productUpdates.entries()) {
            const dbProd = prodMap.get(pid);
            if (!dbProd) {
                return { success: false, message: `Sản phẩm (${pid}) không tồn tại hoặc đã bị xóa` };
            }
            if (typeof dbProd.stock === "number" && dbProd.stock < neededQty) {
                return {
                    success: false,
                    message: `Sản phẩm "${dbProd.name || pid}" không đủ tồn kho (còn ${dbProd.stock}, cần ${neededQty})`,
                };
            }
        }

        const bulkOps = [...productUpdates.entries()].map(([productId, quantity]) => ({
            updateOne: {
                filter: { _id: productId, isDeleted: { $ne: true }, stock: { $gte: quantity } },
                update: { $inc: { stock: -quantity } },
            },
        }));

        const result = await ProductModel.bulkWrite(bulkOps, { ordered: true, session });
        if (result.modifiedCount < bulkOps.length) {
            return {
                success: false,
                message: "Một hoặc nhiều sản phẩm đã hết hàng trong quá trình xử lý",
            };
        }

        // Sync status to 'out_of_stock' when stock hits 0
        await ProductModel.updateMany(
            { _id: { $in: pids }, stock: { $lte: 0 }, status: "available" },
            { $set: { status: "out_of_stock" } },
            session ? { session } : {}
        );

        await OrderModel.updateMany(
            { _id: { $in: orders.map((o) => o._id) } },
            { $set: { stockDeducted: true } },
            session ? { session } : {}
        );

        invalidateCache();

        return {
            success: true,
            message: `Cập nhật số lượng tồn kho thành công cho ${result.modifiedCount} sản phẩm`,
            details: result,
        };
    } catch (error) {
        // Propagate transient MongoDB WriteConflict (code 112) so the enclosing transaction retries cleanly
        if (isTransientTransactionError(error)) {
            throw error;
        }
        console.error("updateProductStock error:", error);
        return {
            success: false,
            message: "Cập nhật số lượng tồn kho thất bại",
        };
    }
}

/**
 * Restores product stock for previously deducted orders (e.g. paid order cancelled).
 */
export async function restoreProductStock(orderIds, session) {
    if (!Array.isArray(orderIds) || orderIds.length === 0) return { success: true, restored: 0 };

    const q = OrderModel.find({
        _id: { $in: orderIds },
        $or: [{ stockDeducted: true }, { isPaid: true, stockDeducted: { $exists: false } }],
    });
    if (session) q.session(session);
    const orders = await q;
    if (orders.length === 0) return { success: true, restored: 0 };

    const restores = new Map();
    for (const order of orders) {
        if (Array.isArray(order.preOrderItems) && order.preOrderItems.length > 0) {
            for (const item of order.preOrderItems) {
                const pid = (item.productId?._id || item.productId)?.toString();
                const qty = Number(item.quantity);
                if (pid && Number.isInteger(qty) && qty > 0) {
                    restores.set(pid, (restores.get(pid) || 0) + qty);
                }
            }
        } else if (order.productId) {
            const pid = (order.productId?._id || order.productId)?.toString();
            const qty = Number(order.quantity);
            if (pid && Number.isInteger(qty) && qty > 0) {
                restores.set(pid, (restores.get(pid) || 0) + qty);
            }
        }
    }

    if (restores.size > 0) {
        const bulkOps = [...restores.entries()].map(([productId, quantity]) => ({
            updateOne: {
                filter: { _id: productId },
                update: { $inc: { stock: quantity } },
            },
        }));
        await ProductModel.bulkWrite(bulkOps, { ordered: false, session });
        await ProductModel.updateMany(
            { _id: { $in: [...restores.keys()] }, stock: { $gt: 0 }, status: "out_of_stock" },
            { $set: { status: "available" } },
            session ? { session } : {}
        );
    }

    await OrderModel.updateMany(
        { _id: { $in: orders.map((o) => o._id) } },
        { $set: { stockDeducted: false } },
        session ? { session } : {}
    );

    invalidateCache();
    return { success: true, restored: restores.size };
}

/**
 * Atomically awards loyalty points & records orderHistory inside an optional MongoDB session.
 * Replaces the non-transactional orderSchema.post('save') hook.
 */
export async function awardOrderPoints(orders, session) {
    const list = Array.isArray(orders) ? orders : [orders];
    for (const doc of list) {
        if (!doc || !doc.userId || !doc.isPaid || doc.status === "cancelled") continue;
        const points = Math.max(0, Math.floor(Number(doc.earnedPoints || doc.points_earned || 0)));
        if (points > 0) {
            await UserModel.updateOne(
                { _id: doc.userId, "pointsHistory.orderId": { $ne: doc.orderId } },
                {
                    $inc: { rewardsPoint: points },
                    $addToSet: { orderHistory: doc._id },
                    $push: {
                        pointsHistory: {
                            orderId: doc.orderId,
                            points,
                            type: "earned",
                            description: `Tích điểm từ đơn hàng ${doc.orderId}`,
                            createdAt: new Date(),
                        },
                    },
                },
                session ? { session } : {}
            );
        } else {
            await UserModel.updateOne(
                { _id: doc.userId },
                { $addToSet: { orderHistory: doc._id } },
                session ? { session } : {}
            );
        }
    }
}
