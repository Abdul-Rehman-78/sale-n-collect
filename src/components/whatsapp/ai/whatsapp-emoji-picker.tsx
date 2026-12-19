"use client";

import { memo, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { cn } from "@/lib/utils";
import type { TestChatSuggestion } from "@/lib/whatsapp/ai/test-chat-suggestions";

const EMOJI_GROUPS: Array<{
  labelKey: "ai.testChat.emojiGroupReactions" | "ai.testChat.emojiGroupBusiness";
  emojis: readonly string[];
}> = [
  {
    labelKey: "ai.testChat.emojiGroupReactions",
    emojis: [
      "😀", "😃", "😄", "😁", "😂", "😅", "😊", "🙂",
      "😉", "😍", "🥰", "😘", "🤔", "😐", "😮", "😢",
      "😭", "😡", "👍", "👎", "👌", "🙏", "👏", "🤝",
      "❤️", "💔", "🔥", "✨", "💯", "✅", "❌", "🎉",
    ],
  },
  {
    labelKey: "ai.testChat.emojiGroupBusiness",
    emojis: [
      "👋", "🤲", "💐", "🕌", "💼", "🧾", "📄", "📑",
      "💰", "💵", "🏦", "💳", "📱", "📞", "✉️", "📍",
      "⏰", "📅", "📦", "🚚", "❓", "❗", "⭐", "🟢",
    ],
  },
];

export const WhatsAppEmojiPicker = memo(function WhatsAppEmojiPicker({
  suggestions,
  disabled,
  onSelectEmoji,
  onSelectPrompt,
  onClose,
}: {
  suggestions: TestChatSuggestion[];
  disabled?: boolean;
  onSelectEmoji: (emoji: string) => void;
  onSelectPrompt: (message: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState<"emojis" | "prompts">("emojis");

  return (
    <div
      role="region"
      aria-label={t("ai.testChat.emojiPicker")}
      className="mb-1.5 overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_10px_28px_rgba(11,20,26,0.16)] dark:border-white/10 dark:bg-[#1F2C34]"
    >
      {/* Tab bar */}
      <div className="flex items-center gap-1 border-b border-[#E9EDEF] px-2.5 py-1.5 dark:border-white/10">
        <div role="tablist" className="flex flex-1 items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "emojis"}
            onClick={() => setTab("emojis")}
            className={cn(
              "rounded-full px-3 py-1 text-xs font-semibold transition",
              tab === "emojis"
                ? "bg-[#E7FCE3] text-[#005C4B] dark:bg-[#005C4B] dark:text-emerald-100"
                : "text-[#54656F] hover:bg-black/5 dark:text-[#8696A0] dark:hover:bg-white/10",
            )}
          >
            {t("ai.testChat.emojisTab")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "prompts"}
            onClick={() => setTab("prompts")}
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition",
              tab === "prompts"
                ? "bg-[#E7FCE3] text-[#005C4B] dark:bg-[#005C4B] dark:text-emerald-100"
                : "text-[#54656F] hover:bg-black/5 dark:text-[#8696A0] dark:hover:bg-white/10",
            )}
          >
            <Sparkles className="size-3" aria-hidden="true" />
            <span>{t("ai.testChat.promptsTab")}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("ai.close")}
          className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[#54656F] hover:bg-black/5 dark:text-[#8696A0] dark:hover:bg-white/10"
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>

      {/* Panel body */}
      {tab === "emojis" ? (
        <div className="wa-chat-scroll max-h-52 overflow-y-auto px-2.5 py-2 space-y-2.5">
          {EMOJI_GROUPS.map((group) => (
            <div key={group.labelKey}>
              <p className="mb-1 px-1 text-[11px] font-semibold text-[#667781] dark:text-[#8696A0]">
                {t(group.labelKey)}
              </p>
              <div className="grid grid-cols-8 gap-0.5">
                {group.emojis.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    disabled={disabled}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => onSelectEmoji(emoji)}
                    aria-label={emoji}
                    className="grid size-8 place-items-center rounded-lg text-[19px] leading-none transition hover:bg-black/6 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884] disabled:opacity-45 dark:hover:bg-white/10"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="wa-chat-scroll max-h-52 overflow-y-auto p-1.5 space-y-1">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPrompt(suggestion.message)}
              className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-start text-xs font-medium text-[#111B21] transition hover:bg-[#F0F2F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00A884] disabled:opacity-45 dark:text-[#E9EDEF] dark:hover:bg-white/10"
            >
              <span className="truncate">{suggestion.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
