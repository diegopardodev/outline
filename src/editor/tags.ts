import { syntaxTree } from "@codemirror/language";
import { Annotation, EditorState, StateField, type Transaction, type TransactionSpec } from "@codemirror/state";

type SyntaxNode = ReturnType<ReturnType<typeof syntaxTree>["resolveInner"]>;
// Auto rename tag: editing the name of an HTML/JSX opening tag renames its closing tag (and vice versa)
// in the same transaction, so a single undo reverts both.

const openTags = new Set(["OpenTag", "JSXOpenTag", "JSXFragmentTag"]);
const closeTags = new Set(["CloseTag", "JSXCloseTag"]);
const elements = new Set(["Element", "JSXElement"]);
const nameNodes = new Set(["TagName", "JSXIdentifier", "JSXBuiltin", "JSXMemberExpression", "JSXNamespacedName"]);
const startTokens = new Set(["StartTag", "StartCloseTag", "JSXStartTag", "JSXStartCloseTag"]);
const validName = /^[A-Za-z0-9_$.:-]*$/;

// Once both names are deleted, neither tag parses as one anymore, so remember where the two
// empty names are until the next keystroke types into one of them.
type Pending = { a: number; b: number };
const mirrored = Annotation.define<Pending | null>();

const pendingField = StateField.define<Pending | null>({
  create: () => null,
  update(value, tr) {
    const set = tr.annotation(mirrored);
    if (set !== undefined) {
      if (!set) return null;
      return { a: tr.changes.mapPos(set.a, -1), b: tr.changes.mapPos(set.b, -1) };
    }
    return tr.docChanged ? null : value;
  },
});

function nameRange(tag: SyntaxNode) {
  const start = tag.firstChild;
  if (!start || !startTokens.has(start.name)) return null;
  const next = start.nextSibling;
  // Take the outermost name node (JSXBuiltin wraps JSXIdentifier, JSXMemberExpression wraps parts).
  if (next && nameNodes.has(next.name)) return { from: next.from, to: next.to };
  return { from: start.to, to: start.to };
}

function tagAround(state: EditorState, from: number, to: number) {
  const tree = syntaxTree(state);
  for (const side of [-1, 1] as const) {
    for (let node: SyntaxNode | null = tree.resolveInner(from, side); node; node = node.parent) {
      if (!openTags.has(node.name) && !closeTags.has(node.name)) continue;
      const range = nameRange(node);
      if (range && from >= range.from && to <= range.to) return { tag: node, range };
      break;
    }
  }
  return null;
}

function partnerOf(tag: SyntaxNode) {
  const element = tag.parent;
  if (!element || !elements.has(element.name)) return null;
  const other = openTags.has(tag.name) ? element.lastChild : element.firstChild;
  if (!other || other.from === tag.from) return null;
  if (openTags.has(tag.name) ? !closeTags.has(other.name) : !openTags.has(other.name)) return null;
  return other;
}

function mirror(tr: Transaction): TransactionSpec | null {
  if (!tr.docChanged || tr.annotation(mirrored) !== undefined) return null;
  if (!tr.isUserEvent("input") && !tr.isUserEvent("delete")) return null;
  if (tr.startState.selection.ranges.length > 1) return null;
  let change: { fromA: number; toA: number; text: string } | null = null;
  let count = 0;
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    count++;
    change = { fromA, toA, text: inserted.toString() };
  });
  if (count !== 1 || !change) return null;
  const { fromA, toA, text } = change as { fromA: number; toA: number; text: string };
  if (!validName.test(text)) return null;
  const state = tr.startState;

  const pending = state.field(pendingField, false);
  if (pending && fromA === toA && text && (fromA === pending.a || fromA === pending.b)) {
    const at = fromA === pending.a ? pending.b : pending.a;
    return { changes: { from: at, insert: text }, annotations: mirrored.of(null) };
  }

  const found = tagAround(state, fromA, toA);
  if (!found) return null;
  const partner = partnerOf(found.tag);
  const other = partner && nameRange(partner);
  if (!other) return null;
  const oldName = state.sliceDoc(found.range.from, found.range.to);
  if (state.sliceDoc(other.from, other.to) !== oldName) return null;
  const newName = oldName.slice(0, fromA - found.range.from) + text + oldName.slice(toA - found.range.from);
  if (newName === oldName) return null;
  const changes = { from: other.from, to: other.to, insert: newName };
  const emptied = newName === "" ? { a: found.range.from, b: other.from } : null;
  return { changes, annotations: mirrored.of(emptied) };
}

export const autoRenameTag = [
  pendingField,
  EditorState.transactionFilter.of((tr) => {
    const extra = mirror(tr);
    return extra ? [tr, extra] : tr;
  }),
];
