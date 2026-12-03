/**
 * RichTextContent
 * ---------------
 * Safely renders stored HTML content produced by the RichTextEditor.
 * Falls back gracefully for older plain-text posts (no HTML tags).
 *
 * Security: post content is user-written and can also be written straight to
 * the database, so it is sanitized here with DOMPurify before rendering. Only
 * the formatting tags the editor produces, plus links, survive; scripts, event
 * handlers, iframes, styles and javascript: URLs are removed. Links always
 * open in a new tab with rel="noopener noreferrer".
 */
import { useMemo } from 'react';
import DOMPurify from 'dompurify';
import './rich-text-editor.css';

const ALLOWED_TAGS = ['p', 'br', 'h1', 'h2', 'h3', 'strong', 'b', 'em', 'i', 'u', 's', 'ul', 'ol', 'li', 'blockquote', 'hr', 'code', 'pre', 'a', 'span'];
const ALLOWED_ATTR = ['href', 'target', 'rel'];

let linkHookAdded = false;
export function sanitizePostHtml(html: string): string {
    if (!linkHookAdded) {
        DOMPurify.addHook('afterSanitizeAttributes', node => {
            if (node.tagName === 'A') {
                const href = node.getAttribute('href') || '';
                if (!/^(https?:|mailto:)/i.test(href)) node.removeAttribute('href');
                node.setAttribute('target', '_blank');
                node.setAttribute('rel', 'noopener noreferrer');
            }
        });
        linkHookAdded = true;
    }
    return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR });
}

/** Escape a legacy plain-text post so a stray < or & is shown, not parsed. */
function escapeText(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

interface RichTextContentProps {
    html: string;
    className?: string;
    /** If true, shows a short excerpt (no block elements, truncated). */
    preview?: boolean;
    /** Number of chars for the preview snippet. Default: 120 */
    previewLength?: number;
}

/** Strip HTML tags to get plain text — used for preview mode */
function htmlToPlainText(html: string): string {
    return html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Detect whether the stored string is rich HTML or legacy plain text.
 * Plain-text posts never have angle brackets.
 */
function isHtml(s: string) {
    return /<[a-z][\s\S]*>/i.test(s);
}

export function RichTextContent({
    html,
    className = '',
    preview = false,
    previewLength = 120,
}: RichTextContentProps) {
    const content = useMemo(() => {
        if (!html) return '';
        if (!isHtml(html)) {
            // Legacy plain-text post — escape, then wrap in a paragraph
            return `<p>${escapeText(html).replace(/\n/g, '<br/>')}</p>`;
        }
        return sanitizePostHtml(html);
    }, [html]);

    if (preview) {
        // Rendered as React text (never as HTML), so the raw string is safe here.
        const plain = isHtml(html) ? htmlToPlainText(html) : html.replace(/\s+/g, ' ').trim();
        const excerpt = plain.length > previewLength
            ? plain.slice(0, previewLength) + '…'
            : plain;
        return (
            <p className={`text-sm text-muted-foreground leading-snug ${className}`}>
                {excerpt}
            </p>
        );
    }

    return (
        <div
            className={`rte-content ${className}`}
            // eslint-disable-next-line react/no-danger
            dangerouslySetInnerHTML={{ __html: content }}
        />
    );
}
