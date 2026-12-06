// Centralized Order & TableOrder state machine (BUG-L1).
// Preserves all existing Vietnamese payment_status values and legacy DB states.

export const ALLOWED_PAYMENT_STATUSES = Object.freeze([
    "Chờ thanh toán",
    "Đã thanh toán",
    "Đã hủy",
    "Hoàn tiền",
]);

export const UNPAID_PAYMENT_STATUSES = Object.freeze([
    "Chờ thanh toán",
    "Đang chờ thanh toán",
    "pending",
    "",
]);

export const PAID_PAYMENT_STATUSES = Object.freeze([
    "Đã thanh toán",
    "paid",
    "PAID",
]);

export const TERMINAL_PAYMENT_STATUSES = Object.freeze([
    "Đã hủy",
    "Hoàn tiền",
]);

export const ACTIVE_TABLE_ORDER_STATUSES = Object.freeze(["active", "ending"]);

const TARGET_STATUS_TO_STATE = Object.freeze({
    "Chờ thanh toán": "pending",
    "Đã thanh toán": "paid",
    "Đã hủy": "cancelled",
    "Hoàn tiền": "refunded",
});

const STATE_LABELS = Object.freeze({
    pending: "Chờ thanh toán",
    paid: "Đã thanh toán",
    cancelled: "Đã hủy",
    refunded: "Hoàn tiền",
    unknown: "Không xác định",
});

/**
 * Valid canonical transitions for OrderModel:
 * - pending   -> pending (idempotent/normalize), paid, cancelled
 * - paid      -> paid (idempotent), refunded, cancelled (preserved admin/staff cancel-with-rollback exception)
 * - cancelled -> (terminal: no further transitions)
 * - refunded  -> (terminal: no further transitions)
 */
export const ORDER_PAYMENT_TRANSITIONS = Object.freeze({
    pending: Object.freeze(["pending", "paid", "cancelled"]),
    paid: Object.freeze(["paid", "cancelled", "refunded"]),
    cancelled: Object.freeze([]),
    refunded: Object.freeze([]),
});

/**
 * Valid transitions for TableOrderModel:
 * - active    -> ending, paid, cancelled
 * - ending    -> ending (idempotent reprint), paid, cancelled
 * - paid      -> (terminal)
 * - cancelled -> (terminal)
 */
export const TABLE_ORDER_TRANSITIONS = Object.freeze({
    active: Object.freeze(["ending", "paid", "cancelled"]),
    ending: Object.freeze(["ending", "paid", "cancelled"]),
    paid: Object.freeze([]),
    cancelled: Object.freeze([]),
});

export function normalizeOrderPaymentState(order) {
    if (!order) return "unknown";
    const ps = typeof order.payment_status === "string" ? order.payment_status.trim() : "";

    // Check terminal states before isPaid so legacy/inconsistent cancelled docs are never treated as paid
    if (ps === "Hoàn tiền") return "refunded";
    if (ps === "Đã hủy" || order.status === "cancelled") return "cancelled";
    if (Boolean(order.isPaid) || PAID_PAYMENT_STATUSES.includes(ps)) return "paid";
    if (UNPAID_PAYMENT_STATUSES.includes(ps)) return "pending";
    return "unknown";
}

export function targetStatusToCanonicalState(targetStatus) {
    if (typeof targetStatus !== "string") return null;
    return TARGET_STATUS_TO_STATE[targetStatus] || null;
}

export function isOrderPaid(order) {
    return normalizeOrderPaymentState(order) === "paid";
}

export function isOrderCancelled(order) {
    const state = normalizeOrderPaymentState(order);
    return state === "cancelled" || state === "refunded";
}

export function isOrderPending(order) {
    return normalizeOrderPaymentState(order) === "pending";
}

export function canTransitionOrderPaymentState(fromState, toState) {
    const allowed = ORDER_PAYMENT_TRANSITIONS[fromState];
    return Array.isArray(allowed) && allowed.includes(toState);
}

export function canTransitionTableOrderStatus(fromStatus, toStatus) {
    const allowed = TABLE_ORDER_TRANSITIONS[fromStatus];
    return Array.isArray(allowed) && allowed.includes(toStatus);
}

/**
 * Builds the MongoDB filter to detect any OTHER active/ending TableOrder on the same table,
 * matching by tableId AND/OR tableNumber so legacy/tableNumber-only orders are never missed.
 */
export function buildOtherActiveTableOrderFilter(tableOrder) {
    const tableClauses = [];
    if (tableOrder?.tableId) {
        tableClauses.push({ tableId: tableOrder.tableId });
    }
    if (typeof tableOrder?.tableNumber === "string" && tableOrder.tableNumber.trim()) {
        tableClauses.push({ tableNumber: tableOrder.tableNumber.trim() });
    }
    if (tableClauses.length === 0) return null;

    return {
        _id: { $ne: tableOrder._id },
        status: { $in: ACTIVE_TABLE_ORDER_STATUSES },
        ...(tableClauses.length === 1 ? tableClauses[0] : { $or: tableClauses }),
    };
}

/**
 * Validate transitioning one or more sibling OrderModel docs to a target Vietnamese payment_status.
 * Returns { allowed, targetState, noop, message }.
 */
export function validateOrderStatusTransition(orders, targetStatus) {
    const targetState = targetStatusToCanonicalState(targetStatus);
    if (!targetState) {
        return {
            allowed: false,
            targetState: null,
            noop: false,
            message: `Trạng thái không hợp lệ. Chỉ chấp nhận: ${ALLOWED_PAYMENT_STATUSES.join(", ")}`,
        };
    }

    const list = Array.isArray(orders) ? orders : [orders];
    if (list.length === 0) {
        return {
            allowed: false,
            targetState,
            noop: false,
            message: "Không tìm thấy đơn hàng để cập nhật trạng thái",
        };
    }

    for (const order of list) {
        const currentState = normalizeOrderPaymentState(order);
        if (!canTransitionOrderPaymentState(currentState, targetState)) {
            const fromLabel = STATE_LABELS[currentState] || String(order?.payment_status || "Không xác định");
            const toLabel = STATE_LABELS[targetState] || targetStatus;

            if (currentState === "cancelled" || currentState === "refunded") {
                return {
                    allowed: false,
                    targetState,
                    noop: false,
                    message: `Đơn hàng đã ở trạng thái "${fromLabel}", không thể chuyển sang "${toLabel}"`,
                };
            }
            if (currentState === "pending" && targetState === "refunded") {
                return {
                    allowed: false,
                    targetState,
                    noop: false,
                    message: "Không thể hoàn tiền cho đơn hàng chưa thanh toán",
                };
            }
            if (currentState === "paid" && targetState === "pending") {
                return {
                    allowed: false,
                    targetState,
                    noop: false,
                    message: "Không thể chuyển đơn đã thanh toán về Chờ thanh toán (hãy chọn Hoàn tiền hoặc Đã hủy)",
                };
            }
            return {
                allowed: false,
                targetState,
                noop: false,
                message: `Không thể chuyển trạng thái đơn hàng từ "${fromLabel}" sang "${toLabel}"`,
            };
        }
    }

    const allAlreadyInTarget = list.every((order) => {
        const currentState = normalizeOrderPaymentState(order);
        if (currentState !== targetState) return false;
        if (targetState === "pending") {
            return order.payment_status === "Chờ thanh toán" && order.status === "pending";
        }
        return true;
    });

    return {
        allowed: true,
        targetState,
        noop: allAlreadyInTarget,
        message: "",
    };
}
