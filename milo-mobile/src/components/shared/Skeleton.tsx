import React, { createContext, useContext, useEffect, useId } from 'react';
import {
  StyleSheet,
  type DimensionValue,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Rect } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { borderRadius as defaultBorderRadius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

interface SkeletonGroupContextValue {
  progress: SharedValue<number>;
}

const SkeletonGroupContext = createContext<SkeletonGroupContextValue | null>(null);

export interface SkeletonGroupProps {
  children: React.ReactNode;
  duration?: number;
}

/**
 * Wraps multiple Skeleton elements so their shimmer sweeps in unified synchrony.
 */
export function SkeletonGroup({ children, duration = 1350 }: SkeletonGroupProps) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withRepeat(
      withTiming(1, { duration, easing: Easing.linear }),
      -1,
      false
    );
  }, [duration, progress]);

  return (
    <SkeletonGroupContext.Provider value={{ progress }}>
      {children}
    </SkeletonGroupContext.Provider>
  );
}

export interface SkeletonProps extends ViewProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  baseColor?: string;
  highlightColor?: string;
  highlightOpacity?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Reusable animated Shimmer Skeleton loader component powered by
 * react-native-svg LinearGradient and react-native-reanimated.
 */
export default function Skeleton({
  width,
  height,
  borderRadius = defaultBorderRadius.md,
  baseColor,
  highlightColor,
  highlightOpacity,
  duration = 1350,
  style,
  children,
  onLayout,
  ...rest
}: SkeletonProps) {
  const { colors, isDark } = useTheme();
  const resolvedBase = baseColor ?? colors.surfaceContainerHigh;
  const resolvedHighlight = highlightColor ?? (isDark ? '#ffffff' : colors.surfaceBright);
  const resolvedHighlightOpacity = highlightOpacity ?? (isDark ? 0.08 : 0.45);

  const groupContext = useContext(SkeletonGroupContext);
  const fallbackProgress = useSharedValue(0);
  const rawId = useId();
  const gradientId = `shimmer-${rawId.replace(/:/g, '')}`;

  const initialWidth = typeof width === 'number' ? width : 200;
  const measuredWidth = useSharedValue(initialWidth);

  useEffect(() => {
    if (!groupContext) {
      fallbackProgress.value = withRepeat(
        withTiming(1, { duration, easing: Easing.linear }),
        -1,
        false
      );
    }
  }, [groupContext, duration, fallbackProgress]);

  const activeProgress = groupContext ? groupContext.progress : fallbackProgress;

  const animatedShimmerStyle = useAnimatedStyle(() => {
    'worklet';
    const w = measuredWidth.value > 0 ? measuredWidth.value : initialWidth;
    const translateX = (activeProgress.value * 2 - 1) * w;
    return {
      transform: [{ translateX }],
    };
  });

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      measuredWidth.value = w;
    }
    onLayout?.(e);
  };

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.skeletonBase,
        {
          width,
          height,
          borderRadius,
          backgroundColor: resolvedBase,
        },
        style,
      ]}
      {...rest}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, animatedShimmerStyle]}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          <Defs>
            <SvgLinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="25%">
              <Stop offset="0%" stopColor={resolvedHighlight} stopOpacity={0} />
              <Stop
                offset="50%"
                stopColor={resolvedHighlight}
                stopOpacity={resolvedHighlightOpacity}
              />
              <Stop offset="100%" stopColor={resolvedHighlight} stopOpacity={0} />
            </SvgLinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill={`url(#${gradientId})`} />
        </Svg>
      </Animated.View>
      {children}
    </View>
  );
}

Skeleton.Group = SkeletonGroup;

const styles = StyleSheet.create({
  skeletonBase: {
    overflow: 'hidden',
    position: 'relative',
  },
});
