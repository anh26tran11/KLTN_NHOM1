import { Router } from "express";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";
import { createRateLimiter, normalizeVNPhone } from "../utils/validation.js";
import {
    createBookingController,
    getAllBookingsController,
    getBookingByIdController,
    updateBookingController,
    cancelBookingController,
    confirmBookingRefundController,
    confirmBookingController,
    getAvailableTablesForBookingController,
    getAvailableTimeSlotsController,
    getCustomerBookingsController,
    createBookingPaymentSession,
    getBookingReportData,
    resendBookingDepositEmailController,
    getMyBookingsController,
    getPublicBookingTrackingController,
    toggleBookingShareController,
    regenerateBookingShareCodeController
} from "../controllers/booking.controller.js";

const bookingRouter = Router();

const bookingCreateIpLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: "Quá nhiều yêu cầu đặt bàn từ địa chỉ IP này. Vui lòng thử lại sau ít phút."
});

const bookingCreatePhoneLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    keyGenerator: (req) => `${req.ip || req.socket?.remoteAddress || "unknown"}:${normalizeVNPhone(req.body?.phone || "")}`,
    message: "Bạn gửi quá nhiều yêu cầu đặt bàn. Vui lòng thử lại sau ít phút."
});

const resendDepositEmailLimiter = createRateLimiter({
    windowMs: 10 * 60 * 1000,
    max: 5,
    keyGenerator: (req) => `${req.userId || req.ip || req.socket?.remoteAddress || "unknown"}`,
    message: "Bạn đã gửi lại email đặt cọc quá nhiều lần. Vui lòng thử lại sau."
});

const publicTrackingLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 25,
    message: "Quá nhiều yêu cầu tra cứu đặt bàn. Vui lòng thử lại sau 1 phút."
});

// Public booking tracking endpoint (US25 /track/:code — NO auth required, anti-enumeration 404, strict PII whitelist)
bookingRouter.get('/track/:code', publicTrackingLimiter, getPublicBookingTrackingController);
bookingRouter.patch('/:id/share', auth, toggleBookingShareController);
bookingRouter.post('/:id/share/regenerate', auth, regenerateBookingShareCodeController);

bookingRouter.post('/create', auth, bookingCreateIpLimiter, bookingCreatePhoneLimiter, createBookingController);
bookingRouter.post('/resend-deposit-email', auth, resendDepositEmailLimiter, resendBookingDepositEmailController);
bookingRouter.get('/get-all', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), getAllBookingsController);
bookingRouter.get('/my-bookings', auth, getMyBookingsController);
bookingRouter.get('/get/:id', auth, getBookingByIdController);
bookingRouter.put('/update', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), updateBookingController);
bookingRouter.delete('/cancel', auth, cancelBookingController);
bookingRouter.put('/confirm-refund', auth, requireRole('MANAGER'), confirmBookingRefundController);
bookingRouter.patch('/confirm', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), confirmBookingController);
bookingRouter.post('/available-slots', getAvailableTimeSlotsController);
bookingRouter.post('/available-tables', getAvailableTablesForBookingController);
bookingRouter.post('/customer-bookings', auth, getCustomerBookingsController);
bookingRouter.post('/create-payment-session', auth, createBookingPaymentSession);

// Booking with pre-order notice (policy: only table booking in advance, no dish pre-order to ensure fairness)
bookingRouter.all(['/create-with-preorder', '/get-with-preorder/:id', '/create-preorder-payment-session'], (req, res) => {
    return res.status(400).json({
        message: "Nhà hàng hiện chỉ nhận đặt bàn trước nhằm đảm bảo tính công bằng cho tất cả khách hàng; không áp dụng gọi món trước. Quý khách vui lòng gọi món trực tiếp khi đến nhà hàng.",
        error: true,
        success: false
    });
});

// Report route
bookingRouter.get('/report', auth, requireRole('MANAGER'), getBookingReportData);

export default bookingRouter;
