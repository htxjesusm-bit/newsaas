import Stripe from 'stripe';

/**
 * Server-side Stripe client for Vercel functions in `/api`.
 * Never import this from `src/`: the secret key must not reach the browser bundle.
 */
let client: Stripe | null = null;

export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new HttpError(503, 'Billing is not configured: STRIPE_SECRET_KEY is missing.');
  client ??= new Stripe(key);
  return client;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
