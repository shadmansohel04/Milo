import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  tabularNums,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { EASING_OUT, TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { mediumHaptic, selectionHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import { getCategories, CategoryResponse } from '@/services/categories-api';
import {
  BudgetFlexibility,
  createBudget,
  deleteBudget,
  updateBudget,
  updateBudgetRules,
} from '@/services/budgets-api';
import { sortCategoriesByPriority } from '@/utils/category-priority';
import { formatMoney } from './format';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface BudgetModalItem {
  budgetid?: number | null;
  categoryid?: number | null;
  name?: string;
  amount?: number;
  baseline_limit?: number | null;
  flexibility?: BudgetFlexibility;
  min_floor?: number | null;
  icon?: string | null;
}

const FLEXIBILITY_OPTIONS: {
  value: BudgetFlexibility;
  label: string;
  hint: string;
}[] = [
  { value: 'elastic', label: 'Flexible', hint: 'Can rebalance when needed' },
  { value: 'semi_flexible', label: 'Surplus Only', hint: 'Only donates steady surplus' },
  { value: 'protected', label: 'Protected', hint: 'Never raided for healing' },
];

interface Props {
  visible: boolean;
  budget?: BudgetModalItem | null;
  existingBudgetCategoryIds?: Set<number>;
  overallBudget?: number | null;
  unallocatedBudget?: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

export default function BudgetModal(props: Props) {
  if (!props.visible) return null;
  return <BudgetModalContent {...props} />;
}

function BudgetModalContent({
  visible,
  budget,
  existingBudgetCategoryIds = new Set(),
  overallBudget = null,
  unallocatedBudget = null,
  onClose,
  onSuccess,
}: Props) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isEditing = Boolean(budget?.budgetid);

  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(!budget);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(
    budget?.categoryid ?? null,
  );
  const [amount, setAmount] = useState(
    budget?.amount !== undefined ? budget.amount.toString() : '',
  );
  const [flexibility, setFlexibility] = useState<BudgetFlexibility>(
    budget?.flexibility ?? 'elastic',
  );
  const [minFloorInput, setMinFloorInput] = useState(
    budget?.min_floor !== undefined && budget.min_floor !== null
      ? budget.min_floor.toString()
      : '',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (budget) return;
    let active = true;
    getCategories()
      .then((list) => {
        if (active) setCategories(list);
      })
      .catch((err) => {
        if (active) {
          setErrorMessage(err instanceof Error ? err.message : 'Failed to load categories');
        }
      })
      .finally(() => {
        if (active) setLoadingCategories(false);
      });
    return () => {
      active = false;
    };
  }, [budget]);

  const selectedCategory = useMemo(() => {
    if (budget?.categoryid) {
      return {
        categoryid: budget.categoryid,
        name: budget.name ?? 'Category',
        icon: budget.icon ?? 'folder',
      };
    }
    return categories.find((c) => c.categoryid === selectedCategoryId) ?? null;
  }, [budget, categories, selectedCategoryId]);

  const parentCategories = useMemo(() => {
    return categories.filter((c) => c.parent_categoryid === null);
  }, [categories]);

  const prioritizedCategories = useMemo(() => {
    return sortCategoriesByPriority(parentCategories);
  }, [parentCategories]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return prioritizedCategories;
    return prioritizedCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [prioritizedCategories, searchQuery]);

  const unallocatedCap = useMemo(() => {
    if (overallBudget === null || overallBudget <= 0 || unallocatedBudget === null) {
      return null;
    }
    const raw = isEditing ? unallocatedBudget + (budget?.amount ?? 0) : unallocatedBudget;
    return Math.max(0, Math.round(raw * 100) / 100);
  }, [overallBudget, unallocatedBudget, isEditing, budget?.amount]);

  const parsedAmount = parseFloat(amount.replace(/[^0-9.]/g, ''));
  const isOverCap =
    unallocatedCap !== null && !isNaN(parsedAmount) && parsedAmount > unallocatedCap;

  const handleSave = async () => {
    Keyboard.dismiss();
    setErrorMessage(null);
    const cleaned = amount.replace(/[^0-9.]/g, '');
    const num = parseFloat(cleaned);

    if (isNaN(num) || num <= 0) {
      setErrorMessage('Enter an amount greater than 0.');
      return;
    }

    const roundedAmount = Math.round(num * 100) / 100;

    let parsedMinFloor: number | null = null;
    if (isEditing && minFloorInput.trim() !== '') {
      const floorNum = parseFloat(minFloorInput.replace(/[^0-9.]/g, ''));
      if (isNaN(floorNum) || floorNum < 0) {
        setErrorMessage('Minimum floor must be 0 or greater.');
        return;
      }
      parsedMinFloor = Math.round(floorNum * 100) / 100;
    }

    void mediumHaptic();
    setIsSubmitting(true);
    try {
      if (isEditing && budget?.budgetid) {
        await updateBudget(budget.budgetid, { amount: roundedAmount });
        const origFlex = budget.flexibility ?? 'elastic';
        const origFloor = budget.min_floor ?? null;
        if (flexibility !== origFlex || parsedMinFloor !== origFloor) {
          await updateBudgetRules(budget.budgetid, {
            flexibility,
            min_floor: parsedMinFloor,
          });
        }
      } else {
        if (!selectedCategoryId) {
          setErrorMessage('Select a category first.');
          setIsSubmitting(false);
          return;
        }
        await createBudget({
          categoryid: selectedCategoryId,
          amount: roundedAmount,
        });
      }
      onSuccess();
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save budget.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = () => {
    if (!budget?.budgetid) return;
    Keyboard.dismiss();

    Alert.alert(
      'Delete Budget',
      `Remove the limit for "${budget.name ?? 'this category'}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setIsSubmitting(true);
            try {
              await deleteBudget(budget.budgetid!);
              onSuccess();
              onClose();
            } catch (err) {
              setErrorMessage(err instanceof Error ? err.message : 'Failed to delete budget.');
            } finally {
              setIsSubmitting(false);
            }
          },
        },
      ],
    );
  };

  const handleAddNewCategory = () => {
    Keyboard.dismiss();
    onClose();
    router.push('/(app)/budgets/add-category' as any);
  };

  const handleDismiss = () => {
    Keyboard.dismiss();
    onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleDismiss}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={styles.overlay} onPress={handleDismiss}>
          <AnimatedPressable
            entering={FadeInDown.duration(TIMING_FAST + 30).easing(EASING_OUT)}
            style={styles.container}
            onPress={(e) => e.stopPropagation()}
          >
              <View style={styles.header}>
                <Text style={styles.title}>
                  {isEditing ? 'Edit Limit' : 'New Category Limit'}
                </Text>
                <PressableScale
                  hitSlop={8}
                  haptic="light"
                  onPress={handleDismiss}
                  accessibilityLabel="Close"
                  accessibilityRole="button"
                  style={styles.closeBtn}
                >
                  <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />
                </PressableScale>
              </View>

              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollContent}
                bounces={false}
              >
                {errorMessage && (
                  <View style={styles.errorBox}>
                    <MaterialIcons name="error-outline" size={18} color={colors.errorText} />
                    <Text style={styles.errorText}>{errorMessage}</Text>
                  </View>
                )}

                {isEditing ? (
                  <View style={styles.selectedCategoryCard}>
                    <View style={styles.categoryIconBox}>
                      <MaterialIcons
                        name={
                          (selectedCategory?.icon && selectedCategory.icon in MaterialIcons.glyphMap
                            ? selectedCategory.icon
                            : 'folder') as keyof typeof MaterialIcons.glyphMap
                        }
                        size={20}
                        color={colors.primary}
                      />
                    </View>
                    <Text style={styles.selectedCategoryText}>
                      {selectedCategory?.name ?? 'Category'}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.section}>
                    <View style={styles.sectionHeaderRow}>
                      <Text style={styles.fieldLabel}>Category</Text>
                      <PressableScale
                        onPress={handleAddNewCategory}
                        hitSlop={8}
                        haptic="selection"
                        style={styles.newCategoryLink}
                      >
                        <MaterialIcons name="add" size={16} color={colors.primary} />
                        <Text style={styles.newCategoryLinkText}>New Category</Text>
                      </PressableScale>
                    </View>

                    <View style={styles.searchBar}>
                      <MaterialIcons name="search" size={18} color={colors.onSurfaceVariant} />
                      <TextInput
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        placeholder="Filter categories..."
                        placeholderTextColor={withAlpha(colors.outline, 0.55)}
                        style={styles.searchInput}
                        autoCapitalize="none"
                        returnKeyType="done"
                      />
                      {searchQuery.length > 0 && (
                        <Pressable
                          hitSlop={10}
                          onPress={() => setSearchQuery('')}
                          style={styles.clearIconBtn}
                        >
                          <MaterialIcons name="close" size={16} color={colors.onSurfaceVariant} />
                        </Pressable>
                      )}
                    </View>

                    <View style={styles.categoryPickerContainer}>
                      {loadingCategories ? (
                        <ActivityIndicator size="small" color={colors.primary} style={{ padding: 20 }} />
                      ) : (
                        <ScrollView
                          style={styles.categoryScroll}
                          nestedScrollEnabled
                          keyboardShouldPersistTaps="handled"
                        >
                          {filteredCategories.length === 0 ? (
                            <Text style={styles.noCategoriesText}>No matching categories</Text>
                          ) : (
                            filteredCategories.map((cat) => {
                              const isSelected = selectedCategoryId === cat.categoryid;
                              const hasExistingBudget = existingBudgetCategoryIds.has(cat.categoryid);
                              const iconName = (cat.icon && cat.icon in MaterialIcons.glyphMap
                                ? cat.icon
                                : 'folder') as keyof typeof MaterialIcons.glyphMap;

                              return (
                                <Pressable
                                  key={cat.categoryid}
                                  style={[
                                    styles.categoryItem,
                                    isSelected && styles.categoryItemSelected,
                                  ]}
                                  onPress={() => {
                                    Keyboard.dismiss();
                                    void selectionHaptic();
                                    setSelectedCategoryId(cat.categoryid);
                                  }}
                                >
                                  <View style={styles.categoryItemLeft}>
                                    <MaterialIcons
                                      name={iconName}
                                      size={18}
                                      color={isSelected ? colors.primary : colors.onSurfaceVariant}
                                    />
                                    <Text
                                      style={[
                                        styles.categoryItemText,
                                        isSelected && styles.categoryItemTextSelected,
                                      ]}
                                    >
                                      {cat.name}
                                    </Text>
                                    {cat.is_custom && (
                                      <View style={styles.customBadge}>
                                        <Text style={styles.customBadgeText}>Custom</Text>
                                      </View>
                                    )}
                                  </View>
                                  {hasExistingBudget && (
                                    <View style={styles.hasBudgetBadge}>
                                      <Text style={styles.hasBudgetText}>Active</Text>
                                    </View>
                                  )}
                                  {isSelected && (
                                    <MaterialIcons name="check" size={18} color={colors.primary} />
                                  )}
                                </Pressable>
                              );
                            })
                          )}
                        </ScrollView>
                      )}
                    </View>
                  </View>
                )}

                <View style={styles.section}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.fieldLabel}>Monthly Limit</Text>
                    {unallocatedCap !== null && (
                      <Text
                        style={[
                          styles.unallocatedHint,
                          isOverCap && styles.unallocatedHintOver,
                        ]}
                      >
                        {formatMoney(unallocatedCap)} {isEditing ? 'cap' : 'unallocated'}
                      </Text>
                    )}
                  </View>
                  <View style={styles.amountInputContainer}>
                    <Text style={styles.currencyPrefix}>$</Text>
                    <TextInput
                      accessibilityLabel="Monthly budget amount"
                      style={styles.amountInput}
                      value={amount}
                      onChangeText={setAmount}
                      placeholder="0.00"
                      placeholderTextColor={withAlpha(colors.outline, 0.4)}
                      keyboardType="decimal-pad"
                      returnKeyType="done"
                      selectionColor={colors.primary}
                      cursorColor={colors.primary}
                    />
                  </View>
                </View>

                {isEditing && (
                  <>
                    <View style={styles.section}>
                      <Text style={styles.fieldLabel}>Self-Healing Rule</Text>
                      <View style={styles.flexChipsRow}>
                        {FLEXIBILITY_OPTIONS.map((opt) => {
                          const active = flexibility === opt.value;
                          return (
                            <Pressable
                              key={opt.value}
                              onPress={() => {
                                void selectionHaptic();
                                setFlexibility(opt.value);
                              }}
                              style={[
                                styles.flexChip,
                                active && styles.flexChipActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.flexChipText,
                                  active && styles.flexChipTextActive,
                                ]}
                              >
                                {opt.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      <Text style={styles.flexHint}>
                        {FLEXIBILITY_OPTIONS.find((o) => o.value === flexibility)?.hint}
                      </Text>
                    </View>

                    {flexibility !== 'protected' && (
                      <View style={styles.section}>
                        <Text style={styles.fieldLabel}>Protected Floor (Optional)</Text>
                        <View style={styles.floorInputContainer}>
                          <Text style={styles.floorPrefix}>$</Text>
                          <TextInput
                            accessibilityLabel="Protected minimum floor"
                            style={styles.floorInput}
                            value={minFloorInput}
                            onChangeText={setMinFloorInput}
                            placeholder="No minimum floor"
                            placeholderTextColor={withAlpha(colors.outline, 0.5)}
                            keyboardType="decimal-pad"
                            returnKeyType="done"
                          />
                        </View>
                      </View>
                    )}
                  </>
                )}

                <View style={styles.actions}>
                  {isEditing && (
                    <PressableScale
                      accessibilityLabel="Delete budget"
                      disabled={isSubmitting}
                      onPress={handleDelete}
                      haptic="medium"
                      scale={0.96}
                      style={[styles.btnDelete, isSubmitting && { opacity: 0.5 }]}
                    >
                      <MaterialIcons name="delete-outline" size={18} color={colors.errorText} />
                      <Text style={styles.btnDeleteText}>Delete</Text>
                    </PressableScale>
                  )}

                  <PressableScale
                    accessibilityLabel="Save budget"
                    disabled={isSubmitting}
                    onPress={handleSave}
                    haptic="medium"
                    scale={0.97}
                    style={[styles.btnSave, isSubmitting && { opacity: 0.5 }]}
                  >
                    {isSubmitting ? (
                      <ActivityIndicator size="small" color={colors.onPrimary} />
                    ) : (
                      <>
                        <MaterialIcons name="check" size={18} color={colors.onPrimary} />
                        <Text style={styles.btnSaveText}>
                          {isEditing ? 'Update' : 'Save'}
                        </Text>
                      </>
                    )}
                  </PressableScale>
                </View>
              </ScrollView>
          </AnimatedPressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    keyboardAvoid: {
      flex: 1,
    },
    overlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.md,
    },
    container: {
      width: '100%',
      maxHeight: '88%',
      overflow: 'hidden',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xxl,
      paddingTop: spacing.lg,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.3,
      shadowRadius: 18,
      elevation: 16,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
    },
    scrollContent: {
      gap: spacing.md,
    },
    title: {
      ...typography.headlineSm,
      color: colors.onSurface,
    },
    closeBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -10,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.errorMuted,
      paddingHorizontal: spacing.smMd,
      paddingVertical: 10,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.errorBorder,
    },
    errorText: {
      ...typography.bodySm,
      color: colors.errorText,
      flex: 1,
    },
    section: {
      gap: spacing.sm,
    },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    fieldLabel: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    unallocatedHint: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      ...tabularNums,
    },
    unallocatedHintOver: {
      color: colors.warning,
    },
    newCategoryLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      minHeight: 32,
      paddingHorizontal: spacing.xs,
    },
    newCategoryLinkText: {
      ...typography.labelSm,
      color: colors.primary,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: spacing.smMd,
      height: 42,
      borderRadius: borderRadius.lg,
      gap: spacing.sm,
    },
    searchInput: {
      ...typography.bodyMd,
      color: colors.onSurface,
      flex: 1,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    clearIconBtn: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    categoryPickerContainer: {
      maxHeight: 150,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerHigh,
      overflow: 'hidden',
    },
    categoryScroll: {
      maxHeight: 150,
    },
    categoryItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.smMd,
      minHeight: 44,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.borderFaint,
    },
    categoryItemSelected: {
      backgroundColor: withAlpha(colors.primary, 0.12),
    },
    categoryItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    categoryItemText: {
      ...typography.bodyMd,
      color: colors.onSurface,
    },
    categoryItemTextSelected: {
      color: colors.primary,
      fontWeight: '600',
    },
    customBadge: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: borderRadius.sm,
    },
    customBadgeText: {
      ...typography.labelSm,
      color: colors.primary,
      fontSize: 10,
    },
    hasBudgetBadge: {
      backgroundColor: colors.surfaceContainerLowest,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: borderRadius.sm,
      marginRight: 6,
    },
    hasBudgetText: {
      ...typography.labelSm,
      color: colors.outline,
      fontSize: 10,
    },
    noCategoriesText: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
      padding: spacing.md,
      textAlign: 'center',
    },
    selectedCategoryCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.smMd,
      backgroundColor: colors.surfaceContainerHigh,
      padding: spacing.smMd,
      borderRadius: borderRadius.xl,
    },
    categoryIconBox: {
      width: 36,
      height: 36,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: 'center',
      justifyContent: 'center',
    },
    selectedCategoryText: {
      ...typography.titleMd,
      color: colors.onSurface,
    },
    amountInputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: borderRadius.xl,
      paddingHorizontal: spacing.md,
      height: 54,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    currencyPrefix: {
      ...typography.headlineMd,
      color: colors.primary,
      fontWeight: '700',
      marginRight: 6,
      lineHeight: undefined,
    },
    amountInput: {
      ...typography.headlineMd,
      color: colors.onSurface,
      flex: 1,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
      ...tabularNums,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    btnDelete: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: spacing.md,
      height: 48,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.errorMuted,
      borderWidth: 1,
      borderColor: colors.errorBorder,
    },
    btnDeleteText: {
      ...typography.labelLg,
      color: colors.errorText,
    },
    btnSave: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: 48,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.primary,
    },
    btnSaveText: {
      ...typography.labelLg,
      color: colors.onPrimary,
      fontWeight: '700',
    },
    flexChipsRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    flexChip: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerHigh,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      alignItems: 'center',
    },
    flexChipActive: {
      backgroundColor: withAlpha(colors.primary, 0.14),
      borderColor: colors.primary,
    },
    flexChipText: {
      ...typography.labelMd,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
    flexChipTextActive: {
      color: colors.primary,
      fontWeight: '700',
    },
    flexHint: {
      ...typography.bodySm,
      color: colors.outline,
    },
    floorInputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.smMd,
      height: 44,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    floorPrefix: {
      ...typography.titleSm,
      color: colors.primary,
      marginRight: 6,
    },
    floorInput: {
      ...typography.bodyMd,
      color: colors.onSurface,
      flex: 1,
      paddingVertical: 0,
      ...tabularNums,
    },
  });
