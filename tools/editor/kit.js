// The writing surface shared by the editor (/admin) and by readers suggesting changes (/draft)
import { Extension, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Document from '@tiptap/extension-document';
import Typography from '@tiptap/extension-typography';
import { Placeholder } from '@tiptap/extensions';
import { cleanPaste } from './format.js';

// a figure drawn in /index.html, shown here as a card that can be moved or deleted
const Figure = Node.create({ name: 'figure', group: 'block', atom: true, draggable: true, addAttributes: () => ({ name: { default: '', parseHTML: el => el.getAttribute('data-fig'), renderHTML: a => ({ 'data-fig': a.name }) } }), parseHTML: () => [{ tag: 'div[data-fig]' }], renderHTML: ({ node, HTMLAttributes }) => ['div', { ...HTMLAttributes, class: 'figcard' }, 'Figure: ' + node.attrs.name + '. See it in Preview.'] });
const Next = Extension.create({ name: 'next', addOptions: () => ({ go: null }), addKeyboardShortcuts() { return { Enter: () => { this.options.go(); return true; } }; } });
const quotes = Typography.configure(Object.fromEntries(['emDash', 'ellipsis', 'leftArrow', 'rightArrow', 'copyright', 'trademark', 'servicemark', 'registeredTrademark', 'oneHalf', 'plusMinus', 'notEqual', 'laquo', 'raquo', 'multiplication', 'superscriptTwo', 'superscriptThree', 'oneQuarter', 'threeQuarters'].map(k => [k, false])));
const linkOpt = { openOnClick: false, autolink: false, linkOnPaste: true, protocols: ['mailto'], HTMLAttributes: { target: null, rel: null } };
const off = { strike: false, code: false, codeBlock: false, horizontalRule: false, hardBreak: false, underline: false };
export const kit = (oneLine, hint, go) => oneLine
  ? [Document.extend({ content: 'paragraph' }), StarterKit.configure({ ...off, document: false, heading: false, blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, trailingNode: false, dropcursor: false, link: linkOpt }), quotes, Placeholder.configure({ placeholder: hint }), Next.configure({ go })]
  : [StarterKit.configure({ ...off, heading: { levels: [2] }, link: linkOpt }).extend({
      addExtensions() { return this.parent().map(x => x.name === 'heading' ? x.extend({ marks: 'italic link' }) : x.name === 'listItem' ? x.extend({ content: 'paragraph' }) : x.name === 'blockquote' ? x.extend({ content: 'paragraph+' }) : x); }
    }), Figure, quotes, Placeholder.configure({ placeholder: hint })];
export const kitProps = (label, oneLine) => ({
  attributes: { 'aria-label': label, role: 'textbox', 'aria-multiline': String(!oneLine), spellcheck: 'true', lang: 'en-AU' },
  transformPastedHTML: h => cleanPaste(h, oneLine), transformPastedText: t => oneLine ? t.replace(/\s+/g, ' ') : t
});
