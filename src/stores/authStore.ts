import { create } from 'zustand';
import { User } from '@/types/domain';
import { supabase, onAuthStateChange } from '@/lib/supabase';
import { loadOwnProfile, toUser } from '@/lib/ownProfile';

interface AuthState {
    currentUser: User | null;
    isLoading: boolean;
    login: (user: User) => void;
    logout: () => void;
    updateUser: (updates: Partial<User>) => void;
    refreshBalance: () => Promise<void>;
    initializeAuth: (forcedSession?: any) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
    currentUser: null,
    isLoading: true,

    login: (user: User) => {
        set({ currentUser: user, isLoading: false });
    },

    logout: async () => {
        // Sign out from Supabase
        try {
            await supabase.auth.signOut();
        } catch (error) {
            console.error('Error signing out from Supabase:', error);
        }

        set({ currentUser: null, isLoading: false });
    },

    updateUser: (updates: Partial<User>) => {
        const currentUser = get().currentUser;
        if (currentUser) {
            set({ currentUser: { ...currentUser, ...updates } });
        }
    },

    refreshBalance: async () => {
        const currentUser = get().currentUser;
        if (!currentUser) return;

        try {
            const { data, error } = await loadOwnProfile();

            if (!error && data) {
                set({ currentUser: { ...currentUser, beansBalance: data.beans_balance } });
            }
        } catch (error) {
            console.error('Error refreshing balance:', error);
        }
    },

    initializeAuth: async (forcedSession?: any) => {
        set({ isLoading: true });

        try {
            // Use forced session if provided, otherwise get from Supabase
            const { data: { session } } = forcedSession ? { data: { session: forcedSession } } : await supabase.auth.getSession();

            if (session?.user) {
                // Fetch user profile from database
                let { data: profile, error } = await loadOwnProfile();

                // If profile doesn't exist, create it (for phone/OAuth login)
                if (!profile && !error) {
                    console.log('📝 Creating user_profiles for new user:', session.user.id);

                    // Generate default name
                    let defaultName = 'Neighbor';
                    if (session.user.user_metadata?.name || session.user.user_metadata?.full_name) {
                        defaultName = session.user.user_metadata.name || session.user.user_metadata.full_name;
                    } else if (session.user.email) {
                        defaultName = session.user.email.split('@')[0];
                    } else if (session.user.phone) {
                        defaultName = `User_${session.user.phone.slice(-4)}`;
                    }

                    // Create user_profiles
                    const { error: insertError } = await supabase
                        .from('user_profiles')
                        .insert({
                            id: session.user.id,
                            email: session.user.email || null,
                            phone: session.user.phone || null,
                            name: defaultName,
                            // No hardcoded fallback node — leave unset so
                            // CommunityContext's geolocation effect (which
                            // only runs once a profile lacks a node) can
                            // actually place this person for real instead of
                            // silently parking every new signup in one node.
                            node_id: null,
                            avatar: session.user.user_metadata?.avatar_url ||
                                session.user.user_metadata?.picture ||
                                `https://api.dicebear.com/7.x/avataaars/svg?seed=${session.user.id}`,
                            roles: ['BUYER'],
                            beans_balance: 100 // Welcome Bonus
                        });

                    if (insertError) {
                        console.error('❌ Error creating user profile:', insertError);
                        set({ currentUser: null, isLoading: false });
                        return;
                    }

                    ({ data: profile, error } = await loadOwnProfile());
                    if (error) throw error;
                    console.log('✅ Successfully created user_profiles for:', session.user.id);
                } else if (error) {
                    console.error('❌ Error fetching user profile:', error);
                    set({ currentUser: null, isLoading: false });
                    return;
                }

                if (!profile) {
                    set({ currentUser: null, isLoading: false });
                    return;
                }

                const user = toUser(profile);

                // Sync language from profile to config store if present
                if (user.settings?.language) {
                    const { language, setLanguage } = await import('@/stores/configStore').then(m => m.useConfigStore.getState());
                    if (language !== user.settings?.language) {
                        console.log(`[Auth] Syncing language from profile: ${user.settings?.language}`);
                        setLanguage(user.settings?.language);
                    }
                }

                set({ currentUser: user, isLoading: false });
            } else {
                // If no session from Supabase, we are logged out
                set({ currentUser: null, isLoading: false });
            }
        } catch (error) {
            console.error('Error initializing auth:', error);
            set({ currentUser: null, isLoading: false });
        }
    },
}));

// Subscribe to Supabase auth state changes
onAuthStateChange(async (session) => {
    const store = useAuthStore.getState();

    if (session?.user) {
        // User logged in - initialize/refresh auth state
        await store.initializeAuth();
    } else {
        // User logged out - clear state
        if (store.currentUser) {
            store.logout();
        }
    }
});

// Auto-initialize on app load
if (typeof window !== 'undefined') {
    useAuthStore.getState().initializeAuth();
}
