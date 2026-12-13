import React, { useState, useEffect, useCallback } from 'react';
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
    Star,
    MessageSquare,
    Reply,
    RefreshCw,
    Search,
    CornerDownRight,
    X,
    Filter,
    FilterX,
    Eye,
    EyeOff,
    Receipt,
    Copy,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { formatTime } from '../utils/formatTime';
import { useLanguage } from '../context/LanguageContext';

const formatReviewDate = (value, language = 'vi') =>
    value
        ? new Date(value).toLocaleDateString(
              language === 'en' ? 'en-US' : 'vi-VN',
              {
                  timeZone: 'Asia/Ho_Chi_Minh',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
              }
          )
        : '—';

export default function ReviewManagementPage() {
    const { t, language, localize } = useLanguage();
    const [reviews, setReviews] = useState([]);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(false);
    const [starFilter, setStarFilter] = useState('');
    const [repliedFilter, setRepliedFilter] = useState('');
    const [hiddenFilter, setHiddenFilter] = useState('');
    const [productFilter, setProductFilter] = useState('');
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');
    const [products, setProducts] = useState([]);
    const [searchTerm, setSearchTerm] = useState('');
    const [replyingId, setReplyingId] = useState(null);
    const [replyComment, setReplyComment] = useState('');
    const [submittingReply, setSubmittingReply] = useState(false);
    const [confirmToggleReview, setConfirmToggleReview] = useState(null);

    const replyTemplates = [
        t('adminReviews.quickReply1'),
        t('adminReviews.quickReply2'),
        t('adminReviews.quickReply3'),
    ];

    useEffect(() => {
        Axios({
            ...SummaryApi.get_product,
            data: { page: 1, limit: 200 },
        })
            .then((res) => {
                if (res.data?.success) {
                    setProducts(res.data.data || []);
                }
            })
            .catch(() => {});
    }, []);

    const fetchAllReviews = useCallback(async () => {
        if (startDate && endDate && startDate > endDate) {
            toast.error(t('adminReviews.invalidDateRange'));
            return;
        }
        try {
            setLoading(true);
            const params = {};
            if (starFilter) params.rating = starFilter;
            if (repliedFilter) params.replied = repliedFilter;
            if (hiddenFilter) params.isHidden = hiddenFilter;
            if (productFilter) params.productId = productFilter;
            if (startDate) params.startDate = startDate;
            if (endDate) params.endDate = endDate;
            if (searchTerm.trim()) params.search = searchTerm.trim();

            const res = await Axios({
                ...SummaryApi.get_all_reviews,
                params,
            });

            if (res.data.success) {
                setReviews(res.data.data || []);
                if (res.data.summary) {
                    setSummary(res.data.summary);
                }
            }
        } catch (error) {
            console.error('Error fetching all reviews:', error);
            toast.error(error?.response?.data?.message || t('adminReviews.errFetchReviews'));
        } finally {
            setLoading(false);
        }
    }, [starFilter, repliedFilter, hiddenFilter, productFilter, startDate, endDate, searchTerm, t]);

    useEffect(() => {
        fetchAllReviews();
    }, [fetchAllReviews]);

    const executeToggleHideReview = async () => {
        if (!confirmToggleReview) return;
        try {
            const res = await Axios({
                url: SummaryApi.toggle_hide_review.url.replace(
                    ':id',
                    confirmToggleReview._id
                ),
                method: SummaryApi.toggle_hide_review.method,
            });

            if (res.data.success) {
                toast.success(
                    res.data.message || t('adminReviews.toastToggleSuccess')
                );
                setConfirmToggleReview(null);
                fetchAllReviews();
            }
        } catch (error) {
            console.error('Error toggling hide review:', error);
            toast.error(
                error.response?.data?.message || t('adminReviews.errToggle')
            );
        }
    };

    const handleSendReply = async (reviewId) => {
        if (!replyComment.trim()) {
            toast.error(t('adminReviews.errEmptyReply'));
            return;
        }

        try {
            setSubmittingReply(true);
            const res = await Axios({
                url: SummaryApi.reply_review.url.replace(':id', reviewId),
                method: SummaryApi.reply_review.method,
                data: { comment: replyComment.trim() },
            });

            if (res.data.success) {
                toast.success(t('adminReviews.toastReplySuccess'));
                setReplyingId(null);
                setReplyComment('');
                fetchAllReviews();
            }
        } catch (error) {
            console.error('Error replying to review:', error);
            toast.error(
                error.response?.data?.message || t('adminReviews.errSendReply')
            );
        } finally {
            setSubmittingReply(false);
        }
    };

    const totalReviews = summary?.totalReviews ?? reviews.length;
    const pendingReplies =
        summary?.pendingReplies ??
        reviews.filter((r) => !r.reply?.comment).length;
    const avgRating =
        summary?.avgRating !== undefined
            ? Number(summary.avgRating).toFixed(1)
            : reviews.length > 0
              ? (
                    reviews.reduce(
                        (acc, r) => acc + (Number(r.rating) || 0),
                        0
                    ) / reviews.length
                ).toFixed(1)
              : '0.0';

    const hasActiveFilters = Boolean(
        starFilter ||
            repliedFilter ||
            hiddenFilter ||
            productFilter ||
            startDate ||
            endDate ||
            searchTerm.trim()
    );

    const clearFilters = () => {
        setStarFilter('');
        setRepliedFilter('');
        setHiddenFilter('');
        setProductFilter('');
        setStartDate('');
        setEndDate('');
        setSearchTerm('');
    };

    const copyOrderCode = (orderCode) => {
        navigator.clipboard?.writeText(orderCode);
        toast.success(
            t('adminReviews.copiedOrderCodeToast', { code: orderCode })
        );
    };

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header */}
            <Card className="p-4 sm:p-6 flex flex-row justify-between items-center gap-3 sm:gap-4 border-border/80 shadow-xs bg-card rounded-xl w-full min-w-0">
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="p-2.5 sm:p-3 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Star className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground truncate">
                            {t('adminReviews.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            {t('adminReviews.subtitle')}
                        </p>
                    </div>
                </div>

                <Button
                    variant="outline"
                    onClick={fetchAllReviews}
                    disabled={loading}
                    aria-label={t('adminReviews.refreshAria')}
                    className="h-10 w-10 sm:w-auto p-0 sm:px-3.5 has-[>svg]:px-0 sm:has-[>svg]:px-3.5 text-xs sm:text-sm font-medium flex items-center gap-2 rounded-xl border-border/80 cursor-pointer justify-center shrink-0"
                >
                    <RefreshCw
                        className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${
                            loading ? 'animate-spin text-primary' : ''
                        }`}
                    />
                    <span className="hidden sm:inline">
                        {t('adminReviews.refresh')}
                    </span>
                </Button>
            </Card>

            {/* Metric Cards */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-3.5">
                <div className="bg-card border border-border/80 rounded-xl p-3 sm:p-4 flex items-center gap-0 sm:gap-3.5 shadow-xs min-w-0">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-primary/10 text-primary items-center justify-center shrink-0">
                        <MessageSquare className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex flex-col-reverse sm:flex-col gap-1 sm:gap-0 w-full">
                        <div className="text-xl sm:text-2xl font-bold text-foreground tracking-tight leading-none sm:leading-tight">
                            {totalReviews}
                        </div>
                        <div className="text-[11px] sm:text-xs font-medium sm:font-normal text-muted-foreground truncate">
                            {t('adminReviews.statTotal')}
                        </div>
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-xl p-3 sm:p-4 flex items-center gap-0 sm:gap-3.5 shadow-xs min-w-0">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-amber-500/10 text-amber-500 items-center justify-center shrink-0">
                        <Star className="w-5 h-5 fill-amber-400" />
                    </div>
                    <div className="min-w-0 flex flex-col-reverse sm:flex-col gap-1 sm:gap-0 w-full">
                        <div className="text-xl sm:text-2xl font-bold text-amber-600 dark:text-amber-400 sm:text-amber-500 flex items-center gap-1 tracking-tight leading-none sm:leading-tight">
                            {avgRating}{' '}
                            <Star
                                size={16}
                                className="fill-amber-500 text-amber-500 sm:fill-amber-400 sm:text-amber-400 shrink-0"
                            />
                        </div>
                        <div className="text-[11px] sm:text-xs font-medium sm:font-normal text-muted-foreground truncate">
                            {t('adminReviews.statAvgRating')}
                        </div>
                    </div>
                </div>

                <div className="bg-card border border-border/80 rounded-xl p-3 sm:p-4 flex items-center gap-0 sm:gap-3.5 shadow-xs min-w-0">
                    <div className="hidden sm:flex p-2.5 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 items-center justify-center shrink-0">
                        <Reply className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex flex-col-reverse sm:flex-col gap-1 sm:gap-0 w-full">
                        <div className="text-xl sm:text-2xl font-bold text-primary sm:text-orange-600 dark:text-orange-400 tracking-tight leading-none sm:leading-tight">
                            {pendingReplies}
                        </div>
                        <div className="text-[11px] sm:text-xs font-medium sm:font-normal text-muted-foreground truncate">
                            {t('adminReviews.statPending')}
                        </div>
                    </div>
                </div>
            </div>

            {/* Stable Filter Card */}
            <div className="bg-card p-3 sm:p-4 rounded-xl border border-border/80 shadow-xs space-y-2.5 sm:space-y-3">
                {/* Row 1: Search + Status Select + Visibility Select + Desktop Reset Button */}
                <div className="flex flex-col xl:flex-row items-stretch xl:items-center gap-2 sm:gap-2.5 min-w-0">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        <Input
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder={t('adminReviews.searchPlaceholder')}
                            className="pl-10 pr-8 h-10 text-xs sm:text-sm w-full rounded-xl bg-background"
                        />
                        {searchTerm && (
                            <button
                                type="button"
                                onClick={() => setSearchTerm('')}
                                aria-label={t('adminReviews.clearSearchAria')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] xl:flex items-center gap-2 sm:gap-2.5 min-w-0 shrink-0">
                        <Select
                            value={repliedFilter || 'ALL'}
                            onValueChange={(val) =>
                                setRepliedFilter(val === 'ALL' ? '' : val)
                            }
                        >
                            <SelectTrigger className="w-full xl:w-64 h-10 rounded-xl bg-background text-xs sm:text-sm">
                                <SelectValue
                                    placeholder={t('adminReviews.allReplies')}
                                />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">
                                    {t('adminReviews.allReplies')}
                                </SelectItem>
                                <SelectItem value="false">
                                    {t('adminReviews.pendingRepliesOption', {
                                        count: pendingReplies,
                                    })}
                                </SelectItem>
                                <SelectItem value="true">
                                    {t('adminReviews.repliedOption')}
                                </SelectItem>
                            </SelectContent>
                        </Select>

                        <Select
                            value={hiddenFilter || 'ALL'}
                            onValueChange={(val) =>
                                setHiddenFilter(val === 'ALL' ? '' : val)
                            }
                        >
                            <SelectTrigger className="w-full xl:w-56 h-10 rounded-xl bg-background text-xs sm:text-sm">
                                <SelectValue
                                    placeholder={t('adminReviews.visibilityAll')}
                                />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="ALL">
                                    {t('adminReviews.visibilityAll')}
                                </SelectItem>
                                <SelectItem value="false">
                                    {t('adminReviews.visibilityPublic')}
                                </SelectItem>
                                <SelectItem value="true">
                                    {t('adminReviews.visibilityHidden')}
                                </SelectItem>
                            </SelectContent>
                        </Select>

                        <Button
                            type="button"
                            variant="outline"
                            disabled={!hasActiveFilters}
                            onClick={clearFilters}
                            className="hidden sm:inline-flex h-10 px-3.5 has-[>svg]:px-3.5 text-xs sm:text-sm font-medium rounded-xl cursor-pointer shrink-0 w-auto"
                        >
                            <FilterX className="w-4 h-4" />
                            {t('adminReviews.resetBtn')}
                        </Button>
                    </div>
                </div>

                {/* Row 1b: Product Filter + Date Range */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5">
                    <Select
                        value={productFilter || 'ALL'}
                        onValueChange={(val) =>
                            setProductFilter(val === 'ALL' ? '' : val)
                        }
                    >
                        <SelectTrigger className="w-full h-10 rounded-xl bg-background text-xs sm:text-sm">
                            <SelectValue placeholder={t('adminReviews.allDishes')} />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="ALL">
                                {t('adminReviews.allDishes')}
                            </SelectItem>
                            {products.map((prod) => (
                                <SelectItem key={prod._id} value={prod._id}>
                                    {localize(prod, 'name') || prod.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground whitespace-nowrap shrink-0">
                            {t('adminReviews.dateFrom')}
                        </span>
                        <Input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                            aria-label={t('adminReviews.dateFrom')}
                            className="h-10 text-xs sm:text-sm rounded-xl bg-background flex-1"
                        />
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground whitespace-nowrap shrink-0">
                            {t('adminReviews.dateTo')}
                        </span>
                        <Input
                            type="date"
                            value={endDate}
                            min={startDate || undefined}
                            onChange={(e) => setEndDate(e.target.value)}
                            aria-label={t('adminReviews.dateTo')}
                            className="h-10 text-xs sm:text-sm rounded-xl bg-background flex-1"
                        />
                    </div>
                </div>

                {/* Row 2: Dedicated Star Rating Pills + Filtered Count */}
                <div className="sm:pt-2.5 sm:border-t sm:border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-2.5">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-1.5 min-w-0">
                        <span className="hidden sm:inline-flex text-xs font-semibold text-muted-foreground sm:mr-1 items-center gap-1 whitespace-nowrap">
                            <Filter size={13} /> {t('adminReviews.filterByStar')}
                        </span>
                        <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap w-full sm:w-auto pb-0.5 sm:pb-0">
                            {['', '5', '4', '3', '2', '1'].map((star) => {
                                const isActive = starFilter === star;
                                return (
                                    <button
                                        key={star || 'all'}
                                        type="button"
                                        onClick={() => setStarFilter(star)}
                                        className={`inline-flex items-center justify-center gap-1 rounded-full text-xs h-8 px-3 sm:px-3.5 font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                                            isActive
                                                ? 'bg-primary text-primary-foreground shadow-xs border border-primary'
                                                : 'bg-background hover:bg-muted/60 text-foreground/80 sm:text-muted-foreground hover:text-foreground border border-border/80'
                                        }`}
                                    >
                                        {star === '' ? (
                                            t('adminReviews.starAll')
                                        ) : (
                                            <>
                                                <span>{star}</span>
                                                <Star
                                                    size={11}
                                                    className={
                                                        isActive
                                                            ? 'fill-current'
                                                            : 'fill-amber-500 text-amber-500 sm:fill-amber-400 sm:text-amber-400'
                                                    }
                                                />
                                            </>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <span className="hidden sm:inline text-xs text-muted-foreground whitespace-nowrap">
                        {t('adminReviews.showingCount')}{' '}
                        <strong className="text-foreground">
                            {reviews.length}
                        </strong>{' '}
                        {t('adminReviews.ofTotalReviews', {
                            total: totalReviews,
                        })}
                    </span>

                    {hasActiveFilters && (
                        <div className="flex sm:hidden items-center justify-between gap-2 pt-2 border-t border-border/60">
                            <span className="text-xs text-muted-foreground">
                                {t('adminReviews.showingCount')}{' '}
                                <strong className="text-foreground">
                                    {reviews.length}
                                </strong>{' '}
                                {t('adminReviews.ofTotalReviews', {
                                    total: totalReviews,
                                })}
                            </span>
                            <button
                                type="button"
                                onClick={clearFilters}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                            >
                                <FilterX className="w-3.5 h-3.5" />
                                {t('adminReviews.resetBtn')}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Reviews List */}
            <div className="space-y-4">
                {loading ? (
                    <Card className="py-14 px-4 text-center text-muted-foreground rounded-xl bg-card border-border/80">
                        <RefreshCw className="w-6 h-6 animate-spin mx-auto text-primary mb-2.5" />
                        <p className="text-xs sm:text-sm">
                            {t('adminReviews.loadingList')}
                        </p>
                    </Card>
                ) : reviews.length === 0 ? (
                    <Card className="py-14 px-4 text-center text-muted-foreground border-dashed rounded-xl bg-card/50">
                        <div className="w-12 h-12 rounded-xl bg-muted/60 text-muted-foreground/60 flex items-center justify-center mx-auto mb-2.5">
                            <MessageSquare size={24} />
                        </div>
                        <p className="text-sm font-bold text-foreground">
                            {hasActiveFilters
                                ? t('adminReviews.emptyFilteredTitle')
                                : t('adminReviews.emptyTitle')}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto">
                            {hasActiveFilters
                                ? t('adminReviews.emptyFilteredDesc')
                                : t('adminReviews.emptyDesc')}
                        </p>
                        {hasActiveFilters && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={clearFilters}
                                className="mt-3 text-xs rounded-xl cursor-pointer mx-auto"
                            >
                                {t('adminReviews.resetFiltersBtn')}
                            </Button>
                        )}
                    </Card>
                ) : (
                    reviews.map((rev) => {
                        const isReplying = replyingId === rev._id;
                        const hasReply = Boolean(rev.reply?.comment);
                        const productName =
                            localize(rev.productId, 'name') ||
                            rev.productId?.name;

                        return (
                            <Card
                                key={rev._id}
                                className="p-4 sm:p-6 space-y-3 sm:space-y-3.5 border-border/80 shadow-xs hover:shadow-sm transition-shadow bg-card rounded-xl overflow-hidden"
                            >
                                {/* Mobile Card Header */}
                                <div className="sm:hidden space-y-1.5 min-w-0">
                                    <div className="flex items-start justify-between gap-2.5 min-w-0">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <h4 className="font-bold text-[15px] text-foreground truncate">
                                                    {rev.userId?.name ||
                                                        t(
                                                            'adminReviews.guestFallback'
                                                        )}
                                                </h4>
                                                {rev.isHidden && (
                                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30 shrink-0">
                                                        <EyeOff size={10} />{' '}
                                                        {t(
                                                            'adminReviews.hiddenShort'
                                                        )}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground mt-0.5">
                                                {rev.orderId ? (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            copyOrderCode(
                                                                rev.orderId
                                                            )
                                                        }
                                                        title={t(
                                                            'adminReviews.copyOrderCodeTitle'
                                                        )}
                                                        className="inline-flex items-center gap-1 hover:text-primary transition-colors cursor-pointer font-medium"
                                                    >
                                                        <span>
                                                            {t(
                                                                'adminReviews.orderShort',
                                                                {
                                                                    code: rev.orderId,
                                                                }
                                                            )}
                                                        </span>
                                                    </button>
                                                ) : (
                                                    <span>
                                                        {t(
                                                            'adminReviews.noOrderCodeShort'
                                                        )}
                                                    </span>
                                                )}
                                                <span aria-hidden="true">·</span>
                                                <span>
                                                    {formatReviewDate(
                                                        rev.createdAt,
                                                        language
                                                    )}
                                                </span>
                                            </div>
                                        </div>

                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-bold shrink-0">
                                            <span>
                                                {Number(
                                                    rev.rating || 0
                                                ).toFixed(1)}
                                            </span>
                                            <Star
                                                size={12}
                                                className="fill-amber-500 text-amber-500 shrink-0"
                                            />
                                        </span>
                                    </div>

                                    {productName && (
                                        <div className="flex items-center gap-2 pt-0.5 min-w-0">
                                            {rev.productId?.image?.[0] && (
                                                <img
                                                    src={rev.productId.image[0]}
                                                    alt={productName}
                                                    className="w-6 h-6 rounded-md object-cover border border-border/80 shrink-0"
                                                />
                                            )}
                                            <span className="text-xs font-medium text-muted-foreground truncate">
                                                {productName}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Desktop Card Header */}
                                <div className="hidden sm:flex sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5 min-w-0">
                                    {/* Left: Dish Image, Dish Name, Stars & Order ID Badge */}
                                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                        {rev.productId?.image?.[0] ? (
                                            <img
                                                src={rev.productId.image[0]}
                                                alt={productName}
                                                className="w-14 h-14 rounded-xl object-cover border border-border shrink-0"
                                            />
                                        ) : (
                                            <div className="w-14 h-14 rounded-xl bg-muted flex items-center justify-center text-lg shrink-0">
                                                🍲
                                            </div>
                                        )}
                                        <div className="min-w-0 flex-1 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                                                <h4 className="font-bold text-base text-foreground truncate max-w-full">
                                                    {productName ||
                                                        t(
                                                            'adminReviews.dishFallback'
                                                        )}
                                                </h4>

                                                {/* Order ID Badge */}
                                                {rev.orderId ? (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary border border-primary/25 text-[11px] font-semibold max-w-full min-w-0">
                                                        <Receipt
                                                            size={12}
                                                            className="shrink-0"
                                                        />
                                                        <span className="shrink-0">
                                                            {t(
                                                                'adminReviews.orderCodeLabel'
                                                            )}
                                                        </span>
                                                        <strong className="font-mono tracking-wide truncate">
                                                            {rev.orderId}
                                                        </strong>
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                copyOrderCode(
                                                                    rev.orderId
                                                                )
                                                            }
                                                            aria-label={t(
                                                                'adminReviews.copyOrderCodeAria',
                                                                {
                                                                    code: rev.orderId,
                                                                }
                                                            )}
                                                            title={t(
                                                                'adminReviews.copyOrderCodeTitle'
                                                            )}
                                                            className="ml-0.5 p-0.5 rounded hover:bg-primary/15 text-primary transition-colors cursor-pointer shrink-0"
                                                        >
                                                            <Copy size={11} />
                                                        </button>
                                                    </span>
                                                ) : (
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-muted text-muted-foreground border border-border text-[11px] font-medium whitespace-nowrap">
                                                        <Receipt
                                                            size={12}
                                                            className="shrink-0"
                                                        />
                                                        {t(
                                                            'adminReviews.noOrderCodeDesktop'
                                                        )}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex items-center gap-1.5">
                                                <div className="flex items-center gap-0.5">
                                                    {[1, 2, 3, 4, 5].map(
                                                        (s) => (
                                                            <Star
                                                                key={s}
                                                                size={13}
                                                                className={
                                                                    s <=
                                                                    rev.rating
                                                                        ? 'fill-amber-400 text-amber-400'
                                                                        : 'text-muted-foreground/30'
                                                                }
                                                            />
                                                        )
                                                    )}
                                                </div>
                                                <span className="text-xs font-bold text-amber-500">
                                                    {t(
                                                        'adminReviews.starsCount',
                                                        { count: rev.rating }
                                                    )}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Right: Customer Info, Timestamp & Visibility Status */}
                                    <div className="text-right shrink-0 space-y-1">
                                        <div className="text-sm font-bold text-foreground">
                                            {t('adminReviews.customerPrefix')}{' '}
                                            {rev.userId?.name ||
                                                t('adminReviews.guestFallback')}
                                        </div>
                                        <div className="text-[11px] text-muted-foreground">
                                            {formatTime(
                                                rev.createdAt,
                                                language
                                            )}
                                        </div>
                                        <div className="flex justify-end gap-1.5 pt-0.5">
                                            {hasReply ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25">
                                                    {t(
                                                        'adminReviews.badgeReplied'
                                                    )}
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/25">
                                                    {t(
                                                        'adminReviews.badgePending'
                                                    )}
                                                </span>
                                            )}
                                            {rev.isHidden ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/30">
                                                    <EyeOff size={11} />{' '}
                                                    {t(
                                                        'adminReviews.badgeHidden'
                                                    )}
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                                    <Eye size={11} />{' '}
                                                    {t(
                                                        'adminReviews.badgeVisible'
                                                    )}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                {/* Review content */}
                                <div className="text-sm text-foreground/90 leading-relaxed sm:bg-muted/20 sm:p-3.5 sm:rounded-xl sm:border sm:border-border/40 break-words whitespace-pre-wrap">
                                    {rev.comment}
                                </div>

                                {/* Existing reply if any */}
                                {hasReply && (
                                    <div className="p-3 sm:p-4 rounded-xl bg-primary/5 sm:bg-primary/10 border-l-2 sm:border-l-4 border-l-primary text-xs space-y-1 sm:space-y-1.5">
                                        <div className="flex items-center justify-between gap-2 font-bold text-primary">
                                            <span className="flex items-center gap-1.5 min-w-0">
                                                <CornerDownRight
                                                    size={14}
                                                    className="hidden sm:inline shrink-0"
                                                />
                                                <span className="truncate">
                                                    {t(
                                                        'adminReviews.replyHeader',
                                                        {
                                                            name:
                                                                rev.reply
                                                                    .repliedBy
                                                                    ?.name ||
                                                                t(
                                                                    'adminReviews.managerFallback'
                                                                ),
                                                        }
                                                    )}
                                                </span>
                                            </span>
                                            <span className="font-normal text-muted-foreground text-[11px] shrink-0">
                                                <span className="sm:hidden">
                                                    {formatReviewDate(
                                                        rev.reply.repliedAt,
                                                        language
                                                    )}
                                                </span>
                                                <span className="hidden sm:inline">
                                                    {formatTime(
                                                        rev.reply.repliedAt,
                                                        language
                                                    )}
                                                </span>
                                            </span>
                                        </div>
                                        <p className="text-[13px] sm:text-xs text-foreground/90 leading-relaxed sm:pl-5 break-words whitespace-pre-wrap">
                                            {rev.reply.comment}
                                        </p>
                                    </div>
                                )}

                                {/* Reply action button / form */}
                                {!isReplying ? (
                                    <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-2.5 pt-3 border-t border-border/60 sm:pt-1 sm:border-t-0">
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() =>
                                                setConfirmToggleReview(rev)
                                            }
                                            className={`h-9 px-3.5 has-[>svg]:px-3.5 text-xs flex items-center gap-1.5 font-semibold rounded-xl cursor-pointer ${
                                                rev.isHidden
                                                    ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
                                                    : 'border-border/80 sm:border-rose-500/30 text-foreground sm:text-rose-600 dark:sm:text-rose-400 hover:bg-muted sm:hover:bg-rose-500/10'
                                            }`}
                                            title={
                                                rev.isHidden
                                                    ? t(
                                                          'adminReviews.showTooltip'
                                                      )
                                                    : t(
                                                          'adminReviews.hideTooltip'
                                                      )
                                            }
                                        >
                                            {rev.isHidden ? (
                                                <>
                                                    <Eye size={14} />
                                                    <span>
                                                        {t(
                                                            'adminReviews.showBtn'
                                                        )}
                                                    </span>
                                                </>
                                            ) : (
                                                <>
                                                    <EyeOff size={14} />
                                                    <span>
                                                        {t(
                                                            'adminReviews.hideBtn'
                                                        )}
                                                    </span>
                                                </>
                                            )}
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant={
                                                hasReply ? 'outline' : 'default'
                                            }
                                            onClick={() => {
                                                setReplyingId(rev._id);
                                                setReplyComment(
                                                    rev.reply?.comment || ''
                                                );
                                            }}
                                            className={`h-9 px-3.5 has-[>svg]:px-3.5 text-xs flex items-center gap-1.5 font-semibold rounded-xl cursor-pointer ${
                                                !hasReply
                                                    ? 'bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs'
                                                    : 'border-border/80 text-foreground hover:bg-muted'
                                            }`}
                                        >
                                            <Reply size={14} />
                                            <span>
                                                {hasReply
                                                    ? t(
                                                          'adminReviews.editReplyBtn'
                                                      )
                                                    : t(
                                                          'adminReviews.replyBtn'
                                                      )}
                                            </span>
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="space-y-3 pt-3 border-t border-border animate-in fade-in duration-150">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <label className="text-xs font-bold text-muted-foreground">
                                                {t(
                                                    'adminReviews.publicReplyLabel'
                                                )}
                                            </label>
                                            <span className="text-[11px] text-muted-foreground">
                                                {t(
                                                    'adminReviews.quickReplyHint'
                                                )}
                                            </span>
                                        </div>

                                        <div className="flex flex-wrap gap-1.5">
                                            {replyTemplates.map((tmpl, idx) => (
                                                <button
                                                    key={idx}
                                                    type="button"
                                                    title={tmpl}
                                                    onClick={() =>
                                                        setReplyComment(tmpl)
                                                    }
                                                    className="text-[11px] bg-muted/60 hover:bg-muted text-foreground px-2.5 py-1 rounded-lg border border-border/80 font-medium text-left max-w-full sm:max-w-md truncate transition-colors cursor-pointer"
                                                >
                                                    {tmpl}
                                                </button>
                                            ))}
                                        </div>

                                        <Textarea
                                            value={replyComment}
                                            onChange={(e) =>
                                                setReplyComment(e.target.value)
                                            }
                                            placeholder={t(
                                                'adminReviews.replyPlaceholder'
                                            )}
                                            rows={3}
                                            className="text-xs sm:text-sm rounded-xl bg-background focus:ring-2 focus:ring-primary/20"
                                        />

                                        <div className="flex justify-end gap-2.5">
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                    setReplyingId(null);
                                                    setReplyComment('');
                                                }}
                                                className="text-xs h-9 px-4 font-semibold rounded-xl cursor-pointer"
                                            >
                                                {t('adminReviews.cancelBtn')}
                                            </Button>
                                            <Button
                                                size="sm"
                                                disabled={submittingReply}
                                                onClick={() =>
                                                    handleSendReply(rev._id)
                                                }
                                                className="text-xs h-9 px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl shadow-xs cursor-pointer"
                                            >
                                                {submittingReply
                                                    ? t(
                                                          'adminReviews.savingBtn'
                                                      )
                                                    : t(
                                                          'adminReviews.sendReplyBtn'
                                                      )}
                                            </Button>
                                        </div>
                                    </div>
                                )}
                            </Card>
                        );
                    })
                )}
            </div>

            {confirmToggleReview && (
                <ConfirmBox
                    open={Boolean(confirmToggleReview)}
                    close={() => setConfirmToggleReview(null)}
                    cancel={() => setConfirmToggleReview(null)}
                    confirm={executeToggleHideReview}
                    title={
                        confirmToggleReview.isHidden
                            ? t('adminReviews.confirmShowTitle')
                            : t('adminReviews.confirmHideTitle')
                    }
                    message={
                        confirmToggleReview.isHidden
                            ? t('adminReviews.confirmShowMsg')
                            : t('adminReviews.confirmHideMsg')
                    }
                    confirmText={
                        confirmToggleReview.isHidden
                            ? t('adminReviews.confirmShowBtn')
                            : t('adminReviews.confirmHideBtn')
                    }
                    cancelText={t('adminReviews.cancelBtn')}
                    confirmVariant={
                        confirmToggleReview.isHidden ? 'default' : 'destructive'
                    }
                />
            )}
        </section>
    );
}
