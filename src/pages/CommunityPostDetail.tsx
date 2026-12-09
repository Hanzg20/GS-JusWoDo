import { useEffect, useState, useRef } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useCommunityPostStore } from "@/stores/communityPostStore";
import { motion, AnimatePresence } from "framer-motion";
import { useAuthStore } from "@/stores/authStore";
import { useConfigStore } from "@/stores/configStore";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, MapPin, Clock, Heart, MessageCircle, Share2, MoreVertical, Briefcase, Trash2, Edit2, Shield, Calendar, Bookmark, ChevronLeft, ChevronRight, Send, X, Ban, Home, CalendarX2, RotateCcw, Pin, Eye, EyeOff } from "lucide-react";
import { shareImageUrl } from "@/lib/imageUrl";
import { isSuperAdmin, adminSetPostStatus, adminSetPostPinned, adminSetCommentHidden } from "@/lib/adminActions";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { CommunityPostType, FACT_TYPE_CONFIG, ConsensusVoteType, isPostExpired } from "@/types/community";
import { ExpiredStamp } from "@/components/Community/ExpiredStamp";
import { ShareSheet } from "@/components/common/ShareSheet";
import { ReportDialog } from "@/components/common/ReportDialog";
import { LitePost } from "@/components/Community/LitePost";
import { MediaEmbed } from "@/components/Community/MediaEmbed";
import { HashtagText } from "@/components/Community/HashtagText";
import { ConsensusBar } from "@/components/Community/ConsensusBar";
import { FactVoteButtons } from "@/components/Community/FactVoteButtons";
import { UserLevelBadge } from "@/components/Community/UserLevelBadge";
import { CommentItem } from "@/components/Community/CommentItem";
import { checkGrokContentSafety } from "@/lib/grokContentModeration";
import { parseEmbedLink } from "@/lib/embedUtils";
import { userRepository } from "@/services/repositories/supabase/UserRepository";
import { updateOpenGraphTags, configWxShare, isWeChatBrowser } from "@/lib/wechatShare";
import { RichTextContent } from "@/components/Community/RichTextContent";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { promptLogin } from "@/components/common/LoginRequired";
import { isWeChatMiniProgramWebview } from "@/lib/wechatShare";
import { thumbUrl } from "@/lib/imageUrl";
import { trackPage } from "@/lib/pageStats";
import { htmlToPlainText, plainTextExcerpt } from "@/lib/htmlText";

const CommunityPostDetail = () => {
    const { id } = useParams<{ id: string }>();
    useEffect(() => { trackPage('post', id); }, [id]);
    const navigate = useNavigate();
    const {
        currentPost,
        currentPostComments,
        isLoadingDetail,
        fetchPostDetail,
        likePost,
        unlikePost,
        addComment,
        deletePost,
        setPostExpired,
        voteOnFact,
        savePost,
        unsavePost,
        likeComment,
        unlikeComment
    } = useCommunityPostStore();
    const { currentUser } = useAuthStore();
    const { language } = useConfigStore();

    const [commentText, setCommentText] = useState("");
    const [isSubmittingComment, setIsSubmittingComment] = useState(false);
    const [isShareOpen, setIsShareOpen] = useState(false);
    const [currentImageIndex, setCurrentImageIndex] = useState(0);
    const [isLikeAnimating, setIsLikeAnimating] = useState(false);
    const [isFollowingAuthor, setIsFollowingAuthor] = useState(false);
    const [isFollowLoading, setIsFollowLoading] = useState(false);
    const commentInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (id) {
            fetchPostDetail(id);
        }
    }, [id, fetchPostDetail]);

    // The header's "关注" button previously had no onClick at all — this
    // loads the real follow state once we know both who's viewing and
    // whose post it is.
    useEffect(() => {
        if (!currentUser?.id || !currentPost?.authorId || currentUser.id === currentPost.authorId) {
            setIsFollowingAuthor(false);
            return;
        }
        userRepository.isFollowing(currentUser.id, currentPost.authorId)
            .then(setIsFollowingAuthor)
            .catch(console.error);
    }, [currentUser?.id, currentPost?.authorId]);

    // A visitor arriving via a shared card/Moments link lands here with no
    // real in-app history — `history.state.idx` is 0 for the SPA's initial
    // entry (react-router's own bookkeeping), vs >0 once they've navigated
    // somewhere inside the app. `navigate(-1)` for the former either does
    // nothing or exits back to WeChat's own previous screen, stranding them
    // with no way back into the site — fall back to the post's parent
    // feature (邻里圈) instead.
    const handleBack = () => {
        const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (idx > 0) {
            navigate(-1);
        } else {
            navigate('/community');
        }
    };

    const handleFollowAuthor = async () => {
        if (!currentUser) {
            promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please login first');
            return;
        }
        if (!currentPost || currentUser.id === currentPost.authorId || isFollowLoading) return;

        setIsFollowLoading(true);
        try {
            if (isFollowingAuthor) {
                await userRepository.unfollowUser(currentUser.id, currentPost.authorId);
                setIsFollowingAuthor(false);
            } else {
                await userRepository.followUser(currentUser.id, currentPost.authorId);
                setIsFollowingAuthor(true);
            }
        } catch (error: any) {
            toast.error(error.message || (language === 'zh' ? '操作失败' : 'Action failed'));
        } finally {
            setIsFollowLoading(false);
        }
    };

    // 配置微信分享和 Open Graph 标签
    useEffect(() => {
        if (!currentPost) return;

        const embed = currentPost.mediaUrl ? parseEmbedLink(currentPost.mediaUrl) : null;
        const shareImage = shareImageUrl(currentPost.images?.[0] || embed?.thumbnailUrl);

        const shareData = {
            title: currentPost.title || plainTextExcerpt(currentPost.content, 30),
            description: plainTextExcerpt(currentPost.content, 100),
            imageUrl: shareImage,
            url: window.location.href
        };

        // 更新 Open Graph 标签 (对 Twitter/Facebook 等有效)
        updateOpenGraphTags(shareData);

        // 如果在微信浏览器中，配置微信 JS-SDK 分享
        if (isWeChatBrowser()) {
            configWxShare(shareData);
        }
    }, [currentPost]);

    // Loading skeleton - Instagram style
    if (isLoadingDetail || !currentPost) {
        return (
            <div className="min-h-screen bg-black">
                {/* Header skeleton */}
                <div className="fixed top-0 left-0 right-0 z-50 bg-black/80 backdrop-blur-xl">
                    <div className="flex items-center justify-between px-4 py-3">
                        <Skeleton className="h-8 w-8 rounded-full bg-white/10" />
                        <Skeleton className="h-4 w-24 bg-white/10" />
                        <Skeleton className="h-8 w-8 rounded-full bg-white/10" />
                    </div>
                </div>
                {/* Image skeleton */}
                <div className="pt-14">
                    <Skeleton className="aspect-square w-full bg-white/5" />
                </div>
                {/* Content skeleton */}
                <div className="p-4 space-y-4">
                    <div className="flex items-center gap-3">
                        <Skeleton className="h-10 w-10 rounded-full bg-white/10" />
                        <Skeleton className="h-4 w-32 bg-white/10" />
                    </div>
                    <Skeleton className="h-4 w-full bg-white/10" />
                    <Skeleton className="h-4 w-2/3 bg-white/10" />
                </div>
            </div>
        );
    }

    const getTimeAgo = (dateString: string) => {
        const now = new Date();
        const past = new Date(dateString);
        const diffMs = now.getTime() - past.getTime();
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

        if (diffHours < 1) return language === 'zh' ? '刚刚' : 'Just now';
        if (diffHours < 24) return language === 'zh' ? `${diffHours}小时前` : `${diffHours}h`;
        const days = Math.floor(diffHours / 24);
        if (days < 7) return language === 'zh' ? `${days}天前` : `${days}d`;
        return language === 'zh' ? `${Math.floor(days / 7)}周前` : `${Math.floor(days / 7)}w`;
    };

    const handleLike = async () => {
        if (!currentUser) return promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please login first');

        // Trigger animation
        setIsLikeAnimating(true);
        setTimeout(() => setIsLikeAnimating(false), 300);

        if (currentPost.isLikedByMe) {
            await unlikePost(currentPost.id, currentUser.id);
        } else {
            await likePost(currentPost.id, currentUser.id);
        }
    };

    const handleDoubleTapLike = () => {
        // Logged out: handleLike() shows the 去登录 prompt (same as the feed
        // card's double-tap) instead of silently doing nothing.
        if (!currentUser || !currentPost.isLikedByMe) {
            handleLike();
        }
    };

    const handleSubmitComment = async () => {
        if (!currentUser) return promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please login first');
        if (!commentText.trim()) return;

        setIsSubmittingComment(true);
        try {
            const check = await checkGrokContentSafety(currentUser.id, commentText);
            if (check.flagged) {
                toast.error(check.reason || (language === 'zh' ? '评论包含敏感或违规信息' : 'Comment contains restricted text'));
                setIsSubmittingComment(false);
                return;
            }
            await addComment(currentUser.id, {
                postId: currentPost.id,
                content: commentText
            });
            setCommentText("");
            toast.success(language === 'zh' ? "评论已发布" : "Comment posted");
        } catch (error) {
            toast.error(language === 'zh' ? "评论失败" : "Failed to comment");
        } finally {
            setIsSubmittingComment(false);
        }
    };

    const handleDelete = async () => {
        if (!confirm(language === 'zh' ? "确定要删除这条动态吗？删除后不可恢复。" : "Delete this post? This cannot be undone.")) return;
        try {
            await deletePost(currentPost.id);
            toast.success(language === 'zh' ? "动态已删除" : "Post deleted");
            navigate('/community');
        } catch (error) {
            toast.error(language === 'zh' ? "删除失败" : "Failed to delete");
        }
    };

    const handleToggleExpired = async () => {
        const zh = language === 'zh';
        const makeExpired = !isPostExpired(currentPost);
        try {
            await setPostExpired(currentPost.id, makeExpired);
            toast.success(makeExpired ? (zh ? '已标记为已失效' : 'Marked as expired') : (zh ? '已取消失效标记' : 'Expired mark removed'));
        } catch (error) {
            console.error(error);
            toast.error(zh ? '操作失败，请重试' : 'Something went wrong, please try again');
        }
    };

    const handleConvertToService = () => {
        navigate(`/publish?from_post=${currentPost.id}`);
    };

    const handleBlockAuthor = async () => {
        if (!currentUser) {
            promptLogin(navigate, language === 'zh', language === 'zh' ? '登录后才能拉黑' : 'Log in to block users');
            return;
        }
        if (!currentPost?.authorId) return;
        try {
            await userRepository.blockUser(currentUser.id, currentPost.authorId);
            toast.success(language === 'zh' ? '已拉黑该作者' : 'Author blocked');
            navigate('/community');
        } catch (err: any) {
            toast.error(err.message || 'Action failed');
        }
    };

    const handleVote = async (voteType: ConsensusVoteType) => {
        if (!currentUser) {
            promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please login first');
            return;
        }
        await voteOnFact(currentPost.id, currentUser.id, voteType);
    };

    const handleSave = async () => {
        if (!currentUser) {
            promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please login first');
            return;
        }
        if (currentPost.isSavedByMe) {
            await unsavePost(currentPost.id, currentUser.id);
            toast.success(language === 'zh' ? '已取消收藏' : 'Unsaved');
        } else {
            await savePost(currentPost.id, currentUser.id);
            toast.success(language === 'zh' ? '已收藏' : 'Saved');
        }
    };

    const focusCommentInput = () => {
        commentInputRef.current?.focus();
    };

    const isOwner = currentUser?.id === currentPost.authorId;
    const isAdmin = isSuperAdmin(currentUser);
    const handleAdminToggleHidden = async () => {
        const hide = currentPost.status !== 'HIDDEN';
        try {
            await adminSetPostStatus(currentPost.id, hide ? 'HIDDEN' : 'ACTIVE');
            toast.success(hide ? '已隐藏，访客看不到了（可恢复）' : '已恢复显示');
            fetchPostDetail(currentPost.id);
        } catch (error) {
            console.error(error);
            toast.error('操作失败');
        }
    };
    const handleAdminTogglePin = async () => {
        try {
            await adminSetPostPinned(currentPost.id, !currentPost.isPinned);
            toast.success(currentPost.isPinned ? '已取消置顶' : '已置顶');
            fetchPostDetail(currentPost.id);
        } catch (error) {
            console.error(error);
            toast.error('操作失败');
        }
    };
    const handleAdminToggleComment = async (comment: { id: string; isHidden?: boolean }) => {
        try {
            await adminSetCommentHidden(comment.id, !comment.isHidden);
            toast.success(comment.isHidden ? '评论已恢复' : '评论已隐藏（可恢复）');
            fetchPostDetail(currentPost.id);
        } catch (error) {
            console.error(error);
            toast.error('操作失败');
        }
    };
    const adminEditItem = (
        <LitePost
            postId={currentPost.id}
            initialData={{
                content: currentPost.content,
                images: currentPost.images,
                price: currentPost.priceHint,
                postType: currentPost.postType,
                nodeId: currentPost.nodeId,
                expiresAt: currentPost.expiresAt
            }}
            trigger={
                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm">
                    <Edit2 className="w-4 h-4" /> 编辑（管理员）
                </DropdownMenuItem>
            }
        />
    );
    const expired = isPostExpired(currentPost);
    const expiredMenuItem = (
        <DropdownMenuItem onClick={handleToggleExpired} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm" data-toggle-expired>
            {expired
                ? <><RotateCcw className="w-4 h-4" /> {language === 'zh' ? '取消已失效' : 'Undo expired'}</>
                : <><CalendarX2 className="w-4 h-4" /> {language === 'zh' ? '标记为已失效' : 'Mark as expired'}</>}
        </DropdownMenuItem>
    );
    const hasImages = currentPost.images && currentPost.images.length > 0;
    const hasVideo = currentPost.mediaUrl && parseEmbedLink(currentPost.mediaUrl);
    const totalSlides = (hasImages ? currentPost.images!.length : 0) + (hasVideo ? 1 : 0);

    // Get share image
    const embed = currentPost.mediaUrl ? parseEmbedLink(currentPost.mediaUrl) : null;
    const effectiveImageUrl = hasImages ? currentPost.images![0] : embed?.thumbnailUrl;

    return (
        <div className="min-h-screen bg-background pb-24">
            {/* Immersive Header - Xiaohongshu style */}
            <div className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-xl transition-all border-b border-border/10">
                <div className="flex items-center justify-between px-3 py-1.5 max-w-lg mx-auto h-12">
                    <div className="flex items-center gap-0.5 shrink-0">
                        <Button variant="ghost" size="icon" onClick={handleBack} className="h-8 w-8 rounded-full hover:bg-muted">
                            <ChevronLeft className="w-6 h-6" />
                        </Button>
                        {/* No brand/home link here — the bottom action bar's 首页
                            button already gives shared-link visitors a way home. */}
                    </div>

                    <div className="flex items-center gap-2 flex-grow mx-2">
                        <div
                            className="flex items-center gap-2 min-w-0 cursor-pointer"
                            onClick={() => navigate(`/user/${currentPost.authorId}`)}
                        >
                            <Avatar className="w-8 h-8 border border-white shadow-sm">
                                <AvatarImage src={currentPost.author?.avatar && thumbUrl(currentPost.author.avatar, 96)} />
                                <AvatarFallback>{currentPost.author?.name?.charAt(0)}</AvatarFallback>
                            </Avatar>
                            <div className="flex flex-col min-w-0">
                                <span className="font-black text-xs truncate leading-tight">{currentPost.author?.name}</span>
                                {currentPost.author?.levelIcon && (
                                    <span className="text-[9px] text-primary font-bold">{currentPost.author.levelIcon} Explorer</span>
                                )}
                            </div>
                        </div>
                        {/* Follow is hidden in the Mini Program — review treats it as 社交. */}
                        {!isOwner && !isWeChatMiniProgramWebview() && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleFollowAuthor}
                                disabled={isFollowLoading}
                                className={`ml-auto h-6 rounded-full px-3 text-[10px] font-black ${isFollowingAuthor
                                    ? 'bg-muted text-foreground border-transparent'
                                    : 'border-primary text-primary hover:bg-primary/5'
                                    }`}
                            >
                                {isFollowingAuthor
                                    ? (language === 'zh' ? '已关注' : 'Following')
                                    : (language === 'zh' ? '关注' : 'Follow')}
                            </Button>
                        )}
                    </div>

                    <div className="flex items-center gap-1">
                        <ShareSheet
                            title={currentPost.title || "分享内容"}
                            content={htmlToPlainText(currentPost.content)}
                            url={window.location.href}
                            imageUrl={currentPost.images?.[0]}
                            authorName={currentPost.author?.name}
                            authorAvatar={currentPost.author?.avatar}
                            nativeShareReady
                            trigger={
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                                    <Share2 className="w-4 h-4" />
                                </Button>
                            }
                        />
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full">
                                    <MoreVertical className="w-4 h-4" />
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="rounded-2xl min-w-[160px] p-2">
                                {isOwner ? (
                                    <>
                                        <LitePost
                                            postId={currentPost.id}
                                            initialData={{
                                                content: currentPost.content,
                                                images: currentPost.images,
                                                price: currentPost.priceHint,
                                                postType: currentPost.postType,
                                                nodeId: currentPost.nodeId,
                                                expiresAt: currentPost.expiresAt
                                            }}
                                            trigger={
                                                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm">
                                                    <Edit2 className="w-4 h-4" /> {language === 'zh' ? '编辑动态' : 'Edit Post'}
                                                </DropdownMenuItem>
                                            }
                                        />
                                        {expiredMenuItem}
                                        <DropdownMenuItem onClick={handleConvertToService} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm">
                                            <Briefcase className="w-4 h-4" /> {language === 'zh' ? '升级为专业服务' : 'Promote to Service'}
                                        </DropdownMenuItem>
                                        <DropdownMenuItem onClick={handleDelete} className="gap-2 text-red-500 focus:text-red-500 cursor-pointer rounded-xl py-2.5 font-bold text-sm">
                                            <Trash2 className="w-4 h-4" /> {language === 'zh' ? '下架删除' : 'Remove Post'}
                                        </DropdownMenuItem>
                                    </>
                                ) : (
                                    <>
                                        {isAdmin && adminEditItem}
                                        {isAdmin && expiredMenuItem}
                                        {isAdmin && (
                                            <DropdownMenuItem onClick={handleAdminTogglePin} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm">
                                                <Pin className="w-4 h-4" /> {currentPost.isPinned ? '取消置顶（管理员）' : '置顶（管理员）'}
                                            </DropdownMenuItem>
                                        )}
                                        {isAdmin && (
                                            <DropdownMenuItem onClick={handleAdminToggleHidden} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm text-amber-700 focus:text-amber-700">
                                                {currentPost.status === 'HIDDEN'
                                                    ? <><Eye className="w-4 h-4" /> 恢复显示（管理员）</>
                                                    : <><EyeOff className="w-4 h-4" /> 隐藏（管理员）</>}
                                            </DropdownMenuItem>
                                        )}
                                        <ReportDialog
                                            targetType="COMMUNITY_POST"
                                            targetId={currentPost.id}
                                            trigger={
                                                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm">
                                                    <Shield className="w-4 h-4" /> {language === 'zh' ? '投诉举报' : 'Report'}
                                                </DropdownMenuItem>
                                            }
                                        />
                                        <DropdownMenuItem onClick={handleBlockAuthor} className="gap-2 cursor-pointer rounded-xl py-2.5 font-bold text-sm text-red-500 focus:text-red-500">
                                            <Ban className="w-4 h-4" /> {language === 'zh' ? '拉黑作者' : 'Block Author'}
                                        </DropdownMenuItem>
                                    </>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="pt-12 max-w-lg mx-auto">
                {isAdmin && currentPost.status === 'HIDDEN' && (
                    <div className="mx-4 mt-3 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900" data-admin-hidden>
                        管理员：这条动态已隐藏，访客看不到。右上角菜单可以恢复显示。
                    </div>
                )}
                {/* Immersive Media Carousel (RED Style - 4:5 optimized) */}
                {(hasImages || hasVideo) && (
                    <div className="relative bg-muted/30 group" onDoubleClick={handleDoubleTapLike}>
                        <div className="aspect-[4/5] relative overflow-hidden">
                            {hasImages && currentImageIndex < currentPost.images!.length ? (
                                <motion.img
                                    key={currentImageIndex}
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    src={thumbUrl(currentPost.images![currentImageIndex], 1080, 80)}
                                    alt=""
                                    className="w-full h-full object-cover"
                                />
                            ) : hasVideo ? (
                                <MediaEmbed content={currentPost.mediaUrl || ""} isCover={false} />
                            ) : null}

                            {/* Double tap heart animation */}
                            <AnimatePresence>
                                {isLikeAnimating && (
                                    <motion.div
                                        initial={{ scale: 0, opacity: 0 }}
                                        animate={{ scale: [0, 1.2, 1], opacity: [0, 1, 0] }}
                                        exit={{ opacity: 0 }}
                                        className="absolute inset-0 flex items-center justify-center pointer-events-none z-10"
                                    >
                                        <Heart className="w-24 h-24 text-red-500 fill-red-500 drop-shadow-2xl" />
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>

                        {/* Navigation Overlay */}
                        {totalSlides > 1 && (
                            <div className="absolute inset-y-0 inset-x-0 flex items-center justify-between px-2 pointer-events-none">
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(i => Math.max(0, i - 1)); }}
                                    className={`pointer-events-auto h-8 w-8 rounded-full bg-black/20 backdrop-blur-md text-white border-none hover:bg-black/40 transition-opacity ${currentImageIndex === 0 ? 'opacity-0' : 'opacity-100'}`}
                                >
                                    <ChevronLeft className="w-5 h-5" />
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={(e) => { e.stopPropagation(); setCurrentImageIndex(i => Math.min(totalSlides - 1, i + 1)); }}
                                    className={`pointer-events-auto h-8 w-8 rounded-full bg-black/20 backdrop-blur-md text-white border-none hover:bg-black/40 transition-opacity ${currentImageIndex === totalSlides - 1 ? 'opacity-0' : 'opacity-100'}`}
                                >
                                    <ChevronRight className="w-5 h-5" />
                                </Button>
                            </div>
                        )}

                        {/* Indicators */}
                        {totalSlides > 1 && (
                            <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-1.5 z-20">
                                {Array.from({ length: totalSlides }).map((_, i) => (
                                    <div
                                        key={i}
                                        className={`h-1 rounded-full transition-all duration-300 ${i === currentImageIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/40'}`}
                                    />
                                ))}
                            </div>
                        )}

                        {/* Page Tracker */}
                        <div className="absolute top-4 right-4 bg-black/30 backdrop-blur-md px-2 py-0.5 rounded-full text-[10px] text-white font-black z-10">
                            {currentImageIndex + 1} / {totalSlides}
                        </div>
                    </div>
                )}

                {/* Post Content Details */}
                <div className="px-5 py-6 space-y-6">
                    {/* Title & Description */}
                    <div className="space-y-3">
                        {expired && (
                            <div className="flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50/70 px-3 py-2.5" data-expired-banner>
                                <ExpiredStamp isZh={language === 'zh'} className="shrink-0 !w-12 !h-12 [&>div]:!w-10 [&>div]:!h-10 [&_span]:!text-[10px] [&_span+span]:!hidden" />
                                <p className="text-sm font-semibold text-red-700">
                                    {language === 'zh' ? '这条信息已过期，仅供参考。' : 'This post has expired and is kept for reference only.'}
                                </p>
                            </div>
                        )}
                        {currentPost.title && (
                            <h1 className="text-xl font-black text-foreground leading-tight tracking-tight">
                                {currentPost.title}
                            </h1>
                        )}
                        <RichTextContent
                            html={currentPost.content}
                            className="text-base text-foreground/90 leading-relaxed font-medium"
                        />
                        {/* Shown under every post, whoever wrote it; not stored in the post. */}
                        <Link
                            to="/community"
                            className="mt-4 flex items-center justify-between gap-2 rounded-2xl bg-primary/5 px-4 py-3 text-sm text-foreground/70 hover:bg-primary/10 transition-colors"
                            data-community-footer
                        >
                            <span>
                                {language === 'zh'
                                    ? <>本文来自<b className="text-primary">渥帮邻里圈</b>，想看社区更多新鲜事，点这里</>
                                    : <>From the <b className="text-primary">JWD</b> neighbourhood board. More local news, tap here</>}
                            </span>
                            <ChevronRight className="w-4 h-4 shrink-0 text-primary" />
                        </Link>
                    </div>

                    {/* Pricing Display (RED Style focused) */}
                    {currentPost.priceHint !== undefined && currentPost.priceHint > 0 && (
                        <div className="flex items-center gap-2 p-3 rounded-2xl bg-primary/5 border border-primary/10">
                            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                                <Shield className="w-5 h-5" />
                            </div>
                            <div className="flex-1">
                                <p className="text-[10px] font-black text-primary/60 uppercase tracking-widest">{language === 'zh' ? '预估价值 / 酬劳' : 'Estimated Value / Reward'}</p>
                                <div className="flex items-baseline gap-1">
                                    <span className="text-2xl font-black text-primary">${(currentPost.priceHint / 100).toFixed(0)}</span>
                                    <span className="text-xs font-bold text-primary/60">CAD</span>
                                    {currentPost.priceNegotiable && (
                                        <Badge variant="secondary" className="ml-2 text-[10px] font-black bg-white rounded-md border-primary/10 text-primary">
                                            {language === 'zh' ? '支持议价' : 'Negotiable'}
                                        </Badge>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Tags Cloud */}
                    {currentPost.tags && currentPost.tags.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            {currentPost.tags.map(tag => (
                                <Link
                                    to={`/community?tag=${tag}`}
                                    key={tag}
                                    className="px-3 py-1 bg-muted/50 hover:bg-muted text-muted-foreground rounded-full text-xs font-bold transition-colors"
                                >
                                    # {tag}
                                </Link>
                            ))}
                        </div>
                    )}

                    {/* Verification & Consensus - RED Enhanced */}
                    {currentPost.isFact && currentPost.factData && (
                        <div className="rounded-[24px] bg-[#FFF9F0] border border-amber-200/40 p-5 space-y-4 shadow-sm">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <div className="w-8 h-8 rounded-full bg-amber-500 flex items-center justify-center text-white">
                                        <Shield className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <h3 className="text-sm font-black text-amber-900">{language === 'zh' ? '全城公测 · 真言校验' : 'Open Consensus · JustTalk'}</h3>
                                        <p className="text-[10px] font-medium text-amber-700/60 uppercase tracking-widest">{language === 'zh' ? '基于社区共识算法的真实性校验' : 'Authenticity verification via community'}</p>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-white/60 p-2.5 rounded-xl">
                                    <p className="text-[9px] font-black text-amber-700/50 uppercase mb-1">{language === 'zh' ? '事件类型' : 'Event Type'}</p>
                                    <div className="flex items-center gap-1.5 font-bold text-xs text-amber-900">
                                        {FACT_TYPE_CONFIG[currentPost.factData.factType]?.icon}
                                        {language === 'zh' ? FACT_TYPE_CONFIG[currentPost.factData.factType]?.zh : FACT_TYPE_CONFIG[currentPost.factData.factType]?.en}
                                    </div>
                                </div>
                                <div className="bg-white/60 p-2.5 rounded-xl">
                                    <p className="text-[9px] font-black text-amber-700/50 uppercase mb-1">{language === 'zh' ? '发生时间' : 'Occurred At'}</p>
                                    <div className="flex items-center gap-1.5 font-bold text-xs text-amber-900">
                                        <Calendar className="w-3.5 h-3.5" />
                                        {currentPost.factData.occurredAt}
                                    </div>
                                </div>
                            </div>

                            <div className="bg-white/60 p-3 rounded-xl">
                                <p className="text-[9px] font-black text-amber-700/50 uppercase mb-1">{language === 'zh' ? '发生地点' : 'Location'}</p>
                                <div className="flex items-center gap-1.5 font-bold text-xs text-amber-900">
                                    <MapPin className="w-3.5 h-3.5" />
                                    {currentPost.factData.location}
                                </div>
                            </div>

                            {/* Consensus Details */}
                            {currentPost.consensus && (
                                <div className="pt-2 space-y-4">
                                    <ConsensusBar consensus={currentPost.consensus} showLabels={true} size="md" />
                                    <div className="bg-white p-4 rounded-3xl border border-amber-100/50 shadow-sm">
                                        <p className="text-center text-xs font-black text-amber-900/40 mb-3 uppercase tracking-widest">{language === 'zh' ? '您认为此消息真实吗？' : 'Do you verify this post?'}</p>
                                        <FactVoteButtons postId={currentPost.id} currentVote={currentPost.myVote} onVote={handleVote} />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Metadata Footer */}
                    <div className="flex flex-col gap-2 pt-2 pb-4 text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
                        <div className="flex items-center gap-4">
                            <span>{getTimeAgo(currentPost.createdAt)}</span>
                            {currentPost.locationText && <span>{currentPost.locationText}</span>}
                        </div>
                        <p>{language === 'zh' ? '禁止未授权转载' : 'Unauthorized reproduction prohibited'}</p>
                    </div>

                    <div className="h-px bg-border/50" />

                    {/* Comments Section */}
                    <div className="space-y-6">
                        <div className="flex items-center justify-between">
                            <h3 className="font-black text-sm tracking-tight">
                                {language === 'zh' ? '评论' : 'Comments'}
                                <span className="ml-1 text-muted-foreground font-bold">{currentPost.commentCount}</span>
                            </h3>
                        </div>

                        {currentPostComments.length > 0 ? (
                            <div className="space-y-6">
                                {currentPostComments.map(comment => (
                                    <CommentItem
                                        key={comment.id}
                                        comment={comment}
                                        onAdminToggleHidden={isAdmin ? handleAdminToggleComment : undefined}
                                        onLike={async (cid) => {
                                            if (!currentUser) {
                                                promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please log in first');
                                                return;
                                            }
                                            const target = currentPostComments.find(c => c.id === cid);
                                            if (target?.isLikedByMe) {
                                                await unlikeComment(cid, currentUser.id);
                                            } else {
                                                await likeComment(cid, currentUser.id);
                                            }
                                        }}
                                        onReply={async (pid, txt) => {
                                            if (!currentUser) {
                                                promptLogin(navigate, language === 'zh', language === 'zh' ? '请先登录' : 'Please log in first');
                                                return;
                                            }
                                            const check = await checkGrokContentSafety(currentUser.id, txt);
                                            if (check.flagged) {
                                                toast.error(check.reason || (language === 'zh' ? '回复包含敏感或违规信息' : 'Reply contains restricted text'));
                                                return;
                                            }
                                            await addComment(currentUser.id, { postId: currentPost.id, content: txt, parentCommentId: pid });
                                        }}
                                    />
                                ))}
                            </div>
                        ) : (
                            <div className="py-10 text-center space-y-3">
                                <div className="w-12 h-12 rounded-full bg-muted mx-auto flex items-center justify-center">
                                    <MessageCircle className="w-6 h-6 text-muted-foreground/40" />
                                </div>
                                <p className="text-xs font-bold text-muted-foreground/60 tracking-wider">
                                    {language === 'zh' ? '此时无声胜有声，快来抢占沙发' : 'No comments yet. Share your thoughts!'}
                                </p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* RED-Style Sticky Bottom Action Bar */}
            <div className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-xl border-t border-border/50 z-50 safe-area-bottom">
                <div className="max-w-lg mx-auto px-3 sm:px-4 py-2 sm:py-2.5 flex items-center gap-3">
                    {/* Home Shortcut Button */}
                    <button
                        onClick={() => navigate('/')}
                        className="flex flex-col items-center gap-0.5 group shrink-0 min-w-[34px] active:scale-95 transition-transform"
                    >
                        <div className="w-8 h-8 rounded-xl bg-muted/60 flex items-center justify-center group-hover:bg-primary/10 transition-colors">
                            <Home className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                        </div>
                        <span className="text-[9px] font-bold text-muted-foreground group-hover:text-primary transition-colors">
                            {language === 'zh' ? '首页' : 'Home'}
                        </span>
                    </button>

                    {/* Compact Comment Input */}
                    <div className="flex-1 relative flex items-center">
                        <Input
                            ref={commentInputRef}
                            value={commentText}
                            onChange={(e) => setCommentText(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSubmitComment()}
                            placeholder={language === 'zh' ? '说点什么...' : 'Say something...'}
                            className="bg-muted/60 border-none rounded-full h-9 pl-3.5 pr-9 text-xs sm:text-sm font-medium focus-visible:ring-1 focus-visible:ring-primary/20"
                        />
                        <button
                            disabled={!commentText.trim() || isSubmittingComment}
                            onClick={handleSubmitComment}
                            className="absolute right-2 text-primary disabled:opacity-30 p-1"
                        >
                            <Send className="w-4 h-4" />
                        </button>
                    </div>

                    {/* Stats Icons */}
                    <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                        <button onClick={handleLike} className="group flex flex-col items-center gap-0.5 min-w-[28px]">
                            <Heart className={`w-[20px] h-[20px] transition-all ${currentPost.isLikedByMe ? 'fill-red-500 text-red-500 scale-110' : 'text-foreground'}`} />
                            <span className="text-[9px] font-black">{currentPost.likeCount || (language === 'zh' ? '点赞' : 'Like')}</span>
                        </button>
                        <button onClick={handleSave} className="group flex flex-col items-center gap-0.5 min-w-[28px]">
                            <Bookmark className={`w-[20px] h-[20px] transition-all ${currentPost.isSavedByMe ? 'fill-[#FFD700] text-[#FFD700] scale-110' : 'text-foreground'}`} />
                            <span className="text-[9px] font-black">{currentPost.saveCount || (language === 'zh' ? '收藏' : 'Save')}</span>
                        </button>
                        <button onClick={focusCommentInput} className="group flex flex-col items-center gap-0.5 min-w-[28px]">
                            <MessageCircle className="w-[20px] h-[20px] text-foreground" />
                            <span className="text-[9px] font-black">{currentPost.commentCount || (language === 'zh' ? '评论' : 'Chat')}</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CommunityPostDetail;
