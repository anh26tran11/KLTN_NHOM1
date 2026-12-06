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
    const [failedAvatars, setFailedAvatars] = useState({});

    const getInitials = (name = '') => {
        const parts = String(name).trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return 'KH';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    };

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
            <Card className="p-4 sm:p-6 flex flex-row justify-between items-center gap-3 sm:gap-4 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs">
                <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <Users className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                            <span className="sm:hidden">
                                Tài khoản khách hàng
                            </span>
                            <span className="hidden sm:inline">
                                Quản lý tài khoản khách hàng
                            </span>
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            <span className="sm:hidden">
                                Tìm kiếm và kiểm soát khóa/mở khóa tài khoản.
                            </span>
                            <span className="hidden sm:inline">
                                Xem danh sách, tìm kiếm và kiểm soát khóa/mở
                                khóa tài khoản khách hàng trên hệ thống
                            </span>
                        </p>
                    </div>
                </div>

                <Button
                    variant="outline"
                    onClick={fetchUsers}
                    disabled={loading}
                    aria-label="Làm mới danh sách tài khoản khách hàng"
                    className="w-10 h-10 p-0 has-[>svg]:px-0 sm:w-auto sm:h-10 sm:px-3.5 sm:has-[>svg]:px-3.5 flex items-center justify-center gap-2 rounded-xl text-xs sm:text-sm font-medium shrink-0 cursor-pointer"
                >
                    <RefreshCw
                        className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${
                            loading ? 'animate-spin text-primary' : ''
                        }`}
                    />
                    <span className="hidden sm:inline">Làm mới</span>
                </Button>
            </Card>

            {/* Quick Stats Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <Users className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 w-full flex flex-col-reverse sm:flex-col gap-1 sm:gap-0.5">
                        <div className="text-2xl font-bold text-foreground leading-tight">
                            {stats.totalAll}
                        </div>
                        <div className="text-xs text-muted-foreground font-medium sm:font-normal leading-snug">
                            Tổng khách hàng
                        </div>
                    </div>
                </div>

                <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <UserCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 w-full flex flex-col-reverse sm:flex-col gap-1 sm:gap-0.5">
                        <div className="text-2xl font-bold text-primary leading-tight">
                            {stats.totalVerified ?? 0}
                        </div>
                        <div className="text-xs text-muted-foreground font-medium sm:font-normal leading-snug">
                            Đã xác thực Email
                        </div>
                    </div>
                </div>

                <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 w-full flex flex-col-reverse sm:flex-col gap-1 sm:gap-0.5">
                        <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
                            {stats.totalActive}
                        </div>
                        <div className="text-xs text-muted-foreground font-medium sm:font-normal leading-snug">
                            Hoạt động
                        </div>
                    </div>
                </div>

                <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                        <UserX className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 w-full flex flex-col-reverse sm:flex-col gap-1 sm:gap-0.5">
                        <div className="text-2xl font-bold text-rose-600 dark:text-rose-400 leading-tight">
                            {stats.totalSuspended}
                        </div>
                        <div className="text-xs text-muted-foreground font-medium sm:font-normal leading-snug">
                            Bị khóa
                        </div>
                    </div>
                </div>
            </div>

            {/* Search and Status Filter Bar */}
            <div className="flex flex-col md:flex-row gap-2 md:gap-3 md:p-4 md:bg-card md:rounded-xl md:border md:border-border/80 md:shadow-xs md:items-center md:justify-between">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder="Tìm tên, email, SĐT..."
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            className="pl-9 sm:pl-10 h-10 rounded-xl text-xs sm:text-sm bg-card md:bg-background border-border/80 shadow-xs md:shadow-none"
                        />
                    </div>

                    <div className="w-[115px] sm:w-44 shrink-0">
                        <Select
                            value={statusFilter}
                            onValueChange={(val) => {
                                setStatusFilter(val);
                                setPage(1);
                            }}
                        >
                            <SelectTrigger
                                aria-label="Lọc trạng thái tài khoản"
                                className="w-full h-10 px-2.5 sm:px-3 text-xs sm:text-sm rounded-xl bg-card md:bg-background border-border/80 shadow-xs md:shadow-none"
                            >
                                <SelectValue placeholder="Tất cả" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">Tất cả</SelectItem>
                                <SelectItem value="Active">
                                    Hoạt động
                                </SelectItem>
                                <SelectItem value="Suspended">
                                    Bị khóa
                                </SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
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
                        className="h-9 md:h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium self-end md:self-auto shrink-0 cursor-pointer"
                    >
                        Đặt lại
                    </Button>
                )}
            </div>

            {/* Mobile Customer Cards */}
            <div className="md:hidden space-y-3">
                {loading ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-10 text-center text-muted-foreground">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2" />
                        <span className="text-xs">
                            Đang tải danh sách tài khoản khách hàng...
                        </span>
                    </div>
                ) : users.length === 0 ? (
                    <div className="bg-card rounded-2xl border border-border/80 shadow-xs px-4 py-10 text-center text-muted-foreground">
                        <Users className="w-8 h-8 mx-auto text-muted-foreground/40 mb-2" />
                        <p className="text-sm font-semibold text-foreground">
                            Không tìm thấy tài khoản khách hàng phù hợp
                        </p>
                        <p className="text-xs mt-1">
                            Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái
                        </p>
                    </div>
                ) : (
                    users.map((u) => {
                        const isLocked = u.status !== 'Active';
                        const showImage =
                            Boolean(u.avatar) && !failedAvatars[u._id];

                        return (
                            <div
                                key={u._id}
                                className="bg-card rounded-2xl border border-border/80 shadow-xs p-3.5"
                            >
                                {/* Top row */}
                                <div className="flex items-start justify-between gap-2.5">
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        {showImage ? (
                                            <img
                                                src={u.avatar}
                                                alt={u.name}
                                                className="w-10 h-10 rounded-full object-cover border border-border/80 shrink-0"
                                                onError={() =>
                                                    setFailedAvatars(
                                                        (prev) => ({
                                                            ...prev,
                                                            [u._id]: true,
                                                        })
                                                    )
                                                }
                                            />
                                        ) : (
                                            <div className="w-10 h-10 rounded-full bg-primary/10 text-primary border border-primary/20 flex items-center justify-center text-xs font-bold shrink-0">
                                                {getInitials(u.name)}
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1">
                                            <div className="font-bold text-sm text-foreground truncate">
                                                {u.name}
                                            </div>
                                            <div
                                                className="text-xs text-muted-foreground truncate mt-0.5"
                                                title={u.email}
                                            >
                                                {u.email}
                                            </div>
                                        </div>
                                    </div>

                                    <span
                                        className={`shrink-0 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                                            isLocked
                                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        }`}
                                    >
                                        {isLocked ? 'Bị khóa' : 'Hoạt động'}
                                    </span>
                                </div>

                                {/* Divider + bottom row */}
                                <div className="border-t border-border/60 pt-2.5 mt-2.5 flex items-center justify-between gap-2">
                                    <span
                                        className={`text-xs truncate min-w-0 ${
                                            u.mobile
                                                ? 'font-medium text-foreground/80'
                                                : 'text-muted-foreground italic'
                                        }`}
                                    >
                                        {u.mobile || 'Chưa có SĐT'}
                                    </span>

                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => openStatusModal(u)}
                                        className={`h-8 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                            isLocked
                                                ? 'border-emerald-500/50 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-300'
                                                : 'border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-300'
                                        }`}
                                    >
                                        {isLocked ? (
                                            <>
                                                <Unlock className="w-3.5 h-3.5" />
                                                <span>Mở khóa</span>
                                            </>
                                        ) : (
                                            <>
                                                <Lock className="w-3.5 h-3.5" />
                                                <span>Khóa</span>
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        );
                    })
                )}
            </div>

            {/* Customer Accounts Table (Desktop) */}
            <div className="hidden md:block bg-card rounded-xl border border-border/80 shadow-xs overflow-hidden">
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
            </div>

            {/* Pagination (Mobile & Desktop) */}
            {totalPages > 1 && (
                <div className="p-3.5 sm:p-4 bg-card rounded-2xl md:rounded-xl border border-border/80 shadow-xs flex items-center justify-between text-xs text-muted-foreground">
                    <div>
                        Trang {page} / {totalPages}
                    </div>
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={page <= 1 || loading}
                            onClick={() => setPage((p) => Math.max(1, p - 1))}
                            className="h-8 text-xs rounded-lg cursor-pointer"
                        >
                            Trước
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            disabled={page >= totalPages || loading}
                            onClick={() =>
                                setPage((p) => Math.min(totalPages, p + 1))
                            }
                            className="h-8 text-xs rounded-lg cursor-pointer"
                        >
                            Sau
                        </Button>
                    </div>
                </div>
            )}

            {/* Lock / Unlock Confirmation Dialog */}
            <Dialog open={statusModalOpen} onOpenChange={setStatusModalOpen}>
                <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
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
