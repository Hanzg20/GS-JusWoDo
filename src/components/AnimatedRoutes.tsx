import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AnimatePresence } from "framer-motion";
import { PageTransition } from "./PageTransition";
import { Loading } from "./Loading";
import { AdminGate } from "./admin/AdminGate";
import { PAYMENTS_ENABLED } from "@/config/launchFlags";

// Critical Path (Static Import)
import Index from "../pages/Index";

// Lazy Loaded Routes
const ServiceDetail = lazy(() => import("../pages/ServiceDetail"));
const Publish = lazy(() => import("../pages/Publish"));
const Profile = lazy(() => import("../pages/Profile"));
const CategoryListing = lazy(() => import("../pages/CategoryListing"));
const Login = lazy(() => import("../pages/Login"));
const WeChatCallback = lazy(() => import("../pages/WeChatCallback"));
const Register = lazy(() => import("../pages/Register"));
const ForgotPassword = lazy(() => import("../pages/ForgotPassword"));
const ResetPassword = lazy(() => import("../pages/ResetPassword"));
const Chat = lazy(() => import("../pages/Chat"));
const AdminMessages = lazy(() => import("../pages/admin/AdminMessages"));
const AdminKnowledgeBase = lazy(() => import("../pages/admin/AdminKnowledgeBase"));
const AdminCredentials = lazy(() => import("../pages/admin/AdminCredentials"));
const AdminReviewQr = lazy(() => import("../pages/admin/AdminReviewQr"));
const AdminSearchMisses = lazy(() => import("../pages/admin/AdminSearchMisses"));
const AdminAgentKeys = lazy(() => import("../pages/admin/AdminAgentKeys"));
const AdminStats = lazy(() => import("../pages/admin/AdminStats"));
const Orders = lazy(() => import("../pages/Orders"));
const OrderDetail = lazy(() => import("../pages/OrderDetail"));
const Cart = lazy(() => import("../pages/Cart"));
const Community = lazy(() => import("../pages/Community"));
const CommunityPostDetail = lazy(() => import("../pages/CommunityPostDetail"));
const UserProfile = lazy(() => import("../pages/UserProfile"));
const MyListings = lazy(() => import("../pages/MyListings"));
const ProviderDashboard = lazy(() => import("../pages/ProviderDashboard"));
const ReviewSubmission = lazy(() => import("../pages/ReviewSubmission"));
const LeaveReview = lazy(() => import("../pages/LeaveReview"));
const ProviderProfile = lazy(() => import("../pages/ProviderProfile"));
const BecomeProvider = lazy(() => import("../pages/BecomeProvider"));
const About = lazy(() => import("../pages/About"));
const PersonalProfile = lazy(() => import("../pages/PersonalProfile"));
const LanguageSettings = lazy(() => import("../pages/LanguageSettings"));
const Wallet = lazy(() => import("../pages/Wallet"));
const Addresses = lazy(() => import("../pages/Addresses"));
const QuickScanCheckout = lazy(() => import("../pages/QuickScanCheckout"));
const PaymentSuccess = lazy(() => import("../pages/PaymentSuccess"));
const MapDiscovery = lazy(() => import("../pages/MapDiscovery"));
const Notifications = lazy(() => import("../pages/Notifications"));
const HelpCenter = lazy(() => import("../pages/HelpCenter"));
const NotFound = lazy(() => import("../pages/NotFound"));
const Contact = lazy(() => import("../pages/Contact"));
const Privacy = lazy(() => import("../pages/legal/Privacy"));
const Terms = lazy(() => import("../pages/legal/Terms"));
const ComingSoon = lazy(() => import("../pages/ComingSoon"));
const Checkout = lazy(() => import("../pages/Checkout"));

export const AnimatedRoutes = () => {
    const location = useLocation();

    return (
        <Suspense fallback={<Loading />}>
            <AnimatePresence mode="wait">
                <Routes location={location} key={location.pathname}>
                    <Route path="/" element={<PageTransition><Index /></PageTransition>} />
                    <Route path="/service/:id" element={<PageTransition><ServiceDetail /></PageTransition>} />
                    <Route path="/post-gig" element={<PageTransition><Publish /></PageTransition>} />
                    <Route path="/publish" element={<PageTransition><Publish /></PageTransition>} />
                    <Route path="/profile" element={<PageTransition><Profile /></PageTransition>} />
                    <Route path="/category/:type" element={<PageTransition><CategoryListing /></PageTransition>} />
                    <Route path="/search" element={<PageTransition><CategoryListing /></PageTransition>} />
                    <Route path="/login" element={<PageTransition><Login /></PageTransition>} />
                    <Route path="/auth/wechat/callback" element={<WeChatCallback />} />
                    <Route path="/register" element={<PageTransition><Register /></PageTransition>} />
                    <Route path="/forgot-password" element={<PageTransition><ForgotPassword /></PageTransition>} />
                    <Route path="/reset-password" element={<PageTransition><ResetPassword /></PageTransition>} />
                    <Route path="/chat" element={<PageTransition><Chat /></PageTransition>} />
                    <Route path="/admin/messages" element={<PageTransition><AdminGate><AdminMessages /></AdminGate></PageTransition>} />
                    <Route path="/admin/knowledge-base" element={<PageTransition><AdminGate><AdminKnowledgeBase /></AdminGate></PageTransition>} />
                    <Route path="/admin/credentials" element={<PageTransition><AdminGate><AdminCredentials /></AdminGate></PageTransition>} />
                    <Route path="/admin/review-qr" element={<PageTransition><AdminGate><AdminReviewQr /></AdminGate></PageTransition>} />
                    <Route path="/admin/search-misses" element={<PageTransition><AdminGate><AdminSearchMisses /></AdminGate></PageTransition>} />
                    <Route path="/admin/agent-keys" element={<PageTransition><AdminGate><AdminAgentKeys /></AdminGate></PageTransition>} />
                    <Route path="/admin/stats" element={<PageTransition><AdminGate><AdminStats /></AdminGate></PageTransition>} />
                    {/* Merchants are regular listings now; keeps already-shared links working. */}
                    <Route path="/directory" element={<Navigate to="/category/service" replace />} />
                    <Route path="/messages" element={<PageTransition><Chat /></PageTransition>} />
                    <Route path="/orders" element={<PageTransition><Orders /></PageTransition>} />
                    <Route path="/orders/:id" element={<PageTransition><OrderDetail /></PageTransition>} />
                    {PAYMENTS_ENABLED && <Route path="/checkout" element={<PageTransition><Checkout /></PageTransition>} />}
                    {PAYMENTS_ENABLED && <Route path="/cart" element={<PageTransition><Cart /></PageTransition>} />}
                    <Route path="/community" element={<PageTransition><Community /></PageTransition>} />
                    <Route path="/community/:id" element={<PageTransition><CommunityPostDetail /></PageTransition>} />
                    <Route path="/user/:userId" element={<PageTransition><UserProfile /></PageTransition>} />
                    <Route path="/my-listings" element={<PageTransition><MyListings /></PageTransition>} />
                    <Route path="/provider/dashboard" element={<PageTransition><ProviderDashboard /></PageTransition>} />
                    <Route path="/provider/orders" element={<PageTransition><Orders /></PageTransition>} />
                    <Route path="/review/:id" element={<PageTransition><ReviewSubmission /></PageTransition>} />
                    <Route path="/leave-review/:listingId" element={<PageTransition><LeaveReview /></PageTransition>} />
                    <Route path="/provider/:providerId" element={<PageTransition><ProviderProfile /></PageTransition>} />
                    <Route path="/become-provider" element={<PageTransition><BecomeProvider /></PageTransition>} />
                    <Route path="/about" element={<PageTransition><About /></PageTransition>} />
                    <Route path="/settings/profile" element={<PageTransition><PersonalProfile /></PageTransition>} />
                    <Route path="/settings/language" element={<PageTransition><LanguageSettings /></PageTransition>} />
                    {PAYMENTS_ENABLED && <Route path="/wallet" element={<PageTransition><Wallet /></PageTransition>} />}
                    <Route path="/addresses" element={<PageTransition><Addresses /></PageTransition>} />
                    {PAYMENTS_ENABLED && <Route path="/scan/:id" element={<PageTransition><QuickScanCheckout /></PageTransition>} />}
                    {PAYMENTS_ENABLED && <Route path="/payment-success" element={<PageTransition><PaymentSuccess /></PageTransition>} />}
                    <Route path="/discover" element={<PageTransition><MapDiscovery /></PageTransition>} />
                    <Route path="/user/:userId/followers" element={<PageTransition><ComingSoon /></PageTransition>} />
                    <Route path="/user/:userId/following" element={<PageTransition><ComingSoon /></PageTransition>} />
                    <Route path="/notifications" element={<PageTransition><Notifications /></PageTransition>} />
                    <Route path="/settings" element={<PageTransition><PersonalProfile /></PageTransition>} />
                    <Route path="/help" element={<PageTransition><HelpCenter /></PageTransition>} />
                    <Route path="/contact" element={<PageTransition><Contact /></PageTransition>} />
                    <Route path="/legal/privacy" element={<PageTransition><Privacy /></PageTransition>} />
                    <Route path="/legal/terms" element={<PageTransition><Terms /></PageTransition>} />
                    <Route path="/verification" element={<Navigate to="/profile" replace />} />
                    <Route path="/favorites" element={<PageTransition><ComingSoon /></PageTransition>} />
                    <Route path="*" element={<PageTransition><NotFound /></PageTransition>} />
                </Routes>
            </AnimatePresence>
        </Suspense>
    );
};
