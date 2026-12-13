import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import Axios from './../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import { getSocket } from '../utils/socket';
import CardLoading from './../components/CardLoading';
import { debounce } from 'lodash';
import InfiniteScroll from 'react-infinite-scroll-component';
import { FaArrowUp, FaFilter } from 'react-icons/fa6';
import AxiosToastError from '../utils/AxiosToastError';
import NoData from '../components/NoData';
import Search from '@/components/Search';
import ProductCard from '@/components/product/product-card';
import LiquidEther from '@/components/LiquidEther';
import GlareHover from '@/components/GlareHover';
import { Button } from '@/components/ui/button';
import { RiResetLeftFill } from 'react-icons/ri';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useLanguage } from '../context/LanguageContext';

const SearchPage = () => {
    const { t, localize, language } = useLanguage();
    const [data, setData] = useState([]);
    const [loading, setLoading] = useState(false);
    const [page, setPage] = useState(1);
    const [totalPage, setTotalPage] = useState(1);
    const [totalCount, setTotalCount] = useState(0);
    const [searchQuery, setSearchQuery] = useState('');
    const [initialProducts, setInitialProducts] = useState([]);
    const [loadingInitial, setLoadingInitial] = useState(true);
    const [initialPage, setInitialPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [showFilters, setShowFilters] = useState(false);
    const [filters, setFilters] = useState({
        minPrice: '',
        maxPrice: '',
        sortBy: 'newest',
        category: 'all',
        subCategory: 'all',
    });
    const [categories, setCategories] = useState([]);
    const allSubCategory = useSelector((state) => state.product.allSubCategory) || [];
    const [showScrollToTop, setShowScrollToTop] = useState(false);

    const isInvalidPriceRange = Boolean(
        filters.minPrice &&
            filters.maxPrice &&
            Number(filters.minPrice) > Number(filters.maxPrice)
    );

    const filteredSubCategories = useMemo(() => {
        if (filters.category === 'all') return allSubCategory;
        return allSubCategory.filter((sub) =>
            Array.isArray(sub.category)
                ? sub.category.some(
                      (c) => String(c?._id || c) === String(filters.category)
                  )
                : String(sub.category?._id || sub.category || '') ===
                  String(filters.category)
        );
    }, [allSubCategory, filters.category]);

    const params = useLocation();
    const navigate = useNavigate();
    const requestIdRef = useRef(0);

    // Handle filter changes
    const handleFilterChange = (e) => {
        const { name, value } = e.target;
        // Only allow numbers or empty string for price inputs
        if (
            (name === 'minPrice' || name === 'maxPrice') &&
            value !== '' &&
            !/^\d*$/.test(value)
        ) {
            return;
        }
        setFilters((prev) => ({
            ...prev,
            [name]: value,
            ...(name === 'category' ? { subCategory: 'all' } : {}),
        }));
    };

    // Fetch initial products with filters
    const fetchInitialProducts = useCallback(async () => {
        if (isInvalidPriceRange) {
            setLoadingInitial(false);
            return;
        }
        try {
            if (initialPage === 1) {
                setLoadingInitial(true);
            }

            const requestData = {
                page: initialPage,
                limit: 12,
                ...(filters.minPrice && {
                    minPrice: parseInt(filters.minPrice),
                }),
                ...(filters.maxPrice && {
                    maxPrice: parseInt(filters.maxPrice),
                }),
                sort: filters.sortBy,
                category:
                    filters.category !== 'all' ? filters.category : undefined,
                subCategory:
                    filters.subCategory !== 'all' ? filters.subCategory : undefined,
            };

            const response = await Axios({
                ...SummaryApi.get_initial_products,
                data: requestData,
            });

            if (response.data.success) {
                setInitialProducts((prev) =>
                    initialPage === 1
                        ? response.data.data
                        : [...prev, ...response.data.data]
                );
                setHasMore(response.data.data.length === 12);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoadingInitial(false);
        }
    }, [initialPage, filters, isInvalidPriceRange]);

    // Fetch categories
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
            AxiosToastError(error);
        }
    }, []);

    // Update search function to include filters and ignore stale responses
    const executeSearch = useCallback(
        async (query, pageNum = 1, isLoadMore = false) => {
            const trimmed = String(query || '').trim();
            if (!trimmed || isInvalidPriceRange) {
                if (!trimmed) {
                    setData([]);
                    setTotalCount(0);
                    setTotalPage(1);
                    setHasMore(false);
                }
                setLoading(false);
                return;
            }

            const currentRequestId = ++requestIdRef.current;

            try {
                setLoading(true);
                const requestData = {
                    page: pageNum,
                    limit: 12,
                    search: trimmed,
                    lang: language,
                    ...(filters.minPrice && {
                        minPrice: parseInt(filters.minPrice),
                    }),
                    ...(filters.maxPrice && {
                        maxPrice: parseInt(filters.maxPrice),
                    }),
                    sort: filters.sortBy,
                    ...(filters.category &&
                        filters.category !== 'all' && {
                            category: filters.category,
                        }),
                    ...(filters.subCategory &&
                        filters.subCategory !== 'all' && {
                            subCategory: filters.subCategory,
                        }),
                };

                const response = await Axios({
                    ...SummaryApi.search_product,
                    data: requestData,
                });

                if (currentRequestId !== requestIdRef.current) return;

                if (response.data.success) {
                    const rows = response.data.data || [];
                    const totalPages = response.data.totalNoPage || 0;
                    setData((prevData) =>
                        isLoadMore ? [...prevData, ...rows] : rows
                    );
                    setTotalPage(totalPages || 1);
                    setTotalCount(response.data.totalCount || 0);
                    setHasMore(pageNum < totalPages);
                }
            } catch (error) {
                if (currentRequestId !== requestIdRef.current) return;
                if (!isLoadMore) {
                    setData([]);
                    setTotalCount(0);
                    setTotalPage(1);
                    setHasMore(false);
                }
                AxiosToastError(error);
            } finally {
                if (currentRequestId === requestIdRef.current) {
                    setLoading(false);
                }
            }
        },
        [filters, language, isInvalidPriceRange]
    );

    const executeSearchRef = useRef(executeSearch);
    executeSearchRef.current = executeSearch;

    const searchProduct = useRef(
        debounce((query, pageNum = 1, isLoadMore = false) => {
            executeSearchRef.current(query, pageNum, isLoadMore);
        }, 300)
    ).current;

    useEffect(() => {
        return () => {
            searchProduct.cancel();
        };
    }, [searchProduct]);

    const trimmedSearchQuery = searchQuery.trim();

    // Reset all filters and search query
    const resetFilters = () => {
        searchProduct.cancel();
        requestIdRef.current += 1;
        setFilters({
            minPrice: '',
            maxPrice: '',
            sortBy: 'newest',
            category: 'all',
            subCategory: 'all',
        });
        setSearchQuery('');
        setData([]);
        setTotalCount(0);
        setPage(1);
        setInitialPage(1);
        setInitialProducts([]);
        if (params.search) {
            navigate('/search', { replace: true });
        }
    };

    // Reset initial product pagination when filters change
    useEffect(() => {
        setInitialPage(1);
    }, [filters]);

    // Fetch initial products when component mounts or when initialPage/filters change
    useEffect(() => {
        const fetchData = async () => {
            if (!trimmedSearchQuery) {
                await fetchInitialProducts();
            }
        };
        fetchData();
    }, [initialPage, filters, trimmedSearchQuery, fetchInitialProducts]);

    // Fetch categories
    useEffect(() => {
        fetchCategories();
    }, [fetchCategories]);

    // Refresh product grid in real time when menu stock/status/price changes
    useEffect(() => {
        const socket = getSocket();
        if (!socket) return;
        const handleProductUpdated = () => {
            if (trimmedSearchQuery) {
                executeSearchRef.current(trimmedSearchQuery, 1, false);
            } else {
                fetchInitialProducts();
            }
        };
        socket.on('product:updated', handleProductUpdated);
        return () => socket.off('product:updated', handleProductUpdated);
    }, [trimmedSearchQuery, fetchInitialProducts]);

    // Load more initial products
    const loadMoreInitialProducts = () => {
        if (hasMore && !loadingInitial) {
            setInitialPage((prev) => prev + 1);
        }
    };

    // Load more results
    const loadMore = () => {
        if (page < totalPage && !loading && trimmedSearchQuery) {
            const nextPage = page + 1;
            setPage(nextPage);
            searchProduct.cancel();
            executeSearchRef.current(trimmedSearchQuery, nextPage, true);
        }
    };

    // Handle scroll to load more
    const handleScroll = useCallback(() => {
        if (
            window.innerHeight + document.documentElement.scrollTop + 1 >=
                document.documentElement.scrollHeight - 100 &&
            !loading &&
            page < totalPage &&
            trimmedSearchQuery
        ) {
            loadMore();
        }
    }, [loading, page, totalPage, trimmedSearchQuery]);

    // Add scroll event listener
    useEffect(() => {
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, [handleScroll]);

    // Add filter UI component
    const renderFilterControls = () => (
        <div className="mb-6 bg-card border border-border/80 text-foreground p-5 rounded-2xl mt-3 shadow-xs">
            <div className="flex items-center justify-between mb-4">
                <h2 className="uppercase text-highlight font-display font-bold text-sm sm:text-base">
                    {t('search.filterTitle')}
                </h2>
                <button
                    onClick={resetFilters}
                    className="hover:bg-muted text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-all text-xs font-medium border border-border/80 px-3 py-1.5 rounded-xl shadow-2xs"
                >
                    <RiResetLeftFill />
                    {t('common.reset')}
                </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-4 text-foreground">
                <div className="flex items-center gap-2.5 sm:text-sm text-xs">
                    <Label htmlFor="minPrice">{t('search.priceFrom')}</Label>
                    <Input
                        type="text"
                        name="minPrice"
                        value={filters.minPrice}
                        onChange={handleFilterChange}
                        placeholder={t('search.min')}
                        className="w-24 text-sm border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background"
                    />
                    <span>-</span>
                    <Input
                        type="text"
                        name="maxPrice"
                        value={filters.maxPrice}
                        onChange={handleFilterChange}
                        placeholder={t('search.max')}
                        className="w-24 text-sm border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background"
                    />
                    <span className="text-muted-foreground">{t('storefrontExt.currencyVnd')}</span>
                </div>

                <div className="flex items-center gap-2.5 text-sm">
                    <Label htmlFor="sortBy">{t('search.sort')}</Label>
                    <Select
                        value={filters.sortBy}
                        onValueChange={(value) =>
                            handleFilterChange({
                                target: { name: 'sortBy', value },
                            })
                        }
                    >
                        <SelectTrigger className="w-36 text-sm border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background">
                            <SelectValue placeholder={t('search.sort')} />
                        </SelectTrigger>

                        <SelectContent className="bg-card dark:bg-zinc-900 border border-border rounded-xl shadow-lg cursor-pointer">
                            <SelectItem
                                value="newest"
                                className="cursor-pointer"
                            >
                                {t('search.sortNewest')}
                            </SelectItem>
                            <SelectItem value="price_asc">
                                {t('search.sortPriceAsc')}
                            </SelectItem>
                            <SelectItem value="price_desc">
                                {t('search.sortPriceDesc')}
                            </SelectItem>
                            <SelectItem value="name_asc">{t('search.sortNameAsc')}</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex items-center gap-2.5 text-sm">
                    <Label htmlFor="category">{t('search.category')}</Label>
                    <Select
                        value={filters.category}
                        onValueChange={(value) =>
                            handleFilterChange({
                                target: { name: 'category', value },
                            })
                        }
                    >
                        <SelectTrigger className="w-44 text-sm border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background">
                            <SelectValue placeholder={t('search.category')} />
                        </SelectTrigger>

                        <SelectContent className="bg-card dark:bg-zinc-900 border border-border rounded-xl shadow-lg cursor-pointer">
                            <SelectItem value="all" className="cursor-pointer">
                                {t('search.all')}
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
                </div>

                <div className="flex items-center gap-2.5 text-sm">
                    <Label htmlFor="subCategory">{t('search.subCategory')}</Label>
                    <Select
                        value={filters.subCategory}
                        onValueChange={(value) =>
                            handleFilterChange({
                                target: { name: 'subCategory', value },
                            })
                        }
                    >
                        <SelectTrigger className="w-44 text-sm border-border/80 focus:border-primary focus:ring-1 focus:ring-primary/30 rounded-xl bg-background">
                            <SelectValue placeholder={t('search.subCategory')} />
                        </SelectTrigger>

                        <SelectContent className="bg-card dark:bg-zinc-900 border border-border rounded-xl shadow-lg cursor-pointer">
                            <SelectItem value="all" className="cursor-pointer">
                                {t('search.all')}
                            </SelectItem>
                            {filteredSubCategories.map((sub) => (
                                <SelectItem key={sub._id} value={sub._id}>
                                    {localize(sub, 'name')}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            </div>
            {isInvalidPriceRange && (
                <p className="mt-3 text-xs font-medium text-destructive">
                    {t('product.minGtMaxErr')}
                </p>
            )}
        </div>
    );

    // Extract search query from URL and re-run when filters or language change
    useEffect(() => {
        const query = new URLSearchParams(params.search).get('q') || '';
        const trimmed = query.trim();
        setSearchQuery(query);
        if (trimmed) {
            setPage(1);
            setLoading(true);
            searchProduct(trimmed, 1, false);
        } else {
            searchProduct.cancel();
            requestIdRef.current += 1;
            setData([]);
            setTotalCount(0);
            setLoading(false);
        }
    }, [params.search, filters, language, searchProduct]);

    // Cuộn lên đầu trang
    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    useEffect(() => {
        const handleScroll = () => {
            setShowScrollToTop(window.pageYOffset > 100);
        };
        window.addEventListener('scroll', handleScroll);
        return () => window.removeEventListener('scroll', handleScroll);
    }, []);

    return (
        <div className="relative min-h-screen py-6">
            <div className="relative z-10 container mx-auto px-4 sm:px-6 lg:px-8">
                <div className="block md:hidden mx-auto max-w-xl mb-4">
                    <Search />
                </div>

                {/* Filter Controls */}
                <div className="mb-6">
                    <Button
                        onClick={() => setShowFilters(!showFilters)}
                        variant="outline"
                        className="flex items-center gap-2 px-4 py-2 w-full sm:w-auto rounded-xl border border-border/80 bg-card hover:bg-muted text-foreground shadow-xs"
                    >
                        <FaFilter className="text-primary text-xs" />
                        <span className="font-semibold text-xs sm:text-sm">{t('search.filterBtn')}</span>
                    </Button>
                    {showFilters && renderFilterControls()}
                </div>

                <div
                    className={`w-full mx-auto mb-4 ${
                        !loading && trimmedSearchQuery && data.length > 0
                            ? 'block'
                            : 'hidden'
                    }`}
                >
                    {!loading && trimmedSearchQuery && data.length > 0 && (
                        <p className="text-sm text-foreground">
                            {t('search.foundPrefix')}{' '}
                            <span className="font-bold text-highlight">
                                {totalCount}
                            </span>{' '}
                            {t('search.foundSuffix')} "{trimmedSearchQuery}"
                        </p>
                    )}
                </div>

                {/* Search Results */}
                {trimmedSearchQuery ? (
                    loading && page === 1 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
                            {Array(12)
                                .fill(null)
                                .map((_, index) => (
                                    <CardLoading key={index} />
                                ))}
                        </div>
                    ) : data.length > 0 ? (
                        <>
                            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4 h-full">
                                {data.map((product) => (
                                    <ProductCard
                                        key={product._id}
                                        data={product}
                                    />
                                ))}
                            </div>
                            {loading && page > 1 && (
                                <div className="flex justify-center mt-8">
                                    <div className="animate-spin rounded-full h-8 w-8 border-2 border-primary border-t-transparent"></div>
                                </div>
                            )}
                        </>
                    ) : (
                        <div className="text-center text-foreground py-12 bg-card border border-border/80 rounded-2xl shadow-xs">
                            <h3 className="text-lg font-semibold mb-1">
                                {t('search.notFoundTitle')}
                            </h3>
                            <p className="text-sm text-muted-foreground">
                                {t('search.notFoundDesc')} "
                                <span className="font-semibold text-highlight">
                                    {trimmedSearchQuery}
                                </span>
                                "
                            </p>
                        </div>
                    )
                ) : (
                    /* Initial products display */
                    <InfiniteScroll
                        dataLength={initialProducts.length}
                        next={loadMoreInitialProducts}
                        hasMore={hasMore}
                    >
                        <div className="rounded-2xl pb-6 bg-card border border-border/80 p-5 sm:p-6 mb-6 shadow-xs">
                            <h2 className="border-b border-border/60 pb-3 uppercase text-highlight font-display font-bold text-base sm:text-lg">
                                {t('search.featuredTitle')}
                            </h2>
                            <div className="text-center text-foreground py-6 grid gap-1">
                                <h3 className="text-base sm:text-lg font-semibold">
                                    {t('search.enterKeyword')}
                                </h3>
                                <p className="text-xs sm:text-sm text-muted-foreground">
                                    {t('search.searchHint')}
                                </p>
                            </div>
                            {loadingInitial ? (
                                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4">
                                    {Array(6)
                                        .fill(null)
                                        .map((_, index) => (
                                            <CardLoading key={index} />
                                        ))}
                                </div>
                            ) : initialProducts.length > 0 ? (
                                <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 sm:gap-4 h-full">
                                    {initialProducts.map((product) => (
                                        <ProductCard
                                            key={product._id}
                                            data={product}
                                        />
                                    ))}
                                </div>
                            ) : (
                                <NoData />
                            )}
                        </div>
                    </InfiniteScroll>
                )}

                {showScrollToTop && (
                    <button
                        onClick={scrollToTop}
                        className="fixed bottom-24 sm:bottom-28 right-4 sm:right-8 transition-transform hover:scale-105 active:scale-95 focus:outline-none focus:ring-2
                                focus:ring-primary bg-primary text-primary-foreground shadow-lg rounded-full p-3 sm:p-3.5 z-50 flex items-center justify-center"
                        aria-label={t('search.scrollTop')}
                    >
                        <FaArrowUp size={18} />
                    </button>
                )}
            </div>
        </div>
    );
};

export default SearchPage;
