import React, { useState, useEffect, useMemo } from 'react';
import { useDispatch } from 'react-redux';
import { setAllCategory } from '../store/productSlice';
import UploadCategoryModel from '../components/UploadCategoryModel';
import SummaryApi from '../common/SummaryApi';
import Loading from './../components/Loading';
import NoData from '../components/NoData';
import Axios from '../utils/Axios';
import EditCategory from '../components/EditCategoryModel';
import ConfirmBox from '../components/ConfirmBox';
import AxiosToastError from '../utils/AxiosToastError';
import successAlert from '../utils/successAlert';
import ViewImage from '../components/ViewImage';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
    Search,
    RotateCcw,
    Trash2,
    FolderKanban,
    Plus,
    RefreshCw,
    Edit3,
    X,
    ArchiveRestore,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const CategoryPage = () => {
    const { t, localize } = useLanguage();
    const dispatch = useDispatch();
    const [openUploadCaregory, setOpenUploadCaregory] = useState(false);
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState([]);
    const [deletedData, setDeletedData] = useState([]);
    const [activeTab, setActiveTab] = useState('active');
    const [searchTerm, setSearchTerm] = useState('');
    const [openEdit, setOpenEdit] = useState(false);
    const [editData, setEditData] = useState({
        name: '',
        image: '',
    });

    const [openConfirmBoxDelete, setOpenConfirmBoxDelete] = useState(false);
    const [openConfirmBoxHardDelete, setOpenConfirmBoxHardDelete] =
        useState(false);
    const [deleteCategory, setDeleteCategory] = useState({
        _id: '',
    });
    const [imageURL, setImageURL] = useState('');

    const fetchCategory = async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;

        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_category,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                const categoryList = responseData.data || [];
                setData(categoryList);
                dispatch(
                    setAllCategory(
                        [...categoryList].sort((a, b) =>
                            a.name.localeCompare(b.name)
                        )
                    )
                );
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    const fetchDeletedCategories = async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;

        try {
            const response = await Axios({
                ...SummaryApi.get_deleted_categories,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                setDeletedData(responseData.data || []);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleRefresh = () => {
        fetchCategory();
        fetchDeletedCategories();
    };

    useEffect(() => {
        fetchCategory();
        fetchDeletedCategories();
    }, []);

    const handleSoftDelete = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.delete_category,
                data: deleteCategory,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchCategory();
                fetchDeletedCategories();
                setOpenConfirmBoxDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleRestore = async (category) => {
        try {
            const response = await Axios({
                ...SummaryApi.restore_category,
                data: { _id: category._id },
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchCategory();
                fetchDeletedCategories();
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const handleHardDelete = async () => {
        try {
            const response = await Axios({
                ...SummaryApi.hard_delete_category,
                data: deleteCategory,
            });

            const { data: responseData } = response;

            if (responseData.success) {
                successAlert(responseData.message);
                fetchDeletedCategories();
                setOpenConfirmBoxHardDelete(false);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const filteredData = useMemo(() => {
        const dataToFilter = activeTab === 'active' ? data : deletedData;
        if (!searchTerm.trim()) return dataToFilter;

        const lowerTerm = searchTerm.trim().toLowerCase();
        return dataToFilter.filter((cat) => {
            const baseName = (cat.name || '').toLowerCase();
            const locName = localize(cat, 'name').toLowerCase();
            return baseName.includes(lowerTerm) || locName.includes(lowerTerm);
        });
    }, [data, deletedData, searchTerm, activeTab, localize]);

    const renderCategoryCard = (category, index, isDeleted = false) => {
        const displayName = localize(category, 'name');
        return (
        <Card
            key={category._id || index}
            className="group rounded-2xl border border-border/80 bg-card hover:border-primary/50 shadow-xs hover:shadow-md transition-all duration-300 overflow-hidden relative flex flex-col p-0 gap-0"
        >
            <div className="relative w-full aspect-[4/3] sm:aspect-auto sm:h-44 overflow-hidden bg-muted/30">
                <img
                    src={category.image}
                    alt={displayName}
                    className="w-full h-full object-cover transition-transform duration-500 cursor-pointer group-hover:scale-105"
                    onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = '/placeholder-category.jpg';
                    }}
                    onClick={() => setImageURL(category.image)}
                />
            </div>

            <CardContent className="p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 sm:gap-3 flex-1">
                <h3
                    title={displayName}
                    className="text-center font-semibold text-foreground text-[13px] sm:text-base leading-snug line-clamp-2 min-h-[2.25rem] sm:min-h-[2.5rem] flex items-center justify-center"
                >
                    {displayName}
                </h3>

                <div
                    className={`grid w-full gap-1.5 sm:gap-2 pt-2 border-t border-border/60 ${
                        isDeleted
                            ? 'grid-cols-1 sm:grid-cols-2'
                            : 'grid-cols-2'
                    }`}
                >
                    {!isDeleted ? (
                        <>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenEdit(true);
                                    setEditData(category);
                                }}
                                className="w-full h-8 sm:h-9 px-1.5 has-[>svg]:px-1.5 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-full sm:rounded-xl text-xs font-medium border-border/80 hover:bg-muted cursor-pointer"
                            >
                                <Edit3 className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                                <span>{t('adminCatalog.common.edit')}</span>
                            </Button>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenConfirmBoxDelete(true);
                                    setDeleteCategory(category);
                                }}
                                className="w-full h-8 sm:h-9 px-1.5 has-[>svg]:px-1.5 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-full sm:rounded-xl text-xs font-medium border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                                <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                                <span>{t('adminCatalog.common.delete')}</span>
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleRestore(category);
                                }}
                                className="w-full h-8 sm:h-9 px-2 has-[>svg]:px-2 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-full sm:rounded-xl text-xs font-medium border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
                                title={t('adminCatalog.common.restore')}
                            >
                                <RotateCcw className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                                <span>{t('adminCatalog.common.restore')}</span>
                            </Button>
                            <Button
                                size="sm"
                                variant="destructive"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenConfirmBoxHardDelete(true);
                                    setDeleteCategory(category);
                                }}
                                className="w-full h-8 sm:h-9 px-2 has-[>svg]:px-2 sm:px-2.5 sm:has-[>svg]:px-2.5 gap-1 sm:gap-1.5 rounded-full sm:rounded-xl text-xs font-medium shadow-xs cursor-pointer"
                                title={t('adminCatalog.common.hardDeleteTitle')}
                            >
                                <Trash2 className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                                <span>{t('adminCatalog.common.hardDelete')}</span>
                            </Button>
                        </>
                    )}
                </div>
            </CardContent>
        </Card>
        );
    };

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="p-2.5 sm:p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <FolderKanban className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                            {t('adminCatalog.category.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                            {t('adminCatalog.category.subtitle')}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 w-full sm:flex sm:items-center sm:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={handleRefresh}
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
                        onClick={() => setOpenUploadCaregory(true)}
                        className="w-full sm:w-auto h-10 px-2 has-[>svg]:px-2 sm:px-4 sm:has-[>svg]:px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                        {t('adminCatalog.category.addButton')}
                    </Button>
                </div>
            </Card>

            {/* Tabs + Search Toolbar */}
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full space-y-3 sm:space-y-4"
            >
                <div className="sm:p-4 sm:bg-card sm:rounded-xl sm:border sm:border-border/80 sm:shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                    <TabsList className="w-full sm:w-fit grid grid-cols-2 sm:inline-flex bg-primary/10 sm:bg-muted dark:bg-muted border border-primary/15 sm:border-border/60 dark:border-border/60 rounded-xl p-1">
                        <TabsTrigger
                            value="active"
                            className="w-full sm:w-auto px-2 sm:px-4 text-xs sm:text-sm"
                        >
                            <FolderKanban className="hidden sm:block w-4 h-4" />
                            {t('adminCatalog.category.tabActive', {
                                count: data.length,
                            })}
                        </TabsTrigger>
                        <TabsTrigger
                            value="deleted"
                            className="w-full sm:w-auto px-2 sm:px-4 text-xs sm:text-sm"
                        >
                            <ArchiveRestore className="hidden sm:block w-4 h-4" />
                            {t('adminCatalog.category.tabDeleted', {
                                count: deletedData.length,
                            })}
                        </TabsTrigger>
                    </TabsList>

                    <div className="relative w-full sm:w-72 md:w-80">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder={t('adminCatalog.category.searchPlaceholder')}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="pl-10 pr-8 h-10 rounded-xl bg-card sm:bg-background border-border/80 text-xs sm:text-sm shadow-xs sm:shadow-none"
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
                </div>

                <TabsContent value="active" className="mt-0">
                    {loading ? (
                        <div className="py-12 flex justify-center">
                            <Loading />
                        </div>
                    ) : !filteredData[0] ? (
                        <NoData
                            message={
                                searchTerm.trim()
                                    ? t('adminCatalog.category.emptySearchActive')
                                    : t('adminCatalog.category.emptyActive')
                            }
                        />
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4">
                            {filteredData.map((category, index) =>
                                renderCategoryCard(category, index, false)
                            )}
                        </div>
                    )}
                </TabsContent>

                <TabsContent value="deleted" className="mt-0">
                    {!filteredData[0] ? (
                        <NoData
                            message={
                                searchTerm.trim()
                                    ? t('adminCatalog.category.emptySearchDeleted')
                                    : t('adminCatalog.category.emptyDeleted')
                            }
                        />
                    ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4">
                            {filteredData.map((category, index) =>
                                renderCategoryCard(category, index, true)
                            )}
                        </div>
                    )}
                </TabsContent>
            </Tabs>

            {openUploadCaregory && (
                <UploadCategoryModel
                    fetchData={fetchCategory}
                    close={() => setOpenUploadCaregory(false)}
                />
            )}

            {openEdit && (
                <EditCategory
                    fetchData={fetchCategory}
                    data={editData}
                    close={() => setOpenEdit(false)}
                />
            )}

            {openConfirmBoxDelete && (
                <ConfirmBox
                    confirm={handleSoftDelete}
                    cancel={() => setOpenConfirmBoxDelete(false)}
                    close={() => setOpenConfirmBoxDelete(false)}
                    title={t('adminCatalog.category.softDeleteTitle')}
                    message={t('adminCatalog.category.softDeleteMessage')}
                    confirmText={t('adminCatalog.category.softDeleteConfirm')}
                    cancelText={t('adminCatalog.common.cancelAction')}
                />
            )}

            {openConfirmBoxHardDelete && (
                <ConfirmBox
                    confirm={handleHardDelete}
                    cancel={() => setOpenConfirmBoxHardDelete(false)}
                    close={() => setOpenConfirmBoxHardDelete(false)}
                    title={t('adminCatalog.category.hardDeleteTitle')}
                    message={t('adminCatalog.category.hardDeleteMessage')}
                    confirmText={t('adminCatalog.category.hardDeleteConfirm')}
                    cancelText={t('adminCatalog.common.cancelAction')}
                />
            )}

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}
        </section>
    );
};

export default CategoryPage;
