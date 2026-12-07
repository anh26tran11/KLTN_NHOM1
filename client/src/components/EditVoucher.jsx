import React, { useState } from 'react';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import successAlert from '../utils/successAlert';
import AxiosToastError from '../utils/AxiosToastError';
import Loading from './Loading';
import { TicketPercent } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from './ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';
import { Button } from './ui/button';
import { Label } from './ui/label';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import EnglishFieldsSection from './EnglishFieldsSection';
import { useLanguage } from '@/context/LanguageContext';

const formatDateForInput = (dateString) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';

    const pad = (num) => num.toString().padStart(2, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());

    return `${year}-${month}-${day}T${hours}:${minutes}`;
};

const EditVoucher = ({
    voucher: voucherData,
    onClose,
    fetchVoucher,
    onSuccess,
}) => {
    const { t } = useLanguage();
    const [editFormData, setEditFormData] = useState({
        _id: voucherData?._id || '',
        code: voucherData?.code || '',
        name: voucherData?.name || '',
        description: voucherData?.description || '',
        discountType: voucherData?.discountType || 'percentage',
        discountValue:
            voucherData?.discountValue !== undefined &&
            voucherData?.discountValue !== null
                ? voucherData.discountValue
                : '',
        minOrderValue:
            voucherData?.minOrderValue !== undefined &&
            voucherData?.minOrderValue !== null
                ? voucherData.minOrderValue
                : 0,
        maxDiscount: voucherData?.maxDiscount ?? '',
        startDate: formatDateForInput(voucherData?.startDate) || '',
        endDate: formatDateForInput(voucherData?.endDate) || '',
        usageLimit: voucherData?.usageLimit ?? '',
        isActive: voucherData?.isActive ?? true,
        applyForAllProducts: voucherData?.applyForAllProducts ?? true,
        products: voucherData?.products ? [...voucherData.products] : [],
        categories: voucherData?.categories ? [...voucherData.categories] : [],
        isFirstTimeCustomer: voucherData?.isFirstTimeCustomer ?? false,
        i18n: {
            en: {
                name: voucherData?.i18n?.en?.name || '',
                description: voucherData?.i18n?.en?.description || '',
            },
        },
    });

    const [loading, setLoading] = useState(false);

    const handleOnChange = (e) => {
        const { name, value, type, checked } = e.target;

        setEditFormData((prev) => ({
            ...prev,
            [name]:
                type === 'checkbox'
                    ? checked
                    : name === 'code'
                      ? value.toUpperCase()
                      : value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        if (
            !editFormData.code.trim() ||
            !editFormData.name.trim() ||
            !editFormData.startDate ||
            !editFormData.endDate
        ) {
            AxiosToastError({
                response: {
                    data: {
                        message: t('adminVoucher.form.validationRequired'),
                    },
                },
            });
            return;
        }

        if (
            new Date(editFormData.endDate) <= new Date(editFormData.startDate)
        ) {
            AxiosToastError({
                response: {
                    data: {
                        message: t('adminVoucher.form.validationEndAfterStart'),
                    },
                },
            });
            return;
        }

        const discountVal = Number(editFormData.discountValue);
        const maxDiscountVal = Number(editFormData.maxDiscount);

        if (editFormData.discountType === 'percentage') {
            if (!discountVal || discountVal <= 0 || discountVal > 100) {
                AxiosToastError({
                    response: {
                        data: {
                            message: t(
                                'adminVoucher.form.validationPercentRange'
                            ),
                        },
                    },
                });
                return;
            }
            if (!maxDiscountVal || maxDiscountVal <= 0) {
                AxiosToastError({
                    response: {
                        data: {
                            message: t(
                                'adminVoucher.form.validationMaxDiscountRequired'
                            ),
                        },
                    },
                });
                return;
            }
        } else if (editFormData.discountType === 'fixed') {
            if (!discountVal || discountVal <= 0) {
                AxiosToastError({
                    response: {
                        data: {
                            message: t(
                                'adminVoucher.form.validationFixedPositive'
                            ),
                        },
                    },
                });
                return;
            }
        }

        const submissionData = {
            ...editFormData,
            code: editFormData.code.trim().toUpperCase(),
            name: editFormData.name.trim(),
            discountValue: discountVal,
            minOrderValue: Number(editFormData.minOrderValue) || 0,
            maxDiscount:
                editFormData.discountType === 'percentage'
                    ? maxDiscountVal || null
                    : null,
            usageLimit:
                editFormData.usageLimit && Number(editFormData.usageLimit) > 0
                    ? Number(editFormData.usageLimit)
                    : null,
        };

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.update_voucher,
                data: submissionData,
            });

            successAlert(
                response.data.message ||
                    t('adminVoucher.form.updateSuccessFallback')
            );
            if (onSuccess) {
                onSuccess();
            } else {
                onClose?.();
                fetchVoucher?.();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog
            open
            onOpenChange={(open) => {
                if (!open && !loading) onClose?.();
            }}
        >
            <DialogContent className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl p-6 gap-5">
                <DialogHeader className="space-y-1.5 text-left">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-primary/10 text-primary">
                            <TicketPercent className="w-5 h-5" />
                        </div>
                        <DialogTitle className="text-lg sm:text-xl font-bold text-foreground">
                            {t('adminVoucher.form.editTitle')}
                        </DialogTitle>
                    </div>
                    <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
                        {t('adminVoucher.form.editDescriptionPrefix')}{' '}
                        <strong className="text-foreground font-mono">
                            {voucherData?.code}
                        </strong>
                        .
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4 text-sm">
                    {/* Row 1: Code & Name */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="edit-voucher-code">
                                {t('adminVoucher.form.codeLabel')}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="edit-voucher-code"
                                type="text"
                                name="code"
                                value={editFormData.code}
                                onChange={handleOnChange}
                                placeholder={t(
                                    'adminVoucher.form.codePlaceholder'
                                )}
                                className="h-11 rounded-xl bg-background font-mono uppercase tracking-wider text-sm"
                                required
                                spellCheck={false}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="edit-voucher-name">
                                {t('adminVoucher.form.nameLabel')}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="edit-voucher-name"
                                type="text"
                                name="name"
                                value={editFormData.name}
                                onChange={handleOnChange}
                                placeholder={t(
                                    'adminVoucher.form.namePlaceholder'
                                )}
                                className="h-11 rounded-xl bg-background text-sm"
                                required
                                spellCheck={false}
                            />
                        </div>
                    </div>

                    {/* Description */}
                    <div className="space-y-1.5">
                        <Label htmlFor="edit-voucher-description">
                            {t('adminVoucher.form.descriptionLabel')}
                        </Label>
                        <Textarea
                            id="edit-voucher-description"
                            name="description"
                            value={editFormData.description}
                            onChange={handleOnChange}
                            rows={2}
                            placeholder={t(
                                'adminVoucher.form.descriptionPlaceholder'
                            )}
                            className="rounded-xl bg-background text-sm resize-none"
                            spellCheck={false}
                        />
                    </div>

                    {/* Optional English Translation */}
                    <EnglishFieldsSection
                        fields={['name', 'description']}
                        enData={editFormData.i18n?.en}
                        onChange={(en) =>
                            setEditFormData((prev) => ({
                                ...prev,
                                i18n: { ...prev.i18n, en },
                            }))
                        }
                    />

                    {/* Row 2: Discount Type & Active Status */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label>
                                {t('adminVoucher.form.discountTypeLabel')}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Select
                                value={editFormData.discountType}
                                onValueChange={(val) =>
                                    setEditFormData((prev) => ({
                                        ...prev,
                                        discountType: val,
                                    }))
                                }
                            >
                                <SelectTrigger className="w-full data-[size=default]:h-11 rounded-xl bg-background text-sm">
                                    <SelectValue
                                        placeholder={t(
                                            'adminVoucher.form.discountTypePlaceholder'
                                        )}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="percentage">
                                        {t('adminVoucher.filters.percentage')}
                                    </SelectItem>
                                    <SelectItem value="fixed">
                                        {t('adminVoucher.filters.fixed')}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <Label>
                                {t('adminVoucher.form.activeStatusLabel')}
                            </Label>
                            <div className="h-11 px-3.5 rounded-xl border border-input bg-background flex items-center justify-between">
                                <span
                                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                        editFormData.isActive
                                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                                    }`}
                                >
                                    {editFormData.isActive
                                        ? t('adminVoucher.form.statusActive')
                                        : t('adminVoucher.form.statusInactive')}
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={Boolean(
                                        editFormData.isActive
                                    )}
                                    onClick={() =>
                                        setEditFormData((prev) => ({
                                            ...prev,
                                            isActive: !prev.isActive,
                                        }))
                                    }
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                                        editFormData.isActive
                                            ? 'bg-emerald-500'
                                            : 'bg-muted-foreground/30 border border-border'
                                    }`}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ease-in-out ${
                                            editFormData.isActive
                                                ? 'translate-x-5'
                                                : 'translate-x-0'
                                        }`}
                                    />
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Row 3: Discount Value & Max Discount / Min Order */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="edit-voucher-discountValue">
                                {editFormData.discountType === 'percentage'
                                    ? t('adminVoucher.form.percentValueLabel')
                                    : t('adminVoucher.form.fixedValueLabel')}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id="edit-voucher-discountValue"
                                    type="number"
                                    name="discountValue"
                                    value={editFormData.discountValue}
                                    onChange={handleOnChange}
                                    min={
                                        editFormData.discountType ===
                                        'percentage'
                                            ? '0.01'
                                            : '1'
                                    }
                                    max={
                                        editFormData.discountType ===
                                        'percentage'
                                            ? '100'
                                            : undefined
                                    }
                                    step={
                                        editFormData.discountType ===
                                        'percentage'
                                            ? '0.01'
                                            : '1'
                                    }
                                    placeholder={
                                        editFormData.discountType ===
                                        'percentage'
                                            ? t(
                                                  'adminVoucher.form.percentPlaceholder'
                                              )
                                            : t(
                                                  'adminVoucher.form.fixedPlaceholder'
                                              )
                                    }
                                    className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                    required
                                />
                                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                    {editFormData.discountType === 'percentage'
                                        ? '%'
                                        : '₫'}
                                </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                                {editFormData.discountType === 'percentage'
                                    ? t('adminVoucher.form.percentHint')
                                    : t('adminVoucher.form.fixedHint')}
                            </p>
                        </div>

                        {editFormData.discountType === 'percentage' ? (
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-voucher-maxDiscount">
                                    {t('adminVoucher.form.maxDiscountLabel')}{' '}
                                    <span className="text-destructive">*</span>
                                </Label>
                                <div className="relative">
                                    <Input
                                        id="edit-voucher-maxDiscount"
                                        type="number"
                                        name="maxDiscount"
                                        value={editFormData.maxDiscount}
                                        onChange={handleOnChange}
                                        placeholder={t(
                                            'adminVoucher.form.maxDiscountPlaceholder'
                                        )}
                                        min="1"
                                        step="1"
                                        className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                        required
                                    />
                                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                        ₫
                                    </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    {t('adminVoucher.form.maxDiscountHint')}
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-voucher-minOrderValue">
                                    {t('adminVoucher.form.minOrderLabel')}
                                </Label>
                                <div className="relative">
                                    <Input
                                        id="edit-voucher-minOrderValue"
                                        type="number"
                                        name="minOrderValue"
                                        value={editFormData.minOrderValue}
                                        onChange={handleOnChange}
                                        min="0"
                                        step="1"
                                        placeholder={t(
                                            'adminVoucher.form.minOrderPlaceholder'
                                        )}
                                        className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                    />
                                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                        ₫
                                    </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    {t('adminVoucher.form.minOrderHint')}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Row 4: Min Order (when percentage) & Usage Limit */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {editFormData.discountType === 'percentage' && (
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-voucher-minOrderValue">
                                    {t('adminVoucher.form.minOrderLabel')}
                                </Label>
                                <div className="relative">
                                    <Input
                                        id="edit-voucher-minOrderValue"
                                        type="number"
                                        name="minOrderValue"
                                        value={editFormData.minOrderValue}
                                        onChange={handleOnChange}
                                        min="0"
                                        step="1"
                                        placeholder={t(
                                            'adminVoucher.form.minOrderPlaceholder'
                                        )}
                                        className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                    />
                                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                        ₫
                                    </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    {t('adminVoucher.form.minOrderHint')}
                                </p>
                            </div>
                        )}

                        <div
                            className={`space-y-1.5 ${
                                editFormData.discountType !== 'percentage'
                                    ? 'sm:col-span-2'
                                    : ''
                            }`}
                        >
                            <Label htmlFor="edit-voucher-usageLimit">
                                {t('adminVoucher.form.usageLimitLabel')}
                            </Label>
                            <Input
                                id="edit-voucher-usageLimit"
                                type="number"
                                name="usageLimit"
                                value={editFormData.usageLimit}
                                onChange={handleOnChange}
                                min="1"
                                step="1"
                                placeholder={t(
                                    'adminVoucher.form.usageLimitPlaceholder'
                                )}
                                className="no-spinner h-11 w-full px-3.5 rounded-xl bg-background text-sm"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                {t('adminVoucher.form.usageLimitHint')}
                            </p>
                        </div>
                    </div>

                    {/* Row 5: Start Date & End Date paired cleanly side by side */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="edit-voucher-startDate">
                                {t('adminVoucher.form.startDateLabel')}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="edit-voucher-startDate"
                                type="datetime-local"
                                name="startDate"
                                value={editFormData.startDate}
                                onChange={handleOnChange}
                                className="h-11 w-full rounded-xl bg-background text-sm dark:[color-scheme:dark]"
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="edit-voucher-endDate">
                                {t('adminVoucher.form.endDateLabel')}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="edit-voucher-endDate"
                                type="datetime-local"
                                name="endDate"
                                value={editFormData.endDate}
                                onChange={handleOnChange}
                                min={editFormData.startDate || undefined}
                                className="h-11 w-full rounded-xl bg-background text-sm dark:[color-scheme:dark]"
                                required
                            />
                        </div>
                    </div>

                    {/* Row 6: Checkboxes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <label
                            htmlFor="edit-applyForAllProducts"
                            className="flex items-start gap-3 p-3 rounded-xl border border-border/80 bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer"
                        >
                            <input
                                type="checkbox"
                                id="edit-applyForAllProducts"
                                name="applyForAllProducts"
                                checked={editFormData.applyForAllProducts}
                                onChange={handleOnChange}
                                className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer shrink-0"
                            />
                            <div className="space-y-0.5">
                                <span className="block text-xs sm:text-sm font-semibold text-foreground">
                                    {t('adminVoucher.form.applyAllTitle')}
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                    {t('adminVoucher.form.applyAllDesc')}
                                </span>
                            </div>
                        </label>

                        <label
                            htmlFor="edit-isFirstTimeCustomer"
                            className="flex items-start gap-3 p-3 rounded-xl border border-border/80 bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer"
                        >
                            <input
                                type="checkbox"
                                id="edit-isFirstTimeCustomer"
                                name="isFirstTimeCustomer"
                                checked={editFormData.isFirstTimeCustomer}
                                onChange={handleOnChange}
                                className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer shrink-0"
                            />
                            <div className="space-y-0.5">
                                <span className="block text-xs sm:text-sm font-semibold text-foreground">
                                    {t('adminVoucher.form.firstTimeTitle')}
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                    {t('adminVoucher.form.firstTimeDesc')}
                                </span>
                            </div>
                        </label>
                    </div>

                    <DialogFooter className="gap-3 sm:gap-3 pt-3 border-t border-border/60">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={onClose}
                            disabled={loading}
                            className="h-11 px-5 rounded-xl text-sm font-medium cursor-pointer"
                        >
                            {t('adminVoucher.form.cancel')}
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading}
                            className="h-11 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold cursor-pointer"
                        >
                            {loading ? (
                                <Loading />
                            ) : (
                                t('adminVoucher.form.submitEdit')
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

export default EditVoucher;
