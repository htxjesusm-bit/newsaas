import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved = vi.hoisted(() => ({ id: null as string | null }));
const customers = vi.hoisted(() => ({ retrieve: vi.fn(), create: vi.fn() }));
vi.mock('./stripe.js', () => ({ getStripe: () => ({ customers }) }));
vi.mock('./db.js', () => ({
  db: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: saved.id ? { stripe_customer_id: saved.id } : null }) }) }),
      upsert: async (row: { stripe_customer_id: string }) => { saved.id = row.stripe_customer_id; return { error: null }; },
    }),
  }),
}));
import { getOrCreateCustomer } from './customer.js';

describe('getOrCreateCustomer', () => {
  beforeEach(() => { vi.resetAllMocks(); saved.id = 'cus_old'; customers.create.mockResolvedValue({ id: 'cus_new' }); });

  it('reuses a customer Stripe knows', async () => {
    customers.retrieve.mockResolvedValue({ id: 'cus_old' });
    expect(await getOrCreateCustomer('c1')).toBe('cus_old');
    expect(customers.create).not.toHaveBeenCalled();
  });
  it('replaces a customer saved in the other Stripe mode', async () => {
    customers.retrieve.mockRejectedValue(Object.assign(new Error('No such customer'), { code: 'resource_missing' }));
    expect(await getOrCreateCustomer('c1')).toBe('cus_new');
    expect(saved.id).toBe('cus_new');
  });
  it('does not replace the customer on other Stripe errors', async () => {
    customers.retrieve.mockRejectedValue(new Error('timeout'));
    await expect(getOrCreateCustomer('c1')).rejects.toThrow('timeout');
    expect(saved.id).toBe('cus_old');
  });
});
