import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Axios from './../utils/Axios';
import SummaryApi from '../common/SummaryApi';
import AxiosToastError from './../utils/AxiosToastError';
import { DisplayPriceInVND } from './../utils/DisplayPriceInVND';
import { pricewithDiscount } from './../utils/PriceWithDiscount';
import { FaAngleRight, FaAngleLeft } from 'react-icons/fa6';
import { ShoppingCart } from 'lucide-react';
import Divider from './../components/Divider';
import image1 from '../assets/minute_delivery.png';
import image2 from '../assets/Best_Prices_Offers.png';
import image3 from '../assets/Secure_Payment.jpg';
import { useDispatch, useSelector } from 'react-redux';
import { valideURLConvert } from '../utils/valideURLConvert';
import CardProduct from '../components/CardProduct';
import toast from 'react-hot-toast';
import { handleAddItemCart } from '../store/cartProduct';
import Loading from '../components/Loading';
import ProductCard from '@/components/product/product-card';
import GlareHover from '@/components/GlareHover';
import { Button } from '@/components/ui/button';
import ViewImage from '@/components/ViewImage';
import NoData from '@/components/NoData';
import ProductReviews from '../components/ProductReviews';
import { useLanguage } from '../context/LanguageContext';

const ProductDisplayPage = () => {
    const { t, localize } = useLanguage();
    const params = useParams();
    let productId = params?.product?.split('-')?.slice(-1)[0];
    const [data, setData] = useState({
        name: '',
        image: [],
        description: '',
        unit: '',
        price: 0,
        discount: 0,
        stock: 0,
    });

    const [image, setImage] = useState(0);
    const [loading, setLoading] = useState(false);
    const [addingToCart, setAddingToCart] = useState(false);
    const [tab, setTab] = useState('detail');
    const imageContainer = useRef();
    const user = useSelector((state) => state.user);
    const cartItems = useSelector((state) => state.cartItem.cart);
    const navigate = useNavigate();
    const dispatch = useDispatch();

    const [imageURL, setImageURL] = useState('');

    const fetchProductDetails = async () => {
        try {
            setLoading(true);
            const response = await Axios({
                ...SummaryApi.get_product_details,
                data: {
                    productId: productId,
                },
            });

            const { data: responseData } = response;
            if (responseData.success) {
                setData(responseData.data);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        setSelectedOptions([]);
        setNotes('');
        setImage(0);
        fetchProductDetails();
    }, [params]);

    const handleScrollLeft = () => {
        imageContainer.current.scrollLeft -= 300;
    };

    const handleScrollRight = () => {
        imageContainer.current.scrollLeft += 300;
    };

    const fetchCart = async () => {
        // Không gọi API nếu user chưa đăng nhập
        if (!user?._id) return;

        try {
            const res = await Axios({ ...SummaryApi.get_cart_item });
            if (res.data.success) {
                dispatch(handleAddItemCart(res.data.data));
            }
        } catch (error) {
            AxiosToastError(error);
        }
    };

    const [selectedOptions, setSelectedOptions] = useState([]);
    const [notes, setNotes] = useState('');

    const handleOptionChange = (
        optionName,
        choiceName,
        priceModifier,
        type
    ) => {
        const normalizedModifier = Number(priceModifier) || 0;
        if (type === 'checkbox') {
            setSelectedOptions((prev) => {
                const exists = prev.some(
                    (item) =>
                        item.optionName === optionName &&
                        item.choiceName === choiceName
                );
                if (exists) {
                    return prev.filter(
                        (item) =>
                            !(
                                item.optionName === optionName &&
                                item.choiceName === choiceName
                            )
                    );
                }
                return [
                    ...prev,
                    { optionName, choiceName, priceModifier: normalizedModifier },
                ];
            });
        } else {
            setSelectedOptions((prev) => {
                const filtered = prev.filter(
                    (item) => item.optionName !== optionName
                );
                return [
                    ...filtered,
                    { optionName, choiceName, priceModifier: normalizedModifier },
                ];
            });
        }
    };

    const optionsExtra = selectedOptions.reduce(
        (sum, opt) => sum + (Number(opt.priceModifier) || 0),
        0
    );
    const displayDiscountedPrice =
        pricewithDiscount(data.price, data.discount) + optionsExtra;
    const displayOriginalPrice = (Number(data.price) || 0) + optionsExtra;

    const addConfiguredItemToCart = async ({ redirect = false } = {}) => {
        if (!user?._id) {
            navigate('/login');
            return;
        }
        if (addingToCart) return;

        // Validate required options
        if (data.options && data.options.length > 0) {
            const missingOptions = data.options.filter(
                (opt) =>
                    opt.type === 'radio' &&
                    !selectedOptions.find((sel) => sel.optionName === opt.name)
            );
            if (missingOptions.length > 0) {
                toast.error(
                    t('product.selectOptionErr', {
                        option:
                            localize(missingOptions[0], 'name') ||
                            missingOptions[0].name,
                    })
                );
                return;
            }
        }

        // Kiểm tra tổng số lượng cộng dồn của sản phẩm này trong giỏ hàng
        const existingTotalQty = (cartItems || []).reduce((sum, item) => {
            const pid = String(item?.productId?._id || item?.productId || '');
            return pid === String(productId) ? sum + (Number(item?.quantity) || 0) : sum;
        }, 0);
        const maxStock = typeof data?.stock === 'number' ? Math.min(data.stock, 999) : 999;
        if (maxStock <= 0) {
            toast.error(t('product.outOfStockToast'));
            return;
        }
        if (existingTotalQty + 1 > maxStock) {
            toast.error(t('product.maxLimitToast', { max: maxStock }));
            return;
        }

        try {
            setAddingToCart(true);
            const response = await Axios({
                ...SummaryApi.add_to_cart,
                data: {
                    productId: data?._id || productId,
                    notes: notes,
                    selectedOptions: selectedOptions,
                },
            });
            if (response.data.success) {
                toast.success(t('product.addedToCart'));
                await fetchCart();
                if (redirect) {
                    navigate('/cart');
                }
            } else {
                toast.error(response.data.message);
            }
        } catch (error) {
            AxiosToastError(error);
        } finally {
            setAddingToCart(false);
        }
    };

    // San pham tuong tu
    const [relatedProducts, setRelatedProducts] = useState([]);
    useEffect(() => {
        const fetchRelatedProducts = async () => {
            try {
                if (!data?.category?.length) return;

                // API lấy sản phẩm tương tự là public, không cần authentication
                const promises = data.category.map((cat) =>
                    Axios({
                        ...SummaryApi.get_product_by_category,
                        data: { id: cat?._id },
                    })
                );

                const responses = await Promise.all(promises);

                let merged = [];
                responses.forEach((res) => {
                    if (res.data.success) {
                        merged = [...merged, ...res.data.data];
                    }
                });

                const filtered = merged.filter((p) => p._id !== data._id);
                const unique = filtered.filter(
                    (value, index, self) =>
                        index === self.findIndex((p) => p._id === value._id)
                );

                setRelatedProducts(unique.slice(0, 8));
            } catch (error) {
                AxiosToastError(error);
            }
        };

        fetchRelatedProducts();
    }, [data]);

    return (
        <section className="container mx-auto px-4 py-8 lg:p-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 sm:gap-10 gap-6 lg:mt-4">
                <div>
                    <div
                        className="bg-card border border-border/80 rounded-2xl shadow-xs p-4 flex justify-center items-center
                    h-72 sm:h-[400px]"
                    >
                        <img
                            src={data.image[image]}
                            alt={localize(data, 'name')}
                            className="object-scale-down max-h-full rounded-xl cursor-pointer transition-transform hover:scale-105"
                            onClick={() => setImageURL(data.image[image])}
                        />
                    </div>

                    <div className="flex items-center justify-center gap-2 my-4">
                        {data.image.map((img, index) => (
                            <button
                                key={img + index + 'point'}
                                onClick={() => setImage(index)}
                                className={`h-2.5 rounded-full transition-all ${
                                    index === image
                                        ? 'bg-primary w-6'
                                        : 'bg-muted-foreground/30 hover:bg-muted-foreground/60 w-2.5'
                                }`}
                                aria-label={t('storefrontExt.imageAria', { index: index + 1 })}
                            />
                        ))}
                    </div>

                    <div className="container mx-auto">
                        <div className="relative mt-4 flex items-center">
                            <div
                                ref={imageContainer}
                                className="grid grid-flow-col auto-cols-[minmax(70px,70px)] sm:auto-cols-[minmax(85px,85px)]
                                    sm:gap-4 gap-2 overflow-x-auto scroll-smooth scrollbar-hide py-1"
                            >
                                {data.image.map((img, index) => (
                                    <div
                                        key={index}
                                        className={`rounded-xl cursor-pointer flex items-center overflow-hidden border-2 transition-all ${
                                            index === image
                                                ? 'border-primary ring-2 ring-primary/20 shadow-xs'
                                                : 'border-border/80 hover:border-primary/40'
                                        }`}
                                        onClick={() => setImage(index)}
                                    >
                                        <img
                                            src={img}
                                            alt={t('storefrontExt.imageAria', { index: index + 1 })}
                                            className="object-cover sm:h-20 sm:w-20 w-[70px] h-[70px]"
                                        />
                                    </div>
                                ))}
                            </div>

                            {data.image.length > 6 && (
                                <>
                                    <div className="left-0 absolute hidden lg:block cursor-pointer text-foreground hover:opacity-80">
                                        <button
                                            onClick={handleScrollLeft}
                                            aria-label={t('storefrontExt.prevImageAria')}
                                            className="z-10 bg-card/90 hover:bg-card border border-border/80 shadow-md text-foreground text-sm
                                               p-2 rounded-full transition-transform hover:scale-105"
                                        >
                                            <FaAngleLeft size={16} />
                                        </button>
                                    </div>

                                    <div className="right-0 absolute hidden lg:block cursor-pointer text-foreground hover:opacity-80">
                                        <button
                                            onClick={handleScrollRight}
                                            aria-label={t('storefrontExt.nextImageAria')}
                                            className="z-10 bg-card/90 hover:bg-card border border-border/80 shadow-md text-foreground text-sm
                                               p-2 rounded-full transition-transform hover:scale-105"
                                        >
                                            <FaAngleRight size={16} />
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>

                    {/* PC / Tablet */}
                    <div className="lg:flex flex-col gap-6 hidden">
                        <section className="container mt-8 bg-card border border-border/80 p-6 rounded-2xl shadow-xs">
                            <div className="flex items-center gap-6 border-b border-border/60">
                                <button
                                    onClick={() => setTab('detail')}
                                    className={`pb-3 font-semibold text-base px-2 border-b-2 transition-colors ${
                                        tab === 'detail'
                                            ? 'border-primary text-primary'
                                            : 'border-transparent text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {t('product.detailTab')}
                                </button>
                                <button
                                    onClick={() => setTab('description')}
                                    className={`pb-3 font-semibold text-base px-2 border-b-2 transition-colors ${
                                        tab === 'description'
                                            ? 'border-primary text-primary'
                                            : 'border-transparent text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {t('product.descTab')}
                                </button>
                                <button
                                    onClick={() => setTab('reviews')}
                                    className={`pb-3 font-semibold text-base px-2 border-b-2 transition-colors ${
                                        tab === 'reviews'
                                            ? 'border-primary text-primary'
                                            : 'border-transparent text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {t('product.reviewsTab')}
                                </button>
                            </div>

                            <div className="mt-6 px-2">
                                {tab === 'detail' && (
                                    <div className="text-foreground leading-relaxed break-words flex flex-col gap-3 text-sm">
                                        <div className="flex gap-4">
                                            <span className="font-semibold text-nowrap">
                                                {t('product.categoryLabel')}{' '}
                                            </span>
                                            <div className="flex flex-wrap gap-2">
                                                {data?.category &&
                                                data.category.length > 0 ? (
                                                    data.category.map(
                                                        (cat, index) => (
                                                            <Link
                                                                key={
                                                                    cat._id ||
                                                                    index
                                                                }
                                                                to={`/${valideURLConvert(cat.name)}-${cat._id}`}
                                                                className="hover:underline text-primary font-medium"
                                                            >
                                                                {localize(cat, 'name')}
                                                            </Link>
                                                        )
                                                    )
                                                ) : (
                                                    <span className="italic text-muted-foreground break-words">
                                                        {t('common.noData')}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {data?.subCategory &&
                                            data.subCategory.filter(Boolean).length > 0 && (
                                                <div className="flex gap-4">
                                                    <span className="font-semibold text-nowrap">
                                                        {t('product.subCategoryLabel')}{' '}
                                                    </span>
                                                    <div className="flex flex-wrap gap-2">
                                                        {data.subCategory
                                                            .filter(Boolean)
                                                            .map((sub, index) => {
                                                                const primaryCat = data?.category?.[0];
                                                                const subUrl = primaryCat?._id
                                                                    ? `/${valideURLConvert(primaryCat.name)}-${primaryCat._id}/${valideURLConvert(sub.name)}-${sub._id}`
                                                                    : null;
                                                                return subUrl ? (
                                                                    <Link
                                                                        key={sub._id || index}
                                                                        to={subUrl}
                                                                        className="hover:underline text-primary font-medium"
                                                                    >
                                                                        {localize(sub, 'name')}
                                                                    </Link>
                                                                ) : (
                                                                    <span
                                                                        key={sub._id || index}
                                                                        className="text-foreground font-medium"
                                                                    >
                                                                        {localize(sub, 'name')}
                                                                    </span>
                                                                );
                                                            })}
                                                    </div>
                                                </div>
                                            )}

                                        <div className="flex gap-4">
                                            <span className="font-semibold">
                                                {t('product.statusLabel')}
                                            </span>
                                            {data.stock > 0 ? `${t('product.inStock')} (${data.stock})` : t('product.outOfStock')}
                                        </div>
                                        <div className="flex gap-4">
                                            <span className="font-semibold">
                                                {t('product.unitLabel')}
                                            </span>
                                            {localize(data, 'unit')}
                                        </div>
                                    </div>
                                )}
                                {tab === 'description' && (
                                    <div className="text-foreground leading-relaxed break-words space-y-2 text-sm">
                                        {localize(data, 'description').trim() !== '' ? (
                                            localize(data, 'description')
                                                .split('\n')
                                                .map((line, index) => (
                                                    <div
                                                        key={index}
                                                        className="whitespace-pre-line"
                                                    >
                                                        {line.trim()}
                                                    </div>
                                                ))
                                        ) : (
                                            <span className="italic text-muted-foreground">
                                                {t('product.noDescription')}
                                            </span>
                                        )}
                                    </div>
                                )}
                                {tab === 'reviews' && (
                                    <ProductReviews
                                        productId={data?._id || productId}
                                        productName={localize(data, 'name')}
                                    />
                                )}
                            </div>
                        </section>

                        <div
                            className={`${
                                data?.more_details &&
                                Object.keys(data.more_details).length > 0
                                    ? 'flex'
                                    : 'hidden'
                            } bg-card border border-border/80 p-6 rounded-2xl shadow-xs flex-col gap-4`}
                        >
                            {data?.more_details &&
                                Object.keys(data.more_details).map(
                                    (element, index) => (
                                        <div key={element || index}>
                                            <p className="pb-1 font-semibold text-base text-foreground">
                                                {element}
                                            </p>
                                            <p className="text-sm text-muted-foreground break-words">
                                                {data.more_details[element]}
                                            </p>
                                        </div>
                                    )
                                )}
                        </div>
                    </div>
                </div>

                <div className="flex flex-col sm:gap-4 gap-2 mt-6 text-foreground">
                    <h1 className="text-2xl lg:text-3xl font-display font-bold text-highlight">
                        {localize(data, 'name')}
                    </h1>
                    <p className="text-muted-foreground font-medium sm:text-base text-sm">
                        {localize(data, 'unit')}
                    </p>
                    <Divider />

                    <div className="flex items-center gap-6 sm:gap-8">
                        <p className="text-2xl sm:text-3xl font-bold text-primary">
                            {DisplayPriceInVND(displayDiscountedPrice)}
                        </p>
                        {data.discount > 0 && (
                            <div className="flex items-center gap-3 sm:text-lg text-sm">
                                <p className="line-through text-muted-foreground font-medium">
                                    {DisplayPriceInVND(displayOriginalPrice)}
                                </p>
                                <span
                                    className="bg-primary/10 border border-primary/30 text-primary font-semibold
                                px-2.5 py-0.5 rounded-full text-xs sm:text-sm"
                                >
                                    -{data.discount}%
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="w-full">
                        {/* Options Section */}
                        {data.options && data.options.length > 0 && (
                            <div className="mb-6">
                                {data.options.map((option, idx) => (
                                    <div key={idx} className="mb-4">
                                        <h3 className="font-semibold mb-2 text-foreground text-sm">
                                            {localize(option, 'name') || option.name}
                                        </h3>
                                        <div className="flex flex-wrap gap-2.5">
                                            {option.choices.map(
                                                (choice, cIdx) => (
                                                    <label
                                                        key={cIdx}
                                                        className="cursor-pointer"
                                                    >
                                                        <input
                                                            type={
                                                                option.type === 'checkbox'
                                                                    ? 'checkbox'
                                                                    : 'radio'
                                                            }
                                                            name={option.name}
                                                            className="peer sr-only"
                                                            onChange={() =>
                                                                handleOptionChange(
                                                                    option.name,
                                                                    choice.name,
                                                                    choice.priceModifier,
                                                                    option.type
                                                                )
                                                            }
                                                            checked={Boolean(
                                                                selectedOptions.find(
                                                                    (s) =>
                                                                        s.optionName ===
                                                                            option.name &&
                                                                        s.choiceName ===
                                                                            choice.name
                                                                )
                                                            )}
                                                        />
                                                        <div className="px-3.5 py-1.5 rounded-xl border border-border/80 peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-primary text-foreground/80 font-medium transition-all text-xs sm:text-sm shadow-2xs">
                                                            {localize(choice, 'name') || choice.name}{' '}
                                                            {choice.priceModifier >
                                                                0 &&
                                                                `(+${DisplayPriceInVND(
                                                                    choice.priceModifier
                                                                )})`}
                                                        </div>
                                                    </label>
                                                )
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Notes Section */}
                        <div className="mb-6">
                            <h3 className="font-semibold mb-2 text-foreground text-sm">
                                {t('product.noteLabel')}
                            </h3>
                            <textarea
                                className="w-full p-3 rounded-xl bg-card border border-border/80 text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 text-sm shadow-2xs"
                                rows="3"
                                placeholder={t('product.notePlaceholder')}
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                            ></textarea>
                        </div>

                        {data.stock === 0 ? (
                            <p className="md:text-2xl text-lg font-bold text-destructive my-2">
                                {t('product.outOfStock')}
                            </p>
                        ) : (
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-4 mt-2 max-w-md">
                                <div className="flex-1 min-w-[140px]">
                                    <Button
                                        type="button"
                                        onClick={() =>
                                            addConfiguredItemToCart({
                                                redirect: false,
                                            })
                                        }
                                        disabled={
                                            addingToCart ||
                                            loading ||
                                            !data?._id ||
                                            data?.stock <= 0
                                        }
                                        className="w-full h-10 px-3 sm:px-4 bg-gradient-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white font-bold rounded-xl shadow-xs hover:shadow-md transition-all duration-200 cursor-pointer"
                                    >
                                        {addingToCart ? (
                                            <Loading />
                                        ) : (
                                            <span className="flex items-center justify-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-bold whitespace-nowrap">
                                                <ShoppingCart className="w-4 h-4 shrink-0" />
                                                <span>{t('product.addToCart')}</span>
                                            </span>
                                        )}
                                    </Button>
                                </div>
                                <div className="flex-1 min-w-[140px]">
                                    <Button
                                        type="button"
                                        onClick={() =>
                                            addConfiguredItemToCart({
                                                redirect: true,
                                            })
                                        }
                                        disabled={
                                            addingToCart ||
                                            loading ||
                                            !data?._id ||
                                            data?.stock <= 0
                                        }
                                        className="w-full h-10 bg-primary hover:bg-primary/90 text-primary-foreground px-6
                                rounded-xl font-bold shadow-xs text-center text-sm cursor-pointer"
                                    >
                                        {addingToCart ? <Loading /> : t('product.orderNow')}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="mt-6 bg-card border border-border/80 p-5 rounded-2xl shadow-xs">
                        <h2 className="font-semibold sm:text-base text-sm text-foreground">
                            {t('product.whyTitle')}{' '}
                        </h2>
                        <div className="sm:text-sm text-xs divide-y divide-border/60">
                            <div className="flex items-center gap-4 py-3">
                                <img
                                    src={image1}
                                    alt={t('product.why1Title')}
                                    className="sm:w-16 sm:h-16 w-12 h-12 object-cover rounded-xl border border-border/60 flex-shrink-0"
                                />
                                <div className="flex flex-col gap-0.5">
                                    <div className="font-semibold text-foreground">
                                        {t('product.why1Title')}
                                    </div>
                                    <p className="text-muted-foreground text-xs sm:text-sm">
                                        {t('product.why1Desc')}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-4 py-3">
                                <img
                                    src={image2}
                                    alt={t('product.why2Title')}
                                    className="sm:w-16 sm:h-16 w-12 h-12 object-cover rounded-xl border border-border/60 flex-shrink-0"
                                />
                                <div className="flex flex-col gap-0.5">
                                    <div className="font-semibold text-foreground">
                                        {t('product.why2Title')}
                                    </div>
                                    <p className="text-muted-foreground text-xs sm:text-sm">
                                        {t('product.why2Desc')}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-4 py-3">
                                <img
                                    src={image3}
                                    alt={t('product.why3Title')}
                                    className="sm:w-16 sm:h-16 w-12 h-12 object-cover rounded-xl border border-border/60 flex-shrink-0"
                                />
                                <div className="flex flex-col gap-0.5">
                                    <div className="font-semibold text-foreground">
                                        {t('product.why3Title')}
                                    </div>
                                    <p className="text-muted-foreground text-xs sm:text-sm">
                                        {t('product.why3Desc')}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* Mobile */}
            <div className="flex flex-col gap-6 lg:hidden">
                <section className="mt-8 bg-card border border-border/80 p-4 rounded-2xl shadow-xs">
                    <div className="text-sm flex items-center gap-4 border-b border-border/60">
                        <button
                            onClick={() => setTab('detail')}
                            className={`pb-2.5 font-medium px-2 border-b-2 transition-colors ${
                                tab === 'detail'
                                    ? 'border-primary text-primary'
                                    : 'border-transparent text-muted-foreground'
                            }`}
                        >
                            {t('product.detailTab')}
                        </button>
                        <button
                            onClick={() => setTab('description')}
                            className={`pb-2.5 font-medium px-2 border-b-2 transition-colors ${
                                tab === 'description'
                                    ? 'border-primary text-primary'
                                    : 'border-transparent text-muted-foreground'
                            }`}
                        >
                            {t('product.descTab')}
                        </button>
                        <button
                            onClick={() => setTab('reviews')}
                            className={`pb-2.5 font-medium px-2 border-b-2 transition-colors ${
                                tab === 'reviews'
                                    ? 'border-primary text-primary'
                                    : 'border-transparent text-muted-foreground'
                            }`}
                        >
                            {t('product.reviewsTab')}
                        </button>
                    </div>

                    <div className="mt-4 px-1">
                        {tab === 'detail' && (
                            <div className="text-sm text-foreground leading-relaxed break-words flex flex-col gap-3">
                                <div className="flex gap-4">
                                    <span className="font-semibold text-nowrap">
                                        {t('product.categoryLabel')}{' '}
                                    </span>
                                    <div className="flex flex-wrap">
                                        {data?.category &&
                                        data.category.length > 0 ? (
                                            data.category.map((cat, index) => (
                                                <Link
                                                    key={cat._id || index}
                                                    to={`/${valideURLConvert(cat.name)}-${cat._id}`}
                                                    className="hover:underline text-primary font-medium px-2"
                                                >
                                                    {localize(cat, 'name')}
                                                </Link>
                                            ))
                                        ) : (
                                            <span className="italic text-muted-foreground break-words">
                                                {t('common.noData')}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {data?.subCategory &&
                                    data.subCategory.filter(Boolean).length > 0 && (
                                        <div className="flex gap-4">
                                            <span className="font-semibold text-nowrap">
                                                {t('product.subCategoryLabel')}{' '}
                                            </span>
                                            <div className="flex flex-wrap">
                                                {data.subCategory
                                                    .filter(Boolean)
                                                    .map((sub, index) => {
                                                        const primaryCat = data?.category?.[0];
                                                        const subUrl = primaryCat?._id
                                                            ? `/${valideURLConvert(primaryCat.name)}-${primaryCat._id}/${valideURLConvert(sub.name)}-${sub._id}`
                                                            : null;
                                                        return subUrl ? (
                                                            <Link
                                                                key={sub._id || index}
                                                                to={subUrl}
                                                                className="hover:underline text-primary font-medium px-2"
                                                            >
                                                                {localize(sub, 'name')}
                                                            </Link>
                                                        ) : (
                                                            <span
                                                                key={sub._id || index}
                                                                className="text-foreground font-medium px-2"
                                                            >
                                                                {localize(sub, 'name')}
                                                            </span>
                                                        );
                                                    })}
                                            </div>
                                        </div>
                                    )}
                                <div className="flex gap-4">
                                    <span className="font-semibold">
                                        {t('product.statusLabel')}
                                    </span>
                                    {data.stock > 0 ? `${t('product.inStock')} (${data.stock})` : t('product.outOfStock')}
                                </div>
                                <div className="flex gap-4">
                                    <span className="font-semibold">
                                        {t('product.unitLabel')}
                                    </span>
                                    {localize(data, 'unit')}
                                </div>
                            </div>
                        )}
                        {tab === 'description' && (
                            <div className="text-foreground leading-relaxed break-words space-y-2 text-sm">
                                {localize(data, 'description').trim() !== '' ? (
                                    localize(data, 'description')
                                        .split('\n')
                                        .map((line, index) => (
                                            <div
                                                key={index}
                                                className="whitespace-pre-line"
                                            >
                                                {line.trim()}
                                            </div>
                                        ))
                                ) : (
                                    <span className="italic text-muted-foreground">
                                        {t('product.noDescription')}
                                    </span>
                                )}
                            </div>
                        )}
                        {tab === 'reviews' && (
                            <ProductReviews
                                productId={data?._id || productId}
                                productName={localize(data, 'name')}
                            />
                        )}
                    </div>
                </section>

                <div
                    className={`${
                        data?.more_details &&
                        Object.keys(data.more_details).length > 0
                            ? 'flex'
                            : 'hidden'
                    } bg-card border border-border/80 p-4 rounded-2xl shadow-xs flex-col gap-4`}
                >
                    {data?.more_details &&
                        Object.keys(data.more_details).map((element, index) => (
                            <div key={element || index}>
                                <p className="pb-1 font-semibold text-sm text-foreground">
                                    {element}
                                </p>
                                <p className="text-xs text-muted-foreground break-words">
                                    {data.more_details[element]}
                                </p>
                            </div>
                        ))}
                </div>
            </div>

            <div
                className="sm:mt-10 mt-6 lg:mb-4 bg-card border border-border/80 sm:p-6 p-4 shadow-xs rounded-2xl
            flex flex-col gap-4"
            >
                <h2 className="sm:text-xl text-base font-bold text-highlight font-display">
                    {t('product.relatedTitle')}
                </h2>

                <div
                    className={
                        relatedProducts.length > 0
                            ? 'grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 sm:gap-4 gap-3'
                            : 'w-full'
                    }
                >
                    {relatedProducts.length > 0 ? (
                        relatedProducts.map((item) => (
                            <ProductCard key={item._id} data={item} />
                        ))
                    ) : (
                        <NoData message={t('common.noData')} />
                    )}
                </div>
            </div>

            {imageURL && (
                <ViewImage url={imageURL} close={() => setImageURL('')} />
            )}
        </section>
    );
};

export default ProductDisplayPage;
