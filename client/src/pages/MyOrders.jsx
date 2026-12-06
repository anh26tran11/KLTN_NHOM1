import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useGlobalContext } from '../provider/GlobalProvider';
import toast from 'react-hot-toast';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ViewImage from '@/components/ViewImage';
import {
    Star,
    Utensils,
    Plus,
    Receipt,
    Clock,
    CheckCircle2,
    Flame,
    BellRing,
    Sparkles,
    ChefHat,
    Banknote,
    QrCode,
    RefreshCw,
    Search,
    X,
    ShoppingBag,
    Wallet,
    RotateCcw,
    XCircle,
    Copy,
} from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';

const isPaidOrder = (order) =>
    (Boolean(order?.isPaid) ||
        ['Đã thanh toán', 'paid', 'PAID'].includes(order?.payment_status)) &&
    order?.status !== 'cancelled' &&
    order?.payment_status !== 'Đã hủy';

const isCancelledOrder = (order) =>
    order?.status === 'cancelled' || order?.payment_status === 'Đã hủy';

const MyOrders = () => {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const orders = useSelector((state) => state.orders.data || []);
    const { fetchOrder } = useGlobalContext();

    const [imageURL, setImageURL] = useState('');
    const [activeTab, setActiveTab] = useState('all');
    const [searchTerm, setSearchTerm] = useState('');
    const [refreshing, setRefreshing] = useState(false);

    const [reviewingOrder, setReviewingOrder] = useState(null);
    const [rating, setRating] = useState(5);
    const [comment, setComment] = useState('');
    const [submittingReview, setSubmittingReview] = useState(false);
    const [reviewModerationError, setReviewModerationError] = useState('');

    // Tiến độ món ăn đơn bàn đang hoạt động
    const [activeTableOrder, setActiveTableOrder] = useState(null);
    const [openPaymentModal, setOpenPaymentModal] = useState(false);
    const [paymentPreference, setPaymentPreference] = useState('any');
    const [requestingPayment, setRequestingPayment] = useState(false);

    const fetchActiveTable = useCallback(async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;
        try {
            const res = await Axios({
                ...SummaryApi.get_customer_active_dishes,
            });
            if (res.data.success && res.data.data) {
                setActiveTableOrder(res.data.data);
            } else {
                setActiveTableOrder(null);
            }
        } catch (e) {
            console.error('Error fetching active table dishes:', e);
        }
    }, []);

    const handleRefreshAll = async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;
        try {
            setRefreshing(true);
            await Promise.all([fetchActiveTable(), dispatch(fetchOrder())]);
        } catch {
            toast.error('Không thể làm mới danh sách đơn hàng');
        } finally {
            setRefreshing(false);
        }
    };

    useEffect(() => {
        fetchActiveTable();

        const socket = getSocket();
        if (!socket.connected) socket.connect();

        const handleTableOrderUpdate = (data) => {
            fetchActiveTable();
            if (data?.status === 'paid') {
                toast.success(
                    `Hóa đơn Bàn ${
                        data?.tableNumber || ''
                    } đã thanh toán hoàn tất! Cảm ơn bạn đã dùng bữa tại nhà hàng.`,
                    { icon: '🎉', duration: 7000 }
                );
                dispatch(fetchOrder());
            }
        };

        const handleDishReady = (data) => {
            if (
                activeTableOrder?.tableNumber &&
                data?.tableNumber?.toUpperCase() ===
                    activeTableOrder.tableNumber?.toUpperCase()
            ) {
                toast(
                    `🍲 Món "${data.dishName}" của bạn đã nấu xong và đang được nhân viên bưng lên bàn!`,
                    { icon: '🚀', duration: 6000 }
                );
            }
            fetchActiveTable();
        };

        socket.on('table_order:updated', handleTableOrderUpdate);
        socket.on('dish:ready', handleDishReady);
        socket.on('kitchen:new_order', fetchActiveTable);

        const timer = setInterval(fetchActiveTable, 15000);

        return () => {
            socket.off('table_order:updated', handleTableOrderUpdate);
            socket.off('dish:ready', handleDishReady);
            socket.off('kitchen:new_order', fetchActiveTable);
            clearInterval(timer);
        };
    }, [fetchActiveTable, dispatch, activeTableOrder?.tableNumber]);

    useEffect(() => {
        const loadOrders = async () => {
            const accessToken = localStorage.getItem('accesstoken');
            if (!accessToken) return;
            try {
                await dispatch(fetchOrder());
            } catch (error) {
                toast.error(
                    'Không thể tải danh sách đơn hàng: ' + error.message
                );
            }
        };
        loadOrders();
    }, [dispatch, fetchOrder]);

    const handleRequestPayment = async () => {
        if (!activeTableOrder) return;
        try {
            setRequestingPayment(true);
            const res = await Axios({
                ...SummaryApi.customer_request_payment,
                data: {
                    orderId: activeTableOrder.orderId,
                    tableNumber: activeTableOrder.tableNumber,
                    preference: paymentPreference,
                },
            });
            if (res.data.success) {
                toast.success(
                    `Đã gửi yêu cầu thanh toán tới nhân viên cho Bàn ${activeTableOrder.tableNumber}. Nhân viên sẽ tới bàn hỗ trợ bạn ngay!`,
                    { icon: '🔔', duration: 6000 }
                );
                setActiveTableOrder((prev) => ({
                    ...prev,
                    paymentRequest: {
                        requested: true,
                        requestedAt: new Date(),
                        preference: paymentPreference,
                    },
                }));
                setOpenPaymentModal(false);
            }
        } catch (error) {
            console.error('Error requesting payment:', error);
            toast.error(
                error.response?.data?.message ||
                    'Không thể gửi yêu cầu thanh toán'
            );
        } finally {
            setRequestingPayment(false);
        }
    };

    const handleSendReview = async (e) => {
        e.preventDefault();
        if (!reviewingOrder?.productId) return;
        if (!comment.trim()) {
            toast.error('Vui lòng nhập nhận xét của bạn');
            return;
        }

        try {
            setSubmittingReview(true);
            setReviewModerationError('');
            const res = await Axios({
                ...SummaryApi.create_review,
                data: {
                    productId: reviewingOrder.productId,
                    orderId: reviewingOrder.orderId,
                    rating,
                    comment: comment.trim(),
                },
            });

            if (res.data.success) {
                toast.success('Cảm ơn bạn đã gửi đánh giá món ăn!');
                setReviewingOrder(null);
                setComment('');
                setReviewModerationError('');
                setRating(5);
            }
        } catch (error) {
            console.error('Error reviewing order:', error);
            const errMsg = error.response?.data?.message || 'Không thể gửi đánh giá';
            if (error.response?.data?.code === 'CONTENT_VIOLATION') {
                setReviewModerationError(errMsg);
            }
            toast.error(errMsg);
        } finally {
            setSubmittingReview(false);
        }
    };

    const copyOrderCode = (code) => {
        if (!code) return;
        navigator.clipboard?.writeText(code);
        toast.success(`Đã sao chép mã đơn ${code}`);
    };

    const stats = useMemo(() => {
        let paidCount = 0;
        let cancelledCount = 0;
        let pendingCount = 0;
        let totalSpent = 0;

        orders.forEach((order) => {
            if (isCancelledOrder(order)) {
                cancelledCount += 1;
            } else if (isPaidOrder(order)) {
                paidCount += 1;
                totalSpent += Number(order?.totalAmt) || 0;
            } else {
                pendingCount += 1;
            }
        });

        return {
            total: orders.length,
            paidCount,
            pendingCount,
            cancelledCount,
            totalSpent,
        };
    }, [orders]);

    const filteredOrders = useMemo(() => {
        return orders.filter((order) => {
            if (activeTab === 'paid' && !isPaidOrder(order)) return false;
            if (
                activeTab === 'pending' &&
                (isPaidOrder(order) || isCancelledOrder(order))
            ) {
                return false;
            }
            if (activeTab === 'cancelled' && !isCancelledOrder(order)) {
                return false;
            }

            if (searchTerm.trim()) {
                const q = searchTerm.trim().toLowerCase();
                const fields = [
                    order?.orderId,
                    order?.product_details?.name,
                    order?.payment_status,
                ].filter(Boolean);
                return fields.some((f) => String(f).toLowerCase().includes(q));
            }
            return true;
        });
    }, [orders, activeTab, searchTerm]);

    const hasFilters = activeTab !== 'all' || Boolean(searchTerm.trim());

    const getKitchenStatusBadge = (status) => {
        switch (status) {
            case 'pending':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                        <Clock className="w-3 h-3" /> Chờ chế biến
                    </span>
                );
            case 'processing':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-500/10 text-orange-600 dark:text-orange-400 border border-orange-500/25">
                        <Flame className="w-3 h-3" /> Bếp đang nấu
                    </span>
                );
            case 'shipped':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25">
                        <Sparkles className="w-3 h-3" /> Đã nấu xong
                    </span>
                );
            case 'delivered':
            case 'completed':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                        <CheckCircle2 className="w-3 h-3" /> Hoàn thành
                    </span>
                );
            case 'cancelled':
                return (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
                        <XCircle className="w-3 h-3" /> Đã hủy
                    </span>
                );
            default:
                return null;
        }
    };

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 pb-4 min-w-0 z-10">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-border/80 bg-card rounded-xl shadow-xs w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <Receipt className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Đơn món & Tiến độ món đã gọi
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Theo dõi tiến độ chế biến theo thời gian thực tại
                            bàn và quản lý lịch sử đơn món của bạn
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={handleRefreshAll}
                        disabled={refreshing}
                        className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                refreshing ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        Làm mới
                    </Button>
                    <Button
                        onClick={() => navigate('/')}
                        className="h-10 px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-1 sm:flex-initial cursor-pointer"
                    >
                        <Plus className="w-4 h-4" />
                        Xem thực đơn
                    </Button>
                </div>
            </Card>

            {/* Quick Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-orange-500/10 text-orange-500 shrink-0">
                        <Utensils className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-foreground leading-tight">
                            {activeTableOrder
                                ? `Bàn ${activeTableOrder.tableNumber}`
                                : 'Chưa mở bàn'}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            {activeTableOrder
                                ? `${
                                      activeTableOrder.items?.length || 0
                                  } món đang phục vụ`
                                : 'Trạng thái dùng bữa hiện tại'}
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-foreground leading-tight">
                            {stats.total} mục
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tổng món đã gọi trong lịch sử
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
                            {stats.paidCount} mục
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Đã thanh toán hoàn tất
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-amber-500/10 text-amber-500 shrink-0">
                        <Wallet className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-base sm:text-xl lg:text-2xl font-bold text-amber-500 leading-tight break-words">
                            {DisplayPriceInVND(stats.totalSpent)}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tổng chi tiêu tích lũy
                        </div>
                    </div>
                </div>
            </div>

            {/* SECTION 1: ĐƠN BÀN ĐANG PHỤC VỤ & TIẾN ĐỘ CHẾ BIẾN THỜI GIAN THỰC */}
            {activeTableOrder && (
                <Card className="rounded-xl border border-primary/40 bg-card overflow-hidden shadow-xs p-0 gap-0">
                    {/* Active Table Banner */}
                    <div className="bg-gradient-to-r from-orange-600 to-amber-600 p-4 sm:px-6 text-white flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                        <div className="flex items-center gap-3.5">
                            <span className="p-3 rounded-xl bg-white/20 backdrop-blur-xs text-white shrink-0">
                                <ChefHat className="w-6 h-6" />
                            </span>
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                                        Tiến độ món ăn · Bàn{' '}
                                        {activeTableOrder.tableNumber}
                                    </h2>
                                    {activeTableOrder.paymentRequest
                                        ?.requested ? (
                                        <span className="text-[11px] font-bold bg-rose-600 text-white px-2.5 py-0.5 rounded-full shadow-xs animate-pulse">
                                            Đã gọi thanh toán
                                        </span>
                                    ) : (
                                        <span className="text-[11px] font-bold bg-emerald-500 text-white px-2.5 py-0.5 rounded-full shadow-xs">
                                            Đang phục vụ trực tiếp
                                        </span>
                                    )}
                                </div>
                                <p className="text-xs text-white/90 mt-0.5">
                                    Mở bàn lúc{' '}
                                    {activeTableOrder.createdAt
                                        ? new Date(
                                              activeTableOrder.createdAt
                                          ).toLocaleTimeString('vi-VN', {
                                              hour: '2-digit',
                                              minute: '2-digit',
                                          })
                                        : 'vừa mới đây'}{' '}
                                    · {activeTableOrder.items?.length || 0} món
                                    đã gọi
                                </p>
                            </div>
                        </div>

                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                            <div className="px-3.5 py-1.5 rounded-xl bg-black/25 backdrop-blur-xs text-right">
                                <div className="text-[10px] text-white/80 font-medium">
                                    Tạm tính hiện tại
                                </div>
                                <div className="text-base sm:text-lg font-bold text-white">
                                    {DisplayPriceInVND(activeTableOrder.total)}
                                </div>
                            </div>

                            <Button
                                onClick={() => navigate('/')}
                                className="bg-white hover:bg-white/90 text-orange-700 font-semibold rounded-xl text-xs sm:text-sm h-10 px-4 flex items-center gap-1.5 cursor-pointer"
                            >
                                <Plus className="w-4 h-4" />
                                Gọi thêm món
                            </Button>

                            <Button
                                onClick={() => setOpenPaymentModal(true)}
                                className={`text-white font-semibold rounded-xl text-xs sm:text-sm h-10 px-4 flex items-center gap-1.5 cursor-pointer ${
                                    activeTableOrder.paymentRequest?.requested
                                        ? 'bg-rose-700 hover:bg-rose-800 ring-2 ring-white/40'
                                        : 'bg-emerald-600 hover:bg-emerald-700'
                                }`}
                            >
                                <Receipt className="w-4 h-4" />
                                {activeTableOrder.paymentRequest?.requested
                                    ? 'Đã gọi thanh toán'
                                    : 'Yêu cầu thanh toán'}
                            </Button>
                        </div>
                    </div>

                    {activeTableOrder.paymentRequest?.requested && (
                        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-medium text-amber-700 dark:text-amber-300 flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2">
                                <BellRing className="w-4 h-4 text-amber-500 shrink-0 animate-bounce" />
                                Đã gửi yêu cầu thanh toán tới nhân viên! Nhân
                                viên đang in phiếu và sẽ tới Bàn{' '}
                                {activeTableOrder.tableNumber} ngay.
                            </span>
                            <Button
                                variant="ghost"
                                onClick={() => setOpenPaymentModal(true)}
                                className="text-xs h-8 px-2.5 underline font-semibold shrink-0 hover:bg-amber-500/20 cursor-pointer"
                            >
                                Đổi hình thức
                            </Button>
                        </div>
                    )}

                    {/* Live Dish Items Grid */}
                    <div className="p-4 sm:p-6 space-y-3">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {activeTableOrder.items?.map((item, idx) => {
                                const itemStatus = item.status || 'pending';
                                const itemImg = Array.isArray(item.image)
                                    ? item.image[0]
                                    : item.image || '/placeholder.jpg';

                                return (
                                    <div
                                        key={item.itemId || idx}
                                        className="p-3.5 rounded-xl bg-background/60 border border-border/80 flex items-center justify-between gap-3 hover:border-primary/40 transition-colors"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <img
                                                src={itemImg}
                                                alt={item.name}
                                                onError={(e) => {
                                                    e.target.src =
                                                        '/placeholder.jpg';
                                                }}
                                                className="w-14 h-14 rounded-xl object-cover border border-border shrink-0"
                                            />
                                            <div className="min-w-0 space-y-0.5">
                                                <p className="font-semibold text-sm text-foreground truncate">
                                                    {item.name}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    SL:{' '}
                                                    <strong className="text-foreground">
                                                        ×{item.quantity}
                                                    </strong>
                                                    {' · '}
                                                    {DisplayPriceInVND(
                                                        item.price
                                                    )}
                                                </p>
                                                {item.notes && (
                                                    <p className="text-xs italic text-amber-500 truncate">
                                                        Ghi chú: {item.notes}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                                            {itemStatus === 'pending' && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 text-xs font-semibold flex items-center gap-1 rounded-full"
                                                >
                                                    <Clock className="w-3 h-3" />{' '}
                                                    Chờ chế biến
                                                </Badge>
                                            )}
                                            {itemStatus === 'cooking' && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30 text-xs font-semibold flex items-center gap-1 rounded-full animate-pulse"
                                                >
                                                    <Flame className="w-3 h-3" />{' '}
                                                    Bếp đang nấu
                                                </Badge>
                                            )}
                                            {itemStatus === 'done' && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30 text-xs font-semibold flex items-center gap-1 rounded-full"
                                                >
                                                    <Sparkles className="w-3 h-3" />{' '}
                                                    Chờ bưng lên
                                                </Badge>
                                            )}
                                            {itemStatus === 'served' && (
                                                <Badge
                                                    variant="outline"
                                                    className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-xs font-semibold flex items-center gap-1 rounded-full"
                                                >
                                                    <CheckCircle2 className="w-3 h-3" />{' '}
                                                    Đã phục vụ
                                                </Badge>
                                            )}

                                            <span className="text-xs sm:text-sm font-bold text-primary">
                                                {DisplayPriceInVND(
                                                    item.price * item.quantity
                                                )}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </Card>
            )}

            {/* SECTION 2: TOOLBAR TABS + TÌM KIẾM LỊCH SỬ ĐƠN MÓN (Chuẩn CategoryPage) */}
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full space-y-4"
            >
                <div className="p-3.5 sm:p-4 bg-card rounded-xl border border-border/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <TabsList className="w-full lg:w-fit flex-wrap sm:flex-nowrap">
                        <TabsTrigger
                            value="all"
                            className="flex-1 sm:flex-initial text-xs sm:text-sm cursor-pointer"
                        >
                            Tất cả ({stats.total})
                        </TabsTrigger>
                        <TabsTrigger
                            value="paid"
                            className="flex-1 sm:flex-initial text-xs sm:text-sm cursor-pointer"
                        >
                            Đã thanh toán ({stats.paidCount})
                        </TabsTrigger>
                        <TabsTrigger
                            value="pending"
                            className="flex-1 sm:flex-initial text-xs sm:text-sm cursor-pointer"
                        >
                            Đang xử lý ({stats.pendingCount})
                        </TabsTrigger>
                        <TabsTrigger
                            value="cancelled"
                            className="flex-1 sm:flex-initial text-xs sm:text-sm cursor-pointer"
                        >
                            Đã hủy ({stats.cancelledCount})
                        </TabsTrigger>
                    </TabsList>

                    <div className="relative w-full lg:w-80">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder="Tìm theo mã đơn hoặc tên món ăn..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-10 pr-8 h-10 rounded-xl bg-background text-xs sm:text-sm"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                </div>
            </Tabs>

            {/* SECTION 3: DANH SÁCH LỊCH SỬ ĐƠN HÀNG (Single Clean Empty State - Không lồng 2 viền) */}
            {filteredOrders.length === 0 ? (
                <Card className="py-14 px-4 text-center border border-dashed border-border/80 rounded-xl bg-card shadow-xs flex flex-col items-center justify-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                        <ShoppingBag className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 max-w-md">
                        <p className="text-sm sm:text-base font-bold text-foreground">
                            {hasFilters
                                ? 'Không tìm thấy đơn món nào phù hợp với bộ lọc'
                                : 'Bạn chưa có lịch sử đơn món nào'}
                        </p>
                        <p className="text-xs sm:text-sm text-muted-foreground">
                            {hasFilters
                                ? 'Hãy thử chuyển sang phân mục "Tất cả" hoặc xóa từ khóa tìm kiếm.'
                                : 'Khám phá thực đơn phong phú của nhà hàng để đặt món và theo dõi tiến độ chế biến ngay tại đây.'}
                        </p>
                    </div>
                    {hasFilters ? (
                        <Button
                            variant="outline"
                            onClick={() => {
                                setActiveTab('all');
                                setSearchTerm('');
                            }}
                            className="mt-1 h-10 px-4 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
                        >
                            <RotateCcw className="w-4 h-4" />
                            Đặt lại bộ lọc
                        </Button>
                    ) : (
                        <Button
                            onClick={() => navigate('/')}
                            className="mt-1 h-10 px-5 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl text-xs sm:text-sm shadow-xs cursor-pointer"
                        >
                            <Utensils className="w-4 h-4" />
                            Khám phá thực đơn ngay
                        </Button>
                    )}
                </Card>
            ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5 sm:gap-4">
                    {filteredOrders.map((order, index) => {
                        const paid = isPaidOrder(order);
                        const cancelled = isCancelledOrder(order);

                        return (
                            <Card
                                key={order._id || index}
                                className="border border-border/80 bg-card rounded-xl p-4 sm:p-5 shadow-xs hover:border-primary/40 transition-all flex flex-col justify-between gap-3.5"
                            >
                                {/* Top Header: Order Code + Timestamp */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary border border-primary/25 text-xs font-semibold">
                                            <Receipt className="w-3.5 h-3.5 shrink-0" />
                                            <span className="font-mono font-bold truncate max-w-[160px]">
                                                {order?.orderId || 'N/A'}
                                            </span>
                                            {order?.orderId && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        copyOrderCode(
                                                            order.orderId
                                                        )
                                                    }
                                                    title="Sao chép mã đơn"
                                                    className="p-0.5 rounded hover:bg-primary/15 cursor-pointer"
                                                >
                                                    <Copy className="w-3 h-3" />
                                                </button>
                                            )}
                                        </span>
                                    </div>

                                    <span className="text-xs text-muted-foreground">
                                        {order?.createdAt &&
                                            new Date(
                                                order.createdAt
                                            ).toLocaleDateString('vi-VN', {
                                                day: '2-digit',
                                                month: '2-digit',
                                                year: 'numeric',
                                                hour: '2-digit',
                                                minute: '2-digit',
                                            })}
                                    </span>
                                </div>

                                {/* Dish Details */}
                                <div className="flex items-center gap-3.5">
                                    <img
                                        src={
                                            order?.product_details
                                                ?.image?.[0] ||
                                            '/placeholder.jpg'
                                        }
                                        alt={
                                            order?.product_details?.name ||
                                            'Món ăn'
                                        }
                                        className="border border-border/80 w-16 h-16 sm:w-20 sm:h-20 object-cover rounded-xl shadow-xs cursor-pointer hover:opacity-85 transition-opacity shrink-0"
                                        onError={(e) => {
                                            e.target.src = '/placeholder.jpg';
                                        }}
                                        onClick={() =>
                                            setImageURL(
                                                order?.product_details
                                                    ?.image?.[0]
                                            )
                                        }
                                    />
                                    <div className="flex flex-col gap-1 flex-1 min-w-0">
                                        <h3 className="font-semibold text-foreground text-sm sm:text-base line-clamp-2">
                                            {order?.product_details?.name ||
                                                'Món ăn'}
                                        </h3>
                                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                            <span>
                                                Số lượng:{' '}
                                                <strong className="text-foreground">
                                                    ×{order?.quantity || 1}
                                                </strong>
                                            </span>
                                        </div>
                                        <p className="text-primary font-bold text-base sm:text-lg">
                                            {DisplayPriceInVND(order?.totalAmt)}
                                        </p>
                                    </div>
                                </div>

                                {cancelled && order?.cancelReason && (
                                    <div className="bg-rose-500/10 border border-rose-500/25 px-3 py-2 rounded-xl text-xs text-rose-600 dark:text-rose-400">
                                        <strong>Lý do hủy:</strong>{' '}
                                        {order.cancelReason}
                                    </div>
                                )}

                                {/* Footer: Status Badges + Actions */}
                                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-border/60">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span
                                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                                paid
                                                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                                    : cancelled
                                                      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                                                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25'
                                            }`}
                                        >
                                            {order?.payment_status ||
                                                'Chờ thanh toán'}
                                        </span>

                                        {getKitchenStatusBadge(order?.status)}
                                    </div>

                                    <div className="flex items-center gap-2 ml-auto">
                                        {paid && (
                                            <Button
                                                onClick={() => {
                                                    setReviewingOrder(order);
                                                    setRating(5);
                                                    setComment('');
                                                }}
                                                variant="outline"
                                                className="h-9 px-3.5 rounded-xl text-xs font-medium flex items-center gap-1.5 text-amber-500 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                                            >
                                                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                                                Đánh giá
                                            </Button>
                                        )}
                                        <Button
                                            onClick={() => {
                                                navigate(
                                                    `/product/${
                                                        order?.productId || ''
                                                    }`
                                                );
                                                window.scrollTo({
                                                    top: 0,
                                                    behavior: 'smooth',
                                                });
                                            }}
                                            className="h-9 px-3.5 rounded-xl text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer"
                                        >
                                            Đặt lại món
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}

            {/* Modal Yêu cầu thanh toán tại bàn */}
            {activeTableOrder && (
                <Dialog
                    open={openPaymentModal}
                    onOpenChange={(open) => !open && setOpenPaymentModal(false)}
                >
                    <DialogContent className="max-w-md p-5 sm:p-6 rounded-xl">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-bold flex items-center gap-2.5">
                                <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600">
                                    <Receipt className="h-5 w-5" />
                                </span>
                                Yêu cầu thanh toán · Bàn{' '}
                                {activeTableOrder.tableNumber}
                            </DialogTitle>
                            <DialogDescription className="text-xs sm:text-sm">
                                Gửi thông báo tới nhân viên phục vụ để in hóa
                                đơn và mang tới bàn hỗ trợ thanh toán.
                            </DialogDescription>
                        </DialogHeader>

                        <div className="space-y-4 pt-2">
                            <div className="p-3.5 rounded-xl bg-muted/40 border border-border flex items-center justify-between">
                                <div>
                                    <span className="text-xs text-muted-foreground">
                                        Tổng tiền tạm tính
                                    </span>
                                    <div className="text-xl font-bold text-primary">
                                        {DisplayPriceInVND(
                                            activeTableOrder.total
                                        )}
                                    </div>
                                </div>
                                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                                    {activeTableOrder.items?.length || 0} món ăn
                                </span>
                            </div>

                            <div>
                                <label className="block text-xs sm:text-sm font-semibold text-foreground mb-2">
                                    Hình thức thanh toán mong muốn:
                                </label>
                                <div className="grid grid-cols-3 gap-2 text-xs">
                                    {[
                                        {
                                            key: 'any',
                                            label: 'Bất kỳ',
                                            icon: Sparkles,
                                            iconColor: 'text-amber-500',
                                        },
                                        {
                                            key: 'cash',
                                            label: 'Tiền mặt',
                                            icon: Banknote,
                                            iconColor: 'text-emerald-500',
                                        },
                                        {
                                            key: 'qr',
                                            label: 'Mã VietQR',
                                            icon: QrCode,
                                            iconColor: 'text-sky-500',
                                        },
                                    ].map((opt) => {
                                        const Icon = opt.icon;
                                        const active =
                                            paymentPreference === opt.key;
                                        return (
                                            <button
                                                key={opt.key}
                                                type="button"
                                                onClick={() =>
                                                    setPaymentPreference(
                                                        opt.key
                                                    )
                                                }
                                                className={`p-3 rounded-xl border text-center transition-all flex flex-col items-center justify-center gap-1.5 cursor-pointer ${
                                                    active
                                                        ? 'border-primary bg-primary/10 text-primary font-semibold'
                                                        : 'border-border hover:border-primary/40 font-medium'
                                                }`}
                                            >
                                                <Icon
                                                    className={`w-4 h-4 ${opt.iconColor}`}
                                                />
                                                <span>{opt.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="flex justify-end gap-2.5 pt-2 border-t border-border/60">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setOpenPaymentModal(false)}
                                    className="rounded-xl text-xs sm:text-sm h-10 px-4 font-medium cursor-pointer"
                                >
                                    Đóng
                                </Button>
                                <Button
                                    type="button"
                                    onClick={handleRequestPayment}
                                    disabled={requestingPayment}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs sm:text-sm h-10 px-5 cursor-pointer"
                                >
                                    {requestingPayment
                                        ? 'Đang gửi…'
                                        : 'Gửi yêu cầu thanh toán'}
                                </Button>
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            )}

            {/* Modal Đánh giá món ăn */}
            {reviewingOrder && (
                <Dialog
                    open={Boolean(reviewingOrder)}
                    onOpenChange={(open) => {
                        if (!open) {
                            setReviewingOrder(null);
                            setReviewModerationError('');
                        }
                    }}
                >
                    <DialogContent className="max-w-md p-5 sm:p-6 rounded-xl">
                        <DialogHeader>
                            <DialogTitle className="text-lg font-bold flex items-center gap-2.5">
                                <span className="p-2 rounded-xl bg-amber-500/15 text-amber-500">
                                    <Star className="fill-amber-400 h-5 w-5" />
                                </span>
                                Đánh giá món ăn
                            </DialogTitle>
                            <DialogDescription className="text-xs sm:text-sm">
                                Chia sẻ cảm nhận của bạn về món:{' '}
                                <strong className="text-foreground">
                                    {reviewingOrder.product_details?.name}
                                </strong>
                            </DialogDescription>
                        </DialogHeader>

                        <form
                            onSubmit={handleSendReview}
                            className="space-y-4 pt-2"
                        >
                            <div className="flex flex-col items-center justify-center gap-2 py-3.5 bg-muted/30 rounded-xl border border-border">
                                <div className="flex items-center gap-1.5">
                                    {[1, 2, 3, 4, 5].map((s) => (
                                        <button
                                            type="button"
                                            key={s}
                                            onClick={() => setRating(s)}
                                            className="p-1 focus:outline-none transition-transform hover:scale-110 cursor-pointer"
                                        >
                                            <Star
                                                size={28}
                                                className={
                                                    s <= rating
                                                        ? 'fill-amber-400 text-amber-400'
                                                        : 'text-muted-foreground/30'
                                                }
                                            />
                                        </button>
                                    ))}
                                </div>
                                <div className="text-xs font-semibold text-amber-500">
                                    {rating === 5
                                        ? 'Tuyệt vời, hương vị xuất sắc (5 sao)'
                                        : rating === 4
                                          ? 'Rất ngon, hài lòng (4 sao)'
                                          : rating === 3
                                            ? 'Bình thường, tạm ổn (3 sao)'
                                            : rating === 2
                                              ? 'Chưa hợp khẩu vị (2 sao)'
                                              : 'Cần cải thiện nhiều (1 sao)'}
                                </div>
                            </div>

                            <Textarea
                                value={comment}
                                onChange={(e) => {
                                    setComment(e.target.value);
                                    if (reviewModerationError) setReviewModerationError('');
                                }}
                                placeholder="Hãy chia sẻ cảm nhận của bạn về hương vị món ăn, cách trình bày, độ nóng sốt..."
                                rows={4}
                                required
                                className="text-xs sm:text-sm rounded-xl bg-background"
                            />
                            {reviewModerationError && (
                                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 font-medium">
                                    {reviewModerationError}
                                </div>
                            )}

                            <div className="flex justify-end gap-2.5 pt-1">
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setReviewingOrder(null)}
                                    className="rounded-xl text-xs sm:text-sm h-10 px-4 font-medium cursor-pointer"
                                >
                                    Hủy bỏ
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={submittingReview}
                                    className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold rounded-xl text-xs sm:text-sm h-10 px-5 cursor-pointer"
                                >
                                    {submittingReview
                                        ? 'Đang gửi…'
                                        : 'Gửi đánh giá'}
                                </Button>
                            </div>
                        </form>
                    </DialogContent>
                </Dialog>
            )}
        </section>
    );
};

export default MyOrders;
