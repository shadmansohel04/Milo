import React, { useRef, useEffect } from 'react';
import {
  View,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { spacing } from '@/constants/theme';
import ChatAmbientBackground from '@/components/chat/ChatAmbientBackground';
import ChatHeader from '@/components/chat/ChatHeader';
import ChatWelcome from '@/components/chat/ChatWelcome';
import ChatMessageBubble from '@/components/chat/ChatMessageBubble';
import ChatInputBar from '@/components/chat/ChatInputBar';
import { useChat } from '@/hooks/use-chat';
import type { ChatMessage } from '@/components/chat/types';

export default function MiloChatScreen() {
  const {
    messages,
    isGenerating,
    sendMessage,
    retryMessage,
    clearMessages,
    handleAction,
  } = useChat();

  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  useEffect(() => {
    if (messages.length > 0) {
      const timer = setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [messages.length, isGenerating]);

  const isEmpty = messages.length === 0;

  return (
    <View style={styles.screen}>
      {/* Living Animated Ambient Gradient Background */}
      <ChatAmbientBackground />

      <ChatHeader onClearChat={clearMessages} messageCount={messages.length} />

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {isEmpty ? (
          /* Empty Chat: Milo Logo centered with changing text box and examples on the page (Gemini style) */
          <FlatList
            data={[]}
            renderItem={() => null}
            ListEmptyComponent={<ChatWelcome onSelectPrompt={sendMessage} />}
            contentContainerStyle={styles.emptyScroll}
            keyboardShouldPersistTaps="handled"
          />
        ) : (
          /* Active Chat: Conversational Feed */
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
            ListFooterComponent={null}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              flatListRef.current?.scrollToEnd({ animated: true });
            }}
          />
        )}

        {/* Floating bottom input dock appears only during active conversation */}
        {!isEmpty && <ChatInputBar onSend={sendMessage} disabled={isGenerating} />}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#101418',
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
