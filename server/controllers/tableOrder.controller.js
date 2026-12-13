import TableOrderModel from '../models/tableOrder.model.js';
import TableModel from '../models/table.model.js';
import ProductModel from '../models/product.model.js';
import OrderModel from '../models/order.model.js';
import CartProductModel from '../models/cartProduct.model.js';
import UserModel from '../models/user.model.js';
import NotificationModel from '../models/notification.model.js';
import VoucherModel from '../models/voucher.model.js';
import BookingModel from '../models/booking.model.js';
import mongoose from 'mongoose';
import {
    getUniquePaymentCode,
    getTestAmount,
    pricewithDiscount,
    resolveVerifiedOptions,
    IDEMPOTENCY_KEY_REGEX,
    claimCheckoutIdempotencyKey,
    markCheckoutIdempotencyCompleted,
    markCheckoutIdempotencyFailed,
} from './order.controller.js';
import { updateProductStock } from '../utils/productStockUpdater.js';
import { runTransactionWithRetry } from '../utils/transaction.js';
import {
    canTransitionTableOrderStatus,
    buildOtherActiveTableOrderFilter,
} from '../utils/orderStateMachine.js';
import { generateVietQR, getPublicPaymentConfig } from '../config/sepay.js';
import { emitKitchenNewOrder, emitDishReady, emitTableOrderUpdated, emitNotification, emitBookingUpdated, emitTableUpdated } from '../socket/appSocket.js';
import {
    buildCustomerBookingOwnerOr,
    resolveCustomerUserIdForTableOrder,
    selectMatchingBookingForTableOrder,
    completeMatchingBookingForPaidTableOrder
} from '../utils/publicTracking.js';
import {
    isValidObjectIdStr,
    parseStrictInt,
    normalizeVNPhone,
    getVietnamNowParts,
    hashToken,
    handleControllerError
} from '../utils/validation.js';

const MAX_ORDER_LINES = 100;
const MAX_ITEM_QTY = 100;
const MAX_NOTE_LEN = 500;
const ALLOWED_PAYMENT_METHODS = ['cash', 'online', 'qr'];
const ALLOWED_PAYMENT_PREFS = ['any', 'cash', 'qr'];
const ITEM_STATUS_ORDER = { pending: 0, cooking: 1, done: 2, served: 3 };

const isStaff = (role) => ['MANAGER', 'WAITER', 'CASHIER'].includes(role);

const isPlainObject = (val) => val !== null && typeof val === 'object' && !Array.isArray(val);

async function resolveTargetTable(tableId, tableNumber) {
    if (tableId !== undefined && tableId !== null && tableId !== '') {
        if (!isValidObjectIdStr(tableId)) {
            return { status: 400, message: 'ID bàn không hợp lệ' };
        }
        const table = await TableModel.findById(tableId);
        return table ? { table } : { status: 404, message: 'Không tìm thấy bàn trong hệ thống' };
    }
    if (tableNumber !== undefined && tableNumber !== null && tableNumber !== '') {
        if (typeof tableNumber !== 'string') {
            return { status: 400, message: 'Số bàn không hợp lệ' };
        }
        const cleanNum = tableNumber.trim().toUpperCase();
        if (!cleanNum) {
            return { status: 400, message: 'Vui lòng cung cấp số bàn' };
        }
        const table = await TableModel.findOne({ tableNumber: cleanNum });
        return table ? { table } : { status: 404, message: 'Không tìm thấy bàn trong hệ thống' };
    }
    return { status: 400, message: 'Vui lòng cung cấp số bàn' };
}

async function validateAndBuildItems(items, existingItems = []) {
    if (!Array.isArray(items) || items.length === 0) {
        return { status: 400, message: 'Vui lòng chọn ít nhất một món ăn' };
    }
    if (items.length > MAX_ORDER_LINES) {
        return { status: 400, message: `Mỗi lần chỉ có thể gửi tối đa ${MAX_ORDER_LINES} dòng món ăn` };
    }

    const parsedLines = [];
    for (const item of items) {
        if (!isPlainObject(item)) {
            return { status: 400, message: 'Dữ liệu món ăn không hợp lệ' };
        }
        if (!isValidObjectIdStr(item.productId)) {
            return { status: 400, message: 'Mã sản phẩm không hợp lệ' };
        }
        const quantity = parseStrictInt(item.quantity, { min: 1, max: MAX_ITEM_QTY });
        if (quantity === null) {
            return { status: 400, message: `Số lượng món phải là số nguyên từ 1 đến ${MAX_ITEM_QTY}` };
        }
        let notes = '';
        if (item.notes !== undefined && item.notes !== null) {
            if (typeof item.notes !== 'string' || item.notes.trim().length > MAX_NOTE_LEN) {
                return { status: 400, message: `Ghi chú món ăn phải là chuỗi tối đa ${MAX_NOTE_LEN} ký tự` };
            }
            notes = item.notes.trim();
        }
        if (
            item.cartItemId !== undefined &&
            item.cartItemId !== null &&
            item.cartItemId !== '' &&
            !isValidObjectIdStr(item.cartItemId)
        ) {
            return { status: 400, message: 'Mã dòng giỏ hàng (cartItemId) không hợp lệ' };
        }
        parsedLines.push({
            productId: item.productId,
            quantity,
            notes,
            selectedOptions: item.selectedOptions
        });
    }

    const uniquePids = [...new Set(parsedLines.map((l) => l.productId))];
    const dbProducts = await ProductModel.find({ _id: { $in: uniquePids } });
    const productMap = new Map(dbProducts.map((p) => [p._id.toString(), p]));

    const existingQtyByProduct = new Map();
    for (const ex of existingItems || []) {
        const pid = (ex.productId?._id || ex.productId)?.toString();
        if (pid) {
            existingQtyByProduct.set(pid, (existingQtyByProduct.get(pid) || 0) + (Number(ex.quantity) || 0));
        }
    }

    const requestedQtyByProduct = new Map();
    for (const line of parsedLines) {
        requestedQtyByProduct.set(
            line.productId,
            (requestedQtyByProduct.get(line.productId) || 0) + line.quantity
        );
    }

    for (const [pid, reqQty] of requestedQtyByProduct.entries()) {
        const product = productMap.get(pid);
        if (!product || product.isDeleted || product.publish === false) {
            return { status: 404, message: 'Sản phẩm không tồn tại hoặc đã ngừng phục vụ' };
        }
        const alreadyOnTable = existingQtyByProduct.get(pid) || 0;
        const totalNeeded = alreadyOnTable + reqQty;
        if (totalNeeded > MAX_ITEM_QTY) {
            return {
                status: 400,
                message: `Tổng số lượng món "${product.name}" vượt quá giới hạn cho phép (${MAX_ITEM_QTY}/món mỗi bàn, hiện đã có ${alreadyOnTable})`
            };
        }
        if (
            product.status === 'out_of_stock' ||
            (typeof product.stock === 'number' && product.stock < totalNeeded)
        ) {
            return {
                status: 400,
                message: `Món "${product.name}" không đủ tồn kho (còn ${product.stock || 0}, tổng cần ${totalNeeded})`
            };
        }
    }

    const itemsToAdd = [];
    for (const line of parsedLines) {
        const product = productMap.get(line.productId);
        const optionCheck = resolveVerifiedOptions(product, line.selectedOptions);
        if (!optionCheck.valid) {
            return { status: 400, message: optionCheck.message };
        }
        const itemPrice = Math.max(
            0,
            pricewithDiscount(product.price, product.discount || 0) + optionCheck.optionsPrice
        );
        itemsToAdd.push({
            productId: product._id,
            name: product.name,
            price: itemPrice,
            quantity: line.quantity,
            selectedOptions: optionCheck.selectedOptions,
            status: 'pending',
            notes: line.notes,
            addedAt: new Date()
        });
    }

    return { itemsToAdd };
}

function allocateProportionalAmounts(capacities, totalToAllocate) {
    const totalCap = capacities.reduce((s, c) => s + c, 0);
    const target = Math.min(Math.max(0, Math.round(totalToAllocate)), totalCap);
    const lastIdx = capacities.length - 1;
    let remaining = target;

    const shares = capacities.map((cap, idx) => {
        if (idx === lastIdx) return Math.min(cap, remaining);
        const share = totalCap > 0
            ? Math.min(cap, remaining, Math.round((cap / totalCap) * target))
            : 0;
        remaining -= share;
        return share;
    });

    // Absorb any leftover 1-2 VND rounding remainder from last item backwards into items with headroom
    let leftover = target - shares.reduce((s, v) => s + v, 0);
    for (let i = lastIdx; i >= 0 && leftover > 0; i--) {
        const add = Math.min(capacities[i] - shares[i], leftover);
        shares[i] += add;
        leftover -= add;
    }
    return shares;
}

// Helper: verify/auto-link confirmed booking & recalculate voucher + deposit + total
async function recalculateTableOrderTotals(tableOrder, session = null) {
    tableOrder.subTotal = (tableOrder.items || []).reduce(
        (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
        0
    );

    // Re-verify existing linked booking first; keep confirmed bookings linked, deduct deposit only when paid & unrefunded
    if (tableOrder.bookingId) {
        const linkedQuery = BookingModel.findById(tableOrder.bookingId)
            .select('status depositPaid depositRefunded depositAmount');
        if (session) linkedQuery.session(session);
        const linkedBooking = await linkedQuery;

        if (!linkedBooking || linkedBooking.status !== 'confirmed') {
            tableOrder.bookingId = null;
            tableOrder.depositAmount = 0;
        } else {
            tableOrder.depositAmount =
                linkedBooking.depositPaid === true && linkedBooking.depositRefunded !== true
                    ? Math.max(0, Number(linkedBooking.depositAmount ?? 0))
                    : 0;
        }
    }

    // Auto-link today's confirmed booking without cross-user hijacking (supports both customer self-orders and staff POS orders)
    if (!tableOrder.bookingId && tableOrder.tableId) {
        const { todayStr, nowMinutesVN } = getVietnamNowParts();
        const startOfDay = new Date(`${todayStr}T00:00:00.000+07:00`);
        const endOfDay = new Date(`${todayStr}T23:59:59.999+07:00`);

        const candQuery = BookingModel.find({
            tableId: tableOrder.tableId,
            bookingDate: { $gte: startOfDay, $lte: endOfDay },
            status: 'confirmed'
        });
        if (session) candQuery.session(session);
        const candidateBookings = await candQuery;

        if (candidateBookings.length > 0) {
            const linkedOrdersQuery = TableOrderModel.find({
                bookingId: { $in: candidateBookings.map((c) => c._id) },
                _id: { $ne: tableOrder._id },
                status: { $ne: 'cancelled' }
            }).select('bookingId');
            if (session) linkedOrdersQuery.session(session);
            const linkedOrders = await linkedOrdersQuery.lean();
            const linkedBookingIds = new Set(linkedOrders.map((o) => String(o.bookingId)));

            let customerEmail = '';
            if (tableOrder.userId && candidateBookings.some((c) => !c.userId && c.email)) {
                const userQuery = UserModel.findById(tableOrder.userId).select('email verify_email');
                if (session) userQuery.session(session);
                const customerDoc = await userQuery.lean();
                if (customerDoc?.verify_email === true && customerDoc.email) {
                    customerEmail = customerDoc.email;
                }
            }

            const matched = selectMatchingBookingForTableOrder(tableOrder, candidateBookings, {
                nowMinutesVN,
                linkedBookingIds,
                customerEmail
            });

            if (matched?.booking) {
                const cand = matched.booking;
                tableOrder.bookingId = cand._id;
                tableOrder.depositAmount =
                    cand.depositPaid === true && cand.depositRefunded !== true
                        ? Math.max(0, Number(cand.depositAmount ?? 0))
                        : 0;
                if (!tableOrder.customerName && cand.customerName) {
                    tableOrder.customerName = cand.customerName;
                }
                if (tableOrder.userId) {
                    if (!tableOrder.customerPhone && cand.phone) {
                        tableOrder.customerPhone = cand.phone;
                    }
                } else if (matched.matchType === 'phone' && !tableOrder.userId && cand.userId) {
                    tableOrder.userId = cand.userId;
                }
            }
        }
    }

    // Re-evaluate existing voucher on updated subTotal (including usageLimit & usersUsed)
    if (tableOrder.voucherId || tableOrder.voucherCode) {
        const now = new Date();
        const voucherQuery = VoucherModel.findOne({
            ...(tableOrder.voucherId ? { _id: tableOrder.voucherId } : { code: tableOrder.voucherCode }),
            isActive: true,
            startDate: { $lte: now },
            endDate: { $gte: now },
            $or: [
                { usageLimit: null },
                { usageLimit: -1 },
                { $expr: { $gt: ['$usageLimit', '$usageCount'] } }
            ]
        });
        if (session) voucherQuery.session(session);
        const voucher = await voucherQuery;

        const alreadyUsed = Boolean(
            voucher &&
            tableOrder.userId &&
            Array.isArray(voucher.usersUsed) &&
            voucher.usersUsed.some((id) => id.toString() === tableOrder.userId.toString())
        );

        if (voucher && !alreadyUsed && tableOrder.subTotal >= (voucher.minOrderValue || 0)) {
            let eligibleSubTotal = tableOrder.subTotal;

            if (!voucher.applyForAllProducts) {
                const vProducts = (voucher.products || []).map((p) => p.toString());
                const vCategories = (voucher.categories || []).map((c) => c.toString());
                if (vProducts.length === 0 && vCategories.length === 0) {
                    eligibleSubTotal = 0;
                } else {
                    let productCatMap = new Map();
                    if (vCategories.length > 0) {
                        const itemProductIds = (tableOrder.items || [])
                            .map((i) => i.productId?._id || i.productId)
                            .filter(Boolean);
                        const prodQuery = ProductModel.find({ _id: { $in: itemProductIds } })
                            .select('_id category')
                            .lean();
                        if (session) prodQuery.session(session);
                        const dbProds = await prodQuery;
                        productCatMap = new Map(
                            dbProds.map((p) => [
                                p._id.toString(),
                                Array.isArray(p.category) ? p.category.map((c) => c.toString()) : []
                            ])
                        );
                    }

                    eligibleSubTotal = (tableOrder.items || []).reduce((sum, item) => {
                        const pid = (item.productId?._id || item.productId || '').toString();
                        const catIds = productCatMap.get(pid) || [];
                        const isEligible =
                            vProducts.includes(pid) ||
                            catIds.some((cid) => vCategories.includes(cid));
                        if (!isEligible) return sum;
                        return sum + (Number(item.price) || 0) * (Number(item.quantity) || 1);
                    }, 0);
                }
            }

            if (eligibleSubTotal > 0) {
                let discountAmount = 0;
                if (voucher.discountType === 'percentage') {
                    discountAmount = Math.round((eligibleSubTotal * (voucher.discountValue || 0)) / 100);
                    if (voucher.maxDiscount && discountAmount > voucher.maxDiscount) {
                        discountAmount = voucher.maxDiscount;
                    }
                    discountAmount = Math.min(discountAmount, eligibleSubTotal);
                } else if (voucher.discountType === 'fixed') {
                    discountAmount = Math.min(voucher.discountValue || 0, eligibleSubTotal);
                }
                tableOrder.voucherDiscount = Math.max(0, Math.round(discountAmount));
            } else {
                tableOrder.voucherId = null;
                tableOrder.voucherCode = null;
                tableOrder.voucherDiscount = 0;
            }
        } else {
            tableOrder.voucherId = null;
            tableOrder.voucherCode = null;
            tableOrder.voucherDiscount = 0;
        }
    }

    tableOrder.total = Math.max(
        0,
        Math.round(tableOrder.subTotal - (tableOrder.voucherDiscount || 0) - (tableOrder.depositAmount || 0))
    );
}

// 1. Staff adds items to table order
export async function staffAddItemsToTableOrder(request, response) {
    try {
        const staffUser = request.user;
        if (!staffUser || !isStaff(staffUser.role)) {
            return response.status(403).json({
                message: 'Chỉ nhân viên (phục vụ, thu ngân, quản lý) mới có thể đặt món cho khách',
                error: true,
                success: false
            });
        }

        const { tableNumber, tableId, items } = request.body || {};

        const resolved = await resolveTargetTable(tableId, tableNumber);
        if (resolved.status) {
            return response.status(resolved.status).json({
                message: resolved.message,
                error: true,
                success: false
            });
        }
        const targetTable = resolved.table;

        if (targetTable.status === 'maintenance' || targetTable.isActive === false) {
            return response.status(409).json({
                message: `Bàn ${targetTable.tableNumber} đang bảo trì hoặc ngừng phục vụ, không thể đặt món`,
                error: true,
                success: false
            });
        }

        const actualTableNumber = targetTable.tableNumber.toUpperCase().trim();
        const actualTableId = targetTable._id;

        let tableOrder = await TableOrderModel.findOne({
            $or: [
                { tableId: actualTableId, status: { $in: ['active', 'ending'] } },
                { tableNumber: actualTableNumber, status: { $in: ['active', 'ending'] } }
            ]
        });

        const built = await validateAndBuildItems(items, tableOrder?.items || []);
        if (built.status) {
            return response.status(built.status).json({
                message: built.message,
                error: true,
                success: false
            });
        }
        const { itemsToAdd } = built;

        const isNewOrder = !tableOrder;
        if (tableOrder) {
            tableOrder.items.push(...itemsToAdd);
            tableOrder.status = 'active';
            tableOrder.paymentQrUrl = '';
            tableOrder.endedAt = null;
            tableOrder.endedBy = null;
            if (tableOrder.paymentRequest) {
                tableOrder.paymentRequest.requested = false;
                tableOrder.paymentRequest.requestedAt = null;
            }
            await recalculateTableOrderTotals(tableOrder);
        } else {
            tableOrder = new TableOrderModel({
                tableId: actualTableId,
                tableNumber: actualTableNumber,
                items: itemsToAdd,
                subTotal: 0,
                total: 0,
                status: 'active'
            });
            await recalculateTableOrderTotals(tableOrder);
        }

        // Atomic guard: block if table switched to maintenance/inactive concurrently before saving
        const previousTableStatus = targetTable.status;
        const claimedTable = await TableModel.findOneAndUpdate(
            { _id: actualTableId, isActive: { $ne: false }, status: { $ne: 'maintenance' } },
            { $set: { status: 'occupied' } },
            { new: true }
        );
        if (!claimedTable) {
            return response.status(409).json({
                message: `Bàn ${actualTableNumber} đang bảo trì hoặc ngừng phục vụ, không thể đặt món`,
                error: true,
                success: false
            });
        }

        try {
            await tableOrder.save();
        } catch (saveErr) {
            if (isNewOrder && previousTableStatus !== 'occupied') {
                await TableModel.updateOne(
                    { _id: actualTableId, status: 'occupied' },
                    { $set: { status: previousTableStatus } }
                ).catch(() => {});
            }
            throw saveErr;
        }

        emitKitchenNewOrder({
            tableNumber: actualTableNumber,
            items: itemsToAdd,
            orderId: tableOrder._id
        });
        emitTableOrderUpdated(tableOrder);
        emitTableUpdated(claimedTable);

        await NotificationModel.create({
            title: `Bàn ${actualTableNumber} có món mới!`,
            message: `Nhân viên ${staffUser.name} vừa thêm ${itemsToAdd.length} món cho Bàn ${actualTableNumber}.`,
            type: 'NEW_ORDER',
            targetRole: 'CHEF',
            metadata: { tableNumber: actualTableNumber, orderId: tableOrder._id }
        }).catch((err) => console.error('Chef notification error:', err));

        return response.status(200).json({
            message: `Đã thêm ${itemsToAdd.length} món vào Bàn ${actualTableNumber}`,
            error: false,
            success: true,
            data: tableOrder
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi nhân viên thêm món');
    }
}

// 3. Staff ends table order (Bấm kết thúc đơn hàng -> Tạo mã QR thanh toán)
export async function endTableOrder(request, response) {
    try {
        const staffUser = request.user;
        if (!staffUser || !isStaff(staffUser.role)) {
            return response.status(403).json({
                message: 'Chỉ nhân viên mới có quyền kết thúc đơn hàng',
                error: true,
                success: false
            });
        }

        const { orderId } = request.body || {};
        if (!isValidObjectIdStr(orderId)) {
            return response.status(400).json({
                message: 'Mã đơn hàng bàn không hợp lệ',
                error: true,
                success: false
            });
        }

        const tableOrder = await TableOrderModel.findById(orderId).populate('items.productId', 'name image price');
        if (!tableOrder) {
            return response.status(404).json({
                message: 'Không tìm thấy đơn hàng bàn',
                error: true,
                success: false
            });
        }

        if (!canTransitionTableOrderStatus(tableOrder.status, 'ending')) {
            return response.status(400).json({
                message: tableOrder.status === 'paid'
                    ? 'Đơn hàng này đã được thanh toán hoàn tất trước đó'
                    : 'Đơn hàng này đã bị hủy',
                error: true,
                success: false
            });
        }

        await recalculateTableOrderTotals(tableOrder);

        const recalculatedFields = {
            subTotal: tableOrder.subTotal,
            voucherDiscount: tableOrder.voucherDiscount,
            depositAmount: tableOrder.depositAmount,
            bookingId: tableOrder.bookingId ?? null,
            voucherId: tableOrder.voucherId ?? null,
            voucherCode: tableOrder.voucherCode ?? null,
            customerName: tableOrder.customerName,
            customerPhone: tableOrder.customerPhone,
            userId: tableOrder.userId ?? null,
            total: tableOrder.total,
        };

        const now = new Date();
        const transferAmount = getTestAmount(tableOrder.total);
        const existingCode =
            (tableOrder.paymentId && tableOrder.paymentId.startsWith('RSH'))
                ? tableOrder.paymentId
                : null;

        let updatedOrder = null;
        let paymentCode = existingCode;
        let qrUrl = '';

        if (!existingCode) {
            // Only ONE concurrent request can atomically initialize paymentId on an active/ending order
            const candidateCode = await getUniquePaymentCode();
            const candidateQrUrl = tableOrder.total > 0 ? generateVietQR(transferAmount, candidateCode) : '';
            updatedOrder = await TableOrderModel.findOneAndUpdate(
                {
                    _id: orderId,
                    status: { $in: ['active', 'ending'] },
                    $or: [
                        { paymentId: { $exists: false } },
                        { paymentId: null },
                        { paymentId: '' },
                        { paymentId: { $not: /^RSH/ } },
                    ],
                },
                {
                    $set: {
                        ...recalculatedFields,
                        status: 'ending',
                        endedAt: now,
                        endedBy: request.userId,
                        paymentId: candidateCode,
                        paymentQrUrl: candidateQrUrl,
                        paymentMethod: null,
                    },
                },
                { new: true }
            ).populate('items.productId', 'name image price');

            if (updatedOrder) {
                paymentCode = candidateCode;
                qrUrl = candidateQrUrl;
            }
        }

        if (!updatedOrder) {
            // Either paymentId was already set (including by a concurrent endTableOrder) or order status changed
            const latest = await TableOrderModel.findById(orderId)
                .select('status paymentId')
                .lean();
            if (!latest) {
                return response.status(404).json({
                    message: 'Không tìm thấy đơn hàng bàn',
                    error: true,
                    success: false
                });
            }
            if (latest.status === 'paid' || latest.status === 'cancelled') {
                return response.status(400).json({
                    message: latest.status === 'paid'
                        ? 'Đơn hàng này đã được thanh toán hoàn tất trước đó'
                        : 'Đơn hàng này đã bị hủy',
                    error: true,
                    success: false
                });
            }

            paymentCode =
                (latest.paymentId && latest.paymentId.startsWith('RSH'))
                    ? latest.paymentId
                    : await getUniquePaymentCode();
            qrUrl = tableOrder.total > 0 ? generateVietQR(transferAmount, paymentCode) : '';

            updatedOrder = await TableOrderModel.findOneAndUpdate(
                {
                    _id: orderId,
                    status: { $in: ['active', 'ending'] },
                    ...(latest.paymentId
                        ? { paymentId: latest.paymentId }
                        : {
                            $or: [
                                { paymentId: { $exists: false } },
                                { paymentId: null },
                                { paymentId: '' },
                            ],
                        }),
                },
                {
                    $set: {
                        ...recalculatedFields,
                        status: 'ending',
                        endedAt: now,
                        endedBy: request.userId,
                        paymentId: paymentCode,
                        paymentQrUrl: qrUrl,
                        paymentMethod: null,
                    },
                },
                { new: true }
            ).populate('items.productId', 'name image price');

            if (!updatedOrder) {
                return response.status(409).json({
                    message: 'Đơn hàng bàn vừa thay đổi trạng thái, vui lòng tải lại',
                    error: true,
                    success: false
                });
            }
        }

        emitTableOrderUpdated(updatedOrder);

        const paymentConfig = getPublicPaymentConfig();
        return response.status(200).json({
            message: `Đã tạo hóa đơn Bàn ${updatedOrder.tableNumber}. Khách có thể thanh toán tiền mặt hoặc quét mã VietQR.`,
            error: false,
            success: true,
            data: {
                tableOrder: updatedOrder,
                qrUrl,
                paymentCode,
                total: updatedOrder.total,
                transferAmount,
                tableNumber: updatedOrder.tableNumber,
                ...(paymentConfig.configured
                    ? {
                        bankCode: paymentConfig.bankCode,
                        bankName: paymentConfig.bankName,
                        accountNumber: paymentConfig.accountNumber,
                        accountName: paymentConfig.accountName,
                    }
                    : {}),
            }
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi kết thúc đơn hàng');
    }
}

// 4. Staff confirms customer payment (Xác nhận thanh toán của khách)
export async function confirmTableOrderPayment(request, response) {
    try {
        const staffUser = request.user;
        if (!staffUser || !isStaff(staffUser.role)) {
            return response.status(403).json({
                message: 'Chỉ nhân viên mới có quyền xác nhận thanh toán',
                error: true,
                success: false
            });
        }

        const { orderId, paymentMethod = 'qr' } = request.body || {};

        if (typeof paymentMethod !== 'string' || !ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
            return response.status(400).json({
                message: 'Phương thức thanh toán không hợp lệ (chỉ chấp nhận cash, online, qr)',
                error: true,
                success: false
            });
        }

        if (!isValidObjectIdStr(orderId)) {
            return response.status(400).json({
                message: 'Mã đơn hàng bàn không hợp lệ',
                error: true,
                success: false
            });
        }

        const existingMeta = await TableOrderModel.findById(orderId)
            .select('_id status paymentId')
            .lean();
        if (!existingMeta) {
            return response.status(404).json({
                message: 'Không tìm thấy đơn hàng bàn',
                error: true,
                success: false
            });
        }

        if (!canTransitionTableOrderStatus(existingMeta.status, 'paid')) {
            return response.status(409).json({
                message: 'Đơn hàng bàn này đã được thanh toán hoặc đã hủy',
                error: true,
                success: false
            });
        }

        const fallbackPaymentId =
            (existingMeta.paymentId && existingMeta.paymentId.startsWith('RSH'))
                ? existingMeta.paymentId
                : await getUniquePaymentCode();

        let claimedOrder = null;
        let completedBooking = null;
        let releasedTable = null;

        await runTransactionWithRetry(async (session) => {
            claimedOrder = null;
            completedBooking = null;
            releasedTable = null;

            const currentMeta = await TableOrderModel.findOne({
                _id: orderId,
                status: { $in: ['active', 'ending'] }
            })
                .select('paymentId')
                .session(session)
                .lean();

            if (!currentMeta) {
                const conflictErr = new Error('Đơn hàng bàn này đã được thanh toán hoặc đã hủy');
                conflictErr.statusCode = 409;
                throw conflictErr;
            }

            // Preserve any RSH paymentId concurrently set by endTableOrder
            const finalPaymentId =
                (currentMeta.paymentId && currentMeta.paymentId.startsWith('RSH'))
                    ? currentMeta.paymentId
                    : fallbackPaymentId;

            const paidAt = new Date();
            claimedOrder = await TableOrderModel.findOneAndUpdate(
                { _id: orderId, status: { $in: ['active', 'ending'] } },
                {
                    $set: {
                        status: 'paid',
                        paidAt,
                        paymentMethod,
                        paymentId: finalPaymentId,
                        paymentRequest: { requested: false, requestedAt: null, preference: 'any' }
                    }
                },
                { session, new: true }
            );

            if (!claimedOrder) {
                const conflictErr = new Error('Đơn hàng bàn này đã được thanh toán hoặc đã hủy');
                conflictErr.statusCode = 409;
                throw conflictErr;
            }

            if (!Array.isArray(claimedOrder.items) || claimedOrder.items.length === 0) {
                const emptyErr = new Error('Đơn hàng bàn không có món ăn nào');
                emptyErr.statusCode = 400;
                throw emptyErr;
            }

            const hadVoucher = Boolean(claimedOrder.voucherId || claimedOrder.voucherCode);

            await recalculateTableOrderTotals(claimedOrder, session);

            const customerUserId = await resolveCustomerUserIdForTableOrder(claimedOrder, session); // NEVER fallback to staffUserId
            if (customerUserId && !claimedOrder.userId) {
                claimedOrder.userId = customerUserId;
            }

            if (hadVoucher && !claimedOrder.voucherId && !claimedOrder.voucherCode) {
                const voucherErr = new Error('Mã giảm giá đã hết lượt sử dụng, đã được sử dụng hoặc đã hết hạn');
                voucherErr.statusCode = 409;
                throw voucherErr;
            }

            // Atomically check & record voucher usage inside transaction
            if (claimedOrder.voucherId || claimedOrder.voucherCode) {
                const now = new Date();
                const updatedVoucher = await VoucherModel.findOneAndUpdate(
                    {
                        ...(claimedOrder.voucherId
                            ? { _id: claimedOrder.voucherId }
                            : { code: claimedOrder.voucherCode }),
                        isActive: true,
                        startDate: { $lte: now },
                        endDate: { $gte: now },
                        $or: [
                            { usageLimit: null },
                            { usageLimit: -1 },
                            { $expr: { $gt: ['$usageLimit', '$usageCount'] } }
                        ],
                        ...(customerUserId ? { usersUsed: { $ne: customerUserId } } : {})
                    },
                    {
                        $inc: { usageCount: 1 },
                        ...(customerUserId ? { $addToSet: { usersUsed: customerUserId } } : {})
                    },
                    { session, new: true }
                );
                if (!updatedVoucher) {
                    const voucherErr = new Error('Mã giảm giá đã hết lượt sử dụng, đã được sử dụng hoặc đã hết hạn');
                    voucherErr.statusCode = 409;
                    throw voucherErr;
                }
            }

            // Persist recalculated totals via updateOne so legacy tableNumber-only docs (without tableId) never fail .save() validation
            await TableOrderModel.updateOne(
                { _id: claimedOrder._id },
                {
                    $set: {
                        subTotal: claimedOrder.subTotal,
                        voucherDiscount: claimedOrder.voucherDiscount,
                        depositAmount: claimedOrder.depositAmount,
                        bookingId: claimedOrder.bookingId ?? null,
                        voucherId: claimedOrder.voucherId ?? null,
                        voucherCode: claimedOrder.voucherCode ?? null,
                        customerName: claimedOrder.customerName,
                        customerPhone: claimedOrder.customerPhone,
                        userId: claimedOrder.userId ?? null,
                        total: claimedOrder.total
                    }
                },
                { session }
            );

            const itemPids = [
                ...new Set(
                    claimedOrder.items
                        .map((i) => (i.productId?._id || i.productId)?.toString())
                        .filter(Boolean)
                )
            ];
            const dbProds = await ProductModel.find({ _id: { $in: itemPids } })
                .select('_id image')
                .session(session)
                .lean();
            const prodImageMap = new Map(
                dbProds.map((p) => [
                    p._id.toString(),
                    Array.isArray(p.image) ? p.image : (p.image ? [p.image] : [])
                ])
            );

            // Reconcile proportional voucher & deposit rounding remainders so line totals sum to claimedOrder.total exactly
            const itemSubs = claimedOrder.items.map((i) => i.price * i.quantity);
            const voucherShares = allocateProportionalAmounts(itemSubs, claimedOrder.voucherDiscount || 0);
            const afterVoucherSubs = itemSubs.map((sub, idx) => sub - voucherShares[idx]);
            const depositShares = allocateProportionalAmounts(afterVoucherSubs, claimedOrder.depositAmount || 0);

            const orderRecords = claimedOrder.items.map((item, idx) => {
                const pid = (item.productId?._id || item.productId)?.toString();
                const itemSub = itemSubs[idx];
                const itemVoucherDisc = voucherShares[idx];
                const itemDepositDisc = depositShares[idx];
                const itemNetTotal = Math.max(0, itemSub - itemVoucherDisc - itemDepositDisc);

                return {
                    userId: customerUserId,
                    orderId: `ORD-${new mongoose.Types.ObjectId()}`,
                    productId: item.productId,
                    product_details: {
                        name: item.name,
                        image: prodImageMap.get(pid) || []
                    },
                    quantity: item.quantity,
                    selectedOptions: item.selectedOptions || [],
                    notes: item.notes || '',
                    payment_status: 'Đã thanh toán',
                    paymentMethod: claimedOrder.paymentMethod || paymentMethod,
                    paymentId: finalPaymentId,
                    customerContact: claimedOrder.customerName ? {
                        name: claimedOrder.customerName,
                        phone: claimedOrder.customerPhone || '',
                        email: ''
                    } : null,
                    subTotalAmt: itemSub,
                    totalAmt: itemNetTotal,
                    voucherId: claimedOrder.voucherId || null,
                    voucherCode: claimedOrder.voucherCode || null,
                    voucherDiscount: itemVoucherDisc,
                    bookingId: claimedOrder.bookingId || null,
                    depositAmount: itemDepositDisc,
                    status: 'completed',
                    isPaid: true,
                    paidAt,
                    tableNumber: claimedOrder.tableNumber,
                    orderType: 'dine_in'
                };
            });

            const createdOrders = await OrderModel.insertMany(orderRecords, { session });
            const createdOrderIds = createdOrders.map((o) => o._id);

            const stockUpdateResult = await updateProductStock(createdOrderIds, session);
            if (!stockUpdateResult.success) {
                const stockErr = new Error(stockUpdateResult.message);
                stockErr.statusCode = 400;
                throw stockErr;
            }

            completedBooking = await completeMatchingBookingForPaidTableOrder(claimedOrder, session);

            if (customerUserId) {
                await UserModel.updateOne(
                    { _id: customerUserId },
                    { $addToSet: { orderHistory: { $each: createdOrderIds } } },
                    { session }
                );
            }

            // Release table ONLY when all dishes are served AND no other active order exists (FUNC-TT27/28/29)
            const allItemsServed = claimedOrder.items.every((item) => item.status === 'served');
            const otherActiveFilter = buildOtherActiveTableOrderFilter(claimedOrder);
            const hasOtherActive = otherActiveFilter
                ? await TableOrderModel.exists(otherActiveFilter).session(session)
                : false;

            if (allItemsServed && !hasOtherActive) {
                if (claimedOrder.tableId) {
                    releasedTable = await TableModel.findOneAndUpdate(
                        { _id: claimedOrder.tableId, status: 'occupied' },
                        { $set: { status: 'available' } },
                        { session, new: true }
                    );
                } else if (claimedOrder.tableNumber) {
                    releasedTable = await TableModel.findOneAndUpdate(
                        { tableNumber: claimedOrder.tableNumber, status: 'occupied' },
                        { $set: { status: 'available' } },
                        { session, new: true }
                    );
                }
            }
        });

        // Emit socket events & notifications ONLY AFTER transaction commit
        if (completedBooking) {
            emitBookingUpdated(completedBooking);
        }
        emitTableOrderUpdated(claimedOrder);
        if (releasedTable) {
            emitTableUpdated(releasedTable);
        }

        const depositSurplus = Math.max(
            0,
            (Number(claimedOrder.depositAmount) || 0) -
                Math.max(0, (Number(claimedOrder.subTotal) || 0) - (Number(claimedOrder.voucherDiscount) || 0))
        );

        try {
            const paymentNotification = await NotificationModel.create({
                title: `Bàn ${claimedOrder.tableNumber} đã thanh toán!`,
                message:
                    depositSurplus > 0
                        ? `Đơn hàng Bàn ${claimedOrder.tableNumber} đã hoàn tất thanh toán (hoàn cọc thừa ${depositSurplus.toLocaleString('vi-VN')}đ cho khách) bởi nhân viên ${staffUser.name}.`
                        : `Đơn hàng Bàn ${claimedOrder.tableNumber} đã hoàn tất thanh toán (${claimedOrder.total.toLocaleString('vi-VN')}đ) bởi nhân viên ${staffUser.name}.`,
                type: 'PAYMENT',
                targetRole: 'ALL_STAFF',
                metadata: {
                    tableNumber: claimedOrder.tableNumber,
                    total: claimedOrder.total,
                    depositSurplus,
                }
            });
            emitNotification(paymentNotification);
        } catch (notifErr) {
            console.error('Post-commit payment notification error:', notifErr);
        }

        return response.status(200).json({
            message:
                depositSurplus > 0
                    ? `Đã xác nhận hoàn cọc thừa ${depositSurplus.toLocaleString('vi-VN')}đ và đóng Bàn ${claimedOrder.tableNumber}!`
                    : `Xác nhận thanh toán thành công cho Bàn ${claimedOrder.tableNumber}!`,
            error: false,
            success: true,
            data: claimedOrder,
            depositSurplus,
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi xác nhận thanh toán');
    }
}

// 5. Kitchen: Get list of dishes to cook
export async function getKitchenItems(request, response) {
    try {
        const user = request.user;
        if (!user || !['MANAGER', 'CHEF'].includes(user.role)) {
            return response.status(403).json({
                message: 'Chỉ đầu bếp và quản lý mới có quyền xem màn hình bếp',
                error: true,
                success: false
            });
        }

        const activeOrders = await TableOrderModel.find({
            $or: [
                { status: { $in: ['active', 'ending'] } },
                { status: 'paid', 'items.status': { $in: ['pending', 'cooking', 'done'] } }
            ]
        }).sort({ createdAt: 1 }).populate('items.productId', 'name image price category');

        const kitchenItems = [];
        for (const order of activeOrders) {
            for (const item of order.items) {
                if (item.status === 'served') continue;
                kitchenItems.push({
                    itemId: item._id,
                    orderId: order._id,
                    tableNumber: order.tableNumber,
                    tableId: order.tableId,
                    productId: item.productId?._id || item.productId,
                    name: item.name,
                    image: item.productId?.image || [],
                    price: item.price,
                    quantity: item.quantity,
                    selectedOptions: item.selectedOptions || [],
                    status: item.status || 'pending',
                    notes: item.notes || '',
                    addedAt: item.addedAt,
                    cookedAt: item.cookedAt,
                    servedAt: item.servedAt,
                    orderCreatedAt: order.createdAt
                });
            }
        }

        const statusPriority = { pending: 1, cooking: 2, done: 3, served: 4 };
        kitchenItems.sort((a, b) => {
            const priorityDiff = (statusPriority[a.status] || 5) - (statusPriority[b.status] || 5);
            if (priorityDiff !== 0) return priorityDiff;
            return new Date(a.addedAt) - new Date(b.addedAt);
        });

        return response.status(200).json({
            message: 'Lấy danh sách món bếp thành công',
            error: false,
            success: true,
            data: kitchenItems
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi lấy danh sách món');
    }
}

// 6. Kitchen: Update dish status (role-per-status & forward-only transitions for non-managers)
export async function updateKitchenItemStatus(request, response) {
    try {
        const user = request.user;
        if (!user || !['MANAGER', 'CHEF', 'WAITER', 'CASHIER'].includes(user.role)) {
            return response.status(403).json({
                message: 'Không có quyền cập nhật trạng thái món ăn',
                error: true,
                success: false
            });
        }

        const { orderId, itemId, status } = request.body || {};

        if (!orderId || !itemId || !status) {
            return response.status(400).json({
                message: 'Vui lòng cung cấp đầy đủ orderId, itemId và status',
                error: true,
                success: false
            });
        }

        if (!isValidObjectIdStr(orderId) || !isValidObjectIdStr(itemId)) {
            return response.status(400).json({
                message: 'orderId hoặc itemId không hợp lệ',
                error: true,
                success: false
            });
        }

        if (typeof status !== 'string' || !Object.prototype.hasOwnProperty.call(ITEM_STATUS_ORDER, status)) {
            return response.status(400).json({
                message: 'Trạng thái món không hợp lệ',
                error: true,
                success: false
            });
        }

        // Role-per-status authorization
        if ((status === 'cooking' || status === 'done') && !['CHEF', 'MANAGER'].includes(user.role)) {
            return response.status(403).json({
                message: 'Chỉ đầu bếp hoặc quản lý mới có quyền chuyển món sang trạng thái đang nấu hoặc hoàn tất',
                error: true,
                success: false
            });
        }
        if (status === 'served' && !['WAITER', 'CASHIER', 'MANAGER'].includes(user.role)) {
            return response.status(403).json({
                message: 'Chỉ nhân viên phục vụ, thu ngân hoặc quản lý mới có quyền đánh dấu đã phục vụ',
                error: true,
                success: false
            });
        }
        if (status === 'pending' && !['CHEF', 'MANAGER'].includes(user.role)) {
            return response.status(403).json({
                message: 'Chỉ đầu bếp hoặc quản lý mới có quyền đưa món về trạng thái chờ',
                error: true,
                success: false
            });
        }

        const tableOrder = await TableOrderModel.findById(orderId);
        if (!tableOrder) {
            return response.status(404).json({
                message: 'Không tìm thấy đơn hàng bàn',
                error: true,
                success: false
            });
        }

        if (tableOrder.status === 'cancelled') {
            return response.status(400).json({
                message: 'Không thể cập nhật món cho đơn hàng đã hủy',
                error: true,
                success: false
            });
        }

        const item = tableOrder.items.id(itemId);
        if (!item) {
            return response.status(404).json({
                message: 'Không tìm thấy món ăn trong đơn',
                error: true,
                success: false
            });
        }

        const previousStatus = item.status || 'pending';

        if (user.role !== 'MANAGER') {
            if (tableOrder.status === 'paid' && previousStatus === 'served') {
                return response.status(400).json({
                    message: 'Không thể thay đổi trạng thái món đã phục vụ trên đơn đã thanh toán',
                    error: true,
                    success: false
                });
            }
            if (ITEM_STATUS_ORDER[status] < ITEM_STATUS_ORDER[previousStatus]) {
                // PB14 AC #3: Cho phép Đầu bếp hoàn tác 1 bước trong bếp (cooking -> pending, done -> cooking) khi món chưa phục vụ & đơn chưa thanh toán
                const isChefKitchenUndo =
                    user.role === 'CHEF' &&
                    tableOrder.status !== 'paid' &&
                    ((previousStatus === 'cooking' && status === 'pending') ||
                        (previousStatus === 'done' && status === 'cooking'));
                if (!isChefKitchenUndo) {
                    return response.status(400).json({
                        message: `Không thể chuyển ngược trạng thái món từ "${previousStatus}" về "${status}"`,
                        error: true,
                        success: false
                    });
                }
            }
        }

        item.status = status;
        if (status === 'pending' || status === 'cooking') {
            item.cookedAt = null;
            item.servedAt = null;
        } else if (status === 'done') {
            if (previousStatus !== 'done' || !item.cookedAt) item.cookedAt = new Date();
            item.servedAt = null;
        } else if (status === 'served') {
            if (!item.cookedAt) item.cookedAt = new Date();
            if (previousStatus !== 'served' || !item.servedAt) item.servedAt = new Date();
        }

        await tableOrder.save();

        // If paid order's last unserved dish is now served, free table ONLY if no new guest occupies it and preserve maintenance
        if (tableOrder.status === 'paid' && tableOrder.items.every((i) => i.status === 'served')) {
            const otherActiveFilter = buildOtherActiveTableOrderFilter(tableOrder);
            if (otherActiveFilter) {
                const hasOtherActive = await TableOrderModel.exists(otherActiveFilter);
                if (!hasOtherActive) {
                    let released = null;
                    if (tableOrder.tableId) {
                        released = await TableModel.findOneAndUpdate(
                            { _id: tableOrder.tableId, status: 'occupied' },
                            { $set: { status: 'available' } },
                            { new: true }
                        );
                    } else if (tableOrder.tableNumber) {
                        released = await TableModel.findOneAndUpdate(
                            { tableNumber: tableOrder.tableNumber, status: 'occupied' },
                            { $set: { status: 'available' } },
                            { new: true }
                        );
                    }
                    if (released) emitTableUpdated(released);
                }
            }
        }

        // Notify staff ONLY when transitioning INTO 'done' from a different status
        if (status === 'done' && previousStatus !== 'done') {
            const alertMessage = `Món "${item.name}" (SL: ${item.quantity}) của Bàn ${tableOrder.tableNumber} đã hoàn tất! Vui lòng lấy món phục vụ cho khách.`;

            const newNotif = await NotificationModel.create({
                title: `Món ăn đã xong · Bàn ${tableOrder.tableNumber}`,
                message: alertMessage,
                type: 'DISH_DONE',
                sender: request.userId,
                targetRole: 'STAFF',
                metadata: {
                    tableNumber: tableOrder.tableNumber,
                    dishName: item.name,
                    quantity: item.quantity,
                    orderId: tableOrder._id,
                    itemId: item._id
                }
            });

            emitDishReady({
                tableNumber: tableOrder.tableNumber,
                dishName: item.name,
                quantity: item.quantity,
                orderId: tableOrder._id,
                itemId: item._id,
                message: alertMessage,
                notificationId: newNotif._id
            });
        }

        emitTableOrderUpdated(tableOrder);

        return response.status(200).json({
            message: `Cập nhật trạng thái món "${item.name}" thành ${status} thành công`,
            error: false,
            success: true,
            data: {
                itemId: item._id,
                orderId: tableOrder._id,
                status: item.status,
                cookedAt: item.cookedAt,
                servedAt: item.servedAt
            }
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi cập nhật trạng thái món');
    }
}

// 7. Cancel table order (staff)
export async function cancelTableOrder(request, response) {
    try {
        const user = request.user;
        if (!user || !isStaff(user.role)) {
            return response.status(403).json({
                message: 'Không có quyền hủy đơn',
                error: true,
                success: false
            });
        }

        const { orderId, tableId, tableNumber, cancelReason } = request.body || {};

        let cleanCancelReason = '';
        if (cancelReason !== undefined && cancelReason !== null) {
            if (typeof cancelReason !== 'string' || cancelReason.trim().length > MAX_NOTE_LEN) {
                return response.status(400).json({
                    message: `Lý do hủy đơn tối đa ${MAX_NOTE_LEN} ký tự`,
                    error: true,
                    success: false
                });
            }
            cleanCancelReason = cancelReason.trim();
        }

        const findQuery = { status: { $in: ['active', 'ending'] } };
        if (orderId !== undefined && orderId !== null && orderId !== '') {
            if (!isValidObjectIdStr(orderId)) {
                return response.status(400).json({
                    message: 'Mã đơn hàng bàn không hợp lệ',
                    error: true,
                    success: false
                });
            }
            findQuery._id = orderId;
        } else if (tableId !== undefined && tableId !== null && tableId !== '') {
            if (!isValidObjectIdStr(tableId)) {
                return response.status(400).json({
                    message: 'ID bàn không hợp lệ',
                    error: true,
                    success: false
                });
            }
            findQuery.tableId = tableId;
        } else if (tableNumber !== undefined && tableNumber !== null && tableNumber !== '') {
            if (typeof tableNumber !== 'string' || !tableNumber.trim()) {
                return response.status(400).json({
                    message: 'Số bàn không hợp lệ',
                    error: true,
                    success: false
                });
            }
            findQuery.tableNumber = tableNumber.toUpperCase().trim();
        } else {
            return response.status(400).json({
                message: 'Vui lòng cung cấp orderId hoặc tableId/tableNumber',
                error: true,
                success: false
            });
        }

        const existing = await TableOrderModel.findOne(findQuery)
            .select('_id items.status tableId tableNumber')
            .lean();
        if (!existing) {
            return response.status(404).json({
                message: 'Không tìm thấy đơn hàng',
                error: true,
                success: false
            });
        }

        const hasInProgressFood = (existing.items || []).some((i) =>
            ['cooking', 'done', 'served'].includes(i.status)
        );
        if (hasInProgressFood && user.role !== 'MANAGER') {
            return response.status(400).json({
                message: 'Không thể hủy đơn khi bếp đã chế biến hoặc đã phục vụ món. Vui lòng liên hệ Quản lý.',
                error: true,
                success: false
            });
        }

        const atomicFilter = {
            _id: existing._id,
            status: { $in: ['active', 'ending'] },
            ...(user.role !== 'MANAGER'
                ? { 'items.status': { $nin: ['cooking', 'done', 'served'] } }
                : {})
        };

        const cancelledOrder = await TableOrderModel.findOneAndUpdate(
            atomicFilter,
            {
                $set: {
                    status: 'cancelled',
                    cancelledBy: request.userId,
                    cancelledAt: new Date(),
                    cancelReason: cleanCancelReason
                }
            },
            { new: true }
        );

        if (!cancelledOrder) {
            return response.status(409).json({
                message: 'Đơn hàng đã thay đổi trạng thái hoặc bếp vừa bắt đầu chế biến, vui lòng thử lại',
                error: true,
                success: false
            });
        }

        const otherActiveFilter = buildOtherActiveTableOrderFilter(cancelledOrder);
        if (otherActiveFilter) {
            const hasOtherActive = await TableOrderModel.exists(otherActiveFilter);
            if (!hasOtherActive) {
                let released = null;
                if (cancelledOrder.tableId) {
                    released = await TableModel.findOneAndUpdate(
                        { _id: cancelledOrder.tableId, status: 'occupied' },
                        { $set: { status: 'available' } },
                        { new: true }
                    );
                } else if (cancelledOrder.tableNumber) {
                    released = await TableModel.findOneAndUpdate(
                        { tableNumber: cancelledOrder.tableNumber, status: 'occupied' },
                        { $set: { status: 'available' } },
                        { new: true }
                    );
                }
                if (released) emitTableUpdated(released);
            }
        }

        emitTableOrderUpdated(cancelledOrder);

        return response.status(200).json({
            message: 'Đã hủy đơn hàng',
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi hủy đơn');
    }
}

// 11. Get all active and ending table orders (For Staff & Managers)
export async function getAllActiveTableOrders(request, response) {
    try {
        const user = request.user;
        if (!user || !isStaff(user.role)) {
            return response.status(403).json({
                message: 'Không có quyền truy cập',
                error: true,
                success: false
            });
        }

        const tableOrders = await TableOrderModel.find({
            status: { $in: ['active', 'ending'] }
        }).sort({ updatedAt: -1 }).populate('items.productId', 'name image price');

        return response.status(200).json({
            message: 'Lấy danh sách đơn hàng thành công',
            error: false,
            success: true,
            data: tableOrders
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi lấy danh sách đơn hàng');
    }
}

/**
 * Khách hàng theo dõi tiến độ chế biến món ăn thời gian thực
 */
export async function getCustomerActiveDishes(request, response) {
    try {
        const { tableId, tableNumber, orderId } = request.query || {};
        const userId = request.userId;
        const callerRole = request.user?.role;
        const callerIsStaff = isStaff(callerRole) || callerRole === 'CHEF';

        if (orderId !== undefined && orderId !== '' && !isValidObjectIdStr(orderId)) {
            return response.status(400).json({
                message: 'Mã đơn hàng bàn không hợp lệ',
                error: true,
                success: false
            });
        }
        if (tableId !== undefined && tableId !== '' && !isValidObjectIdStr(tableId)) {
            return response.status(400).json({
                message: 'ID bàn không hợp lệ',
                error: true,
                success: false
            });
        }
        if (tableNumber !== undefined && typeof tableNumber !== 'string') {
            return response.status(400).json({
                message: 'Số bàn không hợp lệ',
                error: true,
                success: false
            });
        }

        const query = { status: { $in: ['active', 'ending'] } };
        if (callerIsStaff) {
            if (orderId) {
                query._id = orderId;
            } else if (tableId) {
                query.tableId = tableId;
            } else if (tableNumber && tableNumber.trim()) {
                query.tableNumber = tableNumber.toUpperCase().trim();
            } else if (userId) {
                query.userId = userId;
            }
        } else {
            // Regular USER: only see their own active tableOrders or ones linked to their own confirmed bookings
            const bookingOwnerOr = buildCustomerBookingOwnerOr(userId, request.user);
            const myConfirmedBookings = bookingOwnerOr.length > 0
                ? await BookingModel.find({
                    status: 'confirmed',
                    $or: bookingOwnerOr
                })
                    .select('_id')
                    .lean()
                : [];
            const myBookingIds = myConfirmedBookings.map((b) => b._id);

            if (myBookingIds.length > 0) {
                query.$or = [
                    { userId },
                    { bookingId: { $in: myBookingIds } }
                ];
            } else {
                query.userId = userId;
            }

            if (orderId) {
                query._id = orderId;
            } else if (tableId) {
                query.tableId = tableId;
            } else if (tableNumber && tableNumber.trim()) {
                query.tableNumber = tableNumber.toUpperCase().trim();
            }
        }

        const activeOrders = await TableOrderModel.find(query)
            .sort({ createdAt: -1 })
            .populate('items.productId', 'name i18n image price');

        if (!activeOrders || activeOrders.length === 0) {
            return response.status(200).json({
                message: 'Không có đơn món nào đang hoạt động',
                data: null,
                activeOrders: [],
                error: false,
                success: true
            });
        }

        const formatOrderPayload = (ord) => ({
            orderId: ord._id,
            tableId: ord.tableId,
            tableNumber: ord.tableNumber,
            orderStatus: ord.status,
            paymentRequest: ord.paymentRequest,
            subTotal: ord.subTotal,
            total: ord.total,
            depositAmount: ord.depositAmount || 0,
            voucherDiscount: ord.voucherDiscount || 0,
            voucherCode: ord.voucherCode || '',
            createdAt: ord.createdAt,
            updatedAt: ord.updatedAt,
            items: (ord.items || []).map((item) => ({
                itemId: item._id,
                productId: item.productId?._id || item.productId,
                name: item.name,
                i18n: item.productId?.i18n || undefined,
                image: item.productId?.image || [],
                price: item.price,
                quantity: item.quantity,
                selectedOptions: item.selectedOptions || [],
                status: item.status || 'pending',
                notes: item.notes || '',
                addedAt: item.addedAt,
                cookedAt: item.cookedAt,
                servedAt: item.servedAt
            }))
        });

        const formattedOrders = activeOrders.map(formatOrderPayload);

        return response.status(200).json({
            message: 'Lấy tiến độ món ăn thành công',
            data: formattedOrders[0],
            activeOrders: formattedOrders,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi lấy tiến độ món ăn');
    }
}

// 12. Customer places table order (Gửi món tới bếp - Chưa thanh toán ngay)
export async function customerPlaceTableOrder(request, response) {
    let idempotencyRecordId = null;
    try {
        const userId = request.userId;
        const user = request.user;
        const callerIsStaff = Boolean(user && isStaff(user.role));

        const { tableNumber, tableId, items, voucherCode } = request.body || {};

        const rawIdempotencyKey = request.headers?.['idempotency-key'];
        let idempotencyKey = null;
        if (rawIdempotencyKey !== undefined && rawIdempotencyKey !== null && String(rawIdempotencyKey).trim() !== '') {
            const trimmedKey = String(rawIdempotencyKey).trim();
            if (!IDEMPOTENCY_KEY_REGEX.test(trimmedKey)) {
                return response.status(400).json({
                    message: 'Idempotency-Key không hợp lệ (8-128 ký tự gồm chữ, số, _, ., :, -)',
                    error: true,
                    success: false
                });
            }
            idempotencyKey = `table_order:${trimmedKey}`;
        }

        if (voucherCode !== undefined && voucherCode !== null && typeof voucherCode !== 'string') {
            return response.status(400).json({
                message: 'Mã giảm giá không hợp lệ',
                error: true,
                success: false
            });
        }

        const resolved = await resolveTargetTable(tableId, tableNumber);
        if (resolved.status) {
            return response.status(resolved.status).json({
                message: resolved.message,
                error: true,
                success: false
            });
        }
        const targetTable = resolved.table;

        if (targetTable.status === 'maintenance' || targetTable.isActive === false) {
            return response.status(409).json({
                message: `Bàn ${targetTable.tableNumber} đang bảo trì hoặc ngừng phục vụ, vui lòng chọn bàn khác`,
                error: true,
                success: false
            });
        }

        const actualTableNumber = targetTable.tableNumber.toUpperCase().trim();
        const actualTableId = targetTable._id;

        let tableOrder = await TableOrderModel.findOne({
            $or: [
                { tableId: actualTableId, status: { $in: ['active', 'ending'] } },
                { tableNumber: actualTableNumber, status: { $in: ['active', 'ending'] } }
            ]
        });

        const bookingOwnerOr = callerIsStaff ? [] : buildCustomerBookingOwnerOr(userId, user);

        // Fail closed for non-staff on ANY existing TableOrder not owned by caller (allows orders linked to caller's own confirmed booking)
        if (tableOrder && !callerIsStaff) {
            const directOwner = Boolean(
                tableOrder.userId && userId && tableOrder.userId.toString() === userId.toString()
            );
            const bookingOwner = Boolean(
                !directOwner &&
                tableOrder.bookingId &&
                bookingOwnerOr.length > 0 &&
                (await BookingModel.exists({
                    _id: tableOrder.bookingId,
                    status: 'confirmed',
                    $or: bookingOwnerOr
                }))
            );
            if (!directOwner && !bookingOwner) {
                return response.status(403).json({
                    message: 'Bàn này đang phục vụ khách khác. Vui lòng liên hệ nhân viên để được hỗ trợ.',
                    error: true,
                    success: false
                });
            }
            if (bookingOwner && !tableOrder.userId) {
                tableOrder.userId = userId;
                if (!tableOrder.customerName && user?.name) tableOrder.customerName = user.name;
                if (!tableOrder.customerPhone && user?.mobile) tableOrder.customerPhone = user.mobile;
            }
        }

        // Prevent non-staff from placing an order on a reserved table without owning today's reservation
        if (!tableOrder && !callerIsStaff && targetTable.status === 'reserved') {
            const { todayStr } = getVietnamNowParts();
            const startOfDay = new Date(`${todayStr}T00:00:00.000+07:00`);
            const endOfDay = new Date(`${todayStr}T23:59:59.999+07:00`);
            const ownsReservation = Boolean(
                bookingOwnerOr.length > 0 &&
                (await BookingModel.exists({
                    tableId: actualTableId,
                    bookingDate: { $gte: startOfDay, $lte: endOfDay },
                    status: 'confirmed',
                    $or: bookingOwnerOr
                }))
            );
            if (!ownsReservation) {
                return response.status(403).json({
                    message: `Bàn ${actualTableNumber} đã được đặt trước. Vui lòng liên hệ nhân viên để được hỗ trợ.`,
                    error: true,
                    success: false
                });
            }
        }

        const built = await validateAndBuildItems(items, tableOrder?.items || []);
        if (built.status) {
            return response.status(built.status).json({
                message: built.message,
                error: true,
                success: false
            });
        }
        const { itemsToAdd } = built;

        // Build draft order in memory BEFORE mutating table status so failed voucher checks never leave table occupied
        if (tableOrder) {
            tableOrder.items.push(...itemsToAdd);
            tableOrder.status = 'active';
            tableOrder.paymentQrUrl = '';
            tableOrder.endedAt = null;
            tableOrder.endedBy = null;
            if (tableOrder.paymentRequest) {
                tableOrder.paymentRequest.requested = false;
                tableOrder.paymentRequest.requestedAt = null;
            }
        } else {
            tableOrder = new TableOrderModel({
                tableId: actualTableId,
                tableNumber: actualTableNumber,
                userId: callerIsStaff ? null : (userId || null),
                customerName: callerIsStaff ? '' : (user?.name || ''),
                customerPhone: callerIsStaff ? '' : (user?.mobile || ''),
                items: itemsToAdd,
                subTotal: 0,
                total: 0,
                status: 'active'
            });
        }

        const effectiveCustomerId = tableOrder.userId || (callerIsStaff ? null : userId);

        if (voucherCode && voucherCode.trim()) {
            const now = new Date();
            const voucher = await VoucherModel.findOne({
                code: voucherCode.toUpperCase().trim(),
                isActive: true,
                startDate: { $lte: now },
                endDate: { $gte: now },
                $or: [
                    { usageLimit: null },
                    { usageLimit: -1 },
                    { $expr: { $gt: ['$usageLimit', '$usageCount'] } }
                ]
            });

            if (!voucher) {
                return response.status(400).json({
                    message: 'Mã giảm giá không hợp lệ, đã hết hạn hoặc đã hết lượt sử dụng',
                    error: true,
                    success: false
                });
            }

            if (
                effectiveCustomerId &&
                Array.isArray(voucher.usersUsed) &&
                voucher.usersUsed.some((id) => id.toString() === effectiveCustomerId.toString())
            ) {
                return response.status(400).json({
                    message: 'Bạn đã sử dụng mã giảm giá này trước đó',
                    error: true,
                    success: false
                });
            }

            if (voucher.isFirstTimeCustomer) {
                if (!effectiveCustomerId) {
                    return response.status(400).json({
                        message: 'Mã giảm giá này chỉ dành cho khách hàng mới',
                        error: true,
                        success: false
                    });
                }
                const priorOrders = await OrderModel.countDocuments({
                    userId: effectiveCustomerId,
                    isTemporary: { $ne: true },
                    status: { $ne: 'cancelled' },
                    payment_status: { $ne: 'Đã hủy' }
                });
                if (priorOrders > 0) {
                    return response.status(400).json({
                        message: 'Mã giảm giá này chỉ dành cho khách hàng mới',
                        error: true,
                        success: false
                    });
                }
            }

            const newSubTotal = tableOrder.items.reduce((s, i) => s + i.price * i.quantity, 0);
            if (newSubTotal < (voucher.minOrderValue || 0)) {
                return response.status(400).json({
                    message: `Đơn hàng cần tối thiểu ${(voucher.minOrderValue || 0).toLocaleString('vi-VN')}đ để dùng voucher này`,
                    error: true,
                    success: false
                });
            }

            if (!voucher.applyForAllProducts) {
                const vProducts = (voucher.products || []).map((p) => p.toString());
                const vCategories = (voucher.categories || []).map((c) => c.toString());
                if (vProducts.length === 0 && vCategories.length === 0) {
                    return response.status(400).json({
                        message: 'Mã giảm giá không áp dụng cho các món trong đơn',
                        error: true,
                        success: false
                    });
                }

                let productCatMap = new Map();
                if (vCategories.length > 0) {
                    const orderProdIds = tableOrder.items
                        .map((i) => i.productId?._id || i.productId)
                        .filter(Boolean);
                    const dbProds = await ProductModel.find({ _id: { $in: orderProdIds } })
                        .select('_id category')
                        .lean();
                    productCatMap = new Map(
                        dbProds.map((p) => [
                            p._id.toString(),
                            Array.isArray(p.category) ? p.category.map((c) => c.toString()) : []
                        ])
                    );
                }

                const hasEligible = tableOrder.items.some((i) => {
                    const pid = (i.productId?._id || i.productId || '').toString();
                    const catIds = productCatMap.get(pid) || [];
                    return vProducts.includes(pid) || catIds.some((cid) => vCategories.includes(cid));
                });
                if (!hasEligible) {
                    return response.status(400).json({
                        message: 'Mã giảm giá không áp dụng cho các món trong đơn',
                        error: true,
                        success: false
                    });
                }
            }

            tableOrder.voucherId = voucher._id;
            tableOrder.voucherCode = voucher.code;
        }

        const isNewCustomerOrder = tableOrder.isNew;
        await recalculateTableOrderTotals(tableOrder);

        // Atomic Idempotency-Key guard right before mutating DB so failed validations never consume keys (FUNC-DM13)
        if (idempotencyKey && userId) {
            const requestHash = hashToken(JSON.stringify({
                tableId: String(actualTableId),
                voucherCode: typeof voucherCode === 'string' ? voucherCode.trim().toUpperCase() : '',
                items: itemsToAdd.map((i) => ({
                    p: String(i.productId),
                    q: i.quantity,
                    n: i.notes || '',
                    o: i.selectedOptions || [],
                })),
            }));
            const claim = await claimCheckoutIdempotencyKey({
                userId,
                key: idempotencyKey,
                requestHash,
            });
            if (claim.action === 'replay') {
                if (typeof response.setHeader === 'function') {
                    response.setHeader('Idempotency-Replayed', 'true');
                }
                return response.status(claim.status || 200).json(claim.payload);
            }
            if (claim.action === 'conflict') {
                return response.status(claim.status || 409).json(claim.payload);
            }
            idempotencyRecordId = claim.recordId;
        }

        // Atomic guard against concurrent switch to maintenance/inactive before committing order
        const previousTableStatus = targetTable.status;
        const claimedTable = await TableModel.findOneAndUpdate(
            { _id: actualTableId, isActive: { $ne: false }, status: { $ne: 'maintenance' } },
            { $set: { status: 'occupied' } },
            { new: true }
        );
        if (!claimedTable) {
            await markCheckoutIdempotencyFailed(idempotencyRecordId);
            return response.status(409).json({
                message: `Bàn ${actualTableNumber} đang bảo trì hoặc ngừng phục vụ, vui lòng chọn bàn khác`,
                error: true,
                success: false
            });
        }

        try {
            await tableOrder.save();
        } catch (saveErr) {
            if (isNewCustomerOrder && previousTableStatus !== 'occupied') {
                await TableModel.updateOne(
                    { _id: actualTableId, status: 'occupied' },
                    { $set: { status: previousTableStatus } }
                ).catch(() => {});
            }
            throw saveErr;
        }

        emitKitchenNewOrder({
            tableNumber: actualTableNumber,
            items: itemsToAdd,
            orderId: tableOrder._id
        });
        emitTableOrderUpdated(tableOrder);
        emitTableUpdated(claimedTable);

        try {
            await NotificationModel.create({
                title: `🍳 Bàn ${actualTableNumber} có món mới!`,
                message: `Khách hàng vừa gửi đơn đặt ${itemsToAdd.length} món cho Bàn ${actualTableNumber}.`,
                type: 'NEW_ORDER',
                sender: userId,
                targetRole: 'CHEF',
                metadata: { tableNumber: actualTableNumber, orderId: tableOrder._id, count: itemsToAdd.length }
            });

            const staffNotification = await NotificationModel.create({
                title: `🍽️ Bàn ${actualTableNumber} vừa đặt món`,
                message: `Khách tại Bàn ${actualTableNumber} vừa đặt ${itemsToAdd.length} món mới gửi tới bếp.`,
                type: 'NEW_ORDER',
                sender: userId,
                targetRole: 'STAFF',
                metadata: { tableNumber: actualTableNumber, orderId: tableOrder._id }
            });
            emitNotification(staffNotification);
        } catch (notifErr) {
            console.error('Error creating notifications for new order:', notifErr);
        }

        if (userId && !callerIsStaff) {
            try {
                const explicitCartIds = items
                    .map((i) => i.cartItemId)
                    .filter((id) => isValidObjectIdStr(id));
                if (explicitCartIds.length > 0) {
                    await CartProductModel.deleteMany({ userId, _id: { $in: explicitCartIds } });
                    await UserModel.updateOne(
                        { _id: userId },
                        { $pull: { shopping_cart: { $in: explicitCartIds } } }
                    );
                } else {
                    const productIds = itemsToAdd.map((i) => i.productId);
                    const matchedCart = await CartProductModel.find({ userId, productId: { $in: productIds } })
                        .select('_id')
                        .lean();
                    const matchedIds = matchedCart.map((c) => c._id);
                    if (matchedIds.length > 0) {
                        await CartProductModel.deleteMany({ _id: { $in: matchedIds } });
                        await UserModel.updateOne(
                            { _id: userId },
                            { $pull: { shopping_cart: { $in: matchedIds } } }
                        );
                    }
                }
            } catch (cartErr) {
                console.error('Error removing cart items:', cartErr);
            }
        }

        const responsePayload = {
            message: `Đã gửi ${itemsToAdd.length} món tới bếp cho Bàn ${actualTableNumber}!`,
            error: false,
            success: true,
            data: tableOrder
        };
        await markCheckoutIdempotencyCompleted(idempotencyRecordId, 200, responsePayload);

        return response.status(200).json(responsePayload);
    } catch (error) {
        await markCheckoutIdempotencyFailed(idempotencyRecordId);
        return handleControllerError(response, error, 'Lỗi khi đặt món');
    }
}

// 13. Customer requests payment (Khách bấm yêu cầu thanh toán -> Báo nhân viên tới bàn in bill)
export async function customerRequestPayment(request, response) {
    try {
        const userId = request.userId;
        const callerIsStaff = isStaff(request.user?.role);
        const { orderId, tableNumber, preference = 'any' } = request.body || {};

        if (typeof preference !== 'string' || !ALLOWED_PAYMENT_PREFS.includes(preference)) {
            return response.status(400).json({
                message: 'Phương thức thanh toán ưu tiên không hợp lệ (chỉ chấp nhận any, cash, qr)',
                error: true,
                success: false
            });
        }

        const query = { status: { $in: ['active', 'ending'] } };
        if (orderId !== undefined && orderId !== null && orderId !== '') {
            if (!isValidObjectIdStr(orderId)) {
                return response.status(400).json({
                    message: 'Mã đơn hàng bàn không hợp lệ',
                    error: true,
                    success: false
                });
            }
            query._id = orderId;
        } else if (tableNumber !== undefined && tableNumber !== null && tableNumber !== '') {
            if (typeof tableNumber !== 'string' || !tableNumber.trim()) {
                return response.status(400).json({
                    message: 'Số bàn không hợp lệ',
                    error: true,
                    success: false
                });
            }
            query.tableNumber = tableNumber.toUpperCase().trim();
        } else if (userId) {
            query.userId = userId;
        } else {
            return response.status(400).json({
                message: 'Vui lòng cung cấp orderId hoặc số bàn',
                error: true,
                success: false
            });
        }

        const tableOrder = await TableOrderModel.findOne(query);
        if (!tableOrder) {
            return response.status(404).json({
                message: 'Không tìm thấy đơn hàng bàn đang hoạt động',
                error: true,
                success: false
            });
        }

        // Fail closed for non-staff on ANY order not owned by caller (allows orders linked to caller's own confirmed booking)
        if (!callerIsStaff) {
            const directOwner = Boolean(
                tableOrder.userId && userId && tableOrder.userId.toString() === userId.toString()
            );
            const bookingOwnerOr = buildCustomerBookingOwnerOr(userId, request.user);
            const bookingOwner = Boolean(
                !directOwner &&
                tableOrder.bookingId &&
                bookingOwnerOr.length > 0 &&
                (await BookingModel.exists({
                    _id: tableOrder.bookingId,
                    status: 'confirmed',
                    $or: bookingOwnerOr
                }))
            );
            if (!directOwner && !bookingOwner) {
                return response.status(403).json({
                    message: 'Bàn này đang phục vụ khách khác. Vui lòng liên hệ nhân viên để được hỗ trợ.',
                    error: true,
                    success: false
                });
            }
            if (bookingOwner && !tableOrder.userId) {
                tableOrder.userId = userId;
                if (!tableOrder.customerName && request.user?.name) tableOrder.customerName = request.user.name;
                if (!tableOrder.customerPhone && request.user?.mobile) tableOrder.customerPhone = request.user.mobile;
            }
        }

        tableOrder.paymentRequest = {
            requested: true,
            requestedAt: new Date(),
            preference
        };
        await tableOrder.save();

        emitTableOrderUpdated(tableOrder);

        const prefText = preference === 'cash'
            ? ' (Khách muốn trả tiền mặt)'
            : preference === 'qr'
                ? ' (Khách muốn quét mã QR / VietQR)'
                : '';

        const paymentReqNotification = await NotificationModel.create({
            title: `🔔 Bàn ${tableOrder.tableNumber} yêu cầu thanh toán!`,
            message: `Khách hàng tại Bàn ${tableOrder.tableNumber} đã dùng bữa xong và yêu cầu thanh toán (Hóa đơn: ${(tableOrder.total || 0).toLocaleString('vi-VN')}đ)${prefText}. Vui lòng tới bàn và in bill.`,
            type: 'PAYMENT_REQUEST',
            sender: userId,
            targetRole: 'STAFF',
            metadata: {
                tableNumber: tableOrder.tableNumber,
                orderId: tableOrder._id,
                total: tableOrder.total,
                preference
            }
        });
        emitNotification(paymentReqNotification);

        return response.status(200).json({
            message: `Đã gửi yêu cầu thanh toán tới nhân viên cho Bàn ${tableOrder.tableNumber}. Nhân viên sẽ tới bàn in bill cho bạn ngay!`,
            error: false,
            success: true,
            data: tableOrder
        });
    } catch (error) {
        return handleControllerError(response, error, 'Lỗi khi yêu cầu thanh toán');
    }
}
