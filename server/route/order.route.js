import { Router } from 'express';
import auth from '../middleware/auth.js';
import requireRole from '../middleware/roleAuth.js';
import { createRateLimiter } from '../utils/validation.js';
import {
    getOrderDetailsController,
    paymentController,
    getAllOrdersController,
    updateOrderStatusController,
    handleSePayWebhook,
    getPaymentStatusController,
    getPaymentDetailsController,
    assignSepayCodeController,
    cleanupCancelledPaymentController
} from '../controllers/order.controller.js';

const orderRouter = Router();

const paymentReadLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 60,
    message: 'Bạn kiểm tra thanh toán quá nhanh. Vui lòng thử lại sau ít phút.',
});

const checkoutLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 30,
    message: 'Bạn tạo phiên thanh toán quá nhanh. Vui lòng thử lại sau ít phút.',
    keyGenerator: (req) => (req.userId ? `user:${req.userId}` : (req.ip || req.socket?.remoteAddress || 'unknown')),
});

orderRouter.post('/checkout', auth, checkoutLimiter, paymentController);
orderRouter.post('/cancel-payment', auth, cleanupCancelledPaymentController);
orderRouter.post('/assign-sepay-code', auth, assignSepayCodeController);
orderRouter.post('/sepay-webhook', handleSePayWebhook);
orderRouter.get('/payment-status/:paymentId', paymentReadLimiter, getPaymentStatusController);
orderRouter.get('/payment-details/:paymentId', paymentReadLimiter, getPaymentDetailsController);
orderRouter.get('/webhook-test', auth, requireRole('MANAGER'), (req, res) => {
    console.log('=== WEBHOOK TEST ENDPOINT CALLED ===');
    res.json({ message: 'Webhook endpoint is working', timestamp: new Date() });
});
orderRouter.get('/order-list', auth, getOrderDetailsController);
orderRouter.get('/all-orders', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), getAllOrdersController);
orderRouter.put('/update-status/:orderId', auth, requireRole('MANAGER', 'CASHIER'), updateOrderStatusController);

export default orderRouter;
