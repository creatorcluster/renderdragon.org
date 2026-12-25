import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * Compact information button that reveals help in the shadcn tooltip.
 * Hover and focus open it on desktop; tapping opens it on touch screens.
 */
export function InfoTip({
  children,
  label = 'More information',
  side = 'top',
  className,
}: {
  children: ReactNode;
  label?: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && triggerRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <Tooltip open={open} onOpenChange={setOpen} delayDuration={120}>
      <TooltipTrigger asChild>
        <button
          ref={triggerRef}
          type="button"
          aria-label={label}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }}
          className={cn(
            'inline-flex h-6 w-6 shrink-0 items-center justify-center border border-border/70 bg-muted/40 text-muted-foreground shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.04)] transition-[color,background-color,border-color,transform] duration-150 hover:border-primary/60 hover:bg-primary/15 hover:text-primary active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-1 focus-visible:ring-offset-card data-[state=delayed-open]:border-primary/60 data-[state=instant-open]:border-primary/60 data-[state=delayed-open]:bg-primary/15 data-[state=instant-open]:bg-primary/15 data-[state=delayed-open]:text-primary data-[state=instant-open]:text-primary data-[state=open]:border-primary/60 data-[state=open]:bg-primary/15 data-[state=open]:text-primary',
            className,
          )}
        >
          <IconInfoCircle className="h-3.5 w-3.5" stroke={2} aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side} sideOffset={10} collisionPadding={12}>
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
