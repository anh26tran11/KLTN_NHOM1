import { Router } from "express";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";
import {
    addCategoryController,
    deleteCategoryController,
    getCategoryController,
    updateCategoryController,
    getDeletedCategoriesController,
    restoreCategoryController,
    hardDeleteCategoryController
} from "../controllers/category.controller.js";

const categoryRouter = Router()

categoryRouter.post('/add-category', auth, requireRole('MANAGER'), addCategoryController)
categoryRouter.get('/get-category', getCategoryController)
categoryRouter.put('/update-category', auth, requireRole('MANAGER'), updateCategoryController)
categoryRouter.delete('/delete-category', auth, requireRole('MANAGER'), deleteCategoryController)

// New routes for soft delete functionality
categoryRouter.get('/get-deleted-categories', auth, requireRole('MANAGER'), getDeletedCategoriesController)
categoryRouter.put('/restore-category', auth, requireRole('MANAGER'), restoreCategoryController)
categoryRouter.delete('/hard-delete-category', auth, requireRole('MANAGER'), hardDeleteCategoryController)

export default categoryRouter