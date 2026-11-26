import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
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
import {
  getCategories,
  subscribeToCategoryUpdates,
  type CategoryResponse,
} from '@/services/categories-api';
import { sortCategoriesByPriority } from '@/utils/category-priority';
import type { IconName } from './data';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props {
  selectedParentId: number | null;
  onSelect: (parentId: number | null) => void;
}

export function ParentCategoryDropdown({ selectedParentId, onSelect }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const [categories, setCategories] = useState<CategoryResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let active = true;

    const load = () => {
      getCategories()
        .then((items) => {
          if (!active) return;
          const roots = items.filter((c) => c.parent_categoryid === null);
          setCategories(sortCategoriesByPriority(roots));
        })
        .catch(() => {
          // Fallback to empty if offline/error
        })
        .finally(() => {
          if (active) setIsLoading(false);
        });
    };

    load();
    const unsubscribe = subscribeToCategoryUpdates(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const selectedCategory = categories.find((c) => c.categoryid === selectedParentId);

  const getIconName = (iconStr: string | null): IconName => {
    if (iconStr && iconStr in MaterialIcons.glyphMap) {
      return iconStr as IconName;
    }
    return 'label';
  };

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>Parent Group</Text>
      <PressableScale
        accessibilityRole="button"
        haptic="selection"
        scale={0.985}
        onPress={() => setIsOpen(true)}
        style={styles.dropdownButton}
      >
        <View style={styles.left}>
          <MaterialIcons
            name="subdirectory-arrow-right"
            size={18}
            color={colors.onSurfaceVariant}
          />
          {selectedCategory ? (
            <View style={styles.selectedRow}>
              <MaterialIcons
                name={getIconName(selectedCategory.icon)}
                size={16}
                color={colors.primary}
              />
              <Text style={styles.selectedText}>{selectedCategory.name}</Text>
              {selectedCategory.is_custom && (
                <View style={styles.customBadge}>
                  <Text style={styles.customBadgeText}>Custom</Text>
                </View>
              )}
            </View>
          ) : (
            <Text style={styles.noneText}>None (Top-Level)</Text>
          )}
        </View>
        <MaterialIcons name="arrow-drop-down" size={22} color={colors.onSurfaceVariant} />
      </PressableScale>

      <Modal
        visible={isOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOpen(false)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setIsOpen(false)}>
          <AnimatedPressable
            entering={FadeInDown.duration(TIMING_FAST + 30).easing(EASING_OUT)}
            style={styles.modalContent}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Parent Group</Text>
              <PressableScale
                onPress={() => setIsOpen(false)}
                hitSlop={8}
                haptic="light"
                accessibilityLabel="Close"
                accessibilityRole="button"
                style={styles.closeBtn}
              >
                <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />
              </PressableScale>
            </View>

            <ScrollView
              style={styles.listScroll}
              contentContainerStyle={styles.listContainer}
              showsVerticalScrollIndicator={false}
            >
                <Pressable
                  style={[
                    styles.optionItem,
                    selectedParentId === null && styles.optionItemActive,
                  ]}
                  onPress={() => {
                    void selectionHaptic();
                    onSelect(null);
                    setIsOpen(false);
                  }}
                >
                  <View style={styles.optionLeft}>
                    <MaterialIcons name="label-outline" size={18} color={colors.onSurfaceVariant} />
                    <Text
                      style={[
                        styles.optionText,
                        selectedParentId === null && styles.optionTextActive,
                      ]}
                    >
                      None (Top-Level)
                    </Text>
                  </View>
                  {selectedParentId === null && (
                    <MaterialIcons name="check" size={18} color={colors.primary} />
                  )}
                </Pressable>

                {isLoading && categories.length === 0 ? (
                  <View style={styles.loaderContainer}>
                    <ActivityIndicator size="small" color={colors.primary} />
                  </View>
                ) : (
                  categories.map((cat) => {
                    const isSelected = selectedParentId === cat.categoryid;
                    return (
                      <Pressable
                        key={cat.categoryid}
                        style={[
                          styles.optionItem,
                          isSelected && styles.optionItemActive,
                        ]}
                        onPress={() => {
                          void selectionHaptic();
                          onSelect(cat.categoryid);
                          setIsOpen(false);
                        }}
                      >
                        <View style={styles.optionLeft}>
                          <MaterialIcons
                            name={getIconName(cat.icon)}
                            size={18}
                            color={colors.primary}
                          />
                          <Text
                            style={[
                              styles.optionText,
                              isSelected && styles.optionTextActive,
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
                        {isSelected && (
                          <MaterialIcons name="check" size={18} color={colors.primary} />
                        )}
                      </Pressable>
                    );
                  })
                )}
              </ScrollView>
          </AnimatedPressable>
        </Pressable>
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
      marginBottom: 6,
    },
    dropdownButton: {
      width: '100%',
      minHeight: 52,
      backgroundColor: colors.surfaceContainerLow,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.smMd,
      borderRadius: borderRadius.xl,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderWidth: 1.5,
      borderColor: colors.borderSubtle,
    },
    left: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
    },
    selectedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
    },
    selectedText: {
      ...typography.bodyMd,
      color: colors.onSurface,
      fontWeight: '600',
    },
    noneText: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: colors.scrim,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.md,
    },
    modalContent: {
      width: '100%',
      maxHeight: '72%',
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
    },
    listScroll: {
      flexShrink: 1,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: spacing.md,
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
    listContainer: {
      gap: 4,
    },
    optionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 46,
      paddingVertical: 10,
      paddingHorizontal: spacing.smMd,
      borderRadius: borderRadius.lg,
    },
    optionItemActive: {
      backgroundColor: withAlpha(colors.primary, 0.12),
    },
    optionLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      flex: 1,
    },
    optionText: {
      ...typography.bodyMd,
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
    loaderContainer: {
      padding: spacing.lg,
      alignItems: 'center',
    },
  });
