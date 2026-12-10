import { Router } from "express";
import auth from './../middleware/auth.js';
import requireRole from '../middleware/roleAuth.js';
import {
    addProductController,
    deleteProductDetails,
    getDeletedProductsController,
    restoreProductController,
    hardDeleteProductController,
    getProductByCategory,
    getProductByCategoryAndSubCategory,
    getProductController,
    getProductDetails,
    searchProduct,
    updateProductDetails,
    getInitialProducts,
    getFeaturedProducts
} from "../controllers/product.controller.js";

const productRouter = Router()

productRouter.post('/add-product', auth, requireRole('MANAGER'), addProductController)
productRouter.post('/get-product', getProductController)
productRouter.post('/get-product-by-category', getProductByCategory)
productRouter.post('/get-product-by-category-and-subcategory', getProductByCategoryAndSubCategory)
productRouter.post('/get-product-details', getProductDetails)

//update product
productRouter.put('/update-product-details', auth, requireRole('MANAGER'), updateProductDetails)

//delete product (soft delete, restore, hard delete)
productRouter.delete('/delete-product', auth, requireRole('MANAGER'), deleteProductDetails)
productRouter.get('/get-deleted-products', auth, requireRole('MANAGER'), getDeletedProductsController)
productRouter.put('/restore-product', auth, requireRole('MANAGER'), restoreProductController)
productRouter.delete('/hard-delete-product', auth, requireRole('MANAGER'), hardDeleteProductController)

//search product
productRouter.post('/search-product', searchProduct)

//get initial products
productRouter.post('/initial-products', getInitialProducts)

//get featured products
productRouter.get('/featured-products', getFeaturedProducts)

export default productRouter