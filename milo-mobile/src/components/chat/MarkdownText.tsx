import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors as defaultColors, typography, type ThemeColors } from '@/constants/theme';

interface MarkdownTextProps {
  content: string;
  colors?: ThemeColors;
}

function renderInline(
  text: string,
  baseStyle: any,
  keyPrefix: string,
  styles: ReturnType<typeof createStyles>,
): React.ReactNode {
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <Text key={key} style={[baseStyle, styles.bold]}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <Text key={key} style={[baseStyle, styles.italic]}>
          {part.slice(1, -1)}
        </Text>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <Text key={key} style={[baseStyle, styles.code]}>
          {part.slice(1, -1)}
        </Text>
      );
    }
    return (
      <Text key={key} style={baseStyle}>
        {part}
      </Text>
    );
  });
}

/**
 * Native, zero-dependency Markdown renderer for Milo's chat bubbles.
 * Pure function (hook-free) so it stays testable standalone while supporting theme colors.
 */
export default function MarkdownText({
  content,
  colors = defaultColors,
}: MarkdownTextProps) {
  if (!content) return null;

  const styles = createStyles(colors);
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      if (i > 0 && i < lines.length - 1 && lines[i - 1]?.trim()) {
        elements.push(<View key={`spacer-${i}`} style={styles.paragraphSpacer} />);
      }
      continue;
    }

    const headerMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headerMatch) {
      const level = headerMatch[1].length;
      const title = headerMatch[2];
      const headerStyle = level === 1 ? styles.h1 : level === 2 ? styles.h2 : styles.h3;
      elements.push(
        <Text key={`h-${i}`} style={[styles.baseText, headerStyle]}>
          {renderInline(title, headerStyle, `h-${i}`, styles)}
        </Text>,
      );
      continue;
    }

    const bulletMatch = trimmed.match(/^(\*|-|•)\s+(.*)$/);
    if (bulletMatch) {
      const bulletBody = bulletMatch[2];
      elements.push(
        <View key={`bullet-${i}`} style={styles.bulletRow}>
          <Text style={styles.bulletSymbol}>•</Text>
          <Text style={[styles.baseText, styles.bulletText]}>
            {renderInline(bulletBody, styles.baseText, `b-${i}`, styles)}
          </Text>
        </View>,
      );
      continue;
    }

    const numberMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numberMatch) {
      const num = numberMatch[1];
      const numBody = numberMatch[2];
      elements.push(
        <View key={`num-${i}`} style={styles.bulletRow}>
          <Text style={styles.bulletNumber}>{num}.</Text>
          <Text style={[styles.baseText, styles.bulletText]}>
            {renderInline(numBody, styles.baseText, `n-${i}`, styles)}
          </Text>
        </View>,
      );
      continue;
    }

    elements.push(
      <Text key={`p-${i}`} style={[styles.baseText, styles.paragraph]}>
        {renderInline(rawLine, styles.baseText, `p-${i}`, styles)}
      </Text>,
    );
  }

  return <View style={styles.container}>{elements}</View>;
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: {
      gap: 2,
    },
    baseText: {
      ...typography.bodyMd,
      color: colors.onSurface,
      lineHeight: 22,
    },
    paragraph: {
      marginVertical: 1,
    },
    paragraphSpacer: {
      height: 6,
    },
    bold: {
      fontWeight: '700',
      color: colors.onSurface,
    },
    italic: {
      fontStyle: 'italic',
    },
    code: {
      fontFamily: 'monospace',
      backgroundColor: colors.surfaceContainerHighest,
      color: colors.primary,
      fontSize: 13,
    },
    h1: {
      ...typography.titleMd,
      fontWeight: '700',
      color: colors.onSurface,
      marginTop: 6,
      marginBottom: 2,
    },
    h2: {
      ...typography.titleSm,
      fontWeight: '700',
      color: colors.onSurface,
      marginTop: 4,
      marginBottom: 2,
    },
    h3: {
      ...typography.bodyMd,
      fontWeight: '700',
      color: colors.primary,
      marginTop: 2,
      marginBottom: 1,
    },
    bulletRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      marginVertical: 2,
      paddingLeft: 2,
    },
    bulletSymbol: {
      ...typography.bodyMd,
      color: colors.primary,
      fontSize: 16,
      lineHeight: 22,
      width: 14,
    },
    bulletNumber: {
      ...typography.bodyMd,
      fontWeight: '700',
      color: colors.primary,
      lineHeight: 22,
      width: 20,
    },
    bulletText: {
      flex: 1,
      lineHeight: 22,
    },
  });
