import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ShareSheet } from "@/components/common/ShareSheet";
import {
    Award,
    Star, TrendingUp, Clock, MapPin, MessageCircle, Share2
} from "lucide-react";
import { ProviderProfile } from "@/types/domain";
import { useConfigStore } from "@/stores/configStore";
import { CredentialSummary } from "./VerifiedCredentials";
import { VerifiedCheck, OfficialBadge, ClaimNote } from "@/components/common/TrustMarks";

interface ProviderHeroProps {
    provider: ProviderProfile;
    businessName: string;
    description: string;
    avatarUrl?: string;
    avgRating: number;
    reviewCount: number;
    listingCount: number;
    yearsActive: number;
    isOwner: boolean;
    onContact: () => void;
    onEdit: () => void;
}

export function ProviderHero({
    provider,
    businessName,
    description,
    avatarUrl,
    avgRating,
    reviewCount,
    listingCount,
    yearsActive,
    isOwner,
    onContact,
    onEdit
}: ProviderHeroProps) {
    const { language } = useConfigStore();

    const t = {
        elite: language === 'zh' ? '精英邻居' : 'Elite Neighbor',
        reviews: language === 'zh' ? '条点评' : 'reviews',
        noReviews: language === 'zh' ? '还没有点评' : 'No reviews yet',
        services: language === 'zh' ? '个服务' : 'Services',
        years: language === 'zh' ? '年经验' : 'years exp',
        year: language === 'zh' ? '年经验' : 'year exp',
        contact: language === 'zh' ? '联系提供商' : 'Contact Provider',
        share: language === 'zh' ? '分享' : 'Share',
        settings: language === 'zh' ? '设置' : 'Settings',
        defaultBio: language === 'zh' ? '专业服务提供商' : 'Professional service provider',
    };

    return (
        <Card className="p-8 mb-8 bg-gradient-to-br from-white to-primary/5">
            <div className="flex flex-col md:flex-row gap-6">
                {/* Avatar */}
                <div className="shrink-0">
                    <Avatar className="w-32 h-32 border-4 border-white shadow-xl">
                        <AvatarImage src={avatarUrl} alt={businessName} />
                        <AvatarFallback className="text-3xl font-bold bg-gradient-to-br from-primary to-primary/60 text-white">
                            {businessName?.[0] || 'P'}
                        </AvatarFallback>
                    </Avatar>
                </div>

                {/* Provider Info */}
                <div className="flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                        <h1 className="text-3xl font-black">{businessName}</h1>
                        <VerifiedCheck provider={provider} zh={language === 'zh'} className="w-7 h-7" />
                        <OfficialBadge provider={provider} zh={language === 'zh'} />

                        {/* Badges */}
                        {avgRating >= 4.8 && reviewCount >= 20 && (
                            <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800 border-amber-200">
                                <Award className="w-3 h-3" />
                                {t.elite}
                            </Badge>
                        )}
                    </div>

                    <p className="text-muted-foreground mb-4 max-w-2xl">
                        {description || t.defaultBio}
                    </p>

                    <ClaimNote provider={provider} zh={language === 'zh'} className="mb-3" />
                    <CredentialSummary provider={provider} zh={language === 'zh'} />

                    {/* Stats Row */}
                    <div className="flex flex-wrap gap-6 mb-6">
                        <div className="flex items-center gap-2">
                            <Star className="w-5 h-5 text-amber-500 fill-amber-500" />
                            {reviewCount > 0 ? (
                                <>
                                    <span className="font-bold text-lg">{avgRating.toFixed(1)}</span>
                                    <span className="text-sm text-muted-foreground">
                                        ({reviewCount} {t.reviews})
                                    </span>
                                </>
                            ) : (
                                <span className="text-sm text-muted-foreground">{t.noReviews}</span>
                            )}
                        </div>

                        <div className="flex items-center gap-2">
                            <TrendingUp className="w-5 h-5 text-primary" />
                            <span className="font-semibold">
                                {listingCount} {t.services}
                            </span>
                        </div>

                        <div className="flex items-center gap-2">
                            <Clock className="w-5 h-5 text-muted-foreground" />
                            <span className="text-sm text-muted-foreground">
                                {yearsActive > 1 ? `${yearsActive} ${t.years}` : `1 ${t.year}`}
                            </span>
                        </div>

                        {provider.location?.address && (
                            <div className="flex items-center gap-2">
                                <MapPin className="w-5 h-5 text-muted-foreground" />
                                <span className="text-sm text-muted-foreground">
                                    {provider.location.address}
                                </span>
                            </div>
                        )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex gap-3">
                        <Button onClick={onContact} className="gap-2">
                            <MessageCircle className="w-4 h-4" />
                            {t.contact}
                        </Button>
                        <ShareSheet
                            title={businessName || 'Provider Profile'}
                            content={description || t.defaultBio}
                            imageUrl={avatarUrl}
                            authorName={businessName || 'Gig Neighbor'}
                            authorAvatar={avatarUrl}
                            trigger={
                                <Button variant="outline" className="gap-2">
                                    <Share2 className="w-4 h-4" />
                                    {t.share}
                                </Button>
                            }
                        />

                        {/* Edit Button for Owner */}
                        {isOwner && (
                            <Button variant="secondary" onClick={onEdit} className="gap-2">
                                {t.settings}
                            </Button>
                        )}
                    </div>
                </div>
            </div>
        </Card>
    );
}
