import { ButtonLink } from '@/components/ui/Button';
import { AuthLayout } from './AuthLayout';

export function NotConfigured() {
  return (
    <AuthLayout title="Accounts aren’t set up yet">
      <p className="notice notice--warn">This deployment has no Supabase connection. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then redeploy. Until then the app runs in labeled demo mode without sign-in.</p>
      <ButtonLink to="/" variant="primary">Open demo workspace</ButtonLink>
    </AuthLayout>
  );
}
