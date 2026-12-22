import * as React from 'react';
import Link from 'next/link';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
    [
        'inline-flex items-center justify-center gap-2 rounded-md font-semibold transition',
        'outline-none focus-visible:ring-2 focus-visible:ring-blue-300',
        'disabled:cursor-not-allowed disabled:opacity-60',
    ],
    {
        variants: {
            variant: {
                /** 主要な操作 */
                primary: 'bg-blue-600 text-white shadow-sm hover:bg-blue-700',
                /** 会費に関する操作 */
                accent: 'bg-indigo-600 text-white shadow-sm hover:bg-indigo-700',
                /** 取り込みなどの追加操作 */
                success: 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700',
                /** 補助的な操作・画面遷移 */
                secondary: 'border border-gray-200 bg-white text-gray-700 shadow-sm hover:border-gray-300',
                /** 削除などの取り消せない操作 */
                danger: 'border border-red-200 text-red-700 hover:bg-red-50',
                /** 枠のない操作 */
                ghost: 'text-gray-700 hover:bg-gray-200',
                /** 枠のない主要な操作 */
                ghostPrimary: 'text-blue-600 hover:bg-blue-100',
            },
            size: {
                xs: 'px-3 py-1 text-xs',
                sm: 'px-3 py-2 text-sm',
                md: 'px-4 py-2 text-sm',
                lg: 'px-6 py-2 text-base',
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
