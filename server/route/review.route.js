import { Router } from "express";
import auth from "../middleware/auth.js";
import requireRole from "../middleware/roleAuth.js";
import {
    createReview,
    getProductReviews,
    getAllReviews,
    replyToReview,
    checkCanReview,
    getMyReviews,
    updateReview,
    deleteReview,
    toggleHideReview
} from "../controllers/review.controller.js";

const reviewRouter = Router();

reviewRouter.post("/create", auth, createReview);
reviewRouter.get("/product/:productId", getProductReviews);
reviewRouter.get("/all", auth, requireRole("MANAGER"), getAllReviews);
reviewRouter.put("/reply/:id", auth, requireRole("MANAGER"), replyToReview);
reviewRouter.get("/can-review/:productId", auth, checkCanReview);
reviewRouter.get("/my", auth, getMyReviews);

// PB19 & PB20
reviewRouter.put("/update/:id", auth, updateReview);
reviewRouter.delete("/delete/:id", auth, deleteReview);
reviewRouter.put("/toggle-hide/:id", auth, requireRole("MANAGER"), toggleHideReview);

export default reviewRouter;
