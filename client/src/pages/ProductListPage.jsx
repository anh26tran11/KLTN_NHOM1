import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { valideURLConvert } from '../utils/valideURLConvert';
import Axios from '../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from '../utils/AxiosToastError';
import CardLoading from '../components/CardLoading';
import ProductCard from '@/components/product/product-card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    ArrowUp,
    ChevronDown,
    ChevronRight,
    SlidersHorizontal,
    RotateCcw,
    LayoutGrid,
    UtensilsCrossed,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

// In-memory cache for instant category and filter switching (0ms delay)
const isValidObjectId = (id) =>
    typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id);
const clientProductCache = new Map();
const getCacheKey = (catId, subCatId, sort, min, max, targetPage = 1) =>
    `${catId || ''}_${subCatId || ''}_${sort || 'newest'}_${min || ''}_${
        max || ''
    }_p${targetPage}`;

const ProductListPage = () => {
    const { t, localize } = useLanguage();
    const tRef = useRef(t);
    tRef.current = t;
    const [data, setData] = useState([]);
    const [page, setPage] = useState(1);
    const [loadingMore, setLoadingMore] = useState(false);
    const [totalCount, setTotalCount] = useState(0);
    const [hasMore, setHasMore] = useState(true);
    const [showScrollToTop, setShowScrollToTop] = useState(false);
    const [sortBy, setSortBy] = useState('newest');
    const [priceRange, setPriceRange] = useState({ min: '', max: '' });
    const [debouncedPriceRange, setDebouncedPriceRange] = useState({
        min: '',
        max: '',
    });
    const [showFilters, setShowFilters] = useState(false);
    const [loading, setLoading] = useState(false);

    const observer = useRef();
    const params = useParams();
    const navigate = useNavigate();
    const AllCategory = useSelector((state) => state.product.allCategory);
    const AllSubCategory = useSelector((state) => state.product.allSubCategory);
    const [displayCategory, setDisplayCategory] = useState([]);
    const [expandedCategories, setExpandedCategories] = useState({});
    const [showSidebar, setShowSidebar] = useState(false);

    const categoryParts = params?.category?.split('-');
    const categoryId = categoryParts?.slice(-1)[0];
    const categoryInfo = AllCategory.find((cat) => cat._id === categoryId);
    const categoryName = categoryInfo ? localize(categoryInfo, 'name') : '';
    const categoryRawName = categoryInfo ? categoryInfo.name : '';

    const subCategoryParts = params?.subCategory?.split('-');
    const subCategoryId = subCategoryParts?.slice(-1)[0];
    const hasSubCategory = Boolean(
        subCategoryId && isValidObjectId(subCategoryId)
    );
    const subCategoryInfo = useMemo(
        () =>
            hasSubCategory
                ? AllSubCategory.find((sub) => sub._id === subCategoryId)
                : null,
        [AllSubCategory, hasSubCategory, subCategoryId]
    );
    const subCategoryName = subCategoryInfo ? localize(subCategoryInfo, 'name') : '';

    // Danh sách Danh mục phụ thuộc Danh mục chính đang xem để hiển thị thanh chọn nhanh ở bên trên
    const activeCategorySubCategories = useMemo(() => {
        if (!categoryId) return [];
        return AllSubCategory.filter(
            (subCat) =>
                Array.isArray(subCat.category) &&
                subCat.category.some(
                    (cat) => cat && String(cat._id || cat) === String(categoryId)
                )
        );
    }, [AllSubCategory, categoryId]);

    // Tự động chuyển hướng đến danh mục đầu tiên nếu categoryId không hợp lệ (ví dụ: /products)
    useEffect(() => {
        if (!isValidObjectId(categoryId)) {
            if (AllCategory && AllCategory.length > 0) {
                const firstCat = AllCategory[0];
                navigate(`/${valideURLConvert(firstCat.name)}-${firstCat._id}`, {
                    replace: true,
                });
            }
        }
    }, [categoryId, AllCategory, navigate]);

    const lastProductRef = useCallback(
        (node) => {
            if (loading || loadingMore) return;
            if (observer.current) observer.current.disconnect();
            observer.current = new IntersectionObserver((entries) => {
                if (entries[0].isIntersecting && hasMore) {
                    setPage((prevPage) => prevPage + 1);
                }
            });
            if (node) observer.current.observe(node);
        },
        [loading, loadingMore, hasMore]
    );

    const handlePriceChange = (e) => {
        const { name, value } = e.target;
        if (value === '' || /^\d*$/.test(value)) {
            setPriceRange((prev) => ({
                ...prev,
                [name]: value,
            }));
        }
    };

    const validatePriceRange = useCallback(() => {
        const min = priceRange.min ? parseInt(priceRange.min, 10) : null;
        const max = priceRange.max ? parseInt(priceRange.max, 10) : null;
        if (min !== null && max !== null && min > max) {
            return false;
        }
        return true;
    }, [priceRange.min, priceRange.max]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (priceRange.min && priceRange.max && !validatePriceRange()) {
                AxiosToastError({
                    message: t('product.minGtMaxErr'),
                });
                return;
            }
            setDebouncedPriceRange(priceRange);
        }, 350);

        return () => clearTimeout(timer);
    }, [priceRange.min, priceRange.max, validatePriceRange]);

    const fetchProductData = useCallback(
        async (targetPage = 1, showFullLoading = false) => {
            if (!categoryId || !isValidObjectId(categoryId)) return;

            if (showFullLoading) {
                setLoading(true);
            } else if (targetPage > 1) {
                setLoadingMore(true);
            }

            try {
                let response;

                if (hasSubCategory) {
                    const requestData = {
                        categoryId,
                        subCategoryId,
                        page: targetPage,
                        limit: 12,
                        sort: sortBy,
                    };

                    const minPrice = debouncedPriceRange.min?.trim();
                    const maxPrice = debouncedPriceRange.max?.trim();
                    if (minPrice) requestData.minPrice = parseInt(minPrice, 10);
                    if (maxPrice) requestData.maxPrice = parseInt(maxPrice, 10);

                    response = await Axios({
                        ...SummaryApi.get_product_by_category_and_sub_category,
                        data: requestData,
                    });
                } else {
                    const requestData = {
                        id: [categoryId],
                        page: targetPage,
                        limit: 12,
                        sort: sortBy,
                    };

                    const minPrice = debouncedPriceRange.min?.trim();
                    const maxPrice = debouncedPriceRange.max?.trim();
                    if (minPrice) requestData.minPrice = parseInt(minPrice, 10);
                    if (maxPrice) requestData.maxPrice = parseInt(maxPrice, 10);

                    response = await Axios({
                        ...SummaryApi.get_product_by_category,
                        data: requestData,
                    });
                }

                const { data: responseData } = response;

                if (responseData?.success) {
                    const incomingData = responseData.data || [];
                    const count =
                        responseData.totalCount ?? incomingData.length ?? 0;
                    const more = incomingData.length === 12;

                    if (targetPage === 1) {
                        setData(incomingData);
                        setTotalCount(count);
                        setHasMore(more);

                        const cacheKey = getCacheKey(
                            categoryId,
                            hasSubCategory ? subCategoryId : '',
                            sortBy,
                            debouncedPriceRange.min,
                            debouncedPriceRange.max,
                            1
                        );
                        clientProductCache.set(cacheKey, {
                            data: incomingData,
                            totalCount: count,
                            hasMore: more,
                        });
                    } else {
                        setData((prev) => [...prev, ...incomingData]);
                        setTotalCount(count);
                        setHasMore(more);
                    }
                } else {
                    const errorMessage = responseData?.message?.trim();
                    if (errorMessage) {
                        AxiosToastError({ message: errorMessage });
                    }
                }
            } catch (error) {
                const errorMessage =
                    error.response?.data?.message?.trim() ||
                    error.message?.trim();
                if (errorMessage) {
                    AxiosToastError({
                        message:
                            errorMessage || tRef.current('common.errorGeneric'),
                    });
                }
            } finally {
                setLoading(false);
                setLoadingMore(false);
            }
        },
        [
            categoryId,
            hasSubCategory,
            subCategoryId,
            sortBy,
            debouncedPriceRange.min,
            debouncedPriceRange.max,
        ]
    );

    useEffect(() => {
        setPage(1);
        if (!categoryId || !isValidObjectId(categoryId)) return;

        const cacheKey = getCacheKey(
            categoryId,
            hasSubCategory ? subCategoryId : '',
            sortBy,
            debouncedPriceRange.min,
            debouncedPriceRange.max,
            1
        );

        const cached = clientProductCache.get(cacheKey);
        if (cached) {
            setData(cached.data);
            setTotalCount(cached.totalCount);
            setHasMore(cached.hasMore);
            setLoading(false);
            fetchProductData(1, false);
        } else {
            setData([]);
            setLoading(true);
            setHasMore(true);
            fetchProductData(1, true);
        }
    }, [
        categoryId,
        hasSubCategory,
        subCategoryId,
        sortBy,
        debouncedPriceRange.min,
        debouncedPriceRange.max,
        fetchProductData,
    ]);

    useEffect(() => {
        if (page > 1) {
            fetchProductData(page, false);
        }
    }, [page, fetchProductData]);

    const prefetchCategory = useCallback(async (catId) => {
        if (!catId) return;
        const key = getCacheKey(catId, '', 'newest', '', '', 1);
        if (clientProductCache.has(key)) return;

        try {
            const response = await Axios({
                ...SummaryApi.get_product_by_category,
                data: { id: [catId] },
            });
            if (response.data?.success) {
                const incomingData = response.data.data || [];
                clientProductCache.set(key, {
                    data: incomingData,
                    totalCount: incomingData.length,
                    hasMore: false,
                });
            }
        } catch {
            // Ignore prefetch error
        }
    }, []);

    const prefetchSubCategory = useCallback(async (catId, subCatId) => {
        if (!catId || !subCatId) return;
        const key = getCacheKey(catId, subCatId, 'newest', '', '', 1);
        if (clientProductCache.has(key)) return;

        try {
            const response = await Axios({
                ...SummaryApi.get_product_by_category_and_sub_category,
                data: {
                    categoryId: catId,
                    subCategoryId: subCatId,
                    page: 1,
                    limit: 12,
                    sort: 'newest',
                },
            });
            if (response.data?.success) {
                const incomingData = response.data.data || [];
                clientProductCache.set(key, {
                    data: incomingData,
                    totalCount:
                        response.data.totalCount ?? incomingData.length,
                    hasMore: incomingData.length === 12,
                });
            }
        } catch {
            // Ignore prefetch error
        }
    }, []);

    useEffect(() => {
        if (displayCategory && displayCategory.length > 0) {
            const timer = setTimeout(() => {
                displayCategory.forEach((cat) => {
                    if (cat._id !== categoryId) {
                        prefetchCategory(cat._id);
                    }
                });
            }, 300);
            return () => clearTimeout(timer);
        }
    }, [displayCategory, categoryId, prefetchCategory]);

    useEffect(() => {
        const handleScroll = () => {
            setShowScrollToTop(window.pageYOffset > 300);
        };
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    useEffect(() => {
        setDisplayCategory(AllCategory);
    }, [AllCategory]);

    useEffect(() => {
        if (categoryId) {
            setExpandedCategories((prev) => ({
                ...prev,
                [categoryId]: true,
            }));
        }
    }, [categoryId]);

    const handleImageError = (e) => {
        e.target.onerror = null;
        e.target.src = '/placeholder-category.jpg';
    };

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const toggleCategory = (catId) => {
        setExpandedCategories((prev) => ({
            ...prev,
            [catId]: !prev[catId],
        }));
    };

    // Tiêu đề chính phía trên ưu tiên hiển thị theo Danh mục phụ nếu khách đang chọn Danh mục phụ
    const activeHeadingTitle = subCategoryName || categoryName || t('header.menu');
    const hasPriceFilter = Boolean(priceRange.min || priceRange.max);

    return (
        <section className="min-h-screen py-5 sm:py-6">
            <div className="container w-full mx-auto px-3 sm:px-6 lg:px-8">
                <div className="flex flex-col lg:flex-row gap-5">
                    {/* Mobile Category Toggle Button */}
                    <button
                        type="button"
                        onClick={() => setShowSidebar(!showSidebar)}
                        className="lg:hidden flex items-center justify-between w-full px-4 py-3 bg-card border border-border/80 rounded-xl shadow-xs text-foreground font-semibold text-sm cursor-pointer"
                    >
                        <span className="flex items-center gap-2 text-primary font-semibold">
                            <UtensilsCrossed className="w-4 h-4" />
                            <span>
                                {t('product.categoryPrefix')} {subCategoryName || categoryName}
                            </span>
                        </span>
                        <ChevronDown
                            className={`w-4 h-4 transition-transform text-muted-foreground ${
                                showSidebar ? 'rotate-180' : ''
                            }`}
                        />
                    </button>

                    {/* Left Sidebar: Main Categories & SubCategories */}
                    <div
                        className={`${
                            showSidebar ? 'block' : 'hidden'
                        } lg:block w-full lg:w-64 xl:w-72 shrink-0`}
                    >
                        <div className="bg-card border border-border/80 rounded-xl shadow-xs lg:sticky lg:top-24 p-3">
                            <h3 className="font-bold text-sm sm:text-base text-primary hidden lg:flex items-center gap-2 px-3 py-2 border-b border-border/60 mb-2">
                                <UtensilsCrossed className="w-4 h-4 shrink-0" />
                                <span>{t('product.menuCategories')}</span>
                            </h3>
                            <div className="space-y-1 max-h-[calc(100vh-200px)] overflow-y-auto p-0.5 custom-scrollbar">
                                {displayCategory.map((s) => {
                                    const link = `/${valideURLConvert(
                                        s.name
                                    )}-${s._id}`;

                                    const categorySubCategories =
                                        AllSubCategory.filter(
                                            (subCat) =>
                                                Array.isArray(
                                                    subCat.category
                                                ) &&
                                                subCat.category.some(
                                                    (cat) =>
                                                        cat &&
                                                        String(
                                                            cat._id || cat
                                                        ) === String(s._id)
                                                )
                                        );

                                    const hasSubs =
                                        categorySubCategories.length > 0;
                                    const isExpanded =
                                        expandedCategories[s._id];
                                    const isCurrentCat = categoryId === s._id;
                                    const isExactCatSelected =
                                        isCurrentCat && !hasSubCategory;

                                    return (
                                        <div key={s._id} className="space-y-1">
                                            <div
                                                className={`flex items-center rounded-xl transition-all ${
                                                    isExactCatSelected
                                                        ? 'bg-primary text-primary-foreground shadow-xs'
                                                        : isCurrentCat
                                                          ? 'bg-primary/10 text-primary border border-primary/25'
                                                          : 'hover:bg-muted text-foreground'
                                                }`}
                                            >
                                                <Link
                                                    to={link}
                                                    onMouseEnter={() =>
                                                        prefetchCategory(s._id)
                                                    }
                                                    onClick={() =>
                                                        setShowSidebar(false)
                                                    }
                                                    className="flex items-center gap-2.5 p-2 flex-1 min-w-0"
                                                >
                                                    <img
                                                        src={
                                                            s.image ||
                                                            '/placeholder-category.jpg'
                                                        }
                                                        alt={localize(s, 'name')}
                                                        onError={
                                                            handleImageError
                                                        }
                                                        className="w-8 h-8 lg:w-9 lg:h-9 object-cover rounded-lg border border-border/70 shrink-0"
                                                    />
                                                    <span className="text-xs sm:text-sm font-semibold truncate">
                                                        {localize(s, 'name')}
                                                    </span>
                                                </Link>

                                                {hasSubs && (
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            toggleCategory(
                                                                s._id
                                                            )
                                                        }
                                                        className={`p-2.5 mr-0.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                                                            isExactCatSelected
                                                                ? 'text-primary-foreground/90 hover:bg-white/15'
                                                                : 'text-muted-foreground hover:text-foreground hover:bg-muted/70'
                                                        }`}
                                                        aria-label={
                                                            isExpanded
                                                                ? t('common.collapse')
                                                                : t('common.expand')
                                                        }
                                                    >
                                                        <ChevronDown
                                                            className={`w-4 h-4 transition-transform duration-200 ${
                                                                isExpanded
                                                                    ? 'rotate-180'
                                                                    : ''
                                                            }`}
                                                        />
                                                    </button>
                                                )}
                                            </div>

                                            {hasSubs && isExpanded && (
                                                <div className="ml-4 pl-2.5 border-l border-border/70 space-y-1 py-0.5">
                                                    {categorySubCategories.map(
                                                        (subCat) => {
                                                            const subLink = `/${valideURLConvert(
                                                                s.name
                                                            )}-${
                                                                s._id
                                                            }/${valideURLConvert(
                                                                subCat.name
                                                            )}-${subCat._id}`;
                                                            const isSubActive =
                                                                subCategoryId ===
                                                                subCat._id;
                                                            return (
                                                                <Link
                                                                    key={
                                                                        subCat._id
                                                                    }
                                                                    to={subLink}
                                                                    onMouseEnter={() =>
                                                                        prefetchSubCategory(
                                                                            s._id,
                                                                            subCat._id
                                                                        )
                                                                    }
                                                                    onClick={() =>
                                                                        setShowSidebar(
                                                                            false
                                                                        )
                                                                    }
                                                                    className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg transition-all ${
                                                                        isSubActive
                                                                            ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                                                                            : 'hover:bg-muted text-muted-foreground hover:text-foreground font-medium'
                                                                    }`}
                                                                >
                                                                    <img
                                                                        src={
                                                                            subCat.image ||
                                                                            '/placeholder-category.jpg'
                                                                        }
                                                                        alt={localize(
                                                                            subCat,
                                                                            'name'
                                                                        )}
                                                                        onError={
                                                                            handleImageError
                                                                        }
                                                                        className="w-6 h-6 object-cover rounded-md border border-border/60 shrink-0"
                                                                    />
                                                                    <span className="text-xs truncate">
                                                                        {localize(subCat, 'name')}
                                                                    </span>
                                                                </Link>
                                                            );
                                                        }
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Right Main Product Panel */}
                    <div className="flex-1 min-w-0 bg-card border border-border/80 shadow-xs rounded-xl overflow-hidden flex flex-col">
                        {/* Top Header: Displays Active SubCategory Name + Horizontal SubCategory Bar */}
                        <div className="px-4 py-4 sm:px-6 bg-card border-b border-border/80 text-foreground space-y-3.5">
                            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                <div className="min-w-0 space-y-0.5">
                                    {subCategoryName && categoryName && (
                                        <div className="flex items-center gap-1 text-xs text-muted-foreground font-medium">
                                            <Link
                                                to={`/${valideURLConvert(
                                                    categoryRawName
                                                )}-${categoryId}`}
                                                className="hover:text-primary transition-colors truncate"
                                            >
                                                {categoryName}
                                            </Link>
                                            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                                            <span className="text-primary font-semibold truncate">
                                                {subCategoryName}
                                            </span>
                                        </div>
                                    )}

                                    <h1 className="flex flex-wrap items-baseline gap-2 text-foreground font-bold text-lg sm:text-xl tracking-tight">
                                        <span className="text-primary">
                                            {activeHeadingTitle}
                                        </span>
                                        <span className="text-xs sm:text-sm text-muted-foreground font-normal">
                                            ({totalCount} {t('common.dishes')})
                                        </span>
                                    </h1>
                                </div>

                                {/* Filter & Sort Controls */}
                                <div className="flex items-center gap-2.5 w-full sm:w-auto shrink-0">
                                    <Button
                                        type="button"
                                        variant={
                                            showFilters || hasPriceFilter
                                                ? 'default'
                                                : 'outline'
                                        }
                                        onClick={() =>
                                            setShowFilters(!showFilters)
                                        }
                                        className="h-10 px-3.5 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 cursor-pointer"
                                    >
                                        <SlidersHorizontal className="w-4 h-4" />
                                        <span>{t('product.priceFilter')}</span>
                                    </Button>

                                    <Select
                                        value={sortBy}
                                        onValueChange={(val) => setSortBy(val)}
                                    >
                                        <SelectTrigger className="w-full sm:w-44 h-10 rounded-xl bg-background text-xs sm:text-sm font-medium">
                                            <SelectValue placeholder={t('search.sort')} />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="newest">
                                                {t('search.sortNewest')}
                                            </SelectItem>
                                            <SelectItem value="popular">
                                                {t('search.sortPopular')}
                                            </SelectItem>
                                            <SelectItem value="price_asc">
                                                {t('search.sortPriceAsc')}
                                            </SelectItem>
                                            <SelectItem value="price_desc">
                                                {t('search.sortPriceDesc')}
                                            </SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Horizontal SubCategory Quick-Filter Tabs at the Top */}
                            {activeCategorySubCategories.length > 0 &&
                                categoryInfo && (
                                    <div className="pt-3 border-t border-border/60 flex items-center gap-2 overflow-x-auto scrollbar-hide pb-0.5">
                                        <Link
                                            to={`/${valideURLConvert(
                                                categoryInfo.name
                                            )}-${categoryId}`}
                                            onMouseEnter={() =>
                                                prefetchCategory(categoryId)
                                            }
                                            className={`shrink-0 h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 border transition-all whitespace-nowrap ${
                                                !hasSubCategory
                                                    ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                                    : 'bg-background hover:bg-muted text-muted-foreground hover:text-foreground border-border/80'
                                            }`}
                                        >
                                            <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                                            <span>
                                                {t('product.allInCategory', {
                                                    name: localize(categoryInfo, 'name'),
                                                })}
                                            </span>
                                        </Link>

                                        {activeCategorySubCategories.map(
                                            (subCat) => {
                                                const subLink = `/${valideURLConvert(
                                                    categoryInfo.name
                                                )}-${categoryId}/${valideURLConvert(
                                                    subCat.name
                                                )}-${subCat._id}`;
                                                const isSubActive =
                                                    subCategoryId ===
                                                    subCat._id;

                                                return (
                                                    <Link
                                                        key={subCat._id}
                                                        to={subLink}
                                                        onMouseEnter={() =>
                                                            prefetchSubCategory(
                                                                categoryId,
                                                                subCat._id
                                                            )
                                                        }
                                                        className={`shrink-0 h-9 px-3.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 border transition-all whitespace-nowrap ${
                                                            isSubActive
                                                                ? 'bg-primary text-primary-foreground border-primary shadow-xs'
                                                                : 'bg-background hover:bg-muted text-foreground/85 hover:text-foreground border-border/80'
                                                        }`}
                                                    >
                                                        <img
                                                            src={
                                                                subCat.image ||
                                                                '/placeholder-category.jpg'
                                                            }
                                                            alt={localize(subCat, 'name')}
                                                            onError={
                                                                handleImageError
                                                            }
                                                            className="w-5 h-5 rounded-md object-cover border border-border/50 shrink-0"
                                                        />
                                                        <span>
                                                            {localize(subCat, 'name')}
                                                        </span>
                                                    </Link>
                                                );
                                            }
                                        )}
                                    </div>
                                )}

                            {/* Collapsible Price Range Filter */}
                            {showFilters && (
                                <div className="p-3.5 sm:p-4 rounded-xl border border-border/80 bg-background/60 space-y-3">
                                    <div className="flex justify-between items-center text-foreground">
                                        <h4 className="font-semibold text-xs sm:text-sm">
                                            {t('product.filterByPrice')}
                                        </h4>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={() => {
                                                setPriceRange({
                                                    min: '',
                                                    max: '',
                                                });
                                                setSortBy('newest');
                                            }}
                                            className="h-8 px-3 rounded-lg text-xs font-medium cursor-pointer"
                                        >
                                            <RotateCcw className="w-3.5 h-3.5" />
                                            {t('common.reset')}
                                        </Button>
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm">
                                        <div className="space-y-1">
                                            <label className="block text-xs text-muted-foreground font-medium">
                                                {t('product.minPrice')}
                                            </label>
                                            <Input
                                                type="number"
                                                name="min"
                                                value={priceRange.min}
                                                onChange={handlePriceChange}
                                                placeholder={t('product.minPlaceholder')}
                                                className="h-10 w-full rounded-xl bg-background text-xs sm:text-sm"
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="block text-xs text-muted-foreground font-medium">
                                                {t('product.maxPrice')}
                                            </label>
                                            <Input
                                                type="number"
                                                name="max"
                                                value={priceRange.max}
                                                onChange={handlePriceChange}
                                                placeholder={t('product.maxPlaceholder')}
                                                className="h-10 w-full rounded-xl bg-background text-xs sm:text-sm"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Product Grid */}
                        {loading ? (
                            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4 p-4 sm:p-6">
                                {Array(8)
                                    .fill(null)
                                    .map((_, index) => (
                                        <div key={index} className="w-full">
                                            <CardLoading />
                                        </div>
                                    ))}
                            </div>
                        ) : data.length === 0 ? (
                            <div className="py-16 px-4 text-center flex-1 flex flex-col items-center justify-center gap-2">
                                <div className="w-12 h-12 rounded-xl bg-muted/60 text-muted-foreground flex items-center justify-center mb-1">
                                    <UtensilsCrossed className="w-6 h-6" />
                                </div>
                                <h3 className="text-sm sm:text-base font-bold text-foreground">
                                    {t('product.emptyCategory')}
                                </h3>
                                <p className="text-xs sm:text-sm text-muted-foreground max-w-sm">
                                    {activeHeadingTitle}
                                </p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4 p-4 sm:p-6">
                                {data.map((product, index) => (
                                    <div
                                        key={product._id}
                                        ref={
                                            index === data.length - 1
                                                ? lastProductRef
                                                : null
                                        }
                                        className="w-full"
                                    >
                                        <ProductCard data={product} />
                                    </div>
                                ))}
                            </div>
                        )}

                        {loadingMore && (
                            <div className="flex justify-center p-6">
                                <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent"></div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {showScrollToTop && (
                <button
                    type="button"
                    onClick={scrollToTop}
                    className="fixed bottom-24 sm:bottom-28 right-4 sm:right-8 transition-transform hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-primary bg-primary text-primary-foreground shadow-lg rounded-full p-3 sm:p-3.5 z-50 flex items-center justify-center cursor-pointer"
                    aria-label={t('search.scrollTop')}
                >
                    <ArrowUp className="w-4 h-4" />
                </button>
            )}
        </section>
    );
};

export default React.memo(ProductListPage);
