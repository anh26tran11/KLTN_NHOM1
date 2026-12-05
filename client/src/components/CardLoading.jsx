import React from 'react';

const CardLoading = () => {
    return (
        <div className="border border-border/70 rounded-2xl bg-card animate-pulse overflow-hidden shadow-2xs">
            <div className="w-full aspect-square sm:aspect-[4/3] overflow-hidden">
                <div className="w-full h-full bg-muted"></div>
            </div>
            <div className="p-3.5 flex flex-col gap-2.5">
                <div className="h-4 bg-muted rounded-lg w-4/5"></div>
                <div className="h-4 bg-muted rounded-lg w-3/5"></div>
                <div className="h-5 bg-muted rounded-lg w-24 mt-1"></div>
                <div className="h-10 bg-muted rounded-xl w-full mt-1"></div>
            </div>
        </div>
    );
};

export default CardLoading;
