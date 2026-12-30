export const HF_MODEL_BASE =
  "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models";

export type LanguagePack = {
  code: string;
  label: string;
  model: string;
  local?: boolean;
};

// Every model filename matches TelegramMessenger/TinyASR/tree/main/models on Hugging Face.
export const LANGUAGES: LanguagePack[] = [
  { code: "en", label: "English", model: "en-ru-uk.tzf.gz", local: true },
  { code: "es", label: "Spanish", model: "en-es-it-pt.tzf.gz" },
  { code: "fr", label: "French", model: "fr-de.tzf.gz" },
  { code: "de", label: "German", model: "fr-de.tzf.gz" },
  { code: "it", label: "Italian", model: "en-es-it-pt.tzf.gz" },
  { code: "pt", label: "Portuguese", model: "en-es-it-pt.tzf.gz" },
  { code: "hi", label: "Hindi", model: "hi-mr-ur.tzf.gz" },
  { code: "ru", label: "Russian", model: "en-ru-uk.tzf.gz", local: true },
  { code: "uk", label: "Ukrainian", model: "en-ru-uk.tzf.gz", local: true },
  { code: "ja", label: "Japanese", model: "ja.tzf.gz" },
  { code: "ko", label: "Korean", model: "ko.tzf.gz" },
  { code: "zh", label: "Chinese", model: "zh.tzf.gz" },
  { code: "ar", label: "Arabic", model: "ar.tzf.gz" },
  { code: "vi", label: "Vietnamese", model: "vi.tzf.gz" },
  { code: "tr", label: "Turkish", model: "tr-az.tzf.gz" },
  { code: "pl", label: "Polish", model: "pl-cs-sk.tzf.gz" },
  { code: "nl", label: "Dutch", model: "nl-sv-no-da-is-af.tzf.gz" },
  { code: "sv", label: "Swedish", model: "nl-sv-no-da-is-af.tzf.gz" },
  { code: "id", label: "Indonesian", model: "id-ms.tzf.gz" },
  { code: "he", label: "Hebrew", model: "he.tzf.gz" },
  { code: "el", label: "Greek", model: "el.tzf.gz" },
  { code: "bn", label: "Bengali", model: "bn.tzf.gz" },
  { code: "fa", label: "Persian", model: "fa.tzf.gz" },
  { code: "mr", label: "Marathi", model: "hi-mr-ur.tzf.gz" },
  { code: "ur", label: "Urdu", model: "hi-mr-ur.tzf.gz" },
];

export function getLanguage(code: string | undefined): LanguagePack {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

const REMOTE_ALL =
  typeof import.meta !== "undefined" &&
  (import.meta as { env?: Record<string, string> }).env?.VITE_REMOTE_MODELS === "1";

export function modelUrl(pack: LanguagePack): string {
  return pack.local && !REMOTE_ALL
    ? `/models/${pack.model}`
    : `${HF_MODEL_BASE}/${pack.model}`;
}
