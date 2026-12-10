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
    RotateCcw,
    ArchiveRestore,
} from 'lucide-react';
import Loading from '../components/Loading';
import NoData from '../components/NoData';
import ConfirmBox from '../components/ConfirmBox';
import successAlert from '../utils/successAlert';
import EditSubCategoryModel from '@/components/EditSubCategoryModel';
import DynamicTable from '@/components/table/dynamic-table';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';

const formatSubCategoryRows = (rawData = []) =>
    rawData.map((item, index) => {
        const dateObj = item.createdAt ? new Date(item.createdAt) : null;
        return {
            id: index + 1,
            _id: item._id,
            name: item.name,
            i18n: item.i18n,
            date:
                dateObj && !Number.isNaN(dateObj.getTime())
                    ? format(dateObj, 'dd/MM/yyyy HH:mm')
                    : '',
            image: item.image || '',
            category:
                Array.isArray(item.category) && item.category.length > 0
                    ? item.category
                          .filter(Boolean)
                          .map((cat) =>
                              typeof cat === 'object' ? cat.name || '' : cat
                          )
                          .join(', ')
                    : '',
            categoryData: item.category,
        };
    });

const SubCategoryPage = () => {
    const { t, localize } = useLanguage();
    const dispatch = useDispatch();
    const [openAddSubCategory, setOpenAddSubCategory] = useState(false);
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);
    const [deletedData, setDeletedData] = useState([]);
    const [activeTab, setActiveTab] = useState('active');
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
    const [openConfirmBoxHardDelete, setOpenConfirmBoxHardDelete] =
        useState(false);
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
                setData(formatSubCategoryRows(rawData));
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const fetchDeletedSubCategories = async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;

        try {
            const response = await Axios({
                ...SummaryApi.get_deleted_sub_categories,
            });
            if (response.data.success) {
                setDeletedData(formatSubCategoryRows(response.data.data || []));
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    useEffect(() => {
        fetchCategories();
        fetchSubCategory();
        fetchDeletedSubCategories();
    }, []);

    const handleDeleteSubCategory = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_sub_category,
                data: { _id: deleteSubCategory._id },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchSubCategory();
                fetchDeletedSubCategories();
                setOpenConfirmBoxDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleRestoreSubCategory = async (subCategory) => {
        try {
            const response = await Axios({
                ...SummaryApi.restore_sub_category,
                data: { _id: subCategory._id },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchSubCategory();
                fetchDeletedSubCategories();
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleHardDeleteSubCategory = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.hard_delete_sub_category,
                data: { _id: deleteSubCategory._id },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchDeletedSubCategories();
                setOpenConfirmBoxHardDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const filteredData = useMemo(() => {
        let filtered = activeTab === 'active' ? data : deletedData;

        if (searchTerm.trim()) {
            const lowerTerm = searchTerm.trim().toLowerCase();
            filtered = filtered.filter((item) => {
                const baseName = (item.name || '').toLowerCase();
                const locName = localize(item, 'name').toLowerCase();
                return (
                    baseName.includes(lowerTerm) || locName.includes(lowerTerm)
                );
            });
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
    }, [data, deletedData, activeTab, searchTerm, selectedCategory, localize]);

    const hasActiveFilters =
        Boolean(searchTerm.trim()) || selectedCategory !== 'all';

    const columns = [
        {
            key: 'id',
            label: t('adminCatalog.common.index'),
            type: 'number',
            sortable: true,
        },
        {
            key: 'image',
            label: t('adminCatalog.common.image'),
            type: 'string',
            sortable: false,
            format: (value, row) => {
                if (!row) return '—';
                return row.image ? (
                    <img
                        src={row.image}
                        alt={
                            localize(row, 'name') ||
                            t('adminCatalog.common.image')
                        }
                        className="w-12 h-12 object-cover rounded-xl hover:scale-105 transition-transform cursor-pointer border border-border shadow-xs"
                        onClick={() => setImageURL(row.image)}
                    />
                ) : (
                    <span className="text-xs text-muted-foreground">
                        {t('adminCatalog.common.none')}
                    </span>
                );
            },
        },
        {
            key: 'name',
            label: t('adminCatalog.subCategory.colName'),
            type: 'string',
            sortable: true,
            format: (value, row) => (row ? localize(row, 'name') : value),
        },
        {
            key: 'category',
            label: t('adminCatalog.subCategory.colParentCategory'),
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
                            {t('adminCatalog.subCategory.noParentCategory')}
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
                                {typeof cat === 'object'
                                    ? localize(cat, 'name')
                                    : cat}
                            </span>
                        ))}
                    </div>
                );
            },
        },
        {
            key: 'date',
            label: t('adminCatalog.common.createdAt'),
            type: 'string',
            sortable: true,
        },
        {
            key: 'action',
            label: t('adminCatalog.common.actions'),
            type: 'string',
            sortable: false,
            format: (value, row) => {
                if (!row) return null;
                if (activeTab === 'deleted') {
                    return (
                        <div className="flex items-center gap-2">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-8 px-2.5 rounded-lg text-xs font-medium border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleRestoreSubCategory(row);
                                }}
                                title={t('adminCatalog.common.restore')}
                            >
                                <RotateCcw size={13} />
                                {t('adminCatalog.common.restore')}
                            </Button>
                            <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                className="h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 shadow-xs cursor-pointer whitespace-nowrap"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenConfirmBoxHardDelete(true);
                                    setDeleteSubCategory(row);
                                }}
                                title={t('adminCatalog.common.hardDeleteTitle')}
                            >
                                <Trash2 size={13} />
                                {t('adminCatalog.common.hardDelete')}
                            </Button>
                        </div>
                    );
                }
                return (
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
                            {t('adminCatalog.common.edit')}
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            aria-label={t('adminCatalog.subCategory.deleteTitle')}
                            title={t('adminCatalog.subCategory.deleteTitle')}
                            className="h-8 w-8 p-0 has-[>svg]:px-0 rounded-lg border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center cursor-pointer"
                            onClick={(e) => {
                                e.stopPropagation();
                                setOpenConfirmBoxDelete(true);
                                setDeleteSubCategory(row);
                            }}
                        >
                            <Trash2 size={14} />
                        </Button>
                    </div>
                );
            },
        },
    ];

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="p-2.5 sm:p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <Tags className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                            {t('adminCatalog.subCategory.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                            {t('adminCatalog.subCategory.subtitle')}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 w-full sm:flex sm:items-center sm:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={() => {
                            fetchCategories();
                            fetchSubCategory();
                            fetchDeletedSubCategories();
                        }}
                        disabled={loading}
                        className="w-full sm:w-auto h-10 px-3 has-[>svg]:px-2.5 sm:px-3.5 sm:has-[>svg]:px-3.5 rounded-xl text-xs sm:text-sm font-medium border-border/80 flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer"
                    >
                        <RefreshCw
                            className={`w-3.5 h-3.5 shrink-0 ${
                                loading ? 'animate-spin text-primary' : ''
                            }`}
                        />
                        {t('adminCatalog.common.refresh')}
                    </Button>
                    <Button
                        onClick={() => setOpenAddSubCategory(true)}
                        className="w-full sm:w-auto h-10 px-2 has-[>svg]:px-2 sm:px-4 sm:has-[>svg]:px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                        {t('adminCatalog.subCategory.addButton')}
                    </Button>
                </div>
            </Card>

            {/* Tabs + Search & Filter Bar */}
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full space-y-3 sm:space-y-4"
            >
                <div className="p-3.5 sm:p-4 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs space-y-3">
                    <TabsList className="w-full sm:w-fit grid grid-cols-2 sm:inline-flex bg-primary/10 sm:bg-muted dark:bg-muted border border-primary/15 sm:border-border/60 dark:border-border/60 rounded-xl p-1">
                        <TabsTrigger
                            value="active"
                            className="w-full sm:w-auto px-2 sm:px-4 text-xs sm:text-sm"
                        >
                            <Tags className="hidden sm:block w-4 h-4" />
                            {t('adminCatalog.subCategory.tabActive', {
                                count: data.length,
                            })}
                        </TabsTrigger>
                        <TabsTrigger
                            value="deleted"
                            className="w-full sm:w-auto px-2 sm:px-4 text-xs sm:text-sm"
                        >
                            <ArchiveRestore className="hidden sm:block w-4 h-4" />
                            {t('adminCatalog.subCategory.tabDeleted', {
                                count: deletedData.length,
                            })}
                        </TabsTrigger>
                    </TabsList>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                        <div className="relative flex-1 min-w-0">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                            <Input
                                type="text"
                                placeholder={t('adminCatalog.subCategory.searchPlaceholder')}
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-10 pr-8 h-10 rounded-xl bg-background text-xs sm:text-sm"
                            />
                            {searchTerm && (
                                <button
                                    type="button"
                                    aria-label={t('adminCatalog.common.clearSearch')}
                                    onClick={() => setSearchTerm('')}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>

                        <div className="flex flex-col sm:flex-row sm:flex-nowrap items-stretch sm:items-center gap-2.5">
                            <Select
                                value={selectedCategory}
                                onValueChange={setSelectedCategory}
                            >
                                <SelectTrigger className="w-full sm:w-56 h-10 rounded-xl bg-background text-xs sm:text-sm">
                                    <SelectValue
                                        placeholder={t(
                                            'adminCatalog.subCategory.allParentCategories'
                                        )}
                                    />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">
                                        {t('adminCatalog.subCategory.allParentCategories')}
                                    </SelectItem>
                                    {categories.map((cat) => (
                                        <SelectItem key={cat._id} value={cat._id}>
                                            {localize(cat, 'name')}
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
                                className={`h-10 px-3.5 has-[>svg]:px-3.5 rounded-xl text-xs sm:text-sm font-medium w-full sm:w-auto cursor-pointer ${
                                    hasActiveFilters ? '' : 'hidden sm:inline-flex'
                                }`}
                                title={t('adminCatalog.common.resetFilters')}
                            >
                                <FilterX className="h-4 w-4" />
                                {t('adminCatalog.common.reset')}
                            </Button>
                        </div>
                    </div>
                </div>
            </Tabs>

            {/* Mobile Card List */}
            <div className="md:hidden">
                {loading ? (
                    <Card className="p-8 flex justify-center border-border/80 rounded-2xl bg-card shadow-xs">
                        <Loading />
                    </Card>
                ) : !filteredData[0] ? (
                    <NoData
                        message={
                            activeTab === 'deleted'
                                ? hasActiveFilters
                                    ? t('adminCatalog.subCategory.emptySearchDeleted')
                                    : t('adminCatalog.subCategory.emptyDeleted')
                                : hasActiveFilters
                                ? t('adminCatalog.subCategory.emptySearch')
                                : t('adminCatalog.subCategory.emptyList')
                        }
                    />
                ) : (
                    <div className="space-y-2.5">
                        {filteredData.map((item) => {
                            const parentCategories = Array.isArray(
                                item.categoryData
                            )
                                ? item.categoryData.filter(Boolean)
                                : [];
                            const itemDisplayName = localize(item, 'name');

                            return (
                                <Card
                                    key={item._id || item.id}
                                    className="p-3 rounded-2xl border border-border/80 bg-card shadow-xs flex flex-row items-center gap-3"
                                >
                                    {item.image ? (
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setImageURL(item.image)
                                            }
                                            aria-label={t(
                                                'adminCatalog.subCategory.viewImageAria',
                                                { name: itemDisplayName }
                                            )}
                                            className="w-14 h-14 rounded-xl overflow-hidden border border-border/60 bg-muted/40 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <img
                                                src={item.image}
                                                alt={itemDisplayName}
                                                className="w-full h-full object-cover"
                                            />
                                        </button>
                                    ) : (
                                        <div className="w-14 h-14 rounded-xl border border-border/60 bg-muted/40 shrink-0 flex items-center justify-center text-muted-foreground">
                                            <Tags className="w-5 h-5 opacity-60" />
                                        </div>
                                    )}

                                    <div className="min-w-0 flex-1 space-y-1">
                                        <h3
                                            title={itemDisplayName}
                                            className="font-semibold text-sm text-foreground leading-snug line-clamp-1"
                                        >
                                            {itemDisplayName}
                                        </h3>

                                        {parentCategories.length > 0 ? (
                                            <div className="flex flex-wrap gap-1">
                                                {parentCategories.map(
                                                    (cat, idx) => (
                                                        <span
                                                            key={cat._id || idx}
                                                            className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-[11px] font-semibold max-w-full truncate"
                                                        >
                                                            {typeof cat ===
                                                            'object'
                                                                ? localize(
                                                                      cat,
                                                                      'name'
                                                                  )
                                                                : cat}
                                                        </span>
                                                    )
                                                )}
                                            </div>
                                        ) : (
                                            <p className="text-[11px] text-muted-foreground">
                                                {t(
                                                    'adminCatalog.subCategory.noParentCategory'
                                                )}
                                            </p>
                                        )}

                                        <p className="text-xs text-muted-foreground">
                                            {item.date
                                                ? item.date.split(' ')[0]
                                                : ''}
                                        </p>
                                    </div>

                                    <div className="shrink-0 flex flex-col gap-1.5">
                                        {activeTab === 'deleted' ? (
                                            <>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    aria-label={t(
                                                        'adminCatalog.subCategory.restoreAria',
                                                        { name: itemDisplayName }
                                                    )}
                                                    title={t('adminCatalog.common.restore')}
                                                    onClick={() =>
                                                        handleRestoreSubCategory(item)
                                                    }
                                                    className="w-9 h-9 p-0 has-[>svg]:px-0 rounded-xl border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                                                >
                                                    <RotateCcw className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="destructive"
                                                    aria-label={t(
                                                        'adminCatalog.subCategory.hardDeleteAria',
                                                        { name: itemDisplayName }
                                                    )}
                                                    title={t('adminCatalog.common.hardDeleteTitle')}
                                                    onClick={() => {
                                                        setOpenConfirmBoxHardDelete(true);
                                                        setDeleteSubCategory(item);
                                                    }}
                                                    className="w-9 h-9 p-0 has-[>svg]:px-0 rounded-xl shadow-xs cursor-pointer"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </>
                                        ) : (
                                            <>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    aria-label={t(
                                                        'adminCatalog.subCategory.editAria',
                                                        { name: itemDisplayName }
                                                    )}
                                                    title={t(
                                                        'adminCatalog.subCategory.editTitle'
                                                    )}
                                                    onClick={() => {
                                                        setOpenEdit(true);
                                                        setEditData(item);
                                                    }}
                                                    className="w-9 h-9 p-0 has-[>svg]:px-0 rounded-xl border-border/80 text-foreground hover:bg-muted cursor-pointer"
                                                >
                                                    <Edit3 className="w-4 h-4" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    aria-label={t(
                                                        'adminCatalog.subCategory.deleteAria',
                                                        { name: itemDisplayName }
                                                    )}
                                                    title={t(
                                                        'adminCatalog.subCategory.deleteTitle'
                                                    )}
                                                    onClick={() => {
                                                        setOpenConfirmBoxDelete(true);
                                                        setDeleteSubCategory(item);
                                                    }}
                                                    className="w-9 h-9 p-0 has-[>svg]:px-0 rounded-xl border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Desktop Table Card */}
            <div className="hidden md:block bg-card rounded-xl border border-border/80 shadow-xs p-4 sm:p-5 overflow-hidden">
                {loading && activeTab === 'active' ? (
                    <div className="py-10 flex justify-center">
                        <Loading />
                    </div>
                ) : !filteredData[0] ? (
                    <NoData
                        message={
                            activeTab === 'deleted'
                                ? hasActiveFilters
                                    ? t('adminCatalog.subCategory.emptySearchDeleted')
                                    : t('adminCatalog.subCategory.emptyDeleted')
                                : hasActiveFilters
                                ? t('adminCatalog.subCategory.emptySearch')
                                : t('adminCatalog.subCategory.emptyList')
                        }
                    />
                ) : (
                    <div className="overflow-x-auto w-full min-w-0">
                        <DynamicTable
                            key={activeTab}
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
                    title={t('adminCatalog.subCategory.deleteConfirmTitle')}
                    message={t('adminCatalog.subCategory.deleteConfirmMessage')}
                    confirmText={t('adminCatalog.subCategory.softDeleteConfirm')}
                    cancelText={t('adminCatalog.common.cancelAction')}
                />
            )}

            {openConfirmBoxHardDelete && (
                <ConfirmBox
                    close={() => setOpenConfirmBoxHardDelete(false)}
                    cancel={() => setOpenConfirmBoxHardDelete(false)}
                    confirm={handleHardDeleteSubCategory}
                    title={t('adminCatalog.subCategory.hardDeleteTitle')}
                    message={t('adminCatalog.subCategory.hardDeleteMessage')}
                    confirmText={t('adminCatalog.subCategory.hardDeleteConfirm')}
                    cancelText={t('adminCatalog.common.cancelAction')}
                />
            )}
        </section>
    );
};

export default SubCategoryPage;
