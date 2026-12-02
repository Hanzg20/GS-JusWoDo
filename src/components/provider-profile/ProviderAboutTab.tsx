import { Card } from "@/components/ui/card";
import { Clock, Award, MapPin } from "lucide-react";
import { ProviderProfile } from "@/types/domain";
import { useConfigStore } from "@/stores/configStore";
import { CredentialDetails } from "./VerifiedCredentials";

interface ProviderAboutTabProps {
    provider: ProviderProfile;
    yearsActive: number;
}

export function ProviderAboutTab({ provider, yearsActive }: ProviderAboutTabProps) {
    const { language } = useConfigStore();
    const t = {
        aboutTitle: language === 'zh' ? '关于此提供商' : 'About This Provider',
        experience: language === 'zh' ? '经验' : 'Experience',
        activeFor: language === 'zh' ? '从业' : 'Active for',
        years: language === 'zh' ? '年' : 'years',
        year: language === 'zh' ? '年' : 'year',
        certifications: language === 'zh' ? '执照资质（自行填写，未核实）' : 'Certifications (self-reported, not checked)',
        serviceArea: language === 'zh' ? '服务范围' : 'Service Area',
        bio: language === 'zh' ? '简介' : 'Bio',
    };

    const description = language === 'zh'
        ? (provider?.descriptionZh || provider?.descriptionEn)
        : (provider?.descriptionEn || provider?.descriptionZh);

    return (
        <Card className="p-8">
            <h3 className="text-xl font-bold mb-6">
                {t.aboutTitle}
            </h3>

            <div className="space-y-6">
                <div>
                    <h4 className="font-semibold mb-2 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-primary" />
                        {t.experience}
                    </h4>
                    <p className="text-muted-foreground">
                        {t.activeFor} {yearsActive} {yearsActive > 1 ? t.years : t.year}
                    </p>
                </div>

                <CredentialDetails provider={provider} zh={language === 'zh'} />

                {provider.licenseInfo && (
                    <div>
                        <h4 className="font-semibold mb-2 flex items-center gap-2">
                            <Award className="w-4 h-4 text-primary" />
                            {t.certifications}
                        </h4>
                        <p className="text-muted-foreground">{provider.licenseInfo}</p>
                    </div>
                )}

                <div>
                    <h4 className="font-semibold mb-2 flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-primary" />
                        {t.serviceArea}
                    </h4>
                    <p className="text-muted-foreground">
                        {provider.location?.address || 'Ottawa, ON'}
                    </p>
                </div>

                {description && (
                    <div>
                        <h4 className="font-semibold mb-2">
                            {t.bio}
                        </h4>
                        <p className="text-muted-foreground leading-relaxed">
                            {description}
                        </p>
                    </div>
                )}
            </div>
        </Card>
    );
}
