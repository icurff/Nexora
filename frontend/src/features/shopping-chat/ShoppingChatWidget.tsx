import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ImagePlus,
  LoaderCircle,
  MessageCircle,
  Plus,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { useAuth } from '../auth/hooks/useAuth';
import {
  IMAGE_ONLY_TEXT,
  deleteShoppingConversation,
  getShoppingConversation,
  sendShoppingMessage,
  type ShoppingChatMessage,
  type ShoppingProductCard,
} from './shopping-chat-api';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function ProductCard({ product }: { product: ShoppingProductCard }) {
  return (
    <article className="flex items-center gap-2.5 rounded-xl border border-line bg-white p-2">
      {product.imageUrl ? (
        <img
          src={product.imageUrl}
          alt={product.name}
          className="size-14 shrink-0 rounded-lg bg-paper object-cover"
          loading="lazy"
        />
      ) : (
        <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-paper text-[10px] text-ink-400">
          Không có ảnh
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-0.5">
        <h3 className="line-clamp-1 text-xs font-semibold text-ink-900">
          {product.name}
        </h3>
        {Object.keys(product.options).length > 0 && (
          <p className="truncate text-[11px] text-ink-500">
            {Object.entries(product.options)
              .map(([key, value]) => `${key}: ${value}`)
              .join(' · ')}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-primary-700">
            {product.priceVnd === null
              ? 'Liên hệ để biết giá'
              : `${new Intl.NumberFormat('vi-VN').format(BigInt(product.priceVnd))} ₫`}
          </p>
          <Link
            className="shrink-0 text-[11px] font-medium text-primary-700 hover:underline"
            to={`/products/${product.productId}`}
          >
            Xem sản phẩm
          </Link>
        </div>
      </div>
    </article>
  );
}

function MessageBubble({ message }: { message: ShoppingChatMessage }) {
  const isUser = message.role === 'user';
  const showThumbnail = Boolean(message.imagePreviewUrl);
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 ${
          isUser
            ? 'rounded-br-sm bg-primary-600 text-white'
            : 'rounded-bl-sm bg-paper text-ink-800'
        }`}
      >
        {showThumbnail && (
          <img
            src={message.imagePreviewUrl}
            alt="Ảnh đã gửi"
            className="mb-1.5 max-h-44 rounded-xl object-cover"
          />
        )}
        {!showThumbnail && message.hasImage && (
          <span className="mb-1 block text-xs opacity-80">Đã gửi ảnh</span>
        )}
        {message.text && message.text !== IMAGE_ONLY_TEXT && (
          <p className="whitespace-pre-wrap">{message.text}</p>
        )}
      </div>
    </div>
  );
}

export function ShoppingChatWidget() {
  const { status } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ShoppingChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [conversationReload, setConversationReload] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRequest, setPendingRequest] = useState<{
    clientMessageId: string;
    text: string;
    image?: File;
  } | null>(null);
  const requestSequence = useRef(0);
  const loadSequence = useRef(0);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const activeRequestController = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!imagePreview) return;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  useEffect(
    () => () => {
      requestSequence.current += 1;
      activeRequestController.current?.abort();
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
    },
    [],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  useEffect(() => {
    if (!isOpen || status !== 'authenticated' || isSending) return;
    const sequence = ++loadSequence.current;
    void Promise.resolve().then(async () => {
      if (loadSequence.current !== sequence) return;
      setIsLoading(true);
      setError(null);
      try {
        const conversation = await getShoppingConversation();
        if (loadSequence.current === sequence)
          setMessages((current) => {
            // The server stores only an image marker; keep session-only
            // previews for messages sent from this tab (ids match).
            const previews = new Map(
              current
                .filter((message) => message.imagePreviewUrl)
                .map((message) => [message.id, message.imagePreviewUrl as string]),
            );
            return conversation.messages.map((message) => ({
              ...message,
              imagePreviewUrl: previews.get(message.id),
            }));
          });
      } catch {
        if (loadSequence.current === sequence)
          setError('Không tải được cuộc trò chuyện. Vui lòng thử lại.');
      } finally {
        if (loadSequence.current === sequence) setIsLoading(false);
      }
    });
    const refreshWhenReturning = () => {
      if (document.visibilityState === 'visible' && !isSending)
        setConversationReload((current) => current + 1);
    };
    window.addEventListener('focus', refreshWhenReturning);
    return () => {
      window.removeEventListener('focus', refreshWhenReturning);
      loadSequence.current += 1;
    };
  }, [isOpen, isSending, status, conversationReload]);

  async function submitMessage(
    request: { clientMessageId: string; text: string; image?: File },
    addUserMessage: boolean,
  ) {
    const sequence = ++requestSequence.current;
    const controller = new AbortController();
    activeRequestController.current = controller;
    setIsSending(true);
    setError(null);
    setPendingRequest(request);
    if (addUserMessage) {
      const previewUrl = request.image
        ? URL.createObjectURL(request.image)
        : undefined;
      if (previewUrl) previewUrlsRef.current.add(previewUrl);
      setMessages((current) => [
        ...current,
        {
          id: request.clientMessageId,
          role: 'user',
          text: request.text,
          cards: [],
          hasImage: Boolean(request.image),
          imagePreviewUrl: previewUrl,
        },
      ]);
      setDraft('');
      setSelectedImage(null);
      setImagePreview(null);
    }
    try {
      const result = await sendShoppingMessage({
        ...request,
        signal: controller.signal,
      });
      if (requestSequence.current !== sequence) return;
      setMessages((current) => [
        ...current,
        { ...result.message, cards: result.message.cards ?? [] },
      ]);
      setPendingRequest(null);
    } catch {
      if (requestSequence.current === sequence)
        setError('Không gửi được tin nhắn. Bạn có thể thử lại.');
    } finally {
      if (requestSequence.current === sequence) {
        activeRequestController.current = null;
        setIsSending(false);
      }
    }
  }

  function sendDraft() {
    const text = draft.trim();
    if ((!text && !selectedImage) || isSending || isLoading) return;
    void submitMessage(
      {
        clientMessageId: crypto.randomUUID(),
        text,
        ...(selectedImage ? { image: selectedImage } : {}),
      },
      true,
    );
  }

  async function startNewChat() {
    activeRequestController.current?.abort();
    activeRequestController.current = null;
    requestSequence.current += 1;
    loadSequence.current += 1;
    setIsSending(false);
    setIsLoading(true);
    setError(null);
    try {
      await deleteShoppingConversation();
      for (const url of previewUrlsRef.current) URL.revokeObjectURL(url);
      previewUrlsRef.current.clear();
      setMessages([]);
      setPendingRequest(null);
      setSelectedImage(null);
      setImagePreview(null);
    } catch {
      setError('Không thể bắt đầu cuộc trò chuyện mới. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  }

  function chooseImage(file?: File) {
    if (!file) return;
    if (
      !ACCEPTED_IMAGE_TYPES.includes(file.type) ||
      file.size > MAX_IMAGE_SIZE
    ) {
      setError('Chọn ảnh JPEG, PNG hoặc WebP có dung lượng tối đa 5 MB.');
      return;
    }
    setError(null);
    setSelectedImage(file);
    setImagePreview(URL.createObjectURL(file));
  }

  return (
    <div className="fixed right-4 bottom-4 z-50 sm:right-6 sm:bottom-6">
      {isOpen && (
        <section
          aria-label="Trợ lý mua sắm Nexora"
          className="mb-3 flex h-[min(680px,calc(100dvh-6rem))] w-[min(400px,calc(100vw-2rem))] min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl"
        >
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-ink-900">
                Trợ lý mua sắm
              </h2>
              <p className="text-xs text-ink-500">
                Tư vấn theo nhu cầu của bạn
              </p>
            </div>
            <div className="flex items-center gap-1">
              {status === 'authenticated' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Chat mới"
                  title="Chat mới"
                  disabled={isLoading}
                  onClick={() => void startNewChat()}
                >
                  <Plus />
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Thu gọn chat"
                onClick={() => setIsOpen(false)}
              >
                <X />
              </Button>
            </div>
          </header>

          {status !== 'authenticated' ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-7 text-center">
              <MessageCircle className="size-9 text-primary-600" />
              <p className="text-sm text-ink-700">
                Đăng nhập để trò chuyện và lưu hội thoại của bạn.
              </p>
              <Link
                className="inline-flex h-9 items-center rounded-md bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700"
                to="/login"
                onClick={() => setIsOpen(false)}
              >
                Đăng nhập
              </Link>
            </div>
          ) : (
            <>
              <div
                className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-4"
                aria-live="polite"
                aria-busy={isLoading || isSending}
              >
                {isLoading && messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-ink-500">
                    <LoaderCircle className="mr-2 size-4 animate-spin" />
                    Đang tải cuộc trò chuyện…
                  </div>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 px-5 text-center">
                    <MessageCircle className="size-8 text-primary-600" />
                    <p className="text-sm font-medium text-ink-800">
                      Bạn đang tìm sản phẩm nào?
                    </p>
                    <p className="text-xs text-ink-500">
                      Cho mình biết nhu cầu, ngân sách hoặc gửi ảnh để bắt đầu.
                    </p>
                  </div>
                ) : (
                  messages.map((message) => (
                    <div key={message.id} className="space-y-2">
                      <MessageBubble message={message} />
                      {message.role === 'assistant' &&
                        message.cards.length > 0 && (
                          <div className="flex flex-col gap-1.5">
                            {message.cards.map((product) => (
                              <ProductCard
                                key={`${message.id}-${product.sourceId}`}
                                product={product}
                              />
                            ))}
                          </div>
                        )}
                    </div>
                  ))
                )}
                {isSending && (
                  <div className="flex items-center gap-2 text-xs text-ink-500">
                    <LoaderCircle className="size-4 animate-spin" />
                    Đang tìm sản phẩm phù hợp…
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="border-t border-line p-3">
                {imagePreview && (
                  <div className="mb-2 flex items-center gap-2 rounded-lg bg-paper p-2">
                    <img
                      src={imagePreview}
                      alt="Ảnh đang chọn"
                      className="size-12 rounded-md object-cover"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs text-ink-600">
                      {selectedImage?.name}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Bỏ ảnh"
                      onClick={() => {
                        setSelectedImage(null);
                        setImagePreview(null);
                      }}
                    >
                      <X />
                    </Button>
                  </div>
                )}
                {error && (
                  <div className="mb-2 flex items-center justify-between gap-2 text-xs text-danger-600">
                    <span role="alert">{error}</span>
                    {pendingRequest ? (
                      <button
                        type="button"
                        className="shrink-0 font-semibold underline"
                        onClick={() =>
                          void submitMessage(pendingRequest, false)
                        }
                      >
                        Thử lại
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="shrink-0 font-semibold underline"
                        onClick={() =>
                          setConversationReload((current) => current + 1)
                        }
                      >
                        Tải lại
                      </button>
                    )}
                  </div>
                )}
                <div className="flex items-end gap-2 rounded-xl border border-line-strong bg-white p-2 focus-within:border-primary-500">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    aria-label="Chọn ảnh sản phẩm"
                    onChange={(event) => {
                      chooseImage(event.currentTarget.files?.[0]);
                      event.currentTarget.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Gửi ảnh sản phẩm"
                    disabled={isSending || isLoading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus />
                  </Button>
                  <textarea
                    value={draft}
                    maxLength={MAX_MESSAGE_LENGTH}
                    rows={1}
                    placeholder="Mô tả sản phẩm bạn cần…"
                    aria-label="Tin nhắn"
                    className="max-h-24 min-h-9 flex-1 resize-y border-0 bg-transparent py-2 text-sm outline-none placeholder:text-ink-400"
                    onChange={(event) => setDraft(event.currentTarget.value)}
                    onPaste={(event) => {
                      const file = Array.from(
                        event.clipboardData?.files ?? [],
                      ).find((item) => item.type.startsWith('image/'));
                      if (file) {
                        event.preventDefault();
                        chooseImage(file);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === 'Enter' &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        sendDraft();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    variant="default"
                    size="icon-sm"
                    aria-label="Gửi tin nhắn"
                    disabled={
                      (!draft.trim() && !selectedImage) ||
                      isSending ||
                      isLoading
                    }
                    onClick={sendDraft}
                  >
                    <ArrowUp />
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>
      )}
      <Button
        type="button"
        aria-label={isOpen ? 'Thu gọn trợ lý mua sắm' : 'Mở trợ lý mua sắm'}
        className="ml-auto flex size-14 rounded-full shadow-lg"
        onClick={() => setIsOpen((current) => !current)}
      >
        {isOpen ? (
          <X className="size-5" />
        ) : (
          <MessageCircle className="size-5" />
        )}
      </Button>
    </div>
  );
}
