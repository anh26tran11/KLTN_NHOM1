'use client';

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Clock,
    Sparkles,
} from 'lucide-react';
import { Card } from '../../components/ui/card';
import { Button } from '../../components/ui/button';
import AddToCartButton from '../AddToCartButton';
import Axios from '../../utils/Axios';
import SummaryApi from '../../common/SummaryApi';
import { DisplayPriceInVND } from '../../utils/DisplayPriceInVND';
import { pricewithDiscount } from '../../utils/PriceWithDiscount';
import { valideURLConvert } from '../../utils/valideURLConvert';
import { useLanguage } from '../../context/LanguageContext';

interface CategoryRef {
    _id: string;
    name: string;
    i18n?: { en?: { name?: string } };
}

interface FeaturedProduct {
    _id: string;
    name: string;
    image: string[];
    description?: string;
    unit?: string;
    price: number;
    discount?: number;
    stock: number;
    preparationTime?: number;
    isFeatured?: boolean;
    i18n?: { en?: { name?: string; description?: string; unit?: string } };
    category?: CategoryRef[];
    options?: Array<{
        name: string;
        type?: string;
    }>;
}

export function AppverseFooter() {
    const { t, localize } = useLanguage();
    const [products, setProducts] = useState<FeaturedProduct[]>([]);
    const [activeIndex, setActiveIndex] = useState(0);
    const [loading, setLoading] = useState(true);
    const [isPaused, setIsPaused] = useState(false);

    useEffect(() => {
        let isMounted = true;

        const fetchFeatured = async () => {
            try {
                setLoading(true);
                const res = await Axios({
                    ...SummaryApi.get_featured_products,
                });

                if (
                    isMounted &&
                    res.data?.success &&
                    Array.isArray(res.data.data) &&
                    res.data.data.length > 0
                ) {
                    setProducts(res.data.data);
                    return;
                }
            } catch {
                // Fallback to initial products endpoint if featured endpoint isn't available yet
            }

            try {
                const fallbackRes = await Axios({
                    ...SummaryApi.get_initial_products,
                    data: { page: 1, limit: 24 },
                });

                if (
                    isMounted &&
                    fallbackRes.data?.success &&
                    Array.isArray(fallbackRes.data.data)
                ) {
                    const available = fallbackRes.data.data.filter(
                        (item: FeaturedProduct) =>
                            item &&
                            item.stock > 0 &&
                            Array.isArray(item.image) &&
                            item.image.length > 0
                    );
                    const featuredOnly = available.filter(
                        (item: FeaturedProduct) => item.isFeatured
                    );
                    const list =
                        featuredOnly.length > 0 ? featuredOnly : available;
                    const sorted = [...list].sort(
                        (a, b) => (Number(b.discount) || 0) - (Number(a.discount) || 0)
                    );
                    setProducts(sorted.slice(0, 6));
                }
            } catch (error) {
                console.error('Error fetching featured products:', error);
            } finally {
                if (isMounted) {
                    setLoading(false);
                }
            }
        };

        fetchFeatured().finally(() => {
            if (isMounted) setLoading(false);
        });

        return () => {
            isMounted = false;
        };
    }, []);

    useEffect(() => {
        if (products.length <= 1 || isPaused) return;

        const timer = setInterval(() => {
            setActiveIndex((prev) => (prev + 1) % products.length);
        }, 6000);

        return () => clearInterval(timer);
    }, [products.length, isPaused]);

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handlePrev = () => {
        setActiveIndex((prev) =>
            prev === 0 ? products.length - 1 : prev - 1
        );
    };

    const handleNext = () => {
        setActiveIndex((prev) => (prev + 1) % products.length);
    };

    if (loading) {
        return (
            <section>
                <div className="container mx-auto px-4 py-8 sm:py-10">
                    <Card className="relative overflow-hidden rounded-3xl liquid-glass border border-border/80 p-4 sm:p-6 md:p-10 shadow-md">
                        <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
                            <div className="space-y-4">
                                <div className="h-6 w-48 rounded-full bg-muted animate-pulse" />
                                <div className="h-9 w-3/4 rounded-xl bg-muted animate-pulse" />
                                <div className="h-16 w-full max-w-prose rounded-xl bg-muted animate-pulse" />
                                <div className="h-10 w-56 rounded-xl bg-muted animate-pulse" />
                            </div>
                            <div className="mx-auto w-full max-w-md aspect-[16/10] rounded-2xl bg-muted animate-pulse" />
                        </div>
                    </Card>
                </div>
            </section>
        );
    }

    if (!products.length) {
        return null;
    }

    const activeProduct = products[activeIndex] || products[0];
    const discount = Math.max(0, Number(activeProduct.discount) || 0);
    const finalPrice = pricewithDiscount(activeProduct.price, discount);
    const slug = valideURLConvert(activeProduct.name);
    const productUrl = `/product/${slug ? `${slug}-` : ''}${activeProduct._id}`;
    const productTitle = localize(activeProduct, 'name');
    const productUnit = localize(activeProduct, 'unit');
    const categoryName = activeProduct.category?.[0] ? localize(activeProduct.category[0], 'name') : '';
    const descriptionText =
        localize(activeProduct, 'description').trim() ||
        t('home.featured.defaultDesc');

    return (
        <section
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
        >
            <div className="container mx-auto px-4 py-8 sm:py-10">
                <Card className="relative overflow-hidden rounded-3xl liquid-glass border border-border/80 p-4 sm:p-6 md:p-10 shadow-md">
                    <div className="relative grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
                        {/* Left Column: Dish Info, Price & Order Actions */}
                        <div className="space-y-4">
                            <div className="flex flex-wrap items-center gap-2">
                                <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/15 text-xs tracking-wider text-orange-600 dark:text-orange-400 font-extrabold uppercase">
                                    <Sparkles className="h-3.5 w-3.5" />
                                    {t('home.featured.badge')}
                                </p>
                                {categoryName && (
                                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-muted/80 border border-border/70 text-xs font-semibold text-muted-foreground">
                                        {categoryName}
                                    </span>
                                )}
                                {activeProduct.preparationTime ? (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-muted/80 border border-border/70 text-xs font-medium text-muted-foreground">
                                        <Clock className="h-3 w-3 text-orange-500" />
                                        ~{activeProduct.preparationTime} {t('common.minutes')}
                                    </span>
                                ) : null}
                            </div>

                            <Link
                                to={productUrl}
                                onClick={scrollToTop}
                                className="block group/title w-fit"
                            >
                                <h3 className="text-2xl font-extrabold leading-snug text-foreground group-hover/title:text-orange-600 dark:group-hover/title:text-amber-400 transition-colors sm:text-3xl">
                                    {productTitle}
                                </h3>
                            </Link>

                            <p className="max-w-prose text-sm sm:text-base text-muted-foreground leading-relaxed line-clamp-3">
                                {descriptionText}
                            </p>

                            {/* Real Price Display */}
                            <div className="flex flex-wrap items-baseline gap-3 pt-1">
                                <span className="text-2xl sm:text-3xl font-extrabold text-orange-600 dark:text-amber-400">
                                    {DisplayPriceInVND(finalPrice)}
                                </span>
                                {discount > 0 && (
                                    <span className="text-sm sm:text-base text-muted-foreground line-through font-medium">
                                        {DisplayPriceInVND(activeProduct.price)}
                                    </span>
                                )}
                                {productUnit && (
                                    <span className="text-xs sm:text-sm text-muted-foreground font-medium">
                                        / {productUnit}
                                    </span>
                                )}
                            </div>

                            {/* Order / View Detail Buttons */}
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
                                <div className="w-full sm:w-44">
                                    <AddToCartButton data={activeProduct} />
                                </div>
                                <Link
                                    to={productUrl}
                                    onClick={scrollToTop}
                                    className="w-full sm:w-auto"
                                >
                                    <Button
                                        type="button"
                                        variant="outline"
                                        className="w-full sm:w-auto h-10 rounded-xl border-orange-500/50 text-orange-600 dark:text-amber-400 hover:bg-orange-500/10 font-bold gap-2 cursor-pointer"
                                    >
                                        <span>
                                            {activeProduct.options &&
                                            activeProduct.options.length > 0
                                                ? t('home.featured.optionsAndOrder')
                                                : t('home.featured.viewDetail')}
                                        </span>
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                </Link>
                            </div>

                            {/* Carousel Switcher for Multiple Featured Dishes */}
                            {products.length > 1 && (
                                <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-2">
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={handlePrev}
                                            className="h-8 w-8 rounded-full border border-border/80 bg-card/80 hover:bg-orange-500 hover:text-white hover:border-orange-500 flex items-center justify-center text-foreground transition-colors cursor-pointer"
                                            aria-label={t('storefrontExt.prevFeaturedAria')}
                                        >
                                            <ChevronLeft className="h-4 w-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleNext}
                                            className="h-8 w-8 rounded-full border border-border/80 bg-card/80 hover:bg-orange-500 hover:text-white hover:border-orange-500 flex items-center justify-center text-foreground transition-colors cursor-pointer"
                                            aria-label={t('storefrontExt.nextFeaturedAria')}
                                        >
                                            <ChevronRight className="h-4 w-4" />
                                        </button>
                                    </div>

                                    <div className="flex items-center gap-1.5">
                                        {products.map((item, idx) => {
                                            const itemTitle = localize(item, 'name');
                                            return (
                                            <button
                                                key={item._id}
                                                type="button"
                                                onClick={() =>
                                                    setActiveIndex(idx)
                                                }
                                                title={itemTitle}
                                                aria-label={t('storefrontExt.viewDishAria', { name: itemTitle })}
                                                className={`h-2 rounded-full transition-all cursor-pointer ${
                                                    idx === activeIndex
                                                        ? 'w-6 bg-orange-500'
                                                        : 'w-2 bg-muted-foreground/35 hover:bg-muted-foreground/60'
                                                }`}
                                            />
                                            );
                                        })}
                                    </div>

                                    <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">
                                        {t('home.featured.slideCounter', {
                                            current: activeIndex + 1,
                                            total: products.length,
                                        })}
                                    </span>
                                </div>
                            )}
                        </div>

                        {/* Right Column: Clickable Featured Dish Card */}
                        <div className="mx-auto w-full max-w-md">
                            <Link
                                to={productUrl}
                                onClick={scrollToTop}
                                className="block relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border/70 hover:border-amber-400/70 shadow-xl bg-stone-900 group cursor-pointer transition-all duration-300"
                            >
                                <img
                                    src={activeProduct.image?.[0]}
                                    className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                    alt={productTitle}
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10" />

                                <div className="absolute top-3 left-3 flex items-center gap-2">
                                    {discount > 0 && (
                                        <span className="inline-flex items-center rounded-full bg-red-600 px-2.5 py-0.5 text-xs uppercase tracking-wider text-white font-bold shadow-sm">
                                            -{discount}%
                                        </span>
                                    )}
                                    <span className="inline-flex items-center rounded-full bg-amber-400 px-2.5 py-0.5 text-xs uppercase tracking-wider text-stone-950 font-bold shadow-sm">
                                        {discount > 0
                                            ? t('home.featured.hotDeal')
                                            : t('home.featured.featuredDish')}
                                    </span>
                                </div>

                                <div className="absolute top-3 right-3">
                                    <span className="inline-flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-sm border border-white/20 px-3 py-1 text-[11px] font-semibold text-white group-hover:bg-orange-600 group-hover:border-orange-500 transition-colors">
                                        {t('home.featured.orderDish')}
                                        <ArrowRight className="h-3 w-3" />
                                    </span>
                                </div>

                                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 space-y-1">
                                    <div className="flex items-end justify-between gap-2">
                                        <h4 className="text-xl sm:text-2xl font-extrabold text-amber-300 group-hover:text-amber-200 transition-colors line-clamp-1">
                                            {productTitle}
                                        </h4>
                                    </div>
                                    <p className="text-xs sm:text-sm text-white/90 leading-relaxed line-clamp-2">
                                        {descriptionText}
                                    </p>
                                </div>
                            </Link>
                        </div>
                    </div>
                </Card>
            </div>
        </section>
    );
}
