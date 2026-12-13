import UserModel from "../models/user.model.js";
import CartProductModel from "./../models/cartProduct.model.js";
import ProductModel from "../models/product.model.js";
import { resolveVerifiedOptions, pricewithDiscount } from "./order.controller.js";
import { runTransactionWithRetry, abortTransactionWith } from "../utils/transaction.js";
import {
    isValidObjectIdStr,
    parseStrictInt,
    handleControllerError,
} from "../utils/validation.js";

const MAX_CART_QTY = 999;
const MAX_NOTES_LEN = 500;
const MAX_CLEAR_IDS = 200;

// Serialize concurrent cart mutations per user in-process; combined with Mongo tx lock on UserModel across instances
const userCartLocks = new Map();
async function withUserCartLock(userId, fn) {
    const key = String(userId);
    const prev = userCartLocks.get(key) || Promise.resolve();
    let release;
    const next = new Promise((resolve) => {
        release = resolve;
    });
    const tail = prev.then(() => next);
    userCartLocks.set(key, tail);
    await prev;
    try {
        return await fn();
    } finally {
        release();
        if (userCartLocks.get(key) === tail) {
            userCartLocks.delete(key);
        }
    }
}

async function runCartTransaction(userId, work) {
    return runTransactionWithRetry(
        async (session) => {
            // Acquire write lock on user doc to prevent cross-instance write skew on cartproducts
            await UserModel.updateOne(
                { _id: userId },
                { $set: { updatedAt: new Date() } },
                { session }
            );
            const result = await work(session);
            if (result?.abort) {
                return abortTransactionWith(result);
            }
            return result;
        },
        { maxAttempts: 4 }
    );
}

const getEffectiveProductCap = (product) =>
    typeof product?.stock === "number"
        ? Math.min(Math.max(0, product.stock), MAX_CART_QTY)
        : MAX_CART_QTY;

// Sort normalized optionName::choiceName pairs (ignoring subdoc _id) so duplicate lines merge reliably.
const canonicalizeOptions = (opts) => {
    if (!Array.isArray(opts) || opts.length === 0) return "";
    return opts
        .map((o) => {
            const optName = String(o?.optionName || o?.name || "").trim().toLowerCase();
            const choiceName = String(o?.choiceName || o?.choice || "").trim().toLowerCase();
            return `${optName}::${choiceName}`;
        })
        .sort()
        .join("|");
};

const parseOptionalNotes = (rawNotes) => {
    if (rawNotes === undefined || rawNotes === null) {
        return { valid: true, value: "" };
    }
    if (typeof rawNotes !== "string") {
        return { valid: false, message: "Ghi chú phải là chuỗi ký tự" };
    }
    const trimmed = rawNotes.trim();
    if (trimmed.length > MAX_NOTES_LEN) {
        return { valid: false, message: `Ghi chú tối đa ${MAX_NOTES_LEN} ký tự` };
    }
    return { valid: true, value: trimmed };
};

export const addToCartItemController = async (request, response) => {
    try {
        const userId = request.userId;
        const { productId, notes, selectedOptions, quantity } = request.body || {};

        if (!isValidObjectIdStr(productId)) {
            return response.status(400).json({
                message: "Vui lòng cung cấp productId hợp lệ",
                error: true,
                success: false,
            });
        }

        const requestedQty = quantity === undefined
            ? 1
            : parseStrictInt(quantity, { min: 1, max: MAX_CART_QTY });
        if (requestedQty === null) {
            return response.status(400).json({
                message: `Số lượng phải là số nguyên từ 1 đến ${MAX_CART_QTY}`,
                error: true,
                success: false,
            });
        }

        const notesCheck = parseOptionalNotes(notes);
        if (!notesCheck.valid) {
            return response.status(400).json({
                message: notesCheck.message,
                error: true,
                success: false,
            });
        }
        const cleanNotes = notesCheck.value;

        const txResult = await withUserCartLock(userId, () =>
            runCartTransaction(userId, async (session) => {
                const product = await ProductModel.findById(productId).session(session);
                if (
                    !product ||
                    product.isDeleted ||
                    product.publish !== true ||
                    product.status === "out_of_stock" ||
                    (typeof product.stock === "number" && product.stock <= 0)
                ) {
                    return {
                        abort: true,
                        status: 400,
                        message: "Sản phẩm này hiện đang hết hàng hoặc ngừng phục vụ, vui lòng chọn món khác",
                    };
                }

                const optionCheck = resolveVerifiedOptions(product, selectedOptions);
                if (!optionCheck.valid) {
                    return { abort: true, status: 400, message: optionCheck.message };
                }
                const verifiedOptions = optionCheck.selectedOptions;
                const targetOptionsKey = canonicalizeOptions(verifiedOptions);

                const existingItems = await CartProductModel.find({
                    userId,
                    productId,
                }).session(session);

                const totalExistingQty = existingItems.reduce(
                    (sum, item) => sum + (Number(item.quantity) || 0),
                    0
                );
                const effectiveMax = getEffectiveProductCap(product);
                if (totalExistingQty + requestedQty > effectiveMax) {
                    const remaining = Math.max(0, effectiveMax - totalExistingQty);
                    const limitLabel =
                        typeof product.stock === "number" && product.stock <= MAX_CART_QTY
                            ? "tồn kho"
                            : "giới hạn cho phép";
                    return {
                        abort: true,
                        status: 400,
                        message:
                            remaining > 0
                                ? `Tổng số lượng món "${product.name}" (${totalExistingQty + requestedQty}) vượt quá ${limitLabel} (${effectiveMax}). Giỏ hàng đã có ${totalExistingQty}, chỉ có thể thêm tối đa ${remaining}.`
                                : `Món "${product.name}" đã đạt giới hạn tối đa (${effectiveMax}) trong giỏ hàng (hiện có ${totalExistingQty}).`,
                    };
                }

                const existingItemMatch = existingItems.find(
                    (item) =>
                        canonicalizeOptions(item.selectedOptions) === targetOptionsKey &&
                        (item.notes || "").trim() === cleanNotes
                );

                const currentUnitBasePrice = Math.max(
                    0,
                    Math.round(pricewithDiscount(product.price || 0, product.discount || 0))
                );

                if (existingItemMatch) {
                    existingItemMatch.quantity =
                        (Number(existingItemMatch.quantity) || 0) + requestedQty;
                    existingItemMatch.selectedOptions = verifiedOptions;
                    if (existingItemMatch.priceAtAdd === null || existingItemMatch.priceAtAdd === undefined) {
                        existingItemMatch.priceAtAdd = currentUnitBasePrice;
                    }
                    const saved = await existingItemMatch.save({ session });
                    return {
                        data: saved,
                        message: "Đã cập nhật số lượng sản phẩm trong giỏ hàng",
                    };
                }

                const cartItem = new CartProductModel({
                    quantity: requestedQty,
                    userId,
                    productId,
                    notes: cleanNotes,
                    selectedOptions: verifiedOptions,
                    priceAtAdd: currentUnitBasePrice,
                });
                const save = await cartItem.save({ session });

                await UserModel.updateOne(
                    { _id: userId },
                    { $addToSet: { shopping_cart: save._id } },
                    { session }
                );

                return {
                    data: save,
                    message: "Sản phẩm đã được thêm vào giỏ hàng",
                };
            })
        );

        if (txResult?.abort) {
            return response.status(txResult.status || 400).json({
                message: txResult.message,
                error: true,
                success: false,
            });
        }

        return response.json({
            data: txResult.data,
            message: txResult.message,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi thêm sản phẩm vào giỏ hàng");
    }
};

export const getCartItemController = async (request, response) => {
    try {
        const userId = request.userId;

        const cartItem = await CartProductModel.find({
            userId,
        }).populate("productId");

        return response.json({
            data: cartItem,
            error: false,
            success: true,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi tải giỏ hàng");
    }
};

export const updateCartItemQtyController = async (request, response) => {
    try {
        const userId = request.userId;
        const { _id, qty, notes, selectedOptions } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "ID sản phẩm trong giỏ hàng không hợp lệ",
                error: true,
                success: false,
            });
        }

        const numericQty = parseStrictInt(qty, { min: 0, max: MAX_CART_QTY });
        if (numericQty === null) {
            return response.status(400).json({
                message: `Số lượng phải là số nguyên từ 0 đến ${MAX_CART_QTY}`,
                error: true,
                success: false,
            });
        }

        if (notes !== undefined) {
            const notesCheck = parseOptionalNotes(notes);
            if (!notesCheck.valid) {
                return response.status(400).json({
                    message: notesCheck.message,
                    error: true,
                    success: false,
                });
            }
        }

        if (numericQty === 0) {
            const deleteRes = await CartProductModel.deleteOne({ _id, userId });
            if (deleteRes.deletedCount === 0) {
                return response.status(404).json({
                    message: "Không tìm thấy sản phẩm trong giỏ hàng",
                    error: true,
                    success: false,
                });
            }
            await UserModel.updateOne(
                { _id: userId },
                { $pull: { shopping_cart: _id } }
            );
            return response.json({
                message: "Đã xóa sản phẩm khỏi giỏ hàng",
                success: true,
                error: false,
            });
        }

        const txResult = await withUserCartLock(userId, () =>
            runCartTransaction(userId, async (session) => {
                const existingCartItem = await CartProductModel.findOne({ _id, userId })
                    .populate("productId")
                    .session(session);
                if (!existingCartItem) {
                    return {
                        abort: true,
                        status: 404,
                        message: "Không tìm thấy sản phẩm trong giỏ hàng",
                    };
                }

                const product = existingCartItem.productId;
                if (
                    !product ||
                    product.isDeleted ||
                    product.publish !== true ||
                    product.status === "out_of_stock" ||
                    (typeof product.stock === "number" && product.stock <= 0)
                ) {
                    return {
                        abort: true,
                        status: 400,
                        message: "Sản phẩm này hiện đang hết hàng hoặc ngừng phục vụ",
                    };
                }

                const nextNotes =
                    notes !== undefined
                        ? parseOptionalNotes(notes).value
                        : (existingCartItem.notes || "").trim();
                let nextOptions = existingCartItem.selectedOptions || [];
                const currentUnitBasePrice = Math.max(
                    0,
                    Math.round(pricewithDiscount(product.price || 0, product.discount || 0))
                );
                const updateFields = { quantity: numericQty, priceAtAdd: currentUnitBasePrice };
                if (notes !== undefined) {
                    updateFields.notes = nextNotes;
                }
                if (selectedOptions !== undefined) {
                    const optionCheck = resolveVerifiedOptions(product, selectedOptions);
                    if (!optionCheck.valid) {
                        return { abort: true, status: 400, message: optionCheck.message };
                    }
                    nextOptions = optionCheck.selectedOptions;
                    updateFields.selectedOptions = nextOptions;
                }

                const siblingItems = await CartProductModel.find({
                    userId,
                    productId: product._id,
                    _id: { $ne: existingCartItem._id },
                }).session(session);
                const siblingQty = siblingItems.reduce(
                    (sum, s) => sum + (Number(s.quantity) || 0),
                    0
                );
                const effectiveMax = getEffectiveProductCap(product);

                if (siblingQty + numericQty > effectiveMax) {
                    const maxForRow = Math.max(0, effectiveMax - siblingQty);
                    return {
                        abort: true,
                        status: 400,
                        message:
                            siblingQty > 0
                                ? `Tổng số lượng món "${product.name}" (${siblingQty + numericQty}) vượt quá giới hạn tối đa (${effectiveMax}). Các dòng khác đã có ${siblingQty}, dòng này tối đa ${maxForRow}.`
                                : `Đã đạt số lượng tối đa cho phép (${effectiveMax})`,
                    };
                }

                // Merge into matching sibling only when options AND notes are now identical
                const targetOptKey = canonicalizeOptions(nextOptions);
                const identicalSibling =
                    notes !== undefined || selectedOptions !== undefined
                        ? siblingItems.find(
                              (s) =>
                                  canonicalizeOptions(s.selectedOptions) === targetOptKey &&
                                  (s.notes || "").trim() === nextNotes
                          )
                        : null;

                if (identicalSibling) {
                    identicalSibling.quantity =
                        (Number(identicalSibling.quantity) || 0) + numericQty;
                    identicalSibling.selectedOptions = nextOptions;
                    await identicalSibling.save({ session });
                    await CartProductModel.deleteOne({ _id, userId }, { session });
                    await UserModel.updateOne(
                        { _id: userId },
                        { $pull: { shopping_cart: _id } },
                        { session }
                    );
                    return { data: identicalSibling, merged: true };
                }

                const updateCartitem = await CartProductModel.updateOne(
                    { _id, userId },
                    { $set: updateFields },
                    { session }
                );
                return { data: updateCartitem, merged: false };
            })
        );

        if (txResult?.abort) {
            return response.status(txResult.status || 400).json({
                message: txResult.message,
                error: true,
                success: false,
            });
        }

        return response.json({
            message: txResult.merged
                ? "Đã gộp và cập nhật số lượng trong giỏ hàng"
                : "Cập nhật giỏ hàng",
            success: true,
            error: false,
            data: txResult.data,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi cập nhật giỏ hàng");
    }
};

export const deleteCartItemQtyController = async (request, response) => {
    try {
        const userId = request.userId;
        const { _id } = request.body || {};

        if (!isValidObjectIdStr(_id)) {
            return response.status(400).json({
                message: "Vui lòng cung cấp _id hợp lệ",
                error: true,
                success: false,
            });
        }

        const deleteCartItem = await CartProductModel.deleteOne({ _id, userId });
        if (deleteCartItem.deletedCount === 0) {
            return response.status(404).json({
                message: "Không tìm thấy sản phẩm trong giỏ hàng",
                error: true,
                success: false,
            });
        }

        await UserModel.updateOne(
            { _id: userId },
            { $pull: { shopping_cart: _id } }
        );

        return response.json({
            message: "Sản phẩm đã được xóa",
            error: false,
            success: true,
            data: deleteCartItem,
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xóa sản phẩm khỏi giỏ hàng");
    }
};

// API để clear cart sau thanh toán (toàn bộ hoặc các sản phẩm được chọn)
export const clearCartController = async (request, response) => {
    try {
        const userId = request.userId;
        const { selectedProductIds, selectedCartItemIds, clearAll } = request.body || {};

        if (selectedCartItemIds !== undefined && selectedCartItemIds !== null) {
            if (!Array.isArray(selectedCartItemIds) || selectedCartItemIds.length > MAX_CLEAR_IDS) {
                return response.status(400).json({
                    message: `selectedCartItemIds phải là mảng tối đa ${MAX_CLEAR_IDS} phần tử`,
                    error: true,
                    success: false,
                });
            }
            if (selectedCartItemIds.some((id) => !isValidObjectIdStr(id))) {
                return response.status(400).json({
                    message: "selectedCartItemIds chứa ID không hợp lệ",
                    error: true,
                    success: false,
                });
            }
        }

        if (selectedProductIds !== undefined && selectedProductIds !== null) {
            if (!Array.isArray(selectedProductIds) || selectedProductIds.length > MAX_CLEAR_IDS) {
                return response.status(400).json({
                    message: `selectedProductIds phải là mảng tối đa ${MAX_CLEAR_IDS} phần tử`,
                    error: true,
                    success: false,
                });
            }
            if (selectedProductIds.some((id) => !isValidObjectIdStr(id))) {
                return response.status(400).json({
                    message: "selectedProductIds chứa ID không hợp lệ",
                    error: true,
                    success: false,
                });
            }
        }

        let deleteResult;
        const hasCartIds = Array.isArray(selectedCartItemIds) && selectedCartItemIds.length > 0;
        const hasProductIds = Array.isArray(selectedProductIds) && selectedProductIds.length > 0;

        if (hasCartIds) {
            deleteResult = await CartProductModel.deleteMany({
                userId,
                _id: { $in: selectedCartItemIds },
            });

            await UserModel.updateOne(
                { _id: userId },
                { $pull: { shopping_cart: { $in: selectedCartItemIds } } }
            );
        } else if (hasProductIds) {
            const cartItemsToDelete = await CartProductModel.find({
                userId,
                productId: { $in: selectedProductIds },
            })
                .select("_id")
                .lean();
            const cartItemIds = cartItemsToDelete.map((item) => item._id);

            deleteResult = await CartProductModel.deleteMany({
                userId,
                productId: { $in: selectedProductIds },
            });

            if (cartItemIds.length > 0) {
                await UserModel.updateOne(
                    { _id: userId },
                    { $pull: { shopping_cart: { $in: cartItemIds } } }
                );
            }
        } else if (clearAll === true) {
            deleteResult = await CartProductModel.deleteMany({ userId });

            await UserModel.updateOne(
                { _id: userId },
                { $set: { shopping_cart: [] } }
            );
        } else {
            // Require explicit clearAll: true so dropped/empty DELETE bodies cannot silently wipe unselected items
            return response.status(400).json({
                message: "Vui lòng cung cấp danh sách món cần xóa hoặc xác nhận xóa toàn bộ giỏ hàng",
                error: true,
                success: false,
            });
        }

        const isPartial = hasCartIds || hasProductIds;

        return response.json({
            message: isPartial
                ? "Đã xóa các sản phẩm được chọn"
                : "Giỏ hàng đã được xóa",
            error: false,
            success: true,
            data: { deletedCount: deleteResult.deletedCount },
        });
    } catch (error) {
        return handleControllerError(response, error, "Lỗi khi xóa giỏ hàng");
    }
};
