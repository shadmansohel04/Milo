import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { spacing, type ThemeColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import ChatAmbientBackground from '@/components/chat/ChatAmbientBackground';
import ChatHeader from '@/components/chat/ChatHeader';
import ChatWelcome from '@/components/chat/ChatWelcome';
import ChatMessageBubble from '@/components/chat/ChatMessageBubble';
import ChatInputBar from '@/components/chat/ChatInputBar';
import VoiceCallModal from '@/components/chat/VoiceCallModal';
import { useChat } from '@/hooks/use-chat';
import type { ChatMessage } from '@/components/chat/types';

export default function MiloChatScreen() {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { prompt } = useLocalSearchParams<{ prompt?: string }>();
  const lastHandledPromptRef = useRef<string | null>(null);

  const {
    messages,
    isGenerating,
    sendMessage,
    retryMessage,
    clearMessages,
    handleAction,
  } = useChat();

  useEffect(() => {
    const incoming = typeof prompt === 'string' ? prompt.trim() : '';
    if (incoming && incoming !== lastHandledPromptRef.current && !isGenerating) {
      lastHandledPromptRef.current = incoming;
      void sendMessage(incoming);
    }
  }, [prompt, isGenerating, sendMessage]);

  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  const scrollToBottom = (animated = true) => {
    flatListRef.current?.scrollToEnd({ animated });
  };

  const handleInputFocus = () => {
    scrollToBottom(true);
    setTimeout(() => scrollToBottom(true), 80);
    setTimeout(() => scrollToBottom(true), 250);
  };

  useEffect(() => {
    const sub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        flatListRef.current?.scrollToEnd({ animated: true });
        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 150);
      },
    );
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      const timer = setTimeout(() => {
        scrollToBottom(true);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [messages.length, isGenerating]);

  const isEmpty = messages.length === 0;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <ChatAmbientBackground />
      <ChatHeader onClearChat={clearMessages} messageCount={messages.length} />

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <ChatMessageBubble
              message={item}
              onRetry={retryMessage}
              onSelectAction={handleAction}
            />
          )}
          ListEmptyComponent={<ChatWelcome onSelectPrompt={sendMessage} />}
          contentContainerStyle={isEmpty ? styles.emptyScroll : styles.listContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => {
            if (!isEmpty) scrollToBottom(true);
          }}
        />

        <ChatInputBar
          onSend={sendMessage}
          onVoicePress={() => setIsVoiceActive(true)}
          disabled={isGenerating}
          onFocus={handleInputFocus}
        />
      </KeyboardAvoidingView>

      <VoiceCallModal
        visible={isVoiceActive}
        onClose={() => setIsVoiceActive(false)}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    keyboardContainer: {
      flex: 1,
    },
    emptyScroll: {
      flexGrow: 1,
      justifyContent: 'center',
    },
    listContent: {
      paddingVertical: spacing.sm,
      gap: 4,
    },
  });
