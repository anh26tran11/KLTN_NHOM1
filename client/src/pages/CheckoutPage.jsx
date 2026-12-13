import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import Axios from '../utils/Axios';
import { pricewithDiscount } from '../utils/PriceWithDiscount';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import Loading from '../components/Loading';
import { useGlobalContext } from '../provider/GlobalProvider';
import Divider from '../components/Divider';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import GlareHover from '@/components/GlareHover';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import BestVoucherSuggestion from '../components/BestVoucherSuggestion';
import { useLanguage } from '../context/LanguageContext';

const CheckoutPage = () => {
    const { t, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const { reloadAfterPayment, fetchCartItem, fetchOrder } = useGlobalContext();
    const dispatch = useDispatch();
    const [showConfirmModal, setShowConfirmModal] = useState({
        show: false,
        type: '',
    });
    const addressList = useSelector((state) => state.addresses.addressList);
    const [selectAddress, setSelectAddress] = useState(0);
    const cartItemsList = useSelector((state) => state.cartItem.cart);
    const navigate = useNavigate();
    const location = useLocation();
    const [loading, setLoading] = useState(false);
    const inFlightCheckoutRef = useRef(false);
    const checkoutIdemRef = useRef({ fingerprint: '', key: '' });
    const inFlightKitchenRef = useRef(false);
    const kitchenIdemRef = useRef({ fingerprint: '', key: '' });
    const [selectedItems, setSelectedItems] = useState([]);
                const [showVouchers, setShowVouchers] = useState(false);
    const [selectedVouchers, setSelectedVouchers] = useState({
        regular: null,
    });
        const user = useSelector((state) => state.user);
    
    const [availableVouchers, setAvailableVouchers] = useState({
        active: [],
        upcoming: [],
    });
    const [loadingVouchers, setLoadingVouchers] = useState(false);
    const [voucherCode, setVoucherCode] = useState('');
    const [voucherError, setVoucherError] = useState('');

    // Best voucher suggestion
    const [bestVoucher, setBestVoucher] = useState(null);
    const [, setLoadingBestVoucher] = useState(false);
    const [showBestVoucherSuggestion, setShowBestVoucherSuggestion] =
        useState(false);

    const getCartItemUnitPrice = useCallback((cartItem) => {
        const product = cartItem?.productId;
        if (!product) return 0;
        const basePrice = pricewithDiscount(product.price || 0, product.discount || 0);
        const optionsPrice =
            cartItem?.selectedOptions?.reduce(
                (sum, opt) => sum + (opt?.priceModifier || 0),
                0
            ) || 0;
        return basePrice + optionsPrice;
    }, []);

    // Calculate total order amount (discounted + options)
    const calculateTotal = useCallback(() => {
        return selectedItems.reduce((total, itemId) => {
            const cartItem = cartItemsList.find(
                (ci) => ci._id === itemId
            );
            if (cartItem && cartItem.productId) {
                return total + getCartItemUnitPrice(cartItem) * (cartItem.quantity || 1);
            }
            return total;
        }, 0);
    }, [selectedItems, cartItemsList, getCartItemUnitPrice]);

    // Fetch available vouchers
    useEffect(() => {
        const fetchAvailableVouchers = async () => {
            try {
                setLoadingVouchers(true);
                let discountedTotal = 0;
                const cartItemsData = [];
                const productIds = [];

                for (const itemId of selectedItems) {
                    const cartItem = cartItemsList.find(
                        (ci) => ci._id === itemId
                    );
                    if (!cartItem) continue;

                    const product = cartItem.productId;
                    if (!product) continue;

                    const price = getCartItemUnitPrice(cartItem);
                    const itemTotal = price * cartItem.quantity;
                    discountedTotal += itemTotal;

                    cartItemsData.push({
                        productId: product,
                        quantity: cartItem.quantity,
                    });

                    if (product._id) {
                        productIds.push(product._id);
                    }
                }

                const response = await Axios.post(
                    SummaryApi.get_available_vouchers.url,
                    {
                        orderAmount: discountedTotal,
                        productIds,
                        cartItems: cartItemsData,
                        userId: user?._id,
                    }
                );

                if (response.data.success) {
                    const now = new Date();
                    // Separate vouchers into active and upcoming
                    const allVouchers = response.data.data || [];
                    const activeVouchers = [];
                    const upcomingVouchers = [];

                    allVouchers.forEach((voucher) => {
                        const startDate = new Date(voucher.startDate || 0);
                        if (startDate <= now) {
                            activeVouchers.push(voucher);
                        } else {
                            upcomingVouchers.push(voucher);
                        }
                    });

                    // Sort vouchers: first-time customer vouchers first
                    activeVouchers.sort((a, b) => {
                        if (a.isFirstTimeCustomer && !b.isFirstTimeCustomer)
                            return -1;
                        if (!a.isFirstTimeCustomer && b.isFirstTimeCustomer)
                            return 1;
                        return 0;
                    });

                    upcomingVouchers.sort((a, b) => {
                        if (a.isFirstTimeCustomer && !b.isFirstTimeCustomer)
                            return -1;
                        if (!a.isFirstTimeCustomer && b.isFirstTimeCustomer)
                            return 1;
                        return 0;
                    });

                    // Store both active and upcoming vouchers in state
                    setAvailableVouchers({
                        active: activeVouchers,
                        upcoming: upcomingVouchers,
                    });
                } else {
                    console.error('Vouchers API error:', response.data);
                    toast.error(
                        response.data.message ||
                            tRef.current('checkoutExt.loadVouchersErr')
                    );
                }
            } catch (error) {
                console.error('Error loading vouchers:', error);
                toast.error(
                    tRef.current('checkoutExt.loadVouchersErrPrefix', {
                        message:
                            error.response?.data?.message || error.message,
                    })
                );
            } finally {
                setLoadingVouchers(false);
            }
        };

        if (selectedItems.length > 0) {
            fetchAvailableVouchers();
        } else {
            setAvailableVouchers({ active: [], upcoming: [] });
        }
    }, [selectedItems, cartItemsList, calculateTotal, user?._id]);

    // Fetch best voucher suggestion
    const fetchBestVoucher = useCallback(async () => {
        if (selectedItems.length === 0) {
            setBestVoucher(null);
            setShowBestVoucherSuggestion(false);
            return;
        }

        try {
            setLoadingBestVoucher(true);
            let discountedTotal = 0;
            const cartItemsData = [];
            const productIds = [];

            for (const itemId of selectedItems) {
                const cartItem = cartItemsList.find((ci) => ci._id === itemId);
                if (!cartItem) continue;

                const product = cartItem.productId;
                if (!product) continue;

                const price = getCartItemUnitPrice(cartItem);
                const itemTotal = price * cartItem.quantity;
                discountedTotal += itemTotal;

                cartItemsData.push({
                    productId: product,
                    quantity: cartItem.quantity,
                });

                if (product._id) {
                    productIds.push(product._id);
                }
            }

            const response = await Axios.post(SummaryApi.get_best_voucher.url, {
                orderAmount: discountedTotal,
                productIds,
                cartItems: cartItemsData,
                userId: user?._id,
            });

            if (response.data.success) {
                const { bestCombination } = response.data.data;

                // Only show suggestion if there's a best voucher and it's not already applied
                if (bestCombination && bestCombination.totalSavings > 0) {
                    const isAlreadyApplied =
                        bestCombination.regular &&
                        selectedVouchers.regular?.code ===
                            bestCombination.regular.code;

                    if (!isAlreadyApplied) {
                        setBestVoucher(response.data.data);
                        setShowBestVoucherSuggestion(true);
                    } else {
                        setShowBestVoucherSuggestion(false);
                    }
                } else {
                    setBestVoucher(null);
                    setShowBestVoucherSuggestion(false);
                }
            }
        } catch (error) {
            console.error('Lỗi khi tải best voucher:', error);
        } finally {
            setLoadingBestVoucher(false);
        }
    }, [selectedItems, cartItemsList, user?._id, selectedVouchers, getCartItemUnitPrice]);

    // Fetch best voucher when items change
    useEffect(() => {
        fetchBestVoucher();
    }, [fetchBestVoucher]);

    useEffect(() => {
        if (addressList.length > 0) {
            const defaultIndex = addressList.findIndex(
                (addr) => addr.isDefault === true
            );
            setSelectAddress(defaultIndex >= 0 ? defaultIndex : 0);
        }
    }, [addressList]);

    useEffect(() => {
        if (location.state?.selectedItems) {
            setSelectedItems(location.state.selectedItems);
            const selectedProductIds = cartItemsList
                .filter((item) =>
                    location.state.selectedItems.includes(item._id)
                )
                .map((item) => item.productId._id);

            if (selectedProductIds.length > 0) {
                localStorage.setItem(
                    'checkoutSelectedItems',
                    JSON.stringify(selectedProductIds)
                );
            }
        } else {
            setSelectedItems(cartItemsList.map((item) => item._id));
            localStorage.removeItem('checkoutSelectedItems');
        }
    }, [location.state, cartItemsList]);

    const filteredItems = cartItemsList.filter((item) =>
        selectedItems.includes(item._id)
    );

    const filteredTotalPrice = filteredItems.reduce(
        (acc, item) => acc + getCartItemUnitPrice(item) * (item.quantity || 1),
        0
    );

    // Handle apply voucher
    const handleApplyVoucher = async () => {
        if (!voucherCode.trim()) {
            setVoucherError(t('checkout.emptyVoucherErr'));
            return;
        }

        try {
            setLoadingVouchers(true);
            setVoucherError('');

            const response = await Axios.post(SummaryApi.apply_voucher.url, {
                code: voucherCode.trim(),
                orderAmount: calculateTotal(),
                productIds: filteredItems.map((item) => item.productId._id),
                userId: user?._id,
            });

            if (response.data.success) {
                const voucher = response.data.data;
                // Ensure voucher has all required fields
                const formattedVoucher = {
                    ...voucher, // Spread the voucher data from API first
                    code: voucher.code || voucherCode.trim(),
                    name: voucher.name || '',
                    // Use discountValue if available, otherwise fallback to discount
                    discountValue: Number(
                        voucher.discountValue || voucher.discount || 0
                    ),
                    discountType: voucher.discountType || 'fixed',
                    isFreeShipping: voucher.isFreeShipping || false,
                    calculatedDiscount: Number(voucher.calculatedDiscount) || 0,
                    maxDiscount: Number(voucher.maxDiscount) || 0,
                    // Ensure discount is set for backward compatibility
                    discount: Number(
                        voucher.discount || voucher.discountValue || 0
                    ),
                };

                setSelectedVouchers((prev) => ({
                    ...prev,
                    regular: formattedVoucher,
                }));
                setVoucherCode(''); // Clear input after successful application
                toast.success(t('checkout.appliedToast'));
            } else {
                setVoucherError(
                    response.data.message || t('checkout.invalidVoucher')
                );
            }
        } catch (error) {
            console.error('Error applying voucher:', error);
            setVoucherError(
                error.response?.data?.message ||
                    t('checkoutExt.applyVoucherErr')
            );
        } finally {
            setLoadingVouchers(false);
        }
    };

    // Cleanup cart after payment
    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const sessionId = urlParams.get('session_id');

        if (sessionId && filteredItems.length > 0) {
            const hasSelectedItems =
                location.state?.selectedItems &&
                Array.isArray(location.state.selectedItems);
            const isPartialCheckout =
                hasSelectedItems &&
                location.state.selectedItems.length < cartItemsList.length;

            if (isPartialCheckout) {
                const selectedProductIds = filteredItems.map(
                    (item) => item.productId._id
                );
                setTimeout(() => {
                    reloadAfterPayment(selectedProductIds);
                }, 2000);
            } else {
                setTimeout(() => {
                    reloadAfterPayment(null);
                }, 2000);
            }
        }
    }, [
        reloadAfterPayment,
        filteredItems,
        cartItemsList.length,
        location.state,
    ]);



    const calculateVoucherDiscount = useCallback(() => {
        let totalDiscount = 0;

        // Calculate regular voucher discount if any
        if (selectedVouchers.regular) {
            const { discountType, discount, maxDiscount, discountValue } =
                selectedVouchers.regular;
            const discountVal = Number(
                discount !== undefined && discount !== null
                    ? discount
                    : (discountValue || 0)
            );
            const maxDiscountValue = Number(maxDiscount) || 0;

            if (discountType === 'percentage') {
                const discountAmount =
                    (filteredTotalPrice * discountVal) / 100;
                totalDiscount +=
                    maxDiscountValue > 0
                        ? Math.min(discountAmount, maxDiscountValue)
                        : discountAmount;
            } else if (discountType === 'fixed') {
                totalDiscount += Math.min(discountVal, filteredTotalPrice);
            }
        }

        return totalDiscount;
    }, [selectedVouchers, filteredTotalPrice]);

    const handleSelectVoucher = useCallback((voucher) => {
        setSelectedVouchers((prev) => {
            const voucherType = 'regular';

            // Create a new vouchers object first
            const newVouchers = { ...prev };

            // If clicking the same voucher, deselect it
            if (
                prev[voucherType]?.id === voucher.id ||
                prev[voucherType]?._id === voucher._id
            ) {
                newVouchers[voucherType] = null;
                toast.success(t('checkoutExt.deselectedVoucherToast'));
                return newVouchers;
            }

            // Otherwise, select the new voucher with normalized discount fields
            const formattedVoucher = {
                ...voucher,
                discount: Number(
                    voucher.discount !== undefined && voucher.discount !== null
                        ? voucher.discount
                        : (voucher.discountValue || 0)
                ),
                discountValue: Number(
                    voucher.discountValue !== undefined && voucher.discountValue !== null
                        ? voucher.discountValue
                        : (voucher.discount || 0)
                ),
            };
            newVouchers[voucherType] = formattedVoucher;

            // Show success message
            const displayDiscount = formattedVoucher.discount;
            if (formattedVoucher.discountType === 'percentage') {
                toast.success(
                    t('checkoutExt.appliedPercentToast', {
                        value: displayDiscount,
                    })
                );
            } else if (formattedVoucher.discountType === 'fixed') {
                toast.success(
                    t('checkoutExt.appliedFixedToast', {
                        amount: DisplayPriceInVND(displayDiscount || 0),
                    })
                );
            }

            setShowVouchers(false);
            return newVouchers;
        });
    }, [t]);

    const removeVoucher = useCallback(
        (voucherType) => {
            setSelectedVouchers((prev) => ({
                ...prev,
                [voucherType]: null,
            }));
            toast.success(t('checkoutExt.removedVoucherToast'));
        },
        [t]
    );

    const voucherDiscount = calculateVoucherDiscount();
    const finalTotal = Math.max(
        0,
        filteredTotalPrice - voucherDiscount
    );

    const filteredNotDiscountTotalPrice = filteredItems.reduce(
        (acc, item) =>
            acc + (item.productId?.price || 0) * (item.quantity || 1),
        0
    );

    const filteredTotalQty = filteredItems.reduce(
        (acc, item) => acc + (item.quantity || 1),
        0
    );

    // eslint-disable-next-line no-unused-vars
    const handleOnlinePayment = async () => {
        if (orderType === 'pre_order') {
            // Validate customer contact for pre-orders
            if (
                !customerContact.name ||
                !customerContact.email ||
                !customerContact.phone
            ) {
                toast.error(t('checkoutExt.contactRequiredErr'));
                return;
            }
            // Basic email validation
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(customerContact.email)) {
                toast.error(t('booking.emailErr'));
                return;
            }
        }

        if (orderType === 'dine_in' && !tableNumber) {
            toast.error(t('checkoutExt.selectTableErr'));
            return;
        }


        setShowConfirmModal({ show: true, type: 'online' });
    };

    const generateCheckoutIdempotencyKey = useCallback(() => {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return `chk-${crypto.randomUUID()}`;
        }
        return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    }, []);

    const executeOnlinePayment = async () => {
        if (inFlightCheckoutRef.current) return;
        inFlightCheckoutRef.current = true;
        try {
            setLoading(true);
            // Format product data to ensure it's serializable
            const formattedItems = filteredItems.map((item) => ({
                ...item,
                productId: {
                    _id: item.productId._id,
                    name: item.productId.name,
                    price: item.productId.price,
                    discount: item.productId.discount || 0,
                    // Ensure image is a single URL string, not an object or array
                    image: Array.isArray(item.productId.image)
                        ? item.productId.image[0]
                        : typeof item.productId.image === 'string'
                        ? item.productId.image
                        : '',
                    category: item.productId.category,
                },
                quantity: item.quantity,
                selectedOptions: item.selectedOptions || [],
                notes: item.notes || '',
            }));

            // Convert amounts to integers (VND doesn't use decimals)
            const amountInVND = Math.round(finalTotal);

            // Validate amount is within application limits (allow 0 VND for 100% voucher free orders)
            if (amountInVND > 99999999) {
                throw new Error(t('checkoutExt.amountTooHighErr'));
            }
            if (amountInVND > 0 && amountInVND < 1000) {
                throw new Error(t('checkoutExt.amountTooLowErr'));
            }

            const checkoutPayload = {
                list_items: formattedItems,
                addressId:
                    orderType === 'pre_order' && addressList[selectAddress]
                        ? addressList[selectAddress]?._id
                        : null,
                customerContact:
                    orderType === 'pre_order' && !addressList[selectAddress]
                        ? customerContact
                        : null,
                subTotalAmt: filteredTotalPrice,
                totalAmt: amountInVND, // Send the rounded amount
                voucherCode: selectedVouchers.regular?.code || '',
                orderType: orderType,
                tableNumber: orderType === 'dine_in' ? tableNumber : null,
            };

            // Reuse the exact same key across retries/double-clicks for one logical checkout; rotate when payload changes or checkout completes
            const fingerprint = JSON.stringify({
                items: formattedItems.map((i) => ({
                    p: i.productId._id,
                    c: i._id || null,
                    q: i.quantity,
                    n: i.notes || '',
                    o: i.selectedOptions || [],
                })),
                orderType: checkoutPayload.orderType,
                tableNumber: checkoutPayload.tableNumber,
                voucherCode: checkoutPayload.voucherCode,
                addressId: checkoutPayload.addressId,
                customerContact: checkoutPayload.customerContact,
            });
            let idempotencyKey = checkoutIdemRef.current.key;
            if (!idempotencyKey || checkoutIdemRef.current.fingerprint !== fingerprint) {
                idempotencyKey = generateCheckoutIdempotencyKey();
                checkoutIdemRef.current = { fingerprint, key: idempotencyKey };
            }

            const response = await Axios({
                ...SummaryApi.payment_url,
                headers: {
                    'Idempotency-Key': idempotencyKey,
                },
                data: checkoutPayload,
            });

            const { data: responseData } = response;

            if (responseData.isFreeOrder) {
                checkoutIdemRef.current = { fingerprint: '', key: '' };
                toast.success(responseData.message);
                navigate('/success', { state: { text: 'Order' } });
            } else if (responseData.url) {
                checkoutIdemRef.current = { fingerprint: '', key: '' };
                window.location.href = responseData.url;
            } else {
                toast.error(t('checkoutExt.initPaymentErr'));
            }
        } catch (error) {
            const status = error?.response?.status;
            const isInProgress = Boolean(error?.response?.data?.inProgress);
            // Clear key on deterministic 4xx rejection (except inProgress); keep key on network/timeout/5xx so retry replays safely
            if (status && status >= 400 && status < 500 && !isInProgress) {
                checkoutIdemRef.current = { fingerprint: '', key: '' };
            }
            toast.error(
                error.response?.data?.message ||
                    error.message ||
                    t('checkoutExt.paymentFailedErr')
            );
        } finally {
            inFlightCheckoutRef.current = false;
            setLoading(false);
            setShowConfirmModal({ show: false, type: '' });
        }
    };

    const hasDiscount = cartItemsList
        .filter((item) => selectedItems.includes(item._id))
        .some((item) => item.productId?.discount > 0);

    const [orderType] = useState('dine_in');
    const [tableNumber, setTableNumber] = useState('');
    const [activeTableOrder, setActiveTableOrder] = useState(null);
    const [isOrderingMore, setIsOrderingMore] = useState(false);
    const [customerContact, setCustomerContact] = useState({
        name: '',
        email: '',
        phone: '',
    });
    const [availableTables, setAvailableTables] = useState([]);
    const [loadingTables, setLoadingTables] = useState(false);

    // Auto-fill contact form with user data when component mounts or user changes
    useEffect(() => {
        if (user && user._id) {
            setCustomerContact({
                name: user.name || '',
                email: user.email || '',
                phone: user.mobile || '',
            });
        }
    }, [user]);

    // Kiểm tra xem khách hàng có đơn bàn đang hoạt động không (để tự động nhận diện bàn và hỗ trợ gọi thêm món)
    useEffect(() => {
        const fetchActiveTable = async () => {
            const token = localStorage.getItem('accesstoken');
            if (!token) return;
            try {
                const res = await Axios({
                    ...SummaryApi.get_customer_active_dishes,
                });
                if (res.data.success && res.data.data?.tableNumber) {
                    setActiveTableOrder(res.data.data);
                    setTableNumber(res.data.data.tableNumber);
                    setIsOrderingMore(true);
                }
            } catch {
                // Ignore error if no active table
            }
        };
        fetchActiveTable();
    }, []);

    // Fetch available tables when orderType is dine_in
    useEffect(() => {
        const fetchAvailableTables = async () => {
            if (orderType === 'dine_in') {
                try {
                    setLoadingTables(true);
                    const response = await Axios({
                        ...SummaryApi.get_available_tables,
                    });
                    if (response.data.success) {
                        let tables = (response.data.data || []).filter(
                            (tbl) =>
                                tbl.status !== 'maintenance' &&
                                tbl.isActive !== false
                        );
                        // Nếu khách đang dùng tại một bàn, đảm bảo bàn đó xuất hiện trong danh sách
                        if (
                            activeTableOrder?.tableNumber &&
                            !tables.some(
                                (tbl) =>
                                    tbl.tableNumber?.toUpperCase() ===
                                    activeTableOrder.tableNumber?.toUpperCase()
                            )
                        ) {
                            tables = [
                                {
                                    _id: activeTableOrder.tableId || 'active-table',
                                    tableNumber: activeTableOrder.tableNumber,
                                    capacity: 4,
                                    location: '',
                                },
                                ...tables,
                            ];
                        }
                        setAvailableTables(tables);
                    }
                } catch (error) {
                    console.error('Error fetching tables:', error);
                    toast.error(tRef.current('checkoutExt.loadTablesErr'));
                } finally {
                    setLoadingTables(false);
                }
            }
        };

        fetchAvailableTables();
    }, [orderType, activeTableOrder]);

    const handlePlaceOrderToKitchen = () => {
        if (orderType === 'dine_in' && !tableNumber) {
            toast.error(t('checkoutExt.selectSeatedTableErr'));
            return;
        }
        setShowConfirmModal({ show: true, type: 'kitchen' });
    };

    const executePlaceOrderToKitchen = async () => {
        if (inFlightKitchenRef.current) return;
        inFlightKitchenRef.current = true;
        try {
            setLoading(true);
            const items = filteredItems.map((item) => ({
                cartItemId: item._id,
                productId: item.productId._id,
                quantity: item.quantity,
                notes: item.notes || '',
                selectedOptions: item.selectedOptions || [],
            }));
            const appliedVoucherCode = selectedVouchers.regular?.code || '';
            const fingerprint = JSON.stringify({
                tableNumber,
                voucherCode: appliedVoucherCode,
                items: items.map((i) => ({
                    p: i.productId,
                    c: i.cartItemId || null,
                    q: i.quantity,
                    n: i.notes,
                    o: i.selectedOptions,
                })),
            });
            let idempotencyKey = kitchenIdemRef.current.key;
            if (!idempotencyKey || kitchenIdemRef.current.fingerprint !== fingerprint) {
                idempotencyKey = generateCheckoutIdempotencyKey();
                kitchenIdemRef.current = { fingerprint, key: idempotencyKey };
            }

            const response = await Axios({
                ...SummaryApi.customer_place_table_order,
                headers: {
                    'Idempotency-Key': idempotencyKey,
                },
                data: {
                    tableNumber: tableNumber,
                    items,
                    voucherCode: appliedVoucherCode,
                },
            });

            if (response.data.success) {
                kitchenIdemRef.current = { fingerprint: '', key: '' };
                toast.success(
                    isOrderingMore
                        ? t('checkoutExt.addedMoreDishesToast', {
                              count: items.length,
                          })
                        : t('checkoutExt.sentToKitchenToast', {
                              table: tableNumber,
                          }),
                    { icon: '🍳', duration: 5000 }
                );
                // Backend customerPlaceTableOrder đã xóa đúng các cartItemId vừa đặt; chỉ cần đồng bộ lại Redux
                localStorage.removeItem('checkoutSelectedItems');
                if (fetchCartItem) {
                    await fetchCartItem();
                }
                if (fetchOrder) {
                    dispatch(fetchOrder());
                }
                // Điều hướng tới MyOrders để theo dõi tiến độ món ăn
                navigate('/dashboard/my-orders', {
                    state: { tableNumber, justOrdered: true },
                });
            }
        } catch (error) {
            console.error('Error placing order to kitchen:', error);
            const status = error?.response?.status;
            const isInProgress = Boolean(error?.response?.data?.inProgress);
            if (status && status >= 400 && status < 500 && !isInProgress) {
                kitchenIdemRef.current = { fingerprint: '', key: '' };
            }
            const errMsg =
                error.response?.data?.message ||
                t('checkoutExt.sendToKitchenErr');
            toast.error(errMsg);
            if (error.response?.status === 409 || /bảo trì|ngừng|maintenance|unavailable/i.test(errMsg)) {
                setTableNumber('');
                Axios({ ...SummaryApi.get_available_tables })
                    .then((res) => {
                        if (res.data?.success) {
                            setAvailableTables(
                                (res.data.data || []).filter(
                                    (tbl) =>
                                        tbl.status !== 'maintenance' &&
                                        tbl.isActive !== false
                                )
                            );
                        }
                    })
                    .catch(() => {});
            }
        } finally {
            inFlightKitchenRef.current = false;
            setLoading(false);
            setShowConfirmModal({ show: false, type: '' });
        }
    };

    return (
        <section className="container mx-auto min-h-[80vh] px-2 sm:px-4 py-4 sm:py-6 text-foreground">
            {/* Header */}
            <Card className="p-4 sm:p-6 mb-4 sm:mb-6 flex flex-row items-center justify-between gap-4 border-border/80 bg-card rounded-2xl shadow-xs">
                <CardHeader className="p-0">
                    <CardTitle className="text-lg sm:text-2xl text-highlight font-bold uppercase tracking-wide">
                        {isOrderingMore ? `${t('checkout.title')} · #${tableNumber}` : t('checkout.title')}
                    </CardTitle>
                </CardHeader>
            </Card>
            <div className="h-full flex flex-col lg:flex-row w-full gap-5 liquid-glass shadow-xs rounded-2xl sm:p-5 p-3 border border-border/70">
                <div className="w-full flex flex-col gap-3">
                    {/* Active table banner when ordering more */}
                    {isOrderingMore && (
                        <div className="p-3.5 rounded-xl bg-orange-500/10 border border-orange-500/30 text-foreground flex items-center justify-between gap-3 shadow-xs">
                            <div className="flex items-center gap-2.5">
                                <span className="text-2xl">🍽️</span>
                                <div>
                                    <p className="font-bold text-sm text-orange-600 dark:text-orange-400">
                                        {t('checkoutExt.diningAtTable', {
                                            table: tableNumber,
                                        })}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                        {t('checkoutExt.diningAtTableDesc')}
                                    </p>
                                </div>
                            </div>
                            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-orange-500/20 text-orange-700 dark:text-orange-300 shrink-0">
                                {t('checkoutExt.servingBadge')}
                            </span>
                        </div>
                    )}

                    {/* Order Type Selection */}
                    <div className="liquid-glass p-4 rounded-xl mb-4 border border-border/60">
                        <h3 className="sm:text-lg text-sm font-bold mb-3">
                            {t('checkoutExt.orderTypeTitle')}
                        </h3>
                        <div className="flex items-center gap-2">
                            <span className="font-medium text-sm px-3 py-1.5 rounded-lg bg-primary/10 text-primary border border-primary/20 inline-flex items-center gap-2">
                                {t('checkoutExt.dineInBadge')}
                            </span>
                        </div>

                        {/* Table Selection for Dine-in */}
                        {orderType === 'dine_in' && (
                            <div className="mt-4">
                                <label className="block mb-2 font-semibold text-sm">
                                    {t('checkoutExt.servingTableLabel')}{' '}
                                    <span className="text-rose-500">*</span>
                                </label>
                                {loadingTables ? (
                                    <div className="w-full p-2.5 rounded-xl bg-white/10 border border-border text-muted-foreground text-sm">
                                        {t('checkoutExt.loadingTables')}
                                    </div>
                                ) : availableTables.length === 0 ? (
                                    <div className="w-full p-2.5 rounded-xl bg-white/10 border border-red-500 text-red-400 text-sm">
                                        {t('checkoutExt.noTablesAvailable')}
                                    </div>
                                ) : (
                                    <select
                                        value={tableNumber}
                                        onChange={(e) =>
                                            setTableNumber(e.target.value)
                                        }
                                        className="w-full p-2.5 rounded-xl bg-card border border-border text-foreground focus:border-primary focus:ring-1 focus:ring-primary/30 outline-none text-sm font-medium"
                                    >
                                        <option
                                            value=""
                                            className="bg-card text-foreground"
                                        >
                                            {t('checkoutExt.selectTableOption')}
                                        </option>
                                        {availableTables.map((table) => {
                                            const isCurrentDiningTable =
                                                activeTableOrder?.tableNumber &&
                                                table.tableNumber?.toUpperCase() ===
                                                    activeTableOrder.tableNumber?.toUpperCase();
                                            const tableLoc = localize(
                                                table,
                                                'location'
                                            );
                                            return (
                                                <option
                                                    key={table._id}
                                                    value={table.tableNumber}
                                                    className="bg-card text-foreground"
                                                >
                                                    {table.tableNumber} -{' '}
                                                    {t(
                                                        'checkoutExt.tableCapacity',
                                                        {
                                                            count: table.capacity,
                                                        }
                                                    )}
                                                    {isCurrentDiningTable
                                                        ? t(
                                                              'checkoutExt.currentTableTag'
                                                          )
                                                        : tableLoc
                                                        ? ` (${tableLoc})`
                                                        : ''}
                                                </option>
                                            );
                                        })}
                                    </select>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Customer Contact Form - Only for Pre-order */}
                    {orderType === 'pre_order' && (
                        <>
                            <h3 className="sm:text-lg text-sm font-bold">
                                {t('checkoutExt.contactInfoTitle')}
                            </h3>
                            <Divider />

                            <div className="liquid-glass rounded-xl p-4 space-y-4 border border-border/60">
                                <div>
                                    <label className="block mb-2 font-semibold text-sm">
                                        {t('booking.fullName')}:{' '}
                                        <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={customerContact.name}
                                        onChange={(e) =>
                                            setCustomerContact((prev) => ({
                                                ...prev,
                                                name: e.target.value,
                                            }))
                                        }
                                        placeholder={t(
                                            'checkoutExt.fullNamePlaceholder'
                                        )}
                                        className="w-full p-2.5 rounded-xl bg-card border border-border text-foreground focus:border-primary focus:ring-1 focus:ring-primary/30 outline-none text-sm"
                                    />
                                </div>

                                <div>
                                    <label className="block mb-2 font-semibold text-sm">
                                        {t('checkoutExt.emailLabel')}{' '}
                                        <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="email"
                                        value={customerContact.email}
                                        onChange={(e) =>
                                            setCustomerContact((prev) => ({
                                                ...prev,
                                                email: e.target.value,
                                            }))
                                        }
                                        placeholder={t(
                                            'checkoutExt.emailPlaceholder'
                                        )}
                                        className="w-full p-2.5 rounded-xl bg-card border border-border text-foreground focus:border-primary focus:ring-1 focus:ring-primary/30 outline-none text-sm"
                                    />
                                </div>

                                <div>
                                    <label className="block mb-2 font-semibold text-sm">
                                        {t('booking.phone')}:{' '}
                                        <span className="text-rose-500">*</span>
                                    </label>
                                    <input
                                        type="tel"
                                        value={customerContact.phone}
                                        onChange={(e) =>
                                            setCustomerContact((prev) => ({
                                                ...prev,
                                                phone: e.target.value,
                                            }))
                                        }
                                        placeholder={t(
                                            'checkoutExt.phonePlaceholder'
                                        )}
                                        className="w-full p-2.5 rounded-xl bg-card border border-border text-foreground focus:border-primary focus:ring-1 focus:ring-primary/30 outline-none text-sm"
                                    />
                                </div>
                            </div>
                        </>
                    )}
                </div>
                <div className="w-full liquid-glass flex flex-col gap-3 shadow-xs px-3 sm:px-4 pt-3 pb-5 rounded-2xl border border-border/70">
                    <h3 className="sm:text-lg text-sm font-bold px-1 py-2">
                        {t('checkout.title')}
                    </h3>
                    <div className="liquid-glass-2 rounded-xl sm:px-4 px-2 py-3 grid gap-3 border border-border/60">
                        <div>
                            <h3 className="font-bold sm:text-base text-sm text-primary py-1">
                                {t('checkout.orderItemsTitle')}
                            </h3>
                            {filteredItems.length === 0 ? (
                                <p className="text-foreground">{t('cart.emptyMsg')}</p>
                            ) : (
                                filteredItems.map((item) => {
                                    const product = item.productId || {};
                                    const name =
                                        localize(product, 'name') ||
                                        t('common.unknownName');
                                    // Get the first available image from the product
                                    const getProductImage = (product) => {
                                        try {
                                            // If product.image is an array, get the first image
                                            if (
                                                Array.isArray(product.image) &&
                                                product.image.length > 0
                                            ) {
                                                return product.image[0];
                                            }
                                            // If it's a string, use it directly
                                            if (
                                                typeof product.image ===
                                                    'string' &&
                                                product.image
                                            ) {
                                                return product.image;
                                            }
                                            // If image is in product.images array
                                            if (
                                                Array.isArray(product.images) &&
                                                product.images.length > 0
                                            ) {
                                                return product.images[0];
                                            }
                                            // Fallback to placeholder
                                            return '/placeholder-image.jpg';
                                        } catch (error) {
                                            console.error(
                                                'Error getting product image:',
                                                error
                                            );
                                            return '/placeholder-image.jpg';
                                        }
                                    };

                                    // Format the image URL
                                    const formatImageUrl = (imagePath) => {
                                        if (!imagePath)
                                            return '/placeholder-image.jpg';

                                        // If it's already a full URL or data URL, return as is
                                        if (
                                            typeof imagePath === 'string' &&
                                            (imagePath.startsWith('http') ||
                                                imagePath.startsWith(
                                                    'data:image'
                                                ) ||
                                                imagePath.startsWith('blob:') ||
                                                imagePath.startsWith('https:'))
                                        ) {
                                            return imagePath;
                                        }

                                        // If it's a relative path, ensure it starts with a slash
                                        const cleanPath =
                                            String(imagePath).trim();
                                        return cleanPath.startsWith('/')
                                            ? cleanPath
                                            : `/${cleanPath}`;
                                    };

                                    const image = formatImageUrl(
                                        getProductImage(product)
                                    );
                                    const price = product.price || 0;
                                    const discount = product.discount || 0;
                                    const quantity = item.quantity || 1;
                                    const finalPrice =
                                        getCartItemUnitPrice(item) * quantity;

                                    return (
                                        <div
                                            key={item._id}
                                            className="flex gap-3.5 items-center mb-3 p-3 bg-background/60 border border-border/70 rounded-xl shadow-2xs"
                                        >
                                            <div className="sm:w-16 sm:h-16 w-12 h-12 flex-shrink-0 rounded-xl overflow-hidden border border-border/80">
                                                <img
                                                    src={image}
                                                    alt={name}
                                                    className="w-full h-full object-cover"
                                                    onError={(e) => {
                                                        if (
                                                            e.target.src !==
                                                            '/placeholder-image.jpg'
                                                        ) {
                                                            e.target.src =
                                                                '/placeholder-image.jpg';
                                                        }
                                                    }}
                                                    loading="lazy"
                                                />
                                            </div>
                                            <div className="flex-1 flex flex-col sm:gap-0 gap-1">
                                                <p className="font-medium sm:text-base text-xs">
                                                    {name}
                                                </p>
                                                <p className="sm:text-sm text-xs">
                                                    {t('checkoutExt.itemQtyLabel')}
                                                    : {quantity}
                                                </p>
                                                <p className="sm:text-sm text-xs flex items-center gap-2 text-foreground">
                                                    {t('checkoutExt.itemPriceLabel')}
                                                    :{' '}
                                                    {DisplayPriceInVND(
                                                        finalPrice
                                                    )}
                                                    {discount > 0 && (
                                                        <span className="line-through text-muted-foreground">
                                                            {DisplayPriceInVND(
                                                                price * quantity
                                                            )}
                                                        </span>
                                                    )}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                        <div className="flex flex-col sm:gap-2 gap-3 sm:text-base text-xs">
                            <h3 className="font-bold text-primary">
                                {t('checkoutExt.billDetailsTitle')}
                            </h3>
                            <div className="px-2 sm:px-4 flex flex-col gap-2">
                                <div className="flex gap-4 justify-between">
                                    <p className="text-muted-foreground">
                                        {t('checkoutExt.itemsSubtotal')}
                                    </p>
                                    <p className="flex sm:flex-row flex-col items-center sm:gap-2 gap-[1px]">
                                        {hasDiscount > 0 && (
                                            <span className="line-through text-muted-foreground">
                                                {DisplayPriceInVND(
                                                    filteredNotDiscountTotalPrice
                                                )}
                                            </span>
                                        )}
                                        <span className="text-primary font-bold">
                                            {DisplayPriceInVND(
                                                filteredTotalPrice
                                            )}
                                        </span>
                                    </p>
                                </div>
                                <div className="flex gap-4 justify-between">
                                    <p className="text-muted-foreground">
                                        {t('checkoutExt.itemQtyLabel')}
                                    </p>
                                    <p className="flex items-center gap-2 font-medium">
                                        {t('checkoutExt.itemsCount', {
                                            count: filteredTotalQty,
                                        })}
                                    </p>
                                </div>
                            </div>
                            <div>
                                {/* Voucher Section */}
                                <div className="border-t border-border/70 pt-4 mt-2 flex flex-col gap-2">
                                    {/* Voucher Code Input */}
                                    <div className="">
                                        <div className="flex gap-2 py-1">
                                            <div className="flex-1 relative">
                                                <Input
                                                    type="text"
                                                    placeholder={t('checkout.voucherPlaceholder')}
                                                    className="h-10 bg-background border-border"
                                                    spellCheck={false}
                                                    value={voucherCode}
                                                    onChange={(e) =>
                                                        setVoucherCode(
                                                            e.target.value
                                                        )
                                                    }
                                                />
                                                {voucherCode && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setVoucherCode('');
                                                            setVoucherError('');
                                                        }}
                                                        aria-label={t('common.close')}
                                                        className="absolute right-2 top-1/2 transform -translate-y-1/2 text-red-600 hover:opacity-80"
                                                    >
                                                        <svg
                                                            className="w-4 h-4"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            viewBox="0 0 24 24"
                                                        >
                                                            <path
                                                                strokeLinecap="round"
                                                                strokeLinejoin="round"
                                                                strokeWidth={2}
                                                                d="M6 18L18 6M6 6l12 12"
                                                            />
                                                        </svg>
                                                    </button>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleApplyVoucher}
                                                className="px-4 h-10 bg-primary text-primary-foreground sm:text-sm text-xs font-semibold rounded-xl hover:bg-primary/90
                                            focus:outline-none focus:ring-2 focus:ring-primary/30 whitespace-nowrap shadow-xs transition-colors"
                                            >
                                                {t('checkout.applyVoucher')}
                                            </button>
                                        </div>
                                        {voucherError && (
                                            <p className="text-red-400 text-xs font-semibold px-[2px] pt-2">
                                                {voucherError}
                                            </p>
                                        )}
                                    </div>

                                    {/* Regular Voucher */}
                                    {selectedVouchers.regular && (
                                        <div className="mb-2 p-3.5 rounded-xl border bg-primary/5 border-primary/30 sm:text-sm text-xs">
                                            <div className="flex justify-between items-start gap-2">
                                                <div className="flex-1">
                                                    <div className="flex items-center gap-2">
                                                        <p className="font-bold text-primary">
                                                            {
                                                                selectedVouchers
                                                                    .regular
                                                                    .code
                                                            }
                                                        </p>
                                                    </div>
                                                    <p className="mt-0.5 font-medium text-foreground">
                                                        {localize(
                                                            selectedVouchers.regular,
                                                            'name'
                                                        ) ||
                                                            t(
                                                                'checkoutExt.defaultVoucherName'
                                                            )}
                                                    </p>
                                                    <div className="mt-1.5">
                                                        <div className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                                                            <svg
                                                                className="mr-1.5 h-3 w-3 mb-[2px]"
                                                                fill="none"
                                                                stroke="currentColor"
                                                                viewBox="0 0 24 24"
                                                                xmlns="http://www.w3.org/2000/svg"
                                                            >
                                                                <path
                                                                    strokeLinecap="round"
                                                                    strokeLinejoin="round"
                                                                    strokeWidth={
                                                                        2
                                                                    }
                                                                    d="M5 13l4 4L19 7"
                                                                />
                                                            </svg>
                                                            {selectedVouchers.regular.discountType === 'percentage'
                                                                ? t(
                                                                      'checkoutExt.discountPercent',
                                                                      {
                                                                          value:
                                                                              selectedVouchers
                                                                                  .regular
                                                                                  .discount !==
                                                                                  undefined &&
                                                                              selectedVouchers
                                                                                  .regular
                                                                                  .discount !==
                                                                                  null
                                                                                  ? selectedVouchers
                                                                                        .regular
                                                                                        .discount
                                                                                  : selectedVouchers
                                                                                        .regular
                                                                                        .discountValue,
                                                                      }
                                                                  )
                                                                : t(
                                                                      'checkoutExt.discountFixed',
                                                                      {
                                                                          amount: DisplayPriceInVND(
                                                                              selectedVouchers
                                                                                  .regular
                                                                                  .discount !==
                                                                                  undefined &&
                                                                                  selectedVouchers
                                                                                      .regular
                                                                                      .discount !==
                                                                                      null
                                                                                  ? selectedVouchers
                                                                                        .regular
                                                                                        .discount
                                                                                  : selectedVouchers
                                                                                        .regular
                                                                                        .discountValue ||
                                                                                        0
                                                                          ),
                                                                      }
                                                                  )}
                                                            {selectedVouchers
                                                                .regular
                                                                .maxDiscount >
                                                                0 &&
                                                                t(
                                                                    'checkoutExt.maxDiscountParen',
                                                                    {
                                                                        amount: DisplayPriceInVND(
                                                                            selectedVouchers
                                                                                .regular
                                                                                .maxDiscount
                                                                        ),
                                                                    }
                                                                )}
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        removeVoucher('regular')
                                                    }
                                                    title={t('checkout.removeVoucher')}
                                                    aria-label={t('checkout.removeVoucher')}
                                                    className="text-destructive hover:opacity-80 transition-opacity"
                                                >
                                                    <svg
                                                        xmlns="http://www.w3.org/2000/svg"
                                                        className="sm:h-5 sm:w-5 h-[14px] w-[14px]"
                                                        fill="none"
                                                        viewBox="0 0 24 24"
                                                        stroke="currentColor"
                                                    >
                                                        <path
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                            strokeWidth={2}
                                                            d="M6 18L18 6M6 6l12 12"
                                                        />
                                                    </svg>
                                                </button>
                                            </div>
                                        </div>
                                    )}

                                    {/* Show voucher selection button if not both vouchers are selected */}
                                    {!selectedVouchers.regular ? (
                                        <div
                                            className="flex items-center justify-between gap-2 cursor-pointer"
                                            onClick={() =>
                                                setShowVouchers(!showVouchers)
                                            }
                                        >
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm py-3.5 min-w-0">
                                                <svg
                                                    xmlns="http://www.w3.org/2000/svg"
                                                    className="h-5 w-5 text-green-600 shrink-0"
                                                    fill="none"
                                                    viewBox="0 0 24 24"
                                                    stroke="currentColor"
                                                >
                                                    <path
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        strokeWidth={2}
                                                        d="M15 5v2m0 4v2m0 4v2m5-11h2m0 4h-2m0 4h-2m-6 2a1 1 0 11-2 0 1 1 0 012 0zM7 7a1 1 0 11-2 0 1 1 0 012 0z"
                                                    />
                                                </svg>
                                                <p className="flex items-center gap-1 sm:text-sm text-xs font-semibold">
                                                    {t('checkout.viewVouchers')}
                                                </p>
                                                {availableVouchers.active
                                                    ?.length > 0 && (
                                                    <span className="sm:text-xs text-[10px] bg-green-100 text-green-800 px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 font-semibold">
                                                        {t(
                                                            'checkoutExt.activeCountBadge',
                                                            {
                                                                count: availableVouchers
                                                                    .active
                                                                    .length,
                                                            }
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                            <div
                                                className={`transition-transform ${
                                                    showVouchers
                                                        ? 'rotate-180'
                                                        : ''
                                                }`}
                                            >
                                                <svg
                                                    xmlns="http://www.w3.org/2000/svg"
                                                    className="h-4 w-4 text-secondary-200 mb-1"
                                                    fill="none"
                                                    viewBox="0 0 24 24"
                                                    stroke="currentColor"
                                                >
                                                    <path
                                                        strokeLinecap="round"
                                                        strokeLinejoin="round"
                                                        strokeWidth={2}
                                                        d="M19 9l-7 7-7-7"
                                                    />
                                                </svg>
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                                {showVouchers && (
                                    <div className="space-y-4 max-h-96 overflow-y-auto sm:p-2 text-foreground">
                                        {loadingVouchers ? (
                                            <div className="flex justify-center py-4">
                                                <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-green-500"></div>
                                            </div>
                                        ) : (
                                            <div className="space-y-6 sm:text-sm text-xs">
                                                {/* Active Vouchers */}
                                                {availableVouchers.active
                                                    ?.length > 0 && (
                                                    <div>
                                                        <p className="font-semibold text-primary mb-2 text-sm">
                                                            {t(
                                                                'checkoutExt.activeVouchersHeading',
                                                                {
                                                                    count: availableVouchers
                                                                        .active
                                                                        .length,
                                                                }
                                                            )}
                                                        </p>

                                                        <div className="flex flex-col gap-4">
                                                            {/* Regular Vouchers */}
                                                            {availableVouchers
                                                                .active.length >
                                                                0 && (
                                                                <div>
                                                                    <p className="font-semibold text-foreground mb-2">
                                                                        {t(
                                                                            'checkoutExt.discountVouchersHeading',
                                                                            {
                                                                                count: availableVouchers
                                                                                    .active
                                                                                    .length,
                                                                            }
                                                                        )}
                                                                    </p>
                                                                    <div className="space-y-2 pl-2.5 border-l-2 border-primary/50">
                                                                        {availableVouchers.active.map(
                                                                            (
                                                                                voucher
                                                                            ) => (
                                                                                <div
                                                                                    key={
                                                                                        voucher.id
                                                                                    }
                                                                                    className={`p-3 border rounded-xl cursor-pointer bg-card transition-colors ${
                                                                                        selectedVouchers
                                                                                            .regular
                                                                                            ?.id ===
                                                                                        voucher.id
                                                                                            ? 'border-primary bg-primary/10'
                                                                                            : voucher.isFirstTimeCustomer
                                                                                            ? 'border-blue-500/50 bg-blue-500/5 hover:border-blue-500 shadow-xs'
                                                                                            : 'border-border/80 hover:border-primary/50'
                                                                                    }`}
                                                                                    onClick={() =>
                                                                                        handleSelectVoucher(
                                                                                            voucher
                                                                                        )
                                                                                    }
                                                                                    title={localize(
                                                                                        voucher,
                                                                                        'description'
                                                                                    )}
                                                                                >
                                                                                    <div className="flex justify-between items-start gap-2 sm:text-sm text-xs">
                                                                                        <div className="space-y-0.5">
                                                                                            <div className="font-bold text-primary">
                                                                                                {
                                                                                                    voucher.code
                                                                                                }
                                                                                            </div>
                                                                                            <p className="">
                                                                                                {localize(
                                                                                                    voucher,
                                                                                                    'name'
                                                                                                )}
                                                                                                {voucher.isFirstTimeCustomer && (
                                                                                                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gradient-to-r from-blue-500 to-blue-600 text-white shadow-sm animate-pulse">
                                                                                                        {t(
                                                                                                            'checkoutExt.firstTimeCustomerBadge'
                                                                                                        )}
                                                                                                    </span>
                                                                                                )}
                                                                                            </p>
                                                                                            <div className="text-xs text-muted-foreground space-y-0.5">
                                                                                                <div className="flex gap-1">
                                                                                                    <span>
                                                                                                        {t(
                                                                                                            'checkoutExt.minOrderLabel'
                                                                                                        )}
                                                                                                    </span>
                                                                                                    <span className="font-semibold text-foreground">
                                                                                                        {DisplayPriceInVND(
                                                                                                            voucher.minOrder ||
                                                                                                                voucher.minOrderValue ||
                                                                                                                0
                                                                                                        )}
                                                                                                    </span>
                                                                                                </div>
                                                                                                <div className="flex items-center gap-1">
                                                                                                    <span>
                                                                                                        {t(
                                                                                                            'checkoutExt.expiryLabel',
                                                                                                            {
                                                                                                                date: voucher.expiryDate,
                                                                                                            }
                                                                                                        )}
                                                                                                    </span>
                                                                                                </div>
                                                                                            </div>
                                                                                        </div>
                                                                                        <div className="text-right sm:text-sm text-xs shrink-0">
                                                                                            <span className="text-primary font-bold">
                                                                                                {voucher.discountType ===
                                                                                                'percentage'
                                                                                                    ? t(
                                                                                                          'checkoutExt.discountPercent',
                                                                                                          {
                                                                                                              value: voucher.discount,
                                                                                                          }
                                                                                                      )
                                                                                                    : t(
                                                                                                          'checkoutExt.discountFixed',
                                                                                                          {
                                                                                                              amount: DisplayPriceInVND(
                                                                                                                  voucher.discount
                                                                                                              ),
                                                                                                          }
                                                                                                      )}
                                                                                            </span>
                                                                                            {voucher.maxDiscount && (
                                                                                                <p className="text-muted-foreground text-[11px] font-medium">
                                                                                                    {t(
                                                                                                        'checkoutExt.maxDiscountLabel',
                                                                                                        {
                                                                                                            amount: DisplayPriceInVND(
                                                                                                                voucher.maxDiscount
                                                                                                            ),
                                                                                                        }
                                                                                                    )}
                                                                                                </p>
                                                                                            )}
                                                                                        </div>
                                                                                    </div>
                                                                                </div>
                                                                            )
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}

                                                {/* Upcoming Vouchers */}
                                                <div className="sm:text-sm text-xs">
                                                    {(availableVouchers?.upcoming
                                                        ?.length || 0) > 0 && (
                                                        <p className="font-bold text-secondary-200 mt-6 mb-2">
                                                            {t(
                                                                'checkoutExt.upcomingVouchersHeading',
                                                                {
                                                                    count: availableVouchers
                                                                        .upcoming
                                                                        .length,
                                                                }
                                                            )}
                                                        </p>
                                                    )}
                                                    <div className="flex flex-col gap-4">
                                                        {(availableVouchers?.upcoming || []).filter(
                                                            (v) =>
                                                                v.isUpcoming &&
                                                                v.isFreeShipping
                                                        ).length > 0 && (
                                                            <div>
                                                                <p className="font-semibold text-sky-700 dark:text-sky-400 mb-2">
                                                                    {t(
                                                                        'checkoutExt.freeShipVouchersHeading',
                                                                        {
                                                                            count: availableVouchers.upcoming.filter(
                                                                                (
                                                                                    v
                                                                                ) =>
                                                                                    v.isUpcoming &&
                                                                                    v.isFreeShipping
                                                                            )
                                                                                .length,
                                                                        }
                                                                    )}
                                                                </p>
                                                                <div className="space-y-2 pl-2.5 border-l-2 border-sky-400">
                                                                    {availableVouchers.upcoming
                                                                        .filter(
                                                                            (
                                                                                voucher
                                                                            ) =>
                                                                                voucher.isUpcoming &&
                                                                                voucher.isFreeShipping
                                                                        )
                                                                        .map(
                                                                            (
                                                                                voucher
                                                                            ) => (
                                                                                <div
                                                                                    key={voucher.id}
                                                                                    title={localize(
                                                                                        voucher,
                                                                                        'description'
                                                                                    )}
                                                                                    className="p-3 border border-sky-400/50 rounded-xl bg-card/80 opacity-80 cursor-not-allowed"
                                                                                >
                                                                                    <div className="sm:text-sm text-xs space-y-1">
                                                                                        <div className="flex items-center justify-between gap-2">
                                                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                                                <span className="font-bold text-sky-700 dark:text-sky-400">
                                                                                                    {voucher.code}
                                                                                                </span>
                                                                                                <span className="text-[10px] font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded-full">
                                                                                                    {t(
                                                                                                        'checkoutExt.upcomingBadge'
                                                                                                    )}
                                                                                                </span>
                                                                                            </div>
                                                                                            <span className="font-semibold text-sky-700 dark:text-sky-400 text-xs">
                                                                                                {t(
                                                                                                    'checkoutExt.freeShippingLabel'
                                                                                                )}
                                                                                            </span>
                                                                                        </div>
                                                                                        <p className="font-medium text-foreground">
                                                                                            {localize(
                                                                                                voucher,
                                                                                                'name'
                                                                                            )}
                                                                                        </p>
                                                                                        <div className="text-xs text-muted-foreground space-y-0.5">
                                                                                            <div className="flex gap-1">
                                                                                                <span>
                                                                                                    {t(
                                                                                                        'checkoutExt.minOrderLabel'
                                                                                                    )}
                                                                                                </span>
                                                                                                <span className="text-foreground font-semibold">
                                                                                                    {DisplayPriceInVND(
                                                                                                        voucher.minOrder ||
                                                                                                            voucher.minOrderValue ||
                                                                                                            0
                                                                                                    )}
                                                                                                </span>
                                                                                            </div>
                                                                                            <div className="flex items-center gap-1">
                                                                                                <span>
                                                                                                    {t(
                                                                                                        'checkoutExt.startsFromLabel',
                                                                                                        {
                                                                                                            date: voucher.startDate,
                                                                                                        }
                                                                                                    )}
                                                                                                </span>
                                                                                            </div>
                                                                                        </div>
                                                                                    </div>
                                                                                </div>
                                                                            )
                                                                        )}
                                                                </div>
                                                            </div>
                                                        )}
                                                        {availableVouchers.upcoming.filter(
                                                            (v) =>
                                                                v.isUpcoming &&
                                                                !v.isFreeShipping
                                                        ).length > 0 && (
                                                            <div className="">
                                                                <p className="font-semibold text-foreground mb-2">
                                                                    {t(
                                                                        'checkoutExt.discountVouchersHeading',
                                                                        {
                                                                            count: availableVouchers.upcoming.filter(
                                                                                (
                                                                                    v
                                                                                ) =>
                                                                                    v.isUpcoming &&
                                                                                    !v.isFreeShipping
                                                                            )
                                                                                .length,
                                                                        }
                                                                    )}
                                                                </p>
                                                                <div className="space-y-2 pl-2.5 border-l-2 border-primary/50">
                                                                    {availableVouchers.upcoming
                                                                        .filter(
                                                                            (
                                                                                voucher
                                                                            ) =>
                                                                                voucher.isUpcoming &&
                                                                                !voucher.isFreeShipping
                                                                        )
                                                                        .map(
                                                                            (
                                                                                voucher
                                                                            ) => (
                                                                                <div
                                                                                    key={voucher.id}
                                                                                    title={localize(
                                                                                        voucher,
                                                                                        'description'
                                                                                    )}
                                                                                    className="p-3 border border-border/80 rounded-xl bg-card/80 opacity-80 cursor-not-allowed"
                                                                                >
                                                                                    <div className="sm:text-sm text-xs space-y-1">
                                                                                        <div className="flex items-start justify-between gap-2">
                                                                                            <div className="flex items-center gap-2 flex-wrap">
                                                                                                <span className="font-bold text-primary">
                                                                                                    {voucher.code}
                                                                                                </span>
                                                                                                <span className="text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5 rounded-full">
                                                                                                    {t(
                                                                                                        'checkoutExt.upcomingBadge'
                                                                                                    )}
                                                                                                </span>
                                                                                            </div>
                                                                                            <div className="text-right shrink-0">
                                                                                                <div className="text-primary font-bold">
                                                                                                    {voucher.discountType === 'percentage'
                                                                                                        ? t(
                                                                                                              'checkoutExt.discountPercent',
                                                                                                              {
                                                                                                                  value: voucher.discount,
                                                                                                              }
                                                                                                          )
                                                                                                        : t(
                                                                                                              'checkoutExt.discountFixed',
                                                                                                              {
                                                                                                                  amount: DisplayPriceInVND(
                                                                                                                      voucher.discount
                                                                                                                  ),
                                                                                                              }
                                                                                                          )}
                                                                                                </div>
                                                                                                {voucher.maxDiscount && (
                                                                                                    <p className="text-muted-foreground text-[11px] font-medium">
                                                                                                        {t(
                                                                                                            'checkoutExt.maxDiscountLabel',
                                                                                                            {
                                                                                                                amount: DisplayPriceInVND(
                                                                                                                    voucher.maxDiscount
                                                                                                                ),
                                                                                                            }
                                                                                                        )}
                                                                                                    </p>
                                                                                                )}
                                                                                            </div>
                                                                                        </div>
                                                                                        <p className="font-medium text-foreground">
                                                                                            {localize(
                                                                                                voucher,
                                                                                                'name'
                                                                                            )}
                                                                                        </p>
                                                                                        <div className="text-xs text-muted-foreground space-y-0.5">
                                                                                            <div className="flex gap-1">
                                                                                                <span>
                                                                                                    {t(
                                                                                                        'checkoutExt.minOrderLabel'
                                                                                                    )}
                                                                                                </span>
                                                                                                <span className="font-semibold text-foreground">
                                                                                                    {DisplayPriceInVND(
                                                                                                        voucher.minOrder ||
                                                                                                            voucher.minOrderValue ||
                                                                                                            0
                                                                                                    )}
                                                                                                </span>
                                                                                            </div>
                                                                                            <div className="flex items-center gap-1">
                                                                                                <span>
                                                                                                    {t(
                                                                                                        'checkoutExt.startsFromLabel',
                                                                                                        {
                                                                                                            date: voucher.startDate,
                                                                                                        }
                                                                                                    )}
                                                                                                </span>
                                                                                            </div>
                                                                                        </div>
                                                                                    </div>
                                                                                </div>
                                                                            )
                                                                        )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* No Vouchers Message */}
                                        {availableVouchers.active?.length ===
                                            0 &&
                                            availableVouchers.upcoming
                                                ?.length === 0 && (
                                                <p className="text-sm  text-center py-4">
                                                    {t('checkout.noVouchers')}
                                                </p>
                                            )}
                                    </div>
                                )}
                                </div>
                            <Divider />
                            <div className="flex justify-between sm:text-sm text-xs">
                                <p>{t('checkout.subtotal')}:</p>
                                <p>{DisplayPriceInVND(filteredTotalPrice)}</p>
                            </div>

                            {selectedVouchers && voucherDiscount > 0 && (
                                <div className="flex justify-between sm:text-sm text-xs">
                                    <p className="">{t('checkout.discount')}:</p>
                                    <p className="text-primary font-semibold">
                                        -{DisplayPriceInVND(voucherDiscount)}
                                    </p>
                                </div>
                            )}

                            
                            <div
                                className="font-semibold flex items-center justify-between gap-4 border-t border-border pt-3
                            mt-2 text-foreground"
                            >
                                <p className="font-bold sm:text-base text-sm">{t('checkout.totalPay')}:</p>
                                <p className="text-primary font-bold sm:text-xl text-lg">
                                    {DisplayPriceInVND(finalTotal)}
                                </p>
                            </div>
                        </div>

                        <div className="w-full flex flex-col gap-3 sm:text-sm text-xs mb-3">
                            

                            {/* Best Voucher Suggestion */}
                            {showBestVoucherSuggestion && bestVoucher && (
                                <BestVoucherSuggestion
                                    bestVoucher={bestVoucher}
                                    selectedVouchers={selectedVouchers}
                                    setSelectedVouchers={setSelectedVouchers}
                                    onDismiss={() =>
                                        setShowBestVoucherSuggestion(false)
                                    }
                                />
                            )}

                            {/* Nút đặt món chính gửi bếp */}
                            <GlareHover
                                glareColor="#ffffff"
                                glareOpacity={0.3}
                                glareAngle={-30}
                                glareSize={300}
                                transitionDuration={800}
                                playOnce={false}
                            >
                                <Button
                                    className="py-3 px-4 rounded-xl shadow-md font-bold text-white bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 w-full text-sm sm:text-base transition-all duration-200"
                                    onClick={handlePlaceOrderToKitchen}
                                    disabled={loading || filteredItems.length === 0}
                                >
                                    {loading ? (
                                        <Loading />
                                    ) : (
                                        `🍽️ ${t('checkout.placeOrder')}`
                                    )}
                                </Button>
                            </GlareHover>

                            <p className="text-center text-xs text-muted-foreground px-2">
                                ✨{' '}
                                <span className="font-semibold text-foreground">
                                    {t('checkoutExt.payLaterLead')}
                                </span>{' '}
                                {t('checkoutExt.payLaterDesc')}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
            {showConfirmModal.show &&
                createPortal(
                    <div
                        data-modal="true"
                    onClick={(e) => {
                        if (e.target === e.currentTarget && !loading) {
                            setShowConfirmModal({ show: false, type: '' });
                        }
                    }}
                    className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 sm:p-6"
                >
                    <div className="relative max-w-md w-full my-auto">
                        <button
                            type="button"
                            disabled={loading}
                            onClick={() =>
                                setShowConfirmModal({ show: false, type: '' })
                            }
                            title={t('common.close')}
                            aria-label={t('common.close')}
                            className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                                rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                                flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer disabled:opacity-50"
                        >
                            ✕
                        </button>
                        <div className="p-6 rounded-2xl shadow-2xl w-full bg-card border border-border">
                        <h3 className="sm:text-lg text-base font-bold mb-4 text-primary">
                            {showConfirmModal.type === 'kitchen'
                                ? isOrderingMore
                                    ? t('checkoutExt.confirmAddMoreTitle')
                                    : t('checkoutExt.confirmKitchenTitle')
                                : t('checkoutExt.confirmOrderTitle')}
                        </h3>
                        <p className=" mb-6 text-sm">
                            {showConfirmModal.type === 'kitchen'
                                ? t('checkoutExt.confirmKitchenDesc', {
                                      count: filteredItems.length,
                                      table: tableNumber,
                                  })
                                : t('checkoutExt.confirmOnlineDesc')}
                        </p>
                        <div className="flex justify-end gap-4 text-sm">
                            <div>
                                <GlareHover
                                    background="transparent"
                                    glareOpacity={0.3}
                                    glareAngle={-30}
                                    glareSize={300}
                                    transitionDuration={800}
                                    playOnce={false}
                                    className="flex-1"
                                >
                                    <Button
                                        className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold px-4 py-2 rounded-xl"
                                        onClick={
                                            showConfirmModal.type === 'kitchen'
                                                ? executePlaceOrderToKitchen
                                                : executeOnlinePayment
                                        }
                                        disabled={loading}
                                    >
                                        {loading ? (
                                            <Loading />
                                        ) : showConfirmModal.type === 'kitchen' ? (
                                            isOrderingMore
                                                ? t('checkoutExt.confirmAddMoreBtn')
                                                : t('checkoutExt.confirmKitchenBtn')
                                        ) : (
                                            t('checkoutExt.confirmOrderBtn')
                                        )}
                                    </Button>
                                </GlareHover>
                            </div>

                            <div>
                                <GlareHover
                                    background="transparent"
                                    borderColor="rgba(239, 68, 68, 0.4)"
                                    glareOpacity={0.3}
                                    glareAngle={-30}
                                    glareSize={300}
                                    transitionDuration={800}
                                    playOnce={false}
                                    className="flex-1"
                                >
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="border-0 bg-red-50/80 dark:bg-red-500/10 hover:bg-red-100 dark:hover:bg-red-500/20 text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 font-medium px-5 py-2 transition-all duration-200 cursor-pointer"
                                        onClick={() =>
                                            setShowConfirmModal({
                                                show: false,
                                                type: '',
                                            })
                                        }
                                        disabled={loading}
                                    >
                                        {t('common.cancel')}
                                    </Button>
                                </GlareHover>
                            </div>
                        </div>
                        </div>
                    </div>
                </div>,
                    document.body
                )}
        </section>
    );
};

export default CheckoutPage;
