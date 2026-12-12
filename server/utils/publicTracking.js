import crypto from "crypto";
import BookingModel from "../models/booking.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import UserModel from "../models/user.model.js";
import { getVietnamNowParts, normalizeVNPhone } from "./validation.js";

export const SHARE_CODE_REGEX = /^trk_[A-Za-z0-9_-]{8,32}$/;

const TRACKING_ORDER_SELECT =
    "_id status subTotal voucherDiscount total updatedAt items.name items.quantity items.status items.cookedAt items.servedAt";

const STAFF_LINK_WINDOW_MINUTES = 240;
const TRACKING_EARLY_WINDOW_MINUTES = 120;

export function generateShareCode() {
    return `trk_${crypto.randomBytes(12).toString("base64url")}`;
}

export function isValidShareCode(code) {
    return typeof code === "string" && SHARE_CODE_REGEX.test(code.trim());
}

function parseTimeToMinutes(timeStr = "00:00") {
    const [h, m] = String(timeStr || "00:00").split(":").map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/**
 * Builds MongoDB $or branches for bookings owned by an authenticated customer:
 * - Direct ownership: booking.userId === userId
 * - Guest/staff-created bookings (booking.userId === null) matching caller's normalized phone
 *   or verified email (never matches another user's owned booking or unverified email).
 */
export function buildCustomerBookingOwnerOr(userId, user = null) {
    const branches = [];
    if (userId) {
        branches.push({ userId });
    }
    // shortcut: UserModel has no SMS verification so guest phone match trusts user.mobile (matches selectMatchingBookingForTableOrder), tighten if SMS OTP is added
    const cleanPhone = normalizeVNPhone(user?.mobile || "");
    if (cleanPhone) {
        branches.push({ userId: null, phone: cleanPhone });
    }
    const cleanEmail = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
    if (user?.verify_email === true && cleanEmail) {
        branches.push({ userId: null, email: cleanEmail });
    }
    return branches;
}

/**
 * Resolves the owning customer userId for a TableOrder at payment finalization time.
 * - Keeps existing tableOrder.userId if already set.
 * - Otherwise, when linked to a booking:
 *   1. Uses booking.userId if present (e.g. staff POS order for a logged-in customer's booking).
 *   2. For guest/staff-created bookings (booking.userId === null):
 *      - Priority 1: Active USER account matching verified email.
 *      - Priority 2: Active USER account matching normalized phone, only when exactly 1 account matches.
 * Never falls back to staff.
 */
export async function resolveCustomerUserIdForTableOrder(tableOrder, session = null) {
    if (!tableOrder) return null;
    if (tableOrder.userId) return tableOrder.userId;
    if (!tableOrder.bookingId) return null;

    const bkQuery = BookingModel.findById(tableOrder.bookingId)
        .select("userId phone email");
    if (session) bkQuery.session(session);
    const booking = await bkQuery.lean();
    if (!booking) return null;

    if (booking.userId) {
        return booking.userId;
    }

    const activeUserBase = {
        role: "USER",
        status: "Active",
    };

    const cleanEmail = typeof booking.email === "string" ? booking.email.trim().toLowerCase() : "";
    if (cleanEmail) {
        const emailQuery = UserModel.findOne({
            ...activeUserBase,
            email: cleanEmail,
            verify_email: true,
        }).select("_id");
        if (session) emailQuery.session(session);
        const byEmail = await emailQuery.lean();
        if (byEmail?._id) return byEmail._id;
    }

    // shortcut: UserModel.mobile is not unique and has no SMS OTP; only bind when exactly 1 Active USER matches
    const cleanPhone = normalizeVNPhone(booking.phone || "");
    if (cleanPhone) {
        const phoneQuery = UserModel.find({
            ...activeUserBase,
            mobile: cleanPhone,
        })
            .select("_id")
            .limit(2);
        if (session) phoneQuery.session(session);
        const byPhone = await phoneQuery.lean();
        if (Array.isArray(byPhone) && byPhone.length === 1 && byPhone[0]?._id) {
            return byPhone[0]._id;
        }
    }

    return null;
}

/**
 * Pure matcher that selects the best unlinked confirmed booking for a TableOrder on the same table today.
 * Prevents cross-user booking hijacking while supporting both customer self-orders and staff POS orders.
 */
export function selectMatchingBookingForTableOrder(
    tableOrder,
    candidateBookings = [],
    { nowMinutesVN = getVietnamNowParts().nowMinutesVN, linkedBookingIds = new Set(), customerEmail = "" } = {}
) {
    if (!tableOrder || !Array.isArray(candidateBookings) || candidateBookings.length === 0) {
        return null;
    }

    const orderUserId = tableOrder.userId?._id
        ? String(tableOrder.userId._id)
        : tableOrder.userId
          ? String(tableOrder.userId)
          : "";
    const orderPhone = normalizeVNPhone(tableOrder.customerPhone || "");
    const cleanCustomerEmail = typeof customerEmail === "string" ? customerEmail.trim().toLowerCase() : "";

    const available = candidateBookings
        .filter((cand) => cand && cand.status === "confirmed" && !linkedBookingIds.has(String(cand._id)))
        .map((cand) => ({
            cand,
            timeDiff: Math.abs(nowMinutesVN - parseTimeToMinutes(cand.bookingTime)),
        }))
        .sort((a, b) => a.timeDiff - b.timeDiff);

    for (const { cand, timeDiff } of available) {
        const candUserId = cand.userId?._id
            ? String(cand.userId._id)
            : cand.userId
              ? String(cand.userId)
              : "";
        const candPhone = normalizeVNPhone(cand.phone || "");
        const candEmail = typeof cand.email === "string" ? cand.email.trim().toLowerCase() : "";

        const sameUser = Boolean(orderUserId && candUserId && orderUserId === candUserId);
        const samePhone = Boolean(orderPhone && candPhone && orderPhone === candPhone);
        const sameEmail = Boolean(cleanCustomerEmail && candEmail && cleanCustomerEmail === candEmail);

        if (orderUserId) {
            if (candUserId) {
                if (sameUser) return { booking: cand, matchType: "user" };
                continue;
            }
            // Guest or staff-created booking (cand.userId === null): require phone or verified email match
            if (samePhone || sameEmail) {
                return { booking: cand, matchType: samePhone ? "phone" : "email" };
            }
            continue;
        }

        // Staff POS order (tableOrder.userId === null): match by phone or nearest slot within window
        if (samePhone) {
            return { booking: cand, matchType: "phone" };
        }
        if (timeDiff <= STAFF_LINK_WINDOW_MINUTES) {
            return { booking: cand, matchType: "slot" };
        }
    }

    return null;
}

/**
 * Read-only matcher for public `/track/:code` live dish progress display (strictly PII-free).
 * Handles guest bookings (`userId: null`), group-dining orders placed by another table guest,
 * and guests seated outside the strict deposit-deduction window, while preventing collisions
 * when multiple confirmed bookings share the same table on the same day.
 */
export function selectTrackingBookingForTableOrder(
    tableOrder,
    candidateBookings = [],
    { nowMinutesVN = getVietnamNowParts().nowMinutesVN, linkedBookingIds = new Set(), customerEmail = "" } = {}
) {
    const strictMatch = selectMatchingBookingForTableOrder(tableOrder, candidateBookings, {
        nowMinutesVN,
        linkedBookingIds,
        customerEmail,
    });
    if (strictMatch?.booking) {
        return { ...strictMatch, isOwnershipMatch: strictMatch.matchType !== "slot" };
    }

    if (!tableOrder || !Array.isArray(candidateBookings) || candidateBookings.length === 0) {
        return null;
    }

    const refMinutesVN = tableOrder.createdAt
        ? getVietnamNowParts(new Date(tableOrder.createdAt)).nowMinutesVN
        : nowMinutesVN;

    const available = candidateBookings
        .filter((cand) => cand && cand.status === "confirmed" && !linkedBookingIds.has(String(cand._id)))
        .map((cand) => {
            const delta = refMinutesVN - parseTimeToMinutes(cand.bookingTime);
            return {
                cand,
                delta,
                timeDiff: Math.abs(delta),
            };
        })
        // Exclude future slots more than 2 hours ahead so a morning walk-in never matches an evening booking
        .filter((entry) => entry.delta >= -TRACKING_EARLY_WINDOW_MINUTES)
        .sort((a, b) => a.timeDiff - b.timeDiff);

    if (available.length === 0) return null;

    // Single qualifying unlinked confirmed booking on this table today -> unambiguously maps to the table session
    if (available.length === 1) {
        return { booking: available[0].cand, matchType: "table_today", isOwnershipMatch: false };
    }

    // Multiple qualifying bookings on this table today -> match only the closest within the active slot window
    if (available[0].timeDiff <= STAFF_LINK_WINDOW_MINUTES) {
        return { booking: available[0].cand, matchType: "table_slot", isOwnershipMatch: false };
    }

    return null;
}

/**
 * STRICT WHITELIST projection for public /track/:code responses & Socket.IO broadcasts.
 * NEVER exposes phone, email, full customerName, cancelTokenHash, paymentIntentId,
 * refundId, userId, cancelledByUserId, or free-text specialRequests.
 */
export function sanitizePublicTrackingPayload(booking, activeTableOrder = null) {
    if (!booking) return null;

    const rawId = String(booking._id || "");
    const bookingRefMasked = rawId ? `RSH-${rawId.slice(-6).toUpperCase()}` : "RSH-BOOKING";
    const tableObj =
        booking.tableId &&
        typeof booking.tableId === "object" &&
        Object.prototype.hasOwnProperty.call(booking.tableId, "tableNumber")
            ? booking.tableId
            : null;

    const computedOrderTotal = activeTableOrder
        ? activeTableOrder.totalAmount !== undefined
            ? Number(activeTableOrder.totalAmount) || 0
            : Math.max(
                  0,
                  Number(activeTableOrder.subTotal || 0) - Number(activeTableOrder.voucherDiscount || 0)
              ) || Math.max(0, Number(activeTableOrder.total || 0))
        : 0;

    const sanitizedOrder = activeTableOrder
        ? {
              orderCode:
                  activeTableOrder.orderCode ||
                  (activeTableOrder._id
                      ? `ORD-${String(activeTableOrder._id).slice(-6).toUpperCase()}`
                      : ""),
              status: activeTableOrder.status,
              totalAmount: Math.max(0, computedOrderTotal),
              updatedAt: activeTableOrder.updatedAt || null,
              items: Array.isArray(activeTableOrder.items)
                  ? activeTableOrder.items.map((it) => ({
                        name: it.name || "",
                        quantity: Number(it.quantity || 1),
                        status: it.status || "pending",
                        cookedAt: it.cookedAt || null,
                        servedAt: it.servedAt || null,
                    }))
                  : [],
          }
        : null;

    const effectiveStatus =
        booking.status === "confirmed" && activeTableOrder?.status === "paid"
            ? "completed"
            : booking.status || "pending";

    return {
        shareCode: booking.shareCode || null,
        bookingRef: bookingRefMasked,
        status: effectiveStatus,
        bookingDate: booking.bookingDate || null,
        bookingTime: booking.bookingTime || "",
        numberOfGuests: Number(booking.numberOfGuests || 0),
        table: tableObj
            ? {
                  tableNumber: tableObj.tableNumber || "",
                  capacity: Number(tableObj.capacity || 0),
                  location: tableObj.location || "",
              }
            : null,
        depositAmount: Number(booking.depositAmount || 0),
        depositPaid: Boolean(booking.depositPaid),
        depositRefunded: Boolean(booking.depositRefunded),
        refundStatus: booking.refundStatus || "none",
        updatedAt: booking.updatedAt || booking.createdAt || null,
        activeTableOrder: sanitizedOrder,
    };
}

export async function loadActiveTableOrderForBooking(bookingOrId) {
    const bookingId =
        bookingOrId && typeof bookingOrId === "object" && bookingOrId._id
            ? bookingOrId._id
            : bookingOrId;
    if (!bookingId) return null;

    const directOrder = await TableOrderModel.findOne({
        bookingId,
        status: { $in: ["active", "ending", "paid"] },
    })
        .select(TRACKING_ORDER_SELECT)
        .sort({ createdAt: -1 })
        .lean();

    if (directOrder) return directOrder;

    // Fallback for unlinked active/ending/paid orders on today's confirmed booking table
    const bookingDoc = await BookingModel.findById(bookingId)
        .select("_id status tableId bookingDate bookingTime userId phone email createdAt")
        .populate("tableId", "tableNumber")
        .lean();

    if (!bookingDoc || bookingDoc.status !== "confirmed" || !bookingDoc.tableId || !bookingDoc.bookingDate) {
        return null;
    }

    const { todayStr, nowMinutesVN } = getVietnamNowParts();
    const bookingDateStr = getVietnamNowParts(new Date(bookingDoc.bookingDate)).todayStr;
    if (bookingDateStr !== todayStr) return null;

    const tableIdVal = bookingDoc.tableId?._id || bookingDoc.tableId;
    const tableNumVal =
        typeof bookingDoc.tableId === "object" && bookingDoc.tableId?.tableNumber
            ? String(bookingDoc.tableId.tableNumber).trim().toUpperCase()
            : "";

    const startOfDay = new Date(`${todayStr}T00:00:00.000+07:00`);
    const endOfDay = new Date(`${todayStr}T23:59:59.999+07:00`);
    const tableFilter = [
        { tableId: tableIdVal },
        ...(tableNumVal ? [{ tableNumber: tableNumVal }] : []),
    ];

    let candidateOrder = await TableOrderModel.findOne({
        bookingId: null,
        status: { $in: ["active", "ending"] },
        $or: tableFilter,
    })
        .select(`${TRACKING_ORDER_SELECT} userId customerPhone createdAt`)
        .sort({ createdAt: -1 })
        .lean();

    if (!candidateOrder) {
        const minOrderDate = bookingDoc.createdAt && new Date(bookingDoc.createdAt) > startOfDay
            ? new Date(bookingDoc.createdAt)
            : startOfDay;
        candidateOrder = await TableOrderModel.findOne({
            bookingId: null,
            status: "paid",
            createdAt: { $gte: minOrderDate, $lte: endOfDay },
            $or: tableFilter,
        })
            .select(`${TRACKING_ORDER_SELECT} userId customerPhone createdAt`)
            .sort({ createdAt: -1 })
            .lean();
    }

    if (!candidateOrder) return null;

    const sameDayConfirmed = await BookingModel.find({
        tableId: tableIdVal,
        bookingDate: { $gte: startOfDay, $lte: endOfDay },
        status: "confirmed",
    })
        .select("_id status bookingTime userId phone email")
        .lean();

    const linkedOrders = await TableOrderModel.find({
        bookingId: { $in: sameDayConfirmed.map((b) => b._id) },
        status: { $ne: "cancelled" },
    })
        .select("bookingId")
        .lean();
    const linkedIds = new Set(linkedOrders.map((o) => String(o.bookingId)));

    const matched = selectTrackingBookingForTableOrder(candidateOrder, sameDayConfirmed, {
        nowMinutesVN,
        linkedBookingIds: linkedIds,
    });

    if (matched && String(matched.booking._id) === String(bookingDoc._id)) {
        return candidateOrder;
    }

    return null;
}

/**
 * Marks the linked (or matching same-day confirmed) booking as `completed` when a TableOrder is paid.
 * Runs AFTER payment totals & OrderModel records are finalized so it never alters billed deposit amounts.
 */
export async function completeMatchingBookingForPaidTableOrder(paidOrder, session = null) {
    if (!paidOrder) return null;

    const afterVoucher = Math.max(
        0,
        (Number(paidOrder.subTotal) || 0) - (Number(paidOrder.voucherDiscount) || 0)
    );
    const depositSurplus = Math.max(0, (Number(paidOrder.depositAmount) || 0) - afterVoucher);
    const completionSet = {
        status: "completed",
        ...(depositSurplus > 0
            ? {
                  depositRefundAmount: depositSurplus,
                  refundId: `COUNTER-CHANGE-${String(paidOrder._id || "").slice(-6).toUpperCase()}`,
              }
            : {}),
    };

    if (paidOrder.bookingId) {
        const q = BookingModel.findOneAndUpdate(
            { _id: paidOrder.bookingId, status: "confirmed" },
            { $set: completionSet },
            { ...(session ? { session } : {}), new: true }
        ).populate("tableId", "tableNumber capacity location");
        return q;
    }

    if (!paidOrder.tableId) return null;

    const { todayStr, nowMinutesVN } = getVietnamNowParts();
    const startOfDay = new Date(`${todayStr}T00:00:00.000+07:00`);
    const endOfDay = new Date(`${todayStr}T23:59:59.999+07:00`);

    const candQuery = BookingModel.find({
        tableId: paidOrder.tableId,
        bookingDate: { $gte: startOfDay, $lte: endOfDay },
        status: "confirmed",
    });
    if (session) candQuery.session(session);
    const sameDayConfirmed = await candQuery.lean();
    if (sameDayConfirmed.length === 0) return null;

    const linkedQuery = TableOrderModel.find({
        bookingId: { $in: sameDayConfirmed.map((b) => b._id) },
        _id: { $ne: paidOrder._id },
        status: { $ne: "cancelled" },
    }).select("bookingId");
    if (session) linkedQuery.session(session);
    const linkedOrders = await linkedQuery.lean();
    const linkedIds = new Set(linkedOrders.map((o) => String(o.bookingId)));

    const matched = selectTrackingBookingForTableOrder(paidOrder, sameDayConfirmed, {
        nowMinutesVN,
        linkedBookingIds: linkedIds,
    });
    if (!matched?.booking?._id) return null;

    const completedBooking = await BookingModel.findOneAndUpdate(
        { _id: matched.booking._id, status: "confirmed" },
        { $set: completionSet },
        { ...(session ? { session } : {}), new: true }
    ).populate("tableId", "tableNumber capacity location");

    if (!completedBooking) return null;

    await TableOrderModel.updateOne(
        { _id: paidOrder._id, bookingId: null },
        { $set: { bookingId: completedBooking._id } },
        session ? { session } : undefined
    );
    paidOrder.bookingId = completedBooking._id;

    return completedBooking;
}

/**
 * Finds the confirmed today booking corresponding to a TableOrder so Socket.IO
 * can push real-time dish progress to `/track/:code`.
 */
export async function findMatchingBookingForTableOrder(tableOrder) {
    if (!tableOrder) return null;

    if (tableOrder.bookingId) {
        const booking = await BookingModel.findById(tableOrder.bookingId)
            .populate("tableId", "tableNumber capacity location")
            .lean();
        return booking ? { booking, isOwnershipMatch: true } : null;
    }

    if (!tableOrder.tableId) return null;

    const { todayStr, nowMinutesVN } = getVietnamNowParts();
    const startOfDay = new Date(`${todayStr}T00:00:00.000+07:00`);
    const endOfDay = new Date(`${todayStr}T23:59:59.999+07:00`);

    const sameDayConfirmed = await BookingModel.find({
        tableId: tableOrder.tableId,
        bookingDate: { $gte: startOfDay, $lte: endOfDay },
        status: "confirmed",
    })
        .populate("tableId", "tableNumber capacity location")
        .lean();

    if (sameDayConfirmed.length === 0) return null;

    const linkedOrders = await TableOrderModel.find({
        bookingId: { $in: sameDayConfirmed.map((b) => b._id) },
        _id: { $ne: tableOrder._id },
        status: { $ne: "cancelled" },
    })
        .select("bookingId")
        .lean();
    const linkedIds = new Set(linkedOrders.map((o) => String(o.bookingId)));

    const matched = selectTrackingBookingForTableOrder(tableOrder, sameDayConfirmed, {
        nowMinutesVN,
        linkedBookingIds: linkedIds,
    });

    return matched?.booking
        ? { booking: matched.booking, isOwnershipMatch: Boolean(matched.isOwnershipMatch) }
        : null;
}
