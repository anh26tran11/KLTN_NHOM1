import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import {
    TicketPercent,
    Plus,
    RefreshCw,
    Search,
    FileDown,
    CheckCircle2,
    Clock,
    AlertCircle,
    Edit3,
    Trash2,
    BarChart3,
    ListFilter,
    Copy,
    Sparkles,
    Power,
    PowerOff,
    ChevronLeft,
    ChevronRight,
    ArrowUpDown,
} from 'lucide-react';
import AddVoucher from '../components/AddVoucher';
import EditVoucher from '../components/EditVoucher';
import VoucherAnalytics from '../components/VoucherAnalytics';
import ConfirmBox from '../components/ConfirmBox';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import successAlert from '../utils/successAlert';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

const removeVietnameseTones = (str = '') => {
    return String(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D');
};

const PAGE_SIZE = 10;

const VoucherPage = () => {
    const [activeTab, setActiveTab] = useState('list'); // 'list' | 'analytics'

    const [openUploadVoucher, setOpenUploadVoucher] = useState(false);
    const [openEditVoucher, setOpenEditVoucher] = useState(false);
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);

    // Search, Filter & Sort states
    const [searchTerm, setSearchTerm] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [typeFilter, setTypeFilter] = useState('all');
    const [sortField, setSortField] = useState('createdAt');
    const [sortOrder, setSortOrder] = useState('desc');
    const [currentPage, setCurrentPage] = useState(1);

    // Selection & Bulk action states
    const [selectedVouchers, setSelectedVouchers] = useState([]);
    const [editFormData, setEditFormData] = useState(null);
    const [openConfirmBoxDelete, setOpenConfirmBoxDelete] = useState(false);
    const [openConfirmBulkDeleteBox, setOpenConfirmBulkDeleteBox] =
        useState(false);
    const [openConfirmBulkStatusUpdateBox, setOpenConfirmBulkStatusUpdateBox] =
        useState(false);
    const [pendingStatus, setPendingStatus] = useState(null);
    const [deleteVoucher, setDeleteVoucher] = useState({ _id: '', code: '' });

    // Check and deactivate expired vouchers automatically
    const checkAndUpdateExpiredVouchers = useCallback(async (vouchers) => {
        try {
            const now = new Date();
            const expiredVouchers = vouchers.filter(
                (voucher) => new Date(voucher.endDate) < now && voucher.isActive
            );

            if (expiredVouchers.length === 0) {
                return vouchers;
            }

            const expiredVoucherIds = expiredVouchers.map(
                (voucher) => voucher._id
            );

            await Axios({
                ...SummaryApi.bulk_update_vouchers_status,
                data: {
                    voucherIds: expiredVoucherIds,
                    isActive: false,
                },
            });

            return vouchers.map((voucher) => ({
                ...voucher,
                isActive: expiredVoucherIds.includes(voucher._id)
                    ? false
                    : voucher.isActive,
            }));
        } catch (error) {
            console.error('Error updating expired vouchers:', error);
            return vouchers;
        }
    }, []);

    const fetchVoucher = useCallback(async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_all_voucher,
            });

            const { data: responseData } = response;
            if (responseData.success) {
                const updatedVouchers = await checkAndUpdateExpiredVouchers(
                    responseData.data || []
                );
                setData(updatedVouchers);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    }, [checkAndUpdateExpiredVouchers]);

    useEffect(() => {
        fetchVoucher();
    }, [fetchVoucher]);

    // Summary stats
    const stats = useMemo(() => {
        const now = new Date();
        const total = data.length;
        const applying = data.filter(
            (v) =>
                v.isActive &&
                new Date(v.startDate) <= now &&
                new Date(v.endDate) >= now
        ).length;
        const upcoming = data.filter(
            (v) => new Date(v.startDate) > now
        ).length;
        const expiredOrInactive = data.filter(
            (v) => !v.isActive || new Date(v.endDate) < now
        ).length;

        return { total, applying, upcoming, expiredOrInactive };
    }, [data]);

    // Filtered & Sorted data
    const filteredData = useMemo(() => {
        const now = new Date();
        let result = [...data];

        if (statusFilter === 'active') {
            result = result.filter((voucher) => voucher.isActive === true);
        } else if (statusFilter === 'inactive') {
            result = result.filter((voucher) => voucher.isActive === false);
        } else if (statusFilter === 'applying') {
            result = result.filter(
                (voucher) =>
                    voucher.isActive &&
                    new Date(voucher.startDate) <= now &&
                    new Date(voucher.endDate) >= now
            );
        } else if (statusFilter === 'expired') {
            result = result.filter(
                (voucher) => new Date(voucher.endDate) < now
            );
        } else if (statusFilter === 'upcoming') {
            result = result.filter(
                (voucher) => new Date(voucher.startDate) > now
            );
        }

        if (typeFilter === 'percentage') {
            result = result.filter(
                (voucher) => voucher.discountType === 'percentage'
            );
        } else if (typeFilter === 'fixed') {
            result = result.filter(
                (voucher) => voucher.discountType === 'fixed'
            );
        }

        if (searchTerm.trim()) {
            const searchLower = searchTerm.trim().toLowerCase();
            result = result.filter(
                (voucher) =>
                    (voucher.code || '').toLowerCase().includes(searchLower) ||
                    (voucher.name || '').toLowerCase().includes(searchLower) ||
                    (voucher.description || '')
                        .toLowerCase()
                        .includes(searchLower)
            );
        }

        result.sort((a, b) => {
            let valA = a[sortField];
            let valB = b[sortField];

            if (
                sortField === 'startDate' ||
                sortField === 'endDate' ||
                sortField === 'createdAt'
            ) {
                valA = valA ? new Date(valA).getTime() : 0;
                valB = valB ? new Date(valB).getTime() : 0;
            } else if (typeof valA === 'string') {
                valA = valA.toLowerCase();
                valB = (valB || '').toLowerCase();
            } else {
                valA = Number(valA) || 0;
                valB = Number(valB) || 0;
            }

            if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
            if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [data, statusFilter, typeFilter, searchTerm, sortField, sortOrder]);

    // Reset page & clean stale selections when filter/data changes
    useEffect(() => {
        setCurrentPage(1);
    }, [statusFilter, typeFilter, searchTerm]);

    useEffect(() => {
        const validIds = new Set(filteredData.map((v) => v._id));
        setSelectedVouchers((prev) => prev.filter((id) => validIds.has(id)));
    }, [filteredData]);

    const totalPages = Math.max(1, Math.ceil(filteredData.length / PAGE_SIZE));
    const paginatedData = useMemo(() => {
        const safePage = Math.min(currentPage, totalPages);
        const startIdx = (safePage - 1) * PAGE_SIZE;
        return filteredData.slice(startIdx, startIdx + PAGE_SIZE);
    }, [filteredData, currentPage, totalPages]);

    const isAllCurrentPageSelected =
        paginatedData.length > 0 &&
        paginatedData.every((v) => selectedVouchers.includes(v._id));

    const handleSelectAllPage = (e) => {
        const checked = e.target.checked;
        const pageIds = paginatedData.map((v) => v._id);
        if (checked) {
            setSelectedVouchers((prev) =>
                Array.from(new Set([...prev, ...pageIds]))
            );
        } else {
            setSelectedVouchers((prev) =>
                prev.filter((id) => !pageIds.includes(id))
            );
        }
    };

    const handleSelectRow = (id) => {
        setSelectedVouchers((prev) =>
            prev.includes(id)
                ? prev.filter((item) => item !== id)
                : [...prev, id]
        );
    };

    const handleSort = (field) => {
        if (sortField === field) {
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortField(field);
            setSortOrder('asc');
        }
    };

    const resetFilters = () => {
        setStatusFilter('all');
        setTypeFilter('all');
        setSearchTerm('');
    };

    const hasActiveFilters =
        Boolean(searchTerm.trim()) ||
        statusFilter !== 'all' ||
        typeFilter !== 'all';

    const copyVoucherCode = (code) => {
        navigator.clipboard?.writeText(code);
        toast.success(`Đã sao chép mã ${code}`);
    };

    const getTimeBadge = (startDate, endDate) => {
        const now = new Date();
        const start = new Date(startDate);
        const end = new Date(endDate);

        if (now < start) {
            return (
                <span className="px-2.5 py-0.5 inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25 whitespace-nowrap">
                    <Clock size={11} /> Sắp diễn ra
                </span>
            );
        }
        if (now > end) {
            return (
                <span className="px-2.5 py-0.5 inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 whitespace-nowrap">
                    <AlertCircle size={11} /> Đã hết hạn
                </span>
            );
        }
        return (
            <span className="px-2.5 py-0.5 inline-flex items-center gap-1 text-[11px] font-semibold rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 whitespace-nowrap">
                <CheckCircle2 size={11} /> Đang áp dụng
            </span>
        );
    };

    const handleToggleStatus = async (voucher) => {
        try {
            const response = await Axios({
                ...SummaryApi.update_voucher,
                data: {
                    ...voucher,
                    isActive: !voucher.isActive,
                },
            });

            if (response.data.success) {
                successAlert(response.data.message);
                fetchVoucher();
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleDeleteVoucher = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_voucher,
                data: { _id: deleteVoucher._id },
            });

            if (response.data.success) {
                successAlert('Xóa mã giảm giá thành công');
                setOpenConfirmBoxDelete(false);
                fetchVoucher();
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleBulkDelete = async () => {
        if (selectedVouchers.length === 0) return;

        try {
            const response = await Axios({
                ...SummaryApi.bulk_delete_vouchers,
                data: { voucherIds: selectedVouchers },
            });

            if (response.data.success) {
                successAlert(
                    `Đã xóa thành công ${selectedVouchers.length} mã giảm giá`
                );
                setSelectedVouchers([]);
                fetchVoucher();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setOpenConfirmBulkDeleteBox(false);
        }
    };

    const handleBulkStatusUpdate = async () => {
        if (selectedVouchers.length === 0) return;

        const statusText = pendingStatus ? 'kích hoạt' : 'vô hiệu hóa';

        try {
            const response = await Axios({
                ...SummaryApi.bulk_update_vouchers_status,
                data: {
                    voucherIds: selectedVouchers,
                    isActive: pendingStatus,
                },
            });

            if (response.data.success) {
                successAlert(
                    `Đã ${statusText} thành công ${selectedVouchers.length} mã giảm giá`
                );
                setSelectedVouchers([]);
                fetchVoucher();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setOpenConfirmBulkStatusUpdateBox(false);
            setPendingStatus(null);
        }
    };

    const handleExportPDF = () => {
        if (filteredData.length === 0) {
            toast.error('Không có dữ liệu mã giảm giá để xuất PDF');
            return;
        }

        try {
            const doc = new jsPDF();

            doc.setFontSize(18);
            doc.setTextColor(30, 41, 59);
            doc.text('RESTOHUB RESTAURANT', 14, 18);

            doc.setFontSize(13);
            doc.setTextColor(234, 88, 12);
            doc.text('DANH SACH MA GIAM GIA (VOUCHER)', 14, 26);

            doc.setFontSize(9);
            doc.setTextColor(100, 116, 139);
            doc.text(
                `Ngay xuat: ${format(new Date(), 'dd/MM/yyyy HH:mm')}  |  Tong so ma: ${filteredData.length}`,
                14,
                32
            );

            const tableColumn = [
                'STT',
                'Ma Voucher',
                'Ten chuong trinh',
                'Muc giam',
                'Don toi thieu',
                'Bat dau',
                'Ket thuc',
                'Luot dung',
                'Trang thai',
            ];

            const tableRows = filteredData.map((voucher, idx) => [
                idx + 1,
                voucher.code,
                removeVietnameseTones(voucher.name),
                voucher.discountType === 'percentage'
                    ? `${voucher.discountValue}%${
                          voucher.maxDiscount
                              ? ` (Max ${Number(voucher.maxDiscount).toLocaleString('vi-VN')}d)`
                              : ''
                      }`
                    : `${Number(voucher.discountValue || 0).toLocaleString('vi-VN')}d`,
                voucher.minOrderValue
                    ? `${Number(voucher.minOrderValue).toLocaleString('vi-VN')}d`
                    : 'Khong gioi han',
                format(new Date(voucher.startDate), 'dd/MM/yyyy'),
                format(new Date(voucher.endDate), 'dd/MM/yyyy'),
                voucher.usageLimit === null
                    ? `${voucher.usageCount || 0} / Vo han`
                    : `${voucher.usageCount || 0} / ${voucher.usageLimit}`,
                voucher.isActive ? 'Dang hoat dong' : 'Da tat',
            ]);

            autoTable(doc, {
                head: [tableColumn],
                body: tableRows,
                startY: 38,
                styles: {
                    fontSize: 8,
                    cellPadding: 2.5,
                    overflow: 'linebreak',
                },
                headStyles: {
                    fillColor: [234, 88, 12],
                    textColor: [255, 255, 255],
                    fontStyle: 'bold',
                },
                alternateRowStyles: {
                    fillColor: [248, 250, 252],
                },
            });

            doc.save(
                `danh-sach-ma-giam-gia-${format(new Date(), 'dd-MM-yyyy')}.pdf`
            );
            toast.success('Xuất danh sách mã giảm giá ra PDF thành công!');
        } catch (error) {
            console.error('Error generating PDF:', error);
            toast.error('Đã xảy ra lỗi khi xuất file PDF');
        }
    };

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-card rounded-xl border border-border/80 shadow-xs">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <TicketPercent className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Quản lý mã giảm giá
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Thiết lập chương trình khuyến mãi, điều kiện đơn
                            hàng tối thiểu, thời hạn hiệu lực và theo dõi hiệu
                            quả sử dụng
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={fetchVoucher}
                        disabled={loading}
                        className="h-10 px-3.5 flex items-center gap-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        Làm mới
                    </Button>

                    {activeTab === 'list' && (
                        <Button
                            variant="outline"
                            onClick={handleExportPDF}
                            disabled={loading || filteredData.length === 0}
                            className="h-10 px-3.5 flex items-center gap-2 rounded-xl text-xs sm:text-sm font-medium border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                        >
                            <FileDown className="w-4 h-4" />
                            Xuất PDF
                        </Button>
                    )}

                    <Button
                        onClick={() => setOpenUploadVoucher(true)}
                        className="h-10 px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-1 sm:flex-initial cursor-pointer"
                    >
                        <Plus className="w-4 h-4" />
                        Thêm mã giảm giá
                    </Button>
                </div>
            </Card>

            {/* Quick Summary Stat Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                        <TicketPercent className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-foreground leading-tight">
                            {stats.total}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Tổng mã giảm giá
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-emerald-600 dark:text-emerald-400 leading-tight">
                            {stats.applying}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Đang áp dụng
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                        <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-sky-600 dark:text-sky-400 leading-tight">
                            {stats.upcoming}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Sắp diễn ra
                        </div>
                    </div>
                </div>

                <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3.5">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                        <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0 w-full">
                        <div className="text-lg sm:text-2xl font-bold text-rose-600 dark:text-rose-400 leading-tight">
                            {stats.expiredOrInactive}
                        </div>
                        <div className="text-[11px] sm:text-xs text-muted-foreground leading-snug mt-0.5">
                            Đã tắt / Hết hạn
                        </div>
                    </div>
                </div>
            </div>

            {/* Tabs Navigation */}
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full"
            >
                <TabsList className="w-full sm:w-fit">
                    <TabsTrigger
                        value="list"
                        className="flex-1 sm:flex-initial text-xs sm:text-sm cursor-pointer"
                    >
                        <ListFilter className="w-4 h-4" />
                        Danh sách ({stats.total})
                    </TabsTrigger>
                    <TabsTrigger
                        value="analytics"
                        className="flex-1 sm:flex-initial text-xs sm:text-sm cursor-pointer"
                    >
                        <BarChart3 className="w-4 h-4" />
                        Thống kê hiệu quả
                    </TabsTrigger>
                </TabsList>
            </Tabs>

            {/* Tab Content */}
            {activeTab === 'analytics' ? (
                <VoucherAnalytics />
            ) : (
                <div className="space-y-4">
                    {/* Search & Filters Toolbar */}
                    <div className="p-4 bg-card rounded-xl border border-border/80 shadow-xs flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
                        <div className="relative flex-1 min-w-0">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                            <Input
                                type="text"
                                placeholder="Tìm kiếm theo mã voucher, tên chương trình hoặc mô tả..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-10 h-10 text-xs sm:text-sm bg-background rounded-xl"
                            />
                        </div>

                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                            <div className="w-full sm:w-48">
                                <Select
                                    value={statusFilter}
                                    onValueChange={setStatusFilter}
                                >
                                    <SelectTrigger className="w-full data-[size=default]:h-10 text-xs sm:text-sm rounded-xl bg-background">
                                        <SelectValue placeholder="Tất cả trạng thái" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            Tất cả trạng thái
                                        </SelectItem>
                                        <SelectItem value="applying">
                                            Đang áp dụng
                                        </SelectItem>
                                        <SelectItem value="active">
                                            Đang hoạt động
                                        </SelectItem>
                                        <SelectItem value="upcoming">
                                            Sắp diễn ra
                                        </SelectItem>
                                        <SelectItem value="inactive">
                                            Đã tắt
                                        </SelectItem>
                                        <SelectItem value="expired">
                                            Đã hết hạn
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="w-full sm:w-48">
                                <Select
                                    value={typeFilter}
                                    onValueChange={setTypeFilter}
                                >
                                    <SelectTrigger className="w-full data-[size=default]:h-10 text-xs sm:text-sm rounded-xl bg-background">
                                        <SelectValue placeholder="Tất cả loại giảm" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            Tất cả loại giảm
                                        </SelectItem>
                                        <SelectItem value="percentage">
                                            Phần trăm (%)
                                        </SelectItem>
                                        <SelectItem value="fixed">
                                            Số tiền cố định (VNĐ)
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {hasActiveFilters && (
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={resetFilters}
                                    className="h-10 px-3.5 text-xs rounded-xl shrink-0 cursor-pointer"
                                >
                                    Đặt lại lọc
                                </Button>
                            )}
                        </div>
                    </div>

                    {/* Bulk Actions Bar */}
                    {selectedVouchers.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-primary/5 border border-primary/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-150">
                            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium text-foreground">
                                <span className="px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-bold">
                                    {selectedVouchers.length}
                                </span>
                                <span>mã giảm giá đang được chọn</span>
                                <button
                                    type="button"
                                    onClick={() => setSelectedVouchers([])}
                                    className="text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 ml-1 cursor-pointer"
                                >
                                    Bỏ chọn
                                </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setPendingStatus(true);
                                        setOpenConfirmBulkStatusUpdateBox(true);
                                    }}
                                    className="h-9 px-3 rounded-xl text-xs font-semibold border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Power className="w-3.5 h-3.5" />
                                    Kích hoạt ({selectedVouchers.length})
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setPendingStatus(false);
                                        setOpenConfirmBulkStatusUpdateBox(true);
                                    }}
                                    className="h-9 px-3 rounded-xl text-xs font-semibold border-amber-500/30 text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 flex items-center gap-1.5 cursor-pointer"
                                >
                                    <PowerOff className="w-3.5 h-3.5" />
                                    Tạm tắt ({selectedVouchers.length})
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                        setOpenConfirmBulkDeleteBox(true)
                                    }
                                    className="h-9 px-3 rounded-xl text-xs font-semibold border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center gap-1.5 cursor-pointer"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Xóa ({selectedVouchers.length})
                                </Button>
                            </div>
                        </div>
                    )}

                    {/* Voucher Table Card */}
                    <div className="bg-card rounded-xl border border-border/80 shadow-xs overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs sm:text-sm">
                                <thead className="bg-muted/50 border-b border-border text-muted-foreground uppercase text-[11px] font-bold">
                                    <tr>
                                        <th className="w-9 px-3 py-3">
                                            <input
                                                type="checkbox"
                                                aria-label="Chọn tất cả voucher trên trang"
                                                checked={
                                                    isAllCurrentPageSelected
                                                }
                                                disabled={
                                                    paginatedData.length === 0
                                                }
                                                onChange={handleSelectAllPage}
                                                className="h-4 w-4 rounded border-border cursor-pointer accent-primary disabled:opacity-40 disabled:cursor-not-allowed"
                                            />
                                        </th>
                                        <th className="px-3 py-3">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleSort('code')
                                                }
                                                className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                            >
                                                Mã & Chương trình
                                                <ArrowUpDown size={12} />
                                            </button>
                                        </th>
                                        <th className="px-3 py-3">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleSort('discountValue')
                                                }
                                                className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                            >
                                                Mức giảm & Điều kiện
                                                <ArrowUpDown size={12} />
                                            </button>
                                        </th>
                                        <th className="px-3 py-3">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    handleSort('endDate')
                                                }
                                                className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer uppercase"
                                            >
                                                Hiệu lực
                                                <ArrowUpDown size={12} />
                                            </button>
                                        </th>
                                        <th className="px-3 py-3 whitespace-nowrap">
                                            Lượt dùng
                                        </th>
                                        <th className="px-3 py-3 whitespace-nowrap">
                                            Trạng thái
                                        </th>
                                        <th className="px-3 py-3 text-right whitespace-nowrap">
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
                                                    Đang tải danh sách mã giảm
                                                    giá...
                                                </span>
                                            </td>
                                        </tr>
                                    ) : paginatedData.length === 0 ? (
                                        <tr>
                                            <td
                                                colSpan={7}
                                                className="px-4 py-14 text-center"
                                            >
                                                <div className="max-w-sm mx-auto flex flex-col items-center gap-2.5">
                                                    <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                                                        <TicketPercent className="w-6 h-6" />
                                                    </div>
                                                    <p className="font-semibold text-sm sm:text-base text-foreground">
                                                        {hasActiveFilters
                                                            ? 'Không tìm thấy mã giảm giá phù hợp'
                                                            : 'Chưa có mã giảm giá nào'}
                                                    </p>
                                                    <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                                                        {hasActiveFilters
                                                            ? 'Hãy thử điều chỉnh từ khóa tìm kiếm hoặc đặt lại bộ lọc để xem toàn bộ danh sách.'
                                                            : 'Tạo mã giảm giá đầu tiên để triển khai ưu đãi thu hút khách hàng đặt món.'}
                                                    </p>
                                                    <div className="pt-1">
                                                        {hasActiveFilters ? (
                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={
                                                                    resetFilters
                                                                }
                                                                className="rounded-xl text-xs cursor-pointer"
                                                            >
                                                                Đặt lại bộ lọc
                                                            </Button>
                                                        ) : (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                onClick={() =>
                                                                    setOpenUploadVoucher(
                                                                        true
                                                                    )
                                                                }
                                                                className="rounded-xl text-xs bg-primary hover:bg-primary/90 text-primary-foreground flex items-center gap-1.5 cursor-pointer"
                                                            >
                                                                <Plus className="w-3.5 h-3.5" />
                                                                Thêm mã giảm giá
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        paginatedData.map((voucher) => {
                                            const isSelected =
                                                selectedVouchers.includes(
                                                    voucher._id
                                                );
                                            const usageCount =
                                                voucher.usageCount || 0;
                                            const hasLimit =
                                                voucher.usageLimit !== null &&
                                                voucher.usageLimit !==
                                                    undefined &&
                                                Number(voucher.usageLimit) > 0;
                                            const usagePercent = hasLimit
                                                ? Math.min(
                                                      100,
                                                      Math.round(
                                                          (usageCount /
                                                              Number(
                                                                  voucher.usageLimit
                                                              )) *
                                                              100
                                                      )
                                                  )
                                                : 0;

                                            return (
                                                <tr
                                                    key={voucher._id}
                                                    className={`transition-colors hover:bg-muted/30 ${
                                                        isSelected
                                                            ? 'bg-primary/5'
                                                            : ''
                                                    }`}
                                                >
                                                    {/* Checkbox */}
                                                    <td className="px-3 py-3 align-middle">
                                                        <input
                                                            type="checkbox"
                                                            checked={isSelected}
                                                            onChange={() =>
                                                                handleSelectRow(
                                                                    voucher._id
                                                                )
                                                            }
                                                            className="h-4 w-4 rounded border-border cursor-pointer accent-primary"
                                                        />
                                                    </td>

                                                    {/* Code & Name */}
                                                    <td className="px-3 py-3 align-middle max-w-[210px]">
                                                        <div className="space-y-1">
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                <span className="inline-flex items-center px-2 py-0.5 rounded-lg font-mono text-xs font-bold tracking-wider bg-primary/10 text-primary border border-primary/25 whitespace-nowrap">
                                                                    {
                                                                        voucher.code
                                                                    }
                                                                </span>
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        copyVoucherCode(
                                                                            voucher.code
                                                                        )
                                                                    }
                                                                    title="Sao chép mã"
                                                                    className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                                                                >
                                                                    <Copy
                                                                        size={
                                                                            13
                                                                        }
                                                                    />
                                                                </button>
                                                                {voucher.isFirstTimeCustomer && (
                                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 whitespace-nowrap">
                                                                        <Sparkles
                                                                            size={
                                                                                10
                                                                            }
                                                                        />
                                                                        Khách
                                                                        mới
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <p className="font-medium text-foreground line-clamp-1">
                                                                {voucher.name}
                                                            </p>
                                                            {voucher.description && (
                                                                <p className="text-xs text-muted-foreground line-clamp-1">
                                                                    {
                                                                        voucher.description
                                                                    }
                                                                </p>
                                                            )}
                                                        </div>
                                                    </td>

                                                    {/* Discount Value & Min Order */}
                                                    <td className="px-3 py-3 align-middle">
                                                        <div className="space-y-0.5">
                                                            <div className="flex items-center gap-1 flex-wrap">
                                                                <span className="font-bold text-xs sm:text-sm text-foreground whitespace-nowrap">
                                                                    {voucher.discountType ===
                                                                    'percentage'
                                                                        ? `Giảm ${voucher.discountValue}%`
                                                                        : `Giảm ${Number(
                                                                              voucher.discountValue ||
                                                                                  0
                                                                          ).toLocaleString(
                                                                              'vi-VN'
                                                                          )}đ`}
                                                                </span>
                                                                {voucher.discountType ===
                                                                    'percentage' &&
                                                                    voucher.maxDiscount >
                                                                        0 && (
                                                                        <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                                                                            (Tối
                                                                            đa{' '}
                                                                            {Number(
                                                                                voucher.maxDiscount
                                                                            ).toLocaleString(
                                                                                'vi-VN'
                                                                            )}
                                                                            đ)
                                                                        </span>
                                                                    )}
                                                            </div>
                                                            <p className="text-xs text-muted-foreground whitespace-nowrap">
                                                                Đơn tối thiểu:{' '}
                                                                <span className="font-medium text-foreground/85">
                                                                    {voucher.minOrderValue >
                                                                    0
                                                                        ? `${Number(
                                                                              voucher.minOrderValue
                                                                          ).toLocaleString(
                                                                              'vi-VN'
                                                                          )}đ`
                                                                        : '0đ (Mọi đơn)'}
                                                                </span>
                                                            </p>
                                                        </div>
                                                    </td>

                                                    {/* Validity Dates */}
                                                    <td className="px-3 py-3 align-middle whitespace-nowrap">
                                                        <div className="space-y-0.5 text-xs">
                                                            <div className="text-muted-foreground">
                                                                Từ:{' '}
                                                                <span className="font-medium text-foreground">
                                                                    {format(
                                                                        new Date(
                                                                            voucher.startDate
                                                                        ),
                                                                        'dd/MM/yyyy HH:mm'
                                                                    )}
                                                                </span>
                                                            </div>
                                                            <div className="text-muted-foreground">
                                                                Đến:{' '}
                                                                <span className="font-medium text-foreground">
                                                                    {format(
                                                                        new Date(
                                                                            voucher.endDate
                                                                        ),
                                                                        'dd/MM/yyyy HH:mm'
                                                                    )}
                                                                </span>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    {/* Usage Count */}
                                                    <td className="px-3 py-3 align-middle whitespace-nowrap">
                                                        {hasLimit ? (
                                                            <div className="space-y-1.5 min-w-[85px]">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="font-semibold text-foreground">
                                                                        {
                                                                            usageCount
                                                                        }{' '}
                                                                        /{' '}
                                                                        {
                                                                            voucher.usageLimit
                                                                        }
                                                                    </span>
                                                                    <span className="text-[11px] text-muted-foreground">
                                                                        {
                                                                            usagePercent
                                                                        }
                                                                        %
                                                                    </span>
                                                                </div>
                                                                <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                                                                    <div
                                                                        className="h-full rounded-full bg-primary transition-all"
                                                                        style={{
                                                                            width: `${usagePercent}%`,
                                                                        }}
                                                                    />
                                                                </div>
                                                            </div>
                                                        ) : (
                                                            <div className="space-y-0.5">
                                                                <p className="font-semibold text-foreground text-xs">
                                                                    {usageCount}{' '}
                                                                    lượt
                                                                </p>
                                                                <p className="text-[11px] text-muted-foreground">
                                                                    Không giới
                                                                    hạn
                                                                </p>
                                                            </div>
                                                        )}
                                                    </td>

                                                    {/* Status */}
                                                    <td className="px-3 py-3 align-middle whitespace-nowrap">
                                                        <div className="flex flex-col items-start gap-1">
                                                            {getTimeBadge(
                                                                voucher.startDate,
                                                                voucher.endDate
                                                            )}
                                                            <span
                                                                className={`text-[11px] font-medium ${
                                                                    voucher.isActive
                                                                        ? 'text-emerald-600 dark:text-emerald-400'
                                                                        : 'text-muted-foreground'
                                                                }`}
                                                            >
                                                                {voucher.isActive
                                                                    ? '● Đang bật'
                                                                    : '○ Đã tắt'}
                                                            </span>
                                                        </div>
                                                    </td>

                                                    {/* Actions */}
                                                    <td className="px-3 py-3 align-middle text-right whitespace-nowrap">
                                                        <div className="inline-flex items-center justify-end gap-1.5">
                                                            <button
                                                                type="button"
                                                                role="switch"
                                                                aria-checked={Boolean(
                                                                    voucher.isActive
                                                                )}
                                                                onClick={() =>
                                                                    handleToggleStatus(
                                                                        voucher
                                                                    )
                                                                }
                                                                title={
                                                                    voucher.isActive
                                                                        ? 'Đang bật - Nhấn để tạm tắt'
                                                                        : 'Đã tắt - Nhấn để kích hoạt'
                                                                }
                                                                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                                                                    voucher.isActive
                                                                        ? 'bg-emerald-500 hover:bg-emerald-400'
                                                                        : 'bg-muted-foreground/30 border border-border hover:bg-muted-foreground/40'
                                                                }`}
                                                            >
                                                                <span
                                                                    aria-hidden="true"
                                                                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ease-in-out ${
                                                                        voucher.isActive
                                                                            ? 'translate-x-5'
                                                                            : 'translate-x-0'
                                                                    }`}
                                                                />
                                                            </button>

                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setEditFormData(
                                                                        {
                                                                            ...voucher,
                                                                        }
                                                                    );
                                                                    setOpenEditVoucher(
                                                                        true
                                                                    );
                                                                }}
                                                                className="h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                                                            >
                                                                <Edit3
                                                                    size={13}
                                                                />
                                                                Sửa
                                                            </Button>

                                                            <Button
                                                                type="button"
                                                                variant="outline"
                                                                size="sm"
                                                                onClick={() => {
                                                                    setDeleteVoucher(
                                                                        {
                                                                            _id: voucher._id,
                                                                            code: voucher.code,
                                                                        }
                                                                    );
                                                                    setOpenConfirmBoxDelete(
                                                                        true
                                                                    );
                                                                }}
                                                                title="Xóa mã giảm giá"
                                                                className="h-8 w-8 p-0 rounded-lg border-rose-500/25 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                                                            >
                                                                <Trash2
                                                                    size={14}
                                                                />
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

                        {/* Pagination Footer */}
                        {!loading && filteredData.length > PAGE_SIZE && (
                            <div className="px-4 sm:px-5 py-3 border-t border-border/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
                                <span>
                                    Hiển thị{' '}
                                    <strong className="text-foreground">
                                        {(currentPage - 1) * PAGE_SIZE + 1}–
                                        {Math.min(
                                            currentPage * PAGE_SIZE,
                                            filteredData.length
                                        )}
                                    </strong>{' '}
                                    trong tổng số{' '}
                                    <strong className="text-foreground">
                                        {filteredData.length}
                                    </strong>{' '}
                                    mã giảm giá
                                </span>

                                <div className="flex items-center gap-1.5">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        disabled={currentPage <= 1}
                                        onClick={() =>
                                            setCurrentPage((p) =>
                                                Math.max(1, p - 1)
                                            )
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
                </div>
            )}

            {/* Add Voucher Modal */}
            {openUploadVoucher && (
                <AddVoucher
                    onClose={() => setOpenUploadVoucher(false)}
                    fetchVoucher={fetchVoucher}
                    onSuccess={() => {
                        setOpenUploadVoucher(false);
                        fetchVoucher();
                    }}
                />
            )}

            {/* Edit Voucher Modal */}
            {openEditVoucher && editFormData && (
                <EditVoucher
                    voucher={editFormData}
                    fetchVoucher={fetchVoucher}
                    onClose={() => {
                        setOpenEditVoucher(false);
                        setEditFormData(null);
                    }}
                    onSuccess={() => {
                        setOpenEditVoucher(false);
                        setEditFormData(null);
                        fetchVoucher();
                    }}
                />
            )}

            {/* Single Delete Confirmation */}
            {openConfirmBoxDelete && (
                <ConfirmBox
                    open={openConfirmBoxDelete}
                    close={() => setOpenConfirmBoxDelete(false)}
                    confirm={handleDeleteVoucher}
                    cancel={() => setOpenConfirmBoxDelete(false)}
                    title="Xác nhận xóa mã giảm giá"
                    message={`Bạn có chắc chắn muốn xóa mã giảm giá ${
                        deleteVoucher.code ? `"${deleteVoucher.code}"` : 'này'
                    } không?`}
                    confirmText="Xóa mã"
                    cancelText="Hủy bỏ"
                    confirmVariant="destructive"
                    iconType="warning"
                />
            )}

            {/* Bulk Delete Confirmation */}
            {openConfirmBulkDeleteBox && (
                <ConfirmBox
                    open={openConfirmBulkDeleteBox}
                    close={() => setOpenConfirmBulkDeleteBox(false)}
                    confirm={handleBulkDelete}
                    cancel={() => setOpenConfirmBulkDeleteBox(false)}
                    title="Xác nhận xóa hàng loạt"
                    message={`Bạn có chắc chắn muốn xóa ${selectedVouchers.length} mã giảm giá đã chọn không?`}
                    confirmText="Xóa tất cả"
                    cancelText="Hủy bỏ"
                    confirmVariant="destructive"
                    iconType="warning"
                />
            )}

            {/* Bulk Status Update Confirmation */}
            {openConfirmBulkStatusUpdateBox && (
                <ConfirmBox
                    open={openConfirmBulkStatusUpdateBox}
                    close={() => setOpenConfirmBulkStatusUpdateBox(false)}
                    confirm={handleBulkStatusUpdate}
                    cancel={() => setOpenConfirmBulkStatusUpdateBox(false)}
                    title="Xác nhận thay đổi trạng thái"
                    message={`Bạn có chắc chắn muốn ${
                        pendingStatus ? 'kích hoạt' : 'tạm tắt'
                    } ${selectedVouchers.length} mã giảm giá đã chọn?`}
                    confirmText="Xác nhận"
                    cancelText="Hủy bỏ"
                    confirmVariant="default"
                    iconType="info"
                />
            )}
        </section>
    );
};

export default VoucherPage;
