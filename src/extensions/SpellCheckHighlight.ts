import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Editor } from '@tiptap/react';
import type { SpellIssue } from '../utils/spellCheckEngine';

export const spellCheckHighlightPluginKey = new PluginKey<DecorationSet>('spellCheckHighlight');

function buildDecorations(doc: any, issues: SpellIssue[]): DecorationSet {
  if (!issues || issues.length === 0) {
    return DecorationSet.empty;
  }

  const maxSize = doc.content.size;
  const decorations: Decoration[] = [];

  for (const issue of issues) {
    const occList =
      issue.occurrences && issue.occurrences.length > 0
        ? issue.occurrences
        : issue.pmFrom !== undefined && issue.pmTo !== undefined
        ? [
            {
              pmFrom: issue.pmFrom,
              pmTo: issue.pmTo,
              word: issue.word,
              offset: issue.offset ?? 0,
              length: issue.length ?? issue.word.length,
            },
          ]
        : [];

    for (const occ of occList) {
      if (occ.pmFrom < 0 || occ.pmTo <= occ.pmFrom || occ.pmTo > maxSize) continue;
      try {
        const currentSlice = doc.textBetween(occ.pmFrom, occ.pmTo);
        if (currentSlice.trim().toLowerCase() !== occ.word.trim().toLowerCase()) {
          continue;
        }
      } catch {
        continue;
      }

      decorations.push(
        Decoration.inline(
          occ.pmFrom,
          occ.pmTo,
          {
            class:
              issue.source === 'api'
                ? 'nedit-spell-error'
                : 'nedit-spell-error nedit-spell-error-local',
            'data-spell-word': occ.word,
            'data-spell-issue-id': issue.id,
          },
          {
            word: occ.word,
            issueId: issue.id,
          }
        )
      );
    }
  }

  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty;
}

export function updateSpellDecorations(editor: Editor | null, issues: SpellIssue[]): void {
  if (!editor || editor.isDestroyed || !editor.view) return;
  try {
    const tr = editor.state.tr;
    tr.setMeta('addToHistory', false);
    tr.setMeta(spellCheckHighlightPluginKey, { issues });
    editor.view.dispatch(tr);
  } catch {
    // Ignore transient editor state mismatches
  }
}

export const SpellCheckHighlight = Extension.create({
  name: 'spellCheckHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: spellCheckHighlightPluginKey,
        state: {
          init() {
            return DecorationSet.empty;
          },
          apply(tr, oldSet) {
            const meta = tr.getMeta(spellCheckHighlightPluginKey);
            if (meta && Array.isArray(meta.issues)) {
              return buildDecorations(tr.doc, meta.issues as SpellIssue[]);
            }

            if (tr.docChanged) {
              if (oldSet === DecorationSet.empty) {
                return oldSet;
              }
              let mapped = oldSet.map(tr.mapping, tr.doc);
              const maxSize = tr.doc.content.size;
              const allDecos = mapped.find();
              if (allDecos.length === 0) {
                return DecorationSet.empty;
              }
              const stale: Decoration[] = [];

              for (const d of allDecos) {
                const expected = (d.spec?.word || '').trim().toLowerCase();
                if (d.from < 0 || d.to <= d.from || d.to > maxSize || !expected) {
                  stale.push(d);
                  continue;
                }
                try {
                  const text = tr.doc.textBetween(d.from, d.to).trim().toLowerCase();
                  if (text !== expected) {
                    stale.push(d);
                  }
                } catch {
                  stale.push(d);
                }
              }

              if (stale.length > 0) {
                mapped = mapped.remove(stale);
              }
              return mapped;
            }

            return oldSet;
          },
        },
        props: {
          decorations(state) {
            return spellCheckHighlightPluginKey.getState(state);
          },
        },
      }),
    ];
  },
});
