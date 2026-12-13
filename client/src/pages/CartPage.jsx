import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import { pricewithDiscount } from '../utils/PriceWithDiscount';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import AddToCartButton from '../components/AddToCartButton';
import DisplayTableCart from '../components/DisplayTableCart';
import { IoClose } from 'react-icons/io5';
import { FaLongArrowAltLeft, FaRegArrowAltCircleLeft } from 'react-icons/fa';
import NoData from '../components/NoData';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import {
    handleAddItemCart,
    removeFromCart,
    removeSelectedItemsFromCart,
} from '../store/cartProduct';
import toast from 'react-hot-toast';
import { useGlobalContext } from '../provider/GlobalProvider';
import ConfirmBox from '../components/ConfirmBox';
import Loading from '../components/Loading';
import { valideURLConvert } from '../utils/valideURLConvert';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import GlareHover from '@/components/GlareHover';
import { Button } from '@/components/ui/button';
import { useLanguage } from '../context/LanguageContext';
import { getSocket } from '../utils/socket';

const CartPage = () => {
    const { t, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const { cart } = useSelector((state) => state.cartItem);
    const [selectedItems, setSelectedItems] = useState([]);
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const location = useLocation();
    const { fetchCartItem } = useGlobalContext();
    const [openConfirmBoxDelete, setOpenConfirmBoxDelete] = useState(false);
    const [loading, setLoading] = useState(false);
    const [updatingPriceId, setUpdatingPriceId] = useState(null);
    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const isItemUnavailable = useCallback((item) => {
        const p = item?.productId;
        if (!p || typeof p !== 'object') return true;
        return (
            p.isDeleted === true ||
            p.publish === false ||
            p.status === 'out_of_stock' ||
            (typeof p.stock === 'number' && p.stock <= 0)
        );
    }, []);

    const getPriceChangeInfo = useCallback((item) => {
        const p = item?.productId;
        if (!p || typeof item?.priceAtAdd !== 'number') return null;
        const currentUnit = Math.round(pricewithDiscount(p.price || 0, p.discount || 0));
        const savedUnit = Math.round(item.priceAtAdd);
        if (currentUnit === savedUnit) return null;
        return { oldPrice: savedUnit, newPrice: currentUnit };
    }, []);

    const handleAcceptPriceUpdate = useCallback(async (item) => {
        try {
            setUpdatingPriceId(item._id);
            const response = await Axios({
                ...SummaryApi.update_cart_item_qty,
                data: { _id: item._id, qty: item.quantity },
            });
            if (response.data?.success) {
                await fetchCartItem();
                toast.success(t('cart.priceUpdatedToast'));
            }
        } catch (error) {
            toast.error(error?.response?.data?.message || t('common.errorGeneric'));
        } finally {
            setUpdatingPriceId(null);
        }
    }, [fetchCartItem, t]);

    useEffect(() => {
        const socket = getSocket();
        if (!socket) return;
        const handleProductUpdated = () => {
            if (fetchCartItem) fetchCartItem();
        };
        socket.on('product:updated', handleProductUpdated);
        return () => socket.off('product:updated', handleProductUpdated);
    }, [fetchCartItem]);

    useEffect(() => {
        const unavailableIds = new Set(
            cart.filter((item) => isItemUnavailable(item)).map((item) => item._id)
        );
        if (unavailableIds.size === 0) return;
        setSelectedItems((prev) => {
            const next = prev.filter((id) => !unavailableIds.has(id));
            return next.length === prev.length ? prev : next;
        });
    }, [cart, isItemUnavailable]);

    useEffect(() => {
        const fetchCartItems = async () => {
            // Không gọi API nếu user chưa đăng nhập
            const accessToken = localStorage.getItem('accesstoken');
            if (!accessToken) return;

            try {
                const response = await Axios({
                    url: SummaryApi.get_cart_item.url,
                    method: SummaryApi.get_cart_item.method,
                });
                if (response.data.success) {
                    dispatch(handleAddItemCart(response.data.data));
                } else {
                    toast.error(tRef.current('cart.loadError'));
                }
            } catch (error) {
                toast.error(`${tRef.current('cart.loadError')}: ${error.message}`);
            }
        };

        fetchCartItems();

        const { state } = location;
        if (state?.selectedProductId && cart) {
            const productToSelect = cart.find(
                (item) => item.productId?._id === state.selectedProductId && !isItemUnavailable(item)
            );
            if (
                productToSelect &&
                !selectedItems.includes(productToSelect._id)
            ) {
                setSelectedItems((prev) => [...prev, productToSelect._id]);
            }
        }
    }, [dispatch, location]);

    const availableCartItems = useMemo(
        () => cart.filter((item) => !isItemUnavailable(item)),
        [cart, isItemUnavailable]
    );
    const hasUnavailableItems = useMemo(
        () => cart.some((item) => isItemUnavailable(item)),
        [cart, isItemUnavailable]
    );
    const hasPriceChangedItems = useMemo(
        () => cart.some((item) => Boolean(getPriceChangeInfo(item))),
        [cart, getPriceChangeInfo]
    );

    const toggleSelect = useCallback((id) => {
        setSelectedItems((prev) =>
            prev.includes(id)
                ? prev.filter((item) => item !== id)
                : [...prev, id]
        );
    }, []);

    const selectAll = () => {
        if (selectedItems.length === availableCartItems.length && availableCartItems.length > 0) {
            setSelectedItems([]);
        } else {
            setSelectedItems(availableCartItems.map((i) => i._id));
        }
    };

    const totalPrice = cart
        .filter((item) => selectedItems.includes(item._id))
        .reduce((acc, item) => {
            const basePrice = pricewithDiscount(
                item.productId?.price || 0,
                item.productId?.discount || 0
            );
            const optionsPrice =
                item.selectedOptions?.reduce(
                    (sum, opt) => sum + (opt.priceModifier || 0),
                    0
                ) || 0;
            return acc + (basePrice + optionsPrice) * (item.quantity || 1);
        }, 0);

    const originalTotalPrice = cart
        .filter((item) => selectedItems.includes(item._id))
        .reduce((acc, item) => {
            const optionsPrice =
                item.selectedOptions?.reduce(
                    (sum, opt) => sum + (opt.priceModifier || 0),
                    0
                ) || 0;
            return acc + ((item.productId?.price || 0) + optionsPrice) * (item.quantity || 1);
        }, 0);

    const hasDiscount = cart
        .filter((item) => selectedItems.includes(item._id))
        .some((item) => item.productId?.discount > 0);

    const handleRemoveItem = useCallback(async (id) => {
        try {
            const response = await Axios({
                url: SummaryApi.delete_cart_item.url,
                method: SummaryApi.delete_cart_item.method,
                data: { _id: id },
            });
            if (response.data.success) {
                dispatch(removeFromCart(id));
                await fetchCartItem();
                toast.success(t('cart.deletedToast'));
            } else {
                toast.error(response.data.message);
            }
        } catch (error) {
            toast.error(`${t('cart.deleteError')}: ${error.message}`);
        }
    }, [dispatch, fetchCartItem, t]);

    const handleRemoveSelectedItems = async () => {
        try {
            for (const id of selectedItems) {
                await Axios({
                    url: SummaryApi.delete_cart_item.url,
                    method: SummaryApi.delete_cart_item.method,
                    data: { _id: id },
                });
            }
            dispatch(removeSelectedItemsFromCart(selectedItems));
            setSelectedItems([]);
            await fetchCartItem();
            toast.success(t('cart.deletedSelectedToast'));
            setOpenConfirmBoxDelete(false);
        } catch (error) {
            toast.error(`${t('cart.deleteError')}: ${error.message}`);
        }
    };

    const goToCheckout = () => {
        setLoading(true);
        try {
            if (selectedItems.length === 0) {
                toast.error(t('cart.selectItemErr'));
                return;
            }
            const hasSelectedUnavailable = cart.some(
                (item) => selectedItems.includes(item._id) && isItemUnavailable(item)
            );
            if (hasSelectedUnavailable) {
                toast.error(t('cart.cannotCheckoutUnavailable'));
                return;
            }
            navigate('/checkout', { state: { selectedItems } });
        } catch (error) {
            toast.error(
                `${t('storefrontExt.checkoutRedirectErr')}: ${error.message}`
            );
        } finally {
            setLoading(false);
        }
    };

    const columns = useMemo(() => [
        {
            header: '',
            accessorKey: 'checkbox',
            cell: ({ row }) => {
                const unavailable = isItemUnavailable(row.original);
                return (
                    <input
                        type="checkbox"
                        checked={!unavailable && selectedItems.includes(row.original._id)}
                        disabled={unavailable}
                        onChange={() => !unavailable && toggleSelect(row.original._id)}
                        aria-label={t('storefrontExt.selectDishAria', {
                            name: localize(row.original.productId, 'name') || t('storefrontExt.defaultDish'),
                        })}
                        className={unavailable ? 'opacity-40 cursor-not-allowed' : ''}
                    />
                );
            },
            meta: { className: 'sm:w-fit max-w-[35px]' },
        },
        {
            header: t('cart.productCol'),
            accessorKey: 'productId.name',
            cell: ({ row }) => {
                const unavailable = isItemUnavailable(row.original);
                const priceChange = !unavailable ? getPriceChangeInfo(row.original) : null;
                return (
                <div className={`flex items-center gap-2 sm:gap-4 sm:h-auto h-auto py-2 ${unavailable ? 'opacity-65' : ''}`}>
                    <img
                        onClick={() => {
                            const product = row.original.productId;
                            if (!product?._id) return;
                            const url = `/product/${valideURLConvert(
                                product.name
                            )}-${product._id}`;
                            navigate(url);
                            scrollToTop();
                        }}
                        src={row.original.productId?.image?.[0] || ''}
                        alt={localize(row.original.productId, 'name') || ''}
                        className="sm:w-16 w-10 h-16 flex-shrink-0 object-cover rounded cursor-pointer hover:opacity-80 transition-opacity"
                        onError={(e) => {
                            e.target.src = '/placeholder-image.jpg';
                        }}
                    />
                    <div className="flex flex-col gap-1 w-full">
                        <p className="font-semibold w-full line-clamp-2">
                            {localize(row.original.productId, 'name') ||
                                t('common.unknownName')}
                        </p>
                        {unavailable && (
                            <span className="inline-flex w-fit items-center rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 px-2 py-0.5 text-[11px] font-semibold">
                                {t('cart.unavailableBadge')}
                            </span>
                        )}
                        {priceChange && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex items-center rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold">
                                    {t('cart.priceChangedBadge', {
                                        oldPrice: DisplayPriceInVND(priceChange.oldPrice),
                                        newPrice: DisplayPriceInVND(priceChange.newPrice),
                                    })}
                                </span>
                                <button
                                    type="button"
                                    disabled={updatingPriceId === row.original._id}
                                    onClick={() => handleAcceptPriceUpdate(row.original)}
                                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                                >
                                    {t('cart.updatePriceBtn')}
                                </button>
                            </div>
                        )}
                        {/* Display Options */}
                        {row.original.selectedOptions &&
                            row.original.selectedOptions.length > 0 && (
                                <div className="text-xs text-muted-foreground">
                                    {row.original.selectedOptions.map(
                                        (opt, idx) => (
                                            <span key={idx} className="block">
                                                {opt.optionName}:{' '}
                                                {opt.choiceName}
                                                {opt.priceModifier > 0 &&
                                                    ` (+${DisplayPriceInVND(
                                                        opt.priceModifier
                                                    )})`}
                                            </span>
                                        )
                                    )}
                                </div>
                            )}
                        {/* Display Notes */}
                        {row.original.notes && (
                            <p className="text-xs text-muted-foreground italic">
                                {t('cart.notePrefix')} {row.original.notes}
                            </p>
                        )}
                    </div>
                </div>
                );
            },
            meta: { className: 'text-left max-w-48' },
        },
        {
            header: t('cart.unitCol'),
            accessorKey: 'productId.unit',
            cell: ({ row }) => (
                <p className="font-semibold w-full line-clamp-1">
                    {localize(row.original.productId, 'unit') || ''}
                </p>
            ),
            meta: { className: 'text-center max-w-24 hidden sm:table-cell' },
        },
        {
            header: t('cart.qtyCol'),
            accessorKey: 'quantity',
            cell: ({ row }) => (
                <div className="flex items-center justify-center mx-auto w-28 sm:w-32">
                    <AddToCartButton data={row.original.productId} cartItemRow={row.original} />
                </div>
            ),
            meta: { className: 'w-32 sm:w-36' },
        },
        {
            header: t('cart.priceCol'),
            accessorKey: 'price',
            cell: ({ row }) => {
                const optionsPrice =
                    row.original.selectedOptions?.reduce(
                        (sum, opt) => sum + (opt.priceModifier || 0),
                        0
                    ) || 0;
                return (
                    <div className="flex flex-col sm:flex-row items-center sm:items-baseline gap-1 sm:gap-2 justify-center">
                        {row.original.productId?.discount > 0 && (
                            <p className="text-[11px] sm:text-sm line-through text-muted-foreground">
                                {DisplayPriceInVND(
                                    (row.original.productId?.price || 0) + optionsPrice
                                )}
                            </p>
                        )}
                        <p className="text-xs sm:text-base font-bold text-primary whitespace-nowrap">
                            {DisplayPriceInVND(
                                pricewithDiscount(
                                    row.original.productId?.price || 0,
                                    row.original.productId?.discount || 0
                                ) + optionsPrice
                            )}
                        </p>
                    </div>
                );
            },
            meta: { className: 'max-w-32 text-center' },
        },
        {
            header: '',
            accessorKey: 'action',
            cell: ({ row }) => (
                <button
                    onClick={() => handleRemoveItem(row.original._id)}
                    title={t('cart.removeAria')}
                    aria-label={t('cart.removeAria')}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors cursor-pointer"
                >
                    <IoClose size={17} />
                </button>
            ),
            meta: { className: 'text-center w-12' },
        },
    ], [
        selectedItems,
        toggleSelect,
        navigate,
        handleRemoveItem,
        isItemUnavailable,
        getPriceChangeInfo,
        handleAcceptPriceUpdate,
        updatingPriceId,
        t,
        localize,
    ]);

    return (
        <section className="container mx-auto min-h-[80vh] px-2 sm:px-4 py-4 sm:py-6 text-foreground">
            {/* Header */}
            <Card className="p-4 sm:p-6 mb-4 sm:mb-6 flex flex-row items-center justify-between gap-4 border-border/80 bg-card rounded-2xl shadow-xs">
                <div className="flex items-center gap-3">
                    <span
                        onClick={() => navigate('/')}
                        className="cursor-pointer text-muted-foreground hover:text-foreground transition-colors sm:hidden block"
                    >
                        <FaRegArrowAltCircleLeft size={24} />
                    </span>
                    <CardHeader className="p-0">
                        <CardTitle className="text-lg sm:text-2xl text-highlight font-bold uppercase tracking-wide">
                            {t('cart.title')}
                        </CardTitle>
                    </CardHeader>
                </div>
            </Card>

            {cart.length === 0 ? (
                <div className="flex flex-col gap-4 items-center justify-center py-16">
                    <NoData />
                    <Button
                        onClick={() => navigate('/')}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-6 py-2.5 rounded-xl shadow-xs"
                    >
                        {t('cart.shopNow')}
                    </Button>
                </div>
            ) : (
                <div className="liquid-glass border border-border/70 rounded-2xl p-3 sm:p-6 shadow-xs">
                    {(hasUnavailableItems || hasPriceChangedItems) && (
                        <div className="space-y-2 mb-4">
                            {hasUnavailableItems && (
                                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-700 dark:text-rose-300">
                                    {t('cart.unavailableAlert')}
                                </div>
                            )}
                            {hasPriceChangedItems && (
                                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-amber-800 dark:text-amber-300">
                                    {t('cart.priceChangedAlert')}
                                </div>
                            )}
                        </div>
                    )}
                    {/* Mobile Card List (< md) */}
                    <div className="md:hidden space-y-3">
                        {cart.map((item) => {
                            const product = item.productId;
                            const unavailable = isItemUnavailable(item);
                            const priceChange = !unavailable ? getPriceChangeInfo(item) : null;
                            const isChecked = !unavailable && selectedItems.includes(item._id);
                            const optionsPrice =
                                item.selectedOptions?.reduce(
                                    (sum, opt) => sum + (opt.priceModifier || 0),
                                    0
                                ) || 0;
                            const unitOriginal = (product?.price || 0) + optionsPrice;
                            const unitFinal =
                                pricewithDiscount(
                                    product?.price || 0,
                                    product?.discount || 0
                                ) + optionsPrice;

                            return (
                                <div
                                    key={item._id}
                                    className={`p-3 rounded-xl border transition-colors bg-card/80 space-y-3 ${
                                        unavailable
                                            ? 'border-rose-500/35 opacity-75'
                                            : isChecked
                                              ? 'border-primary/60 bg-primary/5'
                                              : 'border-border/70'
                                    }`}
                                >
                                    <div className="flex items-start gap-2.5">
                                        <input
                                            type="checkbox"
                                            checked={isChecked}
                                            disabled={unavailable}
                                            onChange={() => !unavailable && toggleSelect(item._id)}
                                            aria-label={t('storefrontExt.selectDishAria', {
                                                name: localize(product, 'name') || t('storefrontExt.defaultDish'),
                                            })}
                                            className={`accent-primary w-4 h-4 mt-1 rounded shrink-0 ${
                                                unavailable ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                                            }`}
                                        />
                                        <img
                                            onClick={() => {
                                                if (!product?._id) return;
                                                navigate(
                                                    `/product/${valideURLConvert(
                                                        product.name
                                                    )}-${product._id}`
                                                );
                                                scrollToTop();
                                            }}
                                            src={product?.image?.[0] || ''}
                                            alt={localize(product, 'name') || ''}
                                            className="w-16 h-16 shrink-0 object-cover rounded-xl border border-border/60 cursor-pointer"
                                            onError={(e) => {
                                                e.target.src = '/placeholder-image.jpg';
                                            }}
                                        />
                                        <div className="flex-1 min-w-0 space-y-1">
                                            <div className="flex items-start justify-between gap-2">
                                                <p className="font-semibold text-sm text-foreground leading-snug line-clamp-2">
                                                    {localize(product, 'name') || t('common.unknownName')}
                                                </p>
                                                <button
                                                    type="button"
                                                    onClick={() => handleRemoveItem(item._id)}
                                                    title={t('cart.removeAria')}
                                                    aria-label={t('cart.removeAria')}
                                                    className="inline-flex items-center justify-center w-7 h-7 shrink-0 rounded-lg bg-destructive/10 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors cursor-pointer"
                                                >
                                                    <IoClose size={16} />
                                                </button>
                                            </div>
                                            {unavailable && (
                                                <span className="inline-flex w-fit items-center rounded-md bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 px-2 py-0.5 text-[11px] font-semibold">
                                                    {t('cart.unavailableBadge')}
                                                </span>
                                            )}
                                            {priceChange && (
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span className="inline-flex items-center rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold">
                                                        {t('cart.priceChangedBadge', {
                                                            oldPrice: DisplayPriceInVND(priceChange.oldPrice),
                                                            newPrice: DisplayPriceInVND(priceChange.newPrice),
                                                        })}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        disabled={updatingPriceId === item._id}
                                                        onClick={() => handleAcceptPriceUpdate(item)}
                                                        className="text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                                                    >
                                                        {t('cart.updatePriceBtn')}
                                                    </button>
                                                </div>
                                            )}
                                            {localize(product, 'unit') && (
                                                <p className="text-[11px] text-muted-foreground">
                                                    {localize(product, 'unit')}
                                                </p>
                                            )}
                                            {item.selectedOptions?.length > 0 && (
                                                <div className="text-xs text-muted-foreground space-y-0.5">
                                                    {item.selectedOptions.map((opt, idx) => (
                                                        <span key={idx} className="block break-words">
                                                            {opt.optionName}: {opt.choiceName}
                                                            {opt.priceModifier > 0 &&
                                                                ` (+${DisplayPriceInVND(opt.priceModifier)})`}
                                                        </span>
                                                    ))}
                                                </div>
                                            )}
                                            {item.notes && (
                                                <p className="text-xs text-muted-foreground italic break-words">
                                                    {t('cart.notePrefix')} {item.notes}
                                                </p>
                                            )}
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-border/50">
                                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                                            <p className="text-sm font-bold text-primary whitespace-nowrap">
                                                {DisplayPriceInVND(unitFinal)}
                                            </p>
                                            {product?.discount > 0 && (
                                                <p className="text-xs line-through text-muted-foreground whitespace-nowrap">
                                                    {DisplayPriceInVND(unitOriginal)}
                                                </p>
                                            )}
                                        </div>
                                        <div className="w-28 shrink-0">
                                            <AddToCartButton
                                                data={product}
                                                cartItemRow={item}
                                            />
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Desktop & Tablet Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                        <DisplayTableCart data={cart} column={columns} />
                    </div>

                    <div
                        className="flex flex-wrap justify-between items-center gap-2 mt-5 sm:mt-6 px-4 sm:px-5 py-3.5 sm:py-4 liquid-glass-2 border border-border/60 shadow-xs text-sm rounded-xl"
                    >
                        <div className="min-w-0">
                            <p className="font-bold text-foreground text-xs sm:text-sm">
                                {t('cart.totalSelected', { count: selectedItems.length })}
                            </p>
                            {hasDiscount > 0 && (
                                <p className="line-through text-xs text-muted-foreground">
                                    {DisplayPriceInVND(originalTotalPrice)}
                                </p>
                            )}
                        </div>
                        <p className="text-base sm:text-xl font-bold text-primary whitespace-nowrap">
                            {DisplayPriceInVND(totalPrice)}
                        </p>
                    </div>

                    <div className="mt-5 sm:mt-6 flex flex-col sm:flex-row justify-between items-center gap-3.5 sm:gap-4 text-sm">
                        <div className="flex items-center justify-between sm:justify-start gap-4 sm:gap-6 w-full sm:w-auto">
                            <label className="flex items-center gap-2 cursor-pointer font-medium select-none">
                                <input
                                    type="checkbox"
                                    checked={
                                        availableCartItems.length > 0 &&
                                        selectedItems.length === availableCartItems.length
                                    }
                                    disabled={availableCartItems.length === 0}
                                    onChange={selectAll}
                                    className="accent-primary w-4 h-4 rounded cursor-pointer disabled:opacity-40"
                                />
                                <span>{t('cart.selectAll')}</span>
                            </label>
                            {selectedItems.length > 0 && (
                                <button
                                    onClick={() =>
                                        setOpenConfirmBoxDelete(true)
                                    }
                                    className="text-destructive hover:underline font-semibold text-xs sm:text-sm"
                                >
                                    {t('cart.deleteSelected', { count: selectedItems.length })}
                                </button>
                            )}
                        </div>
                        <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                            <Button
                                variant="outline"
                                className="rounded-xl font-semibold hidden sm:inline-flex"
                                onClick={() => navigate('/')}
                            >
                                {t('cart.continueShopping')}
                            </Button>
                            <Button
                                onClick={goToCheckout}
                                disabled={selectedItems.length === 0}
                                className="w-full sm:w-auto h-11 sm:h-10 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold rounded-xl px-6 shadow-xs hover:shadow-md transition-all duration-200"
                            >
                                {loading ? <Loading /> : t('cart.checkoutBtn')}
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {openConfirmBoxDelete && (
                <ConfirmBox
                    confirm={handleRemoveSelectedItems}
                    cancel={() => setOpenConfirmBoxDelete(false)}
                    close={() => setOpenConfirmBoxDelete(false)}
                    title={t('cart.confirmDeleteTitle')}
                    message={t('cart.confirmDeleteMsg')}
                    confirmText={t('common.confirm')}
                    cancelText={t('common.cancel')}
                />
            )}
        </section>
    );
};

export default CartPage;
