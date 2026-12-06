import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    BookOpen,
    CheckCircle2,
    ChevronDown,
    Database,
    Edit3,
    Globe,
    Loader2,
    Plus,
    Power,
    RefreshCw,
    Search,
    Sparkles,
    Trash2,
    X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import ConfirmBox from '../components/ConfirmBox';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

const CATEGORY_OPTIONS = [
    { value: 'policy', label: 'Chính sách & Giờ mở cửa', shortLabel: 'Chính sách', badge: 'bg-primary/10 text-primary border-primary/25' },
    { value: 'booking_guide', label: 'Hướng dẫn đặt bàn & Cọc', shortLabel: 'Đặt bàn & Cọc', badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30' },
    { value: 'menu_guide', label: 'Tư vấn thực đơn', shortLabel: 'Thực đơn', badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30' },
    { value: 'promotion', label: 'Khuyến mãi & Ưu đãi', shortLabel: 'Khuyến mãi', badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' },
    { value: 'faq', label: 'Câu hỏi thường gặp (FAQ)', shortLabel: 'FAQ', badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30' },
    { value: 'other', label: 'Khác', shortLabel: 'Khác', badge: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300 border-zinc-500/30' },
];

const CATEGORY_MAP = Object.fromEntries(CATEGORY_OPTIONS.map((c) => [c.value, c]));

const EMPTY_FORM = {
    title: '',
    category: 'policy',
    content: '',
    keywordsText: '',
    priority: 5,
    isActive: true,
    enTitle: '',
    enContent: '',
};

export default function KnowledgeManagementPage() {
    const [docs, setDocs] = useState([]);
    const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
    const [loading, setLoading] = useState(true);
    const [seeding, setSeeding] = useState(false);

    const [searchQuery, setSearchQuery] = useState('');
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');

    const [modalOpen, setModalOpen] = useState(false);
    const [editingDoc, setEditingDoc] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [showEnSection, setShowEnSection] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');

    const [togglingId, setTogglingId] = useState('');
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const fetchDocs = useCallback(async () => {
        try {
            setLoading(true);
            const params = {};
            if (searchQuery.trim()) params.search = searchQuery.trim();
            if (categoryFilter !== 'all') params.category = categoryFilter;
            if (statusFilter === 'active') params.isActive = 'true';
            else if (statusFilter === 'inactive') params.isActive = 'false';

            const res = await Axios({
                ...SummaryApi.knowledge_list,
                params,
            });
            if (res.data?.success) {
                const payload = res.data.data;
                const list = Array.isArray(payload)
                    ? payload
                    : Array.isArray(payload?.docs)
                      ? payload.docs
                      : [];
                setDocs(list);
                const nextStats = payload?.stats || res.data.stats;
                if (nextStats) setStats(nextStats);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    }, [searchQuery, categoryFilter, statusFilter]);

    useEffect(() => {
        const timer = setTimeout(() => {
            fetchDocs();
        }, 200);
        return () => clearTimeout(timer);
    }, [fetchDocs]);

    useEffect(() => {
        if (!modalOpen) return;
        const onKey = (e) => {
            if (e.key === 'Escape' && !saving) setModalOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [modalOpen, saving]);

    const openCreateModal = () => {
        setEditingDoc(null);
        setForm(EMPTY_FORM);
        setShowEnSection(false);
        setFormError('');
        setModalOpen(true);
    };

    const openEditModal = (doc) => {
        setEditingDoc(doc);
        const enTitle = doc?.i18n?.en?.title || '';
        const enContent = doc?.i18n?.en?.content || '';
        setForm({
            title: doc.title || '',
            category: doc.category || 'policy',
            content: doc.content || '',
            keywordsText: Array.isArray(doc.keywords) ? doc.keywords.join(', ') : '',
            priority: Number(doc.priority) || 5,
            isActive: doc.isActive !== false,
            enTitle,
            enContent,
        });
        setShowEnSection(Boolean(enTitle || enContent));
        setFormError('');
        setModalOpen(true);
    };

    const handleSubmitForm = async (e) => {
        e.preventDefault();
        setFormError('');

        const title = form.title.trim();
        const content = form.content.trim();
        if (title.length < 3 || title.length > 150) {
            setFormError('Tiêu đề phải có từ 3 đến 150 ký tự.');
            return;
        }
        if (content.length < 10 || content.length > 4000) {
            setFormError('Nội dung tri thức phải có từ 10 đến 4000 ký tự.');
            return;
        }
        if (/<[^>]+>/.test(title) || /<[^>]+>/.test(content)) {
            setFormError('Tiêu đề và nội dung không được chứa thẻ HTML hoặc mã script.');
            return;
        }

        const keywords = form.keywordsText
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
            .slice(0, 15);

        const payload = {
            title,
            category: form.category,
            content,
            keywords,
            priority: Math.min(10, Math.max(1, Number(form.priority) || 5)),
            isActive: Boolean(form.isActive),
            i18n: {
                en: {
                    title: form.enTitle.trim(),
                    content: form.enContent.trim(),
                },
            },
        };

        try {
            setSaving(true);
            const res = editingDoc
                ? await Axios({
                      url: SummaryApi.knowledge_update.url.replace(':id', editingDoc._id),
                      method: SummaryApi.knowledge_update.method,
                      data: payload,
                  })
                : await Axios({
                      ...SummaryApi.knowledge_create,
                      data: payload,
                  });

            if (res.data?.success) {
                toast.success(
                    editingDoc
                        ? 'Đã cập nhật tài liệu tri thức & làm mới bộ nhớ Chatbot AI!'
                        : 'Đã thêm tài liệu tri thức mới cho Chatbot AI!'
                );
                setModalOpen(false);
                fetchDocs();
            }
        } catch (error) {
            const msg = error?.response?.data?.message || 'Không thể lưu tài liệu tri thức';
            setFormError(msg);
            toast.error(msg);
        } finally {
            setSaving(false);
        }
    };

    const handleToggleActive = async (doc) => {
        if (togglingId) return;
        try {
            setTogglingId(doc._id);
            const res = await Axios({
                url: SummaryApi.knowledge_toggle.url.replace(':id', doc._id),
                method: SummaryApi.knowledge_toggle.method,
                data: { isActive: !doc.isActive },
            });
            if (res.data?.success) {
                const updated = res.data.data;
                setDocs((prev) =>
                    prev.map((item) => (item._id === doc._id ? updated : item))
                );
                setStats((prev) => ({
                    ...prev,
                    active: prev.active + (updated.isActive ? 1 : -1),
                    inactive: prev.inactive + (updated.isActive ? -1 : 1),
                }));
                toast.success(
                    updated.isActive
                        ? `Đã kích hoạt "${updated.title}" cho Chatbot AI`
                        : `Đã tạm tắt "${updated.title}" (AI sẽ không sử dụng)`
                );
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setTogglingId('');
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget?._id || deleting) return;
        try {
            setDeleting(true);
            const res = await Axios({
                url: SummaryApi.knowledge_delete.url.replace(':id', deleteTarget._id),
                method: SummaryApi.knowledge_delete.method,
            });
            if (res.data?.success) {
                toast.success('Đã xóa tài liệu tri thức thành công');
                setDeleteTarget(null);
                fetchDocs();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setDeleting(false);
        }
    };

    const handleSeedDefaults = async () => {
        if (seeding) return;
        try {
            setSeeding(true);
            const res = await Axios({ ...SummaryApi.knowledge_seed });
            if (res.data?.success) {
                toast.success(res.data.message || 'Đã nạp bộ tri thức mẫu thành công');
                fetchDocs();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setSeeding(false);
        }
    };

    const hasActiveFilter = Boolean(
        searchQuery.trim() || categoryFilter !== 'all' || statusFilter !== 'all'
    );

    const kpiCards = useMemo(
        () => [
            {
                label: 'Tổng tài liệu tri thức',
                shortLabel: 'Tổng số',
                value: stats.total,
                accent: 'text-foreground',
                bg: 'bg-primary/10 text-primary',
                icon: Database,
            },
            {
                label: 'Đang kích hoạt cho AI',
                shortLabel: 'Đang bật',
                value: stats.active,
                accent: 'text-emerald-600 dark:text-emerald-400',
                bg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                icon: CheckCircle2,
            },
            {
                label: 'Đang tạm tắt',
                shortLabel: 'Tạm tắt',
                value: stats.inactive,
                accent: 'text-primary dark:text-amber-400',
                bg: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                icon: Power,
            },
        ],
        [stats]
    );

    return (
        <div
            data-testid="knowledge-management-page"
            className="w-full flex flex-col gap-3 sm:gap-4 pb-6 min-w-0"
        >
            {/* Header Card */}
            <Card className="p-3.5 sm:p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-3.5 sm:gap-4 border-border/80 rounded-2xl bg-card shadow-xs">
                <div className="flex items-start gap-3 min-w-0 w-full md:w-auto">
                    <div className="w-11 h-11 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-xs">
                        <BookOpen className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-[17px] sm:text-2xl font-extrabold text-foreground tracking-tight leading-snug">
                            Quản lý Tri thức Chatbot AI
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                            <span className="sm:hidden">
                                Cập nhật giờ mở cửa, đặt cọc, ưu đãi &amp; FAQ động cho trợ lý AI.
                            </span>
                            <span className="hidden sm:inline">
                                Cập nhật giờ mở cửa, chính sách đặt cọc, ưu đãi &amp; FAQ động — Chatbot AI tự động đọc ngay lập tức không cần sửa code.
                            </span>
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 w-full sm:flex sm:w-auto sm:items-center sm:gap-2 shrink-0">
                    <Button
                        type="button"
                        variant="outline"
                        disabled={seeding}
                        onClick={handleSeedDefaults}
                        className="h-10 rounded-xl text-[13px] sm:text-sm font-semibold cursor-pointer w-full sm:w-auto"
                    >
                        {seeding ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Sparkles className="w-4 h-4 text-primary" />
                        )}
                        <span className="sm:hidden">Nạp mẫu</span>
                        <span className="hidden sm:inline">Nạp tri thức mẫu</span>
                    </Button>
                    <Button
                        type="button"
                        data-testid="kb-create-btn"
                        onClick={openCreateModal}
                        className="h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-[13px] sm:text-sm cursor-pointer shadow-xs w-full sm:w-auto"
                    >
                        <Plus className="w-4 h-4" />
                        <span className="sm:hidden">Thêm tài liệu</span>
                        <span className="hidden sm:inline">Thêm tài liệu mới</span>
                    </Button>
                </div>
            </Card>

            {/* KPI Row */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                {kpiCards.map((item) => {
                    const Icon = item.icon;
                    return (
                        <Card
                            key={item.label}
                            className="p-3 sm:p-4 border-border/80 rounded-2xl bg-card shadow-xs flex flex-row items-center justify-between gap-2 sm:gap-3 min-w-0"
                        >
                            <div className="min-w-0">
                                <p className="text-[11px] sm:text-xs font-medium sm:font-semibold text-muted-foreground truncate">
                                    <span className="sm:hidden">{item.shortLabel}</span>
                                    <span className="hidden sm:inline">{item.label}</span>
                                </p>
                                <p className={`text-2xl sm:text-3xl font-extrabold sm:font-black mt-0.5 sm:mt-1 tabular-nums leading-tight ${item.accent}`}>
                                    {item.value}
                                </p>
                            </div>
                            <div className={`hidden sm:flex w-11 h-11 rounded-2xl items-center justify-center shrink-0 ${item.bg}`}>
                                <Icon className="w-5 h-5" />
                            </div>
                        </Card>
                    );
                })}
            </div>

            {/* Search & Filters */}
            <Card className="p-3 sm:p-4 border-border/80 rounded-2xl bg-card shadow-xs">
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5 sm:gap-3">
                    <div className="relative flex-1 min-w-0">
                        <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <Input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Tìm tiêu đề, nội dung, từ khóa..."
                            aria-label="Tìm kiếm tài liệu tri thức"
                            className="pl-9 h-10 rounded-xl bg-background text-xs sm:text-sm"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-2 md:flex md:items-center md:gap-3 shrink-0">
                        <Select
                            value={categoryFilter}
                            onValueChange={setCategoryFilter}
                        >
                            <SelectTrigger
                                aria-label="Lọc theo danh mục"
                                className="w-full md:w-48 data-[size=default]:h-10 rounded-xl bg-background text-xs sm:text-sm font-medium"
                            >
                                <SelectValue placeholder="Tất cả danh mục" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Tất cả danh mục</SelectItem>
                                {CATEGORY_OPTIONS.map((c) => (
                                    <SelectItem key={c.value} value={c.value}>
                                        {c.label}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select
                            value={statusFilter}
                            onValueChange={setStatusFilter}
                        >
                            <SelectTrigger
                                aria-label="Lọc theo trạng thái"
                                className="w-full md:w-44 data-[size=default]:h-10 rounded-xl bg-background text-xs sm:text-sm font-medium"
                            >
                                <SelectValue placeholder="Tất cả trạng thái" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Tất cả trạng thái</SelectItem>
                                <SelectItem value="active">Đang bật</SelectItem>
                                <SelectItem value="inactive">Tạm tắt</SelectItem>
                            </SelectContent>
                        </Select>

                        <Button
                            type="button"
                            variant="outline"
                            onClick={fetchDocs}
                            disabled={loading}
                            className="hidden md:inline-flex h-10 px-3.5 rounded-xl cursor-pointer shrink-0"
                            title="Làm mới danh sách"
                            aria-label="Làm mới danh sách"
                        >
                            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                        </Button>
                    </div>
                </div>
            </Card>

            {/* Documents List */}
            {loading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <Loader2 className="w-7 h-7 animate-spin text-primary" />
                    <span className="text-sm font-medium">Đang tải kho tri thức...</span>
                </div>
            ) : docs.length === 0 ? (
                <Card className="p-8 sm:p-12 text-center border-border/80 rounded-2xl bg-card shadow-xs space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
                        <BookOpen className="w-7 h-7" />
                    </div>
                    <h2 className="text-base sm:text-lg font-bold text-foreground">
                        {hasActiveFilter
                            ? 'Không tìm thấy tài liệu tri thức phù hợp'
                            : 'Kho tri thức Chatbot đang trống'}
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
                        {hasActiveFilter
                            ? 'Thử đổi từ khóa hoặc xóa bộ lọc để xem toàn bộ tài liệu.'
                            : 'Bấm "Nạp tri thức mẫu" để khởi tạo nhanh bộ quy định giờ mở cửa, đặt bàn & thanh toán RestoHub, hoặc tạo tài liệu mới.'}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                        {!hasActiveFilter && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleSeedDefaults}
                                disabled={seeding}
                                className="rounded-xl cursor-pointer"
                            >
                                <Sparkles className="w-4 h-4 text-primary" />
                                <span>Nạp tri thức mẫu</span>
                            </Button>
                        )}
                        <Button
                            type="button"
                            onClick={openCreateModal}
                            className="rounded-xl bg-primary text-primary-foreground cursor-pointer"
                        >
                            <Plus className="w-4 h-4" />
                            <span>Thêm tài liệu mới</span>
                        </Button>
                    </div>
                </Card>
            ) : (
                <div className="grid grid-cols-1 gap-3">
                    {docs.map((doc) => {
                        const catMeta = CATEGORY_MAP[doc.category] || CATEGORY_MAP.other;
                        const hasEn = Boolean(doc?.i18n?.en?.title || doc?.i18n?.en?.content);
                        return (
                            <Card
                                key={doc._id}
                                data-testid={`kb-doc-card-${doc._id}`}
                                className={`p-3.5 sm:p-5 border rounded-2xl bg-card transition-all ${
                                    doc.isActive
                                        ? 'border-border/80 hover:border-primary/40 shadow-xs'
                                        : 'border-border/60 bg-card/85 shadow-xs'
                                }`}
                            >
                                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                                    <div className="space-y-2 min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                            <span
                                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${catMeta.badge}`}
                                            >
                                                <span className="sm:hidden">{catMeta.shortLabel}</span>
                                                <span className="hidden sm:inline">{catMeta.label}</span>
                                            </span>
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-muted/70 text-foreground/85 border border-border/80">
                                                <span className="hidden sm:inline">Ưu tiên&nbsp;</span>P{doc.priority || 5}
                                            </span>
                                            {hasEn && (
                                                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25">
                                                    <Globe className="w-3 h-3" />
                                                    EN
                                                </span>
                                            )}
                                            <span
                                                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                                    doc.isActive
                                                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                                                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                                                }`}
                                            >
                                                <span className="sm:hidden">
                                                    {doc.isActive ? 'Đang bật' : 'Tạm tắt'}
                                                </span>
                                                <span className="hidden sm:inline">
                                                    {doc.isActive ? 'Đang bật cho AI' : 'Đang tạm tắt'}
                                                </span>
                                            </span>
                                        </div>

                                        <h3 className="text-[15px] sm:text-base font-bold text-foreground leading-snug">
                                            {doc.title}
                                        </h3>

                                        <p className="text-xs sm:text-sm text-muted-foreground whitespace-pre-line line-clamp-2 sm:line-clamp-3 leading-relaxed">
                                            {doc.content}
                                        </p>

                                        {Array.isArray(doc.keywords) && doc.keywords.length > 0 && (
                                            <div className="hidden sm:flex flex-wrap gap-1.5 pt-1">
                                                {doc.keywords.map((kw, idx) => (
                                                    <span
                                                        key={`${kw}-${idx}`}
                                                        className="text-[11px] px-2 py-0.5 rounded-md bg-muted/80 text-muted-foreground font-medium"
                                                    >
                                                        #{kw}
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-2 w-full lg:w-auto shrink-0 lg:self-center pt-3 lg:pt-0 border-t lg:border-t-0 border-border/60">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant={doc.isActive ? 'outline' : 'default'}
                                            disabled={togglingId === doc._id}
                                            onClick={() => handleToggleActive(doc)}
                                            className={`flex-1 lg:flex-none h-10 lg:h-9 px-3 rounded-xl text-xs font-semibold cursor-pointer ${
                                                doc.isActive
                                                    ? 'border-amber-500/35 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10'
                                                    : 'bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-700 text-white border-transparent'
                                            }`}
                                        >
                                            {togglingId === doc._id ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                <Power className="w-3.5 h-3.5" />
                                            )}
                                            <span>{doc.isActive ? 'Tạm tắt' : 'Bật lại'}</span>
                                        </Button>

                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => openEditModal(doc)}
                                            className="h-10 lg:h-9 px-3.5 has-[>svg]:px-3.5 lg:px-3 lg:has-[>svg]:px-3 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
                                        >
                                            <Edit3 className="w-3.5 h-3.5" />
                                            <span>Sửa</span>
                                        </Button>

                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            onClick={() => setDeleteTarget(doc)}
                                            aria-label={`Xóa tài liệu ${doc.title}`}
                                            className="h-10 lg:h-9 w-10 px-0 has-[>svg]:px-0 lg:w-auto lg:px-3 lg:has-[>svg]:px-3 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 border-rose-500/30 hover:bg-rose-500/10 cursor-pointer shrink-0"
                                        >
                                            <Trash2 className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                                            <span className="hidden lg:inline">Xóa</span>
                                        </Button>
                                    </div>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            {/* Create / Edit Modal */}
            {modalOpen &&
                createPortal(
                    <section
                        data-modal="true"
                        onClick={(e) => {
                            if (e.target === e.currentTarget && !saving) setModalOpen(false);
                        }}
                        className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
                    >
                        <div className="relative w-full max-w-2xl my-auto">
                            <button
                                type="button"
                                disabled={saving}
                                onClick={() => setModalOpen(false)}
                                className="absolute top-3 right-3 sm:-top-3.5 sm:-right-3.5 z-50 w-9 h-9 rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 flex items-center justify-center shadow-md sm:shadow-xl cursor-pointer"
                                aria-label="Đóng"
                            >
                                <X className="w-5 h-5" />
                            </button>

                            <Card className="w-full max-h-[90dvh] sm:max-h-[calc(100vh-80px)] overflow-y-auto rounded-2xl border border-border/80 bg-card shadow-2xl p-0 gap-0">
                                <CardHeader className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3 pr-14 sm:pr-6 border-b border-border/60">
                                    <CardTitle className="text-base sm:text-lg font-extrabold text-foreground leading-snug">
                                        {editingDoc
                                            ? 'Chỉnh sửa tài liệu tri thức'
                                            : 'Thêm tài liệu tri thức cho Chatbot AI'}
                                    </CardTitle>
                                    <CardDescription className="text-xs sm:text-sm">
                                        Trợ lý AI sẽ chỉ sử dụng các tài liệu đang ở trạng thái bật (Active).
                                    </CardDescription>
                                </CardHeader>

                                <form onSubmit={handleSubmitForm}>
                                    <CardContent className="px-4 sm:px-6 py-4 sm:py-5 space-y-4">
                                        <div className="space-y-1.5">
                                            <Label htmlFor="kb-title" className="text-sm font-semibold">
                                                Tiêu đề <span className="text-rose-500">*</span>
                                            </Label>
                                            <Input
                                                id="kb-title"
                                                value={form.title}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, title: e.target.value }))
                                                }
                                                placeholder="VD: Giờ mở cửa & chính sách dịp lễ Tết"
                                                maxLength={150}
                                                required
                                                className="h-10 rounded-xl bg-background"
                                            />
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                            <div className="space-y-1.5">
                                                <Label htmlFor="kb-category" className="text-sm font-semibold">
                                                    Danh mục
                                                </Label>
                                                <select
                                                    id="kb-category"
                                                    value={form.category}
                                                    onChange={(e) =>
                                                        setForm((p) => ({ ...p, category: e.target.value }))
                                                    }
                                                    className="w-full h-10 px-3 rounded-xl border border-border bg-background text-sm text-foreground font-medium outline-none focus:border-primary"
                                                >
                                                    {CATEGORY_OPTIONS.map((c) => (
                                                        <option key={c.value} value={c.value}>
                                                            {c.label}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="kb-priority" className="text-sm font-semibold">
                                                    Độ ưu tiên (1 – 10)
                                                </Label>
                                                <Input
                                                    id="kb-priority"
                                                    type="number"
                                                    min={1}
                                                    max={10}
                                                    value={form.priority}
                                                    onChange={(e) =>
                                                        setForm((p) => ({ ...p, priority: e.target.value }))
                                                    }
                                                    className="h-10 rounded-xl bg-background"
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-1.5">
                                            <Label htmlFor="kb-keywords" className="text-sm font-semibold">
                                                Từ khóa tìm kiếm (phân tách bằng dấu phẩy)
                                            </Label>
                                            <Input
                                                id="kb-keywords"
                                                value={form.keywordsText}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, keywordsText: e.target.value }))
                                                }
                                                placeholder="VD: giờ mở cửa, lễ tết, hotline, đặt cọc"
                                                className="h-10 rounded-xl bg-background"
                                            />
                                        </div>

                                        <div className="space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <Label htmlFor="kb-content" className="text-sm font-semibold">
                                                    Nội dung tri thức <span className="text-rose-500">*</span>
                                                </Label>
                                                <span className="text-[11px] text-muted-foreground">
                                                    {form.content.length}/4000
                                                </span>
                                            </div>
                                            <Textarea
                                                id="kb-content"
                                                rows={5}
                                                value={form.content}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, content: e.target.value }))
                                                }
                                                placeholder="Nhập nội dung chính xác để AI trả lời khách hàng (không chèn thẻ HTML/script)..."
                                                maxLength={4000}
                                                required
                                                className="rounded-xl bg-background resize-y"
                                            />
                                        </div>

                                        <label className="flex items-center gap-2.5 text-sm font-medium text-foreground cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={form.isActive}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, isActive: e.target.checked }))
                                                }
                                                className="accent-emerald-600 w-4 h-4 rounded cursor-pointer"
                                            />
                                            <span>Kích hoạt ngay cho Chatbot AI sử dụng</span>
                                        </label>

                                        {/* Collapsible Optional English Translation */}
                                        <div className="rounded-xl border border-border/80 bg-muted/20 overflow-hidden">
                                            <button
                                                type="button"
                                                onClick={() => setShowEnSection((prev) => !prev)}
                                                className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-bold text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                                            >
                                                <span className="flex items-center gap-1.5">
                                                    <Globe className="w-3.5 h-3.5 text-indigo-500" />
                                                    <span>Bản dịch tiếng Anh (tùy chọn — cho khách EN)</span>
                                                </span>
                                                <ChevronDown
                                                    className={`w-4 h-4 transition-transform ${
                                                        showEnSection ? 'rotate-180' : ''
                                                    }`}
                                                />
                                            </button>
                                            {showEnSection && (
                                                <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-border/60">
                                                    <div className="space-y-1">
                                                        <Label htmlFor="kb-en-title" className="text-xs font-semibold">
                                                            English Title
                                                        </Label>
                                                        <Input
                                                            id="kb-en-title"
                                                            value={form.enTitle}
                                                            onChange={(e) =>
                                                                setForm((p) => ({ ...p, enTitle: e.target.value }))
                                                            }
                                                            placeholder="E.g. Opening Hours & Holiday Policy"
                                                            maxLength={150}
                                                            className="h-9 rounded-xl bg-background text-sm"
                                                        />
                                                    </div>
                                                    <div className="space-y-1">
                                                        <Label htmlFor="kb-en-content" className="text-xs font-semibold">
                                                            English Content
                                                        </Label>
                                                        <Textarea
                                                            id="kb-en-content"
                                                            rows={3}
                                                            value={form.enContent}
                                                            onChange={(e) =>
                                                                setForm((p) => ({ ...p, enContent: e.target.value }))
                                                            }
                                                            placeholder="Enter English version for international guests..."
                                                            maxLength={4000}
                                                            className="rounded-xl bg-background text-sm"
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                        </div>

                                        {formError && (
                                            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                                                {formError}
                                            </div>
                                        )}

                                        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/60">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                disabled={saving}
                                                onClick={() => setModalOpen(false)}
                                                className="flex-1 sm:flex-none h-10 px-4 rounded-xl cursor-pointer"
                                            >
                                                Hủy
                                            </Button>
                                            <Button
                                                type="submit"
                                                disabled={saving}
                                                data-testid="kb-submit-btn"
                                                className="flex-1 sm:flex-none h-10 px-5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold cursor-pointer"
                                            >
                                                {saving ? (
                                                    <>
                                                        <Loader2 className="w-4 h-4 animate-spin" />
                                                        <span>Đang lưu...</span>
                                                    </>
                                                ) : editingDoc ? (
                                                    'Cập nhật tài liệu'
                                                ) : (
                                                    'Lưu tài liệu'
                                                )}
                                            </Button>
                                        </div>
                                    </CardContent>
                                </form>
                            </Card>
                        </div>
                    </section>,
                    document.body
                )}

            {/* Delete Confirm Box */}
            {deleteTarget && (
                <ConfirmBox
                    close={() => setDeleteTarget(null)}
                    cancel={() => setDeleteTarget(null)}
                    confirm={handleConfirmDelete}
                    title="Xóa tài liệu tri thức"
                    message={`Bạn có chắc muốn xóa tài liệu "${deleteTarget.title}"? Chatbot AI sẽ ngay lập tức ngừng sử dụng tài liệu này.`}
                    confirmText={deleting ? 'Đang xóa...' : 'Xóa tài liệu'}
                    cancelText="Hủy"
                    confirmVariant="destructive"
                />
            )}
        </div>
    );
}
