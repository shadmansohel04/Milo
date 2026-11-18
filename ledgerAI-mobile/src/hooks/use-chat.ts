import { useState, useCallback } from 'react';
import type { ChatMessage, ChatAction } from '@/components/chat/types';
import { streamChatMessage } from '@/services/chat-api';

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isGenerating) return;

      const userMessageId = `user-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const userMessage: ChatMessage = {
        id: userMessageId,
        sender: 'user',
        text: trimmed,
        timestamp: new Date().toISOString(),
        status: 'sending',
      };

      setMessages((prev) => [...prev, userMessage]);
      setIsGenerating(true);

      // Prepare history for AI context
      const history = messages.slice(-10).map((m) => ({
        role: m.sender === 'user' ? ('user' as const) : ('assistant' as const),
        content: m.text,
      }));

      const assistantMessageId = `marty-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      let targetText = '';
      let assistantBubbleCreated = false;
      let finalActions: ChatAction[] = [];
      let flushTimer: ReturnType<typeof setTimeout> | null = null;

      const createThinkingBubble = () => {
        if (!assistantBubbleCreated) {
          assistantBubbleCreated = true;
          setMessages((prev) => [
            ...prev.map((msg) =>
              msg.id === userMessageId ? { ...msg, status: 'sent' as const } : msg,
            ),
            {
              id: assistantMessageId,
              sender: 'marty',
              text: '',
              timestamp: new Date().toISOString(),
              isThinking: true,
            },
          ]);
        }
      };

      const updateBubble = (currentText: string, actions?: ChatAction[]) => {
        if (!assistantBubbleCreated) {
          assistantBubbleCreated = true;
          setMessages((prev) => [
            ...prev.map((msg) =>
              msg.id === userMessageId ? { ...msg, status: 'sent' as const } : msg,
            ),
            {
              id: assistantMessageId,
              sender: 'marty',
              text: currentText,
              timestamp: new Date().toISOString(),
              isThinking: false,
              actions,
            },
          ]);
        } else {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === assistantMessageId
                ? { ...msg, text: currentText, isThinking: false, ...(actions !== undefined ? { actions } : {}) }
                : msg,
            ),
          );
        }
      };

      const scheduleFlush = () => {
        if (!flushTimer) {
          flushTimer = setTimeout(() => {
            flushTimer = null;
            updateBubble(targetText);
          }, 40);
        }
      };

      try {
        const streamPromise = streamChatMessage(trimmed, history, {
          onThinking: () => {
            createThinkingBubble();
          },
          onDelta: (delta: string) => {
            targetText += delta;
            scheduleFlush();
          },
          onDone: (result) => {
            targetText = result.response || targetText;
            finalActions = result.actions || [];
            if (flushTimer) {
              clearTimeout(flushTimer);
              flushTimer = null;
            }
            updateBubble(targetText, finalActions);
          },
          onError: () => {
            // Handled via streamChatMessage promise rejection in outer catch block
          },
        });

        await streamPromise;
      } catch (err: any) {
        if (flushTimer) {
          clearTimeout(flushTimer);
          flushTimer = null;
        }

        // Mark user message with error
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === userMessageId ? { ...msg, status: 'error' as const } : msg,
          ),
        );

        const specificError =
          err?.message || 'An unexpected error occurred while communicating with Marty.';

        const errorMessage: ChatMessage = {
          id: `error-${Date.now()}`,
          sender: 'marty',
          text: specificError,
          timestamp: new Date().toISOString(),
        };

        setMessages((prev) => {
          const filtered = prev.filter((msg) => msg.id !== assistantMessageId);
          return [...filtered, errorMessage];
        });
      } finally {
        setIsGenerating(false);
      }
    },
    [messages, isGenerating],
  );

  const retryMessage = useCallback(
    (messageId: string) => {
      const msg = messages.find((m) => m.id === messageId);
      if (msg) {
        // Remove the failed message and any error response immediately after it
        setMessages((prev) => prev.filter((m) => m.id !== messageId && !m.id.startsWith('error-')));
        void sendMessage(msg.text);
      }
    },
    [messages, sendMessage],
  );

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  const handleAction = useCallback(
    (action: ChatAction) => {
      if (action.action === 'send') {
        void sendMessage(action.target);
      }
    },
    [sendMessage],
  );

  return {
    messages,
    isGenerating,
    sendMessage,
    retryMessage,
    clearMessages,
    handleAction,
  };
}
