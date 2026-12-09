import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { vi, enUS } from 'date-fns/locale';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { toast } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { fetchAllOrders } from '../store/orderSlice';
import ViewImage from '../components/ViewImage';
import ThermalReceiptModal from '../components/ThermalReceiptModal';
import { getSocket } from '../utils/socket';
import { useLanguage } from '@/context/LanguageContext';
import { Input } from '@/components/ui/input';
import { DateInput } from '@/components/ui/date-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import {
    Receipt,
    RefreshCw,
    FileSpreadsheet,
    Search,
    FilterX,
    Printer,
    Eye,
    Utensils,
    Wallet,
    CheckCircle2,
    Calendar,
    ArrowUpDown,
    ChevronLeft,
    ChevronRight,
    X,
} from 'lucide-react';

const PAGE_SIZE = 10;

const BillPage = () => {
    const { t, language, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const dateLocale = language === 'en' ? enUS : vi;
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { allOrders: orders = [], loading } = useSelector(
        (state) => state.orders
    );
    const user = useSelector((state) => state.user);

    const canAccessBills = ['MANAGER', 'WAITER', 'CASHIER'].includes(
        user?.role
    );

    const getItemName = useCallback(
        (it) =>
            localize(it, 'name') ||
            localize(it?.product_details, 'name') ||
            it?.name ||
            t('adminBills.defaultDish'),
        [localize, t]
    );

    const getCustomerName = useCallback(
        (customer) => {
            const name = customer?.name || '';
            if (!name || name === 'Khách vãng lai') return t('adminBills.walkInGuest');
            return name;
        },
        [t]
    );

    // Filter, Search, Sort & Pagination states
    const [searchTerm, setSearchTerm] = useState('');
    const [filterParams, setFilterParams] = useState({
        startDate: '',
        endDate: '',
    });
    const [hasDateError, setHasDateError] = useState(false);
    const [sortField, setSortField] = useState('createdAt');
    const [sortOrder, setSortOrder] = useState('desc');
    const [currentPage, setCurrentPage] = useState(1);

    const [imageURL, setImageURL] = useState('');
    const [selectedReceiptOrder, setSelectedReceiptOrder] = useState(null);
    const [openReceiptModal, setOpenReceiptModal] = useState(false);
    const [viewingItemsOrder, setViewingItemsOrder] = useState(null);

    useEffect(() => {
        const loadOrders = async () => {
            const accessToken = localStorage.getItem('accesstoken');
            if (!accessToken || !canAccessBills) {
                navigate('/dashboard/profile');
                return;
            }

            try {
                await dispatch(fetchAllOrders(filterParams)).unwrap();
            } catch (error) {
                if (error?.response?.status !== 401) {
                    toast.error(error || tRef.current('adminBills.toasts.loadError'));
                }
            }
        };

        loadOrders();
    }, [dispatch, canAccessBills, navigate, filterParams]);

    // Realtime Socket updates (staff-only room subscription)
    useEffect(() => {
        if (!canAccessBills || !user?._id) return;

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const registerStaffSocket = () => {
            const token = localStorage.getItem('accesstoken') || '';
            if (token) {
                socket.emit('user:register', { token });
            }
        };

        const handleRealtimeOrderPaid = (data) => {
            dispatch(fetchAllOrders(filterParams));
            toast.success(
                `💰 ${tRef.current('adminBills.toasts.realtimePaid', {
                    code: data?.paymentCode || data?.orderId || '',
                })}`,
                {
                    duration: 6000,
                    icon: '🎉',
                }
            );
        };

        const handleTableOrderUpdated = () => {
            dispatch(fetchAllOrders(filterParams));
        };

        if (socket.connected) registerStaffSocket();
        socket.on('connect', registerStaffSocket);
        socket.on('order:paid', handleRealtimeOrderPaid);
        socket.on('table_order:updated', handleTableOrderUpdated);

        return () => {
            socket.off('connect', registerStaffSocket);
            socket.off('order:paid', handleRealtimeOrderPaid);
            socket.off('table_order:updated', handleTableOrderUpdated);
        };
    }, [canAccessBills, user?._id, dispatch, filterParams]);

    // Group order items sharing the same payment session / order ID
    const groupedOrders = useMemo(() => {
        if (!orders || orders.length === 0) return [];

        const groupsMap = new Map();

        orders.forEach((order) => {
            const isPaid = ['Đã thanh toán', 'paid', 'PAID'].includes(
                order.payment_status
            );
            if (!isPaid || order.status === 'cancelled') return;

            let groupKey = '';
            const paymentId = (order.paymentId || '').trim();

            if (paymentId !== '') {
                groupKey = `PAY_${paymentId}`;
            } else if (order.tableNumber && order.createdAt) {
                const timeMinute = new Date(order.createdAt)
                    .toISOString()
                    .slice(0, 16);
                const userKey = order.userId?._id || order.userId || 'guest';
                groupKey = `TABLE_${order.tableNumber}_${userKey}_${timeMinute}`;
            } else {
                groupKey = `ORDER_${order.orderId || order._id}`;
            }

            if (!groupsMap.has(groupKey)) {
                const displayId =
                    order.orderId ||
                    (paymentId
                        ? `PAY-${paymentId}`
                        : `HD-${String(order._id).slice(-6)}`);

                groupsMap.set(groupKey, {
                    id: groupKey,
                    orderId: displayId,
                    paymentId: paymentId,
                    tableNumber: order.tableNumber || null,
                    customer: {
                        name:
                            order.userId?.name ||
                            order.customerContact?.name ||
                            '',
                        email:
                            order.userId?.email ||
                            order.customerContact?.email ||
                            '',
                        mobile:
                            order.userId?.mobile ||
                            order.customerContact?.phone ||
                            '',
                    },
                    userId: order.userId,
                    payment_status: 'Đã thanh toán',
                    paymentMethod: order.paymentMethod || '',
                    status: order.status || 'completed',
                    createdAt: order.createdAt,
                    paidAt:
                        order.paidAt || order.updatedAt || order.createdAt,
                    updatedAt: order.updatedAt,
                    voucherCode: order.voucherCode || null,
                    voucherDiscount: 0,
                    depositAmount: 0,
                    delivery_address: order.delivery_address || null,
                    customerContact: order.customerContact || null,
                    items: [],
                    rawOrders: [],
                });
            }

            const currentGroup = groupsMap.get(groupKey);
            currentGroup.rawOrders.push(order);
            if (!currentGroup.paymentMethod && order.paymentMethod) {
                currentGroup.paymentMethod = order.paymentMethod;
            }
            if (order.paidAt) currentGroup.paidAt = order.paidAt;
            if (order.updatedAt) currentGroup.updatedAt = order.updatedAt;
            currentGroup.voucherDiscount += Number(order.voucherDiscount) || 0;
            currentGroup.depositAmount += Number(order.depositAmount) || 0;

            const itName = order.product_details?.name || '';
            const itImage = order.product_details?.image?.[0] || '';
            const itQty = order.quantity || 1;
            const itGross =
                Number(order.subTotalAmt) || Number(order.totalAmt) || 0;
            const itNet = Number(order.totalAmt) || 0;
            const itPrice = itQty > 0 ? Math.round(itGross / itQty) : itGross;

            currentGroup.items.push({
                _id: order._id,
                orderId: order.orderId,
                productId: order.productId,
                name: itName,
                product_details: order.product_details || null,
                image: itImage,
                quantity: itQty,
                price: itPrice,
                subTotalAmt: itGross,
                totalAmt: itNet,
                status: order.status,
                addedAt: order.createdAt,
            });
        });

        return Array.from(groupsMap.values()).map((g) => {
            const subTotal = g.items.reduce(
                (sum, item) => sum + (item.subTotalAmt || 0),
                0
            );
            const sumNet = g.items.reduce(
                (sum, item) => sum + (item.totalAmt || 0),
                0
            );
            const totalQty = g.items.reduce(
                (sum, item) => sum + (item.quantity || 0),
                0
            );
            const discount = g.voucherDiscount || 0;
            const deposit = g.depositAmount || 0;
            const finalTotal =
                sumNet === subTotal && (discount > 0 || deposit > 0)
                    ? Math.max(0, subTotal - discount - deposit)
                    : sumNet;

            return {
                ...g,
                subTotal,
                discountAmt: discount,
                depositAmount: deposit,
                totalQty,
                vatAmt: 0,
                totalAmt: finalTotal,
            };
        });
    }, [orders]);

    // Filtered & Sorted bills
    const filteredOrders = useMemo(() => {
        let result = [...groupedOrders];

        if (filterParams.startDate) {
            const startDate = new Date(filterParams.startDate);
            startDate.setHours(0, 0, 0, 0);
            result = result.filter(
                (order) => new Date(order.createdAt) >= startDate
            );
        }

        if (filterParams.endDate) {
            const endDate = new Date(filterParams.endDate);
            endDate.setHours(23, 59, 59, 999);
            result = result.filter(
                (order) => new Date(order.createdAt) <= endDate
            );
        }

        if (searchTerm.trim()) {
            const searchLower = searchTerm.trim().toLowerCase();
            result = result.filter((order) => {
                const searchFields = [
                    order.orderId,
                    order.paymentId,
                    order.tableNumber,
                    `bàn ${order.tableNumber}`,
                    `table ${order.tableNumber}`,
                    order.customer.name,
                    getCustomerName(order.customer),
                    order.customer.email,
                    order.customer.mobile,
                    order.customer.mobile?.replace(/\s+/g, ''),
                ];

                const matchField = searchFields.some((field) =>
                    String(field || '').toLowerCase().includes(searchLower)
                );

                if (matchField) return true;

                return order.items.some((it) =>
                    `${it.name || ''} ${getItemName(it)}`.toLowerCase().includes(searchLower)
                );
            });
        }

        result.sort((a, b) => {
            let valA = a[sortField];
            let valB = b[sortField];

            if (sortField === 'createdAt') {
                valA = valA ? new Date(valA).getTime() : 0;
                valB = valB ? new Date(valB).getTime() : 0;
            } else if (sortField === 'totalAmt') {
                valA = Number(valA) || 0;
                valB = Number(valB) || 0;
            } else {
                valA = String(valA || '').toLowerCase();
                valB = String(valB || '').toLowerCase();
            }

            if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
            if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [groupedOrders, searchTerm, filterParams, sortField, sortOrder, getCustomerName, getItemName]);

    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm, filterParams]);

    const totalPages = Math.max(
        1,
        Math.ceil(filteredOrders.length / PAGE_SIZE)
    );
    const paginatedOrders = useMemo(() => {
        const safePage = Math.min(currentPage, totalPages);
        const startIdx = (safePage - 1) * PAGE_SIZE;
        return filteredOrders.slice(startIdx, startIdx + PAGE_SIZE);
    }, [filteredOrders, currentPage, totalPages]);

    const handleSort = (field) => {
        if (sortField === field) {
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortField(field);
            setSortOrder('desc');
        }
    };

    const handleFilterChange = (e) => {
        const { name, value } = e.target;
        const newParams = {
            ...filterParams,
            [name]: value,
        };

        if (newParams.startDate && newParams.endDate) {
            const startDate = new Date(newParams.startDate);
            const endDate = new Date(newParams.endDate);

            if (startDate > endDate) {
                setHasDateError(true);
                return;
            }
        }

        setHasDateError(false);
        setFilterParams(newParams);
    };

    const resetFilters = () => {
        setFilterParams({
            startDate: '',
            endDate: '',
        });
        setSearchTerm('');
        setHasDateError(false);
    };

    const hasActiveFilters =
        Boolean(searchTerm.trim()) ||
        Boolean(filterParams.startDate) ||
        Boolean(filterParams.endDate);

    // Summary KPI stats
    const { totalRevenue, orderCount, totalDishesCount } = useMemo(() => {
        return filteredOrders.reduce(
            (acc, order) => ({
                totalRevenue: acc.totalRevenue + (order.totalAmt || 0),
                orderCount: acc.orderCount + 1,
                totalDishesCount: acc.totalDishesCount + (order.totalQty || 0),
            }),
            { totalRevenue: 0, orderCount: 0, totalDishesCount: 0 }
        );
    }, [filteredOrders]);

    const handleOpenThermalReceipt = (orderGroup) => {
        setSelectedReceiptOrder({
            ...orderGroup,
            timeIn:
                orderGroup.createdAt || orderGroup.rawOrders?.[0]?.createdAt,
            timeOut:
                orderGroup.paidAt ||
                orderGroup.rawOrders?.[0]?.paidAt ||
                orderGroup.updatedAt ||
                orderGroup.createdAt,
            endedAt:
                orderGroup.paidAt ||
                orderGroup.rawOrders?.[0]?.paidAt ||
                orderGroup.updatedAt ||
                orderGroup.createdAt,
            payment_status: 'Đã thanh toán',
        });
        setOpenReceiptModal(true);
    };

    const exportToExcel = () => {
        if (filteredOrders.length === 0) {
            toast.error(t('adminBills.toasts.exportEmpty'));
            return;
        }

        const data = filteredOrders.map((order, idx) => ({
            [t('adminBills.excel.colNo')]: idx + 1,
            [t('adminBills.excel.colOrderId')]: order.orderId,
            [t('adminBills.excel.colPaymentId')]: order.paymentId || '',
            [t('adminBills.excel.colTable')]: order.tableNumber
                ? t('adminBills.tableLabel', { table: order.tableNumber })
                : t('adminBills.excel.takeaway'),
            [t('adminBills.excel.colCreatedAt')]: format(
                new Date(order.createdAt),
                'dd/MM/yyyy HH:mm',
                { locale: dateLocale }
            ),
            [t('adminBills.excel.colCustomer')]: getCustomerName(order.customer),
            [t('adminBills.excel.colPhone')]: order.customer?.mobile || '',
            [t('adminBills.excel.colItems')]: order.items
                ?.map(
                    (it) =>
                        `${getItemName(it)} (x${it.quantity} - ${DisplayPriceInVND(it.totalAmt)})`
                )
                .join('; '),
            [t('adminBills.excel.colItemCount')]: order.items?.length || 0,
            [t('adminBills.excel.colTotalQty')]: order.totalQty || 0,
            [t('adminBills.excel.colSubtotal')]: order.subTotal,
            [t('adminBills.excel.colDiscount')]: order.discountAmt || 0,
            [t('adminBills.excel.colDeposit')]: order.depositAmount || 0,
            [t('adminBills.excel.colTotal')]: order.totalAmt,
            [t('adminBills.excel.colStatus')]: t('adminBills.paidStatus'),
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, t('adminBills.excel.sheetName'));
        XLSX.writeFile(
            wb,
            `${t('adminBills.excel.filePrefix')}-${new Date().toISOString().split('T')[0]}.xlsx`
        );
        toast.success(t('adminBills.toasts.exportSuccess'));
    };

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3.5 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                        <Receipt className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            {t('adminBills.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            {t('adminBills.subtitle')}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full lg:w-auto shrink-0">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => dispatch(fetchAllOrders(filterParams))}
                        disabled={loading}
                        className="h-10 px-3.5 has-[>svg]:px-3.5 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 rounded-xl cursor-pointer w-full sm:w-auto"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        <span>{t('adminBills.refresh')}</span>
                    </Button>

                    <Button
                        type="button"
                        onClick={exportToExcel}
                        disabled={loading || filteredOrders.length === 0}
                        className="h-10 px-3.5 sm:px-4 has-[>svg]:px-3.5 sm:has-[>svg]:px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 rounded-xl shadow-xs cursor-pointer w-full sm:w-auto whitespace-nowrap disabled:opacity-50"
                    >
                        <FileSpreadsheet className="w-4 h-4" />
                        <span>{t('adminBills.exportExcel')}</span>
                    </Button>
                </div>
            </Card>

            {/* KPI Stat Cards (Desktop / Tablet) */}
            <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-foreground leading-tight">
                            {t('adminBills.kpi.ordersValue', { count: orderCount })}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminBills.kpi.ordersLabel')}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight break-words">
                            {DisplayPriceInVND(totalRevenue)}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminBills.kpi.revenueLabel')}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                        <Utensils className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-amber-600 dark:text-amber-400 leading-tight">
                            {t('adminBills.kpi.dishesValue', { count: totalDishesCount })}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminBills.kpi.dishesLabel')}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                        <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-foreground leading-tight">
                            {filteredOrders.length} / {groupedOrders.length}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {t('adminBills.kpi.filteredLabel')}
                        </div>
                    </div>
                </div>
            </div>

            {/* Search & Date Filter Card */}
            <div className="p-3 sm:p-4 rounded-2xl sm:rounded-xl border border-border/80 bg-card shadow-xs space-y-2.5 sm:space-y-2">
                <div className="flex flex-col lg:flex-row items-stretch lg:items-end gap-2.5 sm:gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                        <label className="hidden sm:block text-xs font-semibold text-muted-foreground">
                            {t('adminBills.searchLabel')}
                        </label>
                        <div className="relative">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4 pointer-events-none" />
                            <Input
                                type="text"
                                aria-label={t('adminBills.searchLabel')}
                                placeholder={t('adminBills.searchPlaceholder')}
                                className="w-full pl-10 pr-8 h-10 text-xs sm:text-sm rounded-xl bg-background"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    aria-label={t('adminBills.clearSearchAria')}
                                    onClick={() => setSearchTerm('')}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 lg:flex items-end gap-2 sm:gap-3">
                        <div className="space-y-1 w-full min-w-0 lg:w-44">
                            <label className="hidden sm:flex text-xs font-semibold text-muted-foreground items-center gap-1">
                                <Calendar size={12} /> {t('adminBills.fromDate')}
                            </label>
                            <DateInput
                                name="startDate"
                                placeholder={t('adminBills.fromDate')}
                                aria-label={t('adminBills.fromDate')}
                                value={filterParams.startDate}
                                onChange={handleFilterChange}
                            />
                        </div>

                        <div className="space-y-1 w-full min-w-0 lg:w-44">
                            <label className="hidden sm:flex text-xs font-semibold text-muted-foreground items-center gap-1">
                                <Calendar size={12} /> {t('adminBills.toDate')}
                            </label>
                            <DateInput
                                name="endDate"
                                placeholder={t('adminBills.toDate')}
                                aria-label={t('adminBills.toDate')}
                                min={filterParams.startDate || undefined}
                                error={hasDateError}
                                value={filterParams.endDate}
                                onChange={handleFilterChange}
                            />
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            disabled={!hasActiveFilters && !hasDateError}
                            onClick={resetFilters}
                            className={`col-span-2 lg:col-span-1 h-9 sm:h-10 px-3.5 has-[>svg]:px-3.5 rounded-xl text-xs sm:text-sm font-medium items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                                hasActiveFilters || hasDateError
                                    ? 'flex'
                                    : 'hidden sm:flex'
                            }`}
                        >
                            <FilterX className="w-4 h-4" />
                            <span>{t('adminBills.resetBtn')}</span>
                        </Button>
                    </div>
                </div>

                {hasDateError && (
                    <p className="text-xs text-destructive font-medium pt-1">
                        {t('adminBills.dateRangeError')}
                    </p>
                )}
            </div>

            {/* Mobile Bill Card List */}
            <div className="md:hidden space-y-3">
                {loading ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-12 text-center text-xs text-muted-foreground">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2.5" />
                        <span>{t('adminBills.loadingList')}</span>
                    </div>
                ) : paginatedOrders.length === 0 ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-12 text-center">
                        <div className="max-w-xs mx-auto flex flex-col items-center gap-2.5">
                            <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                                <Receipt className="w-6 h-6" />
                            </div>
                            <p className="font-semibold text-sm text-foreground">
                                {hasActiveFilters
                                    ? t('adminBills.emptyFilteredTitle')
                                    : t('adminBills.emptyAllTitle')}
                            </p>
                            <p className="text-xs text-muted-foreground leading-relaxed">
                                {hasActiveFilters
                                    ? t('adminBills.emptyFilteredDesc')
                                    : t('adminBills.emptyAllDesc')}
                            </p>
                            {hasActiveFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={resetFilters}
                                    className="mt-1 rounded-xl text-xs cursor-pointer"
                                >
                                    {t('adminBills.resetFiltersBtn')}
                                </Button>
                            )}
                        </div>
                    </div>
                ) : (
                    paginatedOrders.map((order) => {
                        const items = order.items || [];
                        const formattedCode = `#${String(
                            order.orderId || ''
                        ).replace(/^#/, '')}`;
                        const sourceLabel = order.tableNumber
                            ? t('adminBills.tableLabel', { table: order.tableNumber })
                            : t('adminBills.takeawayMobile');
                        const customerLabel = getCustomerName(order.customer);

                        return (
                            <div
                                key={order.id}
                                className="bg-card rounded-2xl border border-border/80 shadow-xs p-4"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span
                                        title={order.orderId}
                                        className="font-mono font-bold text-xs text-primary truncate min-w-0"
                                    >
                                        {formattedCode}
                                    </span>
                                    <span className="shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                                        {t('adminBills.paidStatus')}
                                    </span>
                                </div>

                                <h3 className="mt-1.5 font-bold text-[15px] text-foreground leading-snug">
                                    {sourceLabel} · {customerLabel}
                                </h3>

                                <p className="mt-1 text-xs text-muted-foreground">
                                    {format(
                                        new Date(order.createdAt),
                                        'dd/MM/yyyy HH:mm',
                                        { locale: dateLocale }
                                    )}{' '}
                                    · {t('adminBills.itemsCountShort', { count: items.length })}
                                </p>

                                <div className="border-t border-border/60 pt-2.5 mt-2.5 flex items-center justify-between gap-2">
                                    <div className="font-extrabold text-base text-foreground tabular-nums">
                                        {DisplayPriceInVND(order.totalAmt || 0)}
                                    </div>

                                    <div className="flex items-center gap-2 shrink-0">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                setViewingItemsOrder(order)
                                            }
                                            className="h-8 px-2.5 has-[>svg]:px-2.5 rounded-xl text-xs font-semibold gap-1.5 border-border/80 bg-background hover:bg-muted text-foreground cursor-pointer"
                                        >
                                            <Eye className="w-3.5 h-3.5" />
                                            <span>{t('adminBills.itemsBtn')}</span>
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                                handleOpenThermalReceipt(order)
                                            }
                                            className="h-8 px-2.5 has-[>svg]:px-2.5 rounded-xl text-xs font-semibold gap-1.5 border-border/80 bg-background hover:bg-muted text-foreground cursor-pointer"
                                        >
                                            <Printer className="w-3.5 h-3.5" />
                                            <span>{t('adminBills.printBillShort')}</span>
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Desktop Invoices Table Card */}
            <div className="hidden md:block bg-card rounded-xl border border-border/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[11px] font-bold">
                            <tr>
                                <th className="px-3 xl:px-4 py-3 whitespace-nowrap">
                                    <button
                                        type="button"
                                        onClick={() => handleSort('orderId')}
                                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                    >
                                        {t('adminBills.columns.orderAndTable')}
                                        <ArrowUpDown size={12} />
                                    </button>
                                </th>
                                <th className="px-3 xl:px-4 py-3 whitespace-nowrap">
                                    {t('adminBills.columns.customer')}
                                </th>
                                <th className="px-3 xl:px-4 py-3 whitespace-nowrap">
                                    {t('adminBills.columns.items')}
                                </th>
                                <th className="px-3 xl:px-4 py-3 text-right whitespace-nowrap">
                                    <button
                                        type="button"
                                        onClick={() => handleSort('totalAmt')}
                                        className="inline-flex items-center justify-end gap-1 hover:text-foreground transition-colors cursor-pointer uppercase ml-auto"
                                    >
                                        {t('adminBills.columns.total')}
                                        <ArrowUpDown size={12} />
                                    </button>
                                </th>
                                <th className="px-3 xl:px-4 py-3 text-center whitespace-nowrap">
                                    {t('adminBills.columns.status')}
                                </th>
                                <th className="px-3 xl:px-4 py-3 whitespace-nowrap">
                                    <button
                                        type="button"
                                        onClick={() => handleSort('createdAt')}
                                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                    >
                                        {t('adminBills.columns.time')}
                                        <ArrowUpDown size={12} />
                                    </button>
                                </th>
                                <th className="sticky right-0 bg-muted/95 backdrop-blur-xs px-3 xl:px-4 py-3 text-right whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                                    {t('adminBills.columns.action')}
                                </th>
                            </tr>
                        </thead>

                        <tbody className="divide-y divide-border/60">
                            {loading ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="px-4 py-14 text-center text-muted-foreground"
                                    >
                                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2.5" />
                                        <span>
                                            {t('adminBills.loadingList')}
                                        </span>
                                    </td>
                                </tr>
                            ) : paginatedOrders.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={7}
                                        className="px-4 py-14 text-center"
                                    >
                                        <div className="max-w-sm mx-auto flex flex-col items-center gap-2.5">
                                            <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                                                <Receipt className="w-6 h-6" />
                                            </div>
                                            <p className="font-semibold text-sm sm:text-base text-foreground">
                                                {hasActiveFilters
                                                    ? t('adminBills.emptyFilteredTitle')
                                                    : t('adminBills.emptyAllTitle')}
                                            </p>
                                            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                                                {hasActiveFilters
                                                    ? t('adminBills.emptyFilteredDesc')
                                                    : t('adminBills.emptyAllDesc')}
                                            </p>
                                            {hasActiveFilters && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={resetFilters}
                                                    className="mt-1 rounded-xl text-xs cursor-pointer"
                                                >
                                                    {t('adminBills.resetFiltersBtn')}
                                                </Button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                paginatedOrders.map((order) => {
                                    const items = order.items || [];
                                    const firstItem = items[0];

                                    return (
                                        <tr
                                            key={order.id}
                                            className="hover:bg-muted/30 transition-colors"
                                        >
                                            {/* Order ID & Table */}
                                            <td className="px-3 xl:px-4 py-3 align-middle whitespace-nowrap">
                                                <div className="space-y-1">
                                                    <div
                                                        title={order.orderId}
                                                        className="font-mono font-bold text-xs text-primary max-w-[130px] truncate"
                                                    >
                                                        {order.orderId}
                                                    </div>
                                                    {order.tableNumber ? (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25">
                                                            {t('adminBills.tableBadgeUpper', { table: order.tableNumber })}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium text-muted-foreground bg-muted">
                                                            {t('adminBills.takeawayDesktop')}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Customer */}
                                            <td className="px-3 xl:px-4 py-3 align-middle min-w-[115px] max-w-[155px]">
                                                <div className="space-y-0.5">
                                                    <p className="font-semibold text-foreground text-xs sm:text-sm line-clamp-1">
                                                        {getCustomerName(order.customer)}
                                                    </p>
                                                    {order.customer?.mobile && (
                                                        <p className="text-[11px] text-muted-foreground font-mono">
                                                            {
                                                                order.customer
                                                                    .mobile
                                                            }
                                                        </p>
                                                    )}
                                                    {order.customer?.email && (
                                                        <p
                                                            title={
                                                                order.customer
                                                                    .email
                                                            }
                                                            className="text-[11px] text-muted-foreground max-w-[160px] truncate"
                                                        >
                                                            {
                                                                order.customer
                                                                    .email
                                                            }
                                                        </p>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Dishes List */}
                                            <td className="px-3 xl:px-4 py-3 align-middle min-w-[180px] max-w-[240px]">
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary border border-primary/20 whitespace-nowrap">
                                                            <Utensils
                                                                size={11}
                                                            />
                                                            {t('adminBills.itemsQtyBadge', {
                                                                dishes: items.length,
                                                                qty: order.totalQty,
                                                            })}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setViewingItemsOrder(
                                                                    order
                                                                )
                                                            }
                                                            className="text-[11px] text-primary hover:underline font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                                        >
                                                            <Eye size={12} />{' '}
                                                            {t('adminBills.viewDetails')}
                                                        </button>
                                                    </div>

                                                    <div className="flex items-center gap-2.5 bg-muted/30 p-2 rounded-xl border border-border/50">
                                                        <img
                                                            src={
                                                                firstItem?.image ||
                                                                '/placeholder.jpg'
                                                            }
                                                            alt=""
                                                            className="w-10 h-10 border border-border object-cover rounded-lg cursor-pointer hover:scale-105 transition-transform shrink-0"
                                                            onClick={() =>
                                                                firstItem?.image &&
                                                                setImageURL(
                                                                    firstItem.image
                                                                )
                                                            }
                                                            onError={(e) => {
                                                                e.target.onerror =
                                                                    null;
                                                                e.target.src =
                                                                    '/placeholder.jpg';
                                                            }}
                                                        />
                                                        <div className="min-w-0 flex-1">
                                                            <div
                                                                className="text-xs font-medium text-foreground truncate"
                                                                title={getItemName(firstItem)}
                                                            >
                                                                {getItemName(firstItem)}{' '}
                                                                <span className="text-rose-500 font-bold">
                                                                    x
                                                                    {
                                                                        firstItem?.quantity
                                                                    }
                                                                </span>
                                                            </div>
                                                            {items.length >
                                                                1 && (
                                                                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                                                    +{' '}
                                                                    {items
                                                                        .slice(
                                                                            1
                                                                        )
                                                                        .map(
                                                                            (
                                                                                it
                                                                            ) =>
                                                                                `${getItemName(it)} (x${it.quantity})`
                                                                        )
                                                                        .join(
                                                                            ', '
                                                                        )}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Total Amount */}
                                            <td className="px-3 xl:px-4 py-3 align-middle text-right whitespace-nowrap">
                                                <div className="space-y-0.5">
                                                    <div className="font-bold text-sm text-orange-600 dark:text-orange-400">
                                                        {DisplayPriceInVND(
                                                            order.totalAmt || 0
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {t('adminBills.subtotalPrefix')}{' '}
                                                        {DisplayPriceInVND(
                                                            order.subTotal || 0
                                                        )}
                                                    </div>
                                                    {order.discountAmt > 0 && (
                                                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                                            {t('adminBills.discountPrefix')} -
                                                            {DisplayPriceInVND(
                                                                order.discountAmt
                                                            )}
                                                        </div>
                                                    )}
                                                    {order.depositAmount >
                                                        0 && (
                                                        <div className="text-[11px] text-sky-600 dark:text-sky-400 font-medium">
                                                            {t('adminBills.depositPrefix')} -
                                                            {DisplayPriceInVND(
                                                                order.depositAmount
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Status */}
                                            <td className="px-3 xl:px-4 py-3 align-middle text-center whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                                    <CheckCircle2 size={12} />
                                                    {t('adminBills.paidStatus')}
                                                </span>
                                            </td>

                                            {/* Date & Time */}
                                            <td className="px-3 xl:px-4 py-3 align-middle whitespace-nowrap text-xs">
                                                <div className="font-medium text-foreground">
                                                    {format(
                                                        new Date(
                                                            order.createdAt
                                                        ),
                                                        'dd/MM/yyyy',
                                                        { locale: dateLocale }
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {format(
                                                        new Date(
                                                            order.createdAt
                                                        ),
                                                        'HH:mm:ss',
                                                        { locale: dateLocale }
                                                    )}
                                                </div>
                                            </td>

                                            {/* Actions */}
                                            <td className="sticky right-0 bg-card px-3 xl:px-4 py-3 align-middle text-right whitespace-nowrap shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() =>
                                                        handleOpenThermalReceipt(
                                                            order
                                                        )
                                                    }
                                                    title={t('adminBills.printBillTooltip')}
                                                    className="h-8 px-3 rounded-lg border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                                                >
                                                    <Printer size={14} />
                                                    <span>{t('adminBills.printBillK80')}</span>
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Pagination Footer (Shared Mobile & Desktop) */}
            {!loading && filteredOrders.length > PAGE_SIZE && (
                <div className="px-4 sm:px-5 py-3 bg-card rounded-2xl md:rounded-xl border border-border/80 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 text-xs text-muted-foreground">
                    <span>
                        {t('adminBills.pagination.showingPrefix')}{' '}
                        <strong className="text-foreground">
                            {(currentPage - 1) * PAGE_SIZE + 1}–
                            {Math.min(
                                currentPage * PAGE_SIZE,
                                filteredOrders.length
                            )}
                        </strong>{' '}
                        {t('adminBills.pagination.ofTotal')}{' '}
                        <strong className="text-foreground">
                            {filteredOrders.length}
                        </strong>{' '}
                        {t('adminBills.pagination.billsSuffix')}
                    </span>

                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={currentPage <= 1}
                            onClick={() =>
                                setCurrentPage((p) => Math.max(1, p - 1))
                            }
                            className="h-8 px-2.5 has-[>svg]:px-2.5 rounded-lg text-xs cursor-pointer"
                        >
                            <ChevronLeft size={14} />
                            <span>{t('adminBills.pagination.prev')}</span>
                        </Button>
                        <span className="px-2.5 font-semibold text-foreground">
                            {t('adminBills.pagination.pageOf', {
                                current: currentPage,
                                total: totalPages,
                            })}
                        </span>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={currentPage >= totalPages}
                            onClick={() =>
                                setCurrentPage((p) =>
                                    Math.min(totalPages, p + 1)
                                )
                            }
                            className="h-8 px-2.5 has-[>svg]:px-2.5 rounded-lg text-xs cursor-pointer"
                        >
                            <span>{t('adminBills.pagination.next')}</span>
                            <ChevronRight size={14} />
                        </Button>
                    </div>
                </div>
            )}

            {/* Thermal Receipt K80 Modal */}
            <ThermalReceiptModal
                open={openReceiptModal}
                onClose={() => {
                    setOpenReceiptModal(false);
                    setSelectedReceiptOrder(null);
                }}
                order={selectedReceiptOrder}
                cashierName={user?.name || t('staffPos.receipt.defaultCashier')}
                onPaymentSuccess={() => dispatch(fetchAllOrders(filterParams))}
            />

            {/* Quick View All Items Modal */}
            {viewingItemsOrder && (
                <Dialog
                    open={Boolean(viewingItemsOrder)}
                    onOpenChange={() => setViewingItemsOrder(null)}
                >
                    <DialogContent className="max-w-md p-5 rounded-2xl">
                        <DialogHeader>
                            <DialogTitle className="text-base font-bold flex items-center gap-2">
                                <Utensils className="w-4 h-4 text-primary" />
                                {t('adminBills.itemsModal.title', {
                                    orderId: viewingItemsOrder.orderId,
                                })}
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                {viewingItemsOrder.tableNumber
                                    ? t('adminBills.itemsModal.servingTable', {
                                          table: viewingItemsOrder.tableNumber,
                                      })
                                    : t('adminBills.takeawayDesktop')}{' '}
                                •{' '}
                                {t('adminBills.itemsQtyBadge', {
                                    dishes: viewingItemsOrder.items?.length || 0,
                                    qty: viewingItemsOrder.totalQty || 0,
                                })}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="divide-y divide-border max-h-[55vh] overflow-y-auto py-1 pr-1 scrollbarCustom">
                            {viewingItemsOrder.items?.map((it, idx) => (
                                <div
                                    key={idx}
                                    className="flex items-center gap-3 py-2.5"
                                >
                                    <img
                                        src={it.image || '/placeholder.jpg'}
                                        alt={getItemName(it)}
                                        className="w-12 h-12 object-cover rounded-xl border border-border shrink-0"
                                        onError={(e) => {
                                            e.target.onerror = null;
                                            e.target.src = '/placeholder.jpg';
                                        }}
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="font-semibold text-xs sm:text-sm text-foreground line-clamp-1">
                                            {getItemName(it)}
                                        </div>
                                        <div className="text-[11px] text-muted-foreground mt-0.5">
                                            {t('adminBills.itemsModal.unitPrice')}{' '}
                                            {DisplayPriceInVND(it.price)} •{' '}
                                            {t('adminBills.itemsModal.qtyLabel')}{' '}
                                            <strong className="text-rose-500 font-bold">
                                                x{it.quantity}
                                            </strong>
                                        </div>
                                    </div>
                                    <div className="text-right font-bold text-xs sm:text-sm text-primary shrink-0">
                                        {DisplayPriceInVND(it.totalAmt)}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="pt-3 border-t border-border space-y-1.5 text-xs">
                            <div className="flex justify-between text-muted-foreground">
                                <span>{t('adminBills.itemsModal.subtotalLabel')}</span>
                                <span>
                                    {DisplayPriceInVND(
                                        viewingItemsOrder.subTotal
                                    )}
                                </span>
                            </div>
                            {viewingItemsOrder.discountAmt > 0 && (
                                <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                                    <span>{t('adminBills.itemsModal.discountLabel')}</span>
                                    <span>
                                        -
                                        {DisplayPriceInVND(
                                            viewingItemsOrder.discountAmt
                                        )}
                                    </span>
                                </div>
                            )}
                            {viewingItemsOrder.depositAmount > 0 && (
                                <div className="flex justify-between text-sky-600 dark:text-sky-400 font-medium">
                                    <span>{t('adminBills.itemsModal.depositLabel')}</span>
                                    <span>
                                        -
                                        {DisplayPriceInVND(
                                            viewingItemsOrder.depositAmount
                                        )}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between font-bold text-sm text-foreground pt-1.5 border-t border-border/60">
                                <span>{t('adminBills.itemsModal.totalLabel')}</span>
                                <span className="text-orange-600">
                                    {DisplayPriceInVND(
                                        viewingItemsOrder.totalAmt
                                    )}
                                </span>
                            </div>
                        </div>

                        <div className="pt-2">
                            <Button
                                type="button"
                                onClick={() => {
                                    const currentOrder = viewingItemsOrder;
                                    setViewingItemsOrder(null);
                                    handleOpenThermalReceipt(currentOrder);
                                }}
                                className="w-full h-10 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                            >
                                <Printer size={15} /> {t('adminBills.itemsModal.openThermalBtn')}
                            </Button>
                        </div>
                    </DialogContent>
                </Dialog>
            )}

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}
        </section>
    );
};

export default BillPage;
