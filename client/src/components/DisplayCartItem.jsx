import React from 'react';
import { createPortal } from 'react-dom';
import { useGlobalContext } from '../provider/GlobalProvider';
import { useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { FaCaretRight } from 'react-icons/fa';
import { DisplayPriceInVND } from '../utils/DisplayPriceInVND';
import { pricewithDiscount } from '../utils/PriceWithDiscount';
import AddToCartButton from './AddToCartButton';
import imageEmpty from '../assets/empty_cart.webp';
import Divider from './Divider';
import { valideURLConvert } from '../utils/valideURLConvert';
import GlareHover from './GlareHover';
import { useLanguage } from '../context/LanguageContext';

const DisplayCartItem = ({ close }) => {
    const { t, localize } = useLanguage();
    const { notDiscountTotalPrice, totalPrice, totalQty } = useGlobalContext();
    const cartItem = useSelector((state) => state.cartItem.cart);
    const user = useSelector((state) => state.user);
    const navigate = useNavigate();

    const redirectToCheckoutPage = () => {
        if (user?._id) {
            navigate('/checkout');
            if (close) {
                close();
            }
            return;
        }
        toast.error(t('cart.loginToOrder'));
    };

    const scrollToTop = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    return createPortal(
        <section
            data-modal="true"
            onClick={close}
            className="bg-black/60 backdrop-blur-xs fixed inset-0 z-[60]"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className="bg-card border-l border-border/80 shadow-2xl w-full max-w-md min-h-screen max-h-screen ml-auto p-4 sm:p-5 text-foreground flex flex-col"
            >
                <div className="flex items-center pb-3 gap-3 justify-between border-b border-border/60">
                    <h2 className="font-bold text-highlight font-display text-lg">
                        {t('cart.drawerTitle', { count: totalQty })}
                    </h2>
                    <div className="flex items-center gap-3">
                        <Link
                            to={'/cart'}
                            onClick={close}
                            className="flex items-center gap-1 text-primary hover:underline text-sm font-semibold"
                        >
                            {t('common.seeAll')}
                            <span>
                                <FaCaretRight className="text-xs" />
                            </span>
                        </Link>
                        <button
                            type="button"
                            onClick={close}
                            aria-label={t('cart.closeAria')}
                            className="h-8 w-8 rounded-full hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                        >
                            ✕
                        </button>
                    </div>
                </div>

                <div
                    className={`${
                        cartItem[0]
                            ? 'flex-1 overflow-hidden'
                            : 'justify-center flex-1'
                    } flex flex-col pt-3`}
                >
                    {/* Display Items */}
                    {cartItem[0] ? (
                        <div className="flex flex-col h-full overflow-hidden">
                            {(notDiscountTotalPrice - totalPrice > 0) && (
                                <div className="flex items-center justify-between px-3.5 py-2 bg-primary/10 border border-primary/20 text-xs font-semibold rounded-xl text-primary mb-3">
                                    <p>{t('cart.savedLabel')}</p>
                                    <p className="font-bold">
                                        {DisplayPriceInVND(
                                            notDiscountTotalPrice - totalPrice
                                        )}
                                    </p>
                                </div>
                            )}

                            <div className="flex-1 overflow-y-auto space-y-3 pr-1 custom-scrollbar">
                                {cartItem.map((item, index) => {
                                    return (
                                        <div
                                            key={
                                                item?._id +
                                                    'cartItemDisplay' ||
                                                index
                                            }
                                            className="flex items-center gap-3 p-2.5 rounded-xl border border-border/70 bg-background/50"
                                        >
                                            <div className="w-16 h-16 min-w-16 rounded-xl border border-border/70 overflow-hidden flex-shrink-0">
                                                <img
                                                    src={
                                                        item?.productId
                                                            ?.image[0]
                                                    }
                                                    alt={item?.productId?.name}
                                                    onClick={() => {
                                                        const product =
                                                            item?.productId;
                                                        const url = `/product/${valideURLConvert(
                                                            product.name
                                                        )}-${product._id}`;
                                                        navigate(url);
                                                        close();
                                                        scrollToTop();
                                                    }}
                                                    className="object-cover w-full h-full cursor-pointer hover:scale-105 transition-transform"
                                                />
                                            </div>
                                            <div className="flex-1 min-w-0 text-xs sm:text-sm flex flex-col gap-0.5">
                                                <p className="font-semibold text-foreground truncate">
                                                    {localize(item?.productId, 'name')}
                                                </p>
                                                <p className="text-muted-foreground text-xs">
                                                    {localize(item?.productId, 'unit')}
                                                </p>
                                                <p className="font-bold text-primary">
                                                    {DisplayPriceInVND(
                                                        pricewithDiscount(
                                                            item?.productId
                                                                ?.price,
                                                            item?.productId
                                                                ?.discount
                                                        ) +
                                                            (item?.selectedOptions?.reduce(
                                                                (sum, opt) =>
                                                                    sum +
                                                                    (opt.priceModifier ||
                                                                        0),
                                                                0
                                                            ) || 0)
                                                    )}
                                                </p>
                                            </div>
                                            <div className="flex-shrink-0 w-28 sm:w-[116px]">
                                                <AddToCartButton
                                                    data={item?.productId}
                                                    cartItemRow={item}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="bg-background/80 border border-border/70 p-3.5 rounded-xl mt-3 space-y-1.5 text-xs sm:text-sm">
                                <div className="flex justify-between text-muted-foreground">
                                    <span>{t('cart.totalQty')}</span>
                                    <span>{totalQty} {t('common.dishes')}</span>
                                </div>
                                <div className="flex justify-between font-bold text-foreground pt-1 border-t border-border/60">
                                    <span>{t('cart.totalLabel')}</span>
                                    <span className="text-primary text-base font-bold">
                                        {DisplayPriceInVND(totalPrice)}
                                    </span>
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="h-full flex flex-col justify-center items-center gap-4 py-8">
                            <img
                                src={imageEmpty}
                                alt={t('cart.emptyMsg')}
                                className="w-40 h-40 object-contain opacity-60"
                            />
                            <p className="text-muted-foreground text-sm font-medium">
                                {t('cart.emptyMsg')}
                            </p>
                            <Link
                                onClick={close}
                                to={'/'}
                                className="bg-primary hover:bg-primary/90 text-primary-foreground px-6 py-2.5 rounded-xl font-semibold shadow-xs transition-all hover:scale-105 active:scale-95 text-sm"
                            >
                                {t('cart.shopNow')}
                            </Link>
                        </div>
                    )}
                </div>

                {cartItem[0] && (
                    <div
                        onClick={redirectToCheckoutPage}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground px-5 py-3 mt-3 font-semibold text-sm
                        rounded-xl flex items-center justify-between shadow-xs cursor-pointer transition-all hover:scale-[1.01] active:scale-[0.99]"
                    >
                        <div className="font-bold text-base">{DisplayPriceInVND(totalPrice)}</div>
                        <button
                            className="flex items-center gap-1 font-semibold"
                        >
                            {t('cart.proceedOrder')}
                            <FaCaretRight className="text-sm" />
                        </button>
                    </div>
                )}
            </div>
        </section>,
        document.body
    );
};

export default DisplayCartItem;
