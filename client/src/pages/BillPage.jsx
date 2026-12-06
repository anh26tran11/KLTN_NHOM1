import React, { useState, useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { vi } from 'date-fns/locale';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { toast } from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { fetchAllOrders } from '../store/orderSlice';
import ViewImage from '../components/ViewImage';
import ThermalReceiptModal from '../components/ThermalReceiptModal';
import { getSocket } from '../utils/socket';
import { Input } from '@/components/ui/input';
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
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { allOrders: orders = [], loading } = useSelector(
        (state) => state.orders
    );
    const user = useSelector((state) => state.user);

    const canAccessBills = ['MANAGER', 'WAITER', 'CASHIER'].includes(
        user?.role
    );

    // Filter, Search, Sort & Pagination states
    const [searchTerm, setSearchTerm] = useState('');
    const [filterParams, setFilterParams] = useState({
        startDate: '',
        endDate: '',
    });
    const [dateError, setDateError] = useState('');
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
                    toast.error(error || 'Có lỗi xảy ra khi tải hóa đơn');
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
                `💰 Đơn ${data?.paymentCode || data?.orderId} đã thanh toán qua SePay!`,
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
                            'Khách vãng lai',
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
            if (order.paidAt) currentGroup.paidAt = order.paidAt;
            if (order.updatedAt) currentGroup.updatedAt = order.updatedAt;
            currentGroup.voucherDiscount += Number(order.voucherDiscount) || 0;
            currentGroup.depositAmount += Number(order.depositAmount) || 0;

            const itName = order.product_details?.name || 'Món ăn';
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
                    order.customer.name,
                    order.customer.email,
                    order.customer.mobile,
                    order.customer.mobile?.replace(/\s+/g, ''),
                ];

                const matchField = searchFields.some((field) =>
                    String(field || '').toLowerCase().includes(searchLower)
                );

                if (matchField) return true;

                return order.items.some((it) =>
                    String(it.name || '').toLowerCase().includes(searchLower)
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
    }, [groupedOrders, searchTerm, filterParams, sortField, sortOrder]);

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
                setDateError(
                    'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc'
                );
                return;
            }
        }

        setDateError('');
        setFilterParams(newParams);
    };

    const resetFilters = () => {
        setFilterParams({
            startDate: '',
            endDate: '',
        });
        setSearchTerm('');
        setDateError('');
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
            toast.error('Không có dữ liệu hóa đơn để xuất Excel');
            return;
        }

        const data = filteredOrders.map((order, idx) => ({
            STT: idx + 1,
            'Mã hóa đơn': order.orderId,
            'Mã SePay (PaymentId)': order.paymentId || '',
            'Bàn phục vụ': order.tableNumber
                ? `Bàn ${order.tableNumber}`
                : 'Mang về / Đặt trước',
            'Ngày tạo': format(new Date(order.createdAt), 'dd/MM/yyyy HH:mm', {
                locale: vi,
            }),
            'Khách hàng': order.customer?.name || 'Khách vãng lai',
            'Số điện thoại': order.customer?.mobile || '',
            'Danh sách món ăn': order.items
                ?.map(
                    (it) =>
                        `${it.name} (x${it.quantity} - ${DisplayPriceInVND(it.totalAmt)})`
                )
                .join('; '),
            'Tổng số món': order.items?.length || 0,
            'Tổng phần ăn': order.totalQty || 0,
            'Tiền món (Tạm tính)': order.subTotal,
            'Giảm giá (Voucher)': order.discountAmt || 0,
            'Khấu trừ tiền cọc': order.depositAmount || 0,
            'Thực thu': order.totalAmt,
            'Trạng thái thanh toán': order.payment_status || 'Đã thanh toán',
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Danh sách hóa đơn K80');
        XLSX.writeFile(
            wb,
            `danh-sach-hoa-don-restohub-${new Date().toISOString().split('T')[0]}.xlsx`
        );
        toast.success('Xuất bảng kê hóa đơn Excel thành công!');
    };

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 border-border/80 rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="p-3 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Receipt className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Quản lý hóa đơn & In Bill K80
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Tự động gộp các món chung phiên thanh toán, đối soát
                            VietQR SePay, xuất bảng kê Excel và in phiếu nhiệt
                            K80
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={() => dispatch(fetchAllOrders(filterParams))}
                        disabled={loading}
                        className="h-10 px-3.5 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 rounded-xl cursor-pointer flex-1 sm:flex-initial"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        Làm mới
                    </Button>

                    <Button
                        onClick={exportToExcel}
                        disabled={loading || filteredOrders.length === 0}
                        className="h-10 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 rounded-xl shadow-xs cursor-pointer flex-1 sm:flex-initial whitespace-nowrap disabled:opacity-50"
                    >
                        <FileSpreadsheet className="w-4 h-4" />
                        Xuất Excel K80
                    </Button>
                </div>
            </Card>

            {/* KPI Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <Receipt className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-foreground leading-tight">
                            {orderCount} đơn
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Hóa đơn đã hoàn tất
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
                            Tổng doanh thu thực thu
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                        <Utensils className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-amber-600 dark:text-amber-400 leading-tight">
                            {totalDishesCount} phần
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tổng phần món đã phục vụ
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
                            Đang hiển thị theo bộ lọc
                        </div>
                    </div>
                </div>
            </div>

            {/* Compact Single-Row Search & Date Filter Bar */}
            <div className="p-3.5 sm:p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-2">
                <div className="flex flex-col lg:flex-row items-stretch lg:items-end gap-3">
                    <div className="flex-1 min-w-0 space-y-1">
                        <label className="block text-xs font-semibold text-muted-foreground">
                            Tìm kiếm hóa đơn
                        </label>
                        <div className="relative">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground w-4 h-4 pointer-events-none" />
                            <Input
                                type="text"
                                placeholder="Tìm theo mã hóa đơn, số bàn, tên khách, SĐT hoặc tên món..."
                                className="w-full pl-10 pr-8 h-10 text-xs sm:text-sm rounded-xl bg-background"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    onClick={() => setSearchTerm('')}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-end gap-3">
                        <div className="space-y-1 w-full lg:w-44">
                            <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                                <Calendar size={12} /> Từ ngày
                            </label>
                            <Input
                                type="date"
                                name="startDate"
                                className="h-10 w-full text-xs sm:text-sm rounded-xl bg-background dark:[color-scheme:dark] cursor-pointer"
                                value={filterParams.startDate}
                                onChange={handleFilterChange}
                            />
                        </div>

                        <div className="space-y-1 w-full lg:w-44">
                            <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                                <Calendar size={12} /> Đến ngày
                            </label>
                            <Input
                                type="date"
                                name="endDate"
                                min={filterParams.startDate || undefined}
                                className={`h-10 w-full text-xs sm:text-sm rounded-xl bg-background dark:[color-scheme:dark] cursor-pointer ${
                                    dateError ? 'border-destructive' : ''
                                }`}
                                value={filterParams.endDate}
                                onChange={handleFilterChange}
                            />
                        </div>

                        <Button
                            type="button"
                            variant="outline"
                            disabled={!hasActiveFilters && !dateError}
                            onClick={resetFilters}
                            className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                            <FilterX className="w-4 h-4" />
                            Đặt lại
                        </Button>
                    </div>
                </div>

                {dateError && (
                    <p className="text-xs text-destructive font-medium pt-1">
                        {dateError}
                    </p>
                )}
            </div>

            {/* Invoices Table Card (Single clean empty state, zero duplicate boxes) */}
            <div className="bg-card rounded-xl border border-border/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[11px] font-bold">
                            <tr>
                                <th className="px-4 sm:px-5 py-3.5 whitespace-nowrap">
                                    <button
                                        type="button"
                                        onClick={() => handleSort('orderId')}
                                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                    >
                                        Mã đơn & Bàn
                                        <ArrowUpDown size={12} />
                                    </button>
                                </th>
                                <th className="px-4 py-3.5 whitespace-nowrap">
                                    Khách hàng
                                </th>
                                <th className="px-4 py-3.5 whitespace-nowrap">
                                    Danh sách món trong đơn
                                </th>
                                <th className="px-4 py-3.5 text-right whitespace-nowrap">
                                    <button
                                        type="button"
                                        onClick={() => handleSort('totalAmt')}
                                        className="inline-flex items-center justify-end gap-1 hover:text-foreground transition-colors cursor-pointer uppercase ml-auto"
                                    >
                                        Tổng thực thu
                                        <ArrowUpDown size={12} />
                                    </button>
                                </th>
                                <th className="px-4 py-3.5 text-center whitespace-nowrap">
                                    Trạng thái
                                </th>
                                <th className="px-4 py-3.5 whitespace-nowrap">
                                    <button
                                        type="button"
                                        onClick={() => handleSort('createdAt')}
                                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                    >
                                        Thời gian
                                        <ArrowUpDown size={12} />
                                    </button>
                                </th>
                                <th className="px-4 sm:px-5 py-3.5 text-right whitespace-nowrap">
                                    Thao tác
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
                                            Đang tải danh sách hóa đơn...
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
                                                    ? 'Không tìm thấy hóa đơn phù hợp'
                                                    : 'Chưa có hóa đơn hoàn tất nào'}
                                            </p>
                                            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                                                {hasActiveFilters
                                                    ? 'Hãy điều chỉnh từ khóa hoặc khoảng ngày để xem toàn bộ lịch sử hóa đơn.'
                                                    : 'Các đơn gọi món tại bàn hoặc đặt trước sau khi thanh toán thành công sẽ tự động hiển thị tại đây.'}
                                            </p>
                                            {hasActiveFilters && (
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={resetFilters}
                                                    className="mt-1 rounded-xl text-xs cursor-pointer"
                                                >
                                                    Đặt lại bộ lọc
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
                                            <td className="px-4 sm:px-5 py-3.5 align-middle whitespace-nowrap">
                                                <div className="space-y-1">
                                                    <div
                                                        title={order.orderId}
                                                        className="font-mono font-bold text-xs text-primary max-w-[150px] truncate"
                                                    >
                                                        {order.orderId}
                                                    </div>
                                                    {order.tableNumber ? (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-orange-500/15 text-orange-600 dark:text-orange-400 border border-orange-500/25">
                                                            BÀN{' '}
                                                            {order.tableNumber}
                                                        </span>
                                                    ) : (
                                                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-medium text-muted-foreground bg-muted">
                                                            Đặt trước / Mang về
                                                        </span>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Customer */}
                                            <td className="px-4 py-3.5 align-middle min-w-[140px]">
                                                <div className="space-y-0.5">
                                                    <p className="font-semibold text-foreground text-xs sm:text-sm line-clamp-1">
                                                        {order.customer?.name ||
                                                            'Khách vãng lai'}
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
                                            <td className="px-4 py-3.5 align-middle min-w-[260px] max-w-[340px]">
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary/10 text-primary border border-primary/20 whitespace-nowrap">
                                                            <Utensils
                                                                size={11}
                                                            />
                                                            {items.length} món (
                                                            {order.totalQty}{' '}
                                                            phần)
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
                                                            Xem chi tiết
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
                                                                title={
                                                                    firstItem?.name
                                                                }
                                                            >
                                                                {
                                                                    firstItem?.name
                                                                }{' '}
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
                                                                                `${it.name} (x${it.quantity})`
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
                                            <td className="px-4 py-3.5 align-middle text-right whitespace-nowrap">
                                                <div className="space-y-0.5">
                                                    <div className="font-bold text-sm text-orange-600 dark:text-orange-400">
                                                        {DisplayPriceInVND(
                                                            order.totalAmt || 0
                                                        )}
                                                    </div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        Tiền món:{' '}
                                                        {DisplayPriceInVND(
                                                            order.subTotal || 0
                                                        )}
                                                    </div>
                                                    {order.discountAmt > 0 && (
                                                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                                            Ưu đãi: -
                                                            {DisplayPriceInVND(
                                                                order.discountAmt
                                                            )}
                                                        </div>
                                                    )}
                                                    {order.depositAmount >
                                                        0 && (
                                                        <div className="text-[11px] text-sky-600 dark:text-sky-400 font-medium">
                                                            Trừ cọc: -
                                                            {DisplayPriceInVND(
                                                                order.depositAmount
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </td>

                                            {/* Status */}
                                            <td className="px-4 py-3.5 align-middle text-center whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                                    <CheckCircle2 size={12} />
                                                    Đã thanh toán
                                                </span>
                                            </td>

                                            {/* Date & Time */}
                                            <td className="px-4 py-3.5 align-middle whitespace-nowrap text-xs">
                                                <div className="font-medium text-foreground">
                                                    {format(
                                                        new Date(
                                                            order.createdAt
                                                        ),
                                                        'dd/MM/yyyy',
                                                        { locale: vi }
                                                    )}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {format(
                                                        new Date(
                                                            order.createdAt
                                                        ),
                                                        'HH:mm:ss',
                                                        { locale: vi }
                                                    )}
                                                </div>
                                            </td>

                                            {/* Actions */}
                                            <td className="px-4 sm:px-5 py-3.5 align-middle text-right whitespace-nowrap">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() =>
                                                        handleOpenThermalReceipt(
                                                            order
                                                        )
                                                    }
                                                    title="Xem trước & In hóa đơn nhiệt K80"
                                                    className="h-8 px-3 rounded-lg border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                                                >
                                                    <Printer size={14} />
                                                    <span>In Bill K80</span>
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination Footer */}
                {!loading && filteredOrders.length > PAGE_SIZE && (
                    <div className="px-4 sm:px-5 py-3 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span>
                            Hiển thị{' '}
                            <strong className="text-foreground">
                                {(currentPage - 1) * PAGE_SIZE + 1}–
                                {Math.min(
                                    currentPage * PAGE_SIZE,
                                    filteredOrders.length
                                )}
                            </strong>{' '}
                            trong tổng số{' '}
                            <strong className="text-foreground">
                                {filteredOrders.length}
                            </strong>{' '}
                            hóa đơn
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
                                className="h-8 px-2.5 rounded-lg text-xs cursor-pointer"
                            >
                                <ChevronLeft size={14} />
                                Trước
                            </Button>
                            <span className="px-2.5 font-semibold text-foreground">
                                Trang {currentPage} / {totalPages}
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
                                className="h-8 px-2.5 rounded-lg text-xs cursor-pointer"
                            >
                                Sau
                                <ChevronRight size={14} />
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            {/* Thermal Receipt K80 Modal */}
            <ThermalReceiptModal
                open={openReceiptModal}
                onClose={() => {
                    setOpenReceiptModal(false);
                    setSelectedReceiptOrder(null);
                }}
                order={selectedReceiptOrder}
                cashierName={user?.name || 'Thu ngân'}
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
                                Chi tiết món ăn — {viewingItemsOrder.orderId}
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                {viewingItemsOrder.tableNumber
                                    ? `Bàn phục vụ: Bàn ${viewingItemsOrder.tableNumber}`
                                    : 'Đặt trước / Mang về'}{' '}
                                • {viewingItemsOrder.items?.length} món (
                                {viewingItemsOrder.totalQty} phần)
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
                                        alt={it.name}
                                        className="w-12 h-12 object-cover rounded-xl border border-border shrink-0"
                                        onError={(e) => {
                                            e.target.onerror = null;
                                            e.target.src = '/placeholder.jpg';
                                        }}
                                    />
                                    <div className="flex-1 min-w-0">
                                        <div className="font-semibold text-xs sm:text-sm text-foreground line-clamp-1">
                                            {it.name}
                                        </div>
                                        <div className="text-[11px] text-muted-foreground mt-0.5">
                                            Đơn giá:{' '}
                                            {DisplayPriceInVND(it.price)} • SL:{' '}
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
                                <span>Tiền món tạm tính:</span>
                                <span>
                                    {DisplayPriceInVND(
                                        viewingItemsOrder.subTotal
                                    )}
                                </span>
                            </div>
                            {viewingItemsOrder.discountAmt > 0 && (
                                <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                                    <span>Giảm giá Voucher:</span>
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
                                    <span>Khấu trừ tiền cọc:</span>
                                    <span>
                                        -
                                        {DisplayPriceInVND(
                                            viewingItemsOrder.depositAmount
                                        )}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between font-bold text-sm text-foreground pt-1.5 border-t border-border/60">
                                <span>Tổng thực thu:</span>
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
                                <Printer size={15} /> Mở Hóa Đơn In Nhiệt K80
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
