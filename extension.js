'use strict';

const vscode = require('vscode');

const KNOWN_ADD_TO_CHAT_COMMANDS = [
  'aichat.insertselectionintochat',
  'aichat.addselectiontochat',
  'aichat.newchataction',
  'composer.composerAddSelection',
  'composer.addSelectionToChat',
  '_cursor.composer.addSelectionToChat',
  '_cursor.composer.openWithSelection',
  'cursor.composer.addSelectionToChat',
];

const COMPOSER_FOCUS_CANDIDATES = [
  'composer.focusComposer',
  'aichat.focuschat',
  'workbench.action.chat.open',
];

function normalizeWhitespace(value) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

function decodeArg(raw) {
  try {
    return JSON.parse(decodeURIComponent(raw));
  } catch (e) {
    return null;
  }
}

function buildSearchableText(documentText) {
  return {
    raw: documentText,
    normalized: normalizeWhitespace(documentText),
  };
}

function findRangeInDocument(document, payload) {
  const docText = document.getText();
  const target = payload && typeof payload.text === 'string' ? payload.text : '';
  if (!target) {
    return null;
  }

  const before = (payload && payload.before) || '';
  const after = (payload && payload.after) || '';

  const tryFind = (needle) => {
    if (!needle) return -1;
    const candidates = [];
    let from = 0;
    while (true) {
      const idx = docText.indexOf(needle, from);
      if (idx === -1) break;
      candidates.push(idx);
      from = idx + 1;
    }
    if (candidates.length === 0) return -1;
    if (candidates.length === 1) return candidates[0];

    if (before || after) {
      let best = -1;
      let bestScore = -1;
      for (const idx of candidates) {
        const ctxBefore = docText.slice(Math.max(0, idx - 80), idx);
        const ctxAfter = docText.slice(
          idx + needle.length,
          idx + needle.length + 80
        );
        let score = 0;
        if (before && ctxBefore.includes(before.slice(-40))) score += 2;
        if (after && ctxAfter.includes(after.slice(0, 40))) score += 2;
        if (score > bestScore) {
          bestScore = score;
          best = idx;
        }
      }
      if (best !== -1) return best;
    }
    return candidates[0];
  };

  let startIdx = tryFind(target);

  if (startIdx === -1) {
    const normalizedTarget = normalizeWhitespace(target);
    if (normalizedTarget && normalizedTarget !== target) {
      startIdx = tryFind(normalizedTarget);
    }
  }

  if (startIdx === -1) {
    const firstWord = target.split(/\s+/)[0];
    if (firstWord && firstWord.length >= 3) {
      startIdx = tryFind(firstWord);
      if (startIdx !== -1) {
        return new vscode.Range(
          document.positionAt(startIdx),
          document.positionAt(startIdx + firstWord.length)
        );
      }
    }
    return null;
  }

  const matchedLength = docText.startsWith(target, startIdx)
    ? target.length
    : normalizeWhitespace(target).length;

  return new vscode.Range(
    document.positionAt(startIdx),
    document.positionAt(startIdx + matchedLength)
  );
}

function pickCandidateMarkdownDocs(payload) {
  const docs = vscode.workspace.textDocuments.filter(
    (d) => d.languageId === 'markdown' && !d.isUntitled
  );

  const sourceHint = payload && payload.source;
  const ordered = [];

  if (sourceHint) {
    const hinted = docs.find((d) => {
      const path = d.uri.toString();
      return path === sourceHint || path.endsWith(sourceHint);
    });
    if (hinted) ordered.push(hinted);
  }

  const active = vscode.window.activeTextEditor;
  if (active && active.document.languageId === 'markdown') {
    if (!ordered.includes(active.document)) ordered.push(active.document);
  }

  for (const editor of vscode.window.visibleTextEditors) {
    if (
      editor.document.languageId === 'markdown' &&
      !ordered.includes(editor.document)
    ) {
      ordered.push(editor.document);
    }
  }

  for (const doc of docs) {
    if (!ordered.includes(doc)) ordered.push(doc);
  }
  return ordered;
}

async function selectInSourceEditor(payload) {
  const candidates = pickCandidateMarkdownDocs(payload);
  for (const doc of candidates) {
    const range = findRangeInDocument(doc, payload);
    if (range) {
      const editor = await vscode.window.showTextDocument(doc, {
        preserveFocus: false,
        preview: false,
        viewColumn: vscode.ViewColumn.Active,
      });
      editor.selection = new vscode.Selection(range.start, range.end);
      editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      return editor;
    }
  }
  return null;
}

async function findFirstAvailableCommand(candidates) {
  const all = await vscode.commands.getCommands(true);
  const set = new Set(all);
  for (const cmd of candidates) {
    if (set.has(cmd)) return cmd;
  }
  return null;
}

async function tryDirectAddToChat() {
  const cmd = await findFirstAvailableCommand(KNOWN_ADD_TO_CHAT_COMMANDS);
  if (!cmd) return false;
  try {
    await vscode.commands.executeCommand(cmd);
    return true;
  } catch (e) {
    console.warn('[markdownPreviewFind] direct add-to-chat command failed:', cmd, e);
    return false;
  }
}

async function clipboardPasteFallback(text) {
  const focusCmd = await findFirstAvailableCommand(COMPOSER_FOCUS_CANDIDATES);
  if (!focusCmd) {
    vscode.window.showWarningMessage(
      'Markdown Preview: could not find a Cursor/VS Code chat command to invoke.'
    );
    return false;
  }

  const previousClipboard = await vscode.env.clipboard.readText();
  try {
    await vscode.env.clipboard.writeText(text);
    await vscode.commands.executeCommand(focusCmd);
    await new Promise((resolve) => setTimeout(resolve, 350));
    await vscode.commands.executeCommand('editor.action.clipboardPasteAction');
    return true;
  } catch (e) {
    console.warn('[markdownPreviewFind] clipboard fallback failed:', e);
    return false;
  } finally {
    setTimeout(() => {
      vscode.env.clipboard.writeText(previousClipboard).then(
        () => {},
        () => {}
      );
    }, 600);
  }
}

async function addSelectionToChat(rawPayload) {
  const payload =
    typeof rawPayload === 'string' ? decodeArg(rawPayload) : rawPayload;

  if (!payload || !payload.text) {
    vscode.window.showWarningMessage(
      'Markdown Preview: no selection received from preview.'
    );
    return;
  }

  const editor = await selectInSourceEditor(payload);

  if (await tryDirectAddToChat()) {
    return;
  }

  if (editor) {
    await clipboardPasteFallback(payload.text);
  } else {
    await clipboardPasteFallback(payload.text);
  }
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'markdownPreviewFind.addSelectionToChat',
      addSelectionToChat
    )
  );
}

function deactivate() {}

module.exports = {
  activate,
  deactivate,
};
