import { Router } from 'express';
import auth from '../middleware/auth.js';
import requireRole from '../middleware/roleAuth.js';
import {
    cancelTableOrder,
    getAllActiveTableOrders,
    staffAddItemsToTableOrder,
    endTableOrder,
    confirmTableOrderPayment,
    getKitchenItems,
    updateKitchenItemStatus,
    getCustomerActiveDishes,
    customerPlaceTableOrder,
    customerRequestPayment
} from '../controllers/tableOrder.controller.js';

const tableOrderRouter = Router();

// Customer operations
tableOrderRouter.get('/customer/active-dishes', auth, getCustomerActiveDishes);
tableOrderRouter.post('/customer/place-order', auth, customerPlaceTableOrder);
tableOrderRouter.post('/customer/request-payment', auth, customerRequestPayment);

// Staff operations (Waiter / Cashier / Manager)
tableOrderRouter.get('/all-active', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), getAllActiveTableOrders);
tableOrderRouter.post('/staff-add-items', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), staffAddItemsToTableOrder);
tableOrderRouter.post('/end-order', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), endTableOrder);
tableOrderRouter.post('/confirm-payment', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), confirmTableOrderPayment);
tableOrderRouter.post('/cancel', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), cancelTableOrder);

// Kitchen operations (Chef / Manager; item-status role-per-status enforced in controller)
tableOrderRouter.get('/kitchen/items', auth, requireRole('MANAGER', 'CHEF'), getKitchenItems);
tableOrderRouter.put('/kitchen/item-status', auth, requireRole('MANAGER', 'CHEF', 'WAITER', 'CASHIER'), updateKitchenItemStatus);

export default tableOrderRouter;
