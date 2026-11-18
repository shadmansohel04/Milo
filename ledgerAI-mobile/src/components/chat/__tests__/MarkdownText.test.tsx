import React from 'react';
import { describe, it, expect } from 'vitest';
import MarkdownText from '../MarkdownText';

describe('MarkdownText component', () => {
  it('returns null for empty content', () => {
    const result = MarkdownText({ content: '' });
    expect(result).toBeNull();
  });

  it('renders a plain paragraph without markdown formatting', () => {
    const element = MarkdownText({ content: 'Hello Marty!' });
    expect(element).not.toBeNull();
    expect(element?.props.children).toHaveLength(1);
  });

  it('parses bullet items and bold labels correctly', () => {
    const content =
      'Here are your options:\n\n* **Check balances:** View checking and savings.\n* **Budgets:** Track monthly limits.';
    const element = MarkdownText({ content });

    expect(element).not.toBeNull();
    const children = element?.props.children;
    // Paragraph 1, Spacer, Bullet 1, Bullet 2
    expect(children.length).toBeGreaterThanOrEqual(3);
  });

  it('parses numbered lists correctly', () => {
    const content = '1. First step\n2. Second step';
    const element = MarkdownText({ content });

    expect(element).not.toBeNull();
    expect(element?.props.children).toHaveLength(2);
  });
});
