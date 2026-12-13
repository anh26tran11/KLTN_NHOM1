import mongoose from "mongoose";
import ReviewModel from "../models/review.model.js";
import ProductModel from "../models/product.model.js";
import UserModel from "../models/user.model.js";
import OrderModel from "../models/order.model.js";
import TableOrderModel from "../models/tableOrder.model.js";
import NotificationModel from "../models/notification.model.js";
import { emitNotification } from "../socket/appSocket.js";
import {
    isValidObjectIdStr,
    isValidHttpUrl,
    parseStrictInt,
    parsePagination,
    parseVNDate,
    handleControllerError,
} from "../utils/validation.js";
import { moderateReviewContent } from "../utils/contentModeration.js";

const MAX_REVIEW_IMAGES = 5;
const MAX_COMMENT_LENGTH = 2000;

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function validateImages(images) {
    if (images === undefined) return { ok: true, value: undefined };
    if (!Array.isArray(images)) {
        return { ok: false, message: "Danh sách hình ảnh phải là một mảng hợp lệ" };
    }
    if (images.length > MAX_REVIEW_IMAGES) {
        return { ok: false, message: `Tối đa ${MAX_REVIEW_IMAGES} hình ảnh cho mỗi đánh giá` };
    }
    const cleaned = [];
    for (const img of images) {
        if (!isValidHttpUrl(img)) {
            return { ok: false, message: "Mỗi URL hình ảnh phải là đường dẫn http/https hợp lệ" };
        }
        cleaned.push(img.trim());
    }
    return { ok: true, value: cleaned };
}

// Helper tìm đơn hàng đã thanh toán của khách cho món ăn (chỉ khớp theo userId đã xác thực)
async function findPaidOrderForProduct(user, productId) {
    if (!user?._id || user.role !== "USER" || !productId) {
        return { hasOrdered: false, orderCode: null };
    }

    const userId = user._id;

    // 1. Kiểm tra trong OrderModel (ưu tiên đơn mới nhất đã thanh toán thực tế)
    const matchedOrder = await OrderModel.findOne({
        userId,
        status: { $ne: "cancelled" },
        isTemporary: { $ne: true },
        is_deleted: { $ne: true },
        $and: [
            {
                $or: [
                    { productId },
                    { "preOrderItems.productId": productId },
                ],
            },
            {
                $or: [
                    { isPaid: true },
                    { payment_status: { $in: ["Đã thanh toán", "PAID", "Thanh toán thành công"] } },
                ],
            },
        ],
    })
        .sort({ createdAt: -1 })
        .select("orderId paymentId")
        .lean();

    if (matchedOrder) {
        const code =
            matchedOrder.orderId ||
            (matchedOrder.paymentId
                ? `PAY-${matchedOrder.paymentId}`
                : `HD-${String(matchedOrder._id).slice(-6).toUpperCase()}`);
        return { hasOrdered: true, orderCode: code };
    }

    // 2. Kiểm tra trong TableOrderModel (gọi món tại bàn và đã thanh toán, chỉ khớp userId)
    const matchedTableOrder = await TableOrderModel.findOne({
        userId,
        "items.productId": productId,
        status: "paid",
    })
        .sort({ createdAt: -1 })
        .select("paymentId tableNumber")
        .lean();

    if (matchedTableOrder) {
        const code =
            (matchedTableOrder.paymentId && String(matchedTableOrder.paymentId).trim()) ||
            `TB-BÀN${matchedTableOrder.tableNumber || ""}-${String(matchedTableOrder._id).slice(-6).toUpperCase()}`;
        return { hasOrdered: true, orderCode: code };
    }

    return { hasOrdered: false, orderCode: null };
}

// Customer creates a review (PB19)
export async function createReview(request, response) {
    try {
        const user = request.user;
        const userId = user?._id || request.userId;
        // Ignore client-supplied orderId — always persist server-verified orderCode
        const { productId, rating, comment, images } = request.body || {};

        if (!isValidObjectIdStr(productId)) {
            return response.status(400).json({
                message: "Mã món ăn không hợp lệ",
                error: true,
                success: false,
            });
        }

        const parsedRating = parseStrictInt(rating, { min: 1, max: 5 });
        if (parsedRating === null) {
            return response.status(400).json({
                message: "Số sao đánh giá phải là số nguyên từ 1 đến 5",
                error: true,
                success: false,
            });
        }

        if (typeof comment !== "string") {
            return response.status(400).json({
                message: "Nội dung nhận xét phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false,
            });
        }
        const cleanComment = comment.trim();
        if (cleanComment.length === 0 || cleanComment.length > MAX_COMMENT_LENGTH) {
            return response.status(400).json({
                message: `Nội dung nhận xét phải từ 1 đến ${MAX_COMMENT_LENGTH} ký tự`,
                error: true,
                success: false,
            });
        }

        const moderation = moderateReviewContent(cleanComment);
        if (!moderation.ok) {
            return response.status(400).json({
                message: moderation.message,
                code: "CONTENT_VIOLATION",
                error: true,
                success: false,
            });
        }

        const imgCheck = validateImages(images);
        if (!imgCheck.ok) {
            return response.status(400).json({
                message: imgCheck.message,
                error: true,
                success: false,
            });
        }

        const productExists = await ProductModel.exists({ _id: productId });
        if (!productExists) {
            return response.status(404).json({
                message: "Không tìm thấy món ăn",
                error: true,
                success: false,
            });
        }

        const { hasOrdered, orderCode } = await findPaidOrderForProduct(user, productId);
        if (!hasOrdered) {
            return response.status(403).json({
                message: "Bạn chỉ có thể đánh giá những món ăn bạn đã gọi và thanh toán tại nhà hàng (tránh đánh giá ảo)",
                error: true,
                success: false,
            });
        }

        const existingReview = await ReviewModel.exists({ userId, productId });
        if (existingReview) {
            return response.status(409).json({
                message: "Bạn đã đánh giá món ăn này rồi. Bạn có thể chỉnh sửa đánh giá hiện tại của mình",
                error: true,
                success: false,
            });
        }

        const newReview = await ReviewModel.create({
            userId,
            productId,
            orderId: orderCode || null,
            rating: parsedRating,
            comment: cleanComment,
            images: imgCheck.value || [],
        });

        const populatedReview = await ReviewModel.findById(newReview._id)
            .populate("userId", "name avatar")
            .lean();

        return response.status(201).json({
            message: "Cảm ơn bạn đã gửi đánh giá!",
            error: false,
            success: true,
            data: populatedReview,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi gửi đánh giá");
    }
}

// Get reviews for a single product (Public) - Không hiển thị đánh giá bị ẩn
export async function getProductReviews(request, response) {
    try {
        const { productId } = request.params;

        if (!isValidObjectIdStr(productId)) {
            return response.status(400).json({
                message: "Mã món ăn không hợp lệ",
                error: true,
                success: false,
            });
        }

        const pagination = parsePagination(request.query?.page, request.query?.limit, {
            defaultLimit: 50,
            maxLimit: 100,
        });
        if (pagination.error) {
            return response.status(400).json({
                message: pagination.error,
                error: true,
                success: false,
            });
        }

        const { page, limit, skip } = pagination;
        const productObjectId = new mongoose.Types.ObjectId(productId);
        const filter = { productId: productObjectId, isHidden: { $ne: true } };

        const [reviews, breakdownAgg] = await Promise.all([
            ReviewModel.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("userId", "name avatar")
                .populate("reply.repliedBy", "name role")
                .lean(),
            ReviewModel.aggregate([
                { $match: filter },
                {
                    $group: {
                        _id: { $round: ["$rating", 0] },
                        count: { $sum: 1 },
                        sum: { $sum: "$rating" },
                    },
                },
            ]),
        ]);

        const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
        let totalReviews = 0;
        let ratingSum = 0;

        for (const bucket of breakdownAgg) {
            const star = bucket._id;
            if (breakdown[star] !== undefined) {
                breakdown[star] += bucket.count;
            }
            totalReviews += bucket.count;
            ratingSum += bucket.sum || 0;
        }

        const averageRating = totalReviews > 0 ? Number((ratingSum / totalReviews).toFixed(1)) : 0;

        return response.status(200).json({
            message: "Lấy đánh giá thành công",
            error: false,
            success: true,
            data: {
                reviews,
                totalReviews,
                averageRating,
                breakdown,
                pagination: { page, limit, total: totalReviews },
            },
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy đánh giá");
    }
}

// Manager gets all reviews (read-only, single aggregation for KPI stats, optional pagination)
export async function getAllReviews(request, response) {
    try {
        const user = request.user;
        if (!user || user.role !== "MANAGER") {
            return response.status(403).json({
                message: "Chỉ quản lý mới có quyền truy cập trang này",
                error: true,
                success: false,
            });
        }

        const { rating, replied, search, isHidden, productId, startDate, endDate, page: rawPage, limit: rawLimit } = request.query || {};

        if (search !== undefined && typeof search !== "string") {
            return response.status(400).json({
                message: "Tham số tìm kiếm không hợp lệ",
                error: true,
                success: false,
            });
        }
        const searchTerm = typeof search === "string" ? search.trim() : "";
        if (searchTerm.length > 200) {
            return response.status(400).json({
                message: "Từ khóa tìm kiếm tối đa 200 ký tự",
                error: true,
                success: false,
            });
        }

        const pagination = parsePagination(rawPage, rawLimit, {
            defaultLimit: 100,
            maxLimit: 100,
        });
        if (pagination.error) {
            return response.status(400).json({
                message: pagination.error,
                error: true,
                success: false,
            });
        }

        const query = {};
        if (rating !== undefined && rating !== "" && rating !== "all") {
            const parsedRating = parseStrictInt(rating, { min: 1, max: 5 });
            if (parsedRating === null) {
                return response.status(400).json({
                    message: "Tham số rating phải là số nguyên từ 1 đến 5",
                    error: true,
                    success: false,
                });
            }
            query.rating = parsedRating;
        }

        if (replied === "true") {
            query["reply.comment"] = { $ne: null };
        } else if (replied === "false") {
            query["reply.comment"] = null;
        }

        if (isHidden === "true") {
            query.isHidden = true;
        } else if (isHidden === "false") {
            query.isHidden = { $ne: true };
        }

        if (productId !== undefined && productId !== "" && productId !== "all") {
            if (!isValidObjectIdStr(productId)) {
                return response.status(400).json({
                    message: "Mã món ăn không hợp lệ",
                    error: true,
                    success: false,
                });
            }
            query.productId = new mongoose.Types.ObjectId(productId);
        }

        const hasStartDate = startDate !== undefined && startDate !== null && String(startDate).trim() !== "";
        const hasEndDate = endDate !== undefined && endDate !== null && String(endDate).trim() !== "";
        if (hasStartDate || hasEndDate) {
            const parsedStart = hasStartDate ? parseVNDate(String(startDate).trim()) : null;
            const parsedEnd = hasEndDate ? parseVNDate(String(endDate).trim()) : null;
            if ((hasStartDate && !parsedStart) || (hasEndDate && !parsedEnd)) {
                return response.status(400).json({
                    message: "Khoảng ngày lọc không hợp lệ (định dạng YYYY-MM-DD)",
                    error: true,
                    success: false,
                });
            }
            if (parsedStart && parsedEnd && parsedStart.startOfDay > parsedEnd.endOfDay) {
                return response.status(400).json({
                    message: "Ngày bắt đầu không được lớn hơn ngày kết thúc",
                    error: true,
                    success: false,
                });
            }
            query.createdAt = {};
            if (parsedStart) query.createdAt.$gte = parsedStart.startOfDay;
            if (parsedEnd) query.createdAt.$lte = parsedEnd.endOfDay;
        }

        if (searchTerm) {
            const regex = new RegExp(escapeRegex(searchTerm), "i");
            const [matchedUsers, matchedProducts] = await Promise.all([
                UserModel.find({ name: regex }).select("_id").limit(200).lean(),
                ProductModel.find({ name: regex }).select("_id").limit(200).lean(),
            ]);
            const orClauses = [
                { orderId: regex },
                { comment: regex },
            ];
            if (matchedUsers.length > 0) {
                orClauses.push({ userId: { $in: matchedUsers.map((u) => u._id) } });
            }
            if (matchedProducts.length > 0) {
                orClauses.push({ productId: { $in: matchedProducts.map((p) => p._id) } });
            }
            query.$or = orClauses;
        }

        const { page, limit, skip } = pagination;

        const [statsResult, reviews, filteredTotal] = await Promise.all([
            ReviewModel.aggregate([
                {
                    $group: {
                        _id: null,
                        totalReviews: { $sum: 1 },
                        pendingReplies: {
                            $sum: {
                                $cond: [
                                    { $eq: [{ $ifNull: ["$reply.comment", ""] }, ""] },
                                    1,
                                    0,
                                ],
                            },
                        },
                        ratingSum: { $sum: { $ifNull: ["$rating", 0] } },
                    },
                },
            ]),
            ReviewModel.find(query)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("userId", "name email mobile avatar")
                .populate("productId", "name image price")
                .populate("reply.repliedBy", "name role")
                .lean(),
            ReviewModel.countDocuments(query),
        ]);

        const statsAgg = statsResult[0];
        const overallTotal = statsAgg?.totalReviews || 0;
        const overallPending = statsAgg?.pendingReplies || 0;
        const overallAvg = overallTotal > 0
            ? Number((statsAgg.ratingSum / overallTotal).toFixed(1))
            : 0;

        return response.status(200).json({
            message: "Lấy danh sách đánh giá thành công",
            error: false,
            success: true,
            data: reviews,
            summary: {
                totalReviews: overallTotal,
                pendingReplies: overallPending,
                avgRating: overallAvg,
            },
            pagination: {
                page,
                limit,
                total: filteredTotal,
            },
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy danh sách đánh giá");
    }
}

// Manager replies to a review
export async function replyToReview(request, response) {
    try {
        const user = request.user;
        if (!user || user.role !== "MANAGER") {
            return response.status(403).json({
                message: "Chỉ quản lý mới có quyền phản hồi đánh giá",
                error: true,
                success: false,
            });
        }

        const { id } = request.params;
        const { comment } = request.body || {};

        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đánh giá không hợp lệ",
                error: true,
                success: false,
            });
        }

        if (typeof comment !== "string") {
            return response.status(400).json({
                message: "Nội dung phản hồi phải là chuỗi ký tự hợp lệ",
                error: true,
                success: false,
            });
        }
        const cleanComment = comment.trim();
        if (cleanComment.length === 0 || cleanComment.length > MAX_COMMENT_LENGTH) {
            return response.status(400).json({
                message: `Nội dung phản hồi phải từ 1 đến ${MAX_COMMENT_LENGTH} ký tự`,
                error: true,
                success: false,
            });
        }

        const review = await ReviewModel.findById(id);
        if (!review) {
            return response.status(404).json({
                message: "Không tìm thấy đánh giá",
                error: true,
                success: false,
            });
        }

        review.reply = {
            comment: cleanComment,
            repliedBy: user._id,
            repliedAt: new Date(),
        };

        await review.save();

        const updatedReview = await ReviewModel.findById(id)
            .populate("userId", "name avatar")
            .populate("productId", "name image")
            .populate("reply.repliedBy", "name role")
            .lean();

        // Notify the customer who wrote the review (FUNC-QLDG06)
        if (review.userId) {
            try {
                const dishName = updatedReview?.productId?.name || "món ăn";
                const replyPreview = cleanComment.length > 140
                    ? `${cleanComment.slice(0, 140)}…`
                    : cleanComment;
                const customerNotif = await NotificationModel.create({
                    title: `Nhà hàng đã phản hồi đánh giá món "${dishName}"`,
                    message: `Quản lý RestoHub đã phản hồi nhận xét của bạn: "${replyPreview}"`,
                    type: "GENERAL",
                    sender: user._id,
                    targetRole: "USER",
                    recipient: review.userId,
                    metadata: {
                        reviewId: review._id,
                        productId: review.productId,
                    },
                });
                emitNotification(customerNotif);
            } catch (notifErr) {
                console.error("[replyToReview] Notification error:", notifErr?.message || notifErr);
            }
        }

        return response.status(200).json({
            message: "Đã phản hồi đánh giá của khách hàng",
            error: false,
            success: true,
            data: updatedReview,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi phản hồi đánh giá");
    }
}

// Customer checks if they can review a product (PB19)
export async function checkCanReview(request, response) {
    try {
        const user = request.user;
        const userId = user?._id || request.userId;
        const { productId } = request.params;

        if (!isValidObjectIdStr(productId)) {
            return response.status(400).json({
                message: "Mã món ăn không hợp lệ",
                error: true,
                success: false,
            });
        }

        const [existingReview, orderResult] = await Promise.all([
            ReviewModel.findOne({ userId, productId }).lean(),
            findPaidOrderForProduct(user, productId),
        ]);

        const { hasOrdered, orderCode } = orderResult;

        return response.status(200).json({
            message: "Kiểm tra quyền đánh giá thành công",
            error: false,
            success: true,
            data: {
                hasReviewed: Boolean(existingReview),
                hasOrdered: Boolean(hasOrdered),
                matchedOrderId: orderCode || null,
                canReview: Boolean(hasOrdered) && !existingReview,
                userReview: existingReview || null,
            },
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi kiểm tra quyền đánh giá");
    }
}

// PB19 - Khách hàng chỉnh sửa đánh giá của chính mình
export async function updateReview(request, response) {
    try {
        const userId = request.user?._id || request.userId;
        const { id } = request.params;
        const { rating, comment, images } = request.body || {};

        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đánh giá không hợp lệ",
                error: true,
                success: false,
            });
        }

        const review = await ReviewModel.findById(id);
        if (!review) {
            return response.status(404).json({
                message: "Không tìm thấy đánh giá",
                error: true,
                success: false,
            });
        }

        if (review.userId.toString() !== String(userId)) {
            return response.status(403).json({
                message: "Bạn chỉ có thể chỉnh sửa đánh giá của chính mình",
                error: true,
                success: false,
            });
        }

        if (review.isHidden === true) {
            return response.status(403).json({
                message: "Không thể chỉnh sửa đánh giá đang bị quản lý ẩn",
                error: true,
                success: false,
            });
        }

        if (rating !== undefined) {
            const parsedRating = parseStrictInt(rating, { min: 1, max: 5 });
            if (parsedRating === null) {
                return response.status(400).json({
                    message: "Số sao đánh giá phải là số nguyên từ 1 đến 5",
                    error: true,
                    success: false,
                });
            }
            review.rating = parsedRating;
        }

        if (comment !== undefined) {
            if (typeof comment !== "string") {
                return response.status(400).json({
                    message: "Nội dung nhận xét phải là chuỗi ký tự hợp lệ",
                    error: true,
                    success: false,
                });
            }
            const cleanComment = comment.trim();
            if (cleanComment.length === 0 || cleanComment.length > MAX_COMMENT_LENGTH) {
                return response.status(400).json({
                    message: `Nội dung nhận xét phải từ 1 đến ${MAX_COMMENT_LENGTH} ký tự`,
                    error: true,
                    success: false,
                });
            }
            const moderation = moderateReviewContent(cleanComment);
            if (!moderation.ok) {
                return response.status(400).json({
                    message: moderation.message,
                    code: "CONTENT_VIOLATION",
                    error: true,
                    success: false,
                });
            }
            review.comment = cleanComment;
        }

        if (images !== undefined) {
            const imgCheck = validateImages(images);
            if (!imgCheck.ok) {
                return response.status(400).json({
                    message: imgCheck.message,
                    error: true,
                    success: false,
                });
            }
            review.images = imgCheck.value;
        }

        await review.save();

        const updatedReview = await ReviewModel.findById(id)
            .populate("userId", "name avatar")
            .populate("reply.repliedBy", "name role")
            .lean();

        return response.status(200).json({
            message: "Chỉnh sửa đánh giá thành công",
            data: updatedReview,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi cập nhật đánh giá");
    }
}

// PB19 & PB20 - Khách hàng hoặc Quản lý xóa đánh giá
export async function deleteReview(request, response) {
    try {
        const user = request.user;
        const userId = user?._id || request.userId;
        const { id } = request.params;

        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đánh giá không hợp lệ",
                error: true,
                success: false,
            });
        }

        const review = await ReviewModel.findById(id).select("userId isHidden").lean();
        if (!review) {
            return response.status(404).json({
                message: "Không tìm thấy đánh giá",
                error: true,
                success: false,
            });
        }

        const isOwner = review.userId.toString() === String(userId);
        const isManager = user?.role === "MANAGER";

        if (!isOwner && !isManager) {
            return response.status(403).json({
                message: "Bạn không có quyền xóa đánh giá này",
                error: true,
                success: false,
            });
        }

        // Prevent users from bypassing moderation by deleting a hidden review and reposting
        if (review.isHidden === true && !isManager) {
            return response.status(403).json({
                message: "Không thể xóa đánh giá đang bị quản lý ẩn",
                error: true,
                success: false,
            });
        }

        await ReviewModel.findByIdAndDelete(id);

        return response.status(200).json({
            message: "Đã xóa đánh giá thành công",
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xóa đánh giá");
    }
}

// PB20 - Quản lý Ẩn / Bỏ ẩn đánh giá vi phạm / tiêu chuẩn cộng đồng
export async function toggleHideReview(request, response) {
    try {
        const user = request.user;
        if (!user || user.role !== "MANAGER") {
            return response.status(403).json({
                message: "Chỉ Quản lý mới có quyền ẩn hoặc hiện đánh giá",
                error: true,
                success: false,
            });
        }

        const { id } = request.params;
        if (!isValidObjectIdStr(id)) {
            return response.status(400).json({
                message: "ID đánh giá không hợp lệ",
                error: true,
                success: false,
            });
        }

        const review = await ReviewModel.findById(id);
        if (!review) {
            return response.status(404).json({
                message: "Không tìm thấy đánh giá",
                error: true,
                success: false,
            });
        }

        review.isHidden = !review.isHidden;
        await review.save();

        return response.status(200).json({
            message: review.isHidden
                ? "Đã ẩn đánh giá vi phạm khỏi trang món ăn công khai"
                : "Đã bỏ ẩn và hiển thị lại đánh giá",
            data: review,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi ẩn/hiện đánh giá");
    }
}

// Get user's own reviews
export async function getMyReviews(request, response) {
    try {
        const userId = request.user?._id || request.userId;

        const pagination = parsePagination(request.query?.page, request.query?.limit, {
            defaultLimit: 50,
            maxLimit: 100,
        });
        if (pagination.error) {
            return response.status(400).json({
                message: pagination.error,
                error: true,
                success: false,
            });
        }

        const { page, limit, skip } = pagination;
        const [reviews, total] = await Promise.all([
            ReviewModel.find({ userId })
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .populate("productId", "name image price")
                .populate("reply.repliedBy", "name role")
                .lean(),
            ReviewModel.countDocuments({ userId }),
        ]);

        return response.status(200).json({
            message: "Lấy đánh giá của bạn thành công",
            error: false,
            success: true,
            data: reviews,
            pagination: { page, limit, total },
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi lấy đánh giá");
    }
}
