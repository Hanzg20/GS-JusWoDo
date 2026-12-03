import { cn } from "@/lib/utils";

// Red rubber-stamp shown on 邻里圈 posts whose expiresAt has passed.
// Purely decorative: the post stays readable underneath.
export const ExpiredStamp = ({ isZh, size = 'md', className }: { isZh: boolean; size?: 'md' | 'lg'; className?: string }) => (
    <div
        data-expired-stamp
        aria-label={isZh ? '已过期' : 'Expired'}
        className={cn(
            'pointer-events-none select-none rounded-full border-[3px] border-red-600/80 text-red-600/85 bg-white/70 backdrop-blur-[1px]',
            'flex items-center justify-center -rotate-[16deg] shadow-sm',
            size === 'lg' ? 'w-24 h-24' : 'w-16 h-16',
            className,
        )}
    >
        <div className={cn(
            'rounded-full border border-red-600/70 flex flex-col items-center justify-center leading-none',
            size === 'lg' ? 'w-[84px] h-[84px]' : 'w-[54px] h-[54px]',
        )}>
            <span className={cn('font-black tracking-wider', size === 'lg' ? 'text-xl' : 'text-[13px]')}>
                {isZh ? '已过期' : 'EXPIRED'}
            </span>
            {isZh && <span className={cn('font-bold tracking-[0.15em] mt-1', size === 'lg' ? 'text-[9px]' : 'text-[6px]')}>EXPIRED</span>}
        </div>
    </div>
);
