import { describe, it, expect } from 'vitest';
import { darkColors, lightColors, withAlpha, getTheme } from '../theme';

describe('Theme System', () => {
  it('ensures darkColors and lightColors have identical token keys', () => {
    const darkKeys = Object.keys(darkColors).sort();
    const lightKeys = Object.keys(lightColors).sort();
    expect(darkKeys).toEqual(lightKeys);
  });

  it('correctly converts hex colors to rgba with withAlpha', () => {
    expect(withAlpha('#4edea3', 0.15)).toBe('rgba(78, 222, 163, 0.15)');
    expect(withAlpha('#10b981', 0.5)).toBe('rgba(16, 185, 129, 0.5)');
    expect(withAlpha('#fff', 0.8)).toBe('rgba(255, 255, 255, 0.8)');
  });

  it('handles transparent and already formatted rgb/rgba strings', () => {
    expect(withAlpha('transparent', 0.5)).toBe('transparent');
    expect(withAlpha('rgb(78, 222, 163)', 0.25)).toBe('rgba(78, 222, 163, 0.25)');
    expect(withAlpha('rgba(78, 222, 163, 0.1)', 0.5)).toBe('rgba(78, 222, 163, 0.5)');
  });

  it('retrieves the correct palette with getTheme', () => {
    expect(getTheme('light')).toEqual(lightColors);
    expect(getTheme('dark')).toEqual(darkColors);
    expect(getTheme(null)).toEqual(darkColors);
  });
});
