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
    CheckCircle2,
    CreditCard,
    UserRound,
} from 'lucide-react';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import toast from 'react-hot-toast';
import { formatTime } from '../utils/formatTime';
import { useLanguage } from '../context/LanguageContext';

export default function NotificationManagementPage() {
    const { t, language } = useLanguage();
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
            title: t('adminNotifMgmt.tmpl1Title'),
            msg: t('adminNotifMgmt.tmpl1Msg'),
        },
        {
            title: t('adminNotifMgmt.tmpl2Title'),
            msg: t('adminNotifMgmt.tmpl2Msg'),
        },
        {
            title: t('adminNotifMgmt.tmpl3Title'),
            msg: t('adminNotifMgmt.tmpl3Msg'),
        },
        {
            title: t('adminNotifMgmt.tmpl4Title'),
            msg: t('adminNotifMgmt.tmpl4Msg'),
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
            toast.error(t('adminNotifMgmt.errFetchEmployees'));
        } finally {
            setLoadingEmployees(false);
        }
    }, [t]);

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
            toast.error(t('adminNotifMgmt.errRequiredFields'));
            return;
        }

        if (targetType === 'USER' && !recipientId) {
            toast.error(t('adminNotifMgmt.errSelectRecipient'));
            return;
        }

        try {
            setSubmitting(true);
            const payload = {
                title: title.trim(),
                message: message.trim(),
                type: 'ANNOUNCEMENT',
                targetRole:
                    targetType === 'CUSTOMERS'
                        ? 'USER'
                        : targetType === 'USER'
                          ? 'USER'
                          : targetType,
                recipientId: targetType === 'USER' ? recipientId : null,
            };

            const res = await Axios({
                ...SummaryApi.send_notification,
                data: payload,
            });

            if (res.data.success) {
                toast.success(t('adminNotifMgmt.toastSent'));
                setTitle('');
                setMessage('');
                setRecipientId('');
                fetchHistory();
            }
        } catch (error) {
            console.error('Error sending notification:', error);
            toast.error(
                error.response?.data?.message || t('adminNotifMgmt.errSend')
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
                toast.success(t('adminNotifMgmt.toastDeleted'));
                setHistory((prev) =>
                    prev.filter((item) => item._id !== deletingId)
                );
                setDeletingId(null);
            }
        } catch (error) {
            console.error('Error deleting notification:', error);
            toast.error(t('adminNotifMgmt.errDelete'));
        }
    };

    const targetOptions = [
        {
            key: 'ALL_STAFF',
            label: t('adminNotifMgmt.targetAllStaffLabel'),
            desc: t('adminNotifMgmt.targetAllStaffDesc'),
            icon: Users,
        },
        {
            key: 'USER',
            label: t('adminNotifMgmt.targetUserLabel'),
            desc: t('adminNotifMgmt.targetUserDesc'),
            icon: UserCheck,
        },
        {
            key: 'WAITER',
            label: t('adminNotifMgmt.targetWaiterLabel'),
            desc: t('adminNotifMgmt.targetWaiterDesc'),
            icon: Utensils,
        },
        {
            key: 'CASHIER',
            label: t('adminNotifMgmt.targetCashierLabel'),
            desc: t('adminNotifMgmt.targetCashierDesc'),
            icon: CreditCard,
        },
        {
            key: 'CHEF',
            label: t('adminNotifMgmt.targetChefLabel'),
            desc: t('adminNotifMgmt.targetChefDesc'),
            icon: ChefHat,
        },
        {
            key: 'CUSTOMERS',
            label: t('adminNotifMgmt.targetCustomersLabel'),
            desc: t('adminNotifMgmt.targetCustomersDesc'),
            icon: UserRound,
        },
        {
            key: 'ALL',
            label: t('adminNotifMgmt.targetAllLabel'),
            desc: t('adminNotifMgmt.targetAllDesc'),
            icon: Globe,
        },
    ];

    const filteredEmployees = employees.filter((emp) => {
        if (employeeFilterRole === 'ALL') return true;
        return emp.role === employeeFilterRole;
    });

    const getRoleLabel = (role) => {
        switch (role) {
            case 'CHEF':
                return t('adminNotifMgmt.roleChef');
            case 'WAITER':
                return t('adminNotifMgmt.roleWaiter');
            case 'CASHIER':
                return t('adminNotifMgmt.roleCashier');
            case 'MANAGER':
                return t('adminNotifMgmt.roleManager');
            default:
                return role;
        }
    };

    const selectedEmployee = employees.find((e) => e._id === recipientId);

    return (
        <section className="w-full flex-1 flex flex-col gap-3.5 sm:gap-4 pb-4 min-w-0">
            {/* Header Card đồng bộ chuẩn CategoryPage */}
            <Card className="p-3.5 sm:p-6 border-border/80 shadow-xs bg-card rounded-2xl sm:rounded-xl flex flex-row items-center justify-between gap-3 sm:gap-4 w-full min-w-0">
                <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-primary/15 sm:bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Megaphone className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                            {t('adminNotifMgmt.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-snug">
                            {t('adminNotifMgmt.subtitle')}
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
                    aria-label={t('adminNotifMgmt.refreshAria')}
                    className="w-10 h-10 sm:w-auto sm:h-10 has-[>svg]:px-0 sm:has-[>svg]:px-3.5 sm:px-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center justify-center gap-2 cursor-pointer shrink-0 border-border/80"
                >
                    <RefreshCw
                        className={`w-4 h-4 sm:w-3.5 sm:h-3.5 ${loadingHistory ? 'animate-spin text-primary' : ''}`}
                    />
                    <span className="hidden sm:inline">
                        {t('adminNotifMgmt.refresh')}
                    </span>
                </Button>
            </Card>

            {/* Full-Width 2-Column Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 lg:gap-2.5 flex-1 items-stretch min-w-0">
                {/* Left: Compose Form (segmented cards on mobile, unified Card on lg+) */}
                <form
                    onSubmit={handleSend}
                    className="lg:col-span-7 flex flex-col gap-3.5 lg:justify-between lg:p-5 lg:border lg:border-border/80 lg:shadow-xs lg:bg-card lg:rounded-xl min-w-0"
                >
                    {/* Section 1: Target selector */}
                    <div className="bg-card border border-border/80 shadow-xs rounded-2xl p-4 space-y-3 lg:bg-transparent lg:border-0 lg:shadow-none lg:rounded-none lg:p-0">
                        <div>
                            <label className="block text-sm font-bold text-foreground mb-2.5 lg:text-xs lg:uppercase lg:tracking-wider lg:text-muted-foreground lg:mb-2">
                                {t('adminNotifMgmt.step1Label')}
                            </label>
                            <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-2">
                                {targetOptions.map((opt, idx) => {
                                    const Icon = opt.icon;
                                    const isSelected = targetType === opt.key;
                                    const isLastOddMobile =
                                        idx === targetOptions.length - 1 &&
                                        targetOptions.length % 2 === 1;
                                    return (
                                        <button
                                            key={opt.key}
                                            type="button"
                                            onClick={() =>
                                                setTargetType(opt.key)
                                            }
                                            className={`text-left p-3 sm:p-2.5 rounded-xl border cursor-pointer transition-all flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-2.5 ${
                                                isLastOddMobile
                                                    ? 'col-span-2 sm:col-span-1'
                                                    : ''
                                            } ${
                                                isSelected
                                                    ? 'border-primary bg-primary/10 shadow-xs ring-1 ring-primary/30'
                                                    : 'border-border/80 bg-card sm:bg-background/40 hover:bg-muted/40'
                                            }`}
                                        >
                                            <div className="w-full sm:w-auto flex items-center justify-between gap-2">
                                                <div
                                                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                                                        isSelected
                                                            ? 'bg-primary/15 text-primary sm:bg-primary sm:text-primary-foreground'
                                                            : 'bg-muted/80 text-muted-foreground'
                                                    }`}
                                                >
                                                    <Icon size={16} />
                                                </div>
                                                {isSelected && (
                                                    <CheckCircle2
                                                        size={16}
                                                        className="text-primary shrink-0 sm:hidden"
                                                    />
                                                )}
                                            </div>
                                            <div className="min-w-0 flex-1 w-full">
                                                <div className="font-bold text-xs text-foreground leading-snug sm:truncate">
                                                    {opt.label}
                                                </div>
                                                <div className="text-[11px] sm:text-[10px] text-muted-foreground leading-tight mt-0.5 sm:truncate">
                                                    {opt.desc}
                                                </div>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Specific Employee Selector */}
                        {targetType === 'USER' && (
                            <div className="p-3 sm:p-3.5 bg-muted/40 rounded-xl border border-primary/30 space-y-2.5 animate-in fade-in duration-150">
                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <label className="text-xs font-bold text-foreground">
                                        {t('adminNotifMgmt.selectSpecificEmployee')}{' '}
                                        <span className="text-destructive">
                                            *
                                        </span>
                                    </label>
                                    <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5 sm:pb-0">
                                        {[
                                            {
                                                role: 'ALL',
                                                label: t('adminNotifMgmt.roleAll'),
                                            },
                                            {
                                                role: 'WAITER',
                                                label: t('adminNotifMgmt.roleWaiter'),
                                            },
                                            {
                                                role: 'CHEF',
                                                label: t('adminNotifMgmt.roleChef'),
                                            },
                                            {
                                                role: 'CASHIER',
                                                label: t('adminNotifMgmt.roleCashier'),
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
                                                className={`text-[11px] sm:text-[10px] font-semibold px-2.5 py-1 sm:px-2 sm:py-0.5 rounded-full sm:rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                                                    employeeFilterRole ===
                                                    btn.role
                                                        ? 'bg-primary text-primary-foreground'
                                                        : 'bg-background sm:bg-muted text-muted-foreground hover:text-foreground border border-border/60 sm:border-0'
                                                }`}
                                            >
                                                {btn.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {loadingEmployees ? (
                                    <div className="text-xs text-muted-foreground py-2 text-center">
                                        {t('adminNotifMgmt.loadingEmployees')}
                                    </div>
                                ) : (
                                    <Select
                                        value={recipientId}
                                        onValueChange={setRecipientId}
                                    >
                                        <SelectTrigger className="w-full h-10 rounded-xl bg-background text-xs sm:text-sm">
                                            <SelectValue
                                                placeholder={t(
                                                    'adminNotifMgmt.selectEmployeePlaceholder',
                                                    {
                                                        count: filteredEmployees.length,
                                                    }
                                                )}
                                            />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {filteredEmployees.map((emp) => (
                                                <SelectItem
                                                    key={emp._id}
                                                    value={emp._id}
                                                >
                                                    {emp.role === 'CHEF'
                                                        ? '👨‍🍳 '
                                                        : emp.role === 'CASHIER'
                                                          ? '💳 '
                                                          : '🍽️ '}
                                                    {emp.name} (
                                                    {getRoleLabel(emp.role)} •{' '}
                                                    {emp.email})
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Quick Template Pills */}
                    <div className="min-w-0">
                        <label className="text-sm lg:text-xs font-bold text-foreground lg:text-muted-foreground mb-2 lg:mb-1.5 flex items-center gap-1.5">
                            <Sparkles
                                size={14}
                                className="text-primary shrink-0"
                            />
                            <span>{t('adminNotifMgmt.quickTemplatesTitle')}</span>
                        </label>
                        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide lg:flex-wrap lg:overflow-visible lg:pb-0 lg:gap-1.5">
                            {templates.map((tmpl, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => handleApplyTemplate(tmpl)}
                                    className="whitespace-nowrap shrink-0 rounded-full lg:rounded-lg text-xs lg:text-[11px] bg-card lg:bg-muted/50 hover:bg-primary/10 hover:border-primary/40 text-foreground px-3.5 py-1.5 lg:px-2.5 lg:py-1 border border-border/80 font-medium transition-colors cursor-pointer shadow-2xs lg:shadow-none"
                                >
                                    {tmpl.title}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Section 2: Compose Content + CTA */}
                    <div className="bg-card border border-border/80 shadow-xs rounded-2xl p-4 flex flex-col gap-3.5 lg:bg-transparent lg:border-0 lg:shadow-none lg:rounded-none lg:p-0 lg:flex-1 lg:justify-between">
                        <div className="space-y-3.5">
                            <div className="text-sm font-bold text-foreground lg:hidden">
                                {t('adminNotifMgmt.step2Label')}
                            </div>

                            {/* Title Input */}
                            <div>
                                <label className="block text-xs font-bold text-foreground mb-1.5">
                                    {t('adminNotifMgmt.labelTitle')}{' '}
                                    <span className="text-destructive">*</span>
                                </label>
                                <Input
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder={t(
                                        'adminNotifMgmt.placeholderTitle'
                                    )}
                                    className="h-10 text-xs sm:text-sm rounded-xl bg-background"
                                    required
                                />
                            </div>

                            {/* Message Textarea */}
                            <div>
                                <label className="block text-xs font-bold text-foreground mb-1.5">
                                    {t('adminNotifMgmt.labelMessage')}{' '}
                                    <span className="text-destructive">*</span>
                                </label>
                                <Textarea
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value)}
                                    placeholder={t(
                                        'adminNotifMgmt.placeholderMessage'
                                    )}
                                    rows={4}
                                    className="text-xs sm:text-sm rounded-xl bg-background min-h-[110px] sm:min-h-[120px]"
                                    required
                                />
                            </div>
                        </div>

                        {/* Submit Button */}
                        <div className="pt-1 lg:pt-2.5 lg:border-t lg:border-border/60 flex items-center justify-between gap-3">
                            <span className="text-[11px] text-muted-foreground hidden sm:inline">
                                {t('adminNotifMgmt.soundHint')}
                            </span>
                            <Button
                                type="submit"
                                disabled={submitting}
                                className="h-11 sm:h-10 w-full sm:w-auto justify-center bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm sm:text-sm px-6 shadow-sm flex items-center gap-2 rounded-xl sm:ml-auto cursor-pointer"
                            >
                                <Send size={15} />
                                {submitting
                                    ? t('adminNotifMgmt.sendingBtn')
                                    : t('adminNotifMgmt.sendBtn')}
                            </Button>
                        </div>
                    </div>
                </form>

                {/* Right: Live Preview (desktop) & Sent History */}
                <div className="lg:col-span-5 flex flex-col gap-3 lg:gap-2.5 min-w-0">
                    {/* Live Preview (desktop sidebar) */}
                    <Card className="hidden lg:block p-4 border-border/80 shadow-xs bg-card rounded-xl space-y-2.5">
                        <div className="flex items-center justify-between pb-2 border-b border-border/60">
                            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <Bell size={14} className="text-primary" />{' '}
                                {t('adminNotifMgmt.previewTitle')}
                            </span>
                            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full font-semibold">
                                {t('adminNotifMgmt.realtimeBadge')}
                            </span>
                        </div>

                        <div className="p-3.5 rounded-xl border border-primary/30 bg-primary/5 space-y-1.5">
                            <div className="flex items-center justify-between">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-primary/15 text-primary">
                                    {t('adminNotifMgmt.managerBadge')}
                                </span>
                                <span className="text-[10px] text-muted-foreground">
                                    {t('adminNotifMgmt.justNow')}
                                </span>
                            </div>

                            <h4 className="font-bold text-sm text-foreground">
                                {title.trim() ||
                                    t('adminNotifMgmt.previewPlaceholderTitle')}
                            </h4>

                            <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-line">
                                {message.trim() ||
                                    t('adminNotifMgmt.previewPlaceholderMsg')}
                            </p>

                            <div className="pt-2 border-t border-border/50 text-[11px] text-muted-foreground flex items-center justify-between">
                                <span className="truncate pr-2">
                                    {t('adminNotifMgmt.sentToPrefix')}{' '}
                                    <strong className="text-foreground">
                                        {targetType === 'USER'
                                            ? selectedEmployee
                                                ? selectedEmployee.name
                                                : t(
                                                      'adminNotifMgmt.noEmployeeSelected'
                                                  )
                                            : targetOptions.find(
                                                  (opt) => opt.key === targetType
                                              )?.label}
                                    </strong>
                                </span>
                                <span className="text-primary font-semibold shrink-0">
                                    {t('adminNotifMgmt.unreadBadge')}
                                </span>
                            </div>
                        </div>
                    </Card>

                    {/* History Section (stacked cards on mobile, Card on lg+) */}
                    <div className="flex-1 flex flex-col gap-2.5 lg:p-4 lg:border lg:border-border/80 lg:shadow-xs lg:bg-card lg:rounded-xl lg:min-h-[260px]">
                        <div className="flex items-center justify-between lg:pb-2 lg:border-b lg:border-border/60 shrink-0">
                            <h2 className="text-sm font-bold text-foreground lg:hidden">
                                {t('adminNotifMgmt.historyTitleMobile')}
                                {history.length > 0 && (
                                    <span className="text-muted-foreground font-semibold ml-1">
                                        ({history.length})
                                    </span>
                                )}
                            </h2>
                            <span className="hidden lg:flex text-xs font-bold uppercase tracking-wider text-foreground items-center gap-1.5">
                                <Clock size={14} className="text-primary" />{' '}
                                {t('adminNotifMgmt.historyTitleDesktop', {
                                    count: history.length,
                                })}
                            </span>
                            <button
                                type="button"
                                onClick={fetchHistory}
                                aria-label={t('adminNotifMgmt.refreshHistoryAria')}
                                className="p-1.5 lg:p-1 hover:bg-muted rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                title={t('adminNotifMgmt.refreshHistoryAria')}
                            >
                                <RefreshCw
                                    size={14}
                                    className={
                                        loadingHistory
                                            ? 'animate-spin text-primary'
                                            : ''
                                    }
                                />
                            </button>
                        </div>

                        <div className="space-y-2.5 lg:space-y-2 flex-1 lg:max-h-[380px] lg:overflow-y-auto lg:pr-1 lg:scrollbarCustom">
                            {loadingHistory ? (
                                <div className="text-xs text-muted-foreground py-8 text-center bg-card rounded-2xl border border-border/80 lg:bg-transparent lg:border-0">
                                    {t('adminNotifMgmt.loadingHistory')}
                                </div>
                            ) : history.length === 0 ? (
                                <div className="text-xs text-muted-foreground py-8 text-center bg-card rounded-2xl border border-border/80 lg:bg-transparent lg:border-0">
                                    {t('adminNotifMgmt.emptyHistory')}
                                </div>
                            ) : (
                                history.map((item) => {
                                    const targetBadgeClass = item.recipient
                                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                        : item.targetRole === 'CHEF'
                                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                          : 'bg-primary/10 text-primary';
                                    return (
                                        <div
                                            key={item._id}
                                            className="p-3.5 lg:p-3 rounded-2xl lg:rounded-xl border border-border/80 bg-card lg:bg-background/40 shadow-xs lg:shadow-none hover:border-primary/40 transition-all space-y-2 lg:space-y-1.5 text-xs"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <span className="font-bold text-sm lg:text-xs text-foreground leading-snug line-clamp-2 lg:truncate">
                                                    {item.title}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setDeletingId(item._id)
                                                    }
                                                    aria-label={t(
                                                        'adminNotifMgmt.deleteAria'
                                                    )}
                                                    className="text-rose-500 lg:text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 p-1.5 lg:p-1 -mr-1 -mt-0.5 rounded-lg transition-colors cursor-pointer shrink-0"
                                                    title={t(
                                                        'adminNotifMgmt.deleteAria'
                                                    )}
                                                >
                                                    <Trash2 size={15} />
                                                </button>
                                            </div>

                                            <p className="text-xs lg:text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                                                {item.message}
                                            </p>

                                            <div className="flex items-center justify-between gap-2 pt-2 lg:pt-1.5 border-t border-border/60 text-[11px] lg:text-[10px] text-muted-foreground">
                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full lg:rounded-md font-semibold truncate max-w-[65%] ${targetBadgeClass}`}
                                                >
                                                    {item.recipient
                                                        ? t(
                                                              'adminNotifMgmt.sentPrivatePrefix',
                                                              {
                                                                  name:
                                                                      item
                                                                          .recipient
                                                                          .name ||
                                                                      t(
                                                                          'adminNotifMgmt.staffFallback'
                                                                      ),
                                                              }
                                                          )
                                                        : item.targetRole ===
                                                            'ALL_STAFF'
                                                          ? t(
                                                                'adminNotifMgmt.targetAllStaffLabel'
                                                            )
                                                          : item.targetRole ===
                                                              'WAITER'
                                                            ? t(
                                                                  'adminNotifMgmt.targetWaiterLabel'
                                                              )
                                                            : item.targetRole ===
                                                                'CASHIER'
                                                              ? t(
                                                                    'adminNotifMgmt.targetCashierLabel'
                                                                )
                                                              : item.targetRole ===
                                                                  'CHEF'
                                                                ? t(
                                                                      'adminNotifMgmt.targetChefLabel'
                                                                  )
                                                                : item.targetRole ===
                                                                    'STAFF'
                                                                  ? t(
                                                                        'adminNotifMgmt.targetStaffLabel'
                                                                    )
                                                                  : item.targetRole ===
                                                                      'USER'
                                                                    ? t(
                                                                          'adminNotifMgmt.targetCustomersLabel'
                                                                      )
                                                                    : t(
                                                                          'adminNotifMgmt.targetAllLabel'
                                                                      )}
                                                </span>
                                                <span className="shrink-0">
                                                    {formatTime(
                                                        item.createdAt,
                                                        language
                                                    )}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {deletingId && (
                <ConfirmBox
                    open={Boolean(deletingId)}
                    close={() => setDeletingId(null)}
                    cancel={() => setDeletingId(null)}
                    confirm={confirmDeleteNotification}
                    title={t('adminNotifMgmt.confirmDeleteTitle')}
                    message={t('adminNotifMgmt.confirmDeleteMessage')}
                    confirmText={t('adminNotifMgmt.confirmDeleteBtn')}
                    cancelText={t('adminNotifMgmt.cancelBtn')}
                />
            )}
        </section>
    );
}
