import React, { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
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

    const formatRelativeTime = (value) => {
        if (!value) return '—';
        const diffMs = Date.now() - new Date(value).getTime();
        if (Number.isNaN(diffMs) || diffMs < 0) return formatTime(value);
        const mins = Math.floor(diffMs / 60000);
        if (mins < 1) return 'Vừa xong';
        if (mins < 60) return `${mins} phút trước`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours} giờ trước`;
        const days = Math.floor(hours / 24);
        if (days < 7) return `${days} ngày trước`;
        return formatTime(value);
    };

    const getMobileFooterHint = (item) => {
        const isDishDone =
            item.type === 'DISH_DONE' ||
            item.title?.toLowerCase().includes('món ăn đã xong') ||
            item.title?.toLowerCase().includes('hoàn tất') ||
            item.message?.toLowerCase().includes('đã hoàn tất') ||
            item.message?.toLowerCase().includes('phục vụ cho khách');

        if (isDishDone) {
            if (user?.role === 'USER') {
                return { text: 'Xem đơn hàng của bạn', className: 'text-primary font-semibold' };
            }
            let tableNumber = item.metadata?.tableNumber;
            if (!tableNumber) {
                const match = (item.title + ' ' + item.message).match(/Bàn\s+([A-Za-z0-9_-]+)/i);
                if (match) tableNumber = match[1];
            }
            return {
                text: tableNumber
                    ? `Nhấn để mở POS Bàn ${tableNumber.toUpperCase().trim()}`
                    : 'Nhấn để mở POS phục vụ',
                className: 'text-primary font-semibold',
            };
        }

        if (
            ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type) ||
            item.title?.toLowerCase().includes('sepay') ||
            item.title?.toLowerCase().includes('thanh toán')
        ) {
            const combined = `${item.title || ''} ${item.message || ''}`.toLowerCase();
            if (
                combined.includes('thành công') ||
                combined.includes('đã nhận') ||
                combined.includes('xác nhận')
            ) {
                return {
                    text: 'Đã xác nhận',
                    className: 'text-emerald-600 dark:text-emerald-400 font-semibold',
                };
            }
            return {
                text: user?.role === 'USER' ? 'Xem hóa đơn' : 'Nhấn để mở hóa đơn',
                className: 'text-primary font-semibold',
            };
        }

        if (item.type === 'NEW_ORDER') {
            return {
                text: ['CHEF', 'MANAGER'].includes(user?.role)
                    ? 'Nhấn để mở màn hình Bếp'
                    : 'Nhấn để xem đơn hàng',
                className: 'text-primary font-semibold',
            };
        }

        if (item.type === 'BOOKING' || item.title?.toLowerCase().includes('đặt bàn')) {
            return { text: 'Nhấn để xem đặt bàn', className: 'text-primary font-semibold' };
        }

        return {
            text: item.sender?.name || 'Quản lý nhà hàng',
            className: 'text-muted-foreground font-medium',
        };
    };

    const getTypeIconStyle = (type) => {
        switch (type) {
            case 'DISH_DONE':
                return 'bg-amber-500/15 text-amber-700 dark:text-amber-400';
            case 'NEW_ORDER':
                return 'bg-orange-500/15 text-orange-700 dark:text-orange-400';
            case 'PAYMENT':
            case 'PAYMENT_REQUEST':
                return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400';
            default:
                return 'bg-primary/15 text-primary';
        }
    };

    const getTypeIcon = (type) => {
        switch (type) {
            case 'DISH_DONE':
                return <Utensils size={18} />;
            case 'NEW_ORDER':
                return <ChefHat size={18} />;
            case 'PAYMENT':
            case 'PAYMENT_REQUEST':
                return <CreditCard size={18} />;
            default:
                return <Megaphone size={18} />;
        }
    };

    return (
        <section className="w-full flex flex-col gap-3.5 sm:gap-4 pb-4 min-w-0">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-3.5 sm:p-6 flex flex-row justify-between items-center gap-2.5 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl shadow-xs bg-card w-full min-w-0">
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/15 sm:bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Bell className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                                <span className="sm:hidden">Thông báo</span>
                                <span className="hidden sm:inline">Hộp thông báo</span>
                            </h1>
                            {unreadCount > 0 && (
                                <span className="text-[11px] sm:text-xs font-bold sm:font-semibold px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground sm:bg-primary/15 sm:text-primary sm:border sm:border-primary/25 whitespace-nowrap">
                                    <span className="sm:hidden">{unreadCount} mới</span>
                                    <span className="hidden sm:inline">{unreadCount} chưa đọc</span>
                                </span>
                            )}
                        </div>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            <span className="sm:hidden">
                                {user?.role === 'USER'
                                    ? 'Đơn hàng, hóa đơn và ưu đãi.'
                                    : user?.role === 'CHEF'
                                      ? 'Món mới vào bếp và thông báo.'
                                      : ['WAITER', 'CASHIER'].includes(user?.role)
                                        ? 'Món hoàn tất và hóa đơn.'
                                        : 'Cập nhật bếp, thanh toán và quản lý.'}
                            </span>
                            <span className="hidden sm:inline">
                                {user?.role === 'USER'
                                    ? 'Theo dõi trạng thái đơn hàng, hóa đơn thanh toán và các chương trình từ nhà hàng'
                                    : user?.role === 'CHEF'
                                      ? 'Món mới cần chế biến vào bếp và các thông báo nội bộ'
                                      : ['WAITER', 'CASHIER'].includes(user?.role)
                                        ? 'Món ăn hoàn tất cần bưng ra bàn và hóa đơn thanh toán'
                                        : 'Toàn bộ thông báo hệ thống, món ăn, thanh toán và thông báo nhân sự'}
                            </span>
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={fetchNotifications}
                        disabled={loading}
                        aria-label="Làm mới thông báo"
                        className={`${
                            unreadCount > 0
                                ? 'hidden sm:inline-flex'
                                : 'inline-flex w-10 h-10 has-[>svg]:px-0'
                        } sm:w-auto sm:h-10 sm:px-3.5 sm:has-[>svg]:px-3.5 rounded-xl text-xs sm:text-sm font-medium items-center justify-center gap-2 cursor-pointer border-border/80`}
                    >
                        <RefreshCw className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loading ? 'animate-spin text-primary' : ''}`} />
                        <span className="hidden sm:inline">Làm mới</span>
                    </Button>
                    {unreadCount > 0 && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={markAllRead}
                            className="h-9 sm:h-10 px-3 sm:px-3.5 has-[>svg]:px-3 sm:has-[>svg]:px-3.5 rounded-xl text-xs sm:text-sm font-semibold sm:font-medium text-primary sm:text-emerald-600 sm:dark:text-emerald-400 hover:bg-primary/10 sm:hover:bg-emerald-500/10 flex items-center justify-center gap-1.5 sm:gap-2 border-border/80 sm:border-emerald-500/30 cursor-pointer shrink-0"
                        >
                            <CheckCheck className="w-4 h-4 shrink-0" />
                            <span className="sm:hidden">Đọc tất cả</span>
                            <span className="hidden sm:inline">Đã đọc hết</span>
                        </Button>
                    )}
                </div>
            </Card>

            {/* Category Filter Pills (horizontal scroll on mobile, toolbar on sm+) */}
            <div className="sm:p-4 sm:bg-card sm:rounded-xl sm:border sm:border-border/80 sm:shadow-xs flex items-center min-w-0">
                <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide w-full sm:w-auto sm:pb-0 sm:overflow-visible sm:inline-flex sm:flex-nowrap sm:gap-1 sm:bg-muted sm:p-1 sm:rounded-xl sm:border sm:border-border/60 sm:min-h-11">
                    {roleTabs.map((tab) => {
                        const isActive = filter === tab.key;
                        return (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setFilter(tab.key)}
                                className={`h-9 px-3.5 sm:px-4 rounded-full sm:rounded-lg text-xs sm:text-sm font-semibold border transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                                    isActive
                                        ? 'bg-primary text-primary-foreground border-primary shadow-xs sm:bg-card sm:text-foreground sm:border-border/70'
                                        : 'bg-card text-foreground/80 border-border/80 hover:border-primary/40 hover:text-foreground sm:bg-transparent sm:border-transparent sm:text-muted-foreground'
                                }`}
                            >
                                {tab.icon && <tab.icon className="hidden sm:block h-4 w-4 shrink-0" />}
                                <span className="sm:hidden">
                                    {tab.key === 'ALL'
                                        ? `${tab.label} (${notifications.length})`
                                        : tab.shortLabel || tab.label}
                                </span>
                                <span className="hidden sm:inline">{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Notifications List (stacked cards on mobile, divided Card on sm+) */}
            <div className="space-y-2.5 sm:space-y-0 sm:border sm:border-border/80 sm:rounded-xl sm:shadow-xs sm:overflow-hidden sm:bg-card sm:divide-y sm:divide-border/60">
                {filteredList.length === 0 ? (
                    <div className="py-14 sm:py-16 px-4 text-center text-muted-foreground space-y-2 bg-card border border-border/80 rounded-2xl shadow-xs sm:border-0 sm:rounded-none sm:shadow-none">
                        <Inbox className="mx-auto h-12 w-12 text-muted-foreground/30 mb-1" />
                        <p className="text-sm font-bold text-foreground">Không có thông báo nào trong danh mục này</p>
                        <p className="text-xs text-muted-foreground">
                            Các thông báo mới sẽ xuất hiện tại đây ngay khi có hoạt động phát sinh.
                        </p>
                    </div>
                ) : (
                    filteredList.map((item) => {
                        const isRead = Boolean(item.isRead);
                        const mobileHint = getMobileFooterHint(item);
                        return (
                            <div
                                key={item._id}
                                onClick={() => handleNotificationClick(item)}
                                className={`p-3.5 sm:p-5 rounded-2xl sm:rounded-none border sm:border-0 shadow-xs sm:shadow-none bg-card transition-all cursor-pointer hover:bg-muted/30 ${
                                    !isRead
                                        ? 'border-border/80 border-l-4 border-l-primary sm:bg-primary/5'
                                        : 'border-border/80 opacity-90 sm:opacity-85'
                                }`}
                            >
                                <div className="flex items-start justify-between gap-2.5 sm:gap-4">
                                    <div className="flex items-start gap-3 sm:gap-3.5 flex-1 min-w-0">
                                        <div
                                            className={`w-10 h-10 rounded-xl sm:rounded-2xl flex items-center justify-center shrink-0 mt-0.5 ${getTypeIconStyle(
                                                item.type
                                            )}`}
                                        >
                                            {getTypeIcon(item.type)}
                                        </div>

                                        <div className="space-y-1 flex-1 min-w-0">
                                            {/* Desktop metadata pills */}
                                            <div className="hidden sm:flex items-center gap-2 flex-wrap">
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                                        item.type === 'DISH_DONE'
                                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                                            : item.type === 'NEW_ORDER'
                                                              ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                                              : ['PAYMENT', 'PAYMENT_REQUEST'].includes(item.type)
                                                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                                                : 'bg-primary/15 text-primary'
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

                                            {/* Title + mobile unread dot */}
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                {!isRead && (
                                                    <span
                                                        className="sm:hidden w-2 h-2 rounded-full bg-primary shrink-0"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <h3 className="text-sm sm:text-base font-bold text-foreground truncate sm:whitespace-normal">
                                                    {item.title}
                                                </h3>
                                            </div>

                                            <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 sm:line-clamp-none sm:whitespace-pre-line leading-relaxed">
                                                {item.message}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                        {!isRead && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label="Đánh dấu đã đọc"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    markOneRead(item._id);
                                                }}
                                                className="hidden sm:inline-flex h-8 w-8 has-[>svg]:px-0 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 rounded-lg cursor-pointer"
                                                title="Đánh dấu đã đọc"
                                            >
                                                <Check className="h-4 w-4" />
                                            </Button>
                                        )}
                                        {isManager && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                aria-label="Xóa thông báo"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    deleteNotif(item._id);
                                                }}
                                                className="h-8 w-8 has-[>svg]:px-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg cursor-pointer"
                                                title="Xóa thông báo"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </div>
                                </div>

                                {/* Mobile footer divider & action hint + relative time */}
                                <div className="sm:hidden mt-3 pt-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-xs">
                                    <span className={`truncate ${mobileHint.className}`}>
                                        {mobileHint.text}
                                    </span>
                                    <span className="text-muted-foreground shrink-0">
                                        {formatRelativeTime(item.createdAt)}
                                    </span>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>
        </section>
    );
}