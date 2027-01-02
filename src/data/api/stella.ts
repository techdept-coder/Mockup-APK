import { api, dataOf, succeeded } from '../../api/backend';
import type { StellaReply } from '../../mock/stella';
import type { StellaChat, StellaChatSummary } from '../../mock/stellaChats';

/** The chats Stella has kept for this person, most recent first. */
export async function listChats(search: string): Promise<StellaChatSummary[]> {
  const query = { limit: 50, order: 'desc' as const, ...(search.trim() ? { search: search.trim() } : {}) };
  return dataOf(api.GET('/api/v1/stella/conversations', { params: { query } }));
}

export async function loadChat(id: string): Promise<StellaChat> {
  const data = await dataOf(api.GET('/api/v1/stella/conversations/{id}', { params: { path: { id } } }));
  return {
    id: data.id,
    title: data.title,
    updatedAt: data.updatedAt,
    messages: data.messages.map((message) => ({
      id: message.id,
      role: message.role === 'USER' ? 'user' : 'assistant',
      text: message.content,
      highlights: message.highlights.map((item) => ({ label: item.label, value: item.value })),
      followUps: message.followUps,
    })),
  };
}

export async function deleteChat(id: string): Promise<void> {
  await succeeded(api.DELETE('/api/v1/stella/conversations/{id}', { params: { path: { id } } }));
}

export async function loadSuggestions(): Promise<string[]> {
  return dataOf(api.GET('/api/v1/stella/suggestions'));
}

/** Asks Stella on the API. She reads the salon's own numbers with read-only tools before she answers. */
export async function ask(message: string, conversationId: string | null): Promise<{ reply: StellaReply; conversationId: string }> {
  const data = await dataOf(api.POST('/api/v1/stella/ask', { body: { message: message.slice(0, 500), ...(conversationId ? { conversationId } : {}) } }));
  return {
    conversationId: data.conversationId,
    reply: {
      answer: data.message.content,
      highlights: data.message.highlights.map((item) => ({ label: item.label, value: item.value })),
      followUps: data.message.followUps,
    },
  };
}
