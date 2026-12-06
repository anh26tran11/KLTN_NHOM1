import React, { useState, useEffect, useCallback } from 'react';
import {
    Users,
    UserCheck,
    UserX,
    Search,
    RefreshCw,
    Lock,
    Unlock,
    Mail,
    Phone,
    Calendar,
    CheckCircle,
    XCircle,
    ShieldAlert,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import toast from 'react-hot-toast';
import AxiosToastError from '@/utils/AxiosToastError';
import { format } from 'date-fns';
import defaultAvatar from '@/assets/defaultAvatar.png';

export default function UserManagementPage() {
    const [users, setUsers] = useState([]);
    const [stats, setStats] = useState({
        totalAll: 0,
        totalVerified: 0,
        totalActive: 0,
        totalSuspended: 0,
    });
    const [loading, setLoading] = useState(false);

    // Search & Status Filter (Customer accounts only — no role assignment)
    const [searchInput, setSearchInput] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);

    // Lock / Unlock confirmation modal
    const [statusModalOpen, setStatusModalOpen] = useState(false);
    const [selectedUserForStatus, setSelectedUserForStatus] = useState(null);
    const [updatingStatus, setUpdatingStatus] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchInput.trim());
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput]);

    const fetchUsers = useCallback(async () => {
        try {
            setLoading(true);
            const params = {
                page,
                limit: 20,
            };
            if (debouncedSearch) params.search = debouncedSearch;
            if (statusFilter !== 'ALL') params.status = statusFilter;

            const res = await Axios({
                ...SummaryApi.get_all_users,
                params,
            });

            if (res.data.success) {
                setUsers(res.data.data.users || []);
                setTotalPages(res.data.data.pagination?.totalPages || 1);
                if (res.data.data.stats) {
                    setStats(res.data.data.stats);
                }
            }
        } catch (error) {
            console.error('Error fetching users:', error);
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    }, [page, debouncedSearch, statusFilter]);

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    const openStatusModal = (targetUser) => {
        setSelectedUserForStatus(targetUser);
        setStatusModalOpen(true);
    };

    const handleConfirmToggleStatus = async () => {
        if (!selectedUserForStatus) return;
        const nextStatus =
            selectedUserForStatus.status === 'Active' ? 'Suspended' : 'Active';
        const actionText = nextStatus === 'Suspended' ? 'khóa' : 'mở khóa';

        try {
            setUpdatingStatus(true);
            const res = await Axios({
                ...SummaryApi.update_user_status,
                data: {
                    userId: selectedUserForStatus._id,
                    status: nextStatus,
                },
            });

            if (res.data.success) {
                toast.success(
                    res.data.message || `Đã ${actionText} tài khoản thành công`
                );
                setStatusModalOpen(false);
                setSelectedUserForStatus(null);
                fetchUsers();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setUpdatingStatus(false);
        }
    };

    const getStatusBadge = (status) => {
        if (status === 'Active') {
            return (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <CheckCircle size={12} /> Hoạt động
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                <XCircle size={12} /> Bị khóa
            </span>
        );
    };

    const hasActiveFilters = Boolean(searchInput) || statusFilter !== 'ALL';

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card rounded-xl border border-border/80 shadow-xs">
                <div className="flex items-center gap-3">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <Users className="w-6 h-6" />
                    </div>
                    <div>
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Quản lý tài khoản khách hàng
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Xem danh sách, tìm kiếm và kiểm soát khóa/mở khóa
                            tài khoản khách hàng trên hệ thống
                        </p>
                    </div>
                </div>

                <Button
                    variant="outline"
                    onClick={fetchUsers}
                    disabled={loading}
                    className="h-10 px-3.5 w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
                >
                    <RefreshCw
                        className={`w-3.5 h-3.5 ${
                            loading ? 'animate-spin text-primary' : ''
                        }`}
                    />
                    Làm mới
                </Button>
            </Card>

            {/* Quick Stats Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-foreground leading-tight">
                            {stats.totalAll}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tổng khách hàng
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
                        <UserCheck className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-blue-600 dark:text-blue-400 leading-tight">
                            {stats.totalVerified ?? 0}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Đã xác thực Email
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
                            {stats.totalActive}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Hoạt động
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                        <UserX className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-rose-600 dark:text-rose-400 leading-tight">
                            {stats.totalSuspended}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Bị khóa
                        </div>
                    </div>
                </div>
            </div>

            {/* Search and Status Filter Bar */}
            <div className="p-3.5 sm:p-4 bg-card rounded-xl border border-border/80 shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
                <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                    <Input
                        type="text"
                        placeholder="Tìm kiếm nhanh theo Họ tên, Email hoặc Số điện thoại..."
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        className="pl-10 h-10 rounded-xl text-xs sm:text-sm bg-background"
                    />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="w-full sm:w-48">
                        <Select
                            value={statusFilter}
                            onValueChange={(val) => {
                                setStatusFilter(val);
                                setPage(1);
                            }}
                        >
                            <SelectTrigger className="w-full h-10 text-xs sm:text-sm rounded-xl bg-background">
                                <SelectValue placeholder="Lọc trạng thái" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">
                                    Tất cả trạng thái
                                </SelectItem>
                                <SelectItem value="Active">
                                    Hoạt động
                                </SelectItem>
                                <SelectItem value="Suspended">
                                    Bị khóa
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {hasActiveFilters && (
                        <Button
                            variant="outline"
                            onClick={() => {
                                setSearchInput('');
                                setDebouncedSearch('');
                                setStatusFilter('ALL');
                                setPage(1);
                            }}
                            className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
                        >
                            Đặt lại
                        </Button>
                    )}
                </div>
            </div>

            {/* Customer Accounts Table */}
            <div className="bg-card rounded-xl border border-border/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[11px] font-bold">
                            <tr>
                                <th className="px-4 py-3">Khách hàng</th>
                                <th className="px-4 py-3">Liên hệ</th>
                                <th className="px-4 py-3">Xác thực Email</th>
                                <th className="px-4 py-3">Trạng thái</th>
                                <th className="px-4 py-3">Ngày tạo</th>
                                <th className="px-4 py-3 text-right">
                                    Thao tác
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                            {loading ? (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="px-4 py-12 text-center text-muted-foreground"
                                    >
                                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2" />
                                        <span>
                                            Đang tải danh sách tài khoản khách
                                            hàng...
                                        </span>
                                    </td>
                                </tr>
                            ) : users.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={6}
                                        className="px-4 py-12 text-center text-muted-foreground"
                                    >
                                        <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                                        <p className="font-semibold text-foreground">
                                            Không tìm thấy tài khoản khách hàng
                                            phù hợp
                                        </p>
                                        <p className="text-xs mt-1">
                                            Thử thay đổi từ khóa tìm kiếm hoặc
                                            bộ lọc trạng thái
                                        </p>
                                    </td>
                                </tr>
                            ) : (
                                users.map((u) => {
                                    const isLocked = u.status !== 'Active';

                                    return (
                                        <tr
                                            key={u._id}
                                            className="hover:bg-muted/30 transition-colors"
                                        >
                                            {/* User Info */}
                                            <td className="px-4 py-3.5">
                                                <div className="flex items-center gap-3">
                                                    <img
                                                        src={
                                                            u.avatar ||
                                                            defaultAvatar
                                                        }
                                                        alt={u.name}
                                                        className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                                                        onError={(e) => {
                                                            e.target.src =
                                                                defaultAvatar;
                                                        }}
                                                    />
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-foreground truncate">
                                                            {u.name}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground truncate">
                                                            ID:{' '}
                                                            {u._id.slice(-6)}
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Contact */}
                                            <td className="px-4 py-3.5">
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-1 text-xs text-foreground/90">
                                                        <Mail
                                                            size={12}
                                                            className="text-muted-foreground shrink-0"
                                                        />
                                                        <span
                                                            className="truncate max-w-[220px]"
                                                            title={u.email}
                                                        >
                                                            {u.email}
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                                        <Phone
                                                            size={12}
                                                            className="shrink-0"
                                                        />
                                                        <span>
                                                            {u.mobile ||
                                                                'Chưa cập nhật'}
                                                        </span>
                                                    </div>
                                                </div>
                                            </td>

                                            {/* Verify Email */}
                                            <td className="px-4 py-3.5 whitespace-nowrap">
                                                {u.verify_email ? (
                                                    <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                                                        <CheckCircle
                                                            size={13}
                                                        />{' '}
                                                        Đã xác thực
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 text-xs text-amber-500 font-medium">
                                                        <ShieldAlert
                                                            size={13}
                                                        />{' '}
                                                        Chưa xác thực
                                                    </span>
                                                )}
                                            </td>

                                            {/* Status */}
                                            <td className="px-4 py-3.5 whitespace-nowrap">
                                                {getStatusBadge(u.status)}
                                            </td>

                                            {/* Created At */}
                                            <td className="px-4 py-3.5 whitespace-nowrap text-xs text-muted-foreground">
                                                <div className="flex items-center gap-1">
                                                    <Calendar size={12} />
                                                    {u.createdAt
                                                        ? format(
                                                              new Date(
                                                                  u.createdAt
                                                              ),
                                                              'dd/MM/yyyy'
                                                          )
                                                        : '—'}
                                                </div>
                                            </td>

                                            {/* Actions: Only Lock / Unlock */}
                                            <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                                <div className="flex items-center justify-end">
                                                    <Button
                                                        variant={
                                                            isLocked
                                                                ? 'outline'
                                                                : 'destructive'
                                                        }
                                                        size="sm"
                                                        onClick={() =>
                                                            openStatusModal(u)
                                                        }
                                                        className={`h-8 px-3 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer ${
                                                            isLocked
                                                                ? 'border-emerald-500 text-emerald-600 hover:bg-emerald-500/10'
                                                                : 'bg-rose-600 hover:bg-rose-700 text-white'
                                                        }`}
                                                    >
                                                        {isLocked ? (
                                                            <>
                                                                <Unlock
                                                                    size={13}
                                                                />{' '}
                                                                Mở khóa
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Lock
                                                                    size={13}
                                                                />{' '}
                                                                Khóa
                                                            </>
                                                        )}
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                    <div className="p-4 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
                        <div>
                            Trang {page} / {totalPages}
                        </div>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page <= 1 || loading}
                                onClick={() =>
                                    setPage((p) => Math.max(1, p - 1))
                                }
                                className="h-8 text-xs"
                            >
                                Trước
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={page >= totalPages || loading}
                                onClick={() =>
                                    setPage((p) =>
                                        Math.min(totalPages, p + 1)
                                    )
                                }
                                className="h-8 text-xs"
                            >
                                Sau
                            </Button>
                        </div>
                    </div>
                )}
            </div>

            {/* Lock / Unlock Confirmation Dialog */}
            <Dialog open={statusModalOpen} onOpenChange={setStatusModalOpen}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {selectedUserForStatus?.status === 'Active'
                                ? 'Xác nhận khóa tài khoản khách hàng'
                                : 'Xác nhận mở khóa tài khoản khách hàng'}
                        </DialogTitle>
                        <DialogDescription>
                            {selectedUserForStatus?.status === 'Active' ? (
                                <>
                                    Bạn có chắc chắn muốn khóa tài khoản của{' '}
                                    <span className="font-bold text-foreground">
                                        {selectedUserForStatus?.name}
                                    </span>{' '}
                                    ({selectedUserForStatus?.email})?
                                    <span className="block mt-2 p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-medium">
                                        Lưu ý bảo mật: Tài khoản bị khóa sẽ lập
                                        tức bị hủy phiên đăng nhập hiện tại
                                        (Token revoked) và không thể tiếp tục
                                        thực hiện bất kỳ thao tác nào trên hệ
                                        thống.
                                    </span>
                                </>
                            ) : (
                                <>
                                    Khôi phục quyền đăng nhập và truy cập hệ
                                    thống cho tài khoản{' '}
                                    <span className="font-bold text-foreground">
                                        {selectedUserForStatus?.name}
                                    </span>{' '}
                                    ({selectedUserForStatus?.email})?
                                </>
                            )}
                        </DialogDescription>
                    </DialogHeader>

                    <DialogFooter className="gap-3 pt-2 sm:gap-3">
                        <Button
                            variant="outline"
                            onClick={() => setStatusModalOpen(false)}
                            disabled={updatingStatus}
                            className="h-10 px-5 rounded-xl cursor-pointer"
                        >
                            Hủy bỏ
                        </Button>
                        <Button
                            variant={
                                selectedUserForStatus?.status === 'Active'
                                    ? 'destructive'
                                    : 'default'
                            }
                            onClick={handleConfirmToggleStatus}
                            disabled={updatingStatus}
                            className={
                                selectedUserForStatus?.status === 'Active'
                                    ? 'h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer'
                                    : 'h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer'
                            }
                        >
                            {updatingStatus
                                ? 'Đang xử lý...'
                                : selectedUserForStatus?.status === 'Active'
                                ? 'Khóa & Thu hồi phiên'
                                : 'Mở khóa tài khoản'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </section>
    );
}
