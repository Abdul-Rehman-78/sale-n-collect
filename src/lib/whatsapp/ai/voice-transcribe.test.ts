import { afterEach, describe, expect, it, vi } from "vitest";
import type { LlmRuntimeProviderEntry } from "@/lib/llm/config/llm-provider-fields";

const mockResolveProviders = vi.hoisted(() => vi.fn<() => Promise<LlmRuntimeProviderEntry[]>>(async () => []));

vi.mock("@/lib/llm/config/resolve-purchase-import-chain", () => ({
  resolveLlmRuntimeProviders: mockResolveProviders,
}));

import {
  cleanWhisperTranscript,
  normalizePakistaniVoiceTerms,
  normalizeSpokenAmountsToDigits,
  normalizeUrduVoiceTranscript,
  parseEnglishVoiceTranslation,
  resolveVoiceReplyLanguage,
  transcribeWhatsAppVoice,
  voiceNeedsUrduRetry,
  VOICE_MAX_BYTES,
  VOICE_MIN_BYTES,
} from "./voice-transcribe";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  mockResolveProviders.mockReset();
});

describe("voice-transcribe", () => {
  it("strips known Whisper silence hallucinations", () => {
    expect(cleanWhisperTranscript("Thank you for watching.")).toBe("");
    expect(cleanWhisperTranscript("   ...")).toBe("");
    expect(cleanWhisperTranscript("  Salam, meri invoice ka balance kitna hai?  ")).toBe(
      "Salam, meri invoice ka balance kitna hai?",
    );
  });

  it("prefers Roman Urdu ('ur') whenever an Urdu/Hindi/Punjabi voice message is detected", () => {
    expect(resolveVoiceReplyLanguage("میرا انوائس کب ملے گا؟", "ur")).toBe("ur");
    expect(resolveVoiceReplyLanguage("Mera invoice kab milega?", "urdu")).toBe("ur");
    expect(resolveVoiceReplyLanguage("السلام علیکم پیمنٹ بھیج دی ہے", null)).toBe("ur");
    expect(resolveVoiceReplyLanguage("Aap ka bank account number bhej dein", "hi")).toBe("ur");
    expect(resolveVoiceReplyLanguage("Please share my updated invoice PDF.", "en")).toBe("en");
  });

  it("rejects clips below minimum or above maximum size without invoking providers", async () => {
    const small = await transcribeWhatsAppVoice({
      tenantId: "tenant-1",
      bytes: Buffer.alloc(VOICE_MIN_BYTES - 10),
      mime: "audio/ogg",
    });
    expect(small.ok).toBe(false);
    if (!small.ok) expect(small.reason).toBe("too_small");

    const large = await transcribeWhatsAppVoice({
      tenantId: "tenant-1",
      bytes: Buffer.alloc(VOICE_MAX_BYTES + 1),
      mime: "audio/ogg",
    });
    expect(large.ok).toBe(false);
    if (!large.ok) expect(large.reason).toBe("too_large");
    expect(mockResolveProviders).not.toHaveBeenCalled();
  });

  it("fails over cleanly from Groq to OpenAI and preserves Roman Urdu language preference", async () => {
    const groqEntry: LlmRuntimeProviderEntry = {
      provider: "groq",
      model: "whisper-large-v3-turbo",
      credentials: { provider: "groq", apiKey: "gsk_test" },
      credentialsList: [{ provider: "groq", apiKey: "gsk_test" }],
    };
    const openaiEntry: LlmRuntimeProviderEntry = {
      provider: "openai",
      model: "gpt-4o-mini-transcribe",
      credentials: { provider: "openai", apiKey: "sk_test" },
      credentialsList: [{ provider: "openai", apiKey: "sk_test" }],
    };
    mockResolveProviders.mockResolvedValue([groqEntry, openaiEntry]);

    const calls: string[] = [];
    const seenForms: FormData[] = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      calls.push(url);
      if (init?.body instanceof FormData) seenForms.push(init.body);
      if (url.includes("groq.com")) {
        return new Response("rate limited", { status: 429 });
      }
      return new Response(
        JSON.stringify({ text: "السلام علیکم، میرا بقایا کتنا ہے؟", language: "urdu" }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const result = await transcribeWhatsAppVoice({
      tenantId: "tenant-1",
      bytes: Buffer.alloc(4096, 1),
      mime: "audio/ogg; codecs=opus",
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.provider).toBe("openai");
      expect(result.preferredReplyLanguage).toBe("ur");
      expect(result.transcript).toContain("بقایا");
      expect(result.providerAttempts).toHaveLength(2);
      expect(result.providerAttempts[0]?.outcome).toBe("failed");
      expect(result.providerAttempts[1]?.outcome).toBe("success");
    }
    expect(calls).toHaveLength(2);
    // Regression guard: never pass an English-only Whisper `prompt` (it forces phonetic English hallucinations on Urdu audio)
    expect(seenForms.every((form) => form.get("prompt") === null && form.get("temperature") === "0")).toBe(true);
  });

  it("translates Urdu-script Whisper output to English while keeping rawTranscript and Roman Urdu reply preference", async () => {
    const urduText = "اسلام صاحب میں نے میسیج بہت لیٹ پڑھا ہے میں انشاءاللہ صبح دس ہزار روپے بھجوا دوں گا ساری فار لیٹ";
    // Rejects invalid/Urdu-leaking/truncated responses safely
    expect(parseEnglishVoiceTranslation('{"english": "اسلام صاحب"}', urduText)).toBeNull();
    expect(parseEnglishVoiceTranslation('{"english": "ok"}', urduText)).toBeNull();
    expect(
      parseEnglishVoiceTranslation(
        '{"english": "Aslam sahab, I read the message very late. InshaAllah I will send you the 10,000 rupees tomorrow morning. Sorry for being late."}',
        urduText,
      ),
    ).toBe("Aslam sahab, I read the message very late. InshaAllah I will send you the 10,000 rupees tomorrow morning. Sorry for being late.");

    const sttEntry: LlmRuntimeProviderEntry = {
      provider: "groq",
      model: "whisper-large-v3-turbo",
      credentials: { provider: "groq", apiKey: "gsk_test" },
      credentialsList: [{ provider: "groq", apiKey: "gsk_test" }],
    };
    const chatEntry: LlmRuntimeProviderEntry = {
      provider: "groq",
      model: "openai/gpt-oss-20b",
      credentials: { provider: "groq", apiKey: "gsk_test" },
      credentialsList: [{ provider: "groq", apiKey: "gsk_test" }],
    };

    globalThis.fetch = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes("/audio/transcriptions")) {
        return new Response(JSON.stringify({ text: urduText, language: "Urdu" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  english:
                    "Aslam sahab, I read the message very late. InshaAllah I will send you the 10,000 rupees tomorrow morning. Sorry for being late.",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const result = await transcribeWhatsAppVoice({
      tenantId: "tenant-1",
      bytes: Buffer.alloc(4096, 1),
      mime: "audio/ogg",
      providers: [sttEntry],
      translationProviders: [chatEntry],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.transcript).toBe(
        "Aslam sahab, I read the message very late. InshaAllah I will send you the 10,000 rupees tomorrow morning. Sorry for being late.",
      );
      expect(result.rawTranscript).toBe(urduText);
      expect(result.preferredReplyLanguage).toBe("ur");
    }
  });

  it("flags Hindi/Devanagari guesses for an Urdu retry but leaves Urdu and English alone", () => {
    expect(voiceNeedsUrduRetry("यह स्लाम अलेक्तों सर्व", "hi")).toBe(true);
    expect(voiceNeedsUrduRetry("यह स्लाम अलेक्तों सर्व", null)).toBe(true);
    expect(voiceNeedsUrduRetry("anything", "Hindi")).toBe(true);
    expect(voiceNeedsUrduRetry("anything", "punjabi")).toBe(true);
    expect(voiceNeedsUrduRetry("السلام علیکم", "urdu")).toBe(false);
    expect(voiceNeedsUrduRetry("Please send the invoice", "english")).toBe(false);
    expect(voiceNeedsUrduRetry("Please send the invoice", "en")).toBe(false);
  });

  it("re-runs a Hindi-detected clip with language forced to Urdu and translates it to English", async () => {
    const hindiGuess = "यह स्लाम अलेक्तों सर्व जो फाइल किया";
    const urdu = "السلام علیکم جو فائل کیا وہ بھی بھیجتے ہیں";
    const sttEntry: LlmRuntimeProviderEntry = {
      provider: "groq",
      model: "whisper-large-v3-turbo",
      credentials: { provider: "groq", apiKey: "gsk_test" },
      credentialsList: [{ provider: "groq", apiKey: "gsk_test" }],
    };
    const chatEntry: LlmRuntimeProviderEntry = {
      provider: "groq",
      model: "openai/gpt-oss-20b",
      credentials: { provider: "groq", apiKey: "gsk_test" },
      credentialsList: [{ provider: "groq", apiKey: "gsk_test" }],
    };
    const languagesSent: Array<string | null> = [];
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = String(input);
      if (url.includes("/audio/transcriptions")) {
        const lang = init?.body instanceof FormData ? (init.body.get("language") as string | null) : null;
        languagesSent.push(lang);
        return new Response(
          JSON.stringify(lang === "ur" ? { text: urdu, language: "urdu" } : { text: hindiGuess, language: "hindi" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: JSON.stringify({ english: "Peace be upon you, I am also sending the file I filed." }) } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }) as typeof fetch;

    const result = await transcribeWhatsAppVoice({
      tenantId: "tenant-1",
      bytes: Buffer.alloc(4096, 1),
      mime: "audio/ogg",
      providers: [sttEntry],
      translationProviders: [chatEntry],
    });

    expect(languagesSent).toEqual([null, "ur"]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.rawTranscript).toBe(urdu);
      expect(result.transcript).toBe("Peace be upon you, I am also sending the file I filed.");
      expect(result.rawTranscript).not.toMatch(/[ऀ-ॿ]/);
      expect(result.preferredReplyLanguage).toBe("ur");
    }
  });

  it("does not force Urdu on English voice notes", async () => {
    const sttEntry: LlmRuntimeProviderEntry = {
      provider: "groq",
      model: "whisper-large-v3-turbo",
      credentials: { provider: "groq", apiKey: "gsk_test" },
      credentialsList: [{ provider: "groq", apiKey: "gsk_test" }],
    };
    const languagesSent: Array<string | null> = [];
    globalThis.fetch = vi.fn(async (_input, init) => {
      languagesSent.push(init?.body instanceof FormData ? (init.body.get("language") as string | null) : null);
      return new Response(JSON.stringify({ text: "Please share my invoice PDF.", language: "english" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const result = await transcribeWhatsAppVoice({
      tenantId: "tenant-1",
      bytes: Buffer.alloc(4096, 1),
      mime: "audio/ogg",
      providers: [sttEntry],
    });
    expect(languagesSent).toEqual([null]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.transcript).toBe("Please share my invoice PDF.");
  });

  it("converts spelled-out monetary amounts into comma-formatted digits without touching non-amount words", () => {
    expect(
      normalizeSpokenAmountsToDigits("Insha'Allah, I will send you this ten thousand rupees tomorrow."),
    ).toBe("Insha'Allah, I will send you this 10,000 rupees tomorrow.");
    expect(
      normalizeSpokenAmountsToDigits("I transferred two lakh fifty thousand rupees via Meezan Bank."),
    ).toBe("I transferred 250,000 rupees via Meezan Bank.");
    expect(
      normalizeSpokenAmountsToDigits("Remaining balance is PKR twenty-five thousand five hundred."),
    ).toBe("Remaining balance is PKR 25,500.");
    expect(
      normalizeSpokenAmountsToDigits("Give me one minute, I have two invoices pending."),
    ).toBe("Give me one minute, I have two invoices pending.");
  });

  it("normalizes Whisper Urdu and English phonetic mishearings of EasyPaisa, JazzCash, and Pakistani bank terms", () => {
    const rawUrduFromWhisper =
      "میں نے بینک اکاؤنٹ میں ٹرس فنڈ ہی کرنے پرسے میں نے اس میں کرنے ہے جانس کیش کے ایزی پیس انکے پاس وہ ہے تو میں نے جو شریع کرنے";
    const cleanedUrdu = normalizeUrduVoiceTranscript(rawUrduFromWhisper);
    expect(cleanedUrdu).toContain("ٹرانسفر نہیں کرنے پیسے");
    expect(cleanedUrdu).toContain("جاز کیش یا ایزی پیسہ");
    expect(cleanedUrdu).toContain("شیئر کرنے");
    expect(cleanedUrdu).not.toContain("ٹرس فنڈ");
    expect(cleanedUrdu).not.toContain("جانس کیش");

    expect(
      normalizeUrduVoiceTranscript(
        "مجھے اپنا جائز کشک آکاونٹ بھیجو میں نے آپ کو پیمنٹ کرنی اور مجھے بتاؤ کتنی پیمنٹ کرنی ہے",
      ),
    ).toBe("مجھے اپنا جاز کیش اکاؤنٹ بھیجو میں نے آپ کو پیمنٹ کرنی اور مجھے بتاؤ کتنی پیمنٹ کرنی ہے");

    expect(
      normalizePakistaniVoiceTerms("Okay, I would like to send the cash in the EasyPayse account or JazzCash."),
    ).toBe("Okay, I would like to send the cash in the EasyPaisa account or JazzCash.");

    expect(
      normalizePakistaniVoiceTerms("Give me the account number for the ShareEasy money so I can transfer it."),
    ).toBe("Give me the account number for EasyPaisa so I can transfer it.");

    expect(
      normalizePakistaniVoiceTerms("Please settle your bank account so that I can clear the remaining pending balance."),
    ).toBe("Please send your bank account so that I can clear the remaining pending balance.");

    // Repairs truncated translation when model trails off with "..." and drops JazzCash/EasyPaisa present in Urdu
    const repaired = parseEnglishVoiceTranslation(
      JSON.stringify({ english: "I have to do a trust fund in the bank account, ..." }),
      rawUrduFromWhisper,
    );
    expect(repaired).not.toBeNull();
    expect(repaired).not.toContain("trust fund");
    expect(repaired).toContain("do not want to transfer");
    expect(repaired).toContain("JazzCash");
    expect(repaired).toContain("EasyPaisa");
  });
});
