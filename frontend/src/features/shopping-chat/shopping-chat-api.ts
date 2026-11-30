import { ApiClient } from '../../services/api-client';

export type ShoppingProductCard = {
  sourceId: string;
  productId: string;
  variantId: string | null;
  name: string;
  priceVnd: string | null;
  available: number;
  options: Record<string, string>;
  imageUrl: string | null;
};

export type ShoppingChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards: ShoppingProductCard[];
  hasImage?: boolean;
  // Frontend-only preview for messages sent in this session; the server keeps
  // only an image marker, so restored history falls back to that marker.
  imagePreviewUrl?: string;
};

// Must match IMAGE_RETRY_TEXT in the backend shopping-chat service.
export const IMAGE_ONLY_TEXT = '[Khách gửi ảnh]';

export type ShoppingConversation = {
  messages: ShoppingChatMessage[];
  expiresAt: string | null;
};

export async function getShoppingConversation() {
  return (
    await ApiClient.get<ShoppingConversation>('/shopping-chat/conversation')
  ).data;
}

export async function deleteShoppingConversation() {
  await ApiClient.delete('/shopping-chat/conversation');
}

export async function sendShoppingMessage(input: {
  text: string;
  clientMessageId: string;
  image?: File;
  signal?: AbortSignal;
}) {
  if (!input.image) {
    return (
      await ApiClient.post<{
        message: ShoppingChatMessage;
        expiresAt: string | null;
      }>(
        '/shopping-chat/messages',
        {
          text: input.text,
          clientMessageId: input.clientMessageId,
        },
        { signal: input.signal },
      )
    ).data;
  }

  const body = new FormData();
  body.set('text', input.text);
  body.set('clientMessageId', input.clientMessageId);
  body.set('image', input.image);

  return (
    await ApiClient.post<{
      message: ShoppingChatMessage;
      expiresAt: string | null;
    }>('/shopping-chat/messages', body, {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal: input.signal,
    })
  ).data;
}
