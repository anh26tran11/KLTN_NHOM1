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

const EditTableModel = ({ close, fetchData, data: propsData }) => {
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
                    title="Đóng (Esc)"
                    aria-label="Đóng"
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
                                Chỉnh sửa bàn
                            </CardTitle>
                        </div>
                    </CardHeader>

                <form onSubmit={handleSubmit}>
                    <CardContent className="py-4 space-y-5 text-sm">
                        {/* Table Number */}
                        <div className="space-y-2">
                            <Label htmlFor="tableNumber">
                                Số bàn <span className="text-red-500">*</span>
                            </Label>
                            <Input
                                type="text"
                                id="tableNumber"
                                name="tableNumber"
                                autoFocus
                                value={data.tableNumber}
                                onChange={handleOnChange}
                                className="text-sm h-12"
                                placeholder="Ví dụ: T01, VIP-01"
                                required
                            />
                        </div>

                        {/* Capacity */}
                        <div className="space-y-2">
                            <Label htmlFor="capacity">
                                Sức chứa (số người){' '}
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
                                placeholder="Nhập số người (1-20)"
                                required
                            />
                        </div>

                        {/* Location */}
                        <div className="space-y-2">
                            <Label htmlFor="location">Vị trí</Label>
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
                                    <SelectValue placeholder="Chọn vị trí" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Tầng 1">
                                        Tầng 1
                                    </SelectItem>
                                    <SelectItem value="Tầng 2">
                                        Tầng 2
                                    </SelectItem>
                                    <SelectItem value="Tầng 3">
                                        Tầng 3
                                    </SelectItem>
                                    <SelectItem value="Ngoài trời">
                                        Ngoài trời
                                    </SelectItem>
                                    <SelectItem value="Khu VIP">
                                        Khu VIP
                                    </SelectItem>
                                    <SelectItem value="Khu gia đình">
                                        Khu gia đình
                                    </SelectItem>
                                    <SelectItem value="Gần cửa sổ">
                                        Gần cửa sổ
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Status */}
                        <div className="space-y-2">
                            <Label htmlFor="status">
                                Trạng thái{' '}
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
                                    <SelectValue placeholder="Chọn trạng thái" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="available">
                                        Trống
                                    </SelectItem>
                                    <SelectItem value="occupied">
                                        Đang sử dụng
                                    </SelectItem>
                                    <SelectItem value="reserved">
                                        Đã đặt
                                    </SelectItem>
                                    <SelectItem value="maintenance">
                                        Bảo trì
                                    </SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Description */}
                        <div className="space-y-2">
                            <Label htmlFor="description">Ghi chú</Label>
                            <Textarea
                                id="description"
                                name="description"
                                value={data.description}
                                onChange={handleOnChange}
                                rows={3}
                                className="text-sm"
                                placeholder="Nhập ghi chú (nếu có)"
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
                                Hủy
                            </Button>
                            <Button
                                type="submit"
                                className="bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl"
                            >
                                {loading ? <Loading /> : 'Cập Nhật'}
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
