import type { CommunityPost } from "@/types/community";

// Big headline on the cover photo of AI-published 邻里圈 notes, so the feed
// card says what the note is about at a glance (小红书-style cover text).
// Drawn by the page, not baked into the image: it works on any photo, and the
// text sits on a solid colour block, so it stays readable on light or dark
// photos alike. Text = the title's hook, the part before "｜".

const STYLES = {
    SAFETY_ALERT: 'bg-red-600 text-white',
    NOTICE: 'bg-yellow-300 text-neutral-900',
    MOMENT: 'bg-white text-rose-600',
} as const;

export const coverHeadlineText = (title?: string): string => {
    if (!title) return '';
    const hook = title.split(/[｜|]/)[0].trim();
    return hook || title.trim();
};

export const CoverHeadline = ({ post }: { post: CommunityPost }) => {
    const text = coverHeadlineText(post.title);
    if (!text) return null;
    const kind = post.factData?.factType === 'SAFETY_ALERT' ? 'SAFETY_ALERT'
        : (post.postType as string) === 'MOMENT' ? 'MOMENT' : 'NOTICE';
    return (
        <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/55 via-black/20 to-transparent px-2.5 pb-6 pt-10"
            data-cover-headline
        >
            <p className="text-[17px] font-black leading-[1.45] line-clamp-3 break-words">
                <span className={`${STYLES[kind]} rounded-md px-1.5 py-0.5 shadow-md [box-decoration-break:clone] [-webkit-box-decoration-break:clone]`}>
                    {text}
                </span>
            </p>
        </div>
    );
};
