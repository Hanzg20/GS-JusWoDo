import { useState, useEffect } from "react";
import SEO from "@/components/SEO";
import {
    Mail,
    Eye,
    EyeOff,
    ShieldCheck,
    AlertCircle,
    Phone,
    Smartphone,
    ChevronDown,
    ArrowRight,
    UserPlus,
    Lock,
    Copy
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { getShareUrl } from "@/utils/url";
import { Button } from "@/components/ui/button";
import { useNavigate, Link } from "react-router-dom";
import { useAuthStore } from "@/stores/authStore";
import { useConfigStore } from "@/stores/configStore";
import { supabase } from "@/lib/supabase";
import { isWeChatBrowser, isWeChatMiniProgramWebview, loadWxJsSdk } from "@/lib/wechatShare";
import { startWeChatLogin } from "@/lib/wechatAuth";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";

const Login = () => {
    const navigate = useNavigate();
    const { currentUser, isLoading: authLoading } = useAuthStore();
    const { language } = useConfigStore();
    const [loading, setLoading] = useState(false);
    // 公众号网页授权 only works inside WeChat's own in-app browser — outside
    // it, WeChat's OAuth URL just shows an "open in WeChat" interstitial
    // instead of logging anyone in, so the button only makes sense here.
    // Inside the Mini Program's web-view specifically, the OAuth *redirect*
    // targets justwedo.com, which isn't on the web-view's 业务域名 whitelist
    // (only fdrl.jhtsoft.cn is) — tapping the regular button there would
    // break with WeChat's native "无法打开该页面" error. The button still
    // shows there, but handleWeChatLoginClick below routes it to a
    // different, native flow instead (wx.miniProgram.navigateTo a real
    // mini-program page that calls wx.login() — see
    // JustWeDo-MiniProgram/pages/wechat-login/).
    const inMiniProgram = isWeChatMiniProgramWebview();
    // WeChat sign-in (公众号网页授权) only completes inside WeChat. Other
    // browsers still see the WeChat button; it explains how to open JWD in
    // WeChat (scan or copy the link) instead of failing.
    const inWeChat = isWeChatBrowser();
    const showWeChatLogin = true;
    const [weChatHelpOpen, setWeChatHelpOpen] = useState(false);
    // Google/Apple sign-in redirect to accounts.google.com / appleid.apple.com
    // — neither can ever be on the web-view's 业务域名 whitelist, so tapping
    // either inside the Mini Program hits the exact same "无法打开该页面"
    // wall. Hide both there; phone/email login still works fine (no
    // off-domain redirect involved).
    const showGoogleApple = !inMiniProgram;
    const hasOAuthOptions = showWeChatLogin || showGoogleApple;

    const t = {
        heroTitle: language === 'zh' ? <>让邻里互助<br />变得更简单</> : <>Neighbor help,<br />made simple</>,
        heroSubtitle: language === 'zh' ? '加入 JUSTWEDO 社区，发现身边的美好服务，与邻居一起 Get Things Done.' : 'Join the JUSTWEDO community, discover great local services, and get things done with your neighbors.',
        welcomeBackMobile: language === 'zh' ? '欢迎回来' : 'Welcome back',
        loginTitle: language === 'zh' ? '登录' : 'Log In',
        phoneOrEmailLabel: language === 'zh' ? '手机号或邮箱' : 'Phone or Email',
        phoneOrEmailPlaceholder: language === 'zh' ? '手机号 (Canada) 或 邮箱' : 'Phone (Canada) or Email',
        getCode: language === 'zh' ? '获取验证码' : 'Get Code',
        emailLabel: language === 'zh' ? '邮箱' : 'Email',
        passwordLabel: language === 'zh' ? '密码' : 'Password',
        forgotPassword: language === 'zh' ? '忘记密码？' : 'Forgot password?',
        loggingIn: language === 'zh' ? '登录中...' : 'Logging in...',
        loginNow: language === 'zh' ? '立即登录' : 'Log In',
        codeSentTo: language === 'zh' ? '验证码已发送至' : 'Code sent to',
        change: language === 'zh' ? '更换' : 'Change',
        codeLabel: language === 'zh' ? '6 位验证码' : '6-Digit Code',
        verifying: language === 'zh' ? '验证中...' : 'Verifying...',
        confirmLogin: language === 'zh' ? '确认登录' : 'Confirm',
        noCode: language === 'zh' ? '没收到验证码？' : "Didn't get a code?",
        resendIn: (s: number) => language === 'zh' ? `${s}秒后可重发` : `Resend in ${s}s`,
        resend: language === 'zh' ? '重新发送' : 'Resend',
        usePasswordLogin: language === 'zh' ? '使用邮箱密码登录' : 'Log in with email & password',
        useOtpLogin: language === 'zh' ? '使用手机验证码登录' : 'Log in with phone code',
        thirdPartyLogin: language === 'zh' ? '快捷登录' : 'Quick sign in',
        orDivider: language === 'zh' ? '或使用手机/邮箱' : 'Or use phone / email',
        noAccount: language === 'zh' ? '还没有账号？' : "Don't have an account?",
        startExperience: language === 'zh' ? '开启体验' : 'Sign Up',
        consentPrefix: language === 'zh' ? '我已阅读并同意' : 'I have read and agree to the ',
        consentMiddle: language === 'zh' ? '和' : ' and ',
        consentSuffix: language === 'zh' ? '' : '',
        termsOfService: language === 'zh' ? '《用户协议》' : 'Terms of Service',
        privacyPolicy: language === 'zh' ? '《隐私政策》' : 'Privacy Policy',
        errNoConsent: language === 'zh' ? '请先同意用户协议与隐私政策' : 'Please agree to the Terms of Service and Privacy Policy',
        errInvalidIdentifier: language === 'zh' ? '请输入有效的手机号或邮箱' : 'Please enter a valid phone number or email',
        errInvalid6Digit: language === 'zh' ? '请输入6位验证码' : 'Please enter the 6-digit code',
        errSendFailed: language === 'zh' ? '发送失败' : 'Failed to send',
        errCodeSentPhone: (id: string) => language === 'zh' ? `验证码已发送至 ${id}` : `Code sent to ${id}`,
        errCodeSentEmail: language === 'zh' ? '验证码已发送到您的邮箱' : 'Code sent to your email',
        errLoginSuccess: language === 'zh' ? '登录成功' : 'Logged in successfully',
        errCodeInvalidToast: language === 'zh' ? '验证码无效' : 'Invalid code',
        errCodeInvalidOrExpired: language === 'zh' ? '验证码无效或已过期' : 'Invalid or expired code',
        errWrongCreds: language === 'zh' ? '邮箱或密码错误' : 'Incorrect email or password',
        errLoginFailed: language === 'zh' ? '登录失败' : 'Login failed',
        errSocialFailed: (p: string) => language === 'zh' ? `${p} 登录失败` : `${p} login failed`,
    };

    // Smart input that detects phone or email
    const [identifier, setIdentifier] = useState("");
    const [identifierType, setIdentifierType] = useState<'phone' | 'email' | null>(null);
    const [otpCode, setOtpCode] = useState("");
    // This page can silently register a brand-new account (OTP/social/
    // WeChat login all auto-create a user on first use — see Register.tsx
    // for the equivalent, already-enforced checkbox) — password login is
    // the one exception, since a password-based account can only exist by
    // having already gone through Register.tsx's own consent flow.
    const [agreedToTerms, setAgreedToTerms] = useState(false);
    const [step, setStep] = useState<'INPUT' | 'VERIFY'>('INPUT');
    const [timer, setTimer] = useState(0);
    const [error, setError] = useState<string | null>(null);

    // Password login toggles
    const [showPasswordLogin, setShowPasswordLogin] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    // Auto-navigate when user is loaded
    useEffect(() => {
        if (currentUser) {
            navigate("/");
        }
    }, [currentUser, navigate]);

    // Timer countdown
    useEffect(() => {
        if (timer > 0) {
            const countdown = setTimeout(() => setTimer(timer - 1), 1000);
            return () => clearTimeout(countdown);
        }
    }, [timer]);

    // Detect if input is phone or email
    const detectIdentifierType = (value: string): 'phone' | 'email' | null => {
        const cleaned = value.replace(/\D/g, '');
        if (cleaned.length >= 10 || value.startsWith('+1') || value.startsWith('1')) {
            return 'phone';
        }
        if (value.includes('@')) {
            return 'email';
        }
        return null;
    };

    // Format phone number (Canada)
    const formatPhoneNumber = (value: string) => {
        const digits = value.replace(/\D/g, '');
        const limited = digits.slice(0, 11);
        if (limited.length === 0) return '';
        if (limited.length <= 1) return `+${limited}`;
        if (limited.length <= 4) return `+${limited[0]} (${limited.slice(1)}`;
        if (limited.length <= 7) return `+${limited[0]} (${limited.slice(1, 4)}) ${limited.slice(4)}`;
        return `+${limited[0]} (${limited.slice(1, 4)}) ${limited.slice(4, 7)}-${limited.slice(7)}`;
    };

    const handleIdentifierChange = (value: string) => {
        const type = detectIdentifierType(value);
        setIdentifierType(type);
        if (type === 'phone') {
            setIdentifier(formatPhoneNumber(value));
        } else {
            setIdentifier(value);
        }
        setError(null);
    };

    const getCleanPhone = (formatted: string): string => {
        const digits = formatted.replace(/\D/g, '');
        return `+${digits}`;
    };

    const handleSendOtp = async (e: React.FormEvent) => {
        if (e) e.preventDefault();
        setError(null);
        if (!agreedToTerms) {
            setError(t.errNoConsent);
            toast.error(t.errNoConsent);
            return;
        }
        if (!identifierType) {
            setError(t.errInvalidIdentifier);
            return;
        }
        setLoading(true);
        try {
            if (identifierType === 'phone') {
                const cleanPhone = getCleanPhone(identifier);
                const { error: otpError } = await supabase.auth.signInWithOtp({
                    phone: cleanPhone,
                    options: { channel: 'sms' }
                });
                if (otpError) throw otpError;
                toast.success(t.errCodeSentPhone(identifier));
            } else {
                const { error: otpError } = await supabase.auth.signInWithOtp({
                    email: identifier.trim(),
                    options: { emailRedirectTo: window.location.origin }
                });
                if (otpError) throw otpError;
                toast.success(t.errCodeSentEmail);
            }
            setStep('VERIFY');
            setTimer(60);
        } catch (err: any) {
            setError(err.message || t.errSendFailed);
            toast.error(err.message || t.errSendFailed);
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        if (otpCode.length !== 6) {
            setError(t.errInvalid6Digit);
            return;
        }
        setLoading(true);
        try {
            let verifyResult;
            if (identifierType === 'phone') {
                verifyResult = await supabase.auth.verifyOtp({
                    phone: getCleanPhone(identifier),
                    token: otpCode,
                    type: 'sms'
                });
            } else {
                verifyResult = await supabase.auth.verifyOtp({
                    email: identifier.trim(),
                    token: otpCode,
                    type: 'email'
                });
            }

            if (verifyResult.error) throw verifyResult.error;
            toast.success(t.errLoginSuccess);
            // AuthStore will handle the state change automatically via onAuthStateChange
            navigate("/");
        } catch (err: any) {
            setError(t.errCodeInvalidOrExpired);
            toast.error(t.errCodeInvalidToast);
        } finally {
            setLoading(false);
        }
    };

    const handlePasswordLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);
        try {
            const { error: loginError } = await supabase.auth.signInWithPassword({
                email: email.trim(),
                password,
            });
            if (loginError) throw loginError;
            toast.success(t.errLoginSuccess);
            navigate("/");
        } catch (err: any) {
            setError(t.errWrongCreds);
            toast.error(t.errLoginFailed);
        } finally {
            setLoading(false);
        }
    };

    const handleSocialLogin = async (provider: 'google' | 'apple') => {
        if (!agreedToTerms) {
            setError(t.errNoConsent);
            toast.error(t.errNoConsent);
            return;
        }
        try {
            setLoading(true);
            const { error } = await supabase.auth.signInWithOAuth({
                provider,
                options: { redirectTo: window.location.origin }
            });
            if (error) throw error;
        } catch (err: any) {
            toast.error(t.errSocialFailed(provider));
            setLoading(false);
        }
    };

    // Two completely different mechanisms share this one button. Outside
    // the Mini Program: the usual 公众号网页授权 redirect (startWeChatLogin).
    // Inside it: wx.miniProgram.navigateTo to a real native mini-program
    // page that calls wx.login() itself — a plain OAuth redirect can't work
    // there at all (see inMiniProgram comment above), but web-view JS has
    // no wx.login() of its own, so the tap has to hand off to that native
    // page instead of logging in directly from here.
    const handleWeChatLoginClick = async () => {
        if (!inMiniProgram && !inWeChat) {
            setWeChatHelpOpen(true);
            return;
        }
        if (!agreedToTerms) {
            setError(t.errNoConsent);
            toast.error(t.errNoConsent);
            return;
        }
        if (!inMiniProgram) {
            startWeChatLogin();
            return;
        }
        try {
            await loadWxJsSdk();
            // wx.miniProgram.* is injected by the WeChat client itself for
            // any page running inside a Mini Program's web-view — it should
            // already be there without loadWxJsSdk() needing to fetch
            // anything. Checked explicitly (not just chained with `?.`)
            // because `?.` on a missing method silently does nothing at
            // all — no error, no callback — which looks exactly like a
            // dead button with no feedback.
            if (!window.wx || !window.wx.miniProgram || typeof window.wx.miniProgram.navigateTo !== 'function') {
                console.error('wx.miniProgram.navigateTo unavailable', window.wx);
                toast.error(t.errSocialFailed('WeChat'));
                return;
            }
            const returnPath = window.location.pathname + window.location.search;
            window.wx.miniProgram.navigateTo({
                url: `/pages/quick-login/quick-login?returnPath=${encodeURIComponent(returnPath)}`,
                success: () => console.log('navigateTo quick-login succeeded'),
                fail: (err) => {
                    console.error('navigateTo quick-login failed', err);
                    toast.error(t.errSocialFailed('Login'));
                },
            });
        } catch (err) {
            console.error('handleWeChatLoginClick failed', err);
            toast.error(t.errSocialFailed('WeChat'));
        }
    };

    if (inMiniProgram) {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 relative">
                <SEO title={language === 'zh' ? '登录' : 'Login'} />
                {/* Background Orbs */}
                <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-primary/10 rounded-full blur-[100px] animate-pulse" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-secondary/10 rounded-full blur-[100px] animate-pulse" />

                <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="w-full max-w-sm bg-white rounded-[32px] p-8 shadow-2xl border border-slate-100/80 backdrop-blur-sm relative z-10 text-center space-y-6"
                >
                    {/* Logo & Welcome Header */}
                    <div className="text-center space-y-3">
                        <div className="w-20 h-20 bg-white rounded-3xl flex items-center justify-center mx-auto shadow-xl border border-slate-100 p-3">
                            <img src="/logo.png" alt="JWD" className="w-full h-full object-contain" />
                        </div>
                        <h1 className="text-2xl font-black text-slate-900 tracking-tight">{t.welcomeBackMobile}</h1>
                        <p className="text-xs text-slate-400 font-bold uppercase tracking-wider">JUSTWEDO 社区生活服务</p>
                    </div>

                    {/* 1. 同意服务协议和隐私的勾选 */}
                    <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-primary/5 border border-primary/10 text-left">
                        <input
                            type="checkbox"
                            id="mp-login-tos-consent"
                            checked={agreedToTerms}
                            onChange={(e) => { setAgreedToTerms(e.target.checked); setError(null); }}
                            className="mt-0.5 w-5 h-5 rounded border-gray-300 text-primary focus:ring-primary shrink-0 cursor-pointer"
                        />
                        <label htmlFor="mp-login-tos-consent" className="text-xs text-slate-700 leading-relaxed font-medium select-none cursor-pointer">
                            {t.consentPrefix}
                            <Link to="/legal/terms" target="_blank" className="underline font-bold hover:text-primary" onClick={(e) => e.stopPropagation()}>{t.termsOfService}</Link>
                            {t.consentMiddle}
                            <Link to="/legal/privacy" target="_blank" className="underline font-bold hover:text-primary" onClick={(e) => e.stopPropagation()}>{t.privacyPolicy}</Link>
                            {t.consentSuffix}
                        </label>
                    </div>

                    {error && (
                        <motion.div
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="p-3 bg-red-50 border border-red-100 rounded-xl text-red-600 text-xs flex items-center gap-2 text-left"
                        >
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </motion.div>
                    )}

                    {/* 2. 名为“快捷登录”的按钮 */}
                    <Button
                        onClick={handleWeChatLoginClick}
                        disabled={loading}
                        className="w-full py-7 rounded-2xl font-black text-lg bg-primary hover:bg-primary/90 text-white shadow-xl hover:shadow-primary/20 transition-all active:scale-[0.98]"
                    >
                        {loading ? (
                            <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
                        ) : (
                            <span>{language === 'zh' ? '快捷登录' : 'Quick Log In'}</span>
                        )}
                    </Button>

                    {/* WeChat review rejects forced login — browsing must stay
                        open to logged-out users, so give them a way out. */}
                    <button
                        type="button"
                        onClick={() => navigate('/')}
                        className="w-full py-2 text-sm font-medium text-slate-500 active:text-primary"
                    >
                        {language === 'zh' ? '暂不登录，先逛逛' : 'Not now, just browsing'}
                    </button>
                </motion.div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6 overflow-hidden relative">
            <SEO title={language === 'zh' ? '登录' : 'Login'} />
            {/* Background Orbs */}
            <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-primary/10 rounded-full blur-[120px] animate-pulse" />
            <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-secondary/10 rounded-full blur-[120px] animate-pulse" />

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full max-w-[1000px] grid lg:grid-cols-2 bg-white rounded-[32px] shadow-2xl overflow-hidden border border-white/20 backdrop-blur-sm"
            >
                {/* Left Tier: Hero & Branding */}
                <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-primary via-primary/90 to-primary/80 text-white relative">
                    <div className="relative z-10">
                        <div className="w-12 h-12 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center mb-8">
                            <img src="/logo.png" alt="JWD" className="w-8 h-8 object-contain" />
                        </div>
                        <h2 className="text-4xl font-black mb-4 leading-tight">
                            {t.heroTitle}
                        </h2>
                        <p className="text-white/80 text-lg max-w-sm">
                            {t.heroSubtitle}
                        </p>
                    </div>

                    <div className="relative z-10 space-y-6">
                        <div className="flex -space-x-3">
                            {[1, 2, 3, 4].map((i) => (
                                <div key={i} className="w-10 h-10 rounded-full border-2 border-primary bg-white/10 backdrop-blur-md overflow-hidden">
                                    <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=user${i}`} alt="avatar" />
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Decorative Elements */}
                    <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -mr-32 -mt-32 blur-3xl" />
                    <div className="absolute bottom-0 left-0 w-64 h-64 bg-black/5 rounded-full -ml-32 -mb-32 blur-3xl" />
                </div>

                {/* Right Tier: Auth Forms */}
                <div className="p-8 lg:p-12">
                    <div className="max-w-md mx-auto h-full flex flex-col justify-center">
                        {/* Mobile Header / Brand */}
                        <div className="lg:hidden text-center mb-10">
                            <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-xl border border-muted">
                                <img src="/logo.png" alt="JWD" className="w-11 h-11 object-contain" />
                            </div>
                            <h1 className="text-3xl font-black text-slate-900">{t.welcomeBackMobile}</h1>
                        </div>

                        <div className="hidden lg:block mb-10">
                            <h1 className="text-3xl font-black text-slate-900">{t.loginTitle}</h1>
                        </div>

                        {/* Prominent, always-visible consent checkbox — this page can
                            silently register a brand-new account (OTP/social/WeChat all
                            auto-create on first use), so it needs the same enforced
                            agreement Register.tsx already has, not just a passive footer
                            link. Placed first, above every login method, so it applies
                            regardless of which one is used below. */}
                        <div className="flex items-start gap-2.5 mb-6 p-3 rounded-xl bg-primary/5 border border-primary/10">
                            <input
                                type="checkbox"
                                id="login-tos-consent"
                                checked={agreedToTerms}
                                onChange={(e) => { setAgreedToTerms(e.target.checked); setError(null); }}
                                className="mt-0.5 w-5 h-5 rounded border-gray-300 text-primary focus:ring-primary shrink-0"
                            />
                            <label htmlFor="login-tos-consent" className="text-sm text-slate-700 leading-snug font-medium select-none cursor-pointer">
                                {t.consentPrefix}
                                <Link to="/legal/terms" target="_blank" className="underline font-bold hover:text-primary" onClick={(e) => e.stopPropagation()}>{t.termsOfService}</Link>
                                {t.consentMiddle}
                                <Link to="/legal/privacy" target="_blank" className="underline font-bold hover:text-primary" onClick={(e) => e.stopPropagation()}>{t.privacyPolicy}</Link>
                                {t.consentSuffix}
                            </label>
                        </div>

                        <div className="space-y-6">
                            {/* Quick sign-in (WeChat/Google/Apple) — leads ahead of the
                                phone/email form since it's the fastest path for most
                                returning users. Hidden entirely if none are available
                                (e.g. inside the Mini Program's web-view). */}
                            {hasOAuthOptions && (
                                <div className="space-y-4">
                                    <p className="text-xs font-black text-slate-400 text-center uppercase tracking-widest">{t.thirdPartyLogin}</p>
                                    <div className="flex justify-center gap-3">
                                        {showWeChatLogin && (
                                            inMiniProgram ? (
                                                <button
                                                    onClick={handleWeChatLoginClick}
                                                    disabled={loading}
                                                    aria-label={language === 'zh' ? '手机号快捷登录' : 'Quick Mobile Sign-In'}
                                                    title={language === 'zh' ? '手机号快捷登录' : 'Quick Mobile Sign-In'}
                                                    className="w-full py-4 px-4 border-2 border-primary/20 bg-primary/5 hover:bg-primary/10 text-primary font-bold rounded-2xl flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                                                >
                                                    <Smartphone className="w-5 h-5" />
                                                    <span>{language === 'zh' ? '手机号快捷登录' : 'Quick Mobile Sign-In'}</span>
                                                </button>
                                            ) : (
                                                <button
                                                    onClick={handleWeChatLoginClick}
                                                    disabled={loading}
                                                    aria-label={language === 'zh' ? '微信登录' : 'WeChat'}
                                                    title={language === 'zh' ? '微信登录' : 'WeChat'}
                                                    className="flex-1 max-w-[88px] flex items-center justify-center py-4 border-2 border-slate-100 rounded-2xl hover:bg-slate-50 hover:border-slate-200 transition-all disabled:opacity-50"
                                                >
                                                    <svg className="w-6 h-6 text-[#07C160]" viewBox="0 0 24 24" fill="currentColor">
                                                        <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088v-.035h-.406zm-1.961 3.445c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" />
                                                    </svg>
                                                </button>
                                            )
                                        )}
                                        {showGoogleApple && (
                                            <>
                                                <button
                                                    onClick={() => handleSocialLogin('google')}
                                                    disabled={loading}
                                                    aria-label="Google"
                                                    title="Google"
                                                    className="flex-1 max-w-[88px] flex items-center justify-center py-4 border-2 border-slate-100 rounded-2xl hover:bg-slate-50 hover:border-slate-200 transition-all disabled:opacity-50"
                                                >
                                                    <svg className="w-6 h-6" viewBox="0 0 24 24">
                                                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                                                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                                                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                                                    </svg>
                                                </button>
                                                <button
                                                    onClick={() => handleSocialLogin('apple')}
                                                    disabled={loading}
                                                    aria-label="Apple"
                                                    title="Apple"
                                                    className="flex-1 max-w-[88px] flex items-center justify-center py-4 border-2 border-slate-100 rounded-2xl hover:bg-slate-50 hover:border-slate-200 transition-all disabled:opacity-50"
                                                >
                                                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                                                        <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
                                                    </svg>
                                                </button>
                                            </>
                                        )}
                                    </div>
                                    <div className="relative pt-2">
                                        <div className="absolute inset-0 top-1/2 border-t border-slate-100" />
                                        <div className="relative flex justify-center">
                                            <span className="bg-white px-3 text-xs font-bold text-slate-400 uppercase tracking-widest">{t.orDivider}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <AnimatePresence mode="wait">
                                {step === 'INPUT' ? (
                                    <motion.div
                                        key="input"
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 20 }}
                                        className="space-y-6"
                                    >
                                        {!showPasswordLogin ? (
                                            <form onSubmit={handleSendOtp} className="space-y-4">
                                                <div className="space-y-2">
                                                    <label className="text-sm font-bold text-slate-700 ml-1">{t.phoneOrEmailLabel}</label>
                                                    <div className="relative group">
                                                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors">
                                                            {identifierType === 'phone' ? <Phone className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
                                                        </div>
                                                        <input
                                                            type="text"
                                                            required
                                                            value={identifier}
                                                            onChange={(e) => handleIdentifierChange(e.target.value)}
                                                            placeholder={t.phoneOrEmailPlaceholder}
                                                            className="w-full pl-12 pr-4 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all outline-none font-medium"
                                                        />
                                                    </div>
                                                </div>

                                                {error && (
                                                    <motion.div
                                                        initial={{ opacity: 0, scale: 0.95 }}
                                                        animate={{ opacity: 1, scale: 1 }}
                                                        className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-sm flex items-start gap-3"
                                                    >
                                                        <AlertCircle className="w-5 h-5 shrink-0" />
                                                        <span>{error}</span>
                                                    </motion.div>
                                                )}

                                                <Button
                                                    type="submit"
                                                    disabled={loading || !identifierType}
                                                    className="w-full py-7 rounded-2xl font-black text-lg bg-primary hover:bg-primary/90 shadow-xl hover:shadow-primary/20 transition-all active:scale-[0.98]"
                                                >
                                                    {loading ? (
                                                        <div className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                    ) : (
                                                        <span className="flex items-center gap-2">
                                                            {t.getCode} <ArrowRight className="w-5 h-5" />
                                                        </span>
                                                    )}
                                                </Button>
                                            </form>
                                        ) : (
                                            <form onSubmit={handlePasswordLogin} className="space-y-4">
                                                <div className="space-y-4">
                                                    <div className="space-y-2">
                                                        <label className="text-sm font-bold text-slate-700 ml-1">{t.emailLabel}</label>
                                                        <div className="relative group">
                                                            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-primary transition-colors" />
                                                            <input
                                                                type="email"
                                                                required
                                                                value={email}
                                                                onChange={(e) => setEmail(e.target.value)}
                                                                placeholder="your@email.com"
                                                                className="w-full pl-12 pr-4 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all outline-none font-medium"
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="space-y-2">
                                                        <div className="flex items-center justify-between px-1">
                                                            <label className="text-sm font-bold text-slate-700">{t.passwordLabel}</label>
                                                            <Link to="/forgot-password" className="text-xs text-primary font-bold hover:underline">
                                                                {t.forgotPassword}
                                                            </Link>
                                                        </div>
                                                        <div className="relative group">
                                                            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-primary transition-colors" />
                                                            <input
                                                                type={showPassword ? "text" : "password"}
                                                                required
                                                                value={password}
                                                                onChange={(e) => setPassword(e.target.value)}
                                                                placeholder="••••••••"
                                                                className="w-full pl-12 pr-12 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all outline-none font-medium"
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => setShowPassword(!showPassword)}
                                                                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                                                            >
                                                                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>

                                                {error && (
                                                    <div className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-sm flex items-start gap-3">
                                                        <AlertCircle className="w-5 h-5 shrink-0" />
                                                        <span>{error}</span>
                                                    </div>
                                                )}

                                                <Button
                                                    type="submit"
                                                    disabled={loading}
                                                    className="w-full py-7 rounded-2xl font-black text-lg bg-slate-900 hover:bg-slate-800 shadow-xl transition-all"
                                                >
                                                    {loading ? t.loggingIn : t.loginNow}
                                                </Button>
                                            </form>
                                        )}
                                    </motion.div>
                                ) : (
                                    <motion.div
                                        key="verify"
                                        initial={{ opacity: 0, x: 20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: -20 }}
                                        className="space-y-6"
                                    >
                                        <div className="bg-primary/5 rounded-2xl p-4 border border-primary/20 flex items-center gap-3">
                                            <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center text-primary">
                                                {identifierType === 'phone' ? <Phone className="w-5 h-5" /> : <Mail className="w-5 h-5" />}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-xs text-primary/60 font-bold uppercase tracking-wider">{t.codeSentTo}</p>
                                                <p className="text-sm font-black truncate">{identifier}</p>
                                            </div>
                                            <button
                                                onClick={() => setStep('INPUT')}
                                                className="text-xs font-bold text-primary hover:underline underline-offset-4"
                                            >
                                                {t.change}
                                            </button>
                                        </div>

                                        <form onSubmit={handleVerifyOtp} className="space-y-4">
                                            <div className="space-y-2">
                                                <label className="text-sm font-bold text-slate-700 ml-1">{t.codeLabel}</label>
                                                <input
                                                    type="text"
                                                    required
                                                    maxLength={6}
                                                    value={otpCode}
                                                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                                                    placeholder="0 0 0 0 0 0"
                                                    className="w-full py-5 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary/10 transition-all outline-none font-black text-center text-2xl tracking-[0.5em] placeholder:tracking-normal placeholder:font-medium placeholder:text-sm"
                                                    autoFocus
                                                />
                                            </div>

                                            {error && (
                                                <div className="p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600 text-sm flex items-start gap-3">
                                                    <AlertCircle className="w-5 h-5 shrink-0" />
                                                    <span>{error}</span>
                                                </div>
                                            )}

                                            <Button
                                                type="submit"
                                                disabled={loading || otpCode.length !== 6}
                                                className="w-full py-7 rounded-2xl font-black text-lg bg-primary hover:bg-primary/90 shadow-xl transition-all"
                                            >
                                                {loading ? t.verifying : t.confirmLogin}
                                            </Button>

                                            <p className="text-center text-sm text-muted-foreground pt-2">
                                                {t.noCode}{" "}
                                                {timer > 0 ? (
                                                    <span className="text-slate-400 font-bold">{t.resendIn(timer)}</span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={handleSendOtp}
                                                        disabled={loading}
                                                        className="text-primary font-bold hover:underline"
                                                    >
                                                        {t.resend}
                                                    </button>
                                                )}
                                            </p>
                                        </form>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            {/* Toggle Login Method */}
                            {step === 'INPUT' && (
                                <div className="pt-2">
                                    <button
                                        onClick={() => {
                                            setShowPasswordLogin(!showPasswordLogin);
                                            setError(null);
                                        }}
                                        className="w-full py-3 text-sm font-bold text-slate-500 hover:text-primary transition-colors flex items-center justify-center gap-2"
                                    >
                                        {!showPasswordLogin ? (
                                            <><Lock className="w-4 h-4" /> {t.usePasswordLogin}</>
                                        ) : (
                                            <><Phone className="w-4 h-4" /> {t.useOtpLogin}</>
                                        )}
                                    </button>
                                </div>
                            )}

                            {/* Bottom tier */}
                            <div className="pt-6 text-center">
                                <p className="text-slate-500 font-medium">
                                    {t.noAccount}{" "}
                                    <Link to="/register" className="text-primary font-black hover:underline inline-flex items-center gap-1 group">
                                        <UserPlus className="w-4 h-4" /> {t.startExperience}
                                    </Link>
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            </motion.div>
            <Dialog open={weChatHelpOpen} onOpenChange={setWeChatHelpOpen}>
                <DialogContent className="sm:max-w-sm rounded-3xl" data-wechat-help>
                    <DialogHeader>
                        <DialogTitle>{language === 'zh' ? '用微信登录' : 'Sign in with WeChat'}</DialogTitle>
                        <DialogDescription>
                            {language === 'zh'
                                ? '微信登录要在微信里打开渥帮。用手机微信扫下面的码，或者复制链接到微信里打开。'
                                : 'WeChat sign-in works inside WeChat. Scan this code with WeChat on your phone, or copy the link and open it in WeChat.'}
                        </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col items-center gap-4 py-2">
                        <div className="hidden sm:block bg-white p-3 rounded-2xl border">
                            <QRCodeSVG value={getShareUrl('/login')} size={180} />
                        </div>
                        <Button
                            variant="outline"
                            className="w-full rounded-xl font-bold"
                            onClick={async () => {
                                try {
                                    await navigator.clipboard.writeText(getShareUrl('/login'));
                                    toast.success(language === 'zh' ? '链接已复制，到微信里粘贴打开' : 'Link copied. Paste it in WeChat to open.');
                                } catch {
                                    toast.error(language === 'zh' ? '复制失败' : 'Copy failed');
                                }
                            }}
                        >
                            <Copy className="w-4 h-4 mr-2" />
                            {language === 'zh' ? '复制登录链接' : 'Copy sign-in link'}
                        </Button>
                        <p className="text-xs text-muted-foreground text-center">
                            {language === 'zh'
                                ? '扫码后是在手机上登录。在这台设备上，可以用手机号、邮箱、Google 或 Apple 登录。'
                                : 'Scanning signs you in on your phone. On this device, use phone, email, Google or Apple.'}
                        </p>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default Login;
