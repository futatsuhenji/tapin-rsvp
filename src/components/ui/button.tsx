import * as React from 'react';
import Link from 'next/link';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
    [
        'inline-flex items-center justify-center gap-2 rounded-md font-bold whitespace-nowrap transition-colors',
        // 強制カラーでは背景色が消えるため、透明な枠線でボタンの形を示す
        'border border-transparent',
        'outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background',
        'disabled:cursor-not-allowed disabled:opacity-50',
    ],
    {
        variants: {
            variant: {
                /** 主要な操作（1つの領域に1つまで） */
                primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
                /** 補助的な操作・画面遷移 */
                secondary: 'border-input bg-card text-foreground hover:bg-muted',
                /** 削除などの取り消せない操作 */
                danger: 'text-destructive hover:bg-absent-soft',
                /** 枠のない操作 */
                ghost: 'text-primary hover:bg-accent',
            },
            size: {
                xs: 'min-h-8 px-2.5 py-1 text-xs',
                sm: 'min-h-9 px-3 py-1.5 text-sm',
                md: 'min-h-11 px-5 py-2 text-sm',
                lg: 'min-h-12 px-6 py-2 text-base',
            },
        },
        defaultVariants: {
            variant: 'primary',
            size: 'md',
        },
    },
);

type ButtonStyle = VariantProps<typeof buttonVariants>;

function Button({ className, variant, size, type = 'button', ...properties }: React.ComponentProps<'button'> & ButtonStyle) {
    return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...properties} />;
}

/** ボタンの見た目をしたリンク */
function ButtonLink({ className, variant = 'secondary', size, ...properties }: React.ComponentProps<typeof Link> & ButtonStyle) {
    return <Link className={cn(buttonVariants({ variant, size }), className)} {...properties} />;
}

export { Button, ButtonLink, buttonVariants };
