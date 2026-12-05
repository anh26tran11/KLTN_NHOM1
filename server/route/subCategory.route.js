import { Router } from "express";
import auth from './../middleware/auth.js';
import requireRole from "../middleware/roleAuth.js";
import {
    addSubCategoryController,
    deleteSubCategoryController,
    getSubCategoryController,
    updateSubCategoryController
} from "../controllers/subCategory.controller.js";

const subCategoryRouter = Router()

subCategoryRouter.post('/add-sub-category', auth, requireRole('MANAGER'), addSubCategoryController)
subCategoryRouter.get('/get-sub-category', getSubCategoryController)
subCategoryRouter.put('/update-sub-category', auth, requireRole('MANAGER'), updateSubCategoryController)
subCategoryRouter.delete('/delete-sub-category', auth, requireRole('MANAGER'), deleteSubCategoryController)

export default subCategoryRouter