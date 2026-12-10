import BookingModel from "../models/booking.model.js";
import OrderModel from "../models/order.model.js";
import { getVietnamNowParts } from "./validation.js";

export const PAID_ORDER_STATUS_LIST = [
    "Đã thanh toán",
    "paid",
    "PAID",
    "Thanh toán thành công",
];

/**
 * Total revenue recognized on a single OrderModel line item:
 * remaining balance collected at checkout (`totalAmt`) + prepaid deposit deducted (`depositAmount`).
 */
export function getOrderGrossRevenue(order) {
    return Math.max(0, Number(order?.totalAmt) || 0) + Math.max(0, Number(order?.depositAmount) || 0);
}

/**
 * Returns true if a booking holds a non-refunded, non-pending-refund paid deposit.
 */
export function isRetainedDepositBooking(booking) {
    return (
        Boolean(booking?.depositPaid) &&
        Number(booking?.depositAmount) > 0 &&
        booking?.depositRefunded !== true &&
        booking?.refundStatus !== "pending_manual" &&
        booking?.refundStatus !== "refunded"
    );
}

/**
 * Net deposit retained by the restaurant for a booking after subtracting any
 * deposit surplus returned at the counter when the completed meal bill < deposit.
 */
export function getNetRetainedDepositAmount(booking) {
    if (!isRetainedDepositBooking(booking)) return 0;
    const paidDeposit = Math.max(0, Number(booking?.depositAmount) || 0);
    const returnedSurplus =
        booking?.status === "completed"
            ? Math.max(0, Number(booking?.depositRefundAmount) || 0)
            : 0;
    return Math.max(0, paidDeposit - returnedSurplus);
}

/**
 * Pure calculation combining retained-deposit bookings with deposits already applied on paid orders.
 * Guarantees zero double-counting when a booking's deposit is deducted onto OrderModel rows.
 */
export function summarizeUnappliedDeposits(bookings = [], appliedDepositByBookingId = new Map()) {
    let unappliedDepositTotal = 0;
    let unappliedDepositCount = 0;
    const byDateMap = new Map();
    const byUserMap = new Map();

    for (const booking of bookings) {
        const netRetained = getNetRetainedDepositAmount(booking);
        if (netRetained <= 0) continue;

        const applied = Math.max(0, Number(appliedDepositByBookingId.get(String(booking._id))) || 0);
        const unapplied = Math.max(0, netRetained - applied);
        if (unapplied <= 0) continue;

        unappliedDepositTotal += unapplied;
        unappliedDepositCount += 1;

        const refDate = booking.createdAt || booking.bookingDate;
        if (refDate) {
            const parsed = new Date(refDate);
            if (!Number.isNaN(parsed.getTime())) {
                const dateKey = getVietnamNowParts(parsed).todayStr;
                const prev = byDateMap.get(dateKey) || { date: dateKey, amount: 0, count: 0 };
                prev.amount += unapplied;
                prev.count += 1;
                byDateMap.set(dateKey, prev);
            }
        }

        const userObj = booking.userId;
        const uid = userObj?._id ? String(userObj._id) : userObj ? String(userObj) : "";
        if (uid) {
            const prevUser = byUserMap.get(uid) || {
                userId: userObj?._id || userObj,
                name: userObj?.name || "",
                email: userObj?.email || "",
                role: userObj?.role || "",
                joinedDate: userObj?.createdAt || null,
                amount: 0,
            };
            prevUser.amount += unapplied;
            byUserMap.set(uid, prevUser);
        }
    }

    const unappliedByDate = [...byDateMap.values()].sort((a, b) => a.date.localeCompare(b.date));

    return {
        unappliedDepositTotal,
        unappliedDepositCount,
        unappliedByDate,
        unappliedByUser: byUserMap,
    };
}

/**
 * Loads retained-deposit bookings in the requested createdAt range and subtracts any deposit
 * already accounted for in valid paid OrderModel rows.
 */
export async function computeUnappliedDepositSummary({
    startDate = null,
    endDate = null,
    userOnly = false,
} = {}) {
    const bookingQuery = {
        depositPaid: true,
        depositAmount: { $gt: 0 },
        depositRefunded: { $ne: true },
        refundStatus: { $nin: ["pending_manual", "refunded"] },
    };

    if (userOnly) {
        bookingQuery.userId = { $ne: null };
    }

    if (startDate || endDate) {
        bookingQuery.createdAt = {
            ...(startDate ? { $gte: startDate } : {}),
            ...(endDate ? { $lte: endDate } : {}),
        };
    }

    let query = BookingModel.find(bookingQuery)
        .select("_id userId status depositAmount depositPaid depositRefunded depositRefundAmount refundStatus bookingDate createdAt");
    if (userOnly) {
        query = query.populate("userId", "name email role createdAt");
    }

    const bookings = await query.lean();
    if (bookings.length === 0) {
        return {
            unappliedDepositTotal: 0,
            unappliedDepositCount: 0,
            unappliedByDate: [],
            unappliedByUser: new Map(),
        };
    }

    const bookingIds = bookings.map((b) => b._id);
    const appliedAgg = await OrderModel.aggregate([
        {
            $match: {
                bookingId: { $in: bookingIds },
                is_deleted: { $ne: true },
                isTemporary: { $ne: true },
                status: { $ne: "cancelled" },
                payment_status: { $ne: "Đã hủy" },
                $or: [
                    { isPaid: true },
                    { payment_status: { $in: PAID_ORDER_STATUS_LIST } },
                ],
            },
        },
        {
            $group: {
                _id: "$bookingId",
                appliedDeposit: { $sum: { $ifNull: ["$depositAmount", 0] } },
            },
        },
    ]);

    const appliedMap = new Map(
        appliedAgg.map((row) => [String(row._id), Number(row.appliedDeposit) || 0])
    );

    return summarizeUnappliedDeposits(bookings, appliedMap);
}
