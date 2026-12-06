import React, { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import ConfirmBox from '@/components/ConfirmBox';
import {
    Send,
    Users,
    Megaphone,
    ChefHat,
    Utensils,
    UserCheck,
    Globe,
    Bell,
    Sparkles,
    Trash2,
    Clock,
    RefreshCw,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { formatTime } from '../utils/formatTime';

export default function NotificationManagementPage() {
    const user = useSelector((state) => state.user);
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');
    const [targetType, setTargetType] = useState('ALL_STAFF');
    const [recipientId, setRecipientId] = useState('');
    const [employeeFilterRole, setEmployeeFilterRole] = useState('ALL');
    const [employees, setEmployees] = useState([]);
    const [history, setHistory] = useState([]);
    const [loadingEmployees, setLoadingEmployees] = useState(false);
    const [loadingHistory, setLoadingHistory] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [deletingId, setDeletingId] = useState(null);

    const templates = [
        {
            title: 'Họp giao ban đầu ca',
            msg: 'Toàn bộ nhân viên có mặt trước 15 phút tại sảnh chính để phân công công việc ca làm hôm nay.',
        },
        {
            title: 'Chú ý an toàn vệ sinh thực phẩm',
            msg: 'Nhắc nhở toàn bộ bộ phận bếp và phục vụ tuân thủ nghiêm ngặt quy trình vệ sinh và đeo găng tay khi chế biến.',
        },
        {
            title: 'Món đặc biệt hôm nay (Daily Special)',
            msg: 'Hôm nay nhà hàng áp dụng ưu đãi đặc biệt cho set Lẩu Hải Sản. Nhân viên phục vụ tích cực tư vấn cho khách hàng.',
        },
        {
            title: 'Khẩn: Bếp chuẩn bị đơn đoàn lớn',
            msg: 'Bếp chú ý có bàn tiệc 20 khách đến lúc 19:00, vui lòng chuẩn bị sơ chế trước các món khai vị.',
        },
    ];

    const fetchEmployees = useCallback(async () => {
        try {
            setLoadingEmployees(true);
            const res = await Axios({
                ...SummaryApi.get_all_employees,
                params: { includeManagers: 'true' },
            });
            if (res.data.success) {
                const staffList = (res.data.data || []).filter((emp) =>
                    ['WAITER', 'CHEF', 'CASHIER', 'MANAGER'].includes(emp.role)
                );
                setEmployees(staffList);
            }
        } catch (error) {
            console.error('Error fetching employees:', error);
            toast.error('Không thể tải danh sách nhân viên');
        } finally {
            setLoadingEmployees(false);
        }
    }, []);

    const fetchHistory = useCallback(async () => {
        try {
            setLoadingHistory(true);
            const res = await Axios({
                ...SummaryApi.get_my_notifications,
            });
            if (res.data.success) {
                const items = res.data.data.items || [];
                const announcements = items.filter(
                    (item) =>
                        item.type === 'ANNOUNCEMENT' ||
                        String(item.sender?._id) === String(user?._id)
                );
                setHistory(announcements);
            }
        } catch (error) {
            console.error('Error fetching history:', error);
        } finally {
            setLoadingHistory(false);
        }
    }, [user?._id]);

    useEffect(() => {
        fetchEmployees();
        fetchHistory();
    }, [fetchEmployees, fetchHistory]);

    const handleApplyTemplate = (tmpl) => {
        setTitle(tmpl.title);
        setMessage(tmpl.msg);
    };

    const handleSend = async (e) => {
        e.preventDefault();
        if (!title.trim() || !message.trim()) {
            toast.error('Vui lòng nhập đầy đủ tiêu đề và nội dung thông báo');
            return;
        }

        if (targetType === 'USER' && !recipientId) {
            toast.error('Vui lòng chọn đích danh nhân viên nhận thông báo');
            return;
        }

        try {
            setSubmitting(true);
            const payload = {
                title: title.trim(),
                message: message.trim(),
                type: 'ANNOUNCEMENT',
                targetRole: targetType === 'USER' ? 'USER' : targetType,
                recipientId: targetType === 'USER' ? recipientId : null,
            };

            const res = await Axios({
                ...SummaryApi.send_notification,
                data: payload,
            });

            if (res.data.success) {
                toast.success('Đã phát thông báo thành công!');
                setTitle('');
                setMessage('');
                setRecipientId('');
                fetchHistory();
            }
        } catch (error) {
            console.error('Error sending notification:', error);
            toast.error(
                error.response?.data?.message || 'Không thể gửi thông báo'
            );
        } finally {
            setSubmitting(false);
        }
    };

    const confirmDeleteNotification = async () => {
        if (!deletingId) return;
        try {
            const res = await Axios({
                url: SummaryApi.delete_notification.url.replace(
                    ':id',
                    deletingId
                ),
                method: SummaryApi.delete_notification.method,
            });
            if (res.data.success) {
                toast.success('Đã xóa thông báo');
                setHistory((prev) =>
                    prev.filter((item) => item._id !== deletingId)
                );
                setDeletingId(null);
            }
        } catch (error) {
            console.error('Error deleting notification:', error);
            toast.error('Không thể xóa thông báo');
        }
    };

    const targetOptions = [
        {
            key: 'ALL_STAFF',
            label: 'Toàn bộ nhân viên (Nội bộ)',
            desc: 'Nhân viên phục vụ, Thu ngân & Đầu bếp',
            icon: Users,
        },
        {
            key: 'USER',
            label: 'Gửi riêng từng nhân viên',
            desc: 'Chọn đích danh 1 nhân sự cụ thể',
            icon: UserCheck,
        },
        {
            key: 'CHEF',
            label: 'Chỉ bộ phận Bếp (Chef)',
            desc: 'Đầu bếp chính & Phụ bếp',
            icon: ChefHat,
        },
        {
            key: 'STAFF',
            label: 'Chỉ Phục vụ & Thu ngân',
            desc: 'Nhân viên chạy bàn & Thu ngân',
            icon: Utensils,
        },
        {
            key: 'ALL',
            label: 'Toàn hệ thống (Công khai)',
            desc: 'Cả Khách hàng & Nhân viên',
            icon: Globe,
        },
    ];

    const filteredEmployees = employees.filter((emp) => {
        if (employeeFilterRole === 'ALL') return true;
        return emp.role === employeeFilterRole;
    });

    const getRoleNameInVietnamese = (role) => {
        switch (role) {
            case 'CHEF':
                return 'Đầu bếp';
            case 'WAITER':
                return 'Phục vụ';
            case 'CASHIER':
                return 'Thu ngân';
            case 'MANAGER':
                return 'Quản lý';
            default:
                return role;
        }
    };

    const selectedEmployee = employees.find((e) => e._id === recipientId);

    return (
        <section className="w-full flex-1 flex flex-col gap-3.5 sm:gap-4 pb-4 min-w-0">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-4 sm:p-6 border-border/80 shadow-xs bg-card rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Megaphone className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Quản lý & Phát thông báo nhân sự
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Phát thông báo tức thời tới toàn bộ nhân sự nhà hàng
                            hoặc gửi riêng cho từng bộ phận / cá nhân
                        </p>
                    </div>
                </div>

                <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                        fetchEmployees();
                        fetchHistory();
                    }}
                    disabled={loadingHistory}
                    className="h-10 px-3.5 w-full sm:w-auto rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                    <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin text-primary' : ''}`}
                    />
                    Làm mới
                </Button>
            </Card>

            {/* Full-Width 2-Column Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 flex-1 items-stretch">
                {/* Left: Compose Form */}
                <Card className="lg:col-span-7 p-4 sm:p-5 border-border/80 shadow-xs bg-card rounded-xl flex flex-col justify-between">
                    <form
                        onSubmit={handleSend}
                        className="flex flex-col gap-3.5 h-full justify-between"
                    >
                        <div className="space-y-3.5">
                            {/* Target selector */}
                            <div>
                                <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
                                    1. Chọn đối tượng nhận thông báo
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                                    {targetOptions.map((opt) => {
                                        const Icon = opt.icon;
                                        const isSelected =
                                            targetType === opt.key;
                                        return (
                                            <div
                                                key={opt.key}
                                                onClick={() =>
                                                    setTargetType(opt.key)
                                                }
                                                className={`p-2.5 rounded-xl border cursor-pointer transition-all flex items-center gap-2.5 ${
                                                    isSelected
                                                        ? 'border-orange-500 bg-orange-500/10 shadow-xs ring-1 ring-orange-500/30'
                                                        : 'border-border bg-background/40 hover:bg-muted/40'
                                                }`}
                                            >
                                                <div
                                                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                                        isSelected
                                                            ? 'bg-orange-600 text-white'
                                                            : 'bg-muted text-muted-foreground'
                                                    }`}
                                                >
                                                    <Icon size={16} />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="font-bold text-xs text-foreground truncate">
                                                        {opt.label}
                                                    </div>
                                                    <div className="text-[10px] text-muted-foreground truncate">
                                                        {opt.desc}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Specific Employee Selector */}
                            {targetType === 'USER' && (
                                <div className="p-3.5 bg-muted/30 rounded-xl border border-orange-500/30 space-y-2.5 animate-in fade-in duration-150">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <label className="text-xs font-bold text-foreground">
                                            2. Chọn nhân viên cụ thể{' '}
                                            <span className="text-red-500">
                                                *
                                            </span>
                                        </label>
                                        <div className="flex items-center gap-1">
                                            {[
                                                {
                                                    role: 'ALL',
                                                    label: 'Tất cả',
                                                },
                                                {
                                                    role: 'WAITER',
                                                    label: 'Phục vụ',
                                                },
                                                {
                                                    role: 'CHEF',
                                                    label: 'Đầu bếp',
                                                },
                                                {
                                                    role: 'CASHIER',
                                                    label: 'Thu ngân',
                                                },
                                            ].map((btn) => (
                                                <button
                                                    key={btn.role}
                                                    type="button"
                                                    onClick={() =>
                                                        setEmployeeFilterRole(
                                                            btn.role
                                                        )
                                                    }
                                                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                                                        employeeFilterRole ===
                                                        btn.role
                                                            ? 'bg-orange-600 text-white'
                                                            : 'bg-muted text-muted-foreground hover:text-foreground'
                                                    }`}
                                                >
                                                    {btn.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {loadingEmployees ? (
                                        <div className="text-xs text-muted-foreground py-2 text-center">
                                            Đang tải danh sách nhân viên…
                                        </div>
                                    ) : (
                                        <Select
                                            value={recipientId}
                                            onValueChange={setRecipientId}
                                        >
                                            <SelectTrigger className="w-full h-10 rounded-xl bg-background text-xs sm:text-sm">
                                                <SelectValue
                                                    placeholder={`Chọn nhân viên nhận thông báo (${filteredEmployees.length} nhân sự)`}
                                                />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {filteredEmployees.map(
                                                    (emp) => (
                                                        <SelectItem
                                                            key={emp._id}
                                                            value={emp._id}
                                                        >
                                                            {emp.role === 'CHEF'
                                                                ? '👨‍🍳 '
                                                                : emp.role ===
                                                                    'CASHIER'
                                                                  ? '💳 '
                                                                  : '🍽️ '}
                                                            {emp.name} (
                                                            {getRoleNameInVietnamese(
                                                                emp.role
                                                            )}{' '}
                                                            • {emp.email})
                                                        </SelectItem>
                                                    )
                                                )}
                                            </SelectContent>
                                        </Select>
                                    )}
                                </div>
                            )}

                            {/* Quick Template Buttons */}
                            <div>
                                <label className="text-xs font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
                                    <Sparkles
                                        size={13}
                                        className="text-orange-500"
                                    />{' '}
                                    Mẫu thông báo gợi ý nhanh:
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                    {templates.map((t, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() =>
                                                handleApplyTemplate(t)
                                            }
                                            className="text-[11px] bg-muted/50 hover:bg-muted text-foreground px-2.5 py-1 rounded-lg border border-border font-medium transition-colors cursor-pointer"
                                        >
                                            {t.title}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Title Input */}
                            <div>
                                <label className="block text-xs font-bold text-foreground mb-1.5">
                                    Tiêu đề thông báo{' '}
                                    <span className="text-red-500">*</span>
                                </label>
                                <Input
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder="VD: Họp giao ban đầu ca / Chú ý vệ sinh an toàn thực phẩm"
                                    className="h-10 text-xs sm:text-sm rounded-xl bg-background"
                                    required
                                />
                            </div>

                            {/* Message Textarea */}
                            <div>
                                <label className="block text-xs font-bold text-foreground mb-1.5">
                                    Nội dung chi tiết{' '}
                                    <span className="text-red-500">*</span>
                                </label>
                                <Textarea
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    placeholder="Nhập nội dung thông điệp gửi tới các bộ phận hoặc nhân viên..."
                                    rows={5}
                                    className="text-xs sm:text-sm rounded-xl bg-background min-h-[120px]"
                                    required
                                />
                            </div>
                        </div>

                        {/* Submit Button */}
                        <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-3">
                            <span className="text-[11px] text-muted-foreground hidden sm:inline">
                                Phát âm thanh chuông tức thời tới thiết bị nhân
                                sự đang trực tuyến
                            </span>
                            <Button
                                type="submit"
                                disabled={submitting}
                                className="h-10 w-full sm:w-auto justify-center bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs sm:text-sm px-6 shadow-md shadow-orange-600/20 flex items-center gap-2 rounded-xl sm:ml-auto cursor-pointer"
                            >
                                <Send size={15} />
                                {submitting
                                    ? 'Đang phát thông báo…'
                                    : 'Gửi thông báo ngay'}
                            </Button>
                        </div>
                    </form>
                </Card>

                {/* Right: Live Preview & Sent History */}
                <div className="lg:col-span-5 flex flex-col gap-2.5">
                    {/* Live Preview */}
                    <Card className="p-4 border-border/80 shadow-xs bg-card rounded-xl space-y-2.5">
                        <div className="flex items-center justify-between pb-2 border-b border-border/60">
                            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <Bell size={14} className="text-orange-500" />{' '}
                                Xem trước trên máy nhân viên
                            </span>
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full font-semibold">
                                Realtime
                            </span>
                        </div>

                        <div className="p-3.5 rounded-xl border border-orange-500/30 bg-orange-500/5 space-y-1.5">
                            <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-orange-500/15 text-orange-600">
                                    📢 Quản lý
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                    Vừa xong
                                </span>
                            </div>

                            <h4 className="font-bold text-sm text-foreground">
                                {title.trim() ||
                                    'Tiêu đề thông báo của bạn...'}
                            </h4>

                            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                                {message.trim() ||
                                    'Nội dung thông báo sẽ hiển thị ở đây như trên giao diện nhân viên nhận được.'}
                            </p>

                            <div className="pt-2 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
                                <span className="truncate pr-2">
                                    Gửi tới:{' '}
                                    <strong className="text-foreground">
                                        {targetType === 'USER'
                                            ? selectedEmployee
                                                ? selectedEmployee.name
                                                : 'Chưa chọn nhân viên'
                                            : targetOptions.find(
                                                  (t) => t.key === targetType
                                              )?.label}
                                    </strong>
                                </span>
                                <span className="text-orange-600 font-semibold shrink-0">
                                    Chưa đọc
                                </span>
                            </div>
                        </div>
                    </Card>

                    {/* History Card */}
                    <Card className="p-4 border-border/80 shadow-xs bg-card rounded-xl flex-1 flex flex-col gap-2.5 min-h-[260px]">
                        <div className="flex items-center justify-between pb-2 border-b border-border/60 shrink-0">
                            <span className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                                <Clock size={14} className="text-orange-500" />{' '}
                                Đã phát gần đây ({history.length})
                            </span>
                            <button
                                type="button"
                                onClick={fetchHistory}
                                className="p-1 hover:bg-muted rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                title="Làm mới lịch sử"
                            >
                                <RefreshCw
                                    size={13}
                                    className={
                                        loadingHistory ? 'animate-spin' : ''
                                    }
                                />
                            </button>
                        </div>

                        <div className="space-y-2 flex-1 max-h-[380px] overflow-y-auto pr-1 scrollbarCustom">
                            {loadingHistory ? (
                                <div className="text-xs text-muted-foreground py-6 text-center">
                                    Đang tải lịch sử…
                                </div>
                            ) : history.length === 0 ? (
                                <div className="text-xs text-muted-foreground py-8 text-center">
                                    Chưa có thông báo nào được phát.
                                </div>
                            ) : (
                                history.map((item) => (
                                    <div
                                        key={item._id}
                                        className="p-3 rounded-xl border border-border bg-background/40 hover:border-orange-500/30 transition-all space-y-1.5 text-xs"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold text-foreground truncate">
                                                {item.title}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setDeletingId(item._id)
                                                }
                                                className="text-muted-foreground hover:text-rose-500 p-1 rounded transition-colors cursor-pointer shrink-0"
                                                title="Xóa thông báo"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>

                                        <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                                            {item.message}
                                        </p>

                                        <div className="flex items-center justify-between pt-1 border-t border-border/40 text-[10px] text-muted-foreground">
                                            <span className="px-2 py-0.5 rounded-md bg-orange-500/10 text-orange-600 font-semibold">
                                                {item.recipient
                                                    ? `Gửi riêng: ${item.recipient.name || 'Nhân viên'}`
                                                    : item.targetRole ===
                                                        'ALL_STAFF'
                                                      ? 'Toàn bộ nhân viên'
                                                      : item.targetRole ===
                                                          'CHEF'
                                                        ? 'Bộ phận Bếp'
                                                        : item.targetRole ===
                                                            'STAFF'
                                                          ? 'Phục vụ & Thu ngân'
                                                          : 'Toàn hệ thống'}
                                            </span>
                                            <span>
                                                {formatTime(item.createdAt)}
                                            </span>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </Card>
                </div>
            </div>

            {deletingId && (
                <ConfirmBox
                    open={Boolean(deletingId)}
                    close={() => setDeletingId(null)}
                    cancel={() => setDeletingId(null)}
                    confirm={confirmDeleteNotification}
                    title="Xác nhận xóa thông báo"
                    message="Bạn có chắc chắn muốn xóa thông báo này khỏi lịch sử?"
                    confirmText="Xóa"
                    cancelText="Hủy bỏ"
                />
            )}
        </section>
    );
}
