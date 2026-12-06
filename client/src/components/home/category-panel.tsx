// @ts-nocheck
import { useSelector } from 'react-redux';
import { Button } from '../ui/button';
import LazyVideo from './lazy-video';
import { useNavigate } from 'react-router-dom';
import { useRef, useState, useEffect } from 'react';
import { valideURLConvert } from '../../utils/valideURLConvert';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import logo from '@/assets/logo.png';
import { useDispatch } from 'react-redux';
import { setAllCategory } from '@/store/productSlice';
import Axios from '@/utils/Axios';
import SummaryApi from '@/common/SummaryApi';
import toast from 'react-hot-toast';
import { useLanguage } from '@/context/LanguageContext';

export function CategoryPanel() {
    const { t, localize } = useLanguage();
    const loadingCategory = useSelector(
        (state) => state.product.loadingCategory
    );
    const categoryData = useSelector((state) => state.product.allCategory);
    const navigate = useNavigate();
    const containerRef = useRef();

    const firstCategory = categoryData?.[0];

    const handleRedirectProductListPage = (id, cat) => {
        const url = `/${valideURLConvert(cat)}-${id}`;
        navigate(url);
    };

    const handleExploreClick = () => {
        if (firstCategory?._id && firstCategory?.name) {
            handleRedirectProductListPage(firstCategory._id, firstCategory.name);
        } else {
            navigate('/products');
        }
    };

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const buttonNew = (
        <Button
            onClick={() => {
                handleExploreClick();
                scrollToTop();
            }}
            className="rounded-full bg-primary hover:bg-primary/90 px-7 h-11 min-w-[176px] text-primary-foreground font-bold shadow-sm hover:shadow-md transition-all cursor-pointer"
        >
            {t('home.categories.exploreNow')}
        </Button>
    );

    return (
        <section className="relative isolate overflow-hidden">
            <div className="container mx-auto px-4">
                <div className="flex flex-col items-center justify-center py-8 sm:py-12">
                    <div className="mb-3 flex items-center gap-2">
                        <img
                            src={logo}
                            alt="RestoHub logo"
                            width={26}
                            height={26}
                        />
                        <p className="text-xs sm:text-sm uppercase tracking-[0.2em] text-highlight font-extrabold">
                            {t('home.categories.badge')}
                        </p>
                    </div>
                    <h2 className="w-full text-center text-foreground text-2xl sm:text-4xl font-extrabold tracking-tight">
                        {t('home.categories.headingPart1')} <span className="text-highlight">{t('home.categories.headingPart2')}</span>
                    </h2>
                    <p className="mt-2 text-sm sm:text-base text-muted-foreground text-center max-w-xl">
                        {t('home.categories.subtitle')}
                    </p>
                    <div className="mt-5">{buttonNew}</div>

                    {/* Categories with navigation */}
                    <div className="mt-8 relative w-full">
                        {categoryData?.length > 0 && (
                            <div className="absolute left-1 sm:left-2 top-1/2 -translate-y-1/2 z-10 hidden sm:block">
                                <button
                                    onClick={() => {
                                        if (containerRef.current) {
                                            containerRef.current.scrollBy({
                                                left: -300,
                                                behavior: 'smooth',
                                            });
                                        }
                                    }}
                                    className="bg-card/95 border border-border shadow-md p-2.5 rounded-full text-foreground hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                                    aria-label={t('home.categories.prevAria')}
                                >
                                    <ChevronLeft className="w-5 h-5" />
                                </button>
                            </div>
                        )}

                        <div
                            ref={containerRef}
                            className="flex overflow-x-auto scrollbar-hide gap-4 py-3 px-1 sm:px-2"
                            style={{
                                scrollbarWidth: 'none',
                                msOverflowStyle: 'none',
                            }}
                        >
                            {loadingCategory ? (
                                <div className="flex gap-4">
                                    {Array(5)
                                        .fill(0)
                                        .map((_, i) => (
                                            <div
                                                key={i}
                                                className="h-72 w-56 flex-shrink-0 bg-muted border border-border/60 rounded-2xl animate-pulse"
                                            ></div>
                                        ))}
                                </div>
                            ) : (
                                <div className="flex gap-4">
                                    {categoryData?.map((category, i) => {
                                        return (
                                            <div
                                                key={category._id || i}
                                                className="flex-shrink-0 w-52 sm:w-60 cursor-pointer"
                                                onClick={() =>
                                                    handleRedirectProductListPage(
                                                        category._id,
                                                        category.name
                                                    )
                                                }
                                            >
                                                <PhoneCard
                                                    title={localize(category, 'name')}
                                                    sub={
                                                        localize(category, 'description') ||
                                                        t('home.categories.defaultSub')
                                                    }
                                                    imageSrc={category.image}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {categoryData?.length > 0 && (
                            <div className="absolute right-1 sm:right-2 top-1/2 -translate-y-1/2 z-10 hidden sm:block">
                                <button
                                    onClick={() => {
                                        if (containerRef.current) {
                                            containerRef.current.scrollBy({
                                                left: 300,
                                                behavior: 'smooth',
                                            });
                                        }
                                    }}
                                    className="bg-card/95 border border-border shadow-md p-2.5 rounded-full text-foreground hover:bg-primary hover:text-primary-foreground transition-colors cursor-pointer"
                                    aria-label={t('home.categories.nextAria')}
                                >
                                    <ChevronRight className="w-5 h-5" />
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}

function PhoneCard({
    title = '',
    sub = '',
    imageSrc,
}: {
    title?: string;
    sub?: string;
    imageSrc?: string;
}) {
    return (
        <div className="group relative aspect-[3/4] w-full overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm hover:shadow-xl hover:border-orange-500/60 transition-all duration-300 hover:-translate-y-1">
            <img
                src={imageSrc}
                alt={title}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent transition-opacity duration-300" />
            <div className="absolute inset-x-0 bottom-0 flex flex-col justify-end p-4 sm:p-5">
                <h3 className="text-base sm:text-lg font-bold text-white group-hover:text-amber-300 transition-colors line-clamp-1">
                    {title}
                </h3>
                <p className="text-xs text-white/80 line-clamp-2 mt-0.5">
                    {sub}
                </p>
            </div>
        </div>
    );
}
