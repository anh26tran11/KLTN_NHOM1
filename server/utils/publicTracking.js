import crypto from "crypto";
import TableOrderModel from "../models/tableOrder.model.js";

export const SHARE_CODE_REGEX = /^trk_[A-Za-z0-9_-]{8,32}$/;

export function generateShareCode() {
    return `trk_${crypto.randomBytes(12).toString("base64url")}`;
}

export function isValidShareCode(code) {
    return typeof code === "string" && SHARE_CODE_REGEX.test(code.trim());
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
    const tableObj = booking.tableId && typeof booking.tableId === "object" ? booking.tableId : null;

    const sanitizedOrder = activeTableOrder
        ? {
              status: activeTableOrder.status,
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

    return {
        shareCode: booking.shareCode || null,
        bookingRef: bookingRefMasked,
        status: booking.status || "pending",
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
        updatedAt: booking.updatedAt || booking.createdAt || null,
        activeTableOrder: sanitizedOrder,
    };
}

export async function loadActiveTableOrderForBooking(bookingId) {
    if (!bookingId) return null;
    return TableOrderModel.findOne({
        bookingId,
        status: { $in: ["active", "ending", "paid"] },
    })
        .select("status updatedAt items.name items.quantity items.status items.cookedAt items.servedAt")
        .sort({ createdAt: -1 })
        .lean();
}
