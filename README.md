# Markdown Preview Find

A minimal VS Code / Cursor extension that adds an in-preview **Find** widget to
the built-in Markdown preview. Press `Cmd+F` (macOS) or `Ctrl+F` (Win/Linux)
while the Markdown preview is focused to open the widget.

## Features

- `Cmd/Ctrl + F` opens an in-preview find bar
- `Enter` / `Shift+Enter` jumps to next / previous match
- `Esc` closes the widget
- Match count display (`3/27`)
- Toggleable options:
  - `Aa` — match case (`Alt+C`)
  - `ab|` — match whole word (`Alt+W`)
  - `.*` — regular expression (`Alt+R`)
- Current match is scrolled into view and outlined

The widget is implemented purely via the
[`markdown.previewScripts`](https://code.visualstudio.com/api/extension-guides/markdown-extension#extending-the-markdown-preview)
and `markdown.previewStyles` contribution points, so there is no activation
code — the script is injected directly into the preview webview.

## Install (local, unpublished)

### Option A — Run from this folder (recommended for testing)

1. Open this `tools/markdown-preview-find` folder in a new VS Code / Cursor
   window.
2. Press `F5` to launch an Extension Development Host. The extension is loaded
   automatically in that host window.
3. Open any `.md` file there and run **Markdown: Open Preview** (`Cmd+Shift+V`).
   Press `Cmd+F` inside the preview pane.

### Option B — Install as a `.vsix`

```bash
cd tools/markdown-preview-find
npx --yes @vscode/vsce package --allow-missing-repository
```

Then in Cursor / VS Code:

- `Cmd+Shift+P` → **Extensions: Install from VSIX...**
- Select the generated `markdown-preview-find-0.1.0.vsix`
- Reload the window

### Option C — Drop into the user extensions folder

Copy this whole folder into your VS Code / Cursor extensions directory:

- macOS / Linux: `~/.vscode/extensions/` or `~/.cursor/extensions/`
- Windows: `%USERPROFILE%\.vscode\extensions\` or `%USERPROFILE%\.cursor\extensions\`

Rename the copy to something like `celigo-internal.markdown-preview-find-0.1.0`
and reload the window.

## Notes / Limitations

- Cursor/VS Code's preview is a webview. The script captures `Cmd/Ctrl+F` in
  the capture phase before the host can intercept it; if you have another
  extension binding the same key in the preview, results may vary.
- Matches are searched on rendered text only (i.e. what you see), not on the
  raw Markdown source.
- Highlights are rebuilt every time the preview re-renders (e.g. after editing
  the source file). Just press `Cmd+F` again or re-type the query.
- Tested on the built-in Markdown preview. Custom preview extensions
  (e.g. *Markdown Preview Enhanced*) use their own webview and are not
  affected by this extension.
