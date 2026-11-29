import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyHealingProposal,
  getBudgetsSummary,
  getHealingProposals,
  revertHealingProposal,
  subscribeToBudgetUpdates,
  updateBudgetRules,
} from '../budgets-api';

vi.hoisted(() => {
  process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
});

vi.mock('@/context/auth', () => ({
  getAccessToken: vi.fn().mockResolvedValue('test-bearer-token'),
  invalidateSession: vi.fn(),
}));

describe('budgets-api self-healing & backwards-compatible schemas', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('parses budget summary with and without new healing fields', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          month: '2026-11-01',
          overall_budget: 2500,
          allocated_budget: 600,
          unallocated_budget: 1900,
          total_budget: 2500,
          total_spent: 350,
          total_remaining: 2150,
          uncategorized_spent: 0,
          days_remaining: 11,
          groups: [
            {
              id: 2,
              budgetid: 10,
              name: 'Entertainment',
              icon: 'movie',
              spent: 220,
              limit: 220,
              baseline_limit: 100,
              adjustment: 120,
              flexibility: 'elastic',
              min_floor: null,
              children: [],
            },
            {
              id: 3,
              budgetid: 11,
              name: 'Food And Drink',
              icon: 'restaurant',
              spent: 130,
              limit: 380,
              children: [],
            },
          ],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const summary = await getBudgetsSummary();
    expect(summary.groups[0].adjustment).toBe(120);
    expect(summary.groups[0].baseline_limit).toBe(100);
    expect(summary.groups[1].adjustment).toBe(0);
    expect(summary.groups[1].flexibility).toBe('elastic');
  });

  it('fetches healing proposals and notifies listeners on apply/revert/rules updates', async () => {
    const sampleProposal = {
      id: 7,
      month: '2026-11-01',
      target_categoryid: 2,
      target_category_name: 'Entertainment',
      target_icon: 'movie',
      status: 'proposed',
      deficit_snapshot: 120,
      covered_amount: 120,
      shortfall_amount: 0,
      shock_type: 'lump_sum',
      coaching_text: 'Use $45 from Transportation surplus and trim $75 from Food.',
      trigger_merchants: ['Ticketmaster'],
      actionable_cuts: [],
      transfers: [
        {
          id: 1,
          from_categoryid: 15,
          from_category_name: 'Transportation',
          from_icon: 'directions-car',
          to_categoryid: 2,
          to_category_name: 'Entertainment',
          amount: 45,
          strategy: 'chronic_surplus',
        },
      ],
      created_at: '2026-11-19T12:00:00Z',
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            month: '2026-11-01',
            proposals: [sampleProposal],
            applied_proposals: [],
            baseline_recommendations: [],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...sampleProposal,
            status: 'applied',
            applied_at: '2026-11-19T12:01:00Z',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...sampleProposal,
            status: 'reverted',
            reverted_at: '2026-11-19T12:02:00Z',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            budgetid: 11,
            categoryid: 12,
            parent_categoryid: null,
            name: 'Rent And Utilities',
            icon: 'flash-on',
            amount: 1800,
            baseline_limit: 1800,
            adjustment: 0,
            flexibility: 'protected',
            min_floor: 1500,
            spent: 0,
            remaining: 1800,
          }),
          { status: 200 },
        ),
      );

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const listener = vi.fn();
    const unsub = subscribeToBudgetUpdates(listener);

    try {
      const overview = await getHealingProposals();
      expect(overview.proposals).toHaveLength(1);
      expect(listener).not.toHaveBeenCalled();

      const applied = await applyHealingProposal(7);
      expect(applied.status).toBe('applied');
      expect(listener).toHaveBeenCalledTimes(1);

      const reverted = await revertHealingProposal(7);
      expect(reverted.status).toBe('reverted');
      expect(listener).toHaveBeenCalledTimes(2);

      const updated = await updateBudgetRules(11, {
        flexibility: 'protected',
        min_floor: 1500,
      });
      expect(updated.flexibility).toBe('protected');
      expect(listener).toHaveBeenCalledTimes(3);
    } finally {
      unsub();
    }
  });
});
