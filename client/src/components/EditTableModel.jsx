import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { IoClose } from 'react-icons/io5';
import Axios from '@/utils/Axios.js';
import SummaryApi from '@/common/SummaryApi.js';
import AxiosToastError from '@/utils/AxiosToastError.js';
import successAlert from '@/utils/successAlert.js';
import {
    Card,
    CardContent,
    CardFooter,
    CardHeader,
    CardTitle,
} from './ui/card';
import { Button } from './ui/button';
import { Label } from '@radix-ui/react-label';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from './ui/select';
import Divider from './Divider';
import GlareHover from './GlareHover';
import Loading from './Loading';
import { useLanguage } from '@/context/LanguageContext';

const EditTableModel = ({ close, fetchData, data: propsData }) => {
    const { t } = useLanguage();
    const [data, setData] = useState({
        _id: propsData._id,
        tableNumber: propsData.tableNumber || '',
        capacity: propsData.capacity || '',
        status: propsData.status || 'available',
        location: propsData.location || '',
        description: propsData.description || '',
    });

    const [loading, setLoading] = useState(false);

    const handleOnChange = (e) => {
        const { name, value } = e.target;

        setData((prev) => ({
            ...prev,
            [name]: value,
        }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.update_table,
                data: data,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                close();
                fetchData();
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') close();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [close]);

    return createPortal(
        <section
            data-modal="true"
            onClick={(e) => {
                if (e.target === e.currentTarget) close();
            }}
            className="bg-black/60 backdrop-blur-xs z-50 fixed inset-0 overflow-y-auto
                flex items-center justify-center p-4 sm:p-6"
        >
            <div className="relative w-full max-w-lg my-auto">
                <button
                    type="button"
                    onClick={close}
                    title={t('adminTables.modal.closeTooltip')}
                    aria-label={t('adminTables.modal.closeAria')}
                    className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10
                        rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50
                        flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer"
                >
                    <IoClose size={22} />
                </button>

                <Card className="w-full overflow-hidden border-border shadow-2xl rounded-xl bg-card">
                    {/* Header */}
                    <CardHeader className="pt-5 pb-3 border-b border-border/50">
                        <div className="flex items-center justify-between">
                            <CardTitle className="text-lg text-highlight font-bold uppercase tracking-wide">
                                {t('adminTables.modal.editTitle')}
                            </CardTitle>
                        </div>
                    </CardHeader>

                <form onSubmit={handleSubmit}>
                    <CardContent className="py-4 space-y-5 text-sm">
                        {/* Table Number */}
                        <div className="space-y-2">
                            <Label htmlFor="tableNumber">
                                {t('adminTables.modal.tableNumberLabel')} <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="text"
                                id="tableNumber"
                                name="tableNumber"
                                autoFocus
                                value={data.tableNumber}
                                onChange={handleOnChange}
                                className="text-sm h-12"
                                placeholder={t('adminTables.modal.tableNumberPlaceholder')}
                                required
                            />
                        </div>

                        {/* Capacity */}
                        <div className="space-y-2">
                            <Label htmlFor="capacity">
                                {t('adminTables.modal.capacityLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="number"
                                id="capacity"
                                name="capacity"
                                min="1"
                                max="20"
                                value={data.capacity}
                                onChange={handleOnChange}
                                className="text-sm h-12 no-spinner"
                                placeholder={t('adminTables.modal.capacityPlaceholder')}
                                required
                            />
                        </div>

                        {/* Location */}
                        <div className="space-y-2">
                            <Label htmlFor="location">{t('adminTables.modal.locationLabel')}</Label>
                            <Select
                                value={data.location}
                                onValueChange={(value) =>
                                    setData((prev) => ({
                                        ...prev,
                                        location: value,
                                    }))
                                }
                            >
                                <SelectTrigger className="w-full h-12">
                                    <SelectValue placeholder={t('adminTables.modal.locationPlaceholder')} />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Tầng 1">
                                        {t('adminTables.locations.floor1')}
                                    </SelectItem>
                                    <SelectItem value="Tầng 2">
                                        {t('adminTables.locations.floor2')}
                                    </SelectItem>
                                    <SelectItem value="Tầng 3">
                                        {t('adminTables.locations.floor3')}
                                    </SelectItem>
                                    <SelectItem value="Ngoài trời">
                                        {t('adminTables.locations.outdoor')}
                                    </SelectItem>
                                    <SelectItem value="Khu VIP">
                                        {t('adminTables.locations.vipArea')}
                                    </SelectItem>
                                    <SelectItem value="Khu gia đình">
                                        {t('adminTables.locations.familyArea')}
                                    </SelectItem>
                                    <SelectItem value="Gần cửa sổ">
                                        {t('adminTables.locations.windowSeat')}
                                    </SelectItem>
                                    {data.location &&
                                        !['Tầng 1', 'Tầng 2', 'Tầng 3', 'Ngoài trời', 'Khu VIP', 'Khu gia đình', 'Gần cửa sổ'].includes(data.location) && (
                                            <SelectItem value={data.location}>
                                                {data.location === 'Phòng VIP'
                                                    ? t('adminTables.locations.vipRoom')
                                                    : data.location === 'Sân vườn'
                                                    ? t('adminTables.locations.garden')
                                                    : data.location === 'Ban công'
                                                    ? t('adminTables.locations.balcony')
                                                    : data.location}
                                            </SelectItem>
                                        )}
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Status */}
                        <div className="space-y-2">
                            <Label htmlFor="status">
                                {t('adminTables.modal.statusLabel')}{' '}
                                <span className="text-red-500">*</span>
                            </Label>
                            <Select
                                value={data.status}
                                onValueChange={(value) =>
                                    setData((prev) => ({
                                        ...prev,
                                        status: value,
                                    }))
                                }
                            >
                                <SelectTrigger className="w-full h-12">
                                    <SelectValue placeholder={t('adminTables.modal.statusPlaceholder')} />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="available">
                                        {t('adminTables.status.available')}
                                    </SelectItem>
                                    <SelectItem value="occupied">
                                        {t('adminTables.status.occupied')}
                                    </SelectItem>
                                    <SelectItem value="reserved">
                                        {t('adminTables.status.reserved')}
                                    </SelectItem>
                                    <SelectItem value="maintenance">
                                        {t('adminTables.status.maintenance')}
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Description */}
                        <div className="space-y-2">
                            <Label htmlFor="description">{t('adminTables.modal.notesLabel')}</Label>
                            <Textarea
                                id="description"
                                name="description"
                                value={data.description}
                                onChange={handleOnChange}
                                rows={3}
                                className="text-sm"
                                placeholder={t('adminTables.modal.notesPlaceholder')}
                            />
                        </div>

                        <Divider />
                        {/* Actions */}
                        <CardFooter className="px-0 text-sm flex items-center justify-end gap-3">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={close}
                                className="rounded-xl"
                            >
                                {t('adminTables.modal.cancel')}
                            </Button>
                            <Button
                                type="submit"
                                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl"
                            >
                                {loading ? <Loading /> : t('adminTables.modal.editSubmit')}
                            </Button>
                        </CardFooter>
                    </CardContent>
                </form>
            </Card>
            </div>
        </section>,
        document.body
    );
};

export default EditTableModel;
