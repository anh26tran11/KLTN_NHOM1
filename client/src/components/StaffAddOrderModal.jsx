import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Plus, Minus, Trash2, Search, Utensils, ShoppingBag } from 'lucide-react';
import { IoClose } from 'react-icons/io5';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { useLanguage } from '@/context/LanguageContext';

export default function StaffAddOrderModal({ open, onClose, defaultTableNumber = '', onOrderAdded }) {
    const { t, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const [tableNumber, setTableNumber] = useState(defaultTableNumber);
    const [tables, setTables] = useState([]);
    const [products, setProducts] = useState([]);
    const [search, setSearch] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('ALL');
    const [categories, setCategories] = useState([]);
    const [cart, setCart] = useState([]); // [{ product, quantity, notes }]
    const [submitting, setSubmitting] = useState(false);
    const [activeMobileTab, setActiveMobileTab] = useState('menu');

    useEffect(() => {
        if (defaultTableNumber) {
            setTableNumber(defaultTableNumber);
        }
    }, [defaultTableNumber, open]);

    // Listen for Escape key when modal is open (scroll lock handled via data-modal="true" + scrollbar-gutter: stable)
    useEffect(() => {
        if (!open) return;

        const handleKeyDown = (e) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [open, onClose]);

    const MAX_STAFF_ITEM_QTY = 100;
    const isTableBlocked = (t) => Boolean(t && (t.status === 'maintenance' || t.isActive === false));

    const refreshTables = async () => {
        const tableRes = await Axios({ ...SummaryApi.get_all_tables });
        if (tableRes.data.success) {
            const list = tableRes.data.data || [];
            list.sort((a, b) =>
                (a.tableNumber || '').localeCompare(b.tableNumber || '', undefined, {
                    numeric: true,
                    sensitivity: 'base',
                })
            );
            setTables(list);
            return list;
        }
        return [];
    };

    // Fetch tables & products
    useEffect(() => {
        if (!open) return;

        const loadData = async () => {
            try {
                const list = await refreshTables();
                if (defaultTableNumber) {
                    const matched = list.find(
                        (t) =>
                            t.tableNumber?.toUpperCase().trim() ===
                            defaultTableNumber.toUpperCase().trim()
                    );
                    if (isTableBlocked(matched)) {
                        setTableNumber('');
                        toast.error(
                            tRef.current('staffPos.toasts.tableBlocked', { table: matched.tableNumber })
                        );
                    }
                }

                // Fetch categories
                const catRes = await Axios({ ...SummaryApi.get_category });
                if (catRes.data.success) {
                    setCategories(catRes.data.data || []);
                }

                // Fetch products
                const prodRes = await Axios({ ...SummaryApi.get_product, data: { page: 1, limit: 120 } });
                if (prodRes.data.success) {
                    setProducts(prodRes.data.data || []);
                }
            } catch (err) {
                console.error('Error loading data for modal:', err);
            }
        };
        loadData();
    }, [open, defaultTableNumber]);

    const selectedTableObj = tables.find(
        (t) => t.tableNumber?.toUpperCase().trim() === tableNumber.trim().toUpperCase()
    );
    const isSelectedTableBlocked = isTableBlocked(selectedTableObj);

    const getEffectiveProductLimit = (product) => {
        if (typeof product?.stock === 'number') {
            return Math.min(Math.max(0, product.stock), MAX_STAFF_ITEM_QTY);
        }
        return MAX_STAFF_ITEM_QTY;
    };

    const addToCart = (product) => {
        const displayName = localize(product, 'name') || product?.name || '';
        const maxQty = getEffectiveProductLimit(product);
        if (product?.status === 'out_of_stock' || maxQty <= 0) {
            toast.error(t('staffPos.addOrderModal.toasts.outOfStock', { name: displayName }));
            return;
        }
        const currentTotal = cart
            .filter((i) => i.product._id === product._id)
            .reduce((s, i) => s + i.quantity, 0);
        if (currentTotal + 1 > maxQty) {
            toast.error(
                t('staffPos.addOrderModal.toasts.maxQtyExceeded', {
                    name: displayName,
                    max: maxQty,
                    current: currentTotal,
                })
            );
            return;
        }
        setCart((prev) => {
            const existing = prev.find((item) => item.product._id === product._id);
            if (existing) {
                return prev.map((item) =>
                    item.product._id === product._id ? { ...item, quantity: item.quantity + 1 } : item
                );
            }
            return [...prev, { product, quantity: 1, notes: '' }];
        });
    };

    const updateQuantity = (productId, delta) => {
        if (delta > 0) {
            const target = cart.find((i) => i.product._id === productId);
            if (target) {
                const maxQty = getEffectiveProductLimit(target.product);
                const currentTotal = cart
                    .filter((i) => i.product._id === productId)
                    .reduce((s, i) => s + i.quantity, 0);
                if (currentTotal + delta > maxQty) {
                    const targetName = localize(target.product, 'name') || target.product?.name || '';
                    toast.error(
                        t('staffPos.addOrderModal.toasts.maxQtyExceeded', {
                            name: targetName,
                            max: maxQty,
                            current: currentTotal,
                        })
                    );
                    return;
                }
            }
        }
        setCart((prev) =>
            prev
                .map((item) => {
                    if (item.product._id === productId) {
                        const newQty = item.quantity + delta;
                        return newQty > 0 ? { ...item, quantity: newQty } : null;
                    }
                    return item;
                })
                .filter(Boolean)
        );
    };

    const updateNotes = (productId, notes) => {
        setCart((prev) =>
            prev.map((item) => (item.product._id === productId ? { ...item, notes } : item))
        );
    };

    const removeItem = (productId) => {
        setCart((prev) => prev.filter((item) => item.product._id !== productId));
    };

    const getDiscountedPrice = (prod) => {
        const price = Number(prod?.price) || 0;
        const disc = Number(prod?.discount) || 0;
        if (disc <= 0) return price;
        return price - Math.ceil((price * disc) / 100);
    };

    const totalAmount = cart.reduce((sum, item) => sum + getDiscountedPrice(item.product) * item.quantity, 0);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!tableNumber.trim()) {
            toast.error(t('staffPos.addOrderModal.toasts.selectTableRequired'));
            return;
        }

        if (isSelectedTableBlocked) {
            toast.error(
                t('staffPos.toasts.tableBlocked', { table: tableNumber.trim().toUpperCase() })
            );
            return;
        }

        if (cart.length === 0) {
            toast.error(t('staffPos.addOrderModal.toasts.selectDishRequired'));
            return;
        }

        try {
            setSubmitting(true);
            const payload = {
                tableNumber: tableNumber.trim().toUpperCase(),
                items: cart.map((item) => ({
                    productId: item.product._id,
                    quantity: item.quantity,
                    notes: item.notes,
                })),
            };

            const res = await Axios({
                ...SummaryApi.staff_add_items_to_table_order,
                data: payload,
            });

            if (res.data.success) {
                toast.success(
                    t('staffPos.addOrderModal.toasts.orderAddedSuccess', {
                        table: tableNumber.toUpperCase(),
                    })
                );
                setCart([]);
                onOrderAdded && onOrderAdded();
                onClose();
            }
        } catch (error) {
            console.error('Error adding table order:', error);
            const errMsg =
                error.response?.data?.message || t('staffPos.addOrderModal.toasts.orderAddError');
            toast.error(errMsg);
            // Refresh tables if status changed concurrently (e.g. switched to maintenance)
            if (error.response?.status === 409 || /bảo trì|ngừng/i.test(errMsg)) {
                refreshTables()
                    .then((fresh) => {
                        const updated = fresh.find(
                            (tbl) =>
                                tbl.tableNumber?.toUpperCase().trim() ===
                                tableNumber.trim().toUpperCase()
                        );
                        if (isTableBlocked(updated)) setTableNumber('');
                        onOrderAdded && onOrderAdded();
                    })
                    .catch(() => {});
            }
        } finally {
            setSubmitting(false);
        }
    };

    const filteredProducts = products.filter((p) => {
        const kw = search.toLowerCase();
        const localizedName = localize(p, 'name');
        const matchSearch =
            p.name?.toLowerCase().includes(kw) || localizedName.toLowerCase().includes(kw);
        const matchCat =
            selectedCategory === 'ALL' ||
            p.category?.some((c) => (c._id || c) === selectedCategory);
        return matchSearch && matchCat;
    });

    const getCartItemCount = (productId) => {
        const found = cart.find((i) => i.product._id === productId);
        return found ? found.quantity : 0;
    };

    if (!open) return null;

    return createPortal(
        <section
            data-modal="true"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
            className="bg-black/75 backdrop-blur-xs z-50 fixed inset-0 overflow-y-auto flex items-center justify-center p-4 sm:p-5 lg:p-6 animate-in fade-in duration-150"
        >
            <div className="relative w-full max-w-6xl xl:max-w-7xl my-auto animate-in zoom-in-95 duration-150">
                {/* Nút X nổi bên ngoài khung modal - tiện lợi thao tác */}
                <button
                    type="button"
                    onClick={onClose}
                    title={t('staffPos.addOrderModal.closeTooltip')}
                    aria-label={t('staffPos.addOrderModal.closeAria')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/60 flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer backdrop-blur-sm"
                >
                    <IoClose size={22} />
                </button>

                <div className="w-full bg-card border border-border/80 shadow-2xl rounded-2xl overflow-hidden max-h-[95vh] sm:max-h-[92vh] flex flex-col p-3.5 sm:p-5 lg:p-6">
                    {/* Modal Header */}
                    <div className="pb-3 border-b border-border flex items-center justify-between shrink-0">
                        <div className="flex items-center gap-2.5 sm:gap-3">
                            <span className="p-2 rounded-xl bg-orange-500/10 text-orange-600 shrink-0">
                                <Utensils className="h-5 w-5 sm:h-6 sm:w-6" />
                            </span>
                            <div>
                                <h2 className="text-base sm:text-xl font-black text-foreground">
                                    {t('staffPos.addOrderModal.title')}
                                </h2>
                                <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 line-clamp-1 sm:line-clamp-none">
                                    {t('staffPos.addOrderModal.subtitle')}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Mobile Tab Switcher */}
                    <div className="flex lg:hidden items-center bg-muted/60 p-1 rounded-xl border border-border/60 shrink-0 mt-3">
                        <button
                            type="button"
                            onClick={() => setActiveMobileTab('menu')}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                activeMobileTab === 'menu'
                                    ? 'bg-orange-600 text-white shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <Utensils size={14} />
                            {t('staffPos.addOrderModal.tabMenu', { count: filteredProducts.length })}
                        </button>
                        <button
                            type="button"
                            onClick={() => setActiveMobileTab('cart')}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 relative cursor-pointer ${
                                activeMobileTab === 'cart'
                                    ? 'bg-orange-600 text-white shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <ShoppingBag size={14} />
                            {t('staffPos.addOrderModal.tabCart', { count: cart.reduce((s, i) => s + i.quantity, 0) })}
                            {cart.length > 0 && (
                                <span className="w-2 h-2 rounded-full bg-amber-400 absolute top-1.5 right-3 animate-ping" />
                            )}
                        </button>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 flex-1 min-h-0 overflow-hidden mt-3 sm:mt-4">
                        {/* Left: Product Selection (7 or 8 columns) */}
                        <div className={`lg:col-span-7 xl:col-span-8 flex flex-col gap-2.5 min-h-0 overflow-hidden ${activeMobileTab === 'cart' ? 'hidden lg:flex' : 'flex'}`}>
                            {/* Table Dropdown Selector + Search Input on one clean row */}
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 bg-muted/30 p-2.5 rounded-xl border border-border shrink-0">
                                <div className="flex items-center gap-2 w-full sm:w-72 shrink-0">
                                    <span className="text-xs font-bold uppercase text-muted-foreground whitespace-nowrap">
                                        {t('staffPos.addOrderModal.tableLabel')}
                                    </span>
                                    {tables.length > 0 ? (
                                        <Select
                                            value={tableNumber}
                                            onValueChange={setTableNumber}
                                        >
                                            <SelectTrigger className="flex-1 w-full h-10 rounded-xl bg-background font-bold text-orange-600 text-xs sm:text-sm">
                                                <SelectValue placeholder={t('staffPos.addOrderModal.selectTablePlaceholder')} />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {tableNumber &&
                                                    !tables.some(
                                                        (tbl) =>
                                                            tbl.tableNumber ===
                                                            tableNumber
                                                    ) && (
                                                        <SelectItem
                                                            value={tableNumber}
                                                        >
                                                            {t('staffPos.tableLabel', { number: tableNumber })}
                                                        </SelectItem>
                                                    )}
                                                {tables.map((tbl) => {
                                                    const blocked = isTableBlocked(tbl);
                                                    const statusLabel =
                                                        tbl.isActive === false
                                                            ? t('staffPos.addOrderModal.tableStatusInactive')
                                                            : tbl.status === 'occupied'
                                                            ? t('staffPos.addOrderModal.tableStatusOccupied')
                                                            : tbl.status ===
                                                                'reserved'
                                                              ? t('staffPos.addOrderModal.tableStatusReserved')
                                                              : tbl.status ===
                                                                  'maintenance'
                                                                ? t('staffPos.addOrderModal.tableStatusMaintenanceBlocked')
                                                                : t('staffPos.addOrderModal.tableStatusAvailable');
                                                    return (
                                                        <SelectItem
                                                            key={tbl._id}
                                                            value={
                                                                tbl.tableNumber
                                                            }
                                                            disabled={blocked}
                                                            className={blocked ? 'opacity-50 text-muted-foreground' : ''}
                                                        >
                                                            {t('staffPos.tableLabel', { number: tbl.tableNumber })}{' '}
                                                            {tbl.capacity
                                                                ? t('staffPos.addOrderModal.tableOptionGuests', { count: tbl.capacity })
                                                                : ''}{' '}
                                                            • {statusLabel}
                                                        </SelectItem>
                                                    );
                                                })}
                                            </SelectContent>
                                        </Select>
                                    ) : (
                                        <Input
                                            value={tableNumber}
                                            onChange={(e) =>
                                                setTableNumber(
                                                    e.target.value.toUpperCase()
                                                )
                                            }
                                            placeholder={t('staffPos.addOrderModal.tableInputPlaceholder')}
                                            className="flex-1 h-10 font-bold text-orange-600 uppercase text-sm bg-background border-border rounded-xl"
                                        />
                                    )}
                                </div>

                                <div className="relative flex-1 min-w-0">
                                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                                    <Input
                                        value={search}
                                        onChange={(e) =>
                                            setSearch(e.target.value)
                                        }
                                        placeholder={t('staffPos.addOrderModal.searchDishPlaceholder')}
                                        className="pl-10 pr-8 h-10 text-xs sm:text-sm rounded-xl bg-background border-border"
                                    />
                                    {search && (
                                        <button
                                            type="button"
                                            onClick={() => setSearch('')}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                        >
                                            <IoClose size={16} />
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Category pills (wrapping cleanly so no category is cut off) */}
                            <div className="flex flex-wrap items-center gap-1.5 py-0.5 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setSelectedCategory('ALL')}
                                    className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                                        selectedCategory === 'ALL'
                                            ? 'bg-orange-600 text-white shadow-xs'
                                            : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                                    }`}
                                >
                                    {t('staffPos.addOrderModal.allCategories')}
                                </button>
                                {categories.map((c) => (
                                    <button
                                        key={c._id}
                                        type="button"
                                        onClick={() =>
                                            setSelectedCategory(c._id)
                                        }
                                        className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                                            selectedCategory === c._id
                                                ? 'bg-orange-600 text-white shadow-xs'
                                                : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                                        }`}
                                    >
                                        {localize(c, 'name') || c.name}
                                    </button>
                                ))}
                            </div>

                            {/* Products Grid - responsive 1 col on small phones, 2 on sm, 3 on md */}
                            <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3 pr-1 pt-0.5 max-h-[52vh] scrollbarCustom content-start">
                                {filteredProducts.length === 0 ? (
                                    <div className="col-span-full py-16 text-center text-xs sm:text-sm text-muted-foreground">
                                        {t('staffPos.addOrderModal.noMatchingDishes')}
                                    </div>
                                ) : (
                                    filteredProducts.map((product) => {
                                        const inCartCount = getCartItemCount(product._id);
                                        const productName = localize(product, 'name') || product.name;
                                        const productUnit =
                                            localize(product, 'unit') ||
                                            product.unit ||
                                            t('staffPos.addOrderModal.defaultUnit');
                                        return (
                                            <div
                                                key={product._id}
                                                onClick={() => addToCart(product)}
                                                className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between relative group select-none ${
                                                    inCartCount > 0
                                                        ? 'border-orange-500 bg-orange-500/10 shadow-sm ring-1 ring-orange-500/30'
                                                        : 'border-border bg-card hover:border-orange-500/50 hover:bg-muted/40 hover:shadow-md'
                                                }`}
                                            >
                                                {inCartCount > 0 && (
                                                    <span className="absolute top-2 right-2 bg-orange-600 text-white text-[10px] font-black h-5 min-w-[20px] px-1 rounded-full flex items-center justify-center shadow-md">
                                                        x{inCartCount}
                                                    </span>
                                                )}

                                                <div className="flex gap-2.5 items-start">
                                                    {product.image?.[0] ? (
                                                        <img
                                                            src={product.image[0]}
                                                            alt={productName}
                                                            className="w-14 h-14 rounded-lg object-cover border border-border shrink-0 shadow-xs"
                                                        />
                                                    ) : (
                                                        <div className="w-14 h-14 rounded-lg bg-muted flex items-center justify-center text-base shrink-0 border border-border">
                                                            🍲
                                                        </div>
                                                    )}
                                                    <div className="min-w-0 flex-1">
                                                        <h4
                                                            className="text-xs sm:text-sm font-bold text-foreground line-clamp-2 leading-snug group-hover:text-orange-600 transition-colors"
                                                            title={productName}
                                                        >
                                                            {productName}
                                                        </h4>
                                                        <div className="text-xs sm:text-sm font-extrabold text-orange-600 mt-1">
                                                            {product.price?.toLocaleString('vi-VN')} đ
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="mt-2.5 flex items-center justify-between pt-1.5 border-t border-border/50 text-xs">
                                                    <span className="text-muted-foreground text-[11px] font-medium">
                                                        {t('staffPos.addOrderModal.unitLabel', { unit: productUnit })}
                                                    </span>
                                                    <span className="text-orange-600 font-bold flex items-center gap-1 group-hover:translate-x-0.5 transition-transform text-xs">
                                                        <Plus size={13} /> {t('staffPos.addOrderModal.addBtn')}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })
                                )}
                            </div>

                            {/* Mobile Quick Bar when on menu tab */}
                            {cart.length > 0 && (
                                <div className="lg:hidden shrink-0 pt-2 border-t border-border">
                                    <Button
                                        type="button"
                                        onClick={() => setActiveMobileTab('cart')}
                                        className="w-full h-10 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-xl shadow-md flex items-center justify-between px-3.5 cursor-pointer"
                                    >
                                        <span className="flex items-center gap-2">
                                            <ShoppingBag size={15} />
                                            <span>
                                                {t('staffPos.addOrderModal.mobileSelectedCount', {
                                                    count: cart.reduce((s, i) => s + i.quantity, 0),
                                                })}
                                            </span>
                                        </span>
                                        <span>
                                            {t('staffPos.addOrderModal.mobileViewOrder', {
                                                amount: totalAmount.toLocaleString('vi-VN'),
                                            })}
                                        </span>
                                    </Button>
                                </div>
                            )}
                        </div>

                        {/* Right: Cart Review */}
                        <div className={`lg:col-span-5 xl:col-span-4 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-border lg:pl-5 pt-3 lg:pt-0 overflow-hidden ${activeMobileTab === 'menu' ? 'hidden lg:flex' : 'flex'}`}>
                            <div className="space-y-3 overflow-hidden flex flex-col flex-1">
                                <div className="flex items-center justify-between pb-2.5 border-b border-border">
                                    <span className="font-bold text-sm text-foreground flex items-center gap-2">
                                        <ShoppingBag size={17} className="text-orange-600" />
                                        {t('staffPos.addOrderModal.cartHeader')}{' '}
                                        <strong className="text-orange-600 font-black text-base">
                                            {tableNumber
                                                ? t('staffPos.tableLabel', { number: tableNumber.toUpperCase() })
                                                : t('staffPos.addOrderModal.noTableSelected')}
                                        </strong>
                                    </span>
                                    <Badge variant="secondary" className="text-xs font-bold px-2.5 py-0.5">
                                        {t('staffPos.addOrderModal.cartBadge', {
                                            qty: cart.reduce((s, i) => s + i.quantity, 0),
                                            dishes: cart.length,
                                        })}
                                    </Badge>
                                </div>

                                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 max-h-[360px] scrollbarCustom">
                                    {cart.length === 0 ? (
                                        <div className="py-20 text-center text-xs sm:text-sm text-muted-foreground space-y-2">
                                            <Utensils className="mx-auto h-10 w-10 text-muted-foreground/30" />
                                            <p className="font-semibold text-foreground/70">
                                                {t('staffPos.addOrderModal.emptyCartTitle')}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {t('staffPos.addOrderModal.emptyCartHint')}
                                            </p>
                                        </div>
                                    ) : (
                                        cart.map((item) => (
                                            <div
                                                key={item.product._id}
                                                className="p-3 rounded-xl border border-border bg-card space-y-2 text-xs shadow-sm hover:border-orange-500/40 transition-colors"
                                            >
                                                <div className="flex justify-between items-start gap-2">
                                                    <span className="font-bold text-foreground text-xs sm:text-sm line-clamp-1">
                                                        {localize(item.product, 'name') || item.product.name}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeItem(item.product._id)}
                                                        className="text-muted-foreground hover:text-destructive p-1 rounded-md hover:bg-destructive/10 transition-colors cursor-pointer"
                                                        title={t('staffPos.addOrderModal.removeDishTitle')}
                                                    >
                                                        <Trash2 size={14} />
                                                    </button>
                                                </div>

                                                <div className="flex justify-between items-center">
                                                    <span className="text-orange-600 font-extrabold text-xs sm:text-sm">
                                                        {(item.product.price * item.quantity).toLocaleString('vi-VN')} đ
                                                    </span>

                                                    <div className="flex items-center gap-1.5 bg-muted rounded-lg p-0.5 border border-border">
                                                        <button
                                                            type="button"
                                                            onClick={() => updateQuantity(item.product._id, -1)}
                                                            className="h-6 w-6 rounded flex items-center justify-center hover:bg-background text-foreground transition-colors cursor-pointer"
                                                        >
                                                            <Minus size={12} />
                                                        </button>
                                                        <span className="font-black px-1.5 text-foreground min-w-[22px] text-center text-xs">
                                                            {item.quantity}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => updateQuantity(item.product._id, 1)}
                                                            className="h-6 w-6 rounded flex items-center justify-center hover:bg-background text-foreground transition-colors cursor-pointer"
                                                        >
                                                            <Plus size={12} />
                                                        </button>
                                                    </div>
                                                </div>

                                                <Input
                                                    value={item.notes}
                                                    onChange={(e) => updateNotes(item.product._id, e.target.value)}
                                                    placeholder={t('staffPos.addOrderModal.kitchenNotePlaceholder')}
                                                    className="h-7 text-xs rounded-lg bg-background border-border"
                                                />
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>

                            {/* Order Summary & Submit Button */}
                            <div className="pt-3 border-t border-border space-y-3 shrink-0">
                                <div className="flex justify-between items-center text-sm">
                                    <span className="font-semibold text-muted-foreground">
                                        {t('staffPos.addOrderModal.totalLabel')}
                                    </span>
                                    <span className="font-black text-xl sm:text-2xl text-orange-600">
                                        {totalAmount.toLocaleString('vi-VN')} đ
                                    </span>
                                </div>

                                <div className="flex gap-2.5">
                                    <Button
                                        variant="outline"
                                        type="button"
                                        onClick={onClose}
                                        className="h-10 sm:h-11 px-5 font-bold text-xs sm:text-sm rounded-xl border-border hover:bg-muted cursor-pointer"
                                    >
                                        {t('staffPos.addOrderModal.closeBtn')}
                                    </Button>
                                    <Button
                                        onClick={handleSubmit}
                                        disabled={
                                            submitting ||
                                            cart.length === 0 ||
                                            !tableNumber.trim() ||
                                            isSelectedTableBlocked
                                        }
                                        className="flex-1 h-10 sm:h-11 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm rounded-xl shadow-lg shadow-orange-600/25 transition-all disabled:opacity-50 cursor-pointer"
                                    >
                                        {submitting
                                            ? t('staffPos.addOrderModal.submittingBtn')
                                            : isSelectedTableBlocked
                                            ? t('staffPos.addOrderModal.maintenanceBtn')
                                            : t('staffPos.addOrderModal.confirmBtn')}
                                    </Button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>,
        document.body
    );
}
