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

const AddVoucher = ({ onClose, fetchVoucher, onSuccess }) => {
    const [formData, setFormData] = useState({
        code: '',
        name: '',
        description: '',
        discountType: 'percentage',
        discountValue: '',
        minOrderValue: '',
        maxDiscount: '',
        startDate: '',
        endDate: '',
        usageLimit: '',
        isActive: true,
        applyForAllProducts: true,
        products: [],
        categories: [],
        isFirstTimeCustomer: false,
    });

    const [loading, setLoading] = useState(false);

    const handleOnChange = (e) => {
        const { name, value, type, checked } = e.target;

        setFormData((prev) => ({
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
            !formData.code.trim() ||
            !formData.name.trim() ||
            !formData.startDate ||
            !formData.endDate
        ) {
            AxiosToastError({
                response: {
                    data: {
                        message: 'Vui lòng điền đầy đủ các trường bắt buộc',
                    },
                },
            });
            return;
        }

        if (new Date(formData.endDate) <= new Date(formData.startDate)) {
            AxiosToastError({
                response: {
                    data: {
                        message: 'Thời gian kết thúc phải sau thời gian bắt đầu',
                    },
                },
            });
            return;
        }

        const discountVal = Number(formData.discountValue);
        const maxDiscountVal = Number(formData.maxDiscount);

        if (formData.discountType === 'percentage') {
            if (!discountVal || discountVal <= 0 || discountVal > 100) {
                AxiosToastError({
                    response: {
                        data: {
                            message: 'Phần trăm giảm giá phải từ 0.01% đến 100%',
                        },
                    },
                });
                return;
            }
            if (!maxDiscountVal || maxDiscountVal <= 0) {
                AxiosToastError({
                    response: {
                        data: {
                            message: 'Vui lòng nhập số tiền giảm giá tối đa',
                        },
                    },
                });
                return;
            }
        } else if (formData.discountType === 'fixed') {
            if (!discountVal || discountVal <= 0) {
                AxiosToastError({
                    response: {
                        data: { message: 'Số tiền giảm giá phải lớn hơn 0' },
                    },
                });
                return;
            }
        }

        const submissionData = {
            ...formData,
            code: formData.code.trim().toUpperCase(),
            name: formData.name.trim(),
            discountValue: discountVal,
            minOrderValue: Number(formData.minOrderValue) || 0,
            maxDiscount:
                formData.discountType === 'percentage'
                    ? maxDiscountVal || null
                    : null,
            usageLimit:
                formData.usageLimit && Number(formData.usageLimit) > 0
                    ? Number(formData.usageLimit)
                    : null,
        };

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.add_voucher,
                data: submissionData,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                if (onSuccess) {
                    onSuccess();
                } else {
                    onClose?.();
                    fetchVoucher?.();
                }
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
                            Thêm mã giảm giá mới
                        </DialogTitle>
                    </div>
                    <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
                        Thiết lập thông tin mã khuyến mãi, mức giảm giá, điều
                        kiện đơn hàng và khung giờ áp dụng.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4 text-sm">
                    {/* Row 1: Code & Name */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="voucher-code">
                                Mã voucher{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="voucher-code"
                                type="text"
                                name="code"
                                value={formData.code}
                                onChange={handleOnChange}
                                placeholder="VD: WELCOME20"
                                className="h-11 rounded-xl bg-background font-mono uppercase tracking-wider text-sm"
                                required
                                spellCheck={false}
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="voucher-name">
                                Tên chương trình{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="voucher-name"
                                type="text"
                                name="name"
                                value={formData.name}
                                onChange={handleOnChange}
                                placeholder="VD: Ưu đãi chào mừng 20%"
                                className="h-11 rounded-xl bg-background text-sm"
                                required
                                spellCheck={false}
                            />
                        </div>
                    </div>

                    {/* Description */}
                    <div className="space-y-1.5">
                        <Label htmlFor="voucher-description">Mô tả</Label>
                        <Textarea
                            id="voucher-description"
                            name="description"
                            value={formData.description}
                            onChange={handleOnChange}
                            rows={2}
                            placeholder="Ghi chú ngắn gọn về điều kiện hoặc đối tượng nhận ưu đãi..."
                            className="rounded-xl bg-background text-sm resize-none"
                            spellCheck={false}
                        />
                    </div>

                    {/* Row 2: Discount Type & Active Status */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label>
                                Loại giảm giá{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Select
                                value={formData.discountType}
                                onValueChange={(val) =>
                                    setFormData((prev) => ({
                                        ...prev,
                                        discountType: val,
                                    }))
                                }
                            >
                                <SelectTrigger className="w-full data-[size=default]:h-11 rounded-xl bg-background text-sm">
                                    <SelectValue placeholder="Chọn loại giảm giá" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="percentage">
                                        Phần trăm (%)
                                    </SelectItem>
                                    <SelectItem value="fixed">
                                        Số tiền cố định (VNĐ)
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Trạng thái kích hoạt</Label>
                            <div className="h-11 px-3.5 rounded-xl border border-input bg-background flex items-center justify-between">
                                <span
                                    className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                        formData.isActive
                                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25'
                                            : 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
                                    }`}
                                >
                                    {formData.isActive
                                        ? 'Đang hoạt động'
                                        : 'Tạm tắt'}
                                </span>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={Boolean(formData.isActive)}
                                    onClick={() =>
                                        setFormData((prev) => ({
                                            ...prev,
                                            isActive: !prev.isActive,
                                        }))
                                    }
                                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                                        formData.isActive
                                            ? 'bg-emerald-500'
                                            : 'bg-muted-foreground/30 border border-border'
                                    }`}
                                >
                                    <span
                                        aria-hidden="true"
                                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ease-in-out ${
                                            formData.isActive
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
                            <Label htmlFor="voucher-discountValue">
                                {formData.discountType === 'percentage'
                                    ? 'Phần trăm giảm giá'
                                    : 'Số tiền giảm giá'}{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <div className="relative">
                                <Input
                                    id="voucher-discountValue"
                                    type="number"
                                    name="discountValue"
                                    value={formData.discountValue}
                                    onChange={handleOnChange}
                                    min={
                                        formData.discountType === 'percentage'
                                            ? '0.01'
                                            : '1'
                                    }
                                    max={
                                        formData.discountType === 'percentage'
                                            ? '100'
                                            : undefined
                                    }
                                    step={
                                        formData.discountType === 'percentage'
                                            ? '0.01'
                                            : '1'
                                    }
                                    placeholder={
                                        formData.discountType === 'percentage'
                                            ? 'VD: 20'
                                            : 'VD: 50000'
                                    }
                                    className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                    required
                                />
                                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                    {formData.discountType === 'percentage'
                                        ? '%'
                                        : '₫'}
                                </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                                {formData.discountType === 'percentage'
                                    ? 'Nhập giá trị từ 0.01% đến 100%'
                                    : 'Nhập số tiền giảm trực tiếp (lớn hơn 0đ)'}
                            </p>
                        </div>

                        {formData.discountType === 'percentage' ? (
                            <div className="space-y-1.5">
                                <Label htmlFor="voucher-maxDiscount">
                                    Giảm giá tối đa (VNĐ){' '}
                                    <span className="text-destructive">*</span>
                                </Label>
                                <div className="relative">
                                    <Input
                                        id="voucher-maxDiscount"
                                        type="number"
                                        name="maxDiscount"
                                        value={formData.maxDiscount}
                                        onChange={handleOnChange}
                                        placeholder="VD: 100000"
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
                                    Mức giảm trần tối đa cho mỗi đơn hàng
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-1.5">
                                <Label htmlFor="voucher-minOrderValue">
                                    Đơn hàng tối thiểu (VNĐ)
                                </Label>
                                <div className="relative">
                                    <Input
                                        id="voucher-minOrderValue"
                                        type="number"
                                        name="minOrderValue"
                                        value={formData.minOrderValue}
                                        onChange={handleOnChange}
                                        min="0"
                                        step="1"
                                        placeholder="0 (Không giới hạn)"
                                        className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                    />
                                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                        ₫
                                    </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    Để trống hoặc nhập 0 nếu áp dụng cho mọi đơn
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Row 4: Min Order (when percentage) & Usage Limit */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {formData.discountType === 'percentage' && (
                            <div className="space-y-1.5">
                                <Label htmlFor="voucher-minOrderValue">
                                    Đơn hàng tối thiểu (VNĐ)
                                </Label>
                                <div className="relative">
                                    <Input
                                        id="voucher-minOrderValue"
                                        type="number"
                                        name="minOrderValue"
                                        value={formData.minOrderValue}
                                        onChange={handleOnChange}
                                        min="0"
                                        step="1"
                                        placeholder="0 (Không giới hạn)"
                                        className="no-spinner h-11 w-full pl-3.5 pr-9 rounded-xl bg-background text-sm"
                                    />
                                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-semibold pointer-events-none">
                                        ₫
                                    </span>
                                </div>
                                <p className="text-[11px] text-muted-foreground">
                                    Để trống hoặc nhập 0 nếu áp dụng cho mọi đơn
                                </p>
                            </div>
                        )}

                        <div
                            className={`space-y-1.5 ${
                                formData.discountType !== 'percentage'
                                    ? 'sm:col-span-2'
                                    : ''
                            }`}
                        >
                            <Label htmlFor="voucher-usageLimit">
                                Giới hạn lượt sử dụng
                            </Label>
                            <Input
                                id="voucher-usageLimit"
                                type="number"
                                name="usageLimit"
                                value={formData.usageLimit}
                                onChange={handleOnChange}
                                min="1"
                                step="1"
                                placeholder="Để trống nếu không giới hạn số lượt"
                                className="no-spinner h-11 w-full px-3.5 rounded-xl bg-background text-sm"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Tổng số lượt tối đa khách hàng có thể áp dụng mã
                                này
                            </p>
                        </div>
                    </div>

                    {/* Row 5: Start Date & End Date paired cleanly side by side */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="voucher-startDate">
                                Thời gian bắt đầu{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="voucher-startDate"
                                type="datetime-local"
                                name="startDate"
                                value={formData.startDate}
                                onChange={handleOnChange}
                                className="h-11 w-full rounded-xl bg-background text-sm dark:[color-scheme:dark]"
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="voucher-endDate">
                                Thời gian kết thúc{' '}
                                <span className="text-destructive">*</span>
                            </Label>
                            <Input
                                id="voucher-endDate"
                                type="datetime-local"
                                name="endDate"
                                value={formData.endDate}
                                onChange={handleOnChange}
                                min={formData.startDate || undefined}
                                className="h-11 w-full rounded-xl bg-background text-sm dark:[color-scheme:dark]"
                                required
                            />
                        </div>
                    </div>

                    {/* Row 6: Checkboxes */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        <label
                            htmlFor="applyForAllProducts"
                            className="flex items-start gap-3 p-3 rounded-xl border border-border/80 bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer"
                        >
                            <input
                                type="checkbox"
                                id="applyForAllProducts"
                                name="applyForAllProducts"
                                checked={formData.applyForAllProducts}
                                onChange={handleOnChange}
                                className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer shrink-0"
                            />
                            <div className="space-y-0.5">
                                <span className="block text-xs sm:text-sm font-semibold text-foreground">
                                    Áp dụng toàn thực đơn
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                    Cho phép dùng với tất cả món ăn hiện có
                                </span>
                            </div>
                        </label>

                        <label
                            htmlFor="isFirstTimeCustomer"
                            className="flex items-start gap-3 p-3 rounded-xl border border-border/80 bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer"
                        >
                            <input
                                type="checkbox"
                                id="isFirstTimeCustomer"
                                name="isFirstTimeCustomer"
                                checked={formData.isFirstTimeCustomer}
                                onChange={handleOnChange}
                                className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer shrink-0"
                            />
                            <div className="space-y-0.5">
                                <span className="block text-xs sm:text-sm font-semibold text-foreground">
                                    Chỉ dành cho khách hàng mới
                                </span>
                                <span className="block text-[11px] text-muted-foreground">
                                    Áp dụng cho đơn hàng đầu tiên của tài khoản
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
                            Hủy bỏ
                        </Button>
                        <Button
                            type="submit"
                            disabled={loading}
                            className="h-11 px-6 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-sm font-semibold cursor-pointer"
                        >
                            {loading ? <Loading /> : 'Thêm mã giảm giá'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

export default AddVoucher;
