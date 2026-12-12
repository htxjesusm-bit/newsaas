// UNUSED: replaced by src/features/site/Legal.tsx. Candidate for removal.
import { Link } from 'react-router-dom';
import { AuthLayout } from './AuthLayout';

export function Legal({ kind }: { kind: 'terms' | 'privacy' }) {
  const name = kind === 'terms' ? 'Terms of Service' : 'Privacy Policy';
  return (
    <AuthLayout title={name} footer={<Link to="/home" className="link">Back</Link>}>
      <p className="notice notice--warn">Placeholder. The {name} text has not been written. Have qualified counsel provide it and replace this page before accepting real customers.</p>
    </AuthLayout>
  );
}
