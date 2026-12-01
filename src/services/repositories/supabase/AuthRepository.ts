import { supabase } from '@/lib/supabase';
import { IAuthRepository } from '../interfaces';
import { User } from '@/types/domain';
import { compressImage } from '@/lib/compressImage';
import { loadOwnProfile, toUser } from '@/lib/ownProfile';

export class SupabaseAuthRepository implements IAuthRepository {
    async signInWithOtp(email: string): Promise<void> {
        const { error } = await supabase.auth.signInWithOtp({
            email,
            options: {
                emailRedirectTo: window.location.origin,
            }
        });
        if (error) throw error;
    }

    async resetPasswordForEmail(email: string): Promise<void> {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
    }

    async updatePassword(newPassword: string): Promise<void> {
        const { error } = await supabase.auth.updateUser({
            password: newPassword
        });
        if (error) throw error;
    }

    async logout(): Promise<void> {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
    }

    async signInWithGoogle(): Promise<void> {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin,
                queryParams: {
                    access_type: 'offline',
                    prompt: 'consent',
                }
            }
        });
        if (error) throw error;
    }

    async signInWithApple(): Promise<void> {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'apple',
            options: {
                redirectTo: window.location.origin
            }
        });
        if (error) throw error;
    }

    async updateProfile(userId: string, data: Partial<User>): Promise<User> {
        const updateData: any = {};
        if (data.name) updateData.name = data.name;
        if (data.avatar) updateData.avatar = data.avatar;
        if (data.phone) updateData.phone = data.phone;
        if (data.bio) updateData.bio = data.bio;
        if (data.settings) updateData.settings = data.settings;
        if (data.nodeId) updateData.node_id = data.nodeId;

        const { error, count } = await supabase
            .from('user_profiles')
            .update(updateData, { count: 'exact' })
            .eq('id', userId);

        if (error) {
            throw error;
        }

        const { data: profile, error: loadError } = await loadOwnProfile();
        if (loadError) throw loadError;
        if (!profile) throw new Error('User not found after update');
        return toUser(profile);
    }

    async uploadAvatar(userId: string, original: File): Promise<string> {
        // Avatars only ever render small — 512px is plenty.
        const file = await compressImage(original, { maxDim: 512 });
        const fileExt = file.name.split('.').pop();
        const fileName = `${userId}/${Date.now()}.${fileExt}`;
        const filePath = `avatars/${fileName}`;

        const { error: uploadError } = await supabase.storage
            .from('avatars')
            .upload(fileName, file, {
                upsert: true
            });

        if (uploadError) throw uploadError;

        const { data } = supabase.storage
            .from('avatars')
            .getPublicUrl(fileName);

        return data.publicUrl;
    }
}
