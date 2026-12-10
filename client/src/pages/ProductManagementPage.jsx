import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import SummaryApi from '../common/SummaryApi';
import Axios from '../utils/Axios';
import AxiosToastError from '../utils/AxiosToastError';
import Loading from '../components/Loading';
import NoData from '../components/NoData';
import { debounce } from 'lodash';
import UploadProductModel from '../components/UploadProductModel';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import ProductManagementCart from '../components/ProductManagementCart';
import { pricewithDiscount } from '../utils/PriceWithDiscount';
import {
    UtensilsCrossed,
    Plus,
    RefreshCw,
    Search,
    SlidersHorizontal,
    FilterX,
    ChevronLeft,
    ChevronRight,
    X,
    ArchiveRestore,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const ProductManagementPage = () => {
    const { t, localize } = useLanguage();
    const [productData, setProductData] = useState([]);
    const [deletedProducts, setDeletedProducts] = useState([]);
    const [activeTotalCount, setActiveTotalCount] = useState(0);
    const [activeTab, setActiveTab] = useState('active');
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(false);
    const [totalPageCount, setTotalPageCount] = useState(1);
    const [search, setSearch] = useState('');
    const [showPriceFilter, setShowPriceFilter] = useState(false);
    const [categories, setCategories] = useState([]);
    const [filters, setFilters] = useState({
        minPrice: '',
        maxPrice: '',
        sortBy: 'newest',
        category: 'all',
    });
    const [openUploadProduct, setOpenUploadProduct] = useState(false);

    const fetchCategories = useCallback(async () => {
        try {
            const response = await Axios({
                ...SummaryApi.get_category,
                method: 'get',
            });
            if (response.data.success) {
                setCategories(response.data.data || []);
            }
        } catch (error) {
            console.error('Error fetching categories:', error);
        }
    }, []);

    const requestIdRef = useRef(0);

    const fetchProduct = useCallback(
        async (
            searchTerm = search,
            filterValues = filters,
            currentPage = page
        ) => {
            const accessToken = localStorage.getItem('accesstoken');
            if (!accessToken) return;

            const currentRequestId = ++requestIdRef.current;

            try {
                setLoading(true);

                const requestData = {
                    page: currentPage,
                    limit: 15,
                    search: searchTerm.trim(),
                    minPrice: filterValues.minPrice
                        ? Number(filterValues.minPrice)
                        : undefined,
                    maxPrice: filterValues.maxPrice
                        ? Number(filterValues.maxPrice)
                        : undefined,
                    sort: filterValues.sortBy,
                    category:
                        filterValues.category !== 'all'
                            ? filterValues.category
                            : undefined,
                };

                Object.keys(requestData).forEach((key) => {
                    if (
                        requestData[key] === undefined ||
                        requestData[key] === ''
                    ) {
                        delete requestData[key];
                    }
                });

                const response = await Axios({
                    ...SummaryApi.get_product,
                    data: requestData,
                });

                if (currentRequestId !== requestIdRef.current) return;

                if (response.data.success) {
                    setTotalPageCount(response.data.totalNoPage || 1);
                    setProductData(response.data.data || []);
                    const isUnfiltered =
                        !searchTerm.trim() &&
                        filterValues.category === 'all' &&
                        !filterValues.minPrice &&
                        !filterValues.maxPrice;
                    if (isUnfiltered) {
                        setActiveTotalCount(
                            response.data.totalCount ??
                                (response.data.data || []).length
                        );
                    }
                }
            } catch (error) {
                if (currentRequestId !== requestIdRef.current) return;
                AxiosToastError(error);
            } finally {
                if (currentRequestId === requestIdRef.current) {
                    setLoading(false);
                }
            }
        },
        [search, filters, page]
    );

    const fetchDeletedProducts = useCallback(async () => {
        const accessToken = localStorage.getItem('accesstoken');
        if (!accessToken) return;

        try {
            const response = await Axios({
                ...SummaryApi.get_deleted_products,
            });
            if (response.data.success) {
                setDeletedProducts(response.data.data || []);
            }
        } catch (error) {
            AxiosToastError(error);
        }
    }, []);

    const refreshAllProducts = useCallback(async () => {
        const isFiltered =
            Boolean(search.trim()) ||
            filters.category !== 'all' ||
            Boolean(filters.minPrice) ||
            Boolean(filters.maxPrice);

        await Promise.all([
            fetchProduct(search, filters, page),
            fetchDeletedProducts(),
            isFiltered
                ? Axios({
                      ...SummaryApi.get_product,
                      data: { page: 1, limit: 1 },
                  })
                      .then((res) => {
                          if (res.data?.success) {
                              setActiveTotalCount(res.data.totalCount ?? 0);
                          }
                      })
                      .catch(() => {})
                : Promise.resolve(),
        ]);
    }, [fetchProduct, fetchDeletedProducts, search, filters, page]);

    const fetchProductRef = useRef(fetchProduct);
    fetchProductRef.current = fetchProduct;

    const debouncedSearch = useRef(
        debounce((searchTerm, filterValues, currentPage) => {
            fetchProductRef.current(searchTerm, filterValues, currentPage);
        }, 450)
    ).current;

    useEffect(() => {
        return () => {
            debouncedSearch.cancel();
        };
    }, [debouncedSearch]);

    const resetFilters = () => {
        debouncedSearch.cancel();
        const defaultFilters = {
            minPrice: '',
            maxPrice: '',
            sortBy: 'newest',
            category: 'all',
        };
        setFilters(defaultFilters);
        setPage(1);
        setSearch('');
        fetchProduct('', defaultFilters, 1);
    };

    const handleOnChange = (e) => {
        const { value } = e.target;
        setSearch(value);
        setPage(1);
        debouncedSearch(value, filters, 1);
    };

    const handleFilterChange = (e) => {
        const { name, value } = e.target;

        if (
            (name === 'minPrice' || name === 'maxPrice') &&
            value !== '' &&
            !/^\d*$/.test(value)
        ) {
            return;
        }

        const newFilters = {
            ...filters,
            [name]: value,
        };

        setFilters(newFilters);
        setPage(1);

        if (name === 'category' || name === 'sortBy') {
            debouncedSearch.cancel();
            fetchProduct(search, newFilters, 1);
        } else {
            debouncedSearch(search, newFilters, 1);
        }
    };

    const handlePageChange = (newPage) => {
        debouncedSearch.cancel();
        setPage(newPage);
        fetchProduct(search, filters, newPage);
    };

    useEffect(() => {
        fetchCategories();
        fetchProduct();
        fetchDeletedProducts();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const filteredDeletedProducts = useMemo(() => {
        let list = [...deletedProducts];
        const term = search.trim().toLowerCase();
        if (term) {
            list = list.filter((p) => {
                const baseName = (p.name || '').toLowerCase();
                const locName = localize(p, 'name').toLowerCase();
                return baseName.includes(term) || locName.includes(term);
            });
        }
        if (filters.category !== 'all') {
            list = list.filter((p) =>
                (p.category || [])
                    .filter(Boolean)
                    .some(
                        (c) => String(c._id || c) === String(filters.category)
                    )
            );
        }
        const getEffectivePrice = (p) =>
            Number(p.discount) > 0
                ? pricewithDiscount(p.price, p.discount)
                : Number(p.price) || 0;
        if (filters.minPrice) {
            const min = Number(filters.minPrice);
            list = list.filter((p) => getEffectivePrice(p) >= min);
        }
        if (filters.maxPrice) {
            const max = Number(filters.maxPrice);
            list = list.filter((p) => getEffectivePrice(p) <= max);
        }
        if (filters.sortBy === 'price_asc') {
            list.sort((a, b) => getEffectivePrice(a) - getEffectivePrice(b));
        } else if (filters.sortBy === 'price_desc') {
            list.sort((a, b) => getEffectivePrice(b) - getEffectivePrice(a));
        } else if (filters.sortBy === 'name_asc') {
            list.sort((a, b) =>
                localize(a, 'name').localeCompare(localize(b, 'name'))
            );
        }
        return list;
    }, [deletedProducts, search, filters, localize]);

    const hasActiveFilters =
        Boolean(search.trim()) ||
        filters.category !== 'all' ||
        filters.sortBy !== 'newest' ||
        Boolean(filters.minPrice) ||
        Boolean(filters.maxPrice);

    return (
        <section className="w-full space-y-3.5 sm:space-y-4 z-10 pb-4 min-w-0">
            {/* Header Card */}
            <Card className="p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5 sm:gap-4 border-border/80 rounded-2xl sm:rounded-xl bg-card shadow-xs w-full min-w-0">
                <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
                    <div className="p-2.5 sm:p-3 bg-primary/10 rounded-xl text-primary flex items-center justify-center shrink-0">
                        <UtensilsCrossed className="w-5 h-5 sm:w-6 sm:h-6" />
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-tight">
                            {t('adminCatalog.product.title')}
                        </h1>
                        <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed">
                            {t('adminCatalog.product.subtitle')}
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 w-full sm:flex sm:items-center sm:w-auto shrink-0">
                    <Button
                        variant="outline"
                        onClick={refreshAllProducts}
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
                        onClick={() => setOpenUploadProduct(true)}
                        className="w-full sm:w-auto h-10 px-2 has-[>svg]:px-2 sm:px-4 sm:has-[>svg]:px-4 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer"
                    >
                        <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                        {t('adminCatalog.product.addButton')}
                    </Button>
                </div>
            </Card>

            {/* Tabs + Unified Filter & Search Bar */}
            <Tabs
                value={activeTab}
                onValueChange={setActiveTab}
                className="w-full space-y-3 sm:space-y-4"
            >
                <div className="p-3.5 sm:p-4 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs space-y-2.5 sm:space-y-3">
                    <TabsList className="w-full sm:w-fit grid grid-cols-2 sm:inline-flex bg-primary/10 sm:bg-muted dark:bg-muted border border-primary/15 sm:border-border/60 dark:border-border/60 rounded-xl p-1">
                        <TabsTrigger
                            value="active"
                            className="w-full sm:w-auto px-2 sm:px-4 text-xs sm:text-sm"
                        >
                            <UtensilsCrossed className="hidden sm:block w-4 h-4" />
                            {t('adminCatalog.product.tabActive', {
                                count: activeTotalCount,
                            })}
                        </TabsTrigger>
                        <TabsTrigger
                            value="deleted"
                            className="w-full sm:w-auto px-2 sm:px-4 text-xs sm:text-sm"
                        >
                            <ArchiveRestore className="hidden sm:block w-4 h-4" />
                            {t('adminCatalog.product.tabDeleted', {
                                count: deletedProducts.length,
                            })}
                        </TabsTrigger>
                    </TabsList>

                    <div className="flex flex-col lg:flex-row items-stretch lg:items-center gap-2.5 sm:gap-3">
                    <div className="relative flex-1 min-w-0">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                        <Input
                            type="text"
                            placeholder={t('adminCatalog.product.searchPlaceholder')}
                            value={search}
                            onChange={handleOnChange}
                            spellCheck={false}
                            className="pl-10 pr-8 h-10 rounded-xl bg-background text-xs sm:text-sm"
                        />
                        {search && (
                            <button
                                type="button"
                                aria-label={t('adminCatalog.common.clearSearch')}
                                onClick={() => {
                                    debouncedSearch.cancel();
                                    setSearch('');
                                    setPage(1);
                                    fetchProduct('', filters, 1);
                                }}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    <div className="grid grid-cols-2 sm:flex sm:flex-nowrap items-center gap-2 sm:gap-2.5">
                        <Select
                            value={filters.category}
                            onValueChange={(value) =>
                                handleFilterChange({
                                    target: { name: 'category', value },
                                })
                            }
                        >
                            <SelectTrigger className="w-full sm:w-48 h-10 px-2.5 sm:px-3 rounded-xl bg-background text-xs sm:text-sm">
                                <SelectValue
                                    placeholder={t(
                                        'adminCatalog.product.allCategories'
                                    )}
                                />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">
                                    {t('adminCatalog.product.allCategories')}
                                </SelectItem>
                                {categories.map((category) => (
                                    <SelectItem
                                        key={category._id}
                                        value={category._id}
                                    >
                                        {localize(category, 'name')}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        <Select
                            value={filters.sortBy}
                            onValueChange={(value) =>
                                handleFilterChange({
                                    target: { name: 'sortBy', value },
                                })
                            }
                        >
                            <SelectTrigger className="w-full sm:w-44 h-10 px-2.5 sm:px-3 rounded-xl bg-background text-xs sm:text-sm">
                                <SelectValue
                                    placeholder={t(
                                        'adminCatalog.product.sortPlaceholder'
                                    )}
                                />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="newest">
                                    {t('adminCatalog.product.sortNewest')}
                                </SelectItem>
                                <SelectItem value="price_asc">
                                    {t('adminCatalog.product.sortPriceAsc')}
                                </SelectItem>
                                <SelectItem value="price_desc">
                                    {t('adminCatalog.product.sortPriceDesc')}
                                </SelectItem>
                                <SelectItem value="name_asc">
                                    {t('adminCatalog.product.sortNameAsc')}
                                </SelectItem>
                            </SelectContent>
                        </Select>

                        <Button
                            type="button"
                            variant={showPriceFilter ? 'default' : 'outline'}
                            onClick={() => setShowPriceFilter((prev) => !prev)}
                            className="h-10 px-3 has-[>svg]:px-2.5 sm:px-3.5 sm:has-[>svg]:px-3.5 gap-1.5 sm:gap-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer shrink-0 w-full sm:w-auto justify-center"
                        >
                            <SlidersHorizontal className="h-4 w-4 shrink-0" />
                            {t('adminCatalog.product.priceRange')}
                        </Button>

                        <Button
                            type="button"
                            variant="outline"
                            disabled={!hasActiveFilters}
                            onClick={resetFilters}
                            className={`h-10 px-3 has-[>svg]:px-2.5 sm:px-3.5 sm:has-[>svg]:px-3.5 gap-1.5 sm:gap-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer shrink-0 w-full sm:w-auto justify-center ${
                                hasActiveFilters ? '' : 'sm:hidden'
                            }`}
                        >
                            <FilterX className="h-4 w-4 shrink-0" />
                            {t('adminCatalog.common.reset')}
                        </Button>
                    </div>
                </div>

                {showPriceFilter && (
                    <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-2.5 text-xs sm:text-sm">
                        <span className="font-semibold text-muted-foreground">
                            {t('adminCatalog.product.priceFilterLabel')}
                        </span>
                        <div className="flex items-center gap-2 w-full sm:w-auto">
                            <Input
                                type="text"
                                inputMode="numeric"
                                name="minPrice"
                                value={filters.minPrice}
                                onChange={handleFilterChange}
                                placeholder={t(
                                    'adminCatalog.product.minPricePlaceholder'
                                )}
                                className="flex-1 sm:flex-initial sm:w-36 h-9 rounded-xl bg-background text-xs sm:text-sm"
                            />
                            <span className="text-muted-foreground shrink-0">
                                —
                            </span>
                            <Input
                                type="text"
                                inputMode="numeric"
                                name="maxPrice"
                                value={filters.maxPrice}
                                onChange={handleFilterChange}
                                placeholder={t(
                                    'adminCatalog.product.maxPricePlaceholder'
                                )}
                                className="flex-1 sm:flex-initial sm:w-36 h-9 rounded-xl bg-background text-xs sm:text-sm"
                            />
                        </div>
                    </div>
                )}
            </div>
            </Tabs>

            {activeTab === 'deleted' ? (
                !filteredDeletedProducts[0] ? (
                    <NoData
                        message={
                            hasActiveFilters
                                ? t('adminCatalog.product.emptySearchDeleted')
                                : t('adminCatalog.product.emptyDeleted')
                        }
                    />
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-4">
                        {filteredDeletedProducts.map((product, index) => (
                            <ProductManagementCart
                                key={product._id || index}
                                data={product}
                                fetchProduct={refreshAllProducts}
                                isDeleted={true}
                            />
                        ))}
                    </div>
                )
            ) : loading ? (
                <div className="flex justify-center items-center py-12">
                    <Loading />
                </div>
            ) : !productData[0] ? (
                <NoData message={t('adminCatalog.product.emptyList')} />
            ) : (
                <div className="space-y-4">
                    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-4">
                        {productData.map((product, index) => (
                            <ProductManagementCart
                                key={product._id || index}
                                data={product}
                                fetchProduct={refreshAllProducts}
                            />
                        ))}
                    </div>

                    {totalPageCount > 1 && (
                        <div className="flex items-center justify-between px-3 sm:px-4 py-2.5 sm:py-3 bg-card rounded-2xl sm:rounded-xl border border-border/80 shadow-xs">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    page > 1 && handlePageChange(page - 1)
                                }
                                disabled={page === 1}
                                className="h-9 px-2.5 has-[>svg]:px-2.5 sm:px-3 sm:has-[>svg]:px-3 flex items-center gap-1.5 rounded-xl cursor-pointer"
                            >
                                <ChevronLeft size={16} />
                                <span>{t('adminCatalog.common.prev')}</span>
                            </Button>

                            <div className="text-xs sm:text-sm font-medium text-muted-foreground">
                                {t('adminCatalog.common.pageOf', {
                                    page,
                                    total: totalPageCount,
                                })}
                            </div>

                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                    page < totalPageCount &&
                                    handlePageChange(page + 1)
                                }
                                disabled={page === totalPageCount}
                                className="h-9 px-2.5 has-[>svg]:px-2.5 sm:px-3 sm:has-[>svg]:px-3 flex items-center gap-1.5 rounded-xl cursor-pointer"
                            >
                                <span>{t('adminCatalog.common.next')}</span>
                                <ChevronRight size={16} />
                            </Button>
                        </div>
                    )}
                </div>
            )}

            {openUploadProduct && (
                <UploadProductModel
                    fetchData={refreshAllProducts}
                    close={() => setOpenUploadProduct(false)}
                />
            )}
        </section>
    );
};

export default ProductManagementPage;
