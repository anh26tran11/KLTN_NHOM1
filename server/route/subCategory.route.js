import { Router } from "express";
import auth from './../middleware/auth.js';
import requireRole from "../middleware/roleAuth.js";
import {
    addSubCategoryController,
    deleteSubCategoryController,
    getSubCategoryController,
    updateSubCategoryController,
    getDeletedSubCategoriesController,
    restoreSubCategoryController,
    hardDeleteSubCategoryController,
} from "../controllers/subCategory.controller.js";

const subCategoryRouter = Router()

subCategoryRouter.post('/add-sub-category', auth, requireRole('MANAGER'), addSubCategoryController)
subCategoryRouter.get('/get-sub-category', getSubCategoryController)
subCategoryRouter.put('/update-sub-category', auth, requireRole('MANAGER'), updateSubCategoryController)
subCategoryRouter.delete('/delete-sub-category', auth, requireRole('MANAGER'), deleteSubCategoryController)
subCategoryRouter.get('/get-deleted-sub-categories', auth, requireRole('MANAGER'), getDeletedSubCategoriesController)
subCategoryRouter.put('/restore-sub-category', auth, requireRole('MANAGER'), restoreSubCategoryController)
subCategoryRouter.delete('/hard-delete-sub-category', auth, requireRole('MANAGER'), hardDeleteSubCategoryController)

export default subCategoryRouter