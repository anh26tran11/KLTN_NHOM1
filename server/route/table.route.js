import { Router } from "express";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";
import {
    createTableController,
    getAllTablesController,
    getTableByIdController,
    updateTableController,
    deleteTableController,
    updateTableStatusController,
    getAvailableTablesController,
    getTablesAvailabilityByTimeController
} from "../controllers/table.controller.js";

const tableRouter = Router();

tableRouter.post('/create', auth, requireRole('MANAGER'), createTableController);
tableRouter.get('/get-all', getAllTablesController);
tableRouter.get('/availability-by-time', auth, requireRole('MANAGER', 'WAITER', 'CASHIER'), getTablesAvailabilityByTimeController);
tableRouter.get('/get/:id', getTableByIdController);
tableRouter.put('/update', auth, requireRole('MANAGER'), updateTableController);
tableRouter.delete('/delete', auth, requireRole('MANAGER'), deleteTableController);
tableRouter.patch('/update-status', auth, requireRole('MANAGER', 'WAITER'), updateTableStatusController);
tableRouter.get('/available', getAvailableTablesController);

export default tableRouter;
