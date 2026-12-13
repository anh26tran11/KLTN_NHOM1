import crypto from "crypto";
import mongoose from "mongoose";
import BookingModel from "../models/booking.model.js";
import TableModel from "../models/table.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import sendEmail, { sendEmailInBackground } from "../config/sendEmail.js";
import bookingEmailTemplate from "../utils/bookingEmailTemplate.js";
import { getUniquePaymentCode, getTestAmount } from "./order.controller.js";
import sepayConfig, { generateVietQR } from "../config/sepay.js";
import NotificationModel from "../models/notification.model.js";
import { emitBookingUpdated, emitNotification, emitTableOrderUpdated, emitPublicTrackingUpdated, emitPublicTrackingRevoked } from "../socket/appSocket.js";
import {
    generateShareCode,
    isValidShareCode,
    sanitizePublicTrackingPayload,
    loadActiveTableOrderForBooking,
} from "../utils/publicTracking.js";
import { isRetainedDepositBooking, getNetRetainedDepositAmount } from "../utils/depositRevenue.js";
import {
    isValidEmail,
    normalizeVNPhone,
    isValidVNPhone,
    parseStrictInt,
    parsePagination,
    isValidObjectIdStr,
    getVietnamNowParts,
    parseVNDate,
    isValidTimeHHmm,
    hashToken,
    safeEqual,
    extractBearerToken,
    verifyAccessTokenUser,
    handleControllerError
} from "../utils/validation.js";

export const BOOKING_TIME_SLOTS = [
    "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30",
    "17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30"
];

const SLOT_DURATION_MINUTES = 120; // Mỗi lượt dùng bữa giữ bàn tiêu chuẩn 2 tiếng (120 phút)
const MIN_ADVANCE_MINUTES = 15; // Đặt trực tuyến cần trước ít nhất 15 phút để thanh toán cọc & chuẩn bị bàn
const MAX_ADVANCE_DAYS = 60; // Cho phép đặt trước tối đa 60 ngày
const OPEN_MINUTES = 8 * 60; // 08:00
const CLOSE_MINUTES = 22 * 60; // 22:00
const LUNCH_START_MINUTES = 10 * 60; // 10:00
const LUNCH_END_MINUTES = 13 * 60 + 30; // 13:30
const DINNER_START_MINUTES = 17 * 60; // 17:00
const DINNER_END_MINUTES = 21 * 60 + 30; // 21:30
const isWithinServingShifts = (mins) =>
    (mins >= LUNCH_START_MINUTES && mins <= LUNCH_END_MINUTES) ||
    (mins >= DINNER_START_MINUTES && mins <= DINNER_END_MINUTES);
const MAX_PENDING_UNPAID_PER_CONTACT = 3;
const DEPOSIT_EMAIL_COOLDOWN_MS = 60 * 1000;

const BookingLockModel =
    mongoose.models.bookingLock ||
    mongoose.model(
        "bookingLock",
        new mongoose.Schema(
            {
                key: { type: String, required: true, unique: true },
                seq: { type: Number, default: 0 }
            },
            { timestamps: true }
        )
    );

let bookingLockInitPromise = null;
const ensureBookingLockReady = () => {
    if (!bookingLockInitPromise) {
        bookingLockInitPromise = BookingLockModel.init().catch(() => {
            bookingLockInitPromise = null;
        });
    }
    return bookingLockInitPromise;
};

const isBookingStaff = (role) => ['MANAGER', 'WAITER', 'CASHIER'].includes(role);

const getDaysDiff = (targetDateStr, baseDateStr) => {
    const t = new Date(`${targetDateStr}T00:00:00.000+07:00`).getTime();
    const b = new Date(`${baseDateStr}T00:00:00.000+07:00`).getTime();
    return Math.round((t - b) / (24 * 60 * 60 * 1000));
};

const parseTimeToMinutes = (timeStr = "00:00") => {
    const [h, m] = String(timeStr).split(":").map(Number);
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};

const canAccessBooking = (booking, caller, rawCancelToken = null) => {
    if (!booking || !caller) return false;
    if (isBookingStaff(caller.role)) return true;

    const bookingOwnerId = booking.userId?._id
        ? booking.userId._id.toString()
        : booking.userId?.toString();
    if (bookingOwnerId) {
        return bookingOwnerId === caller._id.toString();
    }

    // Guest booking (userId === null): require verified email match or valid cancelToken (never unverified phone/email)
    if (
        caller.verify_email === true &&
        booking.email &&
        caller.email &&
        caller.email.trim().toLowerCase() === booking.email.trim().toLowerCase()
    ) {
        return true;
    }
    if (
        rawCancelToken &&
        typeof rawCancelToken === "string" &&
        booking.cancelTokenHash &&
        safeEqual(hashToken(rawCancelToken), booking.cancelTokenHash)
    ) {
        return true;
    }
    return false;
};

const isTransientOrDuplicate = (error) =>
    error?.code === 11000 ||
    error?.code === 112 ||
    (typeof error?.hasErrorLabel === "function" && error.hasErrorLabel("TransientTransactionError"));

const expireStalePendingBookings = async () => {
    const cutoff = new Date(Date.now() - 15 * 60 * 1000);
    const result = await BookingModel.updateMany(
        {
            status: 'pending',
            depositPaid: false,
            createdAt: { $lt: cutoff }
        },
        {
            $set: {
                status: 'cancelled',
                cancelledBy: 'system',
                cancelledAt: new Date(),
                cancellationReason: 'Tự động hủy do quá thời hạn 15 phút thanh toán tiền cọc'
            }
        }
    );
    if (result?.modifiedCount > 0) {
        emitBookingUpdated({ status: 'cancelled' });
    }
};

const parseGuestCount = (raw) => {
    const guests = parseStrictInt(raw, { min: 1, max: 10 });
    if (guests !== null) return { guests };
    const overMax = parseStrictInt(raw, { min: 11, max: 100000 });
    if (overMax !== null) {
        return {
            error: "Số lượng khách tối đa cho mỗi lần đặt bàn là 10 người. Với đoàn khách trên 10 người, quý khách vui lòng liên hệ trực tiếp hotline nhà hàng!"
        };
    }
    return { error: "Số lượng khách phải là số nguyên từ 1 đến 10 người" };
};

// Create new booking
export async function createBookingController(request, response) {
    try {
        const {
            customerName,
            phone,
            email,
            tableId,
            numberOfGuests,
            bookingDate,
            bookingTime,
            specialRequests
        } = request.body || {};

        // Require authenticated user for creating bookings (FUNC-DB26)
        let verifiedUserId = request.userId || null;
        let verifiedRole = request.user?.role || null;
        if (!verifiedUserId) {
            const rawToken =
                extractBearerToken(request.headers?.authorization) ||
                request.cookies?.accessToken;
            if (rawToken) {
                const authUser = await verifyAccessTokenUser(rawToken);
                if (authUser) {
                    verifiedUserId = authUser._id;
                    verifiedRole = authUser.role;
                }
            }
        }
        if (!verifiedUserId) {
            return response.status(401).json({
                message: "Vui lòng đăng nhập trước khi đặt bàn",
                error: true,
                success: false
            });
        }

        await expireStalePendingBookings();

        if (
            customerName === undefined || customerName === null ||
            phone === undefined || phone === null ||
            !tableId ||
            numberOfGuests === undefined || numberOfGuests === null || numberOfGuests === "" ||
            !bookingDate ||
            bookingTime === undefined || bookingTime === null
        ) {
            return response.status(400).json({
                message: "Vui lòng điền đầy đủ thông tin bắt buộc",
                error: true,
                success: false
            });
        }

        if (typeof customerName !== "string") {
            return response.status(400).json({
                message: "Họ và tên phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false
            });
        }
        const cleanName = customerName.trim();
        if (cleanName.length < 2 || cleanName.length > 100) {
            return response.status(400).json({
                message: "Vui lòng nhập họ và tên hợp lệ (từ 2 đến 100 ký tự)",
                error: true,
                success: false
            });
        }

        if (typeof phone !== "string" || !isValidVNPhone(phone)) {
            return response.status(400).json({
                message: "Số điện thoại không hợp lệ (vui lòng nhập số di động Việt Nam hợp lệ)",
                error: true,
                success: false
            });
        }
        const cleanPhone = normalizeVNPhone(phone);

        if (typeof email !== "string" || !email.trim()) {
            return response.status(400).json({
                message: "Vui lòng nhập địa chỉ email",
                error: true,
                success: false
            });
        }
        if (!isValidEmail(email)) {
            return response.status(400).json({
                message: "Địa chỉ email không đúng định dạng",
                error: true,
                success: false
            });
        }
        const cleanEmail = email.trim().toLowerCase();

        let cleanSpecialRequests = "";
        if (specialRequests !== undefined && specialRequests !== null) {
            if (typeof specialRequests !== "string" || specialRequests.trim().length > 500) {
                return response.status(400).json({
                    message: "Yêu cầu đặc biệt phải là chuỗi tối đa 500 ký tự",
                    error: true,
                    success: false
                });
            }
            cleanSpecialRequests = specialRequests.trim();
        }

        const { guests, error: guestErr } = parseGuestCount(numberOfGuests);
        if (guestErr) {
            return response.status(400).json({
                message: guestErr,
                error: true,
                success: false
            });
        }

        const parsedDate = parseVNDate(bookingDate);
        if (!parsedDate) {
            return response.status(400).json({
                message: "Ngày đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        if (!isValidTimeHHmm(bookingTime)) {
            return response.status(400).json({
                message: "Giờ đặt bàn không hợp lệ (định dạng HH:mm)",
                error: true,
                success: false
            });
        }
        const cleanTime = bookingTime.trim();

        if (!isValidObjectIdStr(tableId)) {
            return response.status(400).json({
                message: "ID bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const table = await TableModel.findById(tableId);
        if (!table) {
            return response.status(404).json({
                message: "Không tìm thấy bàn",
                error: true,
                success: false
            });
        }

        if (table.status === 'maintenance' || table.isActive === false) {
            return response.status(400).json({
                message: "Bàn này hiện đang bảo trì hoặc ngừng phục vụ, vui lòng chọn bàn khác",
                error: true,
                success: false
            });
        }

        if (guests > table.capacity) {
            return response.status(400).json({
                message: `Bàn ${table.tableNumber} chỉ chứa tối đa ${table.capacity} người`,
                error: true,
                success: false
            });
        }

        const { todayStr: todayVN, nowMinutesVN } = getVietnamNowParts();
        const { dateStr, startOfDay, endOfDay } = parsedDate;
        const targetMinutes = parseTimeToMinutes(cleanTime);
        const isStaffCreator = isBookingStaff(verifiedRole);

        if (dateStr < todayVN) {
            return response.status(400).json({
                message: "Không thể đặt bàn cho ngày trong quá khứ",
                error: true,
                success: false
            });
        }

        if (getDaysDiff(dateStr, todayVN) > MAX_ADVANCE_DAYS) {
            return response.status(400).json({
                message: `Nhà hàng chỉ nhận đặt bàn trước tối đa ${MAX_ADVANCE_DAYS} ngày`,
                error: true,
                success: false
            });
        }

        if (!isWithinServingShifts(targetMinutes)) {
            return response.status(400).json({
                message: "Khung giờ đặt bàn không hợp lệ. Nhà hàng nhận đặt bàn Ca Trưa (10:00 – 13:30) và Ca Tối (17:00 – 21:30)",
                error: true,
                success: false
            });
        }

        if (dateStr === todayVN && targetMinutes <= nowMinutesVN) {
            return response.status(400).json({
                message: "Không thể đặt bàn cho khung giờ đã qua trong ngày hôm nay",
                error: true,
                success: false
            });
        }

        if (!isStaffCreator && dateStr === todayVN && targetMinutes < nowMinutesVN + MIN_ADVANCE_MINUTES) {
            return response.status(400).json({
                message: `Vui lòng đặt trước giờ nhận bàn ít nhất ${MIN_ADVANCE_MINUTES} phút để nhà hàng kịp chuẩn bị chu đáo`,
                error: true,
                success: false
            });
        }

        // Kiểm tra bàn đang có khách ngồi trực tiếp nếu khung giờ sát giờ hiện tại hôm nay
        if (dateStr === todayVN && Math.abs(targetMinutes - nowMinutesVN) < SLOT_DURATION_MINUTES) {
            const hasActiveOrder = await TableOrderModel.exists({
                $or: [
                    { tableId: table._id },
                    { tableNumber: String(table.tableNumber || '').toUpperCase().trim() }
                ],
                status: { $in: ['active', 'ending'] }
            });
            if (table.status === 'occupied' || hasActiveOrder) {
                return response.status(400).json({
                    message: `Bàn ${table.tableNumber} hiện đang phục vụ khách, chưa thể nhận đặt cho khung giờ ${cleanTime} hôm nay`,
                    error: true,
                    success: false
                });
            }
        }

        // Cap active pending unpaid bookings per normalized phone / email (exempt staff)
        if (!isStaffCreator) {
            const pendingOr = [{ phone: cleanPhone }];
            if (cleanEmail) pendingOr.push({ email: cleanEmail });
            const activePendingCount = await BookingModel.countDocuments({
                status: 'pending',
                depositPaid: false,
                $or: pendingOr
            });
            if (activePendingCount >= MAX_PENDING_UNPAID_PER_CONTACT) {
                return response.status(429).json({
                    message: `Bạn đang có tối đa ${MAX_PENDING_UNPAID_PER_CONTACT} yêu cầu đặt bàn chờ thanh toán cọc. Vui lòng hoàn tất thanh toán hoặc hủy bớt trước khi đặt thêm.`,
                    error: true,
                    success: false
                });
            }
        }

        // Generate unique SePay code & guest cancel token BEFORE starting transaction
        const paymentCode = await getUniquePaymentCode();
        const depositAmount = 500000;
        const transferAmount = getTestAmount(depositAmount);
        const bookingUserId = isStaffCreator ? null : verifiedUserId;
        const cancelToken = bookingUserId === null ? crypto.randomBytes(24).toString("hex") : null;
        const cancelTokenHash = cancelToken ? hashToken(cancelToken) : null;

        // Pre-seed per-(table, date) lock document so concurrent transactions serialize on WiredTiger write lock
        const lockKey = `${table._id.toString()}_${dateStr}`;
        await ensureBookingLockReady();
        await BookingLockModel.updateOne(
            { key: lockKey },
            { $setOnInsert: { seq: 0 } },
            { upsert: true }
        ).catch((err) => {
            if (err?.code !== 11000) throw err;
        });

        let savedBooking = null;
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await BookingLockModel.findOneAndUpdate(
                    { key: lockKey },
                    { $inc: { seq: 1 } },
                    { upsert: true, session }
                );

                const overlappingBookings = await BookingModel.find({
                    tableId: table._id,
                    bookingDate: { $gte: startOfDay, $lte: endOfDay },
                    status: { $in: ['pending', 'confirmed'] }
                }).select('bookingTime').session(session);

                const hasOverlap = overlappingBookings.some((b) => {
                    const bMinutes = parseTimeToMinutes(b.bookingTime);
                    return Math.abs(targetMinutes - bMinutes) < SLOT_DURATION_MINUTES;
                });

                if (hasOverlap) {
                    const overlapErr = new Error("Bàn này vừa được khách khác đặt trong khung giờ này. Vui lòng chọn giờ hoặc bàn khác.");
                    overlapErr.statusCode = 409;
                    throw overlapErr;
                }

                const [created] = await BookingModel.create(
                    [
                        {
                            customerName: cleanName,
                            phone: cleanPhone,
                            email: cleanEmail,
                            tableId: table._id,
                            numberOfGuests: guests,
                            bookingDate: startOfDay,
                            bookingTime: cleanTime,
                            specialRequests: cleanSpecialRequests,
                            userId: bookingUserId,
                            cancelTokenHash,
                            shareCode: generateShareCode(),
                            shareEnabled: true,
                            shareCodeUpdatedAt: new Date(),
                            createdBy: isStaffCreator ? 'staff' : 'customer',
                            status: 'pending',
                            depositAmount,
                            depositPaid: false,
                            paymentIntentId: paymentCode
                        }
                    ],
                    { session }
                );
                savedBooking = created;
            });
        } catch (txErr) {
            if (isTransientOrDuplicate(txErr)) {
                return response.status(409).json({
                    message: "Bàn này vừa được khách khác đặt trong khung giờ này. Vui lòng chọn giờ hoặc bàn khác.",
                    error: true,
                    success: false
                });
            }
            throw txErr;
        } finally {
            await session.endSession();
        }

        const expiresAt = new Date(new Date(savedBooking.createdAt).getTime() + 15 * 60 * 1000).toISOString();
        await savedBooking.populate('tableId', 'tableNumber capacity location');

        const safeBookingObj = savedBooking.toObject();
        delete safeBookingObj.cancelTokenHash;

        const qrUrl = generateVietQR(transferAmount, paymentCode);

        if (cleanEmail) {
            sendEmailInBackground(
                {
                    sendTo: cleanEmail,
                    subject: "Xác nhận yêu cầu đặt bàn & Mã QR thanh toán cọc - RestoHub Restaurant",
                    html: bookingEmailTemplate(safeBookingObj, {
                        qrUrl,
                        paymentCode,
                        depositAmount,
                        bankName: sepayConfig.bankName,
                        accountNumber: sepayConfig.accountNumber,
                        accountName: sepayConfig.accountName
                    })
                },
                { dedupeKey: `booking_created:${safeBookingObj._id}`, label: "booking_created" }
            );
        }

        try {
            emitBookingUpdated(safeBookingObj);
            const formattedBookingDate = startOfDay.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
            await NotificationModel.create({
                title: 'Yêu cầu đặt bàn mới',
                message: `Khách ${cleanName} (${cleanPhone}) vừa đặt Bàn ${safeBookingObj.tableId?.tableNumber || ''} lúc ${cleanTime} ngày ${formattedBookingDate}. Tiền cọc: ${depositAmount.toLocaleString('vi-VN')}đ (Mã: ${paymentCode}).`,
                type: 'GENERAL',
                targetRole: 'ALL_STAFF',
                metadata: { bookingId: safeBookingObj._id, paymentCode, tableNumber: safeBookingObj.tableId?.tableNumber }
            }).then(notif => emitNotification(notif)).catch(err => console.error(err));
        } catch (socketErr) {
            console.error('Socket notification error on booking:', socketErr);
        }

        return response.status(201).json({
            message: `Đặt bàn thành công! Vui lòng quét mã QR hoặc kiểm tra email để đặt cọc ${depositAmount.toLocaleString('vi-VN')}đ giữ bàn.`,
            data: {
                ...safeBookingObj,
                qrUrl,
                paymentCode,
                depositAmount,
                transferAmount,
                expiresAt,
                bankName: sepayConfig.bankName,
                accountNumber: sepayConfig.accountNumber,
                accountName: sepayConfig.accountName,
                ...(cancelToken ? { cancelToken } : {})
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tạo yêu cầu đặt bàn");
    }
}

// Gửi lại email mã QR đặt cọc cho khách hàng
export async function resendBookingDepositEmailController(request, response) {
    try {
        await expireStalePendingBookings();

        const { bookingId } = request.body || {};
        if (!isValidObjectIdStr(bookingId)) {
            return response.status(400).json({
                message: "Mã đặt bàn (bookingId) không hợp lệ",
                error: true,
                success: false
            });
        }

        const booking = await BookingModel.findById(bookingId).populate('tableId', 'tableNumber capacity location');
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đơn đặt bàn",
                error: true,
                success: false
            });
        }

        if (!canAccessBooking(booking, request.user)) {
            return response.status(403).json({
                message: "Bạn không có quyền gửi lại email đặt cọc cho đơn đặt bàn này",
                error: true,
                success: false
            });
        }

        if (booking.depositPaid) {
            return response.status(400).json({
                message: "Đơn đặt bàn này đã được thanh toán cọc thành công",
                error: true,
                success: false
            });
        }

        if (booking.status !== 'pending') {
            return response.status(400).json({
                message: "Chỉ có thể gửi lại email đặt cọc cho đơn đặt bàn đang chờ xác nhận",
                error: true,
                success: false
            });
        }

        if (!booking.email) {
            return response.status(400).json({
                message: "Đơn đặt bàn này không có email của khách hàng để gửi lại mã QR",
                error: true,
                success: false
            });
        }

        if (
            booking.lastDepositEmailSentAt &&
            Date.now() - new Date(booking.lastDepositEmailSentAt).getTime() < DEPOSIT_EMAIL_COOLDOWN_MS
        ) {
            return response.status(429).json({
                message: "Vui lòng đợi ít nhất 60 giây trước khi gửi lại email đặt cọc",
                error: true,
                success: false
            });
        }

        let paymentCode = booking.paymentIntentId;
        let dirty = false;
        if (!paymentCode || !paymentCode.startsWith('RSH')) {
            paymentCode = await getUniquePaymentCode();
            booking.paymentIntentId = paymentCode;
            dirty = true;
        }

        const depositAmount = Number(booking.depositAmount ?? 0);
        if (depositAmount <= 0) {
            return response.status(400).json({
                message: "Đơn đặt bàn này không yêu cầu đặt cọc",
                error: true,
                success: false
            });
        }
        if (dirty) {
            await booking.save();
        }

        const transferAmount = getTestAmount(depositAmount);
        const qrUrl = generateVietQR(transferAmount, paymentCode);
        const formattedDeposit = depositAmount.toLocaleString('vi-VN');

        const emailInfo = await sendEmail({
            sendTo: booking.email,
            subject: `Mã QR thanh toán cọc giữ bàn (${formattedDeposit} VNĐ) - RestoHub Restaurant`,
            html: bookingEmailTemplate(booking, {
                qrUrl,
                paymentCode,
                depositAmount,
                bankName: sepayConfig.bankName,
                accountNumber: sepayConfig.accountNumber,
                accountName: sepayConfig.accountName
            })
        });

        if (!emailInfo) {
            return response.status(502).json({
                message: "Không thể gửi email lúc này, vui lòng thử lại sau",
                error: true,
                success: false
            });
        }

        booking.lastDepositEmailSentAt = new Date();
        await booking.save();

        return response.status(200).json({
            message: `Đã gửi lại email chứa mã QR thanh toán cọc ${formattedDeposit}đ tới ${booking.email}!`,
            data: {
                paymentCode,
                qrUrl,
                depositAmount,
                transferAmount,
                bankName: sepayConfig.bankName,
                accountNumber: sepayConfig.accountNumber,
                accountName: sepayConfig.accountName
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi gửi lại email đặt cọc");
    }
}

// Get all bookings (staff)
export async function getAllBookingsController(request, response) {
    try {
        await expireStalePendingBookings();

        const pagination = parsePagination(request.query?.page, request.query?.limit, {
            defaultLimit: 200,
            maxLimit: 200
        });
        if (pagination.error) {
            return response.status(400).json({
                message: pagination.error,
                error: true,
                success: false
            });
        }

        const [bookings, total] = await Promise.all([
            BookingModel.find()
                .populate('tableId', 'tableNumber capacity location')
                .populate('userId', 'name email')
                .populate({
                    path: 'preOrderId',
                    select: 'totalAmt product_details payment_status'
                })
                .sort({ createdAt: -1 })
                .skip(pagination.skip)
                .limit(pagination.limit),
            BookingModel.countDocuments()
        ]);

        // Lazy-generate shareCode for legacy bookings so staff can immediately share/preview tracking links
        for (const b of bookings) {
            if (!b.shareCode) {
                b.shareCode = generateShareCode();
                b.shareEnabled = true;
                b.shareCodeUpdatedAt = new Date();
                await b.save().catch(() => {});
            }
        }

        return response.status(200).json({
            message: "Lấy danh sách đặt bàn thành công",
            data: bookings,
            pagination: {
                page: pagination.page,
                limit: pagination.limit,
                total,
                totalPages: Math.ceil(total / pagination.limit)
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy danh sách đặt bàn");
    }
}

// Lấy lịch sử đặt bàn của người dùng đang đăng nhập (PB03)
export async function getMyBookingsController(request, response) {
    try {
        await expireStalePendingBookings();

        const user = request.user;
        if (!user) {
            return response.status(401).json({
                message: "Yêu cầu xác thực",
                error: true,
                success: false
            });
        }

        const queryOr = [{ userId: request.userId }];
        if (user.verify_email === true && user.email) {
            queryOr.push({ userId: null, email: user.email.trim().toLowerCase() });
        }

        const bookings = await BookingModel.find({ $or: queryOr })
            .populate('tableId', 'tableNumber capacity location')
            .sort({ bookingDate: -1, bookingTime: -1 });

        // Lazy-generate shareCode for legacy bookings created before US25
        for (const b of bookings) {
            if (!b.shareCode) {
                b.shareCode = generateShareCode();
                b.shareEnabled = true;
                b.shareCodeUpdatedAt = new Date();
                await b.save().catch(() => {});
            }
        }

        return response.status(200).json({
            message: "Lấy lịch sử đặt bàn cá nhân thành công",
            data: bookings,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy lịch sử đặt bàn cá nhân");
    }
}

// Get booking by ID
export async function getBookingByIdController(request, response) {
    try {
        const { id } = request.params;

        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const booking = await BookingModel.findById(id)
            .populate('tableId', 'tableNumber capacity location')
            .populate('userId', 'name email')
            .populate({
                path: 'preOrderId',
                select: 'totalAmt product_details payment_status'
            });

        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false
            });
        }

        if (!canAccessBooking(booking, request.user)) {
            return response.status(403).json({
                message: "Bạn không có quyền xem thông tin đặt bàn này",
                error: true,
                success: false
            });
        }

        if (!booking.shareCode) {
            booking.shareCode = generateShareCode();
            booking.shareEnabled = true;
            booking.shareCodeUpdatedAt = new Date();
            await booking.save().catch(() => {});
        }

        return response.status(200).json({
            message: "Lấy thông tin đặt bàn thành công",
            data: booking,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy thông tin đặt bàn");
    }
}

// Update booking (staff)
export async function updateBookingController(request, response) {
    try {
        const {
            _id,
            customerName,
            phone,
            email,
            numberOfGuests,
            specialRequests,
            bookingDate,
            bookingTime
        } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const booking = await BookingModel.findById(_id).populate('tableId');
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false
            });
        }

        if (booking.status === 'cancelled' || booking.status === 'completed') {
            return response.status(400).json({
                message: "Không thể chỉnh sửa đặt bàn đã hủy hoặc đã hoàn thành",
                error: true,
                success: false
            });
        }

        const updateData = {};

        if (customerName !== undefined) {
            if (typeof customerName !== "string") {
                return response.status(400).json({
                    message: "Họ và tên phải là chuỗi ký tự hợp lệ",
                    error: true,
                    success: false
                });
            }
            const cleanName = customerName.trim();
            if (cleanName.length < 2 || cleanName.length > 100) {
                return response.status(400).json({
                    message: "Họ và tên phải từ 2 đến 100 ký tự",
                    error: true,
                    success: false
                });
            }
            updateData.customerName = cleanName;
        }

        if (phone !== undefined) {
            if (typeof phone !== "string" || !isValidVNPhone(phone)) {
                return response.status(400).json({
                    message: "Số điện thoại không hợp lệ",
                    error: true,
                    success: false
                });
            }
            updateData.phone = normalizeVNPhone(phone);
        }

        if (email !== undefined) {
            if (email === null || email === "") {
                updateData.email = "";
            } else if (typeof email !== "string" || !isValidEmail(email)) {
                return response.status(400).json({
                    message: "Địa chỉ email không đúng định dạng",
                    error: true,
                    success: false
                });
            } else {
                updateData.email = email.trim().toLowerCase();
            }
        }

        if (numberOfGuests !== undefined) {
            const { guests, error: guestErr } = parseGuestCount(numberOfGuests);
            if (guestErr) {
                return response.status(400).json({
                    message: guestErr,
                    error: true,
                    success: false
                });
            }
            if (booking.tableId?.capacity && guests > booking.tableId.capacity) {
                return response.status(400).json({
                    message: `Bàn ${booking.tableId.tableNumber} chỉ chứa tối đa ${booking.tableId.capacity} người`,
                    error: true,
                    success: false
                });
            }
            updateData.numberOfGuests = guests;
        }

        if (specialRequests !== undefined) {
            if (specialRequests === null) {
                updateData.specialRequests = "";
            } else if (typeof specialRequests !== "string" || specialRequests.trim().length > 500) {
                return response.status(400).json({
                    message: "Yêu cầu đặc biệt tối đa 500 ký tự",
                    error: true,
                    success: false
                });
            } else {
                updateData.specialRequests = specialRequests.trim();
            }
        }

        if (bookingDate !== undefined || bookingTime !== undefined) {
            const parsedNewDate = bookingDate !== undefined
                ? parseVNDate(bookingDate)
                : parseVNDate(getVietnamNowParts(new Date(booking.bookingDate)).todayStr);
            if (!parsedNewDate) {
                return response.status(400).json({
                    message: "Ngày đặt bàn không hợp lệ",
                    error: true,
                    success: false
                });
            }

            const rawNewTime = bookingTime !== undefined ? bookingTime : booking.bookingTime;
            if (!isValidTimeHHmm(rawNewTime)) {
                return response.status(400).json({
                    message: "Giờ đặt bàn không hợp lệ (định dạng HH:mm)",
                    error: true,
                    success: false
                });
            }
            const cleanNewTime = rawNewTime.trim();
            const newMinutes = parseTimeToMinutes(cleanNewTime);
            const { todayStr: todayVN, nowMinutesVN } = getVietnamNowParts();

            if (parsedNewDate.dateStr < todayVN) {
                return response.status(400).json({
                    message: "Không thể đổi sang ngày trong quá khứ",
                    error: true,
                    success: false
                });
            }
            if (getDaysDiff(parsedNewDate.dateStr, todayVN) > MAX_ADVANCE_DAYS) {
                return response.status(400).json({
                    message: `Nhà hàng chỉ nhận đặt bàn trước tối đa ${MAX_ADVANCE_DAYS} ngày`,
                    error: true,
                    success: false
                });
            }
            if (!isWithinServingShifts(newMinutes)) {
                return response.status(400).json({
                    message: "Khung giờ đặt bàn không hợp lệ. Nhà hàng nhận đặt bàn Ca Trưa (10:00 – 13:30) và Ca Tối (17:00 – 21:30)",
                    error: true,
                    success: false
                });
            }
            if (parsedNewDate.dateStr === todayVN && newMinutes <= nowMinutesVN) {
                return response.status(400).json({
                    message: "Không thể đổi sang khung giờ đã qua trong ngày hôm nay",
                    error: true,
                    success: false
                });
            }

            const sameDayBookings = await BookingModel.find({
                _id: { $ne: booking._id },
                tableId: booking.tableId?._id || booking.tableId,
                bookingDate: { $gte: parsedNewDate.startOfDay, $lte: parsedNewDate.endOfDay },
                status: { $in: ['pending', 'confirmed'] }
            }).select('bookingTime').lean();

            const hasOverlap = sameDayBookings.some(
                (b) => Math.abs(newMinutes - parseTimeToMinutes(b.bookingTime)) < SLOT_DURATION_MINUTES
            );
            if (hasOverlap) {
                return response.status(409).json({
                    message: "Bàn này đã có khách đặt trong khung giờ gần kề",
                    error: true,
                    success: false
                });
            }

            if (bookingDate !== undefined) updateData.bookingDate = parsedNewDate.startOfDay;
            if (bookingTime !== undefined) updateData.bookingTime = cleanNewTime;
        }

        const updatedBooking = await BookingModel.findByIdAndUpdate(
            _id,
            updateData,
            { new: true, runValidators: true }
        ).populate('tableId', 'tableNumber capacity location');

        emitBookingUpdated(updatedBooking);

        return response.status(200).json({
            message: "Cập nhật đặt bàn thành công",
            data: updatedBooking,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi cập nhật đặt bàn");
    }
}

// Cancel booking
export async function cancelBookingController(request, response) {
    try {
        await expireStalePendingBookings();

        const { _id, cancellationReason, cancelToken } = request.body || {};
        const caller = request.user;

        if (!caller) {
            return response.status(401).json({
                message: "Yêu cầu đăng nhập để hủy đặt bàn",
                error: true,
                success: false
            });
        }

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        let cleanReason = "";
        if (cancellationReason !== undefined && cancellationReason !== null) {
            if (typeof cancellationReason !== "string" || cancellationReason.trim().length > 500) {
                return response.status(400).json({
                    message: "Lý do hủy đặt bàn tối đa 500 ký tự",
                    error: true,
                    success: false
                });
            }
            cleanReason = cancellationReason.trim();
        }

        const booking = await BookingModel.findById(_id).select('+cancelTokenHash');
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false
            });
        }

        const isStaff = isBookingStaff(caller.role);
        if (!canAccessBooking(booking, caller, cancelToken)) {
            return response.status(403).json({
                message: "Bạn không có quyền hủy đặt bàn này",
                error: true,
                success: false
            });
        }

        if (booking.status === 'cancelled') {
            return response.status(400).json({
                message: "Đặt bàn đã bị hủy trước đó",
                error: true,
                success: false
            });
        }

        if (booking.status === 'completed') {
            return response.status(400).json({
                message: "Không thể hủy đặt bàn đã hoàn thành",
                error: true,
                success: false
            });
        }

        const cancelSet = {
            status: 'cancelled',
            cancelledBy: isStaff ? (caller.role === 'MANAGER' ? 'manager' : 'staff') : 'customer',
            cancelledByUserId: request.userId,
            cancelledAt: new Date(),
            ...(cleanReason ? { cancellationReason: cleanReason } : {})
        };

        // Mark eligible paid bookings as pending_manual (never falsely claim depositRefunded: true before money is returned)
        if (booking.depositPaid && booking.paymentIntentId && !booking.depositRefunded) {
            const datePart = getVietnamNowParts(new Date(booking.bookingDate)).todayStr;
            const timePart = isValidTimeHHmm(booking.bookingTime) ? booking.bookingTime.trim() : '00:00';
            const bookingDateTime = new Date(`${datePart}T${timePart}:00+07:00`);
            const hoursDiff = (bookingDateTime.getTime() - Date.now()) / (1000 * 60 * 60);

            if (isStaff || hoursDiff > 24) {
                cancelSet.refundId = "MANUAL_REQUIRED";
                cancelSet.refundStatus = "pending_manual";
                cancelSet.depositRefundAmount = booking.depositAmount;
                cancelSet.depositRefunded = false;
                console.log(`[REFUND] Manual refund of ${booking.depositAmount} VND required for Booking ${booking._id}. Payment code: ${booking.paymentIntentId}`);
            }
        }

        const cancelledBooking = await BookingModel.findOneAndUpdate(
            { _id: booking._id, status: { $in: ['pending', 'confirmed'] } },
            { $set: cancelSet },
            { new: true }
        ).populate('tableId', 'tableNumber capacity location');

        if (!cancelledBooking) {
            return response.status(409).json({
                message: "Đặt bàn đã bị hủy hoặc hoàn thành trước đó",
                error: true,
                success: false
            });
        }

        // Unlink any active TableOrder referencing this cancelled booking so deposit cannot be double-dipped
        const linkedOrders = await TableOrderModel.find({
            bookingId: cancelledBooking._id,
            status: { $in: ['active', 'ending'] }
        });
        for (const linkedOrder of linkedOrders) {
            linkedOrder.bookingId = null;
            linkedOrder.depositAmount = 0;
            linkedOrder.total = Math.max(
                0,
                Math.round((linkedOrder.subTotal || 0) - (linkedOrder.voucherDiscount || 0))
            );
            if (linkedOrder.status === 'ending' && linkedOrder.paymentId) {
                const updatedTransfer = getTestAmount(linkedOrder.total);
                linkedOrder.paymentQrUrl = linkedOrder.total > 0
                    ? generateVietQR(updatedTransfer, linkedOrder.paymentId)
                    : "";
            }
            await linkedOrder.save();
            emitTableOrderUpdated(linkedOrder);
        }

        if (cancelledBooking.email) {
            sendEmailInBackground(
                {
                    sendTo: cancelledBooking.email,
                    subject: "Thông báo hủy đặt bàn - RestoHub Restaurant",
                    html: bookingEmailTemplate(cancelledBooking)
                },
                { dedupeKey: `booking_cancelled:${cancelledBooking._id}`, label: "booking_cancelled" }
            );
        }

        emitBookingUpdated(cancelledBooking);

        return response.status(200).json({
            message: "Hủy đặt bàn thành công",
            data: cancelledBooking,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi hủy đặt bàn");
    }
}

// Confirm manual deposit refund (MANAGER only)
export async function confirmBookingRefundController(request, response) {
    try {
        const body = request.body || {};
        const targetId = body._id || body.bookingId;
        const rawRefundId = typeof body.refundId === "string" ? body.refundId.trim() : "";

        if (!isValidObjectIdStr(targetId)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false,
            });
        }

        if (rawRefundId.length > 100) {
            return response.status(400).json({
                message: "Mã tham chiếu hoàn tiền không vượt quá 100 ký tự",
                error: true,
                success: false,
            });
        }

        const booking = await BookingModel.findById(targetId);
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false,
            });
        }

        if (booking.status !== "cancelled") {
            return response.status(400).json({
                message: "Chỉ có thể xác nhận hoàn tiền cọc cho đơn đặt bàn đã hủy",
                error: true,
                success: false,
            });
        }

        if (!booking.depositPaid || Number(booking.depositAmount || 0) <= 0) {
            return response.status(400).json({
                message: "Đơn đặt bàn này chưa thanh toán tiền cọc",
                error: true,
                success: false,
            });
        }

        if (booking.depositRefunded === true || booking.refundStatus === "refunded") {
            return response.status(400).json({
                message: "Đơn đặt bàn này đã được xác nhận hoàn tiền cọc trước đó",
                error: true,
                success: false,
            });
        }

        if (booking.refundStatus !== "pending_manual") {
            return response.status(400).json({
                message: "Đơn đặt bàn này không thuộc diện chờ hoàn tiền cọc",
                error: true,
                success: false,
            });
        }

        const fallbackRefundRef = `MANUAL-${String(booking._id).slice(-6).toUpperCase()}`;
        const finalRefundId = rawRefundId || fallbackRefundRef;
        const refundAmount = Number(booking.depositRefundAmount || booking.depositAmount || 0);

        const refundedBooking = await BookingModel.findOneAndUpdate(
            {
                _id: booking._id,
                status: "cancelled",
                depositPaid: true,
                depositRefunded: { $ne: true },
                refundStatus: "pending_manual",
            },
            {
                $set: {
                    refundStatus: "refunded",
                    depositRefunded: true,
                    depositRefundAmount: refundAmount,
                    refundId: finalRefundId,
                },
            },
            { new: true }
        ).populate("tableId", "tableNumber capacity location");

        if (!refundedBooking) {
            return response.status(409).json({
                message: "Đơn đặt bàn đã được xác nhận hoàn tiền cọc trước đó",
                error: true,
                success: false,
            });
        }

        if (refundedBooking.email) {
            sendEmailInBackground(
                {
                    sendTo: refundedBooking.email,
                    subject: "Xác nhận đã hoàn tiền cọc đặt bàn - RestoHub Restaurant",
                    html: bookingEmailTemplate(refundedBooking),
                },
                { dedupeKey: `booking_refunded:${refundedBooking._id}`, label: "booking_refunded" }
            );
        }

        emitBookingUpdated(refundedBooking);

        return response.status(200).json({
            message: "Xác nhận đã hoàn tiền cọc thành công",
            data: refundedBooking,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xác nhận hoàn tiền cọc");
    }
}

// Confirm booking (staff)
export async function confirmBookingController(request, response) {
    try {
        await expireStalePendingBookings();

        const { _id } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const booking = await BookingModel.findById(_id);
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false
            });
        }

        if (booking.status !== 'pending') {
            return response.status(400).json({
                message: "Chỉ có thể xác nhận đặt bàn đang chờ",
                error: true,
                success: false
            });
        }

        if (Number(booking.depositAmount || 0) > 0 && !booking.depositPaid) {
            return response.status(400).json({
                message: "Đơn đặt bàn có yêu cầu đặt cọc sẽ tự động xác nhận ngay khi khách thanh toán cọc thành công",
                error: true,
                success: false
            });
        }

        const { todayStr: todayVN, nowMinutesVN } = getVietnamNowParts();
        const bookingDateStr = getVietnamNowParts(new Date(booking.bookingDate)).todayStr;
        const bookingMins = parseTimeToMinutes(booking.bookingTime);

        if (bookingDateStr < todayVN || (bookingDateStr === todayVN && bookingMins <= nowMinutesVN)) {
            return response.status(400).json({
                message: "Không thể xác nhận đặt bàn cho thời gian đã qua",
                error: true,
                success: false
            });
        }

        const parsedBookingDay = parseVNDate(bookingDateStr);
        const confirmedSameDay = await BookingModel.find({
            _id: { $ne: booking._id },
            tableId: booking.tableId,
            bookingDate: { $gte: parsedBookingDay.startOfDay, $lte: parsedBookingDay.endOfDay },
            status: 'confirmed'
        }).select('bookingTime').lean();

        const hasConfirmedOverlap = confirmedSameDay.some(
            (b) => Math.abs(bookingMins - parseTimeToMinutes(b.bookingTime)) < SLOT_DURATION_MINUTES
        );
        if (hasConfirmedOverlap) {
            return response.status(409).json({
                message: "Bàn này đã có đặt bàn khác được xác nhận trong khung giờ gần kề",
                error: true,
                success: false
            });
        }

        const confirmedBooking = await BookingModel.findOneAndUpdate(
            { _id: booking._id, status: 'pending' },
            { $set: { status: 'confirmed' } },
            { new: true }
        ).populate('tableId', 'tableNumber capacity location');

        if (!confirmedBooking) {
            return response.status(409).json({
                message: "Đặt bàn đã thay đổi trạng thái, vui lòng tải lại",
                error: true,
                success: false
            });
        }

        if (confirmedBooking.email) {
            sendEmailInBackground(
                {
                    sendTo: confirmedBooking.email,
                    subject: "Đặt bàn thành công - RestoHub Restaurant",
                    html: bookingEmailTemplate(confirmedBooking)
                },
                { dedupeKey: `booking_confirmed:${confirmedBooking._id}`, label: "booking_confirmed" }
            );
        }

        emitBookingUpdated(confirmedBooking);

        return response.status(200).json({
            message: "Xác nhận đặt bàn thành công",
            data: confirmedBooking,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xác nhận đặt bàn");
    }
}

// Lọc & kiểm tra trạng thái còn bàn của toàn bộ khung giờ theo ngày và số khách
export async function getAvailableTimeSlotsController(request, response) {
    try {
        await expireStalePendingBookings();

        const rawDate = request.body?.bookingDate ?? request.query?.bookingDate;
        const rawGuests = request.body?.numberOfGuests ?? request.query?.numberOfGuests;

        if (!rawDate) {
            return response.status(400).json({
                message: "Vui lòng cung cấp ngày đặt bàn",
                error: true,
                success: false
            });
        }

        const parsedDate = parseVNDate(rawDate);
        if (!parsedDate) {
            return response.status(400).json({
                message: "Ngày đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        let effectiveMinCapacity = 1;
        if (
            rawGuests !== undefined &&
            rawGuests !== null &&
            !(typeof rawGuests === "string" && rawGuests.trim() === "")
        ) {
            const { guests, error: guestErr } = parseGuestCount(rawGuests);
            if (guestErr) {
                return response.status(400).json({
                    message: guestErr,
                    error: true,
                    success: false
                });
            }
            effectiveMinCapacity = guests;
        }

        const { todayStr: todayVN, nowMinutesVN } = getVietnamNowParts();
        const { dateStr, startOfDay, endOfDay } = parsedDate;

        if (dateStr < todayVN) {
            return response.status(400).json({
                message: "Không thể kiểm tra khung giờ cho ngày trong quá khứ",
                error: true,
                success: false
            });
        }

        if (getDaysDiff(dateStr, todayVN) > MAX_ADVANCE_DAYS) {
            return response.status(400).json({
                message: `Nhà hàng chỉ nhận đặt bàn trước tối đa ${MAX_ADVANCE_DAYS} ngày`,
                error: true,
                success: false
            });
        }

        const isToday = dateStr === todayVN;

        const [candidateTables, bookingsInDay, activeTableOrders] = await Promise.all([
            TableModel.find({
                capacity: { $gte: effectiveMinCapacity },
                status: { $ne: 'maintenance' },
                isActive: { $ne: false }
            }).select('_id tableNumber capacity status location').lean(),
            BookingModel.find({
                bookingDate: { $gte: startOfDay, $lte: endOfDay },
                status: { $in: ['pending', 'confirmed'] }
            }).select('tableId bookingTime').lean(),
            isToday
                ? TableOrderModel.find({ status: { $in: ['active', 'ending'] } })
                      .select('tableId tableNumber')
                      .lean()
                : Promise.resolve([])
        ]);

        const activeOrderTableIds = new Set(
            activeTableOrders.map(o => o.tableId?.toString()).filter(Boolean)
        );
        const activeOrderTableNumbers = new Set(
            activeTableOrders.map(o => String(o.tableNumber || '').toUpperCase().trim()).filter(Boolean)
        );

        const bookingsByTable = new Map();
        for (const b of bookingsInDay) {
            if (!b.tableId) continue;
            const tid = b.tableId.toString();
            if (!bookingsByTable.has(tid)) bookingsByTable.set(tid, []);
            bookingsByTable.get(tid).push(parseTimeToMinutes(b.bookingTime));
        }

        const totalMatchingTables = candidateTables.length;

        const slots = BOOKING_TIME_SLOTS.map(slotTime => {
            const slotMinutes = parseTimeToMinutes(slotTime);
            const period = slotMinutes < 15 * 60 ? 'lunch' : 'dinner';
            const isPast = isToday && slotMinutes <= nowMinutesVN;
            const isTooSoon = !isPast && isToday && slotMinutes < nowMinutesVN + MIN_ADVANCE_MINUTES;

            if (isPast || isTooSoon) {
                return {
                    time: slotTime,
                    period,
                    isPast,
                    isTooSoon,
                    availableTables: 0,
                    totalMatchingTables,
                    isAvailable: false,
                    status: isPast ? 'past' : 'too_soon'
                };
            }

            const isNearNow = isToday && Math.abs(slotMinutes - nowMinutesVN) < SLOT_DURATION_MINUTES;

            let availableCount = 0;
            for (const table of candidateTables) {
                const tid = table._id.toString();
                const tableBookings = bookingsByTable.get(tid) || [];
                const hasBookingConflict = tableBookings.some(
                    bMins => Math.abs(slotMinutes - bMins) < SLOT_DURATION_MINUTES
                );
                if (hasBookingConflict) continue;

                if (isNearNow) {
                    const isOccupiedNow =
                        table.status === 'occupied' ||
                        activeOrderTableIds.has(tid) ||
                        activeOrderTableNumbers.has(String(table.tableNumber || '').toUpperCase().trim());
                    if (isOccupiedNow) continue;
                }

                availableCount += 1;
            }

            let status = 'available';
            if (availableCount === 0) status = 'full';
            else if (availableCount <= 2) status = 'limited';

            return {
                time: slotTime,
                period,
                isPast: false,
                isTooSoon: false,
                availableTables: availableCount,
                totalMatchingTables,
                isAvailable: availableCount > 0,
                status
            };
        });

        return response.status(200).json({
            message: "Lấy danh sách khung giờ đặt bàn thành công",
            data: {
                slots,
                meta: {
                    date: dateStr,
                    todayVN,
                    nowMinutesVN,
                    effectiveMinCapacity,
                    totalMatchingTables,
                    minAdvanceMinutes: MIN_ADVANCE_MINUTES,
                    slotDurationMinutes: SLOT_DURATION_MINUTES
                }
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy danh sách khung giờ đặt bàn");
    }
}

// Get available tables for booking
export async function getAvailableTablesForBookingController(request, response) {
    try {
        await expireStalePendingBookings();

        const { bookingDate, bookingTime, numberOfGuests } = request.body || {};

        if (!bookingDate || !bookingTime || numberOfGuests === undefined || numberOfGuests === null) {
            return response.status(400).json({
                message: "Vui lòng cung cấp ngày, giờ và số người",
                error: true,
                success: false
            });
        }

        const { guests, error: guestErr } = parseGuestCount(numberOfGuests);
        if (guestErr) {
            return response.status(400).json({
                message: guestErr,
                error: true,
                success: false
            });
        }

        const parsedDate = parseVNDate(bookingDate);
        if (!parsedDate) {
            return response.status(400).json({
                message: "Ngày đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        if (!isValidTimeHHmm(bookingTime)) {
            return response.status(400).json({
                message: "Giờ đặt bàn không hợp lệ (định dạng HH:mm)",
                error: true,
                success: false
            });
        }
        const cleanTime = bookingTime.trim();

        const { todayStr: todayVN, nowMinutesVN } = getVietnamNowParts();
        const { dateStr, startOfDay, endOfDay } = parsedDate;
        const targetMinutes = parseTimeToMinutes(cleanTime);

        if (dateStr < todayVN) {
            return response.status(400).json({
                message: "Không thể tìm bàn cho ngày trong quá khứ",
                error: true,
                success: false
            });
        }

        if (getDaysDiff(dateStr, todayVN) > MAX_ADVANCE_DAYS) {
            return response.status(400).json({
                message: `Nhà hàng chỉ nhận đặt bàn trước tối đa ${MAX_ADVANCE_DAYS} ngày`,
                error: true,
                success: false
            });
        }

        if (!isWithinServingShifts(targetMinutes)) {
            return response.status(400).json({
                message: "Khung giờ đặt bàn không hợp lệ. Nhà hàng nhận đặt bàn Ca Trưa (10:00 – 13:30) và Ca Tối (17:00 – 21:30)",
                error: true,
                success: false
            });
        }

        if (dateStr === todayVN && targetMinutes <= nowMinutesVN) {
            return response.status(400).json({
                message: "Khung giờ này đã qua trong ngày hôm nay",
                error: true,
                success: false
            });
        }

        if (dateStr === todayVN && targetMinutes < nowMinutesVN + MIN_ADVANCE_MINUTES) {
            return response.status(400).json({
                message: `Vui lòng chọn khung giờ trước ít nhất ${MIN_ADVANCE_MINUTES} phút`,
                error: true,
                success: false
            });
        }

        const isNearCurrentTimeToday =
            dateStr === todayVN && Math.abs(targetMinutes - nowMinutesVN) < SLOT_DURATION_MINUTES;

        const [tables, bookingsInDay, activeTableOrders] = await Promise.all([
            TableModel.find({
                capacity: { $gte: guests },
                status: { $ne: 'maintenance' },
                isActive: { $ne: false }
            }).select('-qrCode -qrCodeToken'),
            BookingModel.find({
                bookingDate: { $gte: startOfDay, $lte: endOfDay },
                status: { $in: ['pending', 'confirmed'] }
            }).select('tableId bookingTime').lean(),
            isNearCurrentTimeToday
                ? TableOrderModel.find({ status: { $in: ['active', 'ending'] } }).select('tableId tableNumber').lean()
                : Promise.resolve([])
        ]);

        const bookedTableIds = new Set(
            bookingsInDay
                .filter(b => b.tableId && Math.abs(targetMinutes - parseTimeToMinutes(b.bookingTime)) < SLOT_DURATION_MINUTES)
                .map(b => b.tableId.toString())
        );

        const activeOrderTableIds = new Set(
            activeTableOrders.map(o => o.tableId?.toString()).filter(Boolean)
        );
        const activeOrderTableNumbers = new Set(
            activeTableOrders.map(o => String(o.tableNumber || '').toUpperCase().trim()).filter(Boolean)
        );

        const availableTables = tables
            .filter(table => {
                const tid = table._id.toString();
                if (bookedTableIds.has(tid)) return false;
                if (isNearCurrentTimeToday) {
                    const isOccupiedNow =
                        table.status === 'occupied' ||
                        activeOrderTableIds.has(tid) ||
                        activeOrderTableNumbers.has(String(table.tableNumber || '').toUpperCase().trim());
                    if (isOccupiedNow) return false;
                }
                return true;
            })
            .sort((a, b) => {
                if (a.capacity !== b.capacity) return a.capacity - b.capacity;
                return String(a.tableNumber).localeCompare(String(b.tableNumber), 'vi', { numeric: true });
            });

        return response.status(200).json({
            message: "Lấy danh sách bàn trống thành công",
            data: availableTables,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy danh sách bàn trống");
    }
}

// Get customer bookings (by phone or email)
export async function getCustomerBookingsController(request, response) {
    try {
        const { phone, email } = request.body || {};
        const caller = request.user;
        const isStaff = isBookingStaff(caller?.role);

        if (phone !== undefined && phone !== null && typeof phone !== "string") {
            return response.status(400).json({
                message: "Số điện thoại phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false
            });
        }
        if (email !== undefined && email !== null && typeof email !== "string") {
            return response.status(400).json({
                message: "Địa chỉ email phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false
            });
        }

        const cleanPhone = phone ? normalizeVNPhone(phone) : "";
        const cleanEmail = email ? email.trim().toLowerCase() : "";

        if (!cleanPhone && !cleanEmail) {
            return response.status(400).json({
                message: "Vui lòng cung cấp số điện thoại hoặc email",
                error: true,
                success: false
            });
        }

        const contactFilter = {};
        if (cleanPhone) contactFilter.phone = cleanPhone;
        if (cleanEmail) contactFilter.email = cleanEmail;

        let query = contactFilter;
        if (!isStaff) {
            const callerPhone = normalizeVNPhone(caller?.mobile || "");
            const callerEmail = (caller?.email || "").trim().toLowerCase();

            if (cleanPhone && (!callerPhone || cleanPhone !== callerPhone)) {
                return response.status(403).json({
                    message: "Bạn chỉ có thể tra cứu lịch đặt bàn của chính mình",
                    error: true,
                    success: false
                });
            }
            if (cleanEmail && (!callerEmail || cleanEmail !== callerEmail)) {
                return response.status(403).json({
                    message: "Bạn chỉ có thể tra cứu lịch đặt bàn của chính mình",
                    error: true,
                    success: false
                });
            }

            // Scope strictly to caller's own userId bookings (+ unowned guest bookings ONLY with verified email)
            const ownerScope = [{ userId: request.userId }];
            if (caller?.verify_email === true && callerEmail) {
                ownerScope.push({ userId: null, email: callerEmail });
            }
            query = { ...contactFilter, $or: ownerScope };
        }

        const bookings = await BookingModel.find(query)
            .populate('tableId', 'tableNumber capacity location')
            .sort({ bookingDate: -1, bookingTime: -1 });

        return response.status(200).json({
            message: "Lấy danh sách đặt bàn thành công",
            data: bookings,
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tra cứu đặt bàn");
    }
}

// Create SePay Payment Session for Booking (reuse existing paymentIntentId to prevent overwriting emailed QR!)
export async function createBookingPaymentSession(request, response) {
    try {
        await expireStalePendingBookings();

        const { bookingId } = request.body || {};

        if (!isValidObjectIdStr(bookingId)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false
            });
        }

        const booking = await BookingModel.findById(bookingId).populate('userId', 'name email');
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false
            });
        }

        if (!canAccessBooking(booking, request.user)) {
            return response.status(403).json({
                message: "Bạn không có quyền tạo phiên thanh toán cho đặt bàn này",
                error: true,
                success: false
            });
        }

        if (booking.depositPaid) {
            return response.status(400).json({
                message: "Đặt bàn này đã được thanh toán cọc",
                error: true,
                success: false
            });
        }

        if (booking.status !== 'pending') {
            return response.status(400).json({
                message: "Chỉ có thể tạo phiên thanh toán cho đặt bàn đang chờ xác nhận",
                error: true,
                success: false
            });
        }

        if ((booking.depositAmount || 0) <= 0) {
            return response.status(400).json({
                message: "Đặt bàn này không yêu cầu đặt cọc",
                error: true,
                success: false
            });
        }

        let paymentCode = booking.paymentIntentId;
        if (!paymentCode || !paymentCode.startsWith('RSH')) {
            paymentCode = await getUniquePaymentCode();
            booking.paymentIntentId = paymentCode;
            await booking.save();
        }

        const transferAmount = getTestAmount(booking.depositAmount);
        const checkoutUrl = `/payment/sepay?paymentId=${paymentCode}`;
        return response.status(200).json({
            success: true,
            error: false,
            id: paymentCode,
            url: checkoutUrl,
            checkoutUrl,
            amount: booking.depositAmount,
            transferAmount,
            memo: paymentCode,
            data: {
                url: checkoutUrl,
                amount: booking.depositAmount,
                transferAmount,
                paymentCode
            }
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tạo phiên thanh toán đặt cọc");
    }
}

// Get booking report data for analytics
export async function getBookingReportData(request, response) {
    try {
        const { startDate, endDate } = request.query || {};

        let parsedStart = null;
        let parsedEnd = null;

        if (startDate !== undefined && startDate !== "") {
            parsedStart = parseVNDate(startDate);
            if (!parsedStart) {
                return response.status(400).json({
                    message: "Ngày bắt đầu (startDate) không hợp lệ (định dạng YYYY-MM-DD)",
                    error: true,
                    success: false
                });
            }
        }
        if (endDate !== undefined && endDate !== "") {
            parsedEnd = parseVNDate(endDate);
            if (!parsedEnd) {
                return response.status(400).json({
                    message: "Ngày kết thúc (endDate) không hợp lệ (định dạng YYYY-MM-DD)",
                    error: true,
                    success: false
                });
            }
        }
        if (parsedStart && parsedEnd && parsedStart.startOfDay > parsedEnd.endOfDay) {
            return response.status(400).json({
                message: "Ngày bắt đầu không được lớn hơn ngày kết thúc",
                error: true,
                success: false
            });
        }

        const query = {};
        if (parsedStart || parsedEnd) {
            query.bookingDate = {
                ...(parsedStart ? { $gte: parsedStart.startOfDay } : {}),
                ...(parsedEnd ? { $lte: parsedEnd.endOfDay } : {})
            };
        }

        const bookings = await BookingModel.find(query)
            .select('status bookingTime bookingDate numberOfGuests depositAmount depositPaid depositRefunded depositRefundAmount refundStatus')
            .sort({ bookingDate: -1 })
            .lean();

        const totalBookings = bookings.length;
        const cancelledBookings = bookings.filter(b => b.status === 'cancelled').length;
        const confirmedBookings = bookings.filter(b => b.status === 'confirmed').length;
        const pendingBookings = bookings.filter(b => b.status === 'pending').length;
        const completedBookings = bookings.filter(b => b.status === 'completed').length;

        const paidDepositBookings = bookings.filter((b) => isRetainedDepositBooking(b));
        const totalDepositCollected = paidDepositBookings.reduce(
            (sum, b) => sum + getNetRetainedDepositAmount(b),
            0
        );
        const paidDepositCount = paidDepositBookings.length;

        const cancellationRate = totalBookings > 0
            ? ((cancelledBookings / totalBookings) * 100).toFixed(2)
            : "0";

        const hourCounts = {};
        bookings.forEach(booking => {
            if (typeof booking.bookingTime === "string" && booking.bookingTime.includes(":")) {
                const hour = booking.bookingTime.split(":")[0].trim();
                if (hour) hourCounts[hour] = (hourCounts[hour] || 0) + 1;
            }
        });

        const peakHours = Object.entries(hourCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([hour, count]) => ({
                hour: `${hour}:00`,
                count
            }));

        const totalGuests = bookings.reduce((sum, b) => sum + (Number(b.numberOfGuests) || 0), 0);
        const avgPartySize = totalBookings > 0
            ? (totalGuests / totalBookings).toFixed(1)
            : "0";

        const bookingsByDate = {};
        bookings.forEach(booking => {
            if (!booking.bookingDate) return;
            const d = new Date(booking.bookingDate);
            if (Number.isNaN(d.getTime())) return;
            const date = getVietnamNowParts(d).todayStr;
            if (!bookingsByDate[date]) {
                bookingsByDate[date] = { date, count: 0, guests: 0 };
            }
            bookingsByDate[date].count += 1;
            bookingsByDate[date].guests += Number(booking.numberOfGuests) || 0;
        });

        return response.status(200).json({
            message: "Lấy báo cáo đặt bàn thành công",
            data: {
                summary: {
                    totalBookings,
                    confirmedBookings,
                    pendingBookings,
                    cancelledBookings,
                    completedBookings,
                    cancellationRate: parseFloat(cancellationRate),
                    avgPartySize: parseFloat(avgPartySize),
                    totalDepositCollected,
                    paidDepositCount
                },
                peakHours,
                bookingsByDate: Object.values(bookingsByDate).sort((a, b) => a.date.localeCompare(b.date)),
                statusDistribution: {
                    pending: pendingBookings,
                    confirmed: confirmedBookings,
                    cancelled: cancelledBookings,
                    completed: completedBookings
                },
                hourDistribution: hourCounts
            },
            error: false,
            success: true
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy báo cáo đặt bàn");
    }
}

const PUBLIC_TRACK_NOT_FOUND_MSG =
    "Không tìm thấy thông tin đặt bàn hoặc liên kết theo dõi đã hết hiệu lực";

// Public tracking endpoint: GET /api/booking/track/:code (US25 — no login, strict PII whitelist, unified 404 anti-enumeration)
export async function getPublicBookingTrackingController(request, response) {
    try {
        await expireStalePendingBookings();

        const rawCode = typeof request.params?.code === "string" ? request.params.code.trim() : "";
        if (!isValidShareCode(rawCode)) {
            return response.status(404).json({
                message: PUBLIC_TRACK_NOT_FOUND_MSG,
                error: true,
                success: false,
            });
        }

        const booking = await BookingModel.findOne({
            shareCode: rawCode,
            shareEnabled: true,
        })
            .populate("tableId", "tableNumber capacity location")
            .select("_id shareCode shareEnabled status bookingDate bookingTime numberOfGuests tableId depositAmount depositPaid depositRefunded refundStatus createdAt updatedAt")
            .lean();

        if (!booking) {
            return response.status(404).json({
                message: PUBLIC_TRACK_NOT_FOUND_MSG,
                error: true,
                success: false,
            });
        }

        const activeTableOrder = await loadActiveTableOrderForBooking(booking);
        const safePayload = sanitizePublicTrackingPayload(booking, activeTableOrder);

        return response.status(200).json({
            message: "Lấy thông tin theo dõi đặt bàn công khai thành công",
            data: safePayload,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tra cứu đặt bàn công khai");
    }
}

// Toggle shareEnabled on a booking: PATCH /api/booking/:id/share (owner or staff)
export async function toggleBookingShareController(request, response) {
    try {
        const { id } = request.params || {};
        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false,
            });
        }

        const booking = await BookingModel.findById(id)
            .select("+cancelTokenHash")
            .populate("tableId", "tableNumber capacity location");
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false,
            });
        }

        if (!canAccessBooking(booking, request.user)) {
            return response.status(403).json({
                message: "Bạn không có quyền quản lý liên kết chia sẻ của đặt bàn này",
                error: true,
                success: false,
            });
        }

        if (!booking.shareCode) {
            booking.shareCode = generateShareCode();
            booking.shareCodeUpdatedAt = new Date();
        }

        const nextEnabled =
            typeof request.body?.shareEnabled === "boolean"
                ? request.body.shareEnabled
                : !booking.shareEnabled;
        booking.shareEnabled = nextEnabled;
        await booking.save();

        if (nextEnabled) {
            const activeOrder = await loadActiveTableOrderForBooking(booking);
            emitPublicTrackingUpdated(booking, activeOrder);
        } else {
            emitPublicTrackingRevoked(booking.shareCode);
        }

        return response.status(200).json({
            message: nextEnabled
                ? "Đã bật liên kết theo dõi đặt bàn công khai"
                : "Đã tắt liên kết theo dõi đặt bàn công khai",
            data: {
                _id: booking._id,
                shareCode: booking.shareCode,
                shareEnabled: booking.shareEnabled,
                shareCodeUpdatedAt: booking.shareCodeUpdatedAt,
            },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Không thể cập nhật trạng thái chia sẻ đặt bàn");
    }
}

// Regenerate shareCode to immediately revoke old link: POST /api/booking/:id/share/regenerate
export async function regenerateBookingShareCodeController(request, response) {
    try {
        const { id } = request.params || {};
        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đặt bàn không hợp lệ",
                error: true,
                success: false,
            });
        }

        const booking = await BookingModel.findById(id)
            .select("+cancelTokenHash")
            .populate("tableId", "tableNumber capacity location");
        if (!booking) {
            return response.status(404).json({
                message: "Không tìm thấy đặt bàn",
                error: true,
                success: false,
            });
        }

        if (!canAccessBooking(booking, request.user)) {
            return response.status(403).json({
                message: "Bạn không có quyền tạo lại mã chia sẻ cho đặt bàn này",
                error: true,
                success: false,
            });
        }

        const oldCode = booking.shareCode;
        booking.shareCode = generateShareCode();
        booking.shareEnabled = true;
        booking.shareCodeUpdatedAt = new Date();
        await booking.save();

        if (oldCode) {
            emitPublicTrackingRevoked(oldCode);
        }

        return response.status(200).json({
            message: "Đã tạo mới liên kết theo dõi công khai (liên kết cũ đã bị thu hồi)",
            data: {
                _id: booking._id,
                shareCode: booking.shareCode,
                shareEnabled: booking.shareEnabled,
                shareCodeUpdatedAt: booking.shareCodeUpdatedAt,
            },
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Không thể tạo mới liên kết theo dõi");
    }
}
