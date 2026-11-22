import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createExpense,
  deleteExpense,
  getExpenses,
  updateExpense,
  type ExpenseFeedItem,
} from '@/services/expenses-api';
import type { ExpensePayload } from '@/components/expenses/types';

export const expenseKeys = {
  all: ['expenses'] as const,
  lists: () => [...expenseKeys.all, 'list'] as const,
  list: (limit?: number) => [...expenseKeys.lists(), { limit }] as const,
};

export function useExpenses(limit = 5) {
  return useQuery({
    queryKey: expenseKeys.list(limit),
    queryFn: () => getExpenses(limit),
  });
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ExpensePayload) => createExpense(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseKeys.all });
    },
  });
}

export function useUpdateExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      source,
      itemId,
      payload,
    }: {
      source: string;
      itemId: number;
      payload: Partial<ExpensePayload>;
    }) => updateExpense(source, itemId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseKeys.all });
    },
  });
}

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ source, itemId }: { source: string; itemId: number }) =>
      deleteExpense(source, itemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: expenseKeys.all });
    },
  });
}
