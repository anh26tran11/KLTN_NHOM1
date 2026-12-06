import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { format } from 'date-fns';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import { LuPencil, LuTrash } from 'react-icons/lu';
import { UtensilsCrossed, Plus, Users, CheckCircle2, Clock, Calendar, Search, Filter, RefreshCw, X } from 'lucide-react';
import Loading from '../components/Loading';
import ConfirmBox from '../components/ConfirmBox';
import successAlert from '../utils/successAlert';
import DynamicTable from '@/components/table/dynamic-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import UploadTableModel from '@/components/UploadTableModel';
import EditTableModel from '@/components/EditTableModel';
import NoData from '@/components/NoData';
import BookingDatePicker from '@/components/BookingDatePicker';

const getTodayVNStr = () =>
    new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

const STATUS_SEARCH_LABELS = {
    available: 'trống',
    occupied: 'đang dùng đang sử dụng',
    reserved: 'đã đặt đã đặt trước',
    maintenance: 'bảo trì',
};

const TableManagementPage = () => {
    const [openAddTable, setOpenAddTable] = useState(false);
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);

    const [liveSearch, setLiveSearch] = useState('');
    const [liveStatusFilter, setLiveStatusFilter] = useState('ALL');
    const [timeSlotSearch, setTimeSlotSearch] = useState('');

    const [openEdit, setOpenEdit] = useState(false);
    const [editData, setEditData] = useState({
        _id: '',
        tableNumber: '',
        capacity: 0,
        status: 'available',
        location: '',
        description: '',
    });

    const [openConfirmBoxDelete, setOpenConfirmBoxDelete] = useState(false);
    const [deleteTable, setDeleteTable] = useState({
        _id: '',
    });

    // PB08 - State cho chức năng lọc bàn trống theo khung giờ trong tương lai
    const [activeTab, setActiveTab] = useState('live'); // 'live' | 'timeslot'
    const [filterDate, setFilterDate] = useState(() => getTodayVNStr());
    const [filterTime, setFilterTime] = useState('18:00');
    const [timeSlotTables, setTimeSlotTables] = useState([]);
    const [timeSlotStats, setTimeSlotStats] = useState({
        total: 0,
        availableCount: 0,
        reservedCount: 0,
        occupiedCount: 0
    });
    const [availabilityFilter, setAvailabilityFilter] = useState('ALL'); // 'ALL' | 'AVAILABLE' | 'RESERVED'
    const [loadingTimeSlot, setLoadingTimeSlot] = useState(false);

    // Fetch tables for specific time slot
    const fetchTablesByTime = useCallback(async (dateVal, timeVal) => {
        try {
            setLoadingTimeSlot(true);
            const targetDate = dateVal || filterDate;
            const targetTime = timeVal || filterTime;

            const res = await Axios({
                ...SummaryApi.get_tables_availability_by_time,
                params: {
                    date: targetDate,
                    time: targetTime,
                    duration: 2
                }
            });

            if (res.data.success) {
                const formatted = res.data.data.tables.map((t, idx) => ({
                    id: idx + 1,
                    _id: t._id,
                    tableNumber: t.tableNumber,
                    capacity: t.capacity,
                    location: t.location || 'Chưa xác định',
                    description: t.description || '',
                    isAvailable: t.isAvailable,
                    statusForTime: t.statusForTime,
                    bookingInfo: t.bookingInfo,
                    currentStatus: t.status
                }));
                setTimeSlotTables(formatted);
                if (res.data.data.stats) {
                    setTimeSlotStats(res.data.data.stats);
                }
            }
        } catch (error) {
            console.error('Error fetching tables by time:', error);
            AxiosToastError(error);
        } finally {
            setLoadingTimeSlot(false);
        }
    }, [filterDate, filterTime]);

    const fetchTables = async () => {
        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_all_tables,
            });

            if (response.data.success) {
                const formattedData = response.data.data.map((item, index) => ({
                    id: index + 1,
                    _id: item._id,
                    tableNumber: item.tableNumber,
                    capacity: item.capacity,
                    status: item.status,
                    location: item.location || 'Chưa xác định',
                    description: item.description || '',
                    date: format(new Date(item.createdAt), 'dd/MM/yyyy HH:mm'),
                }));
                setData(formattedData);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTables();
    }, []);

    useEffect(() => {
        if (activeTab === 'timeslot') {
            fetchTablesByTime(filterDate, filterTime);
        }
    }, [activeTab, filterDate, filterTime, fetchTablesByTime]);

    const handleDeleteTable = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_table,
                data: deleteTable,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchTables();
                setOpenConfirmBoxDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const getTimeSlotStatusBadge = (statusForTime, isAvailable) => {
        if (isAvailable || statusForTime === 'available') {
            return (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    Bàn trống
                </span>
            );
        }
        if (statusForTime === 'reserved') {
            return (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    Đã có khách đặt
                </span>
            );
        }
        return (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                Đang sử dụng
            </span>
        );
    };

    const timeSlotColumns = [
        { key: 'tableNumber', label: 'Số bàn', type: 'string', sortable: true },
        { key: 'id', label: 'STT', type: 'number', sortable: true },
        { key: 'capacity', label: 'Sức chứa', type: 'number', sortable: true },
        {
            key: 'statusForTime',
            label: 'Trạng thái khung giờ',
            type: 'string',
            sortable: true,
            format: (value, row) => getTimeSlotStatusBadge(value, row?.isAvailable),
        },
        { key: 'location', label: 'Vị trí', type: 'string', sortable: true },
        {
            key: 'bookingInfo',
            label: 'Khách đã đặt (nếu có)',
            type: 'string',
            sortable: false,
            format: (value, row) =>
                row?.bookingInfo ? (
                    <div className="text-xs space-y-0.5">
                        <div className="font-bold text-foreground">
                            {row.bookingInfo.customerName}
                        </div>
                        <div className="text-muted-foreground flex items-center gap-2">
                            <span>SĐT: {row.bookingInfo.phone}</span>
                            <span>· {row.bookingInfo.numberOfGuests} khách</span>
                            <span className="text-amber-600 font-semibold">({row.bookingInfo.bookingTime})</span>
                        </div>
                    </div>
                ) : (
                    <span className="text-xs text-muted-foreground italic">Chưa có ai đặt</span>
                ),
        },
    ];

    const filteredTimeSlotData = timeSlotTables.filter((t) => {
        if (availabilityFilter === 'AVAILABLE') return t.isAvailable;
        if (availabilityFilter === 'RESERVED') return !t.isAvailable;
        return true;
    });

    const filteredLiveTables = useMemo(() => {
        const keyword = liveSearch.trim().toLowerCase();
        return data.filter((item) => {
            if (liveStatusFilter !== 'ALL' && item.status !== liveStatusFilter) {
                return false;
            }
            if (!keyword) return true;
            const statusText = STATUS_SEARCH_LABELS[item.status] || '';
            return [item.tableNumber, item.location, item.description, statusText]
                .some((field) => String(field || '').toLowerCase().includes(keyword));
        });
    }, [data, liveSearch, liveStatusFilter]);

    const filteredTimeSlotMobileData = useMemo(() => {
        const keyword = timeSlotSearch.trim().toLowerCase();
        if (!keyword) return filteredTimeSlotData;
        return filteredTimeSlotData.filter((item) =>
            [
                item.tableNumber,
                item.location,
                item.bookingInfo?.customerName,
                item.bookingInfo?.phone,
            ].some((field) => String(field || '').toLowerCase().includes(keyword))
        );
    }, [filteredTimeSlotData, timeSlotSearch]);

    const isRefreshing = activeTab === 'live' ? loading : loadingTimeSlot;
    const handleRefresh = () => {
        if (activeTab === 'live') {
            fetchTables();
        } else {
            fetchTablesByTime(filterDate, filterTime);
        }
    };

    const openEditModal = (row) => {
        setOpenEdit(true);
        setEditData({
            ...row,
            location: row.location === 'Chưa xác định' ? '' : row.location,
        });
    };

    const getTableCodeBadgeClass = (status) => {
        if (status === 'occupied') {
            return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25';
        }
        if (status === 'reserved') {
            return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/25';
        }
        if (status === 'maintenance') {
            return 'bg-muted text-muted-foreground border-border';
        }
        return 'bg-primary/10 text-foreground border-primary/15';
    };

    const getMobileStatusPill = (status) => {
        const statusConfig = {
            available: {
                text: 'Trống',
                badgeClass:
                    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
            },
            occupied: {
                text: 'Đang dùng',
                badgeClass:
                    'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25',
            },
            reserved: {
                text: 'Đã đặt',
                badgeClass:
                    'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25',
            },
            maintenance: {
                text: 'Bảo trì',
                badgeClass: 'bg-muted text-muted-foreground border-border',
            },
        };
        const config = statusConfig[status] || statusConfig.available;
        return (
            <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 ${config.badgeClass}`}
            >
                {config.text}
            </span>
        );
    };

    const getStatusBadge = (status) => {
        const statusConfig = {
            available: {
                text: 'Trống',
                badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
                dotClass: 'bg-emerald-500',
            },
            occupied: {
                text: 'Đang sử dụng',
                badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
                dotClass: 'bg-rose-500',
            },
            reserved: {
                text: 'Đã đặt',
                badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
                dotClass: 'bg-amber-500',
            },
            maintenance: {
                text: 'Bảo trì',
                badgeClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
                dotClass: 'bg-slate-400',
            },
        };

        const config = statusConfig[status] || statusConfig.available;

        return (
            <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${config.badgeClass}`}
            >
                <span className={`w-1.5 h-1.5 rounded-full ${config.dotClass}`} />
                {config.text}
            </span>
        );
    };

    const stats = {
        total: data.length,
        available: data.filter((t) => t.status === 'available').length,
        occupied: data.filter((t) => t.status === 'occupied').length,
        reserved: data.filter((t) => t.status === 'reserved').length,
    };

    const columns = [
        { key: 'tableNumber', label: 'Số bàn', type: 'string', sortable: true },
        { key: 'id', label: 'ID', type: 'number', sortable: true },
        { key: 'capacity', label: 'Sức chứa', type: 'number', sortable: true },
        {
            key: 'status',
            label: 'Trạng thái',
            type: 'string',
            sortable: true,
            format: (value) => getStatusBadge(value),
        },
        { key: 'location', label: 'Vị trí', type: 'string', sortable: true },
        {
            key: 'date',
            label: 'Ngày tạo',
            type: 'string',
            sortable: true,
        },
        {
            key: 'action',
            label: 'Thao tác',
            type: 'string',
            sortable: false,
            format: (value, row) =>
                row ? (
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            title="Chỉnh sửa bàn"
                            aria-label="Chỉnh sửa bàn"
                            className="p-2 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-xl transition-colors cursor-pointer"
                            onClick={(e) => {
                                e.stopPropagation();
                                openEditModal(row);
                            }}
                        >
                            <LuPencil size={15} />
                        </button>
                        <button
                            type="button"
                            title="Xóa bàn"
                            aria-label="Xóa bàn"
                            className="p-2 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 rounded-xl transition-colors cursor-pointer"
                            onClick={(e) => {
                                e.stopPropagation();
                                setOpenConfirmBoxDelete(true);
                                setDeleteTable(row);
                            }}
                        >
                            <LuTrash size={15} />
                        </button>
                    </div>
                ) : null,
        },
    ];

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3.5 sm:gap-4 p-4 sm:p-6 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs">
                <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 bg-primary/15 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <UtensilsCrossed className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Quản lý Bàn ăn
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            Theo dõi sơ đồ bàn trực tiếp và kiểm tra bàn trống theo khung giờ.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleRefresh}
                        disabled={isRefreshing}
                        className="w-full sm:w-auto h-10 px-3.5 has-[>svg]:px-3.5 flex items-center justify-center gap-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`}
                        />
                        <span>Làm mới</span>
                    </Button>
                    <Button
                        type="button"
                        onClick={() => setOpenAddTable(true)}
                        className="w-full sm:w-auto h-10 px-3.5 sm:px-4 has-[>svg]:px-3.5 sm:has-[>svg]:px-4 flex items-center justify-center gap-1.5 sm:gap-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold shadow-xs cursor-pointer transition-all"
                    >
                        <Plus className="w-4 h-4" />
                        <span>Thêm bàn mới</span>
                    </Button>
                </div>
            </div>

            {/* View Mode Switcher Tabs */}
            <div className="sm:p-4 sm:bg-card sm:rounded-xl sm:border sm:border-border/80 sm:shadow-xs flex items-center">
                <div className="bg-primary/10 dark:bg-muted border border-primary/15 dark:border-border/60 grid grid-cols-2 sm:inline-flex min-h-11 w-full sm:w-fit items-center gap-1 rounded-xl p-1">
                    <button
                        type="button"
                        onClick={() => setActiveTab('live')}
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
                            activeTab === 'live'
                                ? 'bg-card text-foreground border-border/70 shadow-xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <UtensilsCrossed className="hidden sm:block w-4 h-4 shrink-0" />
                        <span>Trạng thái trực tiếp</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('timeslot')}
                        className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 sm:px-4 py-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
                            activeTab === 'timeslot'
                                ? 'bg-card text-foreground border-border/70 shadow-xs'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        <Clock className="hidden sm:block w-4 h-4 shrink-0" />
                        <span className="sm:hidden">Lọc theo khung giờ</span>
                        <span className="hidden sm:inline">Lọc bàn theo khung giờ tương lai</span>
                    </button>
                </div>
            </div>

            {activeTab === 'live' ? (
                <>
                    {/* Quick Stats Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
                                <UtensilsCrossed className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-primary sm:text-foreground leading-tight mt-1 sm:mt-0">
                                    {stats.total}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    Tổng số bàn
                                </div>
                            </div>
                        </div>

                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                                <CheckCircle2 className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-emerald-600 dark:text-emerald-400 leading-tight mt-1 sm:mt-0">
                                    {stats.available}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    Bàn trống
                                </div>
                            </div>
                        </div>

                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                                <Users className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-rose-600 dark:text-rose-400 leading-tight mt-1 sm:mt-0">
                                    {stats.occupied}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    <span className="sm:hidden">Đang dùng</span>
                                    <span className="hidden sm:inline">Đang sử dụng</span>
                                </div>
                            </div>
                        </div>

                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                                <Clock className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-amber-600 dark:text-amber-400 leading-tight mt-1 sm:mt-0">
                                    {stats.reserved}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    <span className="sm:hidden">Đã đặt</span>
                                    <span className="hidden sm:inline">Đã đặt trước</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Mobile Filter Row + Mobile Card List */}
                    <div className="md:hidden space-y-3">
                        <div className="flex items-center gap-2">
                            <div className="relative flex-1 min-w-0">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                                <Input
                                    type="text"
                                    value={liveSearch}
                                    onChange={(e) => setLiveSearch(e.target.value)}
                                    placeholder="Tìm số bàn, khu vực..."
                                    aria-label="Tìm số bàn, khu vực"
                                    className="h-10 w-full pl-9 pr-8 text-xs bg-card border-border/80 rounded-xl shadow-xs"
                                />
                                {liveSearch && (
                                    <button
                                        type="button"
                                        onClick={() => setLiveSearch('')}
                                        aria-label="Xóa từ khóa tìm kiếm"
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            <Select
                                value={liveStatusFilter}
                                onValueChange={setLiveStatusFilter}
                            >
                                <SelectTrigger
                                    aria-label="Lọc theo trạng thái bàn"
                                    className="w-[115px] sm:w-44 h-10 text-xs font-medium bg-card border-border/80 rounded-xl shadow-xs shrink-0"
                                >
                                    <SelectValue placeholder="Tất cả" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="ALL" className="text-xs">
                                        Tất cả
                                    </SelectItem>
                                    <SelectItem value="available" className="text-xs">
                                        Trống
                                    </SelectItem>
                                    <SelectItem value="occupied" className="text-xs">
                                        Đang dùng
                                    </SelectItem>
                                    <SelectItem value="reserved" className="text-xs">
                                        Đã đặt
                                    </SelectItem>
                                    <SelectItem value="maintenance" className="text-xs">
                                        Bảo trì
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {filteredLiveTables.length === 0 ? (
                            <div className="bg-card rounded-2xl border border-border/80 shadow-xs p-6 text-center space-y-2">
                                <NoData message="Không tìm thấy bàn phù hợp" />
                                {(liveSearch || liveStatusFilter !== 'ALL') && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            setLiveSearch('');
                                            setLiveStatusFilter('ALL');
                                        }}
                                        className="h-8 px-3 rounded-xl text-xs font-semibold cursor-pointer"
                                    >
                                        Đặt lại bộ lọc
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-2.5">
                                {filteredLiveTables.map((row) => (
                                    <div
                                        key={row._id || row.id}
                                        className="bg-card rounded-2xl border border-border/80 shadow-xs p-3.5 space-y-3"
                                    >
                                        <div className="flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div
                                                    className={`w-11 h-11 rounded-xl border flex items-center justify-center font-extrabold text-sm shrink-0 ${getTableCodeBadgeClass(
                                                        row.status
                                                    )}`}
                                                >
                                                    {row.tableNumber}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="font-bold text-[15px] text-foreground truncate leading-snug">
                                                        {row.location || 'Chưa xác định'}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground mt-0.5">
                                                        Sức chứa: {row.capacity} khách
                                                    </div>
                                                </div>
                                            </div>
                                            {getMobileStatusPill(row.status)}
                                        </div>

                                        <div className="pt-2.5 border-t border-border/60 flex items-center justify-end gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => openEditModal(row)}
                                                className="h-8 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold border-border/80 bg-background hover:bg-muted text-foreground cursor-pointer"
                                            >
                                                <LuPencil className="w-3.5 h-3.5" />
                                                <span>Sửa</span>
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                onClick={() => {
                                                    setOpenConfirmBoxDelete(true);
                                                    setDeleteTable(row);
                                                }}
                                                className="h-8 px-3 has-[>svg]:px-3 rounded-xl text-xs font-semibold border-rose-500/30 bg-background hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 cursor-pointer"
                                            >
                                                <LuTrash className="w-3.5 h-3.5" />
                                                <span>Xóa</span>
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Desktop Table Container */}
                    <div className="hidden md:block bg-card rounded-xl p-4 sm:p-6 border border-border/80 shadow-xs">
                        <div className="overflow-x-auto w-full">
                            <DynamicTable
                                data={data}
                                columns={columns}
                                pageSize={10}
                                sortable={true}
                                searchable={true}
                                searchPlaceholder="Tìm kiếm theo số bàn, vị trí, trạng thái..."
                                filterable={false}
                                groupable={false}
                            />
                        </div>
                    </div>
                </>
            ) : (
                /* PB08 - Khung giờ tương lai */
                <div className="space-y-3.5 sm:space-y-4">
                    {/* Time slot filter bar */}
                    <div className="p-3.5 sm:p-5 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs space-y-3.5 sm:space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                            <div>
                                <h3 className="font-bold text-sm text-foreground flex items-center gap-2">
                                    <Clock className="w-4 h-4 text-primary shrink-0" />
                                    Kiểm tra số lượng bàn trống theo khung giờ
                                </h3>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Chọn ngày và khung giờ cần đón tiếp khách để rà soát bàn trống và khách đã đặt
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                            {/* Date input */}
                            <div className="sm:col-span-5 space-y-1.5">
                                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                                    <Calendar size={13} /> Chọn ngày phục vụ:
                                </label>
                                <BookingDatePicker
                                    value={filterDate}
                                    minDateStr={getTodayVNStr()}
                                    onChange={setFilterDate}
                                    className="h-10 bg-background"
                                />
                            </div>

                            {/* Time Slot Select */}
                            <div className="sm:col-span-4 space-y-1.5">
                                <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1">
                                    <Clock size={13} /> Khung giờ đón khách:
                                </label>
                                <Select value={filterTime} onValueChange={setFilterTime}>
                                    <SelectTrigger className="w-full h-10 text-xs bg-background rounded-xl">
                                        <SelectValue placeholder="Chọn giờ" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="10:00">10:00 (Mở ca trưa)</SelectItem>
                                        <SelectItem value="10:30">10:30 (Trưa)</SelectItem>
                                        <SelectItem value="11:00">11:00 (Trưa)</SelectItem>
                                        <SelectItem value="11:30">11:30 (Trưa cao điểm)</SelectItem>
                                        <SelectItem value="12:00">12:00 (Trưa cao điểm)</SelectItem>
                                        <SelectItem value="12:30">12:30 (Trưa cao điểm)</SelectItem>
                                        <SelectItem value="13:00">13:00 (Trưa)</SelectItem>
                                        <SelectItem value="13:30">13:30 (Cuối ca trưa)</SelectItem>
                                        <SelectItem value="17:00">17:00 (Chiều tối)</SelectItem>
                                        <SelectItem value="17:30">17:30 (Chiều tối)</SelectItem>
                                        <SelectItem value="18:00">18:00 (Tối cao điểm)</SelectItem>
                                        <SelectItem value="18:30">18:30 (Tối cao điểm)</SelectItem>
                                        <SelectItem value="19:00">19:00 (Tối cao điểm)</SelectItem>
                                        <SelectItem value="19:30">19:30 (Tối cao điểm)</SelectItem>
                                        <SelectItem value="20:00">20:00 (Tối)</SelectItem>
                                        <SelectItem value="20:30">20:30 (Tối)</SelectItem>
                                        <SelectItem value="21:00">21:00 (Tối muộn)</SelectItem>
                                        <SelectItem value="21:30">21:30 (Cuối ca tối)</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {/* Search Button */}
                            <div className="sm:col-span-3">
                                <Button
                                    type="button"
                                    onClick={() => fetchTablesByTime(filterDate, filterTime)}
                                    disabled={loadingTimeSlot}
                                    className="w-full h-10 text-xs font-bold bg-primary text-primary-foreground rounded-xl flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                                >
                                    <RefreshCw className={`w-3.5 h-3.5 ${loadingTimeSlot ? 'animate-spin' : ''}`} />
                                    {loadingTimeSlot ? 'Đang kiểm tra...' : 'Làm mới dữ liệu'}
                                </Button>
                            </div>
                        </div>

                        {/* Availability Filters */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-border/60">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs text-muted-foreground mr-1 flex items-center gap-1">
                                    <Filter size={12} /> Bộ lọc:
                                </span>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={availabilityFilter === 'ALL' ? 'default' : 'outline'}
                                    onClick={() => setAvailabilityFilter('ALL')}
                                    className="h-8 text-xs rounded-lg px-3 cursor-pointer"
                                >
                                    Tất cả ({timeSlotStats.total})
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={availabilityFilter === 'AVAILABLE' ? 'default' : 'outline'}
                                    onClick={() => setAvailabilityFilter('AVAILABLE')}
                                    className={`h-8 text-xs rounded-lg px-3 cursor-pointer ${
                                        availabilityFilter === 'AVAILABLE'
                                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600'
                                            : 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                    }`}
                                >
                                    Chỉ bàn trống ({timeSlotStats.availableCount})
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={availabilityFilter === 'RESERVED' ? 'default' : 'outline'}
                                    onClick={() => setAvailabilityFilter('RESERVED')}
                                    className={`h-8 text-xs rounded-lg px-3 cursor-pointer ${
                                        availabilityFilter === 'RESERVED'
                                            ? 'bg-amber-600 hover:bg-amber-700 text-white border-amber-600'
                                            : 'text-amber-600 dark:text-amber-400 border-amber-500/30'
                                    }`}
                                >
                                    Đã đặt / Đang bận ({timeSlotStats.reservedCount + timeSlotStats.occupiedCount})
                                </Button>
                            </div>

                            <div className="text-xs font-semibold text-muted-foreground">
                                Khung giờ: <strong className="text-foreground">{filterTime}</strong> ngày{' '}
                                <strong className="text-foreground">
                                    {filterDate && /^\d{4}-\d{2}-\d{2}$/.test(filterDate)
                                        ? filterDate.split('-').reverse().join('/')
                                        : '—'}
                                </strong>
                            </div>
                        </div>
                    </div>

                    {/* Time Slot Quick Stats Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-lg bg-primary/10 text-primary shrink-0">
                                <UtensilsCrossed className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-primary sm:text-foreground leading-tight mt-1 sm:mt-0">
                                    {timeSlotStats.total}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    Tổng số bàn
                                </div>
                            </div>
                        </div>

                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                                <CheckCircle2 className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-emerald-600 dark:text-emerald-400 leading-tight mt-1 sm:mt-0">
                                    {timeSlotStats.availableCount}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    Bàn còn trống
                                </div>
                            </div>
                        </div>

                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                                <Clock className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-amber-600 dark:text-amber-400 leading-tight mt-1 sm:mt-0">
                                    {timeSlotStats.reservedCount}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    <span className="sm:hidden">Đã đặt</span>
                                    <span className="hidden sm:inline">Bàn đã có khách đặt</span>
                                </div>
                            </div>
                        </div>

                        <div className="p-3.5 sm:p-4 rounded-2xl sm:rounded-xl bg-card border border-border/80 shadow-xs flex items-center gap-3.5">
                            <div className="hidden sm:flex p-2.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                                <Users className="w-5 h-5" />
                            </div>
                            <div className="min-w-0 w-full flex flex-col">
                                <div className="order-2 sm:order-1 text-2xl font-extrabold sm:font-bold text-rose-600 dark:text-rose-400 leading-tight mt-1 sm:mt-0">
                                    {timeSlotStats.occupiedCount}
                                </div>
                                <div className="order-1 sm:order-2 text-xs text-muted-foreground font-medium sm:font-normal leading-snug sm:mt-0.5">
                                    Đang phục vụ
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Mobile Cards for Timeslot */}
                    <div className="md:hidden space-y-3">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
                            <Input
                                type="text"
                                value={timeSlotSearch}
                                onChange={(e) => setTimeSlotSearch(e.target.value)}
                                placeholder="Tìm số bàn, vị trí, khách đặt..."
                                aria-label="Tìm bàn theo khung giờ"
                                className="h-10 w-full pl-9 pr-8 text-xs bg-card border-border/80 rounded-xl shadow-xs"
                            />
                            {timeSlotSearch && (
                                <button
                                    type="button"
                                    onClick={() => setTimeSlotSearch('')}
                                    aria-label="Xóa từ khóa tìm kiếm"
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            )}
                        </div>

                        {filteredTimeSlotMobileData.length === 0 && !loadingTimeSlot ? (
                            <div className="bg-card rounded-2xl border border-border/80 shadow-xs p-6">
                                <NoData message="Không có bàn phù hợp với bộ lọc khung giờ này" />
                            </div>
                        ) : (
                            <div className="space-y-2.5">
                                {filteredTimeSlotMobileData.map((row) => {
                                    const badgeStatus = row.isAvailable
                                        ? 'available'
                                        : row.statusForTime === 'reserved'
                                          ? 'reserved'
                                          : 'occupied';
                                    return (
                                        <div
                                            key={row._id || row.id}
                                            className="bg-card rounded-2xl border border-border/80 shadow-xs p-3.5 space-y-3"
                                        >
                                            <div className="flex items-center justify-between gap-3">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <div
                                                        className={`w-11 h-11 rounded-xl border flex items-center justify-center font-extrabold text-sm shrink-0 ${getTableCodeBadgeClass(
                                                            badgeStatus
                                                        )}`}
                                                    >
                                                        {row.tableNumber}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <div className="font-bold text-[15px] text-foreground truncate leading-snug">
                                                            {row.location || 'Chưa xác định'}
                                                        </div>
                                                        <div className="text-xs text-muted-foreground mt-0.5">
                                                            Sức chứa: {row.capacity} khách
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="shrink-0">
                                                    {getTimeSlotStatusBadge(
                                                        row.statusForTime,
                                                        row.isAvailable
                                                    )}
                                                </div>
                                            </div>

                                            <div className="pt-2.5 border-t border-border/60 text-xs">
                                                {row.bookingInfo ? (
                                                    <div className="space-y-0.5">
                                                        <div className="font-semibold text-foreground">
                                                            Khách đặt: {row.bookingInfo.customerName}
                                                        </div>
                                                        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                            <span>SĐT: {row.bookingInfo.phone}</span>
                                                            <span>· {row.bookingInfo.numberOfGuests} khách</span>
                                                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                                                                ({row.bookingInfo.bookingTime})
                                                            </span>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <span className="text-muted-foreground italic">
                                                        Chưa có khách đặt trong khung giờ này
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Desktop Table Container for Timeslot */}
                    <div className="hidden md:block bg-card rounded-xl p-4 sm:p-6 border border-border/80 shadow-xs">
                        <div className="overflow-x-auto w-full">
                            <DynamicTable
                                data={filteredTimeSlotData}
                                columns={timeSlotColumns}
                                pageSize={10}
                                sortable={true}
                                searchable={true}
                                searchPlaceholder="Tìm theo số bàn, vị trí, khách đặt..."
                                filterable={false}
                                groupable={false}
                            />
                        </div>
                        {filteredTimeSlotData.length === 0 && !loadingTimeSlot && (
                            <NoData message="Không có bàn phù hợp với bộ lọc khung giờ này" />
                        )}
                    </div>
                </div>
            )}

            {loading && <Loading />}

            {openAddTable && (
                <UploadTableModel
                    close={() => setOpenAddTable(false)}
                    fetchData={fetchTables}
                />
            )}

            {openEdit && (
                <EditTableModel
                    close={() => setOpenEdit(false)}
                    fetchData={fetchTables}
                    data={editData}
                />
            )}

            {openConfirmBoxDelete && (
                <ConfirmBox
                    close={() => setOpenConfirmBoxDelete(false)}
                    cancel={() => setOpenConfirmBoxDelete(false)}
                    confirm={handleDeleteTable}
                    title="Xóa bàn"
                    message="Bạn có chắc chắn muốn xóa bàn này?"
                    confirmText="Xóa"
                    cancelText="Hủy"
                />
            )}
        </section>
    );
};

export default TableManagementPage;
