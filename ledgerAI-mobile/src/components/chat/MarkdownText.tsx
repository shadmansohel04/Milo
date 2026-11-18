import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, typography } from '@/constants/theme';

interface MarkdownTextProps {
  content: string;
}

/**
 * Parses inline formatting: **bold**, *italic*, and `code`
 */
function renderInline(text: string, baseStyle: any, keyPrefix: string): React.ReactNode {
  // Regex matches **bold**, *italic*, or `code`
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
 * Native, zero-dependency Markdown renderer for Marty's chat bubbles.
 * Supports paragraphs, bulleted lists (*, -, •), numbered lists (1.), headings (#), and inline bold/italic.
 */
export default function MarkdownText({ content }: MarkdownTextProps) {
  if (!content) return null;

  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      // Small paragraph spacer for blank lines (except first or last)
      if (i > 0 && i < lines.length - 1 && lines[i - 1]?.trim()) {
        elements.push(<View key={`spacer-${i}`} style={styles.paragraphSpacer} />);
      }
      continue;
    }

    // Heading (###, ##, #)
    const headerMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headerMatch) {
      const level = headerMatch[1].length;
      const title = headerMatch[2];
      const headerStyle = level === 1 ? styles.h1 : level === 2 ? styles.h2 : styles.h3;
      elements.push(
        <Text key={`h-${i}`} style={[styles.baseText, headerStyle]}>
          {renderInline(title, headerStyle, `h-${i}`)}
        </Text>,
      );
      continue;
    }

    // Bullet lists: *, -, •
    const bulletMatch = trimmed.match(/^(\*|-|•)\s+(.*)$/);
    if (bulletMatch) {
      const bulletBody = bulletMatch[2];
      elements.push(
        <View key={`bullet-${i}`} style={styles.bulletRow}>
          <Text style={styles.bulletSymbol}>•</Text>
          <Text style={[styles.baseText, styles.bulletText]}>
            {renderInline(bulletBody, styles.baseText, `b-${i}`)}
          </Text>
        </View>,
      );
      continue;
    }

    // Numbered lists: 1. , 2. , etc.
    const numberMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
    if (numberMatch) {
      const num = numberMatch[1];
      const numBody = numberMatch[2];
      elements.push(
        <View key={`num-${i}`} style={styles.bulletRow}>
          <Text style={styles.bulletNumber}>{num}.</Text>
          <Text style={[styles.baseText, styles.bulletText]}>
            {renderInline(numBody, styles.baseText, `n-${i}`)}
          </Text>
        </View>,
      );
      continue;
    }

    // Standard paragraph line
    elements.push(
      <Text key={`p-${i}`} style={[styles.baseText, styles.paragraph]}>
        {renderInline(rawLine, styles.baseText, `p-${i}`)}
      </Text>,
    );
  }

  return <View style={styles.container}>{elements}</View>;
}

const styles = StyleSheet.create({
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
