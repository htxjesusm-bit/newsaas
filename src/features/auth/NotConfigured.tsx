import { ButtonLink } from '@/components/ui/Button';
import { AuthLayout } from './AuthLayout';

/** Shown when sign-in is not configured. Production builds never fall back to an unauthenticated app. */
export function NotConfigured() {
  return (
    <AuthLayout title="Accounts aren’t set up yet">
      <p className="notice notice--warn">
        This deployment has no Supabase connection. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in the hosting
        environment, then redeploy. See <code>docs/DEPLOYMENT.md</code>.
      </p>
      <ButtonLink to="/home">Back to home page</ButtonLink>
    </AuthLayout>
  );
}
