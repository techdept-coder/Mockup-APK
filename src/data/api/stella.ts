import { api, dataOf } from '../../api/backend';
import type { StellaReply } from '../../mock/stella';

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
