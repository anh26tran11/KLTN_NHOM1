import React, { useState, useEffect, useCallback } from 'react';
import { useSelector } from 'react-redux';
import { Star, MessageSquare, Send, CheckCircle2, CornerDownRight, ThumbsUp, Sparkles, Pencil, Trash2, AlertCircle, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { formatTime } from '../utils/formatTime';
import { useLanguage } from '../context/LanguageContext';

export default function ProductReviews({ productId, productName }) {
    const { t } = useLanguage();
    const user = useSelector((state) => state.user);
    const [reviews, setReviews] = useState([]);
    const [stats, setStats] = useState({ totalReviews: 0, averageRating: 0, breakdown: {} });
    const [, setLoading] = useState(false);

    // PB19 - Check customer ordered status to prevent fake reviews
    const [canReviewState, setCanReviewState] = useState({
        hasOrdered: false,
        hasReviewed: false,
        canReview: false,
        userReview: null
    });
    const [, setLoadingCanReview] = useState(false);

    // Write review form state
    const [showForm, setShowForm] = useState(false);
    const [rating, setRating] = useState(5);
    const [hoverRating, setHoverRating] = useState(0);
    const [comment, setComment] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [moderationError, setModerationError] = useState('');

    // Edit review state
    const [editingReview, setEditingReview] = useState(null);
    const [editRating, setEditRating] = useState(5);
    const [editComment, setEditComment] = useState('');
    const [submittingEdit, setSubmittingEdit] = useState(false);
    const [editModerationError, setEditModerationError] = useState('');

    const fetchReviews = useCallback(async () => {
        if (!productId) return;
        try {
            setLoading(true);
            const res = await Axios({
                url: SummaryApi.get_product_reviews.url.replace(':productId', productId),
                method: SummaryApi.get_product_reviews.method
            });
            if (res.data.success) {
                setReviews(res.data.data.reviews || []);
                setStats({
                    totalReviews: res.data.data.totalReviews || 0,
                    averageRating: res.data.data.averageRating || 0,
                    breakdown: res.data.data.breakdown || {}
                });
            }
        } catch (error) {
            console.error('Error fetching reviews:', error);
        } finally {
            setLoading(false);
        }
    }, [productId]);

    const fetchCanReview = useCallback(async () => {
        if (!productId || !user?._id) return;
        try {
            setLoadingCanReview(true);
            const res = await Axios({
                url: SummaryApi.check_can_review.url.replace(':productId', productId),
                method: SummaryApi.check_can_review.method
            });
            if (res.data.success) {
                setCanReviewState(res.data.data);
            }
        } catch (error) {
            console.error('Error checking can review:', error);
        } finally {
            setLoadingCanReview(false);
        }
    }, [productId, user?._id]);

    useEffect(() => {
        fetchReviews();
        fetchCanReview();
    }, [fetchReviews, fetchCanReview]);

    // Handle submit new review
    const handleSubmitReview = async (e) => {
        e.preventDefault();
        if (!user?._id) {
            toast.error(t('reviews.loginRequired'));
            return;
        }

        if (!canReviewState.hasOrdered) {
            toast.error(t('reviews.orderRequired'));
            return;
        }

        if (!comment.trim()) {
            toast.error(t('reviews.commentRequired'));
            return;
        }

        try {
            setSubmitting(true);
            setModerationError('');
            const res = await Axios({
                ...SummaryApi.create_review,
                data: {
                    productId,
                    orderId: canReviewState.matchedOrderId || null,
                    rating,
                    comment: comment.trim()
                }
            });

            if (res.data.success) {
                toast.success(t('reviews.submitSuccess'));
                setComment('');
                setModerationError('');
                setShowForm(false);
                fetchReviews();
                fetchCanReview();
            }
        } catch (error) {
            console.error('Error submitting review:', error);
            const errMsg = error.response?.data?.message || t('reviews.submitError');
            if (error.response?.data?.code === 'CONTENT_VIOLATION') {
                setModerationError(errMsg);
            }
            toast.error(errMsg);
        } finally {
            setSubmitting(false);
        }
    };

    // PB19 - Handle customer editing their own review
    const handleStartEdit = (rev) => {
        setEditingReview(rev);
        setEditRating(rev.rating || 5);
        setEditComment(rev.comment || '');
        setEditModerationError('');
    };

    const handleUpdateReview = async (e) => {
        e.preventDefault();
        if (!editingReview) return;
        if (!editComment.trim()) {
            toast.error(t('reviews.commentRequired'));
            return;
        }

        try {
            setSubmittingEdit(true);
            setEditModerationError('');
            const res = await Axios({
                url: SummaryApi.update_review.url.replace(':id', editingReview._id),
                method: SummaryApi.update_review.method,
                data: {
                    rating: editRating,
                    comment: editComment.trim()
                }
            });

            if (res.data.success) {
                toast.success(t('reviews.updateSuccess'));
                setEditingReview(null);
                setEditModerationError('');
                fetchReviews();
                fetchCanReview();
            }
        } catch (error) {
            console.error('Error updating review:', error);
            const errMsg = error.response?.data?.message || t('reviews.updateError');
            if (error.response?.data?.code === 'CONTENT_VIOLATION') {
                setEditModerationError(errMsg);
            }
            toast.error(errMsg);
        } finally {
            setSubmittingEdit(false);
        }
    };

    // PB19 - Handle customer deleting their own review
    const handleDeleteReview = async (reviewId) => {
        if (!window.confirm(t('reviews.deleteConfirm'))) {
            return;
        }

        try {
            const res = await Axios({
                url: SummaryApi.delete_review.url.replace(':id', reviewId),
                method: SummaryApi.delete_review.method
            });

            if (res.data.success) {
                toast.success(t('reviews.deleteSuccess'));
                fetchReviews();
                fetchCanReview();
            }
        } catch (error) {
            console.error('Error deleting review:', error);
            toast.error(error.response?.data?.message || t('reviews.deleteError'));
        }
    };

    const getInitials = (name) => {
        if (!name) return t('reviews.guestInitial');
        return name
            .split(' ')
            .map((w) => w[0])
            .slice(-2)
            .join('')
            .toUpperCase();
    };

    const ratingDescriptions = {
        5: t('reviews.rating5'),
        4: t('reviews.rating4'),
        3: t('reviews.rating3'),
        2: t('reviews.rating2'),
        1: t('reviews.rating1')
    };

    const displayedReviews = React.useMemo(() => {
        const ownReview = canReviewState.userReview;
        if (
            ownReview &&
            user?._id &&
            !reviews.some((r) => String(r._id) === String(ownReview._id))
        ) {
            const normalizedOwn = {
                ...ownReview,
                userId:
                    ownReview.userId && typeof ownReview.userId === 'object'
                        ? ownReview.userId
                        : { _id: user._id, name: user.name, avatar: user.avatar }
            };
            return [normalizedOwn, ...reviews];
        }
        return reviews;
    }, [reviews, canReviewState.userReview, user?._id, user?.name, user?.avatar]);

    return (
        <div className="space-y-6 pt-2">
            {/* Rating Summary Header */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 bg-card border border-border p-6 rounded-3xl shadow-sm items-center">
                <div className="sm:col-span-4 flex flex-col items-center justify-center text-center border-b sm:border-b-0 sm:border-r border-border pb-4 sm:pb-0">
                    <span className="text-5xl font-black text-orange-500 tracking-tight">
                        {stats.totalReviews > 0 ? stats.averageRating : '0.0'}
                    </span>
                    <div className="flex items-center gap-1 my-2">
                        {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                                key={star}
                                size={18}
                                className={
                                    stats.totalReviews > 0 && star <= Math.round(stats.averageRating || 0)
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-gray-300 dark:text-gray-600'
                                }
                            />
                        ))}
                    </div>
                    <span className="text-xs text-muted-foreground font-semibold">
                        {stats.totalReviews > 0
                            ? t('reviews.basedOnCount', { count: stats.totalReviews })
                            : t('reviews.noReviewsYet')}
                    </span>
                </div>

                <div className="sm:col-span-8 flex flex-col justify-between gap-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                            <h4 className="font-bold text-sm text-foreground">
                                {t('reviews.sectionTitle')}
                            </h4>
                            <p className="text-xs text-muted-foreground mt-0.5">
                                {t('reviews.sectionSubtitle')}
                            </p>
                        </div>
                        {user?._id ? (
                            canReviewState.hasReviewed ? (
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-emerald-600 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20 flex items-center gap-1">
                                        <CheckCircle2 size={13} /> {t('reviews.alreadyReviewed')}
                                    </span>
                                </div>
                            ) : canReviewState.hasOrdered ? (
                                <Button
                                    size="sm"
                                    onClick={() => setShowForm(!showForm)}
                                    className="bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold self-start sm:self-auto h-9 px-4 rounded-xl shadow-sm cursor-pointer"
                                >
                                    {showForm ? t('reviews.closeForm') : t('reviews.writeReview')}
                                </Button>
                            ) : (
                                <div className="flex items-center gap-1.5 text-xs text-amber-600 bg-amber-500/10 px-3 py-1.5 rounded-xl border border-amber-500/20 font-medium">
                                    <AlertCircle size={13} />
                                    <span>{t('reviews.verifiedDinersOnly')}</span>
                                </div>
                            )
                        ) : (
                            <span className="text-xs text-muted-foreground italic">
                                {t('reviews.loginPrompt')}
                            </span>
                        )}
                    </div>

                    {/* Breakdown bars */}
                    <div className="space-y-1.5 text-xs text-muted-foreground">
                        {[5, 4, 3, 2, 1].map((s) => {
                            const count = stats.breakdown[s] || 0;
                            const pct = stats.totalReviews > 0 ? (count / stats.totalReviews) * 100 : 0;
                            return (
                                <div key={s} className="flex items-center gap-2.5">
                                    <span className="w-10 flex items-center gap-1 font-semibold">
                                        {s} <Star size={12} className="fill-amber-400 text-amber-400" />
                                    </span>
                                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                                        <div
                                            className="h-full bg-amber-400 rounded-full transition-all duration-300"
                                            style={{ width: `${pct}%` }}
                                        />
                                    </div>
                                    <span className="w-8 text-right text-[11px] font-bold text-foreground">
                                        {count}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Write Review Form */}
            {showForm && (
                <form
                    onSubmit={handleSubmitReview}
                    className="p-5 sm:p-6 rounded-3xl border border-orange-500/30 bg-orange-500/5 space-y-4 animate-in fade-in duration-200"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <h4 className="font-bold text-sm text-foreground">
                            {t('reviews.rateDishLabel')} <span className="text-orange-600 font-black">{productName}</span>
                        </h4>
                        <div className="flex items-center gap-1.5">
                            <div className="flex items-center">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        type="button"
                                        key={star}
                                        onMouseEnter={() => setHoverRating(star)}
                                        onMouseLeave={() => setHoverRating(0)}
                                        onClick={() => setRating(star)}
                                        className="p-1 focus:outline-none transition-transform hover:scale-110"
                                    >
                                        <Star
                                            size={24}
                                            className={
                                                star <= (hoverRating || rating)
                                                    ? 'fill-amber-400 text-amber-400 transition-colors'
                                                    : 'text-gray-300 dark:text-gray-600 transition-colors'
                                            }
                                        />
                                    </button>
                                ))}
                            </div>
                            <span className="text-xs font-bold text-amber-600 ml-1">
                                ({hoverRating || rating} ⭐ - {ratingDescriptions[hoverRating || rating]})
                            </span>
                        </div>
                    </div>

                    <Textarea
                        value={comment}
                        onChange={(e) => {
                            setComment(e.target.value);
                            if (moderationError) setModerationError('');
                        }}
                        placeholder={t('reviews.commentPlaceholder')}
                        rows={3}
                        required
                        className="text-xs sm:text-sm bg-background rounded-xl border border-input focus:ring-2 focus:ring-orange-500"
                    />
                    {moderationError && (
                        <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 font-medium">
                            <AlertCircle size={14} className="mt-0.5 shrink-0" />
                            <span>{moderationError}</span>
                        </div>
                    )}

                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowForm(false)}
                            className="rounded-xl text-xs h-9"
                        >
                            {t('reviews.cancelBtn')}
                        </Button>
                        <Button
                            type="submit"
                            disabled={submitting}
                            size="sm"
                            className="bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl text-xs h-9 px-5 shadow-sm"
                        >
                            {submitting ? t('reviews.submittingBtn') : t('reviews.submitBtn')}
                        </Button>
                    </div>
                </form>
            )}

            {/* Edit Review Form (PB19) */}
            {editingReview && (
                <form
                    onSubmit={handleUpdateReview}
                    className="p-5 sm:p-6 rounded-3xl border border-blue-500/30 bg-blue-500/5 space-y-4 animate-in fade-in duration-200"
                >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <h4 className="font-bold text-sm text-foreground flex items-center gap-1.5">
                            <Pencil size={15} className="text-blue-500" />
                            {t('reviews.editDishLabel')} <span className="text-blue-600 font-black">{productName}</span>
                        </h4>
                        <div className="flex items-center gap-1.5">
                            <div className="flex items-center">
                                {[1, 2, 3, 4, 5].map((star) => (
                                    <button
                                        type="button"
                                        key={star}
                                        onClick={() => setEditRating(star)}
                                        className="p-1 focus:outline-none transition-transform hover:scale-110"
                                    >
                                        <Star
                                            size={22}
                                            className={
                                                star <= editRating
                                                    ? 'fill-amber-400 text-amber-400 transition-colors'
                                                    : 'text-gray-300 dark:text-gray-600 transition-colors'
                                            }
                                        />
                                    </button>
                                ))}
                            </div>
                            <span className="text-xs font-bold text-amber-600 ml-1">
                                ({editRating} ⭐ - {ratingDescriptions[editRating]})
                            </span>
                        </div>
                    </div>

                    <Textarea
                        value={editComment}
                        onChange={(e) => {
                            setEditComment(e.target.value);
                            if (editModerationError) setEditModerationError('');
                        }}
                        placeholder={t('reviews.editCommentPlaceholder')}
                        rows={3}
                        required
                        className="text-xs sm:text-sm bg-background rounded-xl border border-input focus:ring-2 focus:ring-blue-500"
                    />
                    {editModerationError && (
                        <div className="flex items-start gap-2 text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2 font-medium">
                            <AlertCircle size={14} className="mt-0.5 shrink-0" />
                            <span>{editModerationError}</span>
                        </div>
                    )}

                    <div className="flex justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setEditingReview(null)}
                            className="rounded-xl text-xs h-9 cursor-pointer"
                        >
                            {t('reviews.cancelBtn')}
                        </Button>
                        <Button
                            type="submit"
                            disabled={submittingEdit}
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs h-9 px-5 shadow-sm cursor-pointer"
                        >
                            {submittingEdit ? t('reviews.savingBtn') : t('reviews.saveChangesBtn')}
                        </Button>
                    </div>
                </form>
            )}

            {/* Reviews List */}
            <div className="space-y-3.5">
                {displayedReviews.length === 0 ? (
                    <div className="py-12 text-center text-muted-foreground bg-card rounded-2xl border border-dashed border-border p-6">
                        <MessageSquare className="mx-auto h-10 w-10 text-muted-foreground/40 mb-2" />
                        <p className="text-sm font-bold text-foreground">{t('reviews.emptyTitle')}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            {t('reviews.emptySubtitle')}
                        </p>
                    </div>
                ) : (
                    displayedReviews.map((rev) => (
                        <div
                            key={rev._id}
                            className="p-5 rounded-2xl border border-border bg-card space-y-3 shadow-sm hover:shadow-md transition-shadow"
                        >
                            <div className="flex items-start justify-between">
                                <div className="flex items-center gap-3">
                                    {rev.userId?.avatar ? (
                                        <img
                                            src={rev.userId.avatar}
                                            alt={rev.userId?.name || t('reviews.defaultCustomer')}
                                            className="w-10 h-10 rounded-full object-cover border border-border shrink-0"
                                            onError={(e) => {
                                                e.target.style.display = 'none';
                                            }}
                                        />
                                    ) : (
                                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-orange-400 to-amber-500 text-white font-bold flex items-center justify-center text-xs shrink-0 shadow-sm">
                                            {getInitials(rev.userId?.name)}
                                        </div>
                                    )}
                                    <div>
                                        <div className="font-bold text-sm text-foreground">
                                            {rev.userId?.name || t('reviews.defaultCustomer')}
                                        </div>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            <div className="flex items-center">
                                                {[1, 2, 3, 4, 5].map((star) => (
                                                    <Star
                                                        key={star}
                                                        size={12}
                                                        className={
                                                            star <= rev.rating
                                                                ? 'fill-amber-400 text-amber-400'
                                                                : 'text-gray-300 dark:text-gray-600'
                                                        }
                                                    />
                                                ))}
                                            </div>
                                            <span className="text-[11px] text-muted-foreground">
                                                · {formatTime(rev.createdAt)}
                                            </span>
                                        </div>
                                    </div>
                                </div>

                                {rev.userId?._id === user?._id && (
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            onClick={() => handleStartEdit(rev)}
                                            className="p-1.5 text-muted-foreground hover:text-blue-600 hover:bg-blue-500/10 rounded-lg transition-colors text-xs flex items-center gap-1 cursor-pointer"
                                            title={t('reviews.editTitle')}
                                        >
                                            <Pencil size={13} />
                                            <span className="hidden sm:inline">{t('reviews.editBtn')}</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteReview(rev._id)}
                                            className="p-1.5 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 rounded-lg transition-colors text-xs flex items-center gap-1 cursor-pointer"
                                            title={t('reviews.deleteTitle')}
                                        >
                                            <Trash2 size={13} />
                                            <span className="hidden sm:inline">{t('reviews.deleteBtn')}</span>
                                        </button>
                                    </div>
                                )}
                            </div>

                            <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed pl-1">
                                {rev.comment}
                            </p>

                            {/* Manager's Reply */}
                            {rev.reply?.comment && (
                                <div className="ml-4 sm:ml-8 mt-2 p-3.5 rounded-2xl bg-orange-500/10 border-l-4 border-l-orange-500 text-xs space-y-1">
                                    <div className="flex items-center gap-1.5 font-bold text-orange-600">
                                        <CornerDownRight size={13} />
                                        <span>
                                            {t('reviews.restaurantReply', {
                                                name: rev.reply.repliedBy?.name || t('reviews.defaultManager')
                                            })}
                                        </span>
                                        {rev.reply.repliedAt && (
                                            <span className="font-normal text-[11px] text-muted-foreground">
                                                · {formatTime(rev.reply.repliedAt)}
                                            </span>
                                        )}
                                    </div>
                                    <p className="text-xs text-foreground/90 pl-4 leading-relaxed">
                                        {rev.reply.comment}
                                    </p>
                                </div>
                            )}
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}