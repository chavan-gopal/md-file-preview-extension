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
})();
