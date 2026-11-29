import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { Slot } from 'radix-ui';

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-transparent text-sm font-semibold whitespace-nowrap transition-all outline-none select-none focus-visible:ring-3 focus-visible:ring-primary-200 active:translate-y-px disabled:pointer-events-none disabled:opacity-55 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          'bg-primary-600 text-white shadow-primary hover:bg-primary-700',
        secondary:
          'border-line-strong bg-surface text-ink-700 shadow-xs hover:bg-surface-2 hover:text-ink-900',
        outline:
          'border-line-strong bg-transparent text-ink-700 hover:bg-surface-2 hover:text-ink-900',
        ghost: 'text-ink-600 hover:bg-surface-2 hover:text-ink-900',
        destructive:
          'bg-danger-100 text-danger-600 hover:bg-danger-200 focus-visible:ring-danger-200',
        danger: 'bg-danger-600 text-white hover:bg-danger-700',
        link: 'text-primary-600 underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-3.5',
        xs: 'h-7 gap-1 rounded-xs px-2 text-xs [&_svg:not([class*="size-"])]:size-3',
        sm: 'h-8 gap-1 rounded-sm px-2.5 text-sm [&_svg:not([class*="size-"])]:size-3.5',
        lg: 'h-11 gap-2 px-5 text-base',
        icon: 'size-9',
        'icon-sm': 'size-8 rounded-sm',
        'icon-xs': 'size-7 rounded-xs [&_svg:not([class*="size-"])]:size-3.5',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot.Root : 'button';

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
