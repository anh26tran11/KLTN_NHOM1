import { Router } from 'express';
import jwt from 'jsonwebtoken';
import auth from '../middleware/auth.js';
import requireRole from '../middleware/roleAuth.js';
import { createRateLimiter, extractBearerToken } from '../utils/validation.js';
import {
    getOrderDetailsController,
    paymentController,
    getAllOrdersController,
    updateOrderStatusController,
    handleSePayWebhook,
    getPaymentStatusController,
    getPaymentDetailsController,
    getPublicPaymentConfigController,
    assignSepayCodeController,
    cleanupCancelledPaymentController
} from '../controllers/order.controller.js';

const orderRouter = Router();

const getClientIp = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

// Cryptographically verify JWT so clients cannot spoof userId via headers/query/body
const getVerifiedPaymentReaderUserId = (req) => {
    const secret = process.env.SECRET_KEY_ACCESS_TOKEN;
    if (!secret) return null;
    const token = extractBearerToken(req.headers?.authorization) || req.cookies?.accessToken;
    if (!token || typeof token !== 'string') return null;
    try {
        const decoded = jwt.verify(token, secret);
        if (
            decoded?.type === 'reset_password' ||
            decoded?.purpose === 'verify_email' ||
            (decoded?.purpose && decoded.purpose !== 'access')
        ) {
            return null;
        }
        const uid = decoded?.id || decoded?._id;
        return uid ? String(uid) : null;
    } catch {
        return null;
    }
};

// Authenticated users on shared restaurant Wi-Fi get independent per-user+IP buckets; guests fall back to IP
const paymentReadLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 60,
    keyGenerator: (req) => {
        const ip = getClientIp(req);
        const uid = getVerifiedPaymentReaderUserId(req);
        return uid ? `user:${uid}:ip:${ip}` : `ip:${ip}`;
    },
    message: 'Bạn kiểm tra thanh toán quá nhanh. Vui lòng thử lại sau ít phút.',
});

// Secondary IP ceiling still prevents multi-account flooding from one network
const paymentReadIpLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 300,
    keyGenerator: (req) => `ip:${getClientIp(req)}`,
    message: 'Lưu lượng kiểm tra thanh toán từ mạng này quá cao. Vui lòng thử lại sau ít phút.',
});

const checkoutLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    message: 'Bạn tạo phiên thanh toán quá nhanh. Vui lòng thử lại sau ít phút.',
    keyGenerator: (req) => (req.userId ? `user:${req.userId}` : getClientIp(req)),
});

orderRouter.post('/checkout', auth, checkoutLimiter, paymentController);
orderRouter.post('/cancel-payment', auth, cleanupCancelledPaymentController);
orderRouter.post('/assign-sepay-code', auth, assignSepayCodeController);
orderRouter.post('/sepay-webhook', handleSePayWebhook);
orderRouter.get('/payment-config', paymentReadIpLimiter, getPublicPaymentConfigController);
orderRouter.get('/payment-status/:paymentId', paymentReadIpLimiter, paymentReadLimiter, getPaymentStatusController);
orderRouter.get('/payment-details/:paymentId', paymentReadIpLimiter, paymentReadLimiter, getPaymentDetailsController);
orderRouter.get('/webhook-test', auth, requireRole('MANAGER'), (req, res) => {
    console.log('=== WEBHOOK TEST ENDPOINT CALLED ===');
    res.json({ message: 'Webhook endpoint is working', timestamp: new Date() });
});
orderRouter.get('/order-list', auth, getOrderDetailsController);
orderRouter.get('/all-orders', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), getAllOrdersController);
orderRouter.put('/update-status/:orderId', auth, requireRole('MANAGER', 'CASHIER'), updateOrderStatusController);

export default orderRouter;
