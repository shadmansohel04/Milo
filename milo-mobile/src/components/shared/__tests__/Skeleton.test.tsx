import React from 'react';
import { describe, it, expect, vi } from 'vitest';

vi.mock('react-native-reanimated', () => ({
  default: {
    View: (props: any) => props.children,
  },
  useSharedValue: (val: any) => ({ value: val }),
  useAnimatedStyle: (fn: any) => fn(),
  withRepeat: (anim: any) => anim,
  withTiming: (toVal: any) => toVal,
  Easing: { linear: {} },
}));

vi.mock('react-native-svg', () => ({
  default: (props: any) => props.children,
  Defs: (props: any) => props.children,
  LinearGradient: (props: any) => props.children,
  Stop: () => null,
  Rect: () => null,
}));

import Skeleton, { SkeletonGroup } from '../Skeleton';

describe('Skeleton component', () => {
  it('instantiates successfully with default props', () => {
    const element = <Skeleton width={100} height={20} />;
    expect(element).toBeDefined();
    expect(element.props.width).toBe(100);
    expect(element.props.height).toBe(20);
  });

  it('allows custom borderRadius and colors', () => {
    const element = (
      <Skeleton
        width={40}
        height={40}
        borderRadius={20}
        baseColor="#262a2f"
        highlightColor="rgba(255,255,255,0.2)"
      />
    );
    expect(element.props.borderRadius).toBe(20);
    expect(element.props.baseColor).toBe('#262a2f');
    expect(element.props.highlightColor).toBe('rgba(255,255,255,0.2)');
  });

  it('renders within a SkeletonGroup provider', () => {
    const element = (
      <SkeletonGroup duration={1200}>
        <Skeleton width={120} height={24} />
        <Skeleton width={80} height={16} />
      </SkeletonGroup>
    );
    expect(element).toBeDefined();
    expect(element.props.duration).toBe(1200);
    expect(React.Children.count(element.props.children)).toBe(2);
  });
});
