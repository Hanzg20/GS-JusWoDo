-- The signed-in user's own profile, with every field. It only adds a function;
-- no existing permission changes. Run it BEFORE deploying the frontend that
-- calls it (src/lib/ownProfile.ts), or nobody can load their profile.
--
-- The app must not select '*' from user_profiles: everyone else's profile is
-- limited to public fields. Safe to run again.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_my_profile()
RETURNS SETOF public.user_profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT * FROM public.user_profiles WHERE id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

SELECT '完成：登录用户可以读取自己的资料' AS result;
