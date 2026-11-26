import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { EASING_OUT, TIMING_FAST } from '@/constants/motion';
import { useTheme } from '@/hooks/use-theme';
import { selectionHaptic } from '@/utils/haptics';
import PressableScale from '@/components/shared/PressableScale';
import { getCategories, subscribeToCategoryUpdates } from '@/services/categories-api';
import { sortCategoriesByPriority } from '@/utils/category-priority';
import type { ExpenseCategoryOption, IconName } from '../types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  selectedId: number | null;
  onSelect: (id: number | null) => void;
  categories?: ExpenseCategoryOption[];
}

export default function CategorySelectField({
  selectedId,
  onSelect,
  categories,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [fetchedCategories, setFetchedCategories] = useState<ExpenseCategoryOption[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const allCategories = categories ?? fetchedCategories;

  useEffect(() => {
    if (categories !== undefined) {
      return;
    }

    let active = true;

    const load = () => {
      getCategories()
        .then((items) => {
          if (!active) return;
          const parentMap = new Map<number, string>();
          items.forEach((c) => parentMap.set(c.categoryid, c.name));

          const mapped: ExpenseCategoryOption[] = items.map((category) => ({
            id: category.categoryid,
            name: category.name,
            icon:
              category.icon && category.icon in MaterialIcons.glyphMap
                ? (category.icon as IconName)
                : 'label',
            parentId: category.parent_categoryid,
            parentName: category.parent_categoryid
              ? parentMap.get(category.parent_categoryid) ?? null
              : null,
            isCustom: category.is_custom || (category.userid ? category.userid > 0 : false),
          }));

          setFetchedCategories(mapped);
        })
        .catch((error: unknown) => {
          if (active) {
            Alert.alert(
              'Unable to Load Categories',
              error instanceof Error ? error.message : 'An unexpected error occurred.',
            );
          }
        });
    };

    load();
    const unsubscribe = subscribeToCategoryUpdates(load);

    return () => {
      active = false;
      unsubscribe();
    };
  }, [categories]);

  const prioritizedChips = useMemo(() => {
    const userCategories = sortCategoriesByPriority(allCategories.filter((c) => c.isCustom));
    const commonCategories = sortCategoriesByPriority(allCategories.filter((c) => !c.isCustom));

    const list: ExpenseCategoryOption[] = [...userCategories];
    for (const cat of commonCategories) {
      if (list.length >= 8) break;
      if (!list.some((existing) => existing.id === cat.id)) {
        list.push(cat);
      }
    }
    return list;
  }, [allCategories]);

  const selectedCategory = useMemo(() => {
    if (selectedId === null) return null;
    return allCategories.find((c) => c.id === selectedId) ?? null;
  }, [allCategories, selectedId]);

  const isSelectedInChips = useMemo(() => {
    if (selectedId === null) return true;
    return prioritizedChips.some((c) => c.id === selectedId);
  }, [prioritizedChips, selectedId]);

  const sortedCategories = useMemo(() => {
    return sortCategoriesByPriority(allCategories);
  }, [allCategories]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sortedCategories;
    return sortedCategories.filter((c) => {
      const matchesName = c.name.toLowerCase().includes(q);
      const matchesParent = c.parentName?.toLowerCase().includes(q);
      return matchesName || matchesParent;
    });
  }, [sortedCategories, searchQuery]);

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSearchQuery('');
  };

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>Category</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollList}
      >
        <PressableScale
          accessibilityRole="button"
          accessibilityState={{ selected: selectedId === null }}
          haptic="selection"
          scale={0.96}
          onPress={() => onSelect(null)}
          style={[styles.chip, selectedId === null && styles.chipSelected]}
        >
          <MaterialIcons
            name="label-outline"
            size={16}
            color={selectedId === null ? colors.onPrimary : colors.onSurfaceVariant}
          />
          <Text
            style={[
              styles.chipText,
              selectedId === null && styles.chipTextSelected,
            ]}
          >
            Uncategorized
          </Text>
        </PressableScale>

        {selectedCategory && !isSelectedInChips && (
          <PressableScale
            accessibilityRole="button"
            accessibilityState={{ selected: true }}
            haptic="selection"
            scale={0.96}
            onPress={() => onSelect(selectedCategory.id)}
            style={[styles.chip, styles.chipSelected]}
          >
            <MaterialIcons
              name={selectedCategory.icon}
              size={16}
              color={colors.onPrimary}
            />
            <Text style={[styles.chipText, styles.chipTextSelected]}>
              {selectedCategory.name}
            </Text>
          </PressableScale>
        )}

        {prioritizedChips.map((category) => {
          const isSelected = selectedId === category.id;
          return (
            <PressableScale
              key={category.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              haptic="selection"
              scale={0.96}
              onPress={() => onSelect(category.id)}
              style={[
                styles.chip,
                isSelected && styles.chipSelected,
              ]}
            >
              <MaterialIcons
                name={category.icon}
                size={16}
                color={isSelected ? colors.onPrimary : colors.onSurfaceVariant}
              />
              <Text
                style={[
                  styles.chipText,
                  isSelected && styles.chipTextSelected,
                ]}
              >
                {category.name}
              </Text>
              {category.isCustom && (
                <View
                  style={[
                    styles.chipCustomDot,
                    isSelected && { backgroundColor: colors.onPrimary },
                  ]}
                />
              )}
            </PressableScale>
          );
        })}

        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="View more categories"
          haptic="light"
          scale={0.96}
          onPress={() => setIsModalOpen(true)}
          style={[styles.chip, styles.moreChip]}
        >
          <MaterialIcons name="more-horiz" size={18} color={colors.primary} />
          <Text style={[styles.chipText, styles.moreChipText]}>More</Text>
        </PressableScale>
      </ScrollView>

      <Modal
        visible={isModalOpen}
        transparent
        animationType="fade"
        onRequestClose={handleCloseModal}
      >
        <KeyboardAvoidingView
          style={styles.keyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <Pressable
            style={[
              styles.modalOverlay,
              {
                paddingTop: insets.top + spacing.md,
                paddingBottom: insets.bottom + spacing.md,
              },
            ]}
            onPress={handleCloseModal}
          >
            <AnimatedPressable
              entering={FadeInDown.duration(TIMING_FAST + 30).easing(EASING_OUT)}
              style={styles.modalContent}
              onPress={(e) => e.stopPropagation()}
            >
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Categories</Text>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={8}
                  haptic="light"
                  onPress={handleCloseModal}
                  style={styles.closeBtn}
                >
                  <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />
                </PressableScale>
              </View>

              <View style={styles.searchBar}>
                <MaterialIcons name="search" size={19} color={colors.onSurfaceVariant} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search categories…"
                  placeholderTextColor={withAlpha(colors.outline, 0.55)}
                  style={styles.searchInput}
                  autoCapitalize="none"
                  autoCorrect={false}
                  clearButtonMode="while-editing"
                />
                {searchQuery.length > 0 && (
                  <Pressable
                    hitSlop={10}
                    onPress={() => setSearchQuery('')}
                    style={styles.clearSearchButton}
                  >
                    <MaterialIcons name="close" size={16} color={colors.onSurfaceVariant} />
                  </Pressable>
                )}
              </View>

              <ScrollView
                style={styles.listScroll}
                contentContainerStyle={styles.listContainer}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {searchQuery.trim() === '' && (
                  <Pressable
                    style={[
                      styles.optionItem,
                      selectedId === null && styles.optionItemActive,
                    ]}
                    onPress={() => {
                      void selectionHaptic();
                      onSelect(null);
                      handleCloseModal();
                    }}
                  >
                    <View
                      style={[
                        styles.iconCircle,
                        selectedId === null && styles.iconCircleActive,
                      ]}
                    >
                      <MaterialIcons
                        name="label-outline"
                        size={18}
                        color={selectedId === null ? colors.onPrimary : colors.onSurfaceVariant}
                      />
                    </View>
                    <View style={styles.optionDetails}>
                      <Text
                        style={[
                          styles.optionText,
                          selectedId === null && styles.optionTextActive,
                        ]}
                      >
                        Uncategorized
                      </Text>
                    </View>
                    {selectedId === null && (
                      <MaterialIcons name="check" size={20} color={colors.primary} />
                    )}
                  </Pressable>
                )}

                {filteredCategories.map((cat) => {
                  const isSelected = selectedId === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      style={[
                        styles.optionItem,
                        isSelected && styles.optionItemActive,
                      ]}
                      onPress={() => {
                        void selectionHaptic();
                        onSelect(cat.id);
                        handleCloseModal();
                      }}
                    >
                      <View
                        style={[
                          styles.iconCircle,
                          isSelected && styles.iconCircleActive,
                        ]}
                      >
                        <MaterialIcons
                          name={cat.icon}
                          size={18}
                          color={isSelected ? colors.onPrimary : colors.primary}
                        />
                      </View>
                      <View style={styles.optionDetails}>
                        <View style={styles.nameRow}>
                          <Text
                            style={[
                              styles.optionText,
                              isSelected && styles.optionTextActive,
                            ]}
                          >
                            {cat.name}
                          </Text>
                          {cat.isCustom && (
                            <View style={styles.customBadge}>
                              <Text style={styles.customBadgeText}>Custom</Text>
                            </View>
                          )}
                        </View>
                        {cat.parentName && (
                          <Text style={styles.parentSubtitle}>
                            {cat.parentName}
                          </Text>
                        )}
                      </View>
                      {isSelected && (
                        <MaterialIcons name="check" size={20} color={colors.primary} />
                      )}
                    </Pressable>
                  );
                })}

                {filteredCategories.length === 0 && (
                  <View style={styles.emptyContainer}>
                    <MaterialIcons name="search-off" size={28} color={colors.outline} />
                    <Text style={styles.emptyText}>
                      No categories match “{searchQuery}”
                    </Text>
                  </View>
                )}
              </ScrollView>
            </AnimatedPressable>
          </Pressable>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrapper: {
      width: '100%',
    },
    label: {
      ...typography.labelSm,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
      marginBottom: 8,
    },
    scrollList: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: 2,
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      minHeight: 38,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
    },
    chipSelected: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    chipText: {
      ...typography.labelMd,
      color: colors.onSurfaceVariant,
    },
    chipTextSelected: {
      color: colors.onPrimary,
      fontWeight: '700',
    },
    chipCustomDot: {
      width: 5,
      height: 5,
      borderRadius: 3,
      backgroundColor: colors.primary,
    },
    moreChip: {
      backgroundColor: colors.surfaceContainerHigh,
      borderColor: withAlpha(colors.primary, 0.3),
    },
    moreChipText: {
      color: colors.primary,
      fontWeight: '600',
    },
    keyboardAvoid: {
      flex: 1,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.md,
    },
    modalContent: {
      width: '100%',
      maxHeight: '82%',
      overflow: 'hidden',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xxl,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      shadowColor: colors.shadow,
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.3,
      shadowRadius: 18,
      elevation: 16,
      gap: spacing.md,
    },
    listScroll: {
      flexShrink: 1,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    modalTitle: {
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
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerHigh,
      paddingHorizontal: spacing.smMd,
      height: 44,
      borderRadius: borderRadius.xl,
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
    clearSearchButton: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    listContainer: {
      gap: 4,
      paddingVertical: 4,
    },
    optionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: spacing.smMd,
      minHeight: 50,
      borderRadius: borderRadius.lg,
      gap: spacing.smMd,
    },
    optionItemActive: {
      backgroundColor: withAlpha(colors.primary, 0.12),
    },
    iconCircle: {
      width: 36,
      height: 36,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerHigh,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconCircleActive: {
      backgroundColor: colors.primary,
    },
    optionDetails: {
      flex: 1,
      gap: 2,
    },
    nameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    optionText: {
      ...typography.bodyLg,
      color: colors.onSurface,
    },
    optionTextActive: {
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
    parentSubtitle: {
      ...typography.bodySm,
      color: colors.outline,
    },
    emptyContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.xl,
      gap: spacing.sm,
    },
    emptyText: {
      ...typography.bodyMd,
      color: colors.outline,
      textAlign: 'center',
    },
  });
