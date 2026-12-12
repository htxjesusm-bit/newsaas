import { authConfigured } from '@/core/auth/supabase';

/**
 * There is no demo mode. Without Supabase configuration the app shows a "not configured" screen.
 * The only exception is the EMPTY local workspace for automated browser tests, which requires a
 * development build AND VITE_LOCAL_TEST=1. Production builds can never enable it.
 */
export const localTestMode = !authConfigured && import.meta.env.DEV && import.meta.env.VITE_LOCAL_TEST === '1';
export const misconfigured = !authConfigured && !localTestMode;
