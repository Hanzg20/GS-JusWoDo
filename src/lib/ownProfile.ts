import { supabase } from '@/lib/supabase';
import { User } from '@/types/domain';

/**
 * The signed-in user's own profile row. Private fields (email, phone, beans...)
 * are only available this way, so don't select them, or '*', from
 * user_profiles. See supabase/migrations/20261130_get_my_profile.sql.
 */
export const loadOwnProfile = () => supabase.rpc('get_my_profile').maybeSingle<any>();

export const toUser = (profile: any): User => ({
    id: profile.id,
    email: profile.email,
    name: profile.name,
    avatar: profile.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${profile.id}`,
    phone: profile.phone,
    bio: profile.bio,
    settings: profile.settings,
    roles: profile.roles || ['BUYER'],
    permissions: profile.permissions || [],
    joinedDate: profile.created_at,
    beansBalance: profile.beans_balance || 0,
    providerProfileId: profile.provider_profile_id,
    isVerifiedProvider: !!profile.provider_profile_id,
    nodeId: profile.node_id,
    jwdCode: profile.jwd_code,
});
