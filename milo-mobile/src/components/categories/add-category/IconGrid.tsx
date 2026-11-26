import React, { useMemo, useState } from 'react';
import {
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import {
  borderRadius,
  spacing,
  typography,
  withAlpha,
  type ThemeColors,
} from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import PressableScale from '@/components/shared/PressableScale';
import SectionHeader, { useSectionHeaderStyles } from './SectionHeader';
import { searchIcons, type IconName } from './data';

const COLUMNS = 6;
const GAP = 8;

interface Props {
  selected: IconName;
  onSelect: (icon: IconName) => void;
}

export default function IconGrid({ selected, onSelect }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const sectionHeaderStyles = useSectionHeaderStyles();

  const [width, setWidth] = useState(0);
  const [query, setQuery] = useState('');

  const size = width > 0 ? (width - GAP * (COLUMNS - 1)) / COLUMNS : 0;
  const icons = useMemo(() => searchIcons(query), [query]);
  const isSearching = query.trim().length > 0;

  const onLayout = (event: LayoutChangeEvent) =>
    setWidth(event.nativeEvent.layout.width);

  return (
    <View style={styles.container}>
      <SectionHeader
        label="Icon"
        right={
          <Text style={sectionHeaderStyles.rightOutline}>
            {isSearching ? `${icons.length} found` : 'Popular'}
          </Text>
        }
      />

      <View style={styles.vault}>
        <View style={styles.searchBar}>
          <MaterialIcons
            name="search"
            size={19}
            color={colors.onSurfaceVariant}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search icons (coffee, car, gift)"
            placeholderTextColor={withAlpha(colors.outline, 0.55)}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="never"
            accessibilityLabel="Search icons"
          />
          {isSearching && (
            <PressableScale
              accessibilityLabel="Clear search"
              accessibilityRole="button"
              hitSlop={8}
              haptic="light"
              scale={0.9}
              onPress={() => setQuery('')}
              style={styles.clearButton}
            >
              <MaterialIcons
                name="close"
                size={18}
                color={colors.onSurfaceVariant}
              />
            </PressableScale>
          )}
        </View>

        <View style={styles.grid} onLayout={onLayout}>
          {size > 0 &&
            icons.map((icon) => {
              const active = icon === selected;
              return (
                <PressableScale
                  key={icon}
                  accessibilityLabel={`${icon} category icon`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  haptic="selection"
                  scale={0.9}
                  onPress={() => onSelect(icon)}
                  style={[
                    styles.cell,
                    { width: size, height: size },
                    active ? styles.cellActive : styles.cellIdle,
                  ]}
                >
                  <MaterialIcons
                    name={icon}
                    size={22}
                    color={active ? colors.onPrimary : colors.onSurfaceVariant}
                  />
                </PressableScale>
              );
            })}
        </View>

        {isSearching && icons.length === 0 && (
          <Text style={styles.emptyText}>
            No icons match “{query.trim()}”
          </Text>
        )}
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { gap: spacing.sm },
    vault: {
      backgroundColor: colors.surfaceContainerLow,
      padding: spacing.smMd,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderSubtle,
      gap: spacing.smMd,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.surfaceContainerHigh,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.smMd,
      height: 44,
    },
    searchInput: {
      flex: 1,
      ...typography.bodyMd,
      color: colors.onSurface,
      paddingVertical: 0,
      margin: 0,
      lineHeight: undefined,
      textAlignVertical: 'center',
      includeFontPadding: false,
    },
    clearButton: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
    cell: {
      borderRadius: borderRadius.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cellIdle: { backgroundColor: colors.surfaceContainerHigh },
    cellActive: {
      backgroundColor: colors.primary,
    },
    emptyText: {
      ...typography.bodyMd,
      textAlign: 'center',
      color: colors.onSurfaceVariant,
      paddingVertical: spacing.md,
    },
  });
