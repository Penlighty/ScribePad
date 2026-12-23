import DOMPurify from 'dompurify';

export function sanitizeScriptureHTML(dirty: string): string {
  if (!dirty) return '';
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ['p', 'br', 'span', 'sup', 'em', 'strong', 'div', 'b', 'i'],
    ALLOWED_ATTR: ['class', 'style'],
  });
}
