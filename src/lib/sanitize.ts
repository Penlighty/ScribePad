import DOMPurify from 'dompurify';

export function sanitizeScriptureHTML(dirty: string): string {
  if (!dirty) return '';
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: ['p', 'br', 'span', 'sup', 'em', 'strong', 'div', 'b', 'i'],
    ALLOWED_ATTR: ['class', 'style'],
  });
}

export function sanitizeNoteHTML(dirty: string): string {
  if (!dirty) return '';
  const cleaned = DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS: [
      'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'strike',
      'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'mark', 'hr', 'a',
    ],
    ALLOWED_ATTR: [
      'class', 'style', 'contenteditable', 'id', 'href', 'target', 'rel',
      'data-anchor-id', 'data-book-id', 'data-chapter', 'data-verses', 'data-version', 'data-ref',
      'data-link-type', 'data-note-id', 'data-section-id',
    ],
  });
  // Prevent pasted or WebView-generated inline font-size/font-family from making lines disproportionate
  return cleaned.replace(/style="([^"]*)"/gi, (_match, styles: string) => {
    const filtered = styles
      .split(';')
      .map((s) => s.trim())
      .filter((s) => {
        if (!s) return false;
        const prop = s.split(':')[0]?.trim().toLowerCase();
        return prop !== 'font-size' && prop !== 'font-family';
      })
      .join('; ');
    return filtered ? `style="${filtered}"` : '';
  });
}
