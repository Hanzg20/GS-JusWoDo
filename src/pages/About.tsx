import { motion } from "framer-motion";
import { Users, Building2, Cpu, ShieldCheck, Heart, MapPin, Sparkles } from "lucide-react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { useConfigStore } from "@/stores/configStore";

const About = () => {
    const { language } = useConfigStore();

    const content = {
        zh: {
            badge: "关于我们",
            title: "关于渥帮",
            subtitle: "首都地区邻里口碑圈",
            intro: "找靠谱的人，来渥帮。找服务时，可以看真正打过交道的邻居怎么说，也可以看渥帮在官方名录里核实过的资质。排名不卖钱。",
            missionTitle: "我们想做的事",
            missionText: "让邻居之间更容易互相帮忙，也让本地达人和商家更容易被需要的人找到。找服务、问邻居、淘二手，都可以从这里开始。",
            visionTitle: "怎么用渥帮",
            visionText: "浏览或发布信息，遇到合适的就直接聊一聊，把时间、价格和细节谈清楚再决定。服务由发布者自行提供；涉及电工、燃气等需要持牌的项目，可以看渥帮已核实的资质，也请再自己确认一下对方的执照和保险。",
            aiTitle: "AI 帮点小忙",
            aiText: "我们用 AI 协助翻译、解答平台使用问题和审核内容，让中英文用户沟通更方便。AI 也会出错，重要信息请自行核实。",
            pilotTitle: "从渥太华开始",
            pilotText: "渥帮目前以渥太华为主，希望逐步服务更多 Gatineau 邻里。我们还在成长，欢迎你来提问、分享、发布服务，也欢迎告诉我们哪里可以做得更好。",
            tagline: "连接邻里 · 发现专业"
        },
        en: {
            badge: "About us",
            title: "About JUSTWEDO",
            subtitle: "Ottawa–Gatineau's neighbour-trusted guide",
            intro: "Find someone reliable? Come to JWD. See what neighbours who really dealt with a provider say, and which licences JWD checked in the official registry. Rankings are never for sale.",
            missionTitle: "What We're Here For",
            missionText: "We make it easier for neighbors to help each other, and for local providers and businesses to be found by the people who need them. Find a service, ask a neighbor, or pick up something second-hand.",
            visionTitle: "How It Works",
            visionText: "Browse or post, then message the other person to agree on timing, price, and details before you decide. Services are provided by the people who list them. For licensed work such as electrical or gas, look for credentials checked by JWD, and confirm the licence and insurance yourself too.",
            aiTitle: "A Little Help from AI",
            aiText: "We use AI to help with translation, questions about using the platform, and content moderation, so it's easier to connect in Chinese and English. AI can make mistakes, so please double-check important information.",
            pilotTitle: "Starting in Ottawa",
            pilotText: "We're mainly focused on Ottawa today and hope to serve more Gatineau neighborhoods over time. We're still growing. Ask a question, share something, list a service, or tell us what we could do better.",
            tagline: "Connect · Help · Grow"
        }
    };

    const t = language === 'zh' ? content.zh : content.en;

    const sections = [
        {
            icon: <ShieldCheck className="w-8 h-8 text-primary" />,
            title: t.missionTitle,
            text: t.missionText
        },
        {
            icon: <Users className="w-8 h-8 text-secondary" />,
            title: t.visionTitle,
            text: t.visionText
        },
        {
            icon: <Cpu className="w-8 h-8 text-accent" />,
            title: t.aiTitle,
            text: t.aiText
        }
    ];

    return (
        <div className="min-h-screen bg-background">
            <Header />

            <main className="container max-w-4xl py-12 md:py-20">
                {/* Hero section */}
                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-center mb-16"
                >
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-black uppercase tracking-widest mb-4">
                        <Sparkles className="w-3 h-3" />
                        {t.badge}
                    </div>
                    <h1 className="text-4xl md:text-5xl font-black tracking-tight mb-4">
                        {t.title}
                    </h1>
                    <p className="text-sm font-bold text-muted-foreground/60 uppercase tracking-[0.2em] mb-8">
                        {t.subtitle}
                    </p>
                    <div className="p-8 rounded-[40px] bg-card/50 backdrop-blur-xl border border-white/20 shadow-warm relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-8 opacity-5">
                            <Building2 className="w-32 h-32 text-primary" />
                        </div>
                        <p className="text-xl md:text-2xl font-medium leading-relaxed text-foreground/90 relative z-10">
                            {t.intro}
                        </p>
                    </div>
                </motion.div>

                {/* Main sections */}
                <div className="grid gap-8 mb-16">
                    {sections.map((section, idx) => (
                        <motion.div
                            key={idx}
                            initial={{ opacity: 0, x: idx % 2 === 0 ? -20 : 20 }}
                            whileInView={{ opacity: 1, x: 0 }}
                            viewport={{ once: true }}
                            className="flex flex-col md:flex-row gap-6 p-8 rounded-[32px] bg-white/40 border border-white/20 hover:shadow-warm transition-all duration-500 group"
                        >
                            <div className="w-16 h-16 rounded-2xl bg-white shadow-card flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-500">
                                {section.icon}
                            </div>
                            <div>
                                <h3 className="text-xl font-black mb-3 text-foreground group-hover:text-primary transition-colors">
                                    {section.title}
                                </h3>
                                <p className="text-muted-foreground leading-relaxed font-medium">
                                    {section.text}
                                </p>
                            </div>
                        </motion.div>
                    ))}
                </div>

                {/* Pilot section */}
                <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    whileInView={{ opacity: 1, scale: 1 }}
                    viewport={{ once: true }}
                    className="relative p-12 rounded-[48px] bg-gradient-to-br from-primary/10 via-accent/5 to-secondary/10 border border-white/30 text-center overflow-hidden"
                >
                    <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_top_right,rgba(var(--primary),0.05),transparent)] pointer-events-none" />

                    <div className="w-12 h-12 rounded-full bg-white shadow-glow-sm flex items-center justify-center mx-auto mb-6">
                        <MapPin className="w-6 h-6 text-primary" />
                    </div>

                    <h2 className="text-2xl font-black mb-4">{t.pilotTitle}</h2>
                    <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8 font-medium">
                        {t.pilotText}
                    </p>

                    <div className="flex items-center justify-center gap-2">
                        <Heart className="w-5 h-5 text-accent fill-accent" />
                        <span className="text-xl font-black tracking-tight text-primary">
                            {t.tagline}
                        </span>
                    </div>
                </motion.div>
            </main>

            <Footer />
        </div>
    );
};

export default About;
