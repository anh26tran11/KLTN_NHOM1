import React, { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
    Bell,
    Check,
    Trash2,
    RefreshCw,
    ChefHat,
    Megaphone,
    CreditCard,
    CheckCheck,
    Utensils,
    Inbox
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { formatTime } from '../utils/formatTime';

export default function NotificationsPage() {
    const navigate = useNavigate();
    const user = useSelector((state) => state.user);
    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(false);
    const [filter, setFilter] = useState('ALL');

    const handleNotificationClick = (item) => {
        if (!item.isRead) {
            markOneRead(item._id);
        }

        // Món ăn đã hoàn tất cần phục vụ: Chuyển tới POS và hiển thị đúng bàn
        const isDishDone =
            item.type === 'DISH_DONE' ||
            item.title?.toLowerCase().includes('món ăn đã xong') ||
            item.title?.toLowerCase().includes('hoàn tất') ||
            item.message?.toLowerCase().includes('đã hoàn tất') ||
            item.message?.toLowerCase().includes('phục vụ cho khách');

        if (isDishDone) {
            if (user?.role === 'USER') {
                navigate('/dashboard/my-orders');
                return;
            }
            let tableNumber = item.metadata?.tableNumber;
            if (!tableNumber) {
                const match = (item.title + ' ' + item.message).match(/Bàn\s+([A-Za-z0-9_-]+)/i);
                if (match) tableNumber = match[1];
            }
            if (tableNumber) {
                navigate(`/dashboard/table-orders?table=${encodeURIComponent(tableNumber.toUpperCase().trim())}`);
            } else {
                navigate('/dashboard/table-orders');
            }
            return;
        }

        if (
            ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type) ||
            item.title?.toLowerCase().includes('sepay') ||
            item.title?.toLowerCase().includes('thanh toán')
        ) {
            if (user?.role === 'USER') {
                navigate('/dashboard/my-orders');
            } else if (['MANAGER', 'WAITER', 'CASHIER'].includes(user?.role)) {
                navigate('/dashboard/bill');
            }
            return;
        }

        if (item.type === 'NEW_ORDER') {
            if (user?.role === 'USER') {
                navigate('/dashboard/my-orders');
            } else if (['CHEF', 'MANAGER'].includes(user?.role)) {
                navigate('/dashboard/kitchen');
            } else {
                navigate('/dashboard/table-orders');
            }
            return;
        }

        if (item.type === 'BOOKING' || item.title?.toLowerCase().includes('đặt bàn')) {
            if (user?.role === 'USER') {
                navigate('/dashboard/profile');
            } else if (['MANAGER', 'WAITER', 'CASHIER'].includes(user?.role)) {
                navigate('/dashboard/booking');
            }
            return;
        }
    };

    const fetchNotifications = useCallback(async () => {
        try {
            setLoading(true);
            const res = await Axios({
                ...SummaryApi.get_my_notifications
            });
            if (res.data.success) {
                setNotifications(res.data.data.items || []);
            }
        } catch (error) {
            console.error('Failed to load notifications:', error);
            toast.error('Không thể tải thông báo');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    const markAllRead = async () => {
        try {
            await Axios({ ...SummaryApi.mark_all_notifications_read });
            setNotifications((prev) =>
                prev.map((n) => (n.isRead ? n : { ...n, isRead: true }))
            );
            toast.success('Đã đánh dấu tất cả là đã đọc');
        } catch (error) {
            console.error(error);
            toast.error('Có lỗi xảy ra');
        }
    };

    const markOneRead = async (id) => {
        try {
            await Axios({
                url: SummaryApi.mark_notification_read.url.replace(':id', id),
                method: SummaryApi.mark_notification_read.method
            });
            setNotifications((prev) =>
                prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
            );
        } catch (error) {
            console.error(error);
        }
    };

    const deleteNotif = async (id) => {
        try {
            await Axios({
                url: SummaryApi.delete_notification.url.replace(':id', id),
                method: SummaryApi.delete_notification.method
            });
            setNotifications((prev) => prev.filter((n) => n._id !== id));
            toast.success('Đã xóa thông báo');
        } catch (error) {
            console.error(error);
            toast.error('Không thể xóa thông báo');
        }
    };

    const getTabsForRole = (role) => {
        if (role === 'USER') {
            return [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'ANNOUNCEMENT', label: 'Thông báo từ Nhà hàng', shortLabel: 'Nhà hàng', icon: Megaphone },
                { key: 'PAYMENT', label: 'Đơn hàng & Hóa đơn', shortLabel: 'Đơn hàng', icon: CreditCard }
            ];
        }
        if (role === 'CHEF') {
            return [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'KITCHEN', label: 'Món mới vào bếp', shortLabel: 'Món mới', icon: ChefHat },
                { key: 'ANNOUNCEMENT', label: 'Thông báo Quản lý', shortLabel: 'Quản lý', icon: Megaphone }
            ];
        }
        if (['WAITER', 'CASHIER'].includes(role)) {
            return [
                { key: 'ALL', label: 'Tất cả' },
                { key: 'KITCHEN', label: 'Món ăn hoàn tất', shortLabel: 'Món xong', icon: Utensils },
                { key: 'PAYMENT', label: 'Hóa đơn & Thu tiền', shortLabel: 'Hóa đơn', icon: CreditCard },
                { key: 'ANNOUNCEMENT', label: 'Thông báo Quản lý', shortLabel: 'Quản lý', icon: Megaphone }
            ];
        }
        // ADMIN & MANAGER
        return [
            { key: 'ALL', label: 'Tất cả' },
            { key: 'KITCHEN', label: 'Bếp & Món ăn', shortLabel: 'Bếp & Món', icon: ChefHat },
            { key: 'ANNOUNCEMENT', label: 'Thông báo Quản lý', shortLabel: 'Quản lý', icon: Megaphone },
            { key: 'PAYMENT', label: 'Thanh toán & Hóa đơn', shortLabel: 'Thanh toán', icon: CreditCard }
        ];
    };

    const roleTabs = getTabsForRole(user?.role);

    // Server already enforces role-based visibility; filter only by selected tab
    const filteredList = notifications.filter((item) => {
        if (filter === 'ALL') return true;
        if (filter === 'KITCHEN') {
            if (user?.role === 'CHEF') return item.type === 'NEW_ORDER';
            return ['DISH_DONE', 'NEW_ORDER'].includes(item.type);
        }
        if (filter === 'ANNOUNCEMENT') return item.type === 'ANNOUNCEMENT' || item.type === 'GENERAL';
        if (filter === 'PAYMENT') return ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type);
        return true;
    });

    const unreadCount = filteredList.filter((n) => !n.isRead).length;

    const isManager = user?.role === 'MANAGER';

    const getTypeIcon = (type) => {
        switch (type) {
            case 'DISH_DONE':
                return <Utensils size={18} className="text-green-600" />;
            case 'NEW_ORDER':
                return <ChefHat size={18} className="text-amber-600" />;
            case 'PAYMENT':
            case 'PAYMENT_REQUEST':
                return <CreditCard size={18} className="text-blue-600" />;
            default:
                return <Megaphone size={18} className="text-orange-600" />;
        }
    };

    return (
        <section className="w-full flex flex-col gap-3.5 sm:gap-4 pb-4 min-w-0">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-border/80 rounded-xl shadow-xs bg-card w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Bell className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                                Hộp thông báo
                            </h1>
                            {unreadCount > 0 && (
                                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25">
                                    {unreadCount} chưa đọc
                                </span>
                            )}
                        </div>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            {user?.role === 'USER'
                                ? 'Theo dõi trạng thái đơn hàng, hóa đơn thanh toán và các chương trình từ nhà hàng'
                                : user?.role === 'CHEF'
                                  ? 'Món mới cần chế biến vào bếp và các thông báo nội bộ'
                                  : ['WAITER', 'CASHIER'].includes(user?.role)
                                    ? 'Món ăn hoàn tất cần bưng ra bàn và hóa đơn thanh toán'
                                    : 'Toàn bộ thông báo hệ thống, món ăn, thanh toán và thông báo nhân sự'}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end shrink-0">
                    <Button
                        variant="outline"
                        onClick={fetchNotifications}
                        disabled={loading}
                        className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-2 flex-1 sm:flex-initial cursor-pointer"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-primary' : ''}`} />
                        Làm mới
                    </Button>
                    {unreadCount > 0 && (
                        <Button
                            variant="outline"
                            onClick={markAllRead}
                            className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center justify-center gap-2 border-emerald-500/30 flex-1 sm:flex-initial cursor-pointer"
                        >
                            <CheckCheck className="w-4 h-4" /> Đã đọc hết
                        </Button>
                    )}
                </div>
            </Card>

            {/* Filter Tabs strictly by role (CategoryPage toolbar standard) */}
            <div className="p-2.5 sm:p-4 bg-card rounded-xl border border-border/80 shadow-xs flex items-center">
                <div
                    className={`grid ${
                        roleTabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'
                    } sm:inline-flex sm:flex-nowrap items-center gap-1 bg-muted p-1 rounded-xl border border-border/60 w-full sm:w-auto sm:max-w-full min-h-11`}
                >
                    {roleTabs.map((tab) => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => setFilter(tab.key)}
                            className={`h-9 px-2 sm:px-4 rounded-lg text-[11px] sm:text-sm font-semibold border transition-all inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer min-w-0 ${
                                filter === tab.key
                                    ? 'bg-card text-foreground border-border/70 shadow-xs'
                                    : 'border-transparent text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            {tab.icon && <tab.icon className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />}
                            <span className="truncate sm:hidden">{tab.shortLabel || tab.label}</span>
                            <span className="hidden sm:inline">{tab.label}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* Notifications List */}
            <Card className="border border-border/80 rounded-xl shadow-xs overflow-hidden bg-card">
                <CardContent className="p-0 divide-y divide-border/60">
                    {filteredList.length === 0 ? (
                        <div className="py-16 text-center text-muted-foreground space-y-2">
                            <Inbox className="mx-auto h-12 w-12 text-muted-foreground/30 mb-1" />
                            <p className="text-sm font-bold text-foreground">Không có thông báo nào trong danh mục này</p>
                            <p className="text-xs text-muted-foreground">
                                Các thông báo mới sẽ xuất hiện tại đây ngay khi có hoạt động phát sinh.
                            </p>
                        </div>
                    ) : (
                        filteredList.map((item) => {
                            const isRead = Boolean(item.isRead);
                            return (
                                <div
                                    key={item._id}
                                    onClick={() => handleNotificationClick(item)}
                                    className={`p-4 sm:p-5 transition-all flex items-start justify-between gap-4 cursor-pointer hover:bg-muted/30 ${
                                        !isRead
                                            ? 'bg-orange-500/5 font-medium border-l-4 border-l-orange-500'
                                            : 'opacity-85'
                                    }`}
                                >
                                    <div className="flex items-start gap-3.5 flex-1 min-w-0">
                                        <div className="w-10 h-10 rounded-2xl bg-muted flex items-center justify-center shrink-0 mt-0.5">
                                            {getTypeIcon(item.type)}
                                        </div>

                                        <div className="space-y-1 flex-1 min-w-0">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                                        item.type === 'DISH_DONE'
                                                            ? 'bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300'
                                                            : item.type === 'NEW_ORDER'
                                                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                                            : ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type)
                                                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                                                            : 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300'
                                                    }`}
                                                >
                                                    {item.type === 'DISH_DONE'
                                                        ? '🍽️ Món hoàn tất'
                                                        : item.type === 'NEW_ORDER'
                                                        ? '👨‍🍳 Đơn mới'
                                                        : ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type)
                                                        ? '💳 Thanh toán'
                                                        : '📢 Quản lý'}
                                                </span>

                                                {item.sender?.name && (
                                                    <span className="text-xs text-muted-foreground">
                                                        Từ: <strong className="text-foreground">{item.sender.name}</strong>
                                                    </span>
                                                )}

                                                <span className="text-xs text-muted-foreground">
                                                    · {formatTime(item.createdAt)}
                                                </span>
                                            </div>

                                            <h3 className="text-sm sm:text-base font-bold text-foreground">
                                                {item.title}
                                            </h3>

                                            <p className="text-xs sm:text-sm text-muted-foreground whitespace-pre-line leading-relaxed">
                                                {item.message}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0 pt-0.5">
                                        {!isRead && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    markOneRead(item._id);
                                                }}
                                                className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-500/10 rounded-lg"
                                                title="Đánh dấu đã đọc"
                                            >
                                                <Check className="h-4 w-4" />
                                            </Button>
                                        )}
                                        {isManager && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteNotif(item._id);
                                                }}
                                                className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                                                title="Xóa thông báo"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            );
                        })
                    )}
                </CardContent>
            </Card>
        </section>
    );
}