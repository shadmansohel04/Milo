import type { ChatAction, ChatApiResponse } from '@/services/chat-api';

export type { ChatAction, ChatApiResponse };

export type MessageSender = 'user' | 'milo';

export type MessageStatus = 'sending' | 'sent' | 'error';

export interface ChatMessage {
  id: string;
  sender: MessageSender;
  text: string;
  timestamp: string; // ISO string
  status?: MessageStatus;
  actions?: ChatAction[];
  isThinking?: boolean;
}

export interface QuickPrompt {
  id: string;
  category: string;
  label: string;
  prompt: string;
  icon: string;
}

