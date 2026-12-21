import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { IconInfo } from './PixelIcon';

/**
 * Small information button that reveals help in the shadcn tooltip.
 * The tooltip itself animates and uses the site popover/chamfer tokens.
 * Hover and focus open it on desktop; tapping toggles it on touch screens.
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
            'inline-flex h-6 w-6 shrink-0 items-center justify-center border border-transparent text-muted-foreground transition-colors duration-150 hover:border-border hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring data-[state=delayed-open]:border-border data-[state=delayed-open]:bg-accent data-[state=delayed-open]:text-foreground data-[state=instant-open]:border-border data-[state=instant-open]:bg-accent data-[state=instant-open]:text-foreground lg:h-5 lg:w-5',
            className,
          )}
        >
          <IconInfo className="h-3.5 w-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent
        side={side}
        sideOffset={6}
        collisionPadding={12}
        className="max-w-[290px] text-xs leading-relaxed"
      >
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
