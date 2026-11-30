// Cleaning for text that came from outside (a deck, a phone). Pure module.
// Control characters and bidirectional overrides can hide or reorder text,
// so they become spaces. Whitespace is collapsed and the length is bounded.
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();
  // Cut by code points so emoji are not split in half.
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max - 1).join('').trimEnd() + '…' : text;
}
