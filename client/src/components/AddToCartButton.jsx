import React, { useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useGlobalContext } from '../provider/GlobalProvider';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import AxiosToastError from '../utils/AxiosToastError';
import { FaMinus, FaPlus } from 'react-icons/fa6';
import Loading from './Loading';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/button';
import { ShoppingCart } from 'lucide-react';
import { updateCartItemQuantity, removeFromCart } from '../store/cartProduct';
import { useLanguage } from '../context/LanguageContext';

const AddToCartButton = ({ data, cartItemRow = null }) => {
    const { t } = useLanguage();
    const { fetchCartItem, updateCartItem, deleteCartItem } =
        useGlobalContext();
    const dispatch = useDispatch();
    const [loading, setLoading] = useState(false);
    const cartItem = useSelector((state) => state.cartItem.cart);
    const [isAvailableCart, setIsAvailableCart] = useState(false);
    const [qty, setQty] = useState(0);
    const [inputValue, setInputValue] = useState('0');
    const [isEditing, setIsEditing] = useState(false);
    const skipBlurCommitRef = useRef(false);
    const updatingRef = useRef(false);
    const [cartItemDetails, setCartItemsDetails] = useState(null);
    const user = useSelector((state) => state.user);
    const navigate = useNavigate();

    const MAX_CART_QTY = 999;
    const targetProductId = String(
        data?._id || cartItemDetails?.productId?._id || cartItemRow?.productId?._id || ''
    );
    const productStatus =
        data?.status ?? cartItemDetails?.productId?.status ?? cartItemRow?.productId?.status;
    const isProductUnavailable =
        productStatus === 'out_of_stock' ||
        data?.isDeleted === true ||
        data?.publish === false ||
        (typeof (data?.stock ?? cartItemDetails?.productId?.stock ?? cartItemRow?.productId?.stock) === 'number' &&
            (data?.stock ?? cartItemDetails?.productId?.stock ?? cartItemRow?.productId?.stock) <= 0);

    const getEffectiveMax = () => {
        if (isProductUnavailable) return 0;
        const rawStock = data?.stock ?? cartItemDetails?.productId?.stock ?? cartItemRow?.productId?.stock;
        if (typeof rawStock === 'number') {
            return Math.min(Math.max(0, rawStock), MAX_CART_QTY);
        }
        return MAX_CART_QTY;
    };
    const getSiblingQty = (excludeCartItemId = null) => {
        if (!targetProductId || !Array.isArray(cartItem)) return 0;
        return cartItem.reduce((sum, item) => {
            const pid = String(item?.productId?._id || item?.productId || '');
            if (pid !== targetProductId) return sum;
            if (excludeCartItemId && String(item?._id) === String(excludeCartItemId)) return sum;
            return sum + (Number(item?.quantity) || 0);
        }, 0);
    };

    const handleADDTocart = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (!user || !user._id) {
            navigate('/login');
            return;
        }

        if (loading || updatingRef.current) return;

        // Kiểm tra tồn kho & tổng số lượng cộng dồn hiện có trong giỏ cho cùng sản phẩm
        const effectiveMax = getEffectiveMax();
        if (effectiveMax <= 0) {
            toast.error(t('product.outOfStockToast'));
            return;
        }
        const totalInCart = getSiblingQty(null);
        if (totalInCart + 1 > effectiveMax) {
            toast.error(t('product.maxLimitToast', { max: effectiveMax }));
            return;
        }

        try {
            setLoading(true);
            updatingRef.current = true;

            const response = await Axios({
                ...SummaryApi.add_to_cart,
                data: {
                    productId: data?._id,
                },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                toast.success(responseData.message);
                if (fetchCartItem) {
                    await fetchCartItem();
                }
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
            updatingRef.current = false;
        }
    };

    // Kiểm tra sản phẩm trong giỏ hàng (ưu tiên khớp đúng dòng cartItemRow._id nếu có nhiều tùy chọn)
    useEffect(() => {
        if (cartItemRow?._id) {
            const exactRow = cartItem?.find((item) => item?._id === cartItemRow._id) || cartItemRow;
            const nextQty = exactRow?.quantity || 0;
            setIsAvailableCart(true);
            setCartItemsDetails(exactRow);
            setQty(nextQty);
            if (!isEditing) {
                setInputValue(String(nextQty));
            }
            return;
        }

        if (!data?._id) {
            setIsAvailableCart(false);
            setQty(0);
            if (!isEditing) {
                setInputValue('0');
            }
            setCartItemsDetails(null);
            return;
        }

        const validCartItems = cartItem?.filter((item) => item?.productId?._id);
        const matchingRows = validCartItems?.filter(
            (item) => item.productId?._id === data._id
        ) || [];
        setIsAvailableCart(matchingRows.length > 0);

        // Prefer plain row (no custom options/notes) when rendered outside CartPage
        const product =
            matchingRows.find(
                (item) =>
                    (!item.selectedOptions || item.selectedOptions.length === 0) &&
                    !(item.notes || '').trim()
            ) || matchingRows[0];
        const nextQty = product?.quantity || 0;
        setCartItemsDetails(product || null);
        setQty(nextQty);
        if (!isEditing) {
            setInputValue(String(nextQty));
        }
    }, [data, cartItem, cartItemRow, isEditing]);

    const increaseQty = async (e) => {
        e.preventDefault();
        e.stopPropagation();

        if (updatingRef.current) return;

        if (!cartItemDetails?._id || qty < 0) {
            toast.error(t('storefrontExt.invalidCartItem'));
            return;
        }

        // Kiểm tra tổng số lượng cộng dồn tất cả dòng trùng productId trong giỏ
        const effectiveMax = getEffectiveMax();
        const siblingQty = getSiblingQty(cartItemDetails._id);
        const totalAfterIncrease = siblingQty + qty + 1;
        if (totalAfterIncrease > effectiveMax) {
            toast.error(
                siblingQty > 0
                    ? t('storefrontExt.cartTotalLimitWithSiblings', {
                          current: siblingQty + qty,
                          max: effectiveMax,
                          siblings: siblingQty,
                      })
                    : t('storefrontExt.cartMaxLimitReached', { max: effectiveMax })
            );
            return;
        }

        // Optimistic update - update local state immediately
        updatingRef.current = true;
        const prevQty = qty;
        const newQty = qty + 1;
        dispatch(
            updateCartItemQuantity({
                itemId: cartItemDetails._id,
                newQuantity: newQty,
            })
        );
        setQty(newQty);
        setInputValue(String(newQty));

        try {
            // Then sync with server
            const response = await updateCartItem(cartItemDetails._id, newQty);

            if (!response?.success) {
                // Rollback on error
                dispatch(
                    updateCartItemQuantity({
                        itemId: cartItemDetails._id,
                        newQuantity: prevQty,
                    })
                );
                setQty(prevQty);
                setInputValue(String(prevQty));
            }
        } finally {
            updatingRef.current = false;
        }
    };

    const decreaseQty = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!cartItemDetails?._id || qty <= 0) {
            toast.error(t('storefrontExt.invalidCartItem'));
            return;
        }

        if (qty === 1) {
            // Optimistic delete - remove from local state immediately
            dispatch(removeFromCart(cartItemDetails._id));
            setIsAvailableCart(false);
            setQty(0);
            setInputValue('0');
            setCartItemsDetails(null);

            // Then sync with server
            const response = await deleteCartItem(cartItemDetails._id);

            if (!response?.success) {
                // Rollback on error - need to refetch the cart to restore state
                await fetchCartItem();
            }
        } else {
            // Optimistic update - update local state immediately
            const prevQty = qty;
            const newQty = qty - 1;
            dispatch(
                updateCartItemQuantity({
                    itemId: cartItemDetails._id,
                    newQuantity: newQty,
                })
            );
            setQty(newQty);
            setInputValue(String(newQty));

            // Then sync with server
            const response = await updateCartItem(cartItemDetails._id, newQty);

            if (!response?.success) {
                // Rollback on error
                dispatch(
                    updateCartItemQuantity({
                        itemId: cartItemDetails._id,
                        newQuantity: prevQty,
                    })
                );
                setQty(prevQty);
                setInputValue(String(prevQty));
            }
        }
    };

    const handleQuantityInputChange = (e) => {
        e.stopPropagation();
        const sanitized = e.target.value.replace(/[^0-9]/g, '');
        setInputValue(sanitized);
    };

    const commitInputQuantity = async (rawValue) => {
        setIsEditing(false);

        if (!cartItemDetails?._id) {
            setInputValue(String(qty));
            return;
        }

        const trimmed = String(rawValue ?? '').trim();
        if (trimmed === '') {
            setInputValue(String(qty));
            return;
        }

        let parsedQty = parseInt(trimmed, 10);
        if (Number.isNaN(parsedQty)) {
            setInputValue(String(qty));
            return;
        }

        if (parsedQty < 1) {
            toast.error(t('product.minQtyToast'));
            setInputValue(String(qty));
            return;
        }

        const effectiveMax = getEffectiveMax();
        if (effectiveMax <= 0) {
            toast.error(t('product.outOfStockToast'));
            setInputValue(String(qty));
            return;
        }

        const siblingQty = getSiblingQty(cartItemDetails._id);
        const maxForThisRow = Math.max(0, effectiveMax - siblingQty);
        if (siblingQty + parsedQty > effectiveMax) {
            toast.error(
                siblingQty > 0
                    ? t('storefrontExt.cartExceedLimitWithSiblings', {
                          max: effectiveMax,
                          siblings: siblingQty,
                          rowMax: maxForThisRow,
                      })
                    : t('storefrontExt.cartOnlyMaxAllowed', { max: effectiveMax })
            );
            if (maxForThisRow < 1) {
                setInputValue(String(qty));
                return;
            }
            parsedQty = maxForThisRow;
        }

        if (parsedQty === qty) {
            setInputValue(String(qty));
            return;
        }

        if (updatingRef.current) {
            setInputValue(String(qty));
            return;
        }

        updatingRef.current = true;
        const prevQty = qty;
        dispatch(
            updateCartItemQuantity({
                itemId: cartItemDetails._id,
                newQuantity: parsedQty,
            })
        );
        setQty(parsedQty);
        setInputValue(String(parsedQty));

        try {
            const response = await updateCartItem(cartItemDetails._id, parsedQty);
            if (!response?.success) {
                dispatch(
                    updateCartItemQuantity({
                        itemId: cartItemDetails._id,
                        newQuantity: prevQty,
                    })
                );
                setQty(prevQty);
                setInputValue(String(prevQty));
            }
        } finally {
            updatingRef.current = false;
        }
    };

    const handleQuantityKeyDown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            skipBlurCommitRef.current = true;
            setInputValue(String(qty));
            setIsEditing(false);
            e.currentTarget.blur();
        }
    };

    const handleQuantityBlur = (e) => {
        if (skipBlurCommitRef.current) {
            skipBlurCommitRef.current = false;
            return;
        }
        commitInputQuantity(e.target.value);
    };

    return (
        <div className="w-full text-foreground">
            {isAvailableCart && cartItemDetails ? (
                <div
                    onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                    }}
                    className="flex items-center justify-between w-full border border-border/80 rounded-xl overflow-hidden liquid-glass shadow-xs h-10"
                >
                    <Button
                        type="button"
                        onClick={decreaseQty}
                        variant="ghost"
                        size="icon"
                        aria-label={t('product.decreaseQty')}
                        className="h-full w-9 sm:w-10 shrink-0 text-foreground hover:bg-muted/80 rounded-none cursor-pointer"
                        disabled={loading}
                    >
                        <FaMinus size={11} />
                    </Button>

                    <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={t('product.qtyInputAria')}
                        value={inputValue}
                        onChange={handleQuantityInputChange}
                        onFocus={(e) => {
                            setIsEditing(true);
                            e.target.select();
                        }}
                        onBlur={handleQuantityBlur}
                        onKeyDown={handleQuantityKeyDown}
                        onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                        }}
                        disabled={loading}
                        className="w-10 sm:w-12 flex-1 min-w-0 h-full bg-background/50 focus:bg-background border-x border-border/60 text-center text-sm font-bold text-foreground outline-none focus:ring-2 focus:ring-inset focus:ring-primary/40 transition-colors no-spinner"
                    />

                    <Button
                        type="button"
                        onClick={increaseQty}
                        variant="ghost"
                        size="icon"
                        aria-label={t('product.increaseQty')}
                        className="h-full w-9 sm:w-10 shrink-0 text-foreground hover:bg-muted/80 rounded-none cursor-pointer"
                        disabled={loading}
                    >
                        <FaPlus size={11} />
                    </Button>
                </div>
            ) : (
                <Button
                    type="button"
                    onClick={handleADDTocart}
                    className="w-full h-10 px-2 sm:px-4 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold rounded-xl shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer"
                    disabled={loading || !data?._id || isProductUnavailable}
                >
                    {loading ? (
                        <Loading />
                    ) : (
                        <span className="flex items-center justify-center gap-1.5 sm:gap-2 text-[11px] sm:text-sm font-bold whitespace-nowrap">
                            <ShoppingCart className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                            <span>
                                {isProductUnavailable ? t('product.outOfStock') : t('product.addToCart')}
                            </span>
                        </span>
                    )}
                </Button>
            )}
        </div>
    );
};

export default AddToCartButton;
