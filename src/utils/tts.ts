/**
 * Multi-locale Voice TTS controller:
 * 1. Sanitizes Markdown formatting (#, **, *, `, bullets, table pipes) so voices speak naturally in every language
 * 2. Primary: Browser Web Speech API (`speechSynthesis`) when matching locale voice exists
 * 3. Fallback: VisionLens backend `/api/v1/vision/tts` MP3 stream
 */

import { api, OutputLanguage } from '../api/client';

const LOCALE_MAP: Record<OutputLanguage, string[]> = {
  en: ['en-US', 'en-GB', 'en'],
  ur: ['ur-PK', 'ur-IN', 'ur'],
  ar: ['ar-SA', 'ar-EG', 'ar'],
  tr: ['tr-TR', 'tr'],
  zh: ['zh-CN', 'zh-TW', 'zh'],
};

let activeAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;

/**
 * Strip Markdown syntax (# headings, **bold**, *italic*, `code`, bullet symbols, table pipes)
 * while preserving natural punctuation and all 5 languages (EN, UR, AR, TR, ZH).
 */
export function cleanTextForSpeech(raw: string): string {
  if (!raw) return '';

  const normalizedLines = raw
    .replace(/\r\n/g, '\n')
    // Remove fenced code block markers like ```json or ```
    .replace(/```[a-zA-Z0-9_-]*/g, '')
    // Convert markdown images ![alt](url) -> alt and links [label](url) -> label
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .split('\n');

  const spokenParts: string[] = [];

  for (const rawLine of normalizedLines) {
    let line = rawLine.trim();
    if (!line) continue;

    // Skip horizontal rules and markdown table separator lines (| --- | --- |)
    if (/^[-_*=]{3,}$/.test(line) || /^\|?[\s:-]+\|[\s|:-]*$/.test(line)) {
      continue;
    }

    // Strip heading hashes (### Heading) & blockquotes (> quote)
    const isHeading = /^#{1,6}\s+/.test(line);
    line = line.replace(/^#{1,6}\s+/, '').replace(/^>+\s*/, '');

    // Strip bullet/numbered list symbols at start of line
    line = line.replace(/^[-*•+]+\s+/, '');

    // Convert table pipes into natural comma pauses
    if (line.includes('|')) {
      line = line
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean)
        .join(', ');
    }

    // Unwrap inline markdown formatting cleanly without losing inner text
    line = line
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/__([^_]+)__/g, '$1')
      .replace(/~~([^~]+)~~/g, '$1')
      .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?:;۔،؟。！？]|$)/g, '$1$2')
      .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?:;۔،؟。！？]|$)/g, '$1$2')
      // Remove any leftover stray markdown formatting tokens (#, *, `, ~)
      .replace(/[*#`~]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!line) continue;

    // Ensure headings & list lines pause cleanly before the next line
    const endsWithPunctuation = /[.!?:;۔،؟。！？]$/.test(line);
    if ((isHeading || normalizedLines.length > 1) && !endsWithPunctuation) {
      line = `${line}.`;
    }
    spokenParts.push(line);
  }

  return spokenParts.join(' ').replace(/\s+/g, ' ').trim();
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
}

function findBrowserVoice(lang: OutputLanguage): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const targets = LOCALE_MAP[lang] || ['en-US'];

  for (const prefix of targets) {
    const exact = voices.find((v) => v.lang.toLowerCase() === prefix.toLowerCase());
    if (exact) return exact;
    const partial = voices.find((v) =>
      v.lang.toLowerCase().startsWith(prefix.toLowerCase().split('-')[0])
    );
    if (partial) return partial;
  }
  return null;
}

export async function speakText(
  text: string,
  language: OutputLanguage,
  speakerEnabled = true
): Promise<void> {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned || !speakerEnabled) return;

  stopSpeaking();

  // Prefer native browser voice if an exact locale voice is installed
  const voice = findBrowserVoice(language);
  if (voice && typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      const utter = new SpeechSynthesisUtterance(cleaned);
      utter.voice = voice;
      utter.lang = voice.lang;
      utter.rate = 0.98;
      window.speechSynthesis.speak(utter);
      return;
    } catch {
      // Fall through to backend TTS
    }
  }

  // Server-side MP3 fallback (ideal for Urdu, Arabic, Turkish & Chinese)
  try {
    const mp3Blob = await api.synthesizeTts(cleaned.slice(0, 1500), language);
    const url = URL.createObjectURL(mp3Blob);
    activeObjectUrl = url;
    const audio = new Audio(url);
    activeAudio = audio;
    audio.onended = () => {
      if (activeObjectUrl === url) {
        URL.revokeObjectURL(url);
        activeObjectUrl = null;
      }
    };
    await audio.play();
  } catch {
    // Silent graceful fallback if audio autoplay blocked or offline
  }
}
