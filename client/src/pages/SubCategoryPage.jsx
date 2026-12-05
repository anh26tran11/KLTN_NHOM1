import React, { useState, useMemo, useEffect } from 'react';
import { useDispatch } from 'react-redux';
import { setAllCategory, setAllSubCategory } from '../store/productSlice';
import { format } from 'date-fns';
import UploadSubCategoryModel from '../components/UploadSubCategoryModel';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import ViewImage from '../components/ViewImage';
import {
    Search,
    FilterX,
    Tags,
    Plus,
    RefreshCw,
    Edit3,
    Trash2,
    X,
} from 'lucide-react';
import Loading from '../components/Loading';
import ConfirmBox from '../components/ConfirmBox';
import successAlert from '../utils/successAlert';
import EditSubCategoryModel from '@/components/EditSubCategoryModel';
import DynamicTable from '@/components/table/dynamic-table';
import { Card } from '@/components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

const SubCategoryPage = () => {
    const dispatch = useDispatch();
    const [openAddSubCategory, setOpenAddSubCategory] = useState(false);
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);
    const [categories, setCategories] = useState([]);
    const [imageURL, setImageURL] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('all');

    const [openEdit, setOpenEdit] = useState(false);
    const [editData, setEditData] = useState({
        _id: '',
        name: '',
        image: '',
    });

    const [openConfirmBoxDelete, setOpenConfirmBoxDelete] = useState(false);
    const [deleteSubCategory, setDeleteSubCategory] = useState({
        _id: '',
    });

    const fetchCategories = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.get_category,
            });

            if (response.data.success) {
                const categoriesData = response.data.data || [];
                setCategories(categoriesData);
                dispatch(
                    setAllCategory(
                        [...categoriesData].sort((a, b) =>
                            a.name.localeCompare(b.name)
                        )
                    )
                );
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const fetchSubCategory = async () => {
        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_sub_category,
            });

            if (response.data.success) {
                const rawData = response.data.data || [];
                dispatch(
                    setAllSubCategory(
                        [...rawData].sort((a, b) =>
                            a.name.localeCompare(b.name)
                        )
                    )
                );
                const formattedData = rawData.map((item, index) => ({
                    id: index + 1,
                    _id: item._id,
                    name: item.name,
                    date: format(new Date(item.createdAt), 'dd/MM/yyyy HH:mm'),
                    image: item.image || '',
                    category:
                        Array.isArray(item.category) && item.category.length > 0
                            ? item.category
                                  .filter(Boolean)
                                  .map((cat) => cat.name || cat)
                                  .join(', ')
                            : 'Chưa có danh mục',
                    categoryData: item.category,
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
        fetchCategories();
        fetchSubCategory();
    }, []);

    const handleDeleteSubCategory = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_sub_category,
                data: deleteSubCategory,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchSubCategory();
                setOpenConfirmBoxDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const filteredData = useMemo(() => {
        let filtered = data;

        if (searchTerm.trim()) {
            const lowerTerm = searchTerm.trim().toLowerCase();
            filtered = filtered.filter((item) =>
                item.name.toLowerCase().includes(lowerTerm)
            );
        }

        if (selectedCategory !== 'all') {
            filtered = filtered.filter((item) => {
                if (!item.categoryData || !Array.isArray(item.categoryData)) {
                    return false;
                }
                return item.categoryData
                    .filter(Boolean)
                    .some(
                        (cat) =>
                            String(cat._id || cat) === String(selectedCategory)
                    );
            });
        }

        return filtered;
    }, [data, searchTerm, selectedCategory]);

    const hasActiveFilters =
        Boolean(searchTerm.trim()) || selectedCategory !== 'all';

    const columns = [
        { key: 'id', label: 'STT', type: 'number', sortable: true },
        {
            key: 'image',
            label: 'Hình ảnh',
            type: 'string',
            sortable: false,
            format: (value, row) => {
                if (!row) return '—';
                return row.image ? (
                    <img
                        src={row.image}
                        alt={row.name || 'Image'}
                        className="w-12 h-12 object-cover rounded-xl hover:scale-105 transition-transform cursor-pointer border border-border shadow-xs"
                        onClick={() => setImageURL(row.image)}
                    />
                ) : (
                    <span className="text-xs text-muted-foreground">
                        Không có
                    </span>
                );
            },
        },
        {
            key: 'name',
            label: 'Tên loại sản phẩm',
            type: 'string',
            sortable: true,
        },
        {
            key: 'category',
            label: 'Danh mục cha',
            type: 'string',
            sortable: false,
            format: (value, row) => {
                if (
                    !row ||
                    !row.categoryData ||
                    !Array.isArray(row.categoryData) ||
                    row.categoryData.length === 0
                ) {
                    return (
                        <span className="text-muted-foreground text-xs">
                            Chưa gắn danh mục
                        </span>
                    );
                }
                return (
                    <div className="flex flex-wrap gap-1.5">
                        {row.categoryData.filter(Boolean).map((cat, index) => (
                            <span
                                key={cat._id || index}
                                className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold border border-primary/20 whitespace-nowrap"
                            >
                                {cat.name}
                            </span>
                        ))}
                    </div>
                );
            },
        },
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
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                            onClick={(e) => {
                                e.stopPropagation();
                                setOpenEdit(true);
                                setEditData(row);
                            }}
                        >
                            <Edit3 size={13} />
                            Sửa
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            title="Xóa loại sản phẩm"
                            className="h-8 w-8 p-0 rounded-lg border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                            onClick={(e) => {
                                e.stopPropagation();
                                setOpenConfirmBoxDelete(true);
                                setDeleteSubCategory(row);
                            }}
                        >
                            <Trash2 size={14} />
                        </Button>
                    </div>
                ) : null,
        },
    ];

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-border/80 rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-center gap-3.5 min-w-0">
                    <div className="p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <Tags className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
                            Quản lý loại sản phẩm
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                            Phân nhóm chi tiết các loại món ăn, đồ uống trực
                            thuộc từng danh mục thực đơn
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={() => {
                            fetchCategories();
                            fetchSubCategory();
                        }}
                        disabled={loading}
                        className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        Làm mới
                    </Button>
                    <Button
                        onClick={() => setOpenAddSubCategory(true)}
                        className="h-10 px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 flex-1 sm:flex-initial cursor-pointer"
                    >
                        <Plus className="w-4 h-4" />
                        Thêm loại sản phẩm
                    </Button>
                </div>
            </Card>

            {/* Unified Search & Filter Bar (exact h-10 alignment across Input, Select, Button) */}
            <div className="p-3.5 sm:p-4 bg-card rounded-xl border border-border/80 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                        type="text"
                        placeholder="Tìm kiếm theo tên loại sản phẩm..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-10 pr-8 h-10 rounded-xl bg-background text-xs sm:text-sm"
                    />
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                    <Select
                        value={selectedCategory}
                        onValueChange={setSelectedCategory}
                    >
                        <SelectTrigger className="w-full sm:w-56 h-10 rounded-xl bg-background text-xs sm:text-sm">
                            <SelectValue placeholder="Tất cả danh mục" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">Tất cả danh mục</SelectItem>
                            {categories.map((cat) => (
                                <SelectItem key={cat._id} value={cat._id}>
                                    {cat.name}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>

                    <Button
                        type="button"
                        variant="outline"
                        disabled={!hasActiveFilters}
                        onClick={() => {
                            setSearchTerm('');
                            setSelectedCategory('all');
                        }}
                        className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium w-full sm:w-auto cursor-pointer"
                        title="Đặt lại bộ lọc"
                    >
                        <FilterX className="h-4 w-4" />
                        Đặt lại
                    </Button>
                </div>
            </div>

            {/* Table Card */}
            <div className="bg-card rounded-xl border border-border/80 shadow-xs p-4 sm:p-5 overflow-hidden">
                {loading ? (
                    <div className="py-10 flex justify-center">
                        <Loading />
                    </div>
                ) : (
                    <div className="overflow-x-auto w-full min-w-0">
                        <DynamicTable
                            data={filteredData}
                            columns={columns}
                            pageSize={10}
                            sortable={true}
                            searchable={false}
                            filterable={false}
                            groupable={false}
                        />
                    </div>
                )}
            </div>

            {openAddSubCategory && (
                <UploadSubCategoryModel
                    close={() => setOpenAddSubCategory(false)}
                    fetchData={fetchSubCategory}
                />
            )}

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}

            {openEdit && (
                <EditSubCategoryModel
                    close={() => setOpenEdit(false)}
                    fetchData={fetchSubCategory}
                    data={editData}
                />
            )}

            {openConfirmBoxDelete && (
                <ConfirmBox
                    close={() => setOpenConfirmBoxDelete(false)}
                    cancel={() => setOpenConfirmBoxDelete(false)}
                    confirm={handleDeleteSubCategory}
                    title="Xóa loại sản phẩm"
                    message="Bạn có chắc chắn muốn xóa loại sản phẩm này không?"
                    confirmText="Xóa"
                    cancelText="Hủy bỏ"
                />
            )}
        </section>
    );
};

export default SubCategoryPage;
