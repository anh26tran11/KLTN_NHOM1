import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';
import { vi } from 'date-fns/locale';
import {
    Calendar,
    CalendarCheck2,
    Ban,
    Users,
    CheckCircle2,
    FilterX,
    RefreshCw,
    Clock,
    PieChart as PieChartIcon,
    TrendingUp,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Bar, Pie, Line } from 'react-chartjs-2';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';

const periodPresets = [
    { key: 'today', label: 'Hôm nay' },
    { key: '7days', label: '7 ngày qua' },
    { key: '30days', label: '30 ngày qua' },
    { key: 'thismonth', label: 'Tháng này' },
    { key: 'all', label: 'Tất cả' },
    { key: 'custom', label: 'Tùy chọn ngày' },
];

const BookingsTab = () => {
    const navigate = useNavigate();
    const [loading, setLoading] = useState(false);
    const [bookingData, setBookingData] = useState(null);
    const [dateRange, setDateRange] = useState('30days');
    const [filters, setFilters] = useState(() => {
        const today = new Date();
        return {
            startDate: `${format(subDays(today, 30), 'yyyy-MM-dd')}T00:00:00`,
            endDate: `${format(today, 'yyyy-MM-dd')}T23:59:59`,
        };
    });
    const [dateError, setDateError] = useState('');

    useEffect(() => {
        if (dateRange === 'custom') return;

        let startDate = '';
        let endDate = '';
        const today = new Date();

        switch (dateRange) {
            case 'today':
                startDate = format(today, 'yyyy-MM-dd');
                endDate = format(today, 'yyyy-MM-dd');
                break;
            case '7days':
                startDate = format(subDays(today, 7), 'yyyy-MM-dd');
                endDate = format(today, 'yyyy-MM-dd');
                break;
            case '30days':
                startDate = format(subDays(today, 30), 'yyyy-MM-dd');
                endDate = format(today, 'yyyy-MM-dd');
                break;
            case 'thismonth':
                startDate = format(startOfMonth(today), 'yyyy-MM-dd');
                endDate = format(endOfMonth(today), 'yyyy-MM-dd');
                break;
            case 'all':
            default:
                startDate = '';
                endDate = '';
                break;
        }

        setDateError('');
        setFilters({
            startDate: startDate ? `${startDate}T00:00:00` : '',
            endDate: endDate ? `${endDate}T23:59:59` : '',
        });
    }, [dateRange]);

    const loadBookingReport = useCallback(async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) {
            navigate('/login');
            return;
        }

        try {
            setLoading(true);
            const params = new URLSearchParams();
            if (filters.startDate) params.append('startDate', filters.startDate);
            if (filters.endDate) params.append('endDate', filters.endDate);

            const queryStr = params.toString();
            const response = await Axios({
                ...SummaryApi.booking_report,
                url: queryStr
                    ? `${SummaryApi.booking_report.url}?${queryStr}`
                    : SummaryApi.booking_report.url,
            });

            if (response.data.success) {
                setBookingData(response.data.data);
            }
        } catch (error) {
            toast.error(
                error?.response?.data?.message ||
                    'Có lỗi xảy ra khi tải báo cáo đặt bàn'
            );
        } finally {
            setLoading(false);
        }
    }, [filters, navigate]);

    useEffect(() => {
        loadBookingReport();
    }, [loadBookingReport]);

    const handleCustomDateChange = (field, rawDate) => {
        const formatted =
            field === 'startDate'
                ? rawDate
                    ? `${rawDate}T00:00:00`
                    : ''
                : rawDate
                  ? `${rawDate}T23:59:59`
                  : '';

        const next = { ...filters, [field]: formatted };
        if (next.startDate && next.endDate) {
            if (new Date(next.startDate) > new Date(next.endDate)) {
                setDateError(
                    'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc'
                );
                return;
            }
        }
        setDateError('');
        if (dateRange !== 'custom') {
            setDateRange('custom');
        }
        setFilters(next);
    };

    const resetFilters = () => {
        setDateRange('30days');
        setDateError('');
    };

    const totalBookings = bookingData?.summary?.totalBookings || 0;

    const peakHoursChartData =
        bookingData?.peakHours?.length > 0
            ? {
                  labels: bookingData.peakHours.map((item) => item.hour),
                  datasets: [
                      {
                          label: 'Số lượt đặt bàn',
                          data: bookingData.peakHours.map((item) => item.count),
                          backgroundColor: 'rgba(174, 77, 31, 0.85)',
                          borderColor: '#ae4d1f',
                          borderWidth: 1,
                          borderRadius: 6,
                      },
                  ],
              }
            : null;

    const statusChartData =
        bookingData?.statusDistribution && totalBookings > 0
            ? {
                  labels: [
                      'Chờ xác nhận',
                      'Đã xác nhận',
                      'Hoàn thành',
                      'Đã hủy',
                  ],
                  datasets: [
                      {
                          data: [
                              bookingData.statusDistribution.pending || 0,
                              bookingData.statusDistribution.confirmed || 0,
                              bookingData.statusDistribution.completed || 0,
                              bookingData.statusDistribution.cancelled || 0,
                          ],
                          backgroundColor: [
                              'rgba(245, 158, 11, 0.8)',
                              'rgba(56, 189, 248, 0.8)',
                              'rgba(16, 185, 129, 0.8)',
                              'rgba(244, 63, 94, 0.8)',
                          ],
                          borderColor: [
                              '#f59e0b',
                              '#38bdf8',
                              '#10b981',
                              '#f43f5e',
                          ],
                          borderWidth: 1.5,
                      },
                  ],
              }
            : null;

    const bookingsByDateChartData =
        bookingData?.bookingsByDate?.length > 0
            ? {
                  labels: bookingData.bookingsByDate.map((item) =>
                      format(new Date(item.date), 'dd/MM', { locale: vi })
                  ),
                  datasets: [
                      {
                          label: 'Số lượt đặt bàn',
                          data: bookingData.bookingsByDate.map(
                              (item) => item.count
                          ),
                          borderColor: '#10b981',
                          backgroundColor: 'rgba(16, 185, 129, 0.2)',
                          fill: true,
                          tension: 0.35,
                      },
                  ],
              }
            : null;

    const baseChartOptions = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                labels: {
                    color: '#a8a29e',
                    usePointStyle: true,
                    font: { size: 12, weight: '600' },
                },
            },
            tooltip: {
                backgroundColor: 'rgba(24, 24, 27, 0.94)',
                titleColor: '#fafafa',
                bodyColor: '#e4e4e7',
                borderColor: 'rgba(174, 77, 31, 0.35)',
                borderWidth: 1,
                padding: 10,
            },
        },
        scales: {
            x: {
                ticks: { color: '#a8a29e', font: { size: 11 } },
                grid: { color: 'rgba(168, 162, 158, 0.12)' },
            },
            y: {
                beginAtZero: true,
                ticks: {
                    color: '#a8a29e',
                    precision: 0,
                    stepSize: 1,
                    font: { size: 11 },
                },
                grid: { color: 'rgba(168, 162, 158, 0.12)' },
            },
        },
    };

    return (
        <div className="space-y-3.5 sm:space-y-4 min-w-0">
            {/* Compact One-Line Period Filter Toolbar */}
            <div className="rounded-2xl sm:rounded-xl border border-border/80 bg-card p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-xs">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-1.5">
                        <span className="text-xs font-semibold text-muted-foreground sm:mr-1 inline-flex items-center gap-1.5 shrink-0">
                            <Calendar className="w-3.5 h-3.5" /> Kỳ thống kê:
                        </span>
                        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
                            {periodPresets.map((preset) => {
                                const active = dateRange === preset.key;
                                return (
                                    <button
                                        key={preset.key}
                                        type="button"
                                        onClick={() => setDateRange(preset.key)}
                                        className={`h-9 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-sm font-semibold transition-all cursor-pointer whitespace-nowrap text-center ${
                                            active
                                                ? 'bg-primary text-primary-foreground shadow-xs'
                                                : 'bg-background hover:bg-muted/70 text-muted-foreground hover:text-foreground border border-border/70'
                                        }`}
                                    >
                                        {preset.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-2 w-full sm:w-auto shrink-0">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={loadBookingReport}
                            disabled={loading}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <RefreshCw
                                className={`w-3.5 h-3.5 ${
                                    loading ? 'animate-spin text-primary' : ''
                                }`}
                            />
                            <span>Làm mới</span>
                        </Button>
                        <Button
                            type="button"
                            variant="outline"
                            disabled={dateRange === '30days'}
                            onClick={resetFilters}
                            className="h-9 px-3.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer w-full sm:w-auto justify-center"
                        >
                            <FilterX className="w-3.5 h-3.5" />
                            <span>Đặt lại</span>
                        </Button>
                    </div>
                </div>

                {dateRange === 'custom' && (
                    <div className="pt-2.5 border-t border-border/60 grid grid-cols-2 gap-2 sm:gap-3">
                        <div className="space-y-1 min-w-0">
                            <label className="text-xs font-semibold text-muted-foreground">
                                Từ ngày
                            </label>
                            <input
                                type="date"
                                className={`w-full min-w-0 h-10 border ${
                                    dateError
                                        ? 'border-rose-500'
                                        : 'border-border'
                                } bg-background text-foreground px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm`}
                                value={filters.startDate?.split('T')[0] || ''}
                                onChange={(e) =>
                                    handleCustomDateChange(
                                        'startDate',
                                        e.target.value
                                    )
                                }
                                max={filters.endDate?.split('T')[0] || ''}
                            />
                        </div>
                        <div className="space-y-1 min-w-0">
                            <label className="text-xs font-semibold text-muted-foreground">
                                Đến ngày
                            </label>
                            <input
                                type="date"
                                className={`w-full min-w-0 h-10 border ${
                                    dateError
                                        ? 'border-rose-500'
                                        : 'border-border'
                                } bg-background text-foreground px-2.5 sm:px-3 rounded-xl text-xs sm:text-sm`}
                                value={filters.endDate?.split('T')[0] || ''}
                                onChange={(e) =>
                                    handleCustomDateChange(
                                        'endDate',
                                        e.target.value
                                    )
                                }
                                min={filters.startDate?.split('T')[0] || ''}
                            />
                            {dateError && (
                                <p className="text-xs text-rose-500 font-medium">
                                    {dateError}
                                </p>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* 4 Modern KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            Tổng lượt đặt bàn
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-foreground truncate">
                            {bookingData?.summary?.totalBookings ?? 0}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Trong kỳ đang chọn
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-primary/15 text-primary items-center justify-center shrink-0">
                        <CalendarCheck2 className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            Đã xác nhận / Hoàn tất
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-emerald-600 dark:text-emerald-400 truncate">
                            {(bookingData?.summary?.confirmedBookings || 0) +
                                (bookingData?.summary?.completedBookings || 0)}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Chờ duyệt:{' '}
                            {bookingData?.summary?.pendingBookings || 0} lịch
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 items-center justify-center shrink-0">
                        <CheckCircle2 className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            Số khách trung bình
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-sky-600 dark:text-sky-400 truncate">
                            {bookingData?.summary?.avgPartySize ?? 0} người
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Quy mô nhóm khách / bàn
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-sky-500/15 text-sky-500 items-center justify-center shrink-0">
                        <Users className="w-5 h-5" />
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-2xl sm:rounded-xl p-3.5 sm:p-5 flex items-center justify-between shadow-xs min-w-0">
                    <div className="space-y-0.5 min-w-0 sm:pr-2">
                        <p className="text-xs font-medium sm:font-bold sm:uppercase sm:tracking-wider text-muted-foreground truncate">
                            Tỷ lệ hủy lịch
                        </p>
                        <p className="text-lg min-[390px]:text-xl sm:text-2xl font-extrabold sm:font-bold tabular-nums text-rose-600 dark:text-rose-400 truncate">
                            {bookingData?.summary?.cancellationRate ?? 0}%
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">
                            Đã hủy:{' '}
                            {bookingData?.summary?.cancelledBookings || 0} lịch
                        </p>
                    </div>
                    <div className="hidden sm:flex w-11 h-11 rounded-xl bg-rose-500/15 text-rose-500 items-center justify-center shrink-0">
                        <Ban className="w-5 h-5" />
                    </div>
                </div>
            </div>

            {loading ? (
                <Card className="py-14 px-4 text-center text-muted-foreground rounded-xl bg-card border-border/80">
                    <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2.5" />
                    <p className="text-sm font-medium">
                        Đang tải dữ liệu báo cáo đặt bàn...
                    </p>
                </Card>
            ) : totalBookings === 0 ? (
                <Card className="py-14 px-4 text-center text-muted-foreground border-dashed rounded-xl bg-card/50">
                    <CalendarCheck2 className="w-11 h-11 mx-auto mb-2.5 opacity-40" />
                    <p className="text-sm sm:text-base font-bold text-foreground">
                        Chưa có lịch đặt bàn nào trong khoảng thời gian này
                    </p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
                        Hãy chọn kỳ thống kê "Tất cả" để xem toàn bộ lịch đặt bàn
                        đã ghi nhận trên hệ thống.
                    </p>
                    {dateRange !== 'all' && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setDateRange('all')}
                            className="mt-3 h-9 px-4 text-xs font-semibold rounded-xl cursor-pointer mx-auto"
                        >
                            Xem tất cả thời gian
                        </Button>
                    )}
                </Card>
            ) : (
                <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
                        <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card shadow-xs space-y-3 min-w-0">
                            <div className="flex items-center gap-2">
                                <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
                                <div className="min-w-0">
                                    <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                        Khung giờ đặt bàn cao điểm
                                    </h2>
                                    <p className="text-[11px] sm:text-xs text-muted-foreground">
                                        Các khung giờ thực khách đặt trước nhiều
                                        nhất
                                    </p>
                                </div>
                            </div>
                            <div className="h-56 sm:h-64">
                                {peakHoursChartData ? (
                                    <Bar
                                        data={peakHoursChartData}
                                        options={{
                                            ...baseChartOptions,
                                            plugins: {
                                                ...baseChartOptions.plugins,
                                                legend: { display: false },
                                            },
                                        }}
                                    />
                                ) : null}
                            </div>
                        </Card>

                        <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card shadow-xs space-y-3 min-w-0">
                            <div className="flex items-center gap-2">
                                <PieChartIcon className="w-4 h-4 sm:w-5 sm:h-5 text-sky-500 shrink-0" />
                                <div className="min-w-0">
                                    <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                        Phân bố trạng thái đặt bàn
                                    </h2>
                                    <p className="text-[11px] sm:text-xs text-muted-foreground">
                                        Tỷ trọng lịch chờ duyệt, xác nhận, hoàn
                                        thành và hủy
                                    </p>
                                </div>
                            </div>
                            <div className="h-56 sm:h-64 flex items-center justify-center">
                                {statusChartData ? (
                                    <div className="max-w-xs w-full h-full">
                                        <Pie
                                            data={statusChartData}
                                            options={{
                                                responsive: true,
                                                maintainAspectRatio: false,
                                                plugins: {
                                                    legend: {
                                                        position: 'bottom',
                                                        labels: {
                                                            color: '#a8a29e',
                                                            usePointStyle: true,
                                                            padding: 14,
                                                            font: {
                                                                size: 12,
                                                                weight: '600',
                                                            },
                                                        },
                                                    },
                                                    tooltip:
                                                        baseChartOptions.plugins
                                                            .tooltip,
                                                },
                                            }}
                                        />
                                    </div>
                                ) : null}
                            </div>
                        </Card>
                    </div>

                    {bookingsByDateChartData && (
                        <Card className="p-3.5 sm:p-5 rounded-2xl sm:rounded-xl border border-border/80 bg-card shadow-xs space-y-3 min-w-0">
                            <div className="flex items-center gap-2">
                                <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-500 shrink-0" />
                                <div className="min-w-0">
                                    <h2 className="text-[15px] sm:text-base font-bold text-foreground">
                                        Xu hướng lượng đặt bàn theo ngày
                                    </h2>
                                    <p className="text-[11px] sm:text-xs text-muted-foreground">
                                        Biến động số lượng lịch đặt bàn qua từng
                                        ngày
                                    </p>
                                </div>
                            </div>
                            <div className="h-56 sm:h-64">
                                <Line
                                    data={bookingsByDateChartData}
                                    options={baseChartOptions}
                                />
                            </div>
                        </Card>
                    )}
                </>
            )}
        </div>
    );
};

export default BookingsTab;
