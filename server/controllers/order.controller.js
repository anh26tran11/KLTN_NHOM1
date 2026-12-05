import mongoose from "mongoose";
import sepayConfig, { generateVietQR } from "../config/sepay.js";
import OrderModel from "../models/order.model.js";
import UserModel from "../models/user.model.js";
import ProductModel from "../models/product.model.js";
import CartProductModel from "./../models/cartProduct.model.js";
import VoucherModel from "../models/voucher.model.js";
import BookingModel from "../models/booking.model.js";
import TableModel from "../models/table.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import PaymentWebhookLogModel from "../models/paymentWebhookLog.model.js";
import NotificationModel from "../models/notification.model.js";
import {
    updateProductStock,
    restoreProductStock,
    awardOrderPoints,
} from "../utils/productStockUpdater.js";
import sendEmail from "../config/sendEmail.js";
import bookingEmailTemplate from "../utils/bookingEmailTemplate.js";
import bookingWithPreOrderEmailTemplate from "../utils/bookingWithPreOrderEmailTemplate.js";
import orderEmailTemplate from "../utils/orderEmailTemplate.js";
import {
    emitOrderPaid,
    emitNotification,
    emitTableOrderUpdated,
    emitBookingDepositPaid,
    emitBookingUpdated,
} from "../socket/appSocket.js";
import {
    generateStrongCode,
    safeEqual,
    hashToken,
    extractBearerToken,
    verifyAccessTokenUser,
    isValidObjectIdStr,
    parseStrictInt,
    parsePagination,
    parseVNDate,
    handleControllerError,
} from "../utils/validation.js";

const escapeRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const STAFF_ROLES = ["MANAGER", "WAITER", "CASHIER"];
const ALLOWED_ORDER_TYPES = ["dine_in", "pre_order"];
const ALLOWED_PAYMENT_STATUSES = ["Chờ thanh toán", "Đã thanh toán", "Đã hủy", "Hoàn tiền"];
const UNPAID_PAYMENT_STATUSES = ["Chờ thanh toán", "Đang chờ thanh toán", "pending", ""];
const VALID_VOUCHER_TYPES = ["percentage", "fixed"];
const STRICT_PAYMENT_CODE_REGEX = /^RSH[A-Z0-9]{4,29}$/;
const CANCEL_SESSION_ID_REGEX = /^RSH[A-Z0-9_-]{4,40}$/i;
const PUBLIC_PAYMENT_ID_REGEX = /^[A-Za-z0-9_-]{4,64}$/;
const MAX_CHECKOUT_ITEMS = 100;
const MAX_ITEM_QTY = 999;
const MAX_NOTES_LEN = 500;
const DEFAULT_UNPAGINATED_LIMIT = 200;

const VOUCHER_USAGE_FILTER = {
    $or: [
        { usageLimit: null },
        { usageLimit: -1 },
        { $expr: { $gt: ["$usageLimit", "$usageCount"] } },
    ],
};

function createDomainError(statusCode, message) {
    const err = new Error(message);
    err.statusCode = statusCode;
    err.publicMessage = message;
    return err;
}

function createManualReviewError(message) {
    const err = new Error(message);
    err.isManualReview = true;
    return err;
}

function isDuplicateKeyError(error) {
    return (
        error?.code === 11000 ||
        (Array.isArray(error?.writeErrors) && error.writeErrors.some((e) => e?.code === 11000))
    );
}

/**
 * Allocates an integer VND discount strictly across eligible items so that
 * sum(discounts) === clampedTotalDiscount and sum(itemSubTotal - discount) === finalTotal exactly.
 */
function allocateDiscountAcrossItems(items, totalDiscount) {
    const eligibleIndices = [];
    let eligibleSubTotal = 0;
    for (let i = 0; i < items.length; i++) {
        if (items[i].isEligible) {
            eligibleIndices.push(i);
            eligibleSubTotal += Math.max(0, Math.round(Number(items[i].itemSubTotal) || 0));
        }
    }

    const clampedDiscount = Math.max(0, Math.min(Math.round(Number(totalDiscount) || 0), eligibleSubTotal));
    const discounts = new Array(items.length).fill(0);
    if (clampedDiscount <= 0 || eligibleIndices.length === 0 || eligibleSubTotal <= 0) {
        return discounts;
    }

    let remaining = clampedDiscount;
    for (let k = 0; k < eligibleIndices.length; k++) {
        const idx = eligibleIndices[k];
        const sub = Math.max(0, Math.round(Number(items[idx].itemSubTotal) || 0));
        let share = k === eligibleIndices.length - 1
            ? remaining
            : Math.floor((sub * clampedDiscount) / eligibleSubTotal);
        share = Math.max(0, Math.min(share, remaining, sub));
        discounts[idx] = share;
        remaining -= share;
    }

    if (remaining > 0) {
        for (let k = eligibleIndices.length - 1; k >= 0 && remaining > 0; k--) {
            const idx = eligibleIndices[k];
            const sub = Math.max(0, Math.round(Number(items[idx].itemSubTotal) || 0));
            const headroom = sub - discounts[idx];
            if (headroom > 0) {
                const add = Math.min(headroom, remaining);
                discounts[idx] += add;
                remaining -= add;
            }
        }
    }

    return discounts;
}

function collectDistinctVoucherClaims(orders) {
    const claims = new Map();
    for (const o of orders) {
        const uid = o?.userId ? o.userId.toString() : "";
        for (const rawCode of [o?.voucherCode, o?.freeShippingVoucherCode]) {
            if (typeof rawCode === "string" && rawCode.trim()) {
                const code = rawCode.toUpperCase().trim();
                const key = `${code}::${uid}`;
                if (!claims.has(key)) {
                    claims.set(key, { voucherCode: code, userId: o.userId || null });
                }
            }
        }
    }
    return [...claims.values()];
}

async function claimVoucherAtomically({ voucherId, voucherCode, userId, session, now = new Date() }) {
    const idFilter = voucherId
        ? { _id: voucherId }
        : { code: String(voucherCode).toUpperCase().trim() };
    const filter = {
        ...idFilter,
        isActive: true,
        endDate: { $gte: now },
        ...(userId ? { usersUsed: { $ne: userId } } : {}),
        ...VOUCHER_USAGE_FILTER,
    };
    const update = {
        $inc: { usageCount: 1 },
        ...(userId ? { $addToSet: { usersUsed: userId } } : {}),
    };
    return VoucherModel.findOneAndUpdate(filter, update, { session, new: true });
}

function isOrderPaid(order) {
    return Boolean(order?.isPaid || ["Đã thanh toán", "paid", "PAID"].includes(order?.payment_status));
}

function isOrderCancelled(order) {
    return Boolean(
        order?.status === "cancelled" ||
        order?.payment_status === "Đã hủy" ||
        order?.payment_status === "Hoàn tiền"
    );
}

export const pricewithDiscount = (price, dis = 0) => {
    const discount = Number(dis) || 0;
    if (discount <= 0) return Number(price) || 0;
    const discountAmount = Math.ceil((Number(price) * discount) / 100);
    return Number(price) - Number(discountAmount);
};

/**
 * Validate and resolve selectedOptions strictly against the authoritative ProductModel.options.
 * Never trusts client-supplied priceModifier and rejects negative or unknown options.
 */
export function resolveVerifiedOptions(dbProduct, rawSelectedOptions) {
    if (rawSelectedOptions === undefined || rawSelectedOptions === null) {
        return { valid: true, selectedOptions: [], optionsPrice: 0 };
    }
    if (!Array.isArray(rawSelectedOptions)) {
        return { valid: false, message: "Định dạng tùy chọn món ăn không hợp lệ" };
    }
    if (rawSelectedOptions.length === 0) {
        return { valid: true, selectedOptions: [], optionsPrice: 0 };
    }

    const productOptions = Array.isArray(dbProduct?.options) ? dbProduct.options : [];
    const verifiedOptions = [];
    const seenRadioGroups = new Set();
    const seenChoices = new Set();
    let optionsPrice = 0;

    for (const rawOpt of rawSelectedOptions) {
        if (!rawOpt || typeof rawOpt !== "object" || Array.isArray(rawOpt)) {
            return { valid: false, message: `Tùy chọn không hợp lệ cho món "${dbProduct?.name || ""}"` };
        }
        if (rawOpt.priceModifier !== undefined && rawOpt.priceModifier !== null) {
            const mod = Number(rawOpt.priceModifier);
            if (
                typeof rawOpt.priceModifier === "boolean" ||
                typeof rawOpt.priceModifier === "object" ||
                !Number.isFinite(mod) ||
                mod < 0
            ) {
                return { valid: false, message: `Giá tùy chọn không hợp lệ cho món "${dbProduct?.name || ""}"` };
            }
        }

        const rawOptName = rawOpt.optionName ?? rawOpt.name;
        const rawChoiceName = rawOpt.choiceName ?? rawOpt.choice;
        if (typeof rawOptName !== "string" || typeof rawChoiceName !== "string") {
            return { valid: false, message: `Tên tùy chọn không hợp lệ cho món "${dbProduct?.name || ""}"` };
        }
        const optName = rawOptName.trim();
        const choiceName = rawChoiceName.trim();
        if (!optName || !choiceName) {
            return { valid: false, message: `Thiếu tên tùy chọn cho món "${dbProduct?.name || ""}"` };
        }

        const matchedGroup = productOptions.find(
            (g) => String(g?.name || "").trim().toLowerCase() === optName.toLowerCase()
        );
        if (!matchedGroup) {
            return { valid: false, message: `Tùy chọn "${optName}" không tồn tại cho món "${dbProduct?.name || ""}"` };
        }

        const matchedChoice = (matchedGroup.choices || []).find(
            (c) => String(c?.name || "").trim().toLowerCase() === choiceName.toLowerCase()
        );
        if (!matchedChoice) {
            return { valid: false, message: `Lựa chọn "${choiceName}" không hợp lệ cho "${matchedGroup.name}"` };
        }

        const groupKey = matchedGroup.name.toLowerCase();
        const choiceKey = `${groupKey}::${matchedChoice.name.toLowerCase()}`;
        if (matchedGroup.type === "radio") {
            if (seenRadioGroups.has(groupKey)) continue;
            seenRadioGroups.add(groupKey);
        } else {
            if (seenChoices.has(choiceKey)) continue;
            seenChoices.add(choiceKey);
        }

        const dbPriceModifier = Math.max(0, Number(matchedChoice.priceModifier) || 0);
        optionsPrice += dbPriceModifier;
        verifiedOptions.push({
            optionName: matchedGroup.name,
            choiceName: matchedChoice.name,
            priceModifier: dbPriceModifier,
        });
    }

    return { valid: true, selectedOptions: verifiedOptions, optionsPrice };
}

export async function getUniquePaymentCode() {
    const maxAttempts = 20;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const code = generateStrongCode("RSH", 10);
        const [orderExists, bookingExists, tableOrderExists] = await Promise.all([
            OrderModel.exists({ paymentId: code }),
            BookingModel.exists({ paymentIntentId: code }),
            TableOrderModel.exists({ paymentId: code }),
        ]);
        if (!orderExists && !bookingExists && !tableOrderExists) {
            return code;
        }
    }
    throw new Error("Không thể tạo mã thanh toán duy nhất sau nhiều lần thử");
}

export async function assignSepayCodeController(request, response) {
    const { orderIds, tableOrderId, paymentCode } = request.body || {};

    if (typeof paymentCode !== "string") {
        return response.status(400).json({
            message: "Mã thanh toán SePay phải là chuỗi ký tự",
            error: true,
            success: false,
        });
    }
    const trimmedCode = paymentCode.trim().toUpperCase();
    if (trimmedCode.length < 6 || trimmedCode.length > 32) {
        return response.status(400).json({
            message: "Mã thanh toán SePay phải có độ dài từ 6 đến 32 ký tự",
            error: true,
            success: false,
        });
    }
    const finalCode = trimmedCode.startsWith("RSH") ? trimmedCode : `RSH${trimmedCode}`;
    if (!STRICT_PAYMENT_CODE_REGEX.test(finalCode)) {
        return response.status(400).json({
            message: "Mã thanh toán SePay không hợp lệ (chỉ gồm chữ cái và số, định dạng RSH + 4..29 ký tự)",
            error: true,
            success: false,
        });
    }

    if (orderIds !== undefined && orderIds !== null && !Array.isArray(orderIds)) {
        return response.status(400).json({
            message: "orderIds phải là một mảng",
            error: true,
            success: false,
        });
    }

    const hasOrders = Array.isArray(orderIds) && orderIds.length > 0;
    const hasTableOrder = tableOrderId !== undefined && tableOrderId !== null && tableOrderId !== "";

    if (hasOrders && hasTableOrder) {
        return response.status(400).json({
            message: "Chỉ được truyền orderIds hoặc tableOrderId, không truyền cả hai cùng lúc",
            error: true,
            success: false,
        });
    }
    if (!hasOrders && !hasTableOrder) {
        return response.status(400).json({
            message: "Thiếu danh sách orderIds hoặc tableOrderId",
            error: true,
            success: false,
        });
    }

    let uniqueOrderIds = [];
    if (hasOrders) {
        if (orderIds.length > MAX_CHECKOUT_ITEMS) {
            return response.status(400).json({
                message: `Danh sách orderIds tối đa ${MAX_CHECKOUT_ITEMS} phần tử`,
                error: true,
                success: false,
            });
        }
        if (orderIds.some((id) => !isValidObjectIdStr(id))) {
            return response.status(400).json({
                message: "Danh sách orderIds chứa mã không hợp lệ",
                error: true,
                success: false,
            });
        }
        uniqueOrderIds = [...new Set(orderIds)];
    }

    if (hasTableOrder && !isValidObjectIdStr(tableOrderId)) {
        return response.status(400).json({
            message: "tableOrderId không hợp lệ",
            error: true,
            success: false,
        });
    }

    const isStaff = STAFF_ROLES.includes(request.user?.role);
    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        // Authorize ownership and verify target state BEFORE conflict check (prevents 409 enumeration oracle)
        if (hasOrders) {
            const targetOrders = await OrderModel.find({
                _id: { $in: uniqueOrderIds },
                is_deleted: { $ne: true },
            }).session(session);

            if (!isStaff && targetOrders.some((o) => !o.userId || o.userId.toString() !== String(request.userId))) {
                await session.abortTransaction();
                return response.status(403).json({
                    message: "Bạn không có quyền gán mã thanh toán cho đơn hàng này",
                    error: true,
                    success: false,
                });
            }

            if (targetOrders.length === 0 || targetOrders.length !== uniqueOrderIds.length) {
                await session.abortTransaction();
                return response.status(404).json({
                    message: "Không tìm thấy một hoặc nhiều đơn hàng",
                    error: true,
                    success: false,
                });
            }

            if (targetOrders.some((o) => isOrderPaid(o) || isOrderCancelled(o))) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Không thể gán mã thanh toán cho đơn hàng đã thanh toán hoặc đã hủy",
                    error: true,
                    success: false,
                });
            }

            // C2: forbid splitting or regrouping sibling orders across different paymentId groups
            const distinctPaymentIds = new Set(targetOrders.map((o) => (o.paymentId || "").trim()));
            if (distinctPaymentIds.size !== 1) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Không được tách hoặc gộp lẻ các món từ phiên thanh toán khác nhau",
                    error: true,
                    success: false,
                });
            }

            const existingPaymentId = [...distinctPaymentIds][0];
            if (!existingPaymentId) {
                if (targetOrders.length > 1) {
                    await session.abortTransaction();
                    return response.status(400).json({
                        message: "Không được tách hoặc gộp lẻ các món từ phiên thanh toán khác nhau",
                        error: true,
                        success: false,
                    });
                }
            } else {
                const totalSiblingCount = await OrderModel.countDocuments({
                    paymentId: existingPaymentId,
                    is_deleted: { $ne: true },
                    isPaid: { $ne: true },
                    status: { $ne: "cancelled" },
                    payment_status: { $nin: ["Đã thanh toán", "paid", "PAID", "Đã hủy", "Hoàn tiền"] },
                }).session(session);

                if (totalSiblingCount !== targetOrders.length) {
                    await session.abortTransaction();
                    return response.status(400).json({
                        message: "Không được tách hoặc gộp lẻ các món từ phiên thanh toán khác nhau",
                        error: true,
                        success: false,
                    });
                }
            }
        } else {
            const targetTableOrder = await TableOrderModel.findById(tableOrderId).session(session);
            if (!targetTableOrder) {
                await session.abortTransaction();
                return response.status(404).json({
                    message: "Không tìm thấy đơn tại bàn",
                    error: true,
                    success: false,
                });
            }
            if (!isStaff && (!targetTableOrder.userId || targetTableOrder.userId.toString() !== String(request.userId))) {
                await session.abortTransaction();
                return response.status(403).json({
                    message: "Bạn không có quyền cập nhật mã thanh toán cho bàn này",
                    error: true,
                    success: false,
                });
            }
            if (!["active", "ending"].includes(targetTableOrder.status)) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Không thể gán mã thanh toán cho đơn bàn đã thanh toán hoặc đã hủy",
                    error: true,
                    success: false,
                });
            }
        }

        // Prevent hijacking another order/booking/tableOrder's payment code inside transaction
        const [conflictOrder, conflictBooking, conflictTableOrder] = await Promise.all([
            OrderModel.findOne({
                paymentId: finalCode,
                ...(hasOrders ? { _id: { $nin: uniqueOrderIds } } : {}),
            }).select("_id").session(session),
            BookingModel.findOne({ paymentIntentId: finalCode }).select("_id").session(session),
            TableOrderModel.findOne({
                paymentId: finalCode,
                ...(hasTableOrder ? { _id: { $ne: tableOrderId } } : {}),
            }).select("_id").session(session),
        ]);

        if (conflictOrder || conflictBooking || conflictTableOrder) {
            await session.abortTransaction();
            return response.status(409).json({
                message: "Mã thanh toán này đã được gắn cho đơn khác",
                error: true,
                success: false,
            });
        }

        if (hasOrders) {
            const updateResult = await OrderModel.updateMany(
                {
                    _id: { $in: uniqueOrderIds },
                    is_deleted: { $ne: true },
                    isPaid: { $ne: true },
                    status: { $ne: "cancelled" },
                    payment_status: { $nin: ["Đã thanh toán", "paid", "PAID", "Đã hủy", "Hoàn tiền"] },
                    ...(isStaff ? {} : { userId: request.userId }),
                },
                { $set: { paymentId: finalCode } },
                { session }
            );
            if (updateResult.matchedCount === 0) {
                await session.abortTransaction();
                return response.status(404).json({
                    message: "Không tìm thấy đơn hàng hợp lệ để cập nhật",
                    error: true,
                    success: false,
                });
            }
            if (updateResult.matchedCount !== uniqueOrderIds.length) {
                await session.abortTransaction();
                return response.status(409).json({
                    message: "Trạng thái đơn hàng đã thay đổi, vui lòng thử lại",
                    error: true,
                    success: false,
                });
            }
        } else {
            const updatedTableOrder = await TableOrderModel.findOneAndUpdate(
                {
                    _id: tableOrderId,
                    status: { $in: ["active", "ending"] },
                    ...(isStaff ? {} : { userId: request.userId }),
                },
                { $set: { paymentId: finalCode } },
                { session, new: true }
            );
            if (!updatedTableOrder) {
                await session.abortTransaction();
                return response.status(404).json({
                    message: "Không tìm thấy đơn tại bàn hợp lệ để cập nhật",
                    error: true,
                    success: false,
                });
            }
        }

        await session.commitTransaction();

        return response.status(200).json({
            message: "Đã gán mã SePay thành công",
            success: true,
            error: false,
            paymentCode: finalCode,
        });
    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }
        return handleControllerError(response, error, "Lỗi khi gán mã thanh toán SePay");
    } finally {
        await session.endSession();
    }
}

export async function cleanupCancelledPaymentController(request, response) {
    try {
        const { sessionId, cancelToken } = request.body || {};
        if (typeof sessionId !== "string" || !CANCEL_SESSION_ID_REGEX.test(sessionId.trim())) {
            return response.status(400).json({
                message: "Mã phiên thanh toán không hợp lệ",
                error: true,
                success: false,
            });
        }

        const cleanSessionId = sessionId.trim().toUpperCase();
        const userId = request.userId;
        const isStaff = STAFF_ROLES.includes(request.user?.role);

        // 1. Clean up unpaid temporary checkout orders strictly scoped to owner (unless staff)
        await OrderModel.deleteMany({
            paymentId: cleanSessionId,
            ...(isStaff ? {} : { userId }),
            isTemporary: true,
            isPaid: { $ne: true },
            payment_status: { $ne: "Đã thanh toán" },
        });

        // 2. Atomically cancel pending unpaid booking (no blanket !booking.userId bypass!)
        let ownerFilter = {};
        if (!isStaff) {
            const candidate = await BookingModel.findOne({
                paymentIntentId: cleanSessionId,
                depositPaid: false,
                status: "pending",
            })
                .select("_id userId +cancelTokenHash")
                .lean();

            if (candidate) {
                if (candidate.userId) {
                    if (candidate.userId.toString() !== String(userId)) {
                        return response.status(403).json({
                            message: "Bạn không có quyền hủy phiên thanh toán đặt bàn này",
                            error: true,
                            success: false,
                        });
                    }
                    ownerFilter = { userId };
                } else {
                    const hasValidCancelToken =
                        typeof cancelToken === "string" &&
                        cancelToken.trim().length > 0 &&
                        typeof candidate.cancelTokenHash === "string" &&
                        candidate.cancelTokenHash.length > 0 &&
                        safeEqual(candidate.cancelTokenHash, hashToken(cancelToken.trim()));
                    if (!hasValidCancelToken) {
                        return response.status(403).json({
                            message: "Bạn không có quyền hủy đặt bàn này",
                            error: true,
                            success: false,
                        });
                    }
                    ownerFilter = { userId: null, cancelTokenHash: candidate.cancelTokenHash };
                }
            } else {
                ownerFilter = { userId };
            }
        }

        const cancelledBooking = await BookingModel.findOneAndUpdate(
            {
                paymentIntentId: cleanSessionId,
                depositPaid: false,
                status: "pending",
                ...ownerFilter,
            },
            {
                $set: {
                    status: "cancelled",
                    cancelledAt: new Date(),
                    cancelledBy: isStaff ? "staff" : "customer",
                    cancelledByUserId: userId || null,
                    cancellationReason: "Khách hàng hủy hoặc hết thời gian thanh toán tiền cọc",
                },
            },
            { new: true }
        );

        if (cancelledBooking) {
            emitBookingUpdated(cancelledBooking);

            // Scope deletion strictly using the persisted booking document's string literal paymentIntentId and _id
            await OrderModel.deleteMany({
                paymentId: String(cancelledBooking.paymentIntentId),
                bookingId: cancelledBooking._id,
                ...(!isStaff && cancelledBooking.userId ? { userId } : {}),
                isPaid: { $ne: true },
                payment_status: { $ne: "Đã thanh toán" },
            });
        }

        return response.status(200).json({
            message: "Đã hủy phiên thanh toán thành công",
            success: true,
            error: false,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi hủy phiên thanh toán");
    }
}

export async function paymentController(request, response) {
    const userId = request.userId;
    const {
        list_items,
        addressId,
        customerContact,
        voucherCode,
        orderType = "dine_in",
        tableNumber,
    } = request.body || {};

    if (orderType === "takeaway") {
        return response.status(400).json({
            message: "Nhà hàng không hỗ trợ đặt món mang về. Vui lòng chọn dùng tại bàn hoặc đặt trước khi đặt bàn.",
            error: true,
            success: false,
        });
    }

    if (typeof orderType !== "string" || !ALLOWED_ORDER_TYPES.includes(orderType)) {
        return response.status(400).json({
            message: "Loại đơn hàng không hợp lệ (chỉ hỗ trợ dine_in hoặc pre_order).",
            error: true,
            success: false,
        });
    }

    if (!Array.isArray(list_items) || list_items.length === 0 || list_items.length > MAX_CHECKOUT_ITEMS) {
        return response.status(400).json({
            message: `Vui lòng chọn từ 1 đến ${MAX_CHECKOUT_ITEMS} món ăn.`,
            error: true,
            success: false,
        });
    }

    if (voucherCode !== undefined && voucherCode !== null && voucherCode !== "") {
        if (typeof voucherCode !== "string" || voucherCode.trim().length > 50) {
            return response.status(400).json({
                message: "Mã giảm giá không hợp lệ.",
                error: true,
                success: false,
            });
        }
    }
    const cleanVoucherCode = typeof voucherCode === "string" && voucherCode.trim()
        ? voucherCode.trim().toUpperCase()
        : null;

    if (addressId !== undefined && addressId !== null && addressId !== "") {
        if (!isValidObjectIdStr(addressId)) {
            return response.status(400).json({
                message: "addressId không hợp lệ.",
                error: true,
                success: false,
            });
        }
    }

    let cleanTableNumber = null;
    if (orderType === "dine_in" && tableNumber !== undefined && tableNumber !== null && tableNumber !== "") {
        if (typeof tableNumber !== "string" || tableNumber.trim().length > 50) {
            return response.status(400).json({
                message: "Số bàn không hợp lệ.",
                error: true,
                success: false,
            });
        }
        cleanTableNumber = tableNumber.trim();
    }

    let cleanCustomerContact = null;
    if (customerContact !== undefined && customerContact !== null) {
        if (typeof customerContact !== "object" || Array.isArray(customerContact)) {
            return response.status(400).json({
                message: "Thông tin liên hệ không hợp lệ.",
                error: true,
                success: false,
            });
        }
        const cName = typeof customerContact.name === "string" ? customerContact.name.trim() : "";
        const cEmail = typeof customerContact.email === "string" ? customerContact.email.trim() : "";
        const cPhone = typeof customerContact.phone === "string" ? customerContact.phone.trim() : "";
        if (cName.length > 200 || cEmail.length > 254 || cPhone.length > 30) {
            return response.status(400).json({
                message: "Thông tin liên hệ vượt quá độ dài cho phép.",
                error: true,
                success: false,
            });
        }
        cleanCustomerContact = { name: cName || null, email: cEmail || null, phone: cPhone || null };
    }

    if (orderType === "pre_order") {
        if (!addressId && !cleanCustomerContact) {
            return response.status(400).json({
                message: "Vui lòng cung cấp thông tin liên hệ hoặc địa chỉ.",
                error: true,
                success: false,
            });
        }
        if (cleanCustomerContact && (!cleanCustomerContact.name || !cleanCustomerContact.email || !cleanCustomerContact.phone)) {
            return response.status(400).json({
                message: "Vui lòng điền đầy đủ thông tin liên hệ (tên, email, số điện thoại).",
                error: true,
                success: false,
            });
        }
    }

    // Validate each item strictly before starting a DB transaction
    const parsedItems = [];
    const requestedQtyByProduct = new Map();
    for (const item of list_items) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
            return response.status(400).json({
                message: "Danh sách món ăn chứa phần tử không hợp lệ.",
                error: true,
                success: false,
            });
        }

        const rawPid = item.productId && typeof item.productId === "object"
            ? item.productId._id
            : item.productId;
        if (!isValidObjectIdStr(rawPid)) {
            return response.status(400).json({
                message: "Danh sách món ăn chứa productId không hợp lệ",
                error: true,
                success: false,
            });
        }

        const quantity = parseStrictInt(item.quantity, { min: 1, max: MAX_ITEM_QTY });
        if (quantity === null) {
            return response.status(400).json({
                message: `Số lượng món ăn phải là số nguyên từ 1 đến ${MAX_ITEM_QTY}`,
                error: true,
                success: false,
            });
        }

        if (item.notes !== undefined && item.notes !== null) {
            if (typeof item.notes !== "string" || item.notes.trim().length > MAX_NOTES_LEN) {
                return response.status(400).json({
                    message: `Ghi chú món ăn phải là chuỗi tối đa ${MAX_NOTES_LEN} ký tự`,
                    error: true,
                    success: false,
                });
            }
        }

        const cartItemId = isValidObjectIdStr(item._id) ? item._id : null;
        parsedItems.push({
            productId: rawPid,
            quantity,
            selectedOptions: item.selectedOptions,
            notes: typeof item.notes === "string" ? item.notes.trim() : "",
            cartItemId,
        });
        requestedQtyByProduct.set(rawPid, (requestedQtyByProduct.get(rawPid) || 0) + quantity);
    }

    // Generate unique payment code BEFORE opening the MongoDB transaction
    let paymentCode;
    try {
        paymentCode = await getUniquePaymentCode();
    } catch (error) {
        return handleControllerError(response, error, "Không thể khởi tạo mã thanh toán");
    }

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const user = await UserModel.findById(userId).session(session);
        if (!user) {
            await session.abortTransaction();
            return response.status(404).json({
                message: "Không tìm thấy User",
                error: true,
                success: false,
            });
        }

        if (orderType === "dine_in" && cleanTableNumber) {
            const normalizedTableNum = cleanTableNumber.toUpperCase();
            const targetTable = await TableModel.findOne({ tableNumber: normalizedTableNum }).session(session);
            if (!targetTable) {
                await session.abortTransaction();
                return response.status(404).json({
                    message: `Không tìm thấy Bàn ${normalizedTableNum} trong hệ thống.`,
                    error: true,
                    success: false,
                });
            }
            if (targetTable.status === "maintenance" || targetTable.isActive === false) {
                await session.abortTransaction();
                return response.status(409).json({
                    message: `Bàn ${normalizedTableNum} đang bảo trì hoặc ngừng phục vụ, không thể đặt món.`,
                    error: true,
                    success: false,
                });
            }
            cleanTableNumber = normalizedTableNum;
        }

        const uniqueProductIds = [...requestedQtyByProduct.keys()];
        const dbProducts = await ProductModel.find({ _id: { $in: uniqueProductIds } }).session(session);
        const productMap = new Map(dbProducts.map((p) => [p._id.toString(), p]));

        // Check aggregated requested quantity per productId against max cap & authoritative stock
        for (const [pId, totalRequested] of requestedQtyByProduct.entries()) {
            const dbProduct = productMap.get(pId);
            if (!dbProduct || dbProduct.isDeleted || dbProduct.publish !== true) {
                await session.abortTransaction();
                return response.status(404).json({
                    message: "Sản phẩm không tồn tại hoặc đã ngừng phục vụ",
                    error: true,
                    success: false,
                });
            }
            if (totalRequested > MAX_ITEM_QTY) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: `Tổng số lượng món "${dbProduct.name}" (${totalRequested}) vượt quá giới hạn tối đa ${MAX_ITEM_QTY} sản phẩm.`,
                    error: true,
                    success: false,
                });
            }
            if (
                dbProduct.status === "out_of_stock" ||
                (typeof dbProduct.stock === "number" && totalRequested > dbProduct.stock)
            ) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: `Món "${dbProduct.name}" hiện không đủ số lượng trong kho (còn ${dbProduct.stock || 0}, yêu cầu ${totalRequested})`,
                    error: true,
                    success: false,
                });
            }
        }

        let verifiedSubTotalAmt = 0;
        const verifiedItems = [];

        for (const item of parsedItems) {
            const dbProduct = productMap.get(item.productId);
            const optionCheck = resolveVerifiedOptions(dbProduct, item.selectedOptions);
            if (!optionCheck.valid) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: optionCheck.message,
                    error: true,
                    success: false,
                });
            }

            const unitPrice = Math.max(
                0,
                pricewithDiscount(dbProduct.price, dbProduct.discount || 0) + optionCheck.optionsPrice
            );
            const itemSubTotal = Math.round(unitPrice * item.quantity);
            verifiedSubTotalAmt += itemSubTotal;

            verifiedItems.push({
                productId: dbProduct,
                quantity: item.quantity,
                selectedOptions: optionCheck.selectedOptions,
                notes: item.notes,
                cartItemId: item.cartItemId,
                unitPrice,
                itemSubTotal,
                isEligible: true,
            });
        }

        // Validate voucher
        let regularVoucher = null;
        let discountAmount = 0;
        const now = new Date();

        if (cleanVoucherCode) {
            regularVoucher = await VoucherModel.findOne({
                code: cleanVoucherCode,
                isActive: true,
                discountType: { $in: VALID_VOUCHER_TYPES },
                startDate: { $lte: now },
                endDate: { $gte: now },
                ...VOUCHER_USAGE_FILTER,
            }).session(session);

            const isExhausted =
                regularVoucher &&
                regularVoucher.usageLimit !== null &&
                regularVoucher.usageLimit !== undefined &&
                regularVoucher.usageLimit !== -1 &&
                (regularVoucher.usageLimit < -1 ||
                    (regularVoucher.usageLimit >= 0 &&
                        (regularVoucher.usageCount || 0) >= regularVoucher.usageLimit));

            if (!regularVoucher || isExhausted) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Mã giảm giá không hợp lệ, đã hết hạn hoặc hết lượt sử dụng",
                    error: true,
                    success: false,
                });
            }

            const alreadyUsed =
                userId &&
                regularVoucher.usersUsed?.some((id) => id.toString() === userId.toString());
            if (alreadyUsed) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Bạn đã sử dụng voucher này rồi",
                    error: true,
                    success: false,
                });
            }

            if (regularVoucher.isFirstTimeCustomer) {
                const priorOrders = await OrderModel.countDocuments({
                    userId,
                    isTemporary: { $ne: true },
                    is_deleted: { $ne: true },
                    status: { $ne: "cancelled" },
                    payment_status: { $ne: "Đã hủy" },
                }).session(session);
                if (priorOrders > 0) {
                    await session.abortTransaction();
                    return response.status(400).json({
                        message: "Mã giảm giá này chỉ dành cho khách hàng đặt món lần đầu",
                        error: true,
                        success: false,
                    });
                }
            }

            const minOrder = regularVoucher.minOrderValue || 0;
            if (verifiedSubTotalAmt < minOrder) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: `Đơn hàng phải có giá trị tối thiểu ${minOrder.toLocaleString("vi-VN")}đ để sử dụng voucher này`,
                    error: true,
                    success: false,
                });
            }

            let eligibleSubTotal = verifiedSubTotalAmt;
            if (!regularVoucher.applyForAllProducts) {
                const voucherProductIds = (regularVoucher.products || []).map((id) => id.toString());
                const voucherCategoryIds = (regularVoucher.categories || []).map((id) => id.toString());
                if (voucherProductIds.length === 0 && voucherCategoryIds.length === 0) {
                    await session.abortTransaction();
                    return response.status(400).json({
                        message: "Voucher này không áp dụng cho sản phẩm trong giỏ hàng",
                        error: true,
                        success: false,
                    });
                }

                eligibleSubTotal = 0;
                let hasEligible = false;
                for (const item of verifiedItems) {
                    const prodIdStr = item.productId._id.toString();
                    const prodCatIds = Array.isArray(item.productId.category)
                        ? item.productId.category.map((c) => (c?._id || c).toString())
                        : [];
                    const eligible =
                        voucherProductIds.includes(prodIdStr) ||
                        prodCatIds.some((cid) => voucherCategoryIds.includes(cid));
                    item.isEligible = eligible;
                    if (eligible) {
                        hasEligible = true;
                        eligibleSubTotal += item.itemSubTotal;
                    }
                }

                if (!hasEligible) {
                    await session.abortTransaction();
                    return response.status(400).json({
                        message: "Voucher này không áp dụng cho sản phẩm trong giỏ hàng",
                        error: true,
                        success: false,
                    });
                }
            }

            if (regularVoucher.discountType === "percentage") {
                discountAmount = Math.round((eligibleSubTotal * regularVoucher.discountValue) / 100);
                if (regularVoucher.maxDiscount !== null && regularVoucher.maxDiscount !== undefined) {
                    discountAmount = Math.min(discountAmount, Math.max(0, Math.round(regularVoucher.maxDiscount)));
                }
                discountAmount = Math.max(0, Math.min(discountAmount, eligibleSubTotal));
            } else if (regularVoucher.discountType === "fixed") {
                discountAmount = Math.max(0, Math.min(Math.round(regularVoucher.discountValue), eligibleSubTotal));
            }
        }

        // H7: Exact VND allocation across eligible items (sum(itemTotal) === finalTotal)
        const itemDiscounts = allocateDiscountAcrossItems(verifiedItems, discountAmount);
        const allocatedDiscountTotal = itemDiscounts.reduce((sum, d) => sum + d, 0);
        const finalTotal = Math.max(0, Math.round(verifiedSubTotalAmt - allocatedDiscountTotal));

        // Free order (0 VND after vouchers)
        if (finalTotal === 0) {
            const orderItems = verifiedItems.map((item, idx) => {
                const itemDiscount = itemDiscounts[idx];
                const itemTotal = Math.max(0, item.itemSubTotal - itemDiscount);
                return {
                    userId,
                    orderId: `ORD-${new mongoose.Types.ObjectId()}`,
                    productId: item.productId._id,
                    product_details: {
                        name: item.productId.name || "Sản phẩm không tên",
                        image: Array.isArray(item.productId.image)
                            ? item.productId.image
                            : [item.productId.image || ""],
                    },
                    quantity: item.quantity,
                    selectedOptions: item.selectedOptions,
                    notes: item.notes,
                    cartItemId: item.cartItemId,
                    paymentId: paymentCode,
                    payment_status: "Đã thanh toán",
                    isPaid: true,
                    paidAt: now,
                    isTemporary: false,
                    delivery_address: addressId || null,
                    customerContact: cleanCustomerContact,
                    subTotalAmt: item.itemSubTotal,
                    totalAmt: itemTotal,
                    earnedPoints: 0,
                    points_earned: 0,
                    status: "confirmed",
                    orderType,
                    tableNumber: cleanTableNumber,
                    voucherCode: regularVoucher?.code || null,
                    voucherDiscount: itemDiscount,
                    voucherType: regularVoucher?.discountType || null,
                    voucherId: regularVoucher?._id || null,
                    paymentAmount: 0,
                };
            });

            const newOrders = await OrderModel.insertMany(orderItems, { session });
            const newOrderIds = newOrders.map((order) => order._id);

            if (regularVoucher) {
                const updatedVoucher = await claimVoucherAtomically({
                    voucherId: regularVoucher._id,
                    userId,
                    session,
                    now,
                });
                if (!updatedVoucher) {
                    throw createDomainError(409, "Voucher đã hết hạn, bị vô hiệu hóa, hết lượt sử dụng hoặc đã được dùng");
                }
            }

            const stockUpdateResult = await updateProductStock(newOrderIds, session);
            if (!stockUpdateResult.success) {
                throw createDomainError(400, stockUpdateResult.message);
            }

            await awardOrderPoints(newOrders, session);

            const cartItemIds = verifiedItems.map((item) => item.cartItemId).filter(Boolean);
            if (cartItemIds.length > 0) {
                await CartProductModel.deleteMany({ _id: { $in: cartItemIds }, userId }, { session });
                await UserModel.updateOne(
                    { _id: userId },
                    { $pull: { shopping_cart: { $in: cartItemIds } } },
                    { session }
                );
            }

            await session.commitTransaction();

            return response.status(200).json({
                message: "Đặt hàng thành công",
                error: false,
                success: true,
                data: {
                    message: "Đặt hàng thành công",
                    orders: newOrders,
                    voucherCode: regularVoucher?.code,
                },
                isFreeOrder: true,
            });
        }

        // Paid order: create temporary orders awaiting SePay confirmation
        await OrderModel.insertMany(
            verifiedItems.map((el, idx) => {
                const itemDiscount = itemDiscounts[idx];
                const itemTotal = Math.max(0, el.itemSubTotal - itemDiscount);
                const itemPoints = Math.floor(itemTotal / 10000);
                return {
                    userId,
                    orderId: `TEMP-${new mongoose.Types.ObjectId()}`,
                    productId: el.productId._id,
                    product_details: {
                        name: el.productId.name || "Sản phẩm không tên",
                        image: Array.isArray(el.productId.image)
                            ? el.productId.image
                            : [el.productId.image || ""],
                    },
                    quantity: el.quantity,
                    selectedOptions: el.selectedOptions,
                    notes: el.notes,
                    cartItemId: el.cartItemId,
                    paymentId: paymentCode,
                    payment_status: "Chờ thanh toán",
                    delivery_address: addressId || null,
                    customerContact: cleanCustomerContact,
                    subTotalAmt: el.itemSubTotal,
                    totalAmt: itemTotal,
                    earnedPoints: itemPoints,
                    points_earned: itemPoints,
                    status: "pending",
                    isTemporary: true,
                    voucherCode: regularVoucher?.code || null,
                    voucherDiscount: itemDiscount,
                    voucherType: regularVoucher?.discountType || null,
                    voucherId: regularVoucher?._id || null,
                    tableNumber: cleanTableNumber,
                    orderType,
                    paymentAmount: finalTotal,
                };
            }),
            { session }
        );

        await session.commitTransaction();

        const checkoutUrl = `/payment/sepay?paymentId=${paymentCode}`;
        return response.status(200).json({
            id: paymentCode,
            url: checkoutUrl,
            checkoutUrl,
            amount: Math.round(finalTotal),
            memo: paymentCode,
            data: {
                url: checkoutUrl,
            },
        });
    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }
        return handleControllerError(response, error, "Lỗi khi tạo phiên thanh toán");
    } finally {
        await session.endSession();
    }
}

export async function getOrderDetailsController(request, response) {
    try {
        const userId = request.userId;
        const filter = {
            userId,
            is_deleted: { $ne: true },
            $or: [
                { isTemporary: { $ne: true } },
                { isPaid: true },
                { payment_status: "Đã thanh toán" },
            ],
        };

        const hasPagination = request.query.page !== undefined || request.query.limit !== undefined;
        if (hasPagination) {
            const pag = parsePagination(request.query.page, request.query.limit, {
                defaultLimit: 20,
                maxLimit: 100,
            });
            if (pag.error) {
                return response.status(400).json({
                    message: pag.error,
                    error: true,
                    success: false,
                });
            }

            const [orderlist, total] = await Promise.all([
                OrderModel.find(filter)
                    .sort({ createdAt: -1 })
                    .skip(pag.skip)
                    .limit(pag.limit)
                    .populate("userId", "name mobile email")
                    .populate({
                        path: "voucherId",
                        select: "code name description discountType discountValue minOrderValue maxDiscount startDate endDate",
                        model: "voucher",
                    }),
                OrderModel.countDocuments(filter),
            ]);

            return response.json({
                message: "Danh sách đơn hàng của bạn",
                data: orderlist,
                pagination: {
                    page: pag.page,
                    limit: pag.limit,
                    total,
                    totalPages: Math.ceil(total / pag.limit),
                },
                error: false,
                success: true,
            });
        }

        const orderlist = await OrderModel.find(filter)
            .sort({ createdAt: -1 })
            .limit(DEFAULT_UNPAGINATED_LIMIT)
            .populate("userId", "name mobile email")
            .populate({
                path: "voucherId",
                select: "code name description discountType discountValue minOrderValue maxDiscount startDate endDate",
                model: "voucher",
            });

        return response.json({
            message: "Danh sách đơn hàng của bạn",
            data: orderlist,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tải danh sách đơn hàng");
    }
}

export async function updateOrderStatusController(request, response) {
    const orderId = request.params.orderId;
    const { status, cancelReason } = request.body || {};

    if (!isValidObjectIdStr(orderId)) {
        return response.status(400).json({
            message: "orderId không hợp lệ",
            error: true,
            success: false,
        });
    }

    if (typeof status !== "string" || !ALLOWED_PAYMENT_STATUSES.includes(status)) {
        return response.status(400).json({
            message: `Trạng thái không hợp lệ. Chỉ chấp nhận: ${ALLOWED_PAYMENT_STATUSES.join(", ")}`,
            error: true,
            success: false,
        });
    }

    if (cancelReason !== undefined && cancelReason !== null) {
        if (typeof cancelReason !== "string" || cancelReason.trim().length > MAX_NOTES_LEN) {
            return response.status(400).json({
                message: `Lý do hủy phải là chuỗi tối đa ${MAX_NOTES_LEN} ký tự`,
                error: true,
                success: false,
            });
        }
    }
    const cleanCancelReason = typeof cancelReason === "string" ? cancelReason.trim() : "";

    const session = await mongoose.startSession();
    session.startTransaction();

    try {
        const order = await OrderModel.findOne({ _id: orderId, is_deleted: { $ne: true } }).session(session);
        if (!order) {
            await session.abortTransaction();
            return response.status(404).json({
                message: "Không tìm thấy đơn hàng",
                error: true,
                success: false,
            });
        }

        const siblingOrders = order.paymentId && order.paymentId.trim() !== ""
            ? await OrderModel.find({ paymentId: order.paymentId, is_deleted: { $ne: true } }).session(session)
            : [order];

        const anyCancelled = siblingOrders.some((s) => isOrderCancelled(s));
        const now = new Date();

        if (status === "Đã thanh toán") {
            if (anyCancelled) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Không thể chuyển đơn hàng đã hủy hoặc đã hoàn tiền sang Đã thanh toán",
                    error: true,
                    success: false,
                });
            }

            const unpaidSiblings = siblingOrders.filter((s) => !isOrderPaid(s));
            if (unpaidSiblings.length > 0) {
                for (const s of unpaidSiblings) {
                    if (s.orderId?.startsWith("TEMP-")) {
                        s.orderId = s.orderId.replace(/^TEMP-/, "ORD-");
                    }
                    s.payment_status = "Đã thanh toán";
                    s.isPaid = true;
                    s.paidAt = now;
                    s.isTemporary = false;
                    s.status = "completed";
                    await s.save({ session });
                }

                const stockUpdateResult = await updateProductStock(
                    unpaidSiblings.map((o) => o._id),
                    session
                );
                if (!stockUpdateResult.success) {
                    throw createDomainError(400, stockUpdateResult.message);
                }

                for (const { voucherCode: vCode, userId: vUserId } of collectDistinctVoucherClaims(unpaidSiblings)) {
                    const claimed = await claimVoucherAtomically({
                        voucherCode: vCode,
                        userId: vUserId,
                        session,
                        now,
                    });
                    if (!claimed) {
                        throw createDomainError(
                            409,
                            `Voucher "${vCode}" không còn hiệu lực, đã hết lượt sử dụng hoặc đã được dùng`
                        );
                    }
                }

                await awardOrderPoints(unpaidSiblings, session);
            }
        } else if (status === "Đã hủy" || status === "Hoàn tiền") {
            const paidSiblings = siblingOrders.filter((s) => isOrderPaid(s));
            if (paidSiblings.length > 0) {
                await restoreProductStock(
                    paidSiblings.map((o) => o._id),
                    session
                );

                for (const { voucherCode: vCode, userId: vUserId } of collectDistinctVoucherClaims(paidSiblings)) {
                    await VoucherModel.updateOne(
                        { code: vCode, usageCount: { $gt: 0 } },
                        {
                            $inc: { usageCount: -1 },
                            ...(vUserId ? { $pull: { usersUsed: vUserId } } : {}),
                        },
                        { session }
                    );
                    if (vUserId) {
                        await VoucherModel.updateOne(
                            { code: vCode, usersUsed: vUserId },
                            { $pull: { usersUsed: vUserId } },
                            { session }
                        );
                    }
                }

                // Deduct previously earned loyalty points (clamped >= 0, idempotent via pointsHistory)
                const pointsByUser = new Map();
                for (const ps of paidSiblings) {
                    if (!ps.userId) continue;
                    const pts = Math.max(0, Math.floor(Number(ps.earnedPoints || ps.points_earned || 0)));
                    if (pts <= 0) continue;
                    const uidStr = ps.userId.toString();
                    if (!pointsByUser.has(uidStr)) {
                        pointsByUser.set(uidStr, { userId: ps.userId, orders: [] });
                    }
                    pointsByUser.get(uidStr).orders.push({ orderId: ps.orderId, points: pts });
                }

                for (const { userId: uid, orders: userPaidOrders } of pointsByUser.values()) {
                    const userDoc = await UserModel.findById(uid)
                        .select("rewardsPoint pointsHistory")
                        .session(session);
                    if (!userDoc) continue;

                    const earnedOrderIds = new Set(
                        (userDoc.pointsHistory || [])
                            .filter((h) => h.type === "earned")
                            .map((h) => h.orderId)
                    );
                    const reversedOrderIds = new Set(
                        (userDoc.pointsHistory || [])
                            .filter((h) => h.type === "admin_adjustment" && h.points < 0)
                            .map((h) => h.orderId)
                    );

                    let deductTotal = 0;
                    const adjustments = [];
                    for (const entry of userPaidOrders) {
                        if (earnedOrderIds.has(entry.orderId) && !reversedOrderIds.has(entry.orderId)) {
                            deductTotal += entry.points;
                            adjustments.push({
                                orderId: entry.orderId,
                                points: -entry.points,
                                type: "admin_adjustment",
                                description: `Thu hồi điểm do đơn hàng ${entry.orderId} chuyển sang "${status}"`,
                                createdAt: now,
                            });
                        }
                    }

                    if (adjustments.length > 0) {
                        const nextPoints = Math.max(0, (Number(userDoc.rewardsPoint) || 0) - deductTotal);
                        await UserModel.updateOne(
                            { _id: uid },
                            {
                                $set: { rewardsPoint: nextPoints },
                                $push: { pointsHistory: { $each: adjustments } },
                            },
                            { session }
                        );
                    }
                }
            }

            await OrderModel.updateMany(
                { _id: { $in: siblingOrders.map((o) => o._id) } },
                {
                    $set: {
                        isPaid: false,
                        status: "cancelled",
                        payment_status: status,
                        cancelledAt: now,
                        cancelReason: cleanCancelReason || order.cancelReason || "",
                    },
                },
                { session }
            );
        } else if (status === "Chờ thanh toán") {
            if (siblingOrders.some((s) => isOrderPaid(s))) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Không thể chuyển đơn đã thanh toán về Chờ thanh toán (hãy chọn Hoàn tiền hoặc Đã hủy)",
                    error: true,
                    success: false,
                });
            }
            if (anyCancelled) {
                await session.abortTransaction();
                return response.status(400).json({
                    message: "Không thể chuyển đơn đã hủy về Chờ thanh toán",
                    error: true,
                    success: false,
                });
            }
            await OrderModel.updateMany(
                { _id: { $in: siblingOrders.map((o) => o._id) } },
                { $set: { payment_status: "Chờ thanh toán", status: "pending" } },
                { session }
            );
        }

        const updatedOrder = await OrderModel.findById(orderId).session(session);
        await session.commitTransaction();

        return response.status(200).json({
            message: "Cập nhật trạng thái thành công",
            data: updatedOrder,
            error: false,
            success: true,
        });
    } catch (error) {
        if (session.inTransaction()) {
            await session.abortTransaction();
        }
        return handleControllerError(response, error, "Lỗi khi cập nhật trạng thái đơn hàng");
    } finally {
        await session.endSession();
    }
}

export async function getAllOrdersController(request, response) {
    try {
        if (!STAFF_ROLES.includes(request.user?.role)) {
            return response.status(403).json({
                message: "Bạn không có quyền truy cập",
                error: true,
                success: false,
            });
        }

        const { search, status, startDate, endDate, includeTemporary, page, limit } = request.query;

        if (search !== undefined && (typeof search !== "string" || search.trim().length > 200)) {
            return response.status(400).json({
                message: "Tham số search không hợp lệ",
                error: true,
                success: false,
            });
        }
        if (status !== undefined && (typeof status !== "string" || status.trim().length > 100)) {
            return response.status(400).json({
                message: "Tham số status không hợp lệ",
                error: true,
                success: false,
            });
        }
        if (includeTemporary !== undefined && typeof includeTemporary !== "string") {
            return response.status(400).json({
                message: "Tham số includeTemporary không hợp lệ",
                error: true,
                success: false,
            });
        }

        const query = { is_deleted: { $ne: true } };
        if (includeTemporary !== "true") {
            query.isTemporary = { $ne: true };
        }

        if (search && search.trim()) {
            const safeSearch = escapeRegex(search.trim());
            const matchedUsers = await UserModel.find({
                $or: [
                    { name: { $regex: safeSearch, $options: "i" } },
                    { mobile: { $regex: safeSearch, $options: "i" } },
                    { email: { $regex: safeSearch, $options: "i" } },
                ],
            })
                .select("_id")
                .lean();
            const matchedUserIds = matchedUsers.map((u) => u._id);

            query.$or = [
                { orderId: { $regex: safeSearch, $options: "i" } },
                { "product_details.name": { $regex: safeSearch, $options: "i" } },
                { payment_status: { $regex: safeSearch, $options: "i" } },
            ];

            if (matchedUserIds.length > 0) {
                query.$or.push({ userId: { $in: matchedUserIds } });
            }
        }

        if (status && status.trim()) {
            query.payment_status = status.trim();
        }

        let parsedStart = null;
        let parsedEnd = null;
        if (startDate !== undefined && startDate !== "") {
            parsedStart = parseVNDate(startDate);
            if (!parsedStart) {
                return response.status(400).json({
                    message: "Tham số startDate không hợp lệ (định dạng YYYY-MM-DD)",
                    error: true,
                    success: false,
                });
            }
            query.createdAt = { $gte: parsedStart.startOfDay };
        }

        if (endDate !== undefined && endDate !== "") {
            parsedEnd = parseVNDate(endDate);
            if (!parsedEnd) {
                return response.status(400).json({
                    message: "Tham số endDate không hợp lệ (định dạng YYYY-MM-DD)",
                    error: true,
                    success: false,
                });
            }
            query.createdAt = {
                ...(query.createdAt || {}),
                $lte: parsedEnd.endOfDay,
            };
        }

        if (parsedStart && parsedEnd && parsedStart.startOfDay > parsedEnd.endOfDay) {
            return response.status(400).json({
                message: "Ngày bắt đầu không được lớn hơn ngày kết thúc",
                error: true,
                success: false,
            });
        }

        const hasPagination = page !== undefined || limit !== undefined;
        if (hasPagination) {
            const pag = parsePagination(page, limit, { defaultLimit: 20, maxLimit: 100 });
            if (pag.error) {
                return response.status(400).json({
                    message: pag.error,
                    error: true,
                    success: false,
                });
            }

            const [orderlist, total] = await Promise.all([
                OrderModel.find(query)
                    .sort({ createdAt: -1 })
                    .skip(pag.skip)
                    .limit(pag.limit)
                    .populate("userId", "name mobile email"),
                OrderModel.countDocuments(query),
            ]);

            return response.json({
                message: "Tất cả đơn hàng",
                data: orderlist,
                pagination: {
                    page: pag.page,
                    limit: pag.limit,
                    total,
                    totalPages: Math.ceil(total / pag.limit),
                },
                error: false,
                success: true,
            });
        }

        const orderlist = await OrderModel.find(query)
            .sort({ createdAt: -1 })
            .limit(DEFAULT_UNPAGINATED_LIMIT)
            .populate("userId", "name mobile email");

        return response.json({
            message: "Tất cả đơn hàng",
            data: orderlist,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tải danh sách đơn hàng");
    }
}

export async function handleSePayWebhook(request, response) {
    try {
        const sepayApiKey = sepayConfig.apiKey;
        const authHeader = typeof request.headers["authorization"] === "string"
            ? request.headers["authorization"].trim()
            : "";
        if (!sepayApiKey || !authHeader || !safeEqual(authHeader, `Apikey ${sepayApiKey}`)) {
            return response.status(401).json({ success: false, message: "Unauthorized" });
        }

        const { id, code, content, transferType, transferAmount } = request.body || {};

        if (transferType !== "in") {
            return response.status(200).json({ success: true, message: "Not an incoming transaction" });
        }

        // HIGH-06: require non-empty transaction id for strict idempotency
        const txId =
            id !== undefined && id !== null && (typeof id === "string" || typeof id === "number")
                ? String(id).trim()
                : "";
        if (!txId || txId.length > 128) {
            return response.status(400).json({ success: false, message: "Missing or invalid transaction id" });
        }

        if (content !== undefined && typeof content !== "string") {
            return response.status(400).json({ success: false, message: "Invalid content" });
        }
        if (code !== undefined && code !== null && typeof code !== "string") {
            return response.status(400).json({ success: false, message: "Invalid code" });
        }

        // HIGH-01: strict positive finite transferAmount
        if (
            transferAmount === undefined ||
            transferAmount === null ||
            transferAmount === "" ||
            typeof transferAmount === "boolean" ||
            typeof transferAmount === "object"
        ) {
            return response.status(400).json({ success: false, message: "Invalid transferAmount" });
        }
        const paidAmount = Number(transferAmount);
        if (!Number.isFinite(paidAmount) || paidAmount <= 0) {
            return response.status(400).json({ success: false, message: "Invalid transferAmount" });
        }

        // Extract paymentCode without swallowing hyphenated/underscored bank suffixes
        let paymentCode = "";
        if (typeof code === "string" && code.trim()) {
            const upperCode = code.trim().toUpperCase();
            const codeMatch =
                upperCode.match(/^RSH[A-Z0-9]{4,29}$/) ||
                upperCode.match(/\bRSH[A-Z0-9]{4,29}\b/i) ||
                upperCode.match(/RSH[A-Za-z0-9]{4,29}/i);
            if (codeMatch) paymentCode = codeMatch[0].toUpperCase();
        }
        if (!paymentCode && typeof content === "string" && content.trim()) {
            const contentMatch =
                content.match(/\bRSH[A-Z0-9]{4,29}\b/i) ||
                content.match(/RSH[A-Za-z0-9]{4,29}/i);
            if (contentMatch) paymentCode = contentMatch[0].toUpperCase();
        }

        if (!paymentCode || !STRICT_PAYMENT_CODE_REGEX.test(paymentCode)) {
            return response.status(400).json({ success: false, message: "Valid payment code not found in transaction" });
        }

        // Fast-path idempotency check (concurrent duplicates are also caught atomically inside tx)
        const existingLog = await PaymentWebhookLogModel.findOne({ transactionId: txId })
            .select("status note")
            .lean();
        if (existingLog) {
            if (existingLog.status === "manual_review") {
                return response.status(200).json({
                    success: false,
                    matched: true,
                    duplicate: true,
                    manualReview: true,
                    message: existingLog.note || "Giao dịch cần kiểm tra thủ công",
                });
            }
            return response.status(200).json({
                success: true,
                duplicate: true,
                message: "Transaction already processed",
            });
        }

        const dbSession = await mongoose.startSession();
        let emailData = null;
        let isLegacyDuplicate = false;

        try {
            await dbSession.withTransaction(async () => {
                const now = new Date();
                const [logDoc] = await PaymentWebhookLogModel.create(
                    [
                        {
                            transactionId: txId,
                            paymentCode,
                            amount: paidAmount,
                            status: "processed",
                            note: "",
                        },
                    ],
                    { session: dbSession }
                );

                // Legacy idempotency fallback for transactions processed prior to PaymentWebhookLogModel
                const legacyPaid = await OrderModel.exists({
                    invoice_receipt: txId,
                    isPaid: true,
                }).session(dbSession);
                if (legacyPaid) {
                    isLegacyDuplicate = true;
                    await PaymentWebhookLogModel.updateOne(
                        { _id: logDoc._id },
                        { $set: { status: "ignored", note: "Legacy duplicate transaction" } },
                        { session: dbSession }
                    );
                    return;
                }

                // 1. Booking (with or without pre-order)
                const booking = await BookingModel.findOne({ paymentIntentId: paymentCode }).session(dbSession);
                const bookingOrder = booking
                    ? await OrderModel.findOne({ paymentId: paymentCode }).session(dbSession)
                    : null;

                if (booking && bookingOrder) {
                    if (
                        booking.status === "cancelled" ||
                        isOrderCancelled(bookingOrder) ||
                        bookingOrder.is_deleted === true
                    ) {
                        throw createManualReviewError(
                            "Đặt bàn hoặc đơn đặt trước đã bị hủy/xóa - cần kiểm tra thủ công"
                        );
                    }

                    if (booking.depositPaid && isOrderPaid(bookingOrder)) {
                        await PaymentWebhookLogModel.updateOne(
                            { _id: logDoc._id },
                            { $set: { status: "ignored", note: "Booking+preorder already paid" } },
                            { session: dbSession }
                        );
                        return;
                    }

                    const rawExpectedAmount = (Number(booking.depositAmount) || 0) + (Number(bookingOrder.totalAmt) || 0);
                    const expectedAmount = getTestAmount(rawExpectedAmount);
                    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || paidAmount < expectedAmount) {
                        console.warn(
                            `[SEPAY] Underpaid for booking+preorder ${paymentCode}: expected ${expectedAmount}, got ${paidAmount}`
                        );
                        throw createManualReviewError(
                            `Số tiền không đủ (${paidAmount}đ / ${expectedAmount}đ) - cần kiểm tra thủ công`
                        );
                    }

                    if (!booking.depositPaid) {
                        const claimedBooking = await BookingModel.findOneAndUpdate(
                            { _id: booking._id, status: "pending", depositPaid: false },
                            { $set: { depositPaid: true, status: "confirmed" } },
                            { session: dbSession, new: true }
                        );
                        if (!claimedBooking) {
                            throw createManualReviewError(
                                "Trạng thái đặt bàn đã thay đổi (có thể đã hủy) - cần kiểm tra thủ công"
                            );
                        }
                    }

                    if (!isOrderPaid(bookingOrder)) {
                        if (bookingOrder.orderId?.startsWith("TEMP-")) {
                            bookingOrder.orderId = bookingOrder.orderId.replace(/^TEMP-/, "ORD-");
                        }
                        bookingOrder.payment_status = "Đã thanh toán";
                        bookingOrder.isPaid = true;
                        bookingOrder.paidAt = now;
                        bookingOrder.isTemporary = false;
                        bookingOrder.status = "confirmed";
                        bookingOrder.invoice_receipt = txId;
                        await bookingOrder.save({ session: dbSession });

                        const stockUpdateResult = await updateProductStock([bookingOrder._id], dbSession);
                        if (!stockUpdateResult.success) {
                            throw createManualReviewError(
                                `${stockUpdateResult.message} - cần kiểm tra thủ công`
                            );
                        }

                        const voucherUserId = booking.userId || bookingOrder.userId || null;
                        for (const { voucherCode: vCode } of collectDistinctVoucherClaims([bookingOrder])) {
                            const claimedVoucher = await claimVoucherAtomically({
                                voucherCode: vCode,
                                userId: voucherUserId,
                                session: dbSession,
                                now,
                            });
                            if (!claimedVoucher) {
                                throw createManualReviewError(
                                    `Voucher "${vCode}" không còn hiệu lực hoặc đã hết lượt - cần kiểm tra thủ công`
                                );
                            }
                        }

                        await awardOrderPoints([bookingOrder], dbSession);
                    }

                    emailData = {
                        type: "booking_with_preorder",
                        bookingId: booking._id,
                        order: bookingOrder,
                        userId: booking.userId || bookingOrder.userId || null,
                    };
                    return;
                }

                // 2. Booking Deposit Only
                if (booking && !bookingOrder) {
                    if (booking.status === "cancelled") {
                        throw createManualReviewError("Đặt bàn đã bị hủy - cần kiểm tra thủ công");
                    }

                    if (booking.depositPaid) {
                        await PaymentWebhookLogModel.updateOne(
                            { _id: logDoc._id },
                            { $set: { status: "ignored", note: "Booking deposit already paid" } },
                            { session: dbSession }
                        );
                        return;
                    }

                    const rawExpectedAmount = Number(booking.depositAmount) || 0;
                    const expectedAmount = getTestAmount(rawExpectedAmount);
                    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || paidAmount < expectedAmount) {
                        console.warn(
                            `[SEPAY] Underpaid for booking deposit ${paymentCode}: expected ${expectedAmount}, got ${paidAmount}`
                        );
                        throw createManualReviewError(
                            `Số tiền không đủ (${paidAmount}đ / ${expectedAmount}đ) - cần kiểm tra thủ công`
                        );
                    }

                    const claimedBooking = await BookingModel.findOneAndUpdate(
                        { _id: booking._id, status: "pending", depositPaid: false },
                        { $set: { depositPaid: true, status: "confirmed" } },
                        { session: dbSession, new: true }
                    );
                    if (!claimedBooking) {
                        throw createManualReviewError(
                            "Trạng thái đặt bàn đã thay đổi (có thể đã hủy) - cần kiểm tra thủ công"
                        );
                    }

                    emailData = {
                        type: "booking_deposit",
                        bookingId: claimedBooking._id,
                        userId: claimedBooking.userId || null,
                    };
                    return;
                }

                // 3. Table Order (Dine-in)
                const tableOrder = await TableOrderModel.findOne({ paymentId: paymentCode })
                    .populate("items.productId", "name image price stock")
                    .session(dbSession);

                if (tableOrder) {
                    if (tableOrder.status === "cancelled") {
                        throw createManualReviewError("Đơn tại bàn đã bị hủy - cần kiểm tra thủ công");
                    }
                    if (tableOrder.status === "paid") {
                        await PaymentWebhookLogModel.updateOne(
                            { _id: logDoc._id },
                            { $set: { status: "ignored", note: "Table order already paid" } },
                            { session: dbSession }
                        );
                        return;
                    }

                    const rawExpectedAmount = Number(tableOrder.total) || 0;
                    const expectedAmount = getTestAmount(rawExpectedAmount);
                    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || paidAmount < expectedAmount) {
                        console.warn(
                            `[SEPAY] Underpaid for table order ${paymentCode}: expected ${expectedAmount}, got ${paidAmount}`
                        );
                        throw createManualReviewError(
                            `Số tiền không đủ (${paidAmount}đ / ${expectedAmount}đ) - cần kiểm tra thủ công`
                        );
                    }

                    // Atomic claim inside transaction
                    const claimedTableOrder = await TableOrderModel.findOneAndUpdate(
                        { _id: tableOrder._id, status: { $in: ["active", "ending"] } },
                        {
                            $set: {
                                status: "paid",
                                paymentMethod: "online",
                                paidAt: now,
                                paymentRequest: { requested: false, requestedAt: null, preference: "any" },
                            },
                        },
                        { session: dbSession, new: true }
                    );
                    if (!claimedTableOrder) {
                        throw createManualReviewError(
                            "Đơn tại bàn đã thay đổi trạng thái - cần kiểm tra thủ công"
                        );
                    }

                    const customerUserId = tableOrder.userId || null;
                    const itemSubs = tableOrder.items.map((item) => ({
                        itemSubTotal: Math.max(0, Math.round((Number(item.price) || 0) * (Number(item.quantity) || 1))),
                        isEligible: true,
                    }));
                    const voucherDiscounts = allocateDiscountAcrossItems(itemSubs, tableOrder.voucherDiscount || 0);
                    const postVoucherSubs = itemSubs.map((s, idx) => ({
                        itemSubTotal: Math.max(0, s.itemSubTotal - voucherDiscounts[idx]),
                        isEligible: true,
                    }));
                    const depositDiscounts = allocateDiscountAcrossItems(postVoucherSubs, tableOrder.depositAmount || 0);

                    const orderItems = tableOrder.items.map((item, idx) => {
                        const itemSub = itemSubs[idx].itemSubTotal;
                        const itemVoucherDisc = voucherDiscounts[idx];
                        const itemDepositDisc = depositDiscounts[idx];
                        const itemNetTotal = Math.max(0, itemSub - itemVoucherDisc - itemDepositDisc);
                        const itemPoints = Math.floor(itemNetTotal / 10000);

                        return {
                            userId: customerUserId,
                            orderId: `ORD-${new mongoose.Types.ObjectId()}`,
                            productId: item.productId?._id || item.productId,
                            product_details: {
                                name: item.name,
                                image: Array.isArray(item.productId?.image)
                                    ? item.productId.image
                                    : [item.productId?.image || ""],
                            },
                            quantity: item.quantity,
                            selectedOptions: item.selectedOptions || [],
                            notes: item.notes || "",
                            payment_status: "Đã thanh toán",
                            delivery_address: null,
                            customerContact: tableOrder.customerName
                                ? {
                                      name: tableOrder.customerName,
                                      phone: tableOrder.customerPhone || "",
                                      email: "",
                                  }
                                : null,
                            subTotalAmt: itemSub,
                            totalAmt: itemNetTotal,
                            voucherId: tableOrder.voucherId || null,
                            voucherCode: tableOrder.voucherCode || null,
                            voucherDiscount: itemVoucherDisc,
                            bookingId: tableOrder.bookingId || null,
                            depositAmount: itemDepositDisc,
                            earnedPoints: itemPoints,
                            points_earned: itemPoints,
                            status: "completed",
                            isPaid: true,
                            isTemporary: false,
                            paidAt: now,
                            tableNumber: tableOrder.tableNumber,
                            orderType: "dine_in",
                            paymentId: paymentCode,
                            invoice_receipt: txId,
                        };
                    });

                    const createdOrders = await OrderModel.insertMany(orderItems, { session: dbSession });
                    const createdOrderIds = createdOrders.map((o) => o._id);

                    const stockUpdateResult = await updateProductStock(createdOrderIds, dbSession);
                    if (!stockUpdateResult.success) {
                        throw createManualReviewError(
                            `${stockUpdateResult.message} - cần kiểm tra thủ công`
                        );
                    }

                    if (tableOrder.voucherId || tableOrder.voucherCode) {
                        const claimedVoucher = await claimVoucherAtomically({
                            voucherId: tableOrder.voucherId,
                            voucherCode: tableOrder.voucherCode,
                            userId: customerUserId,
                            session: dbSession,
                            now,
                        });
                        if (!claimedVoucher) {
                            throw createManualReviewError(
                                "Voucher của đơn bàn không còn hiệu lực hoặc đã hết lượt - cần kiểm tra thủ công"
                            );
                        }
                    }

                    if (tableOrder.bookingId) {
                        await BookingModel.updateOne(
                            { _id: tableOrder.bookingId, status: { $ne: "cancelled" } },
                            { $set: { status: "completed" } },
                            { session: dbSession }
                        );
                    }

                    await awardOrderPoints(createdOrders, dbSession);

                    const allServed = tableOrder.items.every((i) => i.status === "served");
                    if (allServed) {
                        const TableModel = (await import("../models/table.model.js")).default;
                        if (tableOrder.tableId) {
                            await TableModel.findByIdAndUpdate(
                                tableOrder.tableId,
                                { status: "available" },
                                { session: dbSession }
                            );
                        } else if (tableOrder.tableNumber) {
                            await TableModel.findOneAndUpdate(
                                { tableNumber: tableOrder.tableNumber },
                                { status: "available" },
                                { session: dbSession }
                            );
                        }
                    }

                    emailData = {
                        type: "table_order",
                        tableOrder: claimedTableOrder,
                        userId: customerUserId,
                    };
                    return;
                }

                // 4. Standard orders (strict exact match — no trailing 6-char regex)
                const matchedOrders = await OrderModel.find({
                    $or: [{ paymentId: paymentCode }, { orderId: paymentCode }],
                }).session(dbSession);

                if (matchedOrders.length === 0) {
                    await PaymentWebhookLogModel.updateOne(
                        { _id: logDoc._id },
                        { $set: { status: "ignored", note: "No matching order or booking" } },
                        { session: dbSession }
                    );
                    return;
                }

                if (matchedOrders.some((o) => isOrderCancelled(o) || o.is_deleted === true)) {
                    throw createManualReviewError(
                        "Đơn hàng đã bị hủy hoặc đã xóa - cần kiểm tra thủ công"
                    );
                }

                const orders = matchedOrders.filter(
                    (o) => !isOrderPaid(o) && UNPAID_PAYMENT_STATUSES.includes(o.payment_status || "")
                );

                if (orders.length === 0) {
                    if (matchedOrders.every((o) => isOrderPaid(o))) {
                        await PaymentWebhookLogModel.updateOne(
                            { _id: logDoc._id },
                            { $set: { status: "ignored", note: "Orders already paid" } },
                            { session: dbSession }
                        );
                        return;
                    }
                    throw createManualReviewError(
                        "Trạng thái đơn hàng không hợp lệ - cần kiểm tra thủ công"
                    );
                }

                const sumTotalAmt = orders.reduce((sum, o) => sum + (Number(o.totalAmt) || 0), 0);
                const rawExpectedAmount = Math.max(Number(orders[0].paymentAmount) || 0, sumTotalAmt);
                const expectedAmount = getTestAmount(rawExpectedAmount);
                if (!Number.isFinite(expectedAmount) || expectedAmount <= 0 || paidAmount < expectedAmount) {
                    console.warn(
                        `[SEPAY] Underpaid for orders ${paymentCode}: expected ${expectedAmount}, got ${paidAmount}`
                    );
                    throw createManualReviewError(
                        `Số tiền không đủ (${paidAmount}đ / ${expectedAmount}đ) - cần kiểm tra thủ công`
                    );
                }

                const orderIds = orders.map((o) => o._id);
                for (const ord of orders) {
                    if (ord.orderId?.startsWith("TEMP-")) {
                        ord.orderId = ord.orderId.replace(/^TEMP-/, "ORD-");
                    }
                    ord.payment_status = "Đã thanh toán";
                    ord.status = ord.tableNumber ? "confirmed" : "completed";
                    ord.isPaid = true;
                    ord.isTemporary = false;
                    ord.paidAt = now;
                    ord.invoice_receipt = txId;
                    await ord.save({ session: dbSession });
                }

                const stockUpdateResult = await updateProductStock(orderIds, dbSession);
                if (!stockUpdateResult.success) {
                    throw createManualReviewError(
                        `${stockUpdateResult.message} - cần kiểm tra thủ công`
                    );
                }

                // C2 & C3: claim EVERY distinct (voucherCode, userId) across ALL matched orders
                for (const { voucherCode: vCode, userId: vUserId } of collectDistinctVoucherClaims(orders)) {
                    const claimedVoucher = await claimVoucherAtomically({
                        voucherCode: vCode,
                        userId: vUserId,
                        session: dbSession,
                        now,
                    });
                    if (!claimedVoucher) {
                        throw createManualReviewError(
                            `Voucher "${vCode}" không còn hiệu lực, đã hết lượt hoặc đã được dùng - cần kiểm tra thủ công`
                        );
                    }
                }

                // M4: Clear purchased cart items by exact cartItemId first; fallback to productId only for legacy rows
                const cartCleanupByUser = new Map();
                for (const ord of orders) {
                    if (!ord.userId) continue;
                    const uidStr = ord.userId.toString();
                    if (!cartCleanupByUser.has(uidStr)) {
                        cartCleanupByUser.set(uidStr, {
                            userId: ord.userId,
                            cartItemIds: [],
                            legacyProductIds: [],
                        });
                    }
                    const bucket = cartCleanupByUser.get(uidStr);
                    if (ord.cartItemId) {
                        bucket.cartItemIds.push(ord.cartItemId);
                    } else if (ord.productId) {
                        bucket.legacyProductIds.push(ord.productId);
                    }
                }

                for (const { userId: uid, cartItemIds, legacyProductIds } of cartCleanupByUser.values()) {
                    const idsToRemove = [...cartItemIds];
                    if (legacyProductIds.length > 0) {
                        const legacyCartRows = await CartProductModel.find({
                            userId: uid,
                            productId: { $in: legacyProductIds },
                            ...(idsToRemove.length > 0 ? { _id: { $nin: idsToRemove } } : {}),
                        })
                            .select("_id")
                            .session(dbSession);
                        for (const row of legacyCartRows) {
                            idsToRemove.push(row._id);
                        }
                    }
                    if (idsToRemove.length > 0) {
                        await CartProductModel.deleteMany(
                            { _id: { $in: idsToRemove }, userId: uid },
                            { session: dbSession }
                        );
                        await UserModel.updateOne(
                            { _id: uid },
                            { $pull: { shopping_cart: { $in: idsToRemove } } },
                            { session: dbSession }
                        );
                    }
                }

                // H5: Award loyalty points inside transaction AFTER updateProductStock succeeds
                await awardOrderPoints(orders, dbSession);

                emailData = {
                    type: "standard_order",
                    orders,
                    userId: orders[0].userId || null,
                };
            });
        } catch (error) {
            if (isDuplicateKeyError(error)) {
                return response.status(200).json({
                    success: true,
                    duplicate: true,
                    message: "Transaction already processed",
                });
            }
            if (error?.isManualReview) {
                try {
                    await PaymentWebhookLogModel.updateOne(
                        { transactionId: txId },
                        {
                            $setOnInsert: {
                                transactionId: txId,
                                paymentCode,
                                amount: paidAmount,
                                status: "manual_review",
                                note: error.message,
                            },
                        },
                        { upsert: true }
                    );
                } catch (logErr) {
                    console.error("[SEPAY] Failed to record manual_review webhook log:", logErr);
                }
                return response.status(200).json({
                    success: false,
                    matched: true,
                    manualReview: true,
                    message: error.message,
                });
            }
            console.error("SePay webhook transaction failed:", error);
            return handleControllerError(response, error, "Lỗi xử lý giao dịch webhook SePay");
        } finally {
            await dbSession.endSession();
        }

        if (isLegacyDuplicate) {
            return response.status(200).json({
                success: true,
                duplicate: true,
                message: "Transaction already processed",
            });
        }

        if (!emailData) {
            return response.status(200).json({
                success: true,
                matched: false,
                message: "No matching unpaid order or booking found",
            });
        }

        // Populate booking.tableId ('tableNumber') for email templates and socket broadcasts
        let populatedBooking = null;
        if (emailData.type === "booking_deposit" || emailData.type === "booking_with_preorder") {
            populatedBooking = await BookingModel.findById(emailData.bookingId).populate("tableId", "tableNumber");
        }

        try {
            if (emailData.type === "booking_deposit" && populatedBooking?.email) {
                await sendEmail({
                    sendTo: populatedBooking.email,
                    subject: "Xác nhận đặt bàn & Thanh toán cọc thành công - RestoHub Restaurant",
                    html: bookingEmailTemplate(populatedBooking),
                });
            } else if (emailData.type === "booking_with_preorder" && populatedBooking?.email) {
                await sendEmail({
                    sendTo: populatedBooking.email,
                    subject: "Xác nhận đặt bàn & Món ăn - RestoHub Restaurant",
                    html: bookingWithPreOrderEmailTemplate(populatedBooking, emailData.order),
                });
            } else if (emailData.type === "standard_order" && emailData.userId) {
                const user = await UserModel.findById(emailData.userId).select("email").lean();
                if (user?.email) {
                    await sendEmail({
                        sendTo: user.email,
                        subject: "Xác nhận đơn hàng - RestoHub Restaurant",
                        html: orderEmailTemplate(emailData.orders),
                    });
                }
            }
        } catch (emailError) {
            console.error("Failed to send SePay confirmation email:", emailError);
        }

        try {
            const isBookingDeposit = emailData.type === "booking_deposit";
            const isBookingPreorder = emailData.type === "booking_with_preorder";
            const isTableOrder = emailData.type === "table_order";

            if ((isBookingDeposit || isBookingPreorder) && populatedBooking) {
                emitBookingDepositPaid(populatedBooking);
                emitBookingUpdated(populatedBooking);
            }
            if (isTableOrder && emailData.tableOrder) {
                emitTableOrderUpdated(emailData.tableOrder);
            }

            emitOrderPaid({
                paymentCode,
                amount: paidAmount,
                paidAt: new Date(),
                orderId: paymentCode,
                type: isBookingDeposit ? "BOOKING_DEPOSIT" : "ORDER",
                ...(emailData.userId ? { userId: String(emailData.userId) } : {}),
            });

            const notifTitle = isBookingDeposit ? "Đặt cọc bàn thành công!" : "Thanh toán SePay thành công!";
            const notifMessage = isBookingDeposit && populatedBooking
                ? `Khách ${populatedBooking.customerName} (${populatedBooking.phone}) đã chuyển ${paidAmount.toLocaleString("vi-VN")}đ tiền cọc qua SePay. Đặt bàn đã tự động xác nhận!`
                : `Đơn ${paymentCode} đã nhận đủ ${paidAmount.toLocaleString("vi-VN")}đ qua SePay.`;

            await NotificationModel.create({
                title: notifTitle,
                message: notifMessage,
                type: "PAYMENT",
                targetRole: "ALL_STAFF",
                metadata: { paymentCode, amount: paidAmount, bookingId: populatedBooking?._id },
            })
                .then((notif) => emitNotification(notif))
                .catch((err) => console.error(err));
        } catch (socketErr) {
            console.error("Error emitting SePay socket notification:", socketErr);
        }

        return response.status(200).json({ success: true, matched: true });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi xử lý webhook SePay");
    }
}

export async function getPaymentStatusController(request, response) {
    try {
        const { paymentId } = request.params;
        if (typeof paymentId !== "string" || !PUBLIC_PAYMENT_ID_REGEX.test(paymentId.trim())) {
            return response.status(400).json({
                message: "Mã thanh toán không hợp lệ",
                error: true,
                success: false,
            });
        }

        const rawPaymentId = paymentId.trim();
        const normalizedPaymentId = /^rsh/i.test(rawPaymentId) ? rawPaymentId.toUpperCase() : rawPaymentId;

        // Match webhook lookup precedence: booking -> tableOrder -> order (exact equality only)
        const booking = await BookingModel.findOne({ paymentIntentId: normalizedPaymentId })
            .select("depositPaid status")
            .lean();
        if (booking) {
            const paid = Boolean(booking.depositPaid);
            return response.status(200).json({
                message: paid ? "Thanh toán thành công" : booking.status === "cancelled" ? "Đã hủy" : "Chờ thanh toán",
                isPaid: paid,
                status: booking.status,
                success: true,
            });
        }

        const tableOrder = await TableOrderModel.findOne({ paymentId: normalizedPaymentId })
            .select("status")
            .lean();
        if (tableOrder) {
            const paid = tableOrder.status === "paid";
            return response.status(200).json({
                message: paid ? "Thanh toán thành công" : tableOrder.status === "cancelled" ? "Đã hủy" : "Chờ thanh toán",
                isPaid: paid,
                status: tableOrder.status,
                success: true,
            });
        }

        const order = await OrderModel.findOne({
            $or: [{ paymentId: normalizedPaymentId }, { orderId: rawPaymentId }],
            is_deleted: { $ne: true },
        })
            .select("isPaid payment_status status")
            .lean();
        if (order) {
            const paid = isOrderPaid(order);
            const cancelled = isOrderCancelled(order);
            return response.status(200).json({
                message: paid ? "Thanh toán thành công" : cancelled ? "Đã hủy" : "Chờ thanh toán",
                isPaid: paid,
                status: paid ? "paid" : cancelled ? "cancelled" : order.status,
                success: true,
            });
        }

        return response.status(200).json({
            message: "Chờ thanh toán",
            isPaid: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi kiểm tra trạng thái thanh toán");
    }
}

export function getTestAmount(amount) {
    if (process.env.NODE_ENV === "development" && process.env.ENABLE_SEPAY_TEST_AMOUNT === "true") {
        if (amount > 9999 && amount < 100000) {
            return Math.round(amount / 10);
        } else if (amount >= 100000) {
            return Math.round(amount / 100);
        }
    }
    return amount;
}

function sendPaymentDetailsResponse(
    response,
    { paymentId, originalAmount, isPaid, isCancelled, isBooking = false, bookingCode, bookingId, orderId }
) {
    const safeOriginalAmount = Math.max(0, Number(originalAmount) || 0);
    const amount = getTestAmount(safeOriginalAmount);
    const bookingMeta = isBooking
        ? {
              isBooking: true,
              ...(bookingCode ? { bookingCode } : {}),
              ...(bookingId ? { bookingId } : {}),
              ...(orderId ? { orderId } : {}),
          }
        : {};

    if (isPaid || isCancelled) {
        return response.status(200).json({
            success: true,
            error: false,
            data: {
                paymentId,
                amount,
                originalAmount: safeOriginalAmount,
                memo: paymentId,
                ...bookingMeta,
                isPaid: Boolean(isPaid),
                status: isPaid ? "paid" : "cancelled",
                qrCode: null,
            },
        });
    }

    if (!sepayConfig.isConfigured()) {
        return response.status(503).json({
            message: "Hệ thống thanh toán SePay chưa được cấu hình. Vui lòng liên hệ quản trị viên.",
            error: true,
            success: false,
        });
    }

    const qrCode = generateVietQR(amount, paymentId) || null;
    return response.status(200).json({
        success: true,
        error: false,
        data: {
            paymentId,
            amount,
            originalAmount: safeOriginalAmount,
            bankName: sepayConfig.bankName,
            accountNumber: sepayConfig.accountNumber,
            accountName: sepayConfig.accountName,
            memo: paymentId,
            ...bookingMeta,
            isPaid: false,
            status: "pending",
            qrCode,
        },
    });
}

async function resolveOptionalCaller(request) {
    const rawToken =
        extractBearerToken(request.headers?.authorization) ||
        (typeof request.cookies?.accessToken === "string" ? request.cookies.accessToken.trim() : "");
    if (!rawToken) return null;
    try {
        return await verifyAccessTokenUser(rawToken);
    } catch {
        return null;
    }
}

export async function getPaymentDetailsController(request, response) {
    try {
        const { paymentId } = request.params;
        if (typeof paymentId !== "string" || !PUBLIC_PAYMENT_ID_REGEX.test(paymentId.trim())) {
            return response.status(400).json({
                message: "Mã thanh toán không hợp lệ",
                error: true,
                success: false,
            });
        }

        const rawPaymentId = paymentId.trim();
        const normalizedPaymentId = /^rsh/i.test(rawPaymentId) ? rawPaymentId.toUpperCase() : rawPaymentId;

        // Match webhook lookup precedence: booking -> tableOrder -> order
        const booking = await BookingModel.findOne({ paymentIntentId: normalizedPaymentId })
            .select("userId depositAmount depositPaid status")
            .lean();
        if (booking) {
            const order = await OrderModel.findOne({
                paymentId: normalizedPaymentId,
                is_deleted: { $ne: true },
            })
                .select("orderId userId totalAmt isPaid payment_status status")
                .lean();
            const originalAmount = (Number(booking.depositAmount) || 0) + (order ? (Number(order.totalAmt) || 0) : 0);
            const paid = order ? Boolean(booking.depositPaid && isOrderPaid(order)) : Boolean(booking.depositPaid);
            const cancelled = booking.status === "cancelled" || Boolean(order && isOrderCancelled(order));

            // Expose internal bookingId/orderId only to authenticated owner or staff
            const caller = await resolveOptionalCaller(request);
            const canViewInternalIds = Boolean(
                caller &&
                    (STAFF_ROLES.includes(caller.role) ||
                        (booking.userId && String(booking.userId) === String(caller._id)) ||
                        (order?.userId && String(order.userId) === String(caller._id)))
            );

            return sendPaymentDetailsResponse(response, {
                paymentId: normalizedPaymentId,
                originalAmount,
                isPaid: paid,
                isCancelled: cancelled,
                isBooking: true,
                bookingCode: String(booking._id).slice(-6).toUpperCase(),
                bookingId: canViewInternalIds ? String(booking._id) : undefined,
                orderId: canViewInternalIds && order?.orderId ? order.orderId : undefined,
            });
        }

        const tableOrder = await TableOrderModel.findOne({ paymentId: normalizedPaymentId })
            .select("total status")
            .lean();
        if (tableOrder) {
            return sendPaymentDetailsResponse(response, {
                paymentId: normalizedPaymentId,
                originalAmount: Number(tableOrder.total) || 0,
                isPaid: tableOrder.status === "paid",
                isCancelled: tableOrder.status === "cancelled",
            });
        }

        const orders = await OrderModel.find({
            $or: [{ paymentId: normalizedPaymentId }, { orderId: rawPaymentId }],
            is_deleted: { $ne: true },
        })
            .select("paymentAmount totalAmt isPaid payment_status status")
            .lean();
        if (orders && orders.length > 0) {
            const sumTotal = orders.reduce((sum, o) => sum + (Number(o.totalAmt) || 0), 0);
            const originalAmount = Number(orders[0].paymentAmount) || sumTotal;
            const paid = orders.every((o) => isOrderPaid(o));
            const cancelled = orders.some((o) => isOrderCancelled(o));

            return sendPaymentDetailsResponse(response, {
                paymentId: normalizedPaymentId,
                originalAmount,
                isPaid: paid,
                isCancelled: cancelled,
            });
        }

        return response.status(404).json({
            message: "Không tìm thấy thông tin thanh toán cho mã này",
            error: true,
            success: false,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tải thông tin thanh toán");
    }
}
