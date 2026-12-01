import {
    Baby, BookOpen, Bug, Calculator, Car, ChefHat, Database, Dog, Droplet, Dumbbell, Flower2, HandCoins, HeartPulse,
    House, Leaf, LucideIcon, Megaphone, PaintRoller, Palette, PartyPopper, Plane, Scale, Scissors, Settings, Shovel,
    Smartphone, Snowflake, Sparkles, Sprout, TrendingUp, Truck, Umbrella, Utensils, Waves, Wind, Wrench, Zap,
} from 'lucide-react';

interface HomeCategory {
    icon: LucideIcon;
    /** Shorter homepage names. Everywhere else uses the category's own name. */
    zh?: string;
    en?: string;
}

/**
 * How Services categories look on the homepage, in the order they're shown.
 * Each needs its own icon, and not one that stands for a provider identity.
 * No shields or ticks either: they look like a verification. A category
 * that's missing here still works, with a plain icon after the others.
 */
export const HOME_CATEGORIES = new Map<string, HomeCategory>([
    // 装修维修
    ['1011000', { icon: PaintRoller, en: 'Renovation' }],
    ['1010400', { icon: Wrench, en: 'Handyman' }],
    ['1020300', { icon: Wind }],
    ['1020100', { icon: Zap }],
    ['1020200', { icon: Droplet }],
    ['1020400', { icon: Settings, en: 'Appliances' }],
    // 居家宠物
    ['1030100', { icon: Dog, en: 'Pets' }],
    ['1010100', { icon: Sparkles, en: 'Cleaning' }],
    ['1010500', { icon: Truck, en: 'Moving' }],
    ['1050100', { icon: Snowflake, en: 'Snow' }],
    ['1050200', { icon: Shovel, en: 'Yard Care' }],
    ['1050500', { icon: Bug }],
    // 房产金融
    ['1020500', { icon: House }],
    ['1020800', { icon: HandCoins }],
    ['1020900', { icon: Umbrella }],
    ['1021200', { icon: TrendingUp, en: 'Investing' }],
    // 法律财税
    ['1020700', { icon: Scale }],
    ['1021000', { icon: Calculator, en: 'Tax' }],
    ['1021100', { icon: Plane, en: 'Immigration' }],
    // 教育亲子
    ['1030700', { icon: Palette, en: 'Classes' }],
    ['1030200', { icon: BookOpen }],
    ['1030500', { icon: Baby }],
    // 美容健康
    ['1020600', { icon: Scissors }],
    ['1030800', { icon: HeartPulse, en: 'Health' }],
    ['1030900', { icon: Leaf }],
    ['1030300', { icon: Waves }],
    ['1030400', { icon: Dumbbell }],
    // 美食活动
    ['1040700', { icon: Utensils, en: 'Food' }],
    ['1040800', { icon: PartyPopper }],
    ['1010700', { icon: ChefHat }],
    // 社区关怀
    ['1010800', { icon: Sprout, en: 'Community' }],
    ['1011100', { icon: Flower2, en: 'Funeral' }],
    // 汽车出行
    ['1010900', { icon: Car, zh: '汽车保养', en: 'Auto' }],
    // 企业科技
    ['1060200', { icon: Database, zh: '软件数据', en: 'Software' }],
    ['1060500', { icon: Smartphone, en: 'Payments' }],
    ['1060600', { icon: Megaphone, en: 'Media' }],
]);

/**
 * Left out of the Mini Program's shortcuts, though still listed there: its
 * filing says it has no online payment, so 支付收银 shouldn't lead the page.
 */
export const NOT_A_MINI_PROGRAM_SHORTCUT = ['1060500'];
