(function () {
  'use strict';

  if (window.__mpfInstalled) {
    return;
  }
  window.__mpfInstalled = true;

  const SKIP_TAGS = new Set([
    'SCRIPT',
    'STYLE',
    'NOSCRIPT',
    'TEXTAREA',
    'INPUT',
    'SELECT',
    'OPTION',
    'MARK',
  ]);

  let widget;
  let input;
  let countLabel;
  let caseBtn;
  let wholeWordBtn;
  let regexBtn;

  let matches = [];
  let currentIndex = -1;
  let lastQuery = '';
  let lastFlags = '';

  function buildWidget() {
    widget = document.createElement('div');
    widget.className = 'mpf-widget';
    widget.setAttribute('role', 'search');
    widget.innerHTML = [
      '<input type="text" placeholder="Find in preview" aria-label="Find in preview" spellcheck="false" />',
      '<span class="mpf-count" aria-live="polite">0/0</span>',
      '<button type="button" class="mpf-toggle" data-opt="case" title="Match Case (Alt+C)">Aa</button>',
      '<button type="button" class="mpf-toggle" data-opt="word" title="Match Whole Word (Alt+W)">ab|</button>',
      '<button type="button" class="mpf-toggle" data-opt="regex" title="Use Regular Expression (Alt+R)">.*</button>',
      '<button type="button" class="mpf-prev" title="Previous Match (Shift+Enter)" aria-label="Previous match">\u2191</button>',
      '<button type="button" class="mpf-next" title="Next Match (Enter)" aria-label="Next match">\u2193</button>',
      '<button type="button" class="mpf-close" title="Close (Esc)" aria-label="Close">\u2715</button>',
    ].join('');

    document.body.appendChild(widget);

    input = widget.querySelector('input[type="text"]');
    countLabel = widget.querySelector('.mpf-count');
    caseBtn = widget.querySelector('[data-opt="case"]');
    wholeWordBtn = widget.querySelector('[data-opt="word"]');
    regexBtn = widget.querySelector('[data-opt="regex"]');

    input.addEventListener('input', () => runSearch(input.value));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          gotoMatch(currentIndex - 1);
        } else {
          gotoMatch(currentIndex + 1);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        hideWidget();
      } else if (e.altKey && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        toggleOption(caseBtn);
      } else if (e.altKey && (e.key === 'w' || e.key === 'W')) {
        e.preventDefault();
        toggleOption(wholeWordBtn);
      } else if (e.altKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        toggleOption(regexBtn);
      }
    });

    widget.querySelector('.mpf-prev').addEventListener('click', () => gotoMatch(currentIndex - 1));
    widget.querySelector('.mpf-next').addEventListener('click', () => gotoMatch(currentIndex + 1));
    widget.querySelector('.mpf-close').addEventListener('click', hideWidget);

    [caseBtn, wholeWordBtn, regexBtn].forEach((btn) => {
      btn.addEventListener('click', () => toggleOption(btn));
    });
  }

  function toggleOption(btn) {
    btn.classList.toggle('mpf-on');
    runSearch(input.value, true);
    input.focus();
  }

  function showWidget() {
    if (!widget) {
      buildWidget();
    }
    widget.classList.add('mpf-visible');
    const sel = window.getSelection && window.getSelection();
    if (sel && sel.toString().trim() && !widget.contains(sel.anchorNode)) {
      input.value = sel.toString();
    }
    input.focus();
    input.select();
    if (input.value) {
      runSearch(input.value, true);
    }
  }

  function hideWidget() {
    if (!widget) return;
    widget.classList.remove('mpf-visible');
    clearHighlights();
    matches = [];
    currentIndex = -1;
    updateCount();
  }

  function buildRegex(query) {
    const useRegex = regexBtn.classList.contains('mpf-on');
    const matchCase = caseBtn.classList.contains('mpf-on');
    const wholeWord = wholeWordBtn.classList.contains('mpf-on');

    let pattern;
    if (useRegex) {
      pattern = query;
    } else {
      pattern = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    if (wholeWord) {
      pattern = '\\b(?:' + pattern + ')\\b';
    }
    const flags = 'g' + (matchCase ? '' : 'i');
    try {
      return new RegExp(pattern, flags);
    } catch (e) {
      return null;
    }
  }

  function runSearch(query, force) {
    const flagsKey = [
      caseBtn.classList.contains('mpf-on') ? 'c' : '',
      wholeWordBtn.classList.contains('mpf-on') ? 'w' : '',
      regexBtn.classList.contains('mpf-on') ? 'r' : '',
    ].join('');

    if (!force && query === lastQuery && flagsKey === lastFlags) {
      return;
    }
    lastQuery = query;
    lastFlags = flagsKey;

    clearHighlights();
    matches = [];
    currentIndex = -1;

    if (!query) {
      updateCount();
      return;
    }

    const regex = buildRegex(query);
    if (!regex) {
      countLabel.textContent = 'bad regex';
      countLabel.classList.add('mpf-no-match');
      return;
    }

    highlightMatches(regex);
    updateCount();
    if (matches.length > 0) {
      gotoMatch(0);
    }
  }

  function highlightMatches(regex) {
    const root = document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) {
          return NodeFilter.FILTER_REJECT;
        }
        let parent = node.parentNode;
        while (parent && parent !== root) {
          if (SKIP_TAGS.has(parent.nodeName)) {
            return NodeFilter.FILTER_REJECT;
          }
          if (parent === widget) {
            return NodeFilter.FILTER_REJECT;
          }
          parent = parent.parentNode;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
      textNodes.push(node);
    }

    for (const textNode of textNodes) {
      const text = textNode.nodeValue;
      regex.lastIndex = 0;
      let m;
      const found = [];
      while ((m = regex.exec(text)) !== null) {
        if (m[0].length === 0) {
          regex.lastIndex++;
          continue;
        }
        found.push({ start: m.index, end: m.index + m[0].length });
      }
      if (found.length === 0) continue;

      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (const { start, end } of found) {
        if (start > cursor) {
          frag.appendChild(document.createTextNode(text.slice(cursor, start)));
        }
        const mark = document.createElement('mark');
        mark.className = 'mpf-match';
        mark.textContent = text.slice(start, end);
        frag.appendChild(mark);
        matches.push(mark);
        cursor = end;
      }
      if (cursor < text.length) {
        frag.appendChild(document.createTextNode(text.slice(cursor)));
      }
      textNode.parentNode.replaceChild(frag, textNode);
    }
  }

  function clearHighlights() {
    const marks = document.querySelectorAll('mark.mpf-match');
    marks.forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
  }

  function gotoMatch(index) {
    if (matches.length === 0) {
      currentIndex = -1;
      updateCount();
      return;
    }
    if (index < 0) index = matches.length - 1;
    if (index >= matches.length) index = 0;

    matches.forEach((m) => m.classList.remove('mpf-current'));
    currentIndex = index;
    const target = matches[currentIndex];
    target.classList.add('mpf-current');
    target.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    updateCount();
  }

  function updateCount() {
    if (!countLabel) return;
    countLabel.classList.remove('mpf-no-match');
    if (matches.length === 0) {
      countLabel.textContent = lastQuery ? 'No results' : '0/0';
      if (lastQuery) countLabel.classList.add('mpf-no-match');
    } else {
      countLabel.textContent = (currentIndex + 1) + '/' + matches.length;
    }
  }

  function isFindShortcut(e) {
    const isMac = navigator.platform.toLowerCase().includes('mac');
    const mod = isMac ? e.metaKey : e.ctrlKey;
    return mod && !e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F');
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (isFindShortcut(e)) {
        e.preventDefault();
        e.stopPropagation();
        showWidget();
        return;
      }
      if (e.key === 'Escape' && widget && widget.classList.contains('mpf-visible')) {
        hideWidget();
      }
    },
    true
  );

  document.addEventListener('DOMContentLoaded', () => {
    if (!widget) buildWidget();
  });
  if (document.readyState !== 'loading' && !widget) {
    buildWidget();
  }

  // ---------------------------------------------------------------------------
  // Add-to-Chat selection pill
  // ---------------------------------------------------------------------------

  let chatPill;
  let chatPillButton;
  let chatPillHideTimer = null;
  const PILL_OFFSET_Y = 8;
  const PILL_MIN_SELECTION_LENGTH = 1;

  function buildChatPill() {
    chatPill = document.createElement('div');
    chatPill.className = 'mpf-chat-pill';
    chatPill.setAttribute('role', 'toolbar');
    chatPill.setAttribute('aria-label', 'Selection actions');
    chatPill.innerHTML = [
      '<button type="button" class="mpf-chat-pill-btn" title="Add selection to Chat (sends to Cursor)">',
      '  <span class="mpf-chat-pill-icon" aria-hidden="true">',
      '    <svg viewBox="0 0 16 16" width="12" height="12" fill="currentColor">',
      '      <path d="M3 2h10a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6.4l-2.7 2.6A.6.6 0 0 1 2.7 14V3a1 1 0 0 1 1-1z"/>',
      '      <path fill="var(--vscode-editorWidget-background, #252526)" d="M8 5.2v3.6M6.2 7h3.6" stroke="var(--vscode-editorWidget-background, #252526)" stroke-width="1.2" stroke-linecap="round"/>',
      '    </svg>',
      '  </span>',
      '  <span class="mpf-chat-pill-label">Add to Chat</span>',
      '</button>',
    ].join('');

    document.body.appendChild(chatPill);

    chatPillButton = chatPill.querySelector('.mpf-chat-pill-btn');
    chatPillButton.addEventListener('mousedown', (e) => {
      // Don't lose the selection when interacting with the pill.
      e.preventDefault();
    });
    chatPillButton.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      sendSelectionToChat();
    });
  }

  function ensureChatPill() {
    if (!chatPill) buildChatPill();
    return chatPill;
  }

  function getSelectionDetails() {
    const sel = window.getSelection && window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

    const text = sel.toString();
    if (!text || text.trim().length < PILL_MIN_SELECTION_LENGTH) return null;

    const range = sel.getRangeAt(0);

    if (
      widget &&
      widget.contains(range.startContainer) &&
      widget.contains(range.endContainer)
    ) {
      return null;
    }
    if (
      chatPill &&
      chatPill.contains(range.startContainer) &&
      chatPill.contains(range.endContainer)
    ) {
      return null;
    }

    let rect = range.getBoundingClientRect();
    if ((!rect || (rect.width === 0 && rect.height === 0))) {
      const rects = range.getClientRects();
      if (rects && rects.length > 0) rect = rects[0];
    }
    if (!rect) return null;

    return { text, range, rect };
  }

  function buildContextSnippet(range, side) {
    try {
      const root = document.body;
      const probe = document.createRange();
      if (side === 'before') {
        probe.setStart(root, 0);
        probe.setEnd(range.startContainer, range.startOffset);
        const txt = probe.toString();
        return txt.slice(-60);
      } else {
        probe.setStart(range.endContainer, range.endOffset);
        probe.setEnd(root, root.childNodes.length);
        const txt = probe.toString();
        return txt.slice(0, 60);
      }
    } catch (e) {
      return '';
    }
  }

  function positionChatPill(rect) {
    const pill = ensureChatPill();
    pill.style.visibility = 'hidden';
    pill.classList.add('mpf-chat-pill-visible');

    const pillRect = pill.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth;
    const viewportH = document.documentElement.clientHeight;

    let top = rect.top - pillRect.height - PILL_OFFSET_Y;
    if (top < 4) {
      top = rect.bottom + PILL_OFFSET_Y;
    }
    if (top + pillRect.height > viewportH - 4) {
      top = Math.max(4, viewportH - pillRect.height - 4);
    }

    let left = rect.left + rect.width / 2 - pillRect.width / 2;
    left = Math.max(4, Math.min(left, viewportW - pillRect.width - 4));

    pill.style.top = top + 'px';
    pill.style.left = left + 'px';
    pill.style.visibility = '';
  }

  function showChatPill() {
    if (chatPillHideTimer) {
      clearTimeout(chatPillHideTimer);
      chatPillHideTimer = null;
    }
    const details = getSelectionDetails();
    if (!details) {
      hideChatPill();
      return;
    }
    positionChatPill(details.rect);
  }

  function hideChatPill() {
    if (!chatPill) return;
    chatPill.classList.remove('mpf-chat-pill-visible');
  }

  function scheduleSelectionUpdate() {
    if (chatPillHideTimer) clearTimeout(chatPillHideTimer);
    chatPillHideTimer = setTimeout(() => {
      chatPillHideTimer = null;
      showChatPill();
    }, 60);
  }

  function getSourceHint() {
    try {
      const meta =
        document.querySelector('meta[name="markdown-preview-source"]') ||
        document.querySelector('meta[name="vscode-markdown-source"]');
      if (meta && meta.getAttribute('content')) {
        return meta.getAttribute('content');
      }
      const root =
        document.querySelector('[data-source]') ||
        document.querySelector('[data-resource]') ||
        document.body;
      if (root) {
        const v =
          root.getAttribute('data-source') ||
          root.getAttribute('data-resource');
        if (v) return v;
      }
    } catch (e) {
      // ignore
    }
    return '';
  }

  function sendSelectionToChat() {
    const details = getSelectionDetails();
    if (!details) return;

    const payload = {
      text: details.text,
      before: buildContextSnippet(details.range, 'before'),
      after: buildContextSnippet(details.range, 'after'),
      source: getSourceHint(),
    };

    const encoded = encodeURIComponent(JSON.stringify(payload));
    const href =
      'command:markdownPreviewFind.addSelectionToChat?' + encoded;

    const link = document.createElement('a');
    link.href = href;
    link.style.display = 'none';
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
    }

    hideChatPill();
  }

  document.addEventListener('selectionchange', scheduleSelectionUpdate);
  document.addEventListener('mouseup', scheduleSelectionUpdate);
  document.addEventListener('keyup', (e) => {
    if (e.shiftKey || e.key === 'Shift') {
      scheduleSelectionUpdate();
    }
  });
  window.addEventListener('scroll', hideChatPill, true);
  window.addEventListener('resize', hideChatPill);
  document.addEventListener('mousedown', (e) => {
    if (chatPill && chatPill.contains(e.target)) return;
    hideChatPill();
  });
})();
