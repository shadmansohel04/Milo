import React, { useRef, useEffect, useState } from 'react';
import {
  View,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from 'react-native';
import { spacing } from '@/constants/theme';
import ChatAmbientBackground from '@/components/chat/ChatAmbientBackground';
import ChatHeader from '@/components/chat/ChatHeader';
import ChatWelcome from '@/components/chat/ChatWelcome';
import ChatMessageBubble from '@/components/chat/ChatMessageBubble';
import ChatInputBar from '@/components/chat/ChatInputBar';
import VoiceCallModal from '@/components/chat/VoiceCallModal';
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

  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const flatListRef = useRef<FlatList<ChatMessage>>(null);

  const scrollToBottom = (animated = true) => {
    flatListRef.current?.scrollToEnd({ animated });
  };

  const handleInputFocus = () => {
    // Snap immediately and track keyboard presentation animation
    scrollToBottom(true);
    setTimeout(() => scrollToBottom(true), 80);
    setTimeout(() => scrollToBottom(true), 250);
  };

  // Keyboard show listener to track visibility and snap conversation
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
      {/* Living Animated Ambient Gradient Background */}
      <ChatAmbientBackground />

      {/* Steady, permanent header with zero layout shifts */}
      <ChatHeader onClearChat={clearMessages} messageCount={messages.length} />

      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {/* Unified, continuous FlatList that never unmounts */}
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

        {/* Floating bottom input dock is permanently anchored at the bottom */}
        <ChatInputBar
          onSend={sendMessage}
          onVoicePress={() => setIsVoiceActive(true)}
          disabled={isGenerating}
          onFocus={handleInputFocus}
        />
      </KeyboardAvoidingView>

      {/* Voice Call Modal */}
      <VoiceCallModal
        visible={isVoiceActive}
        onClose={() => setIsVoiceActive(false)}
      />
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
