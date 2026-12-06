'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { XIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

function Dialog({
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
    return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
    return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
    return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
    return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

const DIALOG_MAX_W_TOKEN_REGEX = /^(?:[a-z0-9-]+:)*(?:max-w-|min-w-)[^\s]+$/;
const UNPREFIXED_MAX_W_REGEX = /^max-w-[^\s]+$/;

function splitDialogClasses(className?: string) {
    if (!className) {
        return { outerSizeClasses: '', innerClasses: '', hasBaseMaxW: false };
    }
    const tokens = className.trim().split(/\s+/).filter(Boolean);
    const outerTokens: string[] = [];
    const innerTokens: string[] = [];
    let hasBaseMaxW = false;

    for (const token of tokens) {
        if (DIALOG_MAX_W_TOKEN_REGEX.test(token)) {
            outerTokens.push(token);
            if (UNPREFIXED_MAX_W_REGEX.test(token)) {
                hasBaseMaxW = true;
            }
        } else if (!/^(?:[a-z0-9-]+:)*w-(?:full|\[95vw\])$/.test(token)) {
            innerTokens.push(token);
        }
    }

    return {
        outerSizeClasses: outerTokens.join(' '),
        innerClasses: innerTokens.join(' '),
        hasBaseMaxW,
    };
}

function DialogOverlay({
    className,
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
    return (
        <DialogPrimitive.Overlay
            data-slot="dialog-overlay"
            className={cn(
                'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/60 backdrop-blur-xs',
                className
            )}
            {...props}
        />
    );
}

function DialogContent({
    className,
    children,
    showCloseButton = true,
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
    showCloseButton?: boolean;
}) {
    const { outerSizeClasses, innerClasses, hasBaseMaxW } =
        splitDialogClasses(className);

    return (
        <DialogPortal data-slot="dialog-portal">
            <DialogOverlay />
            <DialogPrimitive.Content
                data-slot="dialog-content"
                className={cn(
                    'data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 w-[calc(100%-2.25rem)] translate-x-[-50%] translate-y-[-50%] overflow-visible bg-transparent border-0 p-0 shadow-none duration-200 outline-none',
                    !hasBaseMaxW && 'max-w-lg',
                    outerSizeClasses
                )}
                {...props}
            >
                {showCloseButton && (
                    <DialogPrimitive.Close
                        data-slot="dialog-close"
                        title="Đóng (Esc)"
                        aria-label="Đóng"
                        className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-50 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-card border-2 border-border text-foreground hover:text-rose-500 hover:border-rose-500/50 flex items-center justify-center shadow-2xl transition-all duration-150 hover:scale-110 active:scale-95 cursor-pointer focus:outline-hidden disabled:pointer-events-none"
                    >
                        <XIcon className="size-5" />
                        <span className="sr-only">Đóng</span>
                    </DialogPrimitive.Close>
                )}
                <div
                    data-slot="dialog-panel"
                    className={cn(
                        'bg-card text-card-foreground grid w-full gap-4 rounded-xl border border-border p-4 sm:p-6 shadow-2xl max-h-[calc(100dvh-3rem)] overflow-y-auto scrollbarCustom',
                        innerClasses
                    )}
                >
                    {children}
                </div>
            </DialogPrimitive.Content>
        </DialogPortal>
    );
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
    return (
        <div
            data-slot="dialog-header"
            className={cn(
                'flex flex-col gap-2 text-center sm:text-left',
                className
            )}
            {...props}
        />
    );
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
    return (
        <div
            data-slot="dialog-footer"
            className={cn(
                'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end',
                className
            )}
            {...props}
        />
    );
}

function DialogTitle({
    className,
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
    return (
        <DialogPrimitive.Title
            data-slot="dialog-title"
            className={cn('text-lg leading-none font-semibold', className)}
            {...props}
        />
    );
}

function DialogDescription({
    className,
    ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
    return (
        <DialogPrimitive.Description
            data-slot="dialog-description"
            className={cn('text-muted-foreground text-sm', className)}
            {...props}
        />
    );
}

export {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogOverlay,
    DialogPortal,
    DialogTitle,
    DialogTrigger,
};
