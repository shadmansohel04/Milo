import { z } from 'zod';
import { getAccessToken, invalidateSession } from '@/context/auth';

export const BudgetFlexibilitySchema = z.enum(['protected', 'semi_flexible', 'elastic']);
export type BudgetFlexibility = z.infer<typeof BudgetFlexibilitySchema>;

const SubBudgetResponseSchema = z.object({
  id: z.number(),
  budgetid: z.number(),
  name: z.string(),
  icon: z.string().nullable(),
  spent: z.number(),
  limit: z.number(),
});

const BudgetGroupResponseSchema = z.object({
  id: z.number(),
  budgetid: z.number().nullable(),
  name: z.string(),
  icon: z.string().nullable(),
  spent: z.number(),
  limit: z.number(),
  baseline_limit: z.number().nullable().optional(),
  adjustment: z.number().optional().default(0),
  flexibility: BudgetFlexibilitySchema.optional().default('elastic'),
  flexibility_source: z.string().optional().default('default'),
  min_floor: z.number().nullable().optional(),
  committed_upcoming: z.number().optional().default(0),
  burn_rate_index: z.number().optional().default(0),
  children: z.array(SubBudgetResponseSchema),
});

const BudgetSummaryResponseSchema = z.object({
  month: z.string(),
  overall_budget: z.number().nullable(),
  allocated_budget: z.number(),
  unallocated_budget: z.number(),
  total_budget: z.number(),
  total_spent: z.number(),
  total_remaining: z.number(),
  uncategorized_spent: z.number(),
  days_remaining: z.number(),
  groups: z.array(BudgetGroupResponseSchema),
});

const OverallBudgetResponseSchema = z.object({
  monthly_budget: z.number().nullable(),
});

export const BudgetResponseSchema = z.object({
  budgetid: z.number(),
  categoryid: z.number(),
  parent_categoryid: z.number().nullable(),
  name: z.string(),
  icon: z.string().nullable(),
  amount: z.number(),
  baseline_limit: z.number().nullable().optional(),
  adjustment: z.number().optional().default(0),
  flexibility: BudgetFlexibilitySchema.optional().default('elastic'),
  flexibility_source: z.string().optional().default('default'),
  min_floor: z.number().nullable().optional(),
  committed_upcoming: z.number().optional().default(0),
  burn_rate_index: z.number().optional().default(0),
  spent: z.number(),
  remaining: z.number(),
});

export const BudgetTransferSchema = z.object({
  id: z.number(),
  from_categoryid: z.number().nullable(),
  from_category_name: z.string().nullable(),
  from_icon: z.string().nullable(),
  to_categoryid: z.number(),
  to_category_name: z.string(),
  amount: z.number(),
  strategy: z.string(),
});

export const ActionableCutHintSchema = z.object({
  categoryid: z.number(),
  category_name: z.string(),
  cut_amount: z.number(),
  old_daily_allowance: z.number(),
  new_daily_allowance: z.number(),
  discretionary_label: z.string(),
  avg_discretionary_ticket: z.number().nullable().optional(),
  suggested_skips: z.number().nullable().optional(),
  essential_spend: z.number().optional().default(0),
});

export const HealingProposalSchema = z.object({
  id: z.number(),
  month: z.string(),
  target_categoryid: z.number(),
  target_category_name: z.string(),
  target_icon: z.string().nullable().optional(),
  status: z.string(),
  deficit_snapshot: z.number(),
  covered_amount: z.number(),
  shortfall_amount: z.number(),
  shock_type: z.string(),
  trigger_kind: z.string().optional().default('actual_overage'),
  execution_mode: z.string().optional().default('propose_trade_off'),
  decision_source: z.string().optional().default('deterministic_fallback'),
  llm_confidence: z.number().nullable().optional(),
  coaching_text: z.string(),
  trigger_merchants: z.array(z.string()).optional().default([]),
  actionable_cuts: z.array(ActionableCutHintSchema).optional().default([]),
  transfers: z.array(BudgetTransferSchema).optional().default([]),
  created_at: z.string(),
  applied_at: z.string().nullable().optional(),
  reverted_at: z.string().nullable().optional(),
});

export const HealingPreferenceSchema = z.object({
  preference_summary: z.string().default(''),
  donor_avoid_ids: z.array(z.number()).default([]),
  donor_prefer_ids: z.array(z.number()).default([]),
  feedback_count: z.number().default(0),
  auto_heal_enabled: z.boolean().default(true),
  auto_heal_max_amount: z.number().default(50),
  timezone: z.string().default('UTC'),
});

export type HealingPreference = z.infer<typeof HealingPreferenceSchema>;

export const BaselineDriftRecommendationSchema = z.object({
  categoryid: z.number(),
  category_name: z.string(),
  direction: z.enum(['under_budget', 'over_budget']),
  current_baseline: z.number(),
  historical_median_spend: z.number(),
  suggested_baseline: z.number(),
  completed_months_analyzed: z.number(),
  message: z.string(),
});

export const HealingOverviewSchema = z.object({
  month: z.string(),
  proposals: z.array(HealingProposalSchema),
  applied_proposals: z.array(HealingProposalSchema),
  baseline_recommendations: z.array(BaselineDriftRecommendationSchema),
});

const DeleteResponseSchema = z.object({
  message: z.string(),
});

export type SubBudget = z.infer<typeof SubBudgetResponseSchema>;
export type BudgetGroupData = z.infer<typeof BudgetGroupResponseSchema>;
export type BudgetSummary = z.infer<typeof BudgetSummaryResponseSchema>;
export type BudgetResponse = z.infer<typeof BudgetResponseSchema>;
export type BudgetTransfer = z.infer<typeof BudgetTransferSchema>;
export type ActionableCutHint = z.infer<typeof ActionableCutHintSchema>;
export type HealingProposal = z.infer<typeof HealingProposalSchema>;
export type BaselineDriftRecommendation = z.infer<typeof BaselineDriftRecommendationSchema>;
export type HealingOverview = z.infer<typeof HealingOverviewSchema>;

export interface CreateBudgetPayload {
  categoryid: number;
  amount: number;
}

export interface UpdateBudgetPayload {
  amount: number;
}

export interface UpdateBudgetRulesPayload {
  flexibility?: BudgetFlexibility;
  min_floor?: number | null;
}

export interface CustomTransferInput {
  from_categoryid: number | null;
  amount: number;
}

const ErrorBodySchema = z.object({
  detail: z.union([z.string(), z.array(z.object({ msg: z.string() }))]),
});

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
const REQUEST_TIMEOUT_MS = 15_000;
const SESSION_EXPIRED = 'Your session has expired. Please sign in again.';

function getErrorMessage(body: unknown, status: number): string {
  const fallback = `The server returned an error (${status}).`;
  const parsed = ErrorBodySchema.safeParse(body);
  if (!parsed.success) {
    return fallback;
  }

  const { detail } = parsed.data;
  if (typeof detail === 'string') {
    return detail || fallback;
  }

  return detail.map((item) => item.msg).join(' ') || fallback;
}

type SafeParseSchema<T> = {
  safeParse(input: unknown):
    | { success: true; data: T }
    | { success: false; error: unknown };
};

async function budgetRequest<T>(
  path: string,
  schema: SafeParseSchema<T>,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new Error('Set EXPO_PUBLIC_API_URL to the backend API address before calling budgets.');
  }

  const token = await getAccessToken();
  if (!token) {
    throw new Error(SESSION_EXPIRED);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}${path}`, {
        method: options.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.body !== undefined && { 'Content-Type': 'application/json' }),
          Accept: 'application/json',
        },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('The request timed out. Check your connection and try again.');
      }
      throw new Error(
        'Could not reach the backend. Check EXPO_PUBLIC_API_URL and make sure the API is running.',
      );
    }

    if (response.status === 401) {
      await invalidateSession();
      throw new Error(SESSION_EXPIRED);
    }

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      throw new Error(`The server returned an invalid response (${response.status}).`);
    }

    if (!response.ok) {
      throw new Error(getErrorMessage(json, response.status));
    }

    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      if (__DEV__) {
        console.error('Budget API validation error:', parsed.error);
      }
      throw new Error('The server returned an invalid budget response.');
    }

    return parsed.data;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getBudgetsSummary(month?: string): Promise<BudgetSummary> {
  const url = month ? `/budgets?month=${encodeURIComponent(month)}` : '/budgets';
  return budgetRequest(url, BudgetSummaryResponseSchema);
}

const budgetUpdateListeners = new Set<() => void>();

export function subscribeToBudgetUpdates(listener: () => void): () => void {
  budgetUpdateListeners.add(listener);
  return () => {
    budgetUpdateListeners.delete(listener);
  };
}

export function notifyBudgetUpdates(): void {
  budgetUpdateListeners.forEach((listener) => {
    try {
      listener();
    } catch (e) {
      console.error('Error in budget update listener', e);
    }
  });
}

export async function createBudget(payload: CreateBudgetPayload): Promise<BudgetResponse> {
  const result = await budgetRequest('/budgets', BudgetResponseSchema, {
    method: 'POST',
    body: payload,
  });
  notifyBudgetUpdates();
  return result;
}

export async function updateBudget(
  budgetid: number,
  payload: UpdateBudgetPayload,
): Promise<BudgetResponse> {
  const result = await budgetRequest(`/budgets/${budgetid}`, BudgetResponseSchema, {
    method: 'PUT',
    body: payload,
  });
  notifyBudgetUpdates();
  return result;
}

export async function updateBudgetRules(
  budgetid: number,
  payload: UpdateBudgetRulesPayload,
): Promise<BudgetResponse> {
  const result = await budgetRequest(`/budgets/${budgetid}/rules`, BudgetResponseSchema, {
    method: 'PATCH',
    body: payload,
  });
  notifyBudgetUpdates();
  return result;
}

export async function deleteBudget(budgetid: number): Promise<{ message: string }> {
  const result = await budgetRequest(`/budgets/${budgetid}`, DeleteResponseSchema, {
    method: 'DELETE',
  });
  notifyBudgetUpdates();
  return result;
}

export type OverallBudgetResponse = z.infer<typeof OverallBudgetResponseSchema>;

export async function getOverallBudget(): Promise<OverallBudgetResponse> {
  return budgetRequest('/budgets/overall', OverallBudgetResponseSchema, {
    method: 'GET',
  });
}

export async function setOverallBudget(amount: number | null): Promise<OverallBudgetResponse> {
  const result = await budgetRequest('/budgets/overall', OverallBudgetResponseSchema, {
    method: 'PUT',
    body: { amount },
  });
  notifyBudgetUpdates();
  return result;
}

export async function getHealingProposals(month?: string): Promise<HealingOverview> {
  const url = month
    ? `/budgets/healing/proposals?month=${encodeURIComponent(month)}`
    : '/budgets/healing/proposals';
  return budgetRequest(url, HealingOverviewSchema);
}

export async function evaluateBudgetHealing(month?: string): Promise<HealingOverview> {
  const url = month
    ? `/budgets/healing/evaluate?month=${encodeURIComponent(month)}`
    : '/budgets/healing/evaluate';
  return budgetRequest(url, HealingOverviewSchema, { method: 'POST' });
}

export async function applyHealingProposal(
  proposalId: number,
  transfers?: CustomTransferInput[],
): Promise<HealingProposal> {
  const result = await budgetRequest(
    `/budgets/healing/proposals/${proposalId}/apply`,
    HealingProposalSchema,
    {
      method: 'POST',
      body: transfers ? { transfers } : undefined,
    },
  );
  notifyBudgetUpdates();
  return result;
}

export async function dismissHealingProposal(
  proposalId: number,
  reason?: string,
): Promise<HealingProposal> {
  const result = await budgetRequest(
    `/budgets/healing/proposals/${proposalId}/dismiss`,
    HealingProposalSchema,
    { method: 'POST', ...(reason ? { body: { reason } } : {}) },
  );
  notifyBudgetUpdates();
  return result;
}

export async function revertHealingProposal(
  proposalId: number,
  reason?: string,
): Promise<HealingProposal> {
  const result = await budgetRequest(
    `/budgets/healing/proposals/${proposalId}/revert`,
    HealingProposalSchema,
    { method: 'POST', ...(reason ? { body: { reason } } : {}) },
  );
  notifyBudgetUpdates();
  return result;
}

export async function getHealingPreferences(): Promise<HealingPreference> {
  return budgetRequest('/budgets/healing/preferences', HealingPreferenceSchema);
}

export async function saveHealingPreference(payload: {
  note: string;
  preferred_categoryid?: number | null;
  avoid_categoryid?: number | null;
}): Promise<HealingPreference> {
  return budgetRequest('/budgets/healing/preferences', HealingPreferenceSchema, {
    method: 'POST',
    body: payload,
  });
}

export async function updateHealingSettings(payload: {
  auto_heal_enabled?: boolean;
  auto_heal_max_amount?: number;
  timezone?: string;
}): Promise<HealingPreference> {
  return budgetRequest('/budgets/healing/settings', HealingPreferenceSchema, {
    method: 'PATCH',
    body: payload,
  });
}
