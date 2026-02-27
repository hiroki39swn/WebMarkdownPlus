(() => {
  "use strict";

  const LIST_LINE_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
  const LIST_PREFIX_RE = /^(\s*)([-*+]|\d+\.)\s+/;
  const DEBUG = true;
  const GITHUB_BRIDGE_READY_ATTR = "data-webmarkdownplus-bridge-ready";

  let enabled = true;

  chrome.storage.sync.get({ enabled: true }, (res) => {
    enabled = Boolean(res.enabled);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === "sync" && changes.enabled) {
      enabled = Boolean(changes.enabled.newValue);
    }
  });

  document.addEventListener(
    "keydown",
    (event) => {
      if (!enabled) return;
      if (event.isComposing || event.keyCode === 229) return;

      if (event.key === "Tab") {
        // On GitHub, the MAIN world bridge handles CodeMirror Tab directly.
        if (isGitHubPage() && document.documentElement.getAttribute(GITHUB_BRIDGE_READY_ATTR) === "1") {
          debugLog("tab/github-bridge-active", { shiftKey: event.shiftKey });
          return;
        }

        const target = getEditableTarget(event.target) || getEditableTarget(document.activeElement);
        if (!target) {
          debugLog("tab/no-target", {
            eventTarget: describeNode(event.target),
            activeElement: describeNode(document.activeElement),
          });
          return;
        }

        if (handleTabIndent(target, event.shiftKey)) {
          debugLog("tab/generic", { handled: true, outdent: event.shiftKey });
          event.preventDefault();
          return;
        }
        debugLog("tab/unhandled", { outdent: event.shiftKey, target: describeNode(target) });
        return;
      }

      const target = getEditableTarget(event.target) || getEditableTarget(document.activeElement);
      if (!target) return;

      if (isCtrlLike(event)) {
        if (handleMarkdownShortcut(target, event)) {
          event.preventDefault();
          return;
        }
      }

      if (event.key === "Enter") {
        if (handleListContinuation(target)) {
          event.preventDefault();
        }
      }
    },
    true
  );

  function isCtrlLike(event) {
    return event.ctrlKey || event.metaKey;
  }

  function getEditableTarget(node) {
    const element = toElement(node);
    if (!element) return null;

    // GitHub CodeMirror: prefer the visible editable surface.
    const cmEditor = element.closest(".cm-editor");
    if (cmEditor) {
      const cmContent = cmEditor.querySelector(".cm-content");
      if (cmContent instanceof Element) return cmContent;
    }

    if (element instanceof HTMLTextAreaElement) return element;
    if (element instanceof HTMLInputElement) return null;

    const textarea = element.closest("textarea");
    if (textarea) return textarea;

    const editable = element.closest('[contenteditable]:not([contenteditable="false"])');
    if (editable) return editable;

    if (element.isContentEditable) return element;

    return null;
  }

  function isGitHubPage() {
    return location.hostname === "github.com" || location.hostname.endsWith(".github.com");
  }

  function toElement(node) {
    if (node instanceof Element) return node;
    if (node instanceof Text) return node.parentElement;
    return null;
  }

  function describeNode(node) {
    const element = toElement(node);
    if (!element) return "null";
    const cls = element.className ? "." + String(element.className).trim().replace(/\s+/g, ".") : "";
    return `${element.tagName.toLowerCase()}${cls}`;
  }

  function debugLog(label, payload) {
    if (!DEBUG) return;
    try {
      console.debug("[WebMarkdownPlus]", label, payload);
    } catch (_) {
      // no-op
    }
  }

  function handleMarkdownShortcut(target, event) {
    const key = event.key.toLowerCase();

    if (key === "b" && !event.shiftKey && !event.altKey) {
      return applyWrap(target, "**", "**");
    }

    if (key === "i" && !event.shiftKey && !event.altKey) {
      return applyWrap(target, "*", "*");
    }

    if (key === "c" && event.shiftKey && !event.altKey) {
      return applyWrap(target, "`", "`");
    }

    if (key === "k" && event.shiftKey && !event.altKey) {
      return applyCodeBlock(target);
    }

    if (event.shiftKey && !event.altKey && ["1", "2", "3"].includes(key)) {
      return applyHeading(target, Number(key));
    }

    return false;
  }

  function handleTabIndent(target, outdent) {
    if (target instanceof HTMLTextAreaElement) {
      return adjustTextareaIndent(target, outdent);
    }
    return adjustContentEditableIndent(target, outdent);
  }

  function handleListContinuation(target) {
    if (target instanceof HTMLTextAreaElement) {
      return continueListInTextarea(target);
    }
    return continueListInContentEditable(target);
  }

  function applyWrap(target, prefix, suffix) {
    if (target instanceof HTMLTextAreaElement) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const selected = target.value.slice(start, end);

      if (start !== end) {
        target.setRangeText(prefix + selected + suffix, start, end, "end");
        target.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
      } else {
        const insertion = prefix + suffix;
        target.setRangeText(insertion, start, end, "end");
        const caret = start + prefix.length;
        target.setSelectionRange(caret, caret);
      }
      return true;
    }

    return wrapSelectionInContentEditable(target, prefix, suffix);
  }

  function applyCodeBlock(target) {
    if (target instanceof HTMLTextAreaElement) {
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const selected = target.value.slice(start, end);

      if (start !== end) {
        const wrapped = "```\n" + selected + "\n```";
        target.setRangeText(wrapped, start, end, "end");
        target.setSelectionRange(start + 4, start + 4 + selected.length);
      } else {
        const snippet = "```\n\n```";
        target.setRangeText(snippet, start, end, "end");
        const caret = start + 4;
        target.setSelectionRange(caret, caret);
      }
      return true;
    }

    const selection = getContentEditableSelection(target);
    if (!selection) return false;

    const selected = selection.range.toString();
    const snippet = selected.length > 0 ? "```\n" + selected + "\n```" : "```\n\n```";
    replaceContentEditableRange(selection.range, snippet);

    const caretOffset = selection.startOffset + 4;
    setContentEditableCaretByOffset(target, caretOffset);
    return true;
  }

  function applyHeading(target, level) {
    const prefix = "#".repeat(level) + " ";

    if (target instanceof HTMLTextAreaElement) {
      const start = target.selectionStart;
      const lineStart = getLineStart(target.value, start);
      target.setRangeText(prefix, lineStart, lineStart, "preserve");

      const delta = prefix.length;
      const newStart = target.selectionStart + delta;
      const newEnd = target.selectionEnd + delta;
      target.setSelectionRange(newStart, newEnd);
      return true;
    }

    return applyHeadingInContentEditable(target, prefix);
  }

  function adjustTextareaIndent(textarea, outdent) {
    const value = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const blockStart = getLineStart(value, start);
    const blockEnd = getLineEndForSelection(value, end);
    const block = value.slice(blockStart, blockEnd);
    const lines = block.split("\n");

    let changed = false;
    let selectionStartDelta = 0;
    let selectionEndDelta = 0;

    const newLines = lines.map((line, index) => {
      if (!LIST_PREFIX_RE.test(line)) return line;

      if (outdent) {
        const leading = line.match(/^\s*/)[0].length;
        const removeCount = Math.min(2, leading);
        if (removeCount === 0) return line;

        changed = true;
        if (index === 0 && start > blockStart) selectionStartDelta -= removeCount;
        selectionEndDelta -= removeCount;
        return line.slice(removeCount);
      }

      changed = true;
      if (index === 0 && start > blockStart) selectionStartDelta += 2;
      selectionEndDelta += 2;
      return "  " + line;
    });

    if (!changed) return false;

    const updatedBlock = newLines.join("\n");
    textarea.setRangeText(updatedBlock, blockStart, blockEnd, "preserve");

    const newSelectionStart = Math.max(blockStart, start + selectionStartDelta);
    const newSelectionEnd = Math.max(newSelectionStart, end + selectionEndDelta);
    textarea.setSelectionRange(newSelectionStart, newSelectionEnd);
    return true;
  }

  function continueListInTextarea(textarea) {
    if (textarea.selectionStart !== textarea.selectionEnd) return false;

    const value = textarea.value;
    const caret = textarea.selectionStart;
    const lineStart = getLineStart(value, caret);
    const lineEnd = getLineEnd(value, caret);
    const line = value.slice(lineStart, lineEnd);
    const match = line.match(LIST_LINE_RE);
    if (!match) return false;

    const indent = match[1];
    const marker = match[2];
    const body = match[3];

    if (body.trim() === "") {
      textarea.setRangeText(indent, lineStart, lineEnd, "end");
      const nextPos = lineStart + indent.length;
      textarea.setSelectionRange(nextPos, nextPos);
      return true;
    }

    const insertion = "\n" + indent + marker + " ";
    textarea.setRangeText(insertion, caret, caret, "end");
    const nextPos = caret + insertion.length;
    textarea.setSelectionRange(nextPos, nextPos);
    return true;
  }

  function adjustContentEditableIndent(root, outdent) {
    const selection = getContentEditableSelection(root);
    if (!selection) return false;

    const fullText = getContentEditableText(root);
    const blockStart = getLineStart(fullText, selection.startOffset);
    const blockEnd = getLineEndForSelection(fullText, selection.endOffset);
    const block = fullText.slice(blockStart, blockEnd);
    const lines = block.split("\n");

    let changed = false;
    const newLines = lines.map((line) => {
      if (!LIST_PREFIX_RE.test(line)) return line;
      if (outdent) {
        const leading = line.match(/^\s*/)[0].length;
        const removeCount = Math.min(2, leading);
        if (removeCount === 0) return line;
        changed = true;
        return line.slice(removeCount);
      }
      changed = true;
      return "  " + line;
    });

    if (!changed) return false;

    const replaced = newLines.join("\n");
    if (!replaceContentEditableByOffsets(root, blockStart, blockEnd, replaced)) {
      return false;
    }

    const nextStart = selection.startOffset + (outdent ? -2 : 2);
    const nextEnd = selection.endOffset + (outdent ? -2 : 2);
    setContentEditableSelectionByOffset(root, Math.max(0, nextStart), Math.max(0, nextEnd));
    return true;
  }

  function continueListInContentEditable(root) {
    const selection = getContentEditableSelection(root);
    if (!selection || selection.startOffset !== selection.endOffset) return false;

    const fullText = getContentEditableText(root);
    const caret = selection.startOffset;
    const lineStart = getLineStart(fullText, caret);
    const lineEnd = getLineEnd(fullText, caret);
    const line = fullText.slice(lineStart, lineEnd);
    const match = line.match(LIST_LINE_RE);
    if (!match) return false;

    const indent = match[1];
    const marker = match[2];
    const body = match[3];

    if (body.trim() === "") {
      if (!replaceContentEditableByOffsets(root, lineStart, lineEnd, indent)) return false;
      const pos = lineStart + indent.length;
      setContentEditableCaretByOffset(root, pos);
      return true;
    }

    const insertion = "\n" + indent + marker + " ";
    if (!replaceContentEditableByOffsets(root, caret, caret, insertion)) return false;
    setContentEditableCaretByOffset(root, caret + insertion.length);
    return true;
  }

  function applyHeadingInContentEditable(root, prefix) {
    const selection = getContentEditableSelection(root);
    if (!selection) return false;

    const fullText = getContentEditableText(root);
    const lineStart = getLineStart(fullText, selection.startOffset);
    if (!replaceContentEditableByOffsets(root, lineStart, lineStart, prefix)) return false;

    const delta = prefix.length;
    setContentEditableSelectionByOffset(root, selection.startOffset + delta, selection.endOffset + delta);
    return true;
  }

  function wrapSelectionInContentEditable(root, prefix, suffix) {
    const selection = getContentEditableSelection(root);
    if (!selection) return false;

    const selectedText = selection.range.toString();
    const insertion = selectedText.length > 0 ? prefix + selectedText + suffix : prefix + suffix;
    replaceContentEditableRange(selection.range, insertion);

    if (selectedText.length > 0) {
      setContentEditableSelectionByOffset(
        root,
        selection.startOffset + prefix.length,
        selection.startOffset + prefix.length + selectedText.length
      );
    } else {
      const pos = selection.startOffset + prefix.length;
      setContentEditableCaretByOffset(root, pos);
    }
    return true;
  }

  function getContentEditableSelection(root) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;

    const range = sel.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;

    const startOffset = getOffsetInRoot(root, range.startContainer, range.startOffset);
    const endOffset = getOffsetInRoot(root, range.endContainer, range.endOffset);

    return { range, startOffset, endOffset };
  }

  function getContentEditableText(root) {
    const range = document.createRange();
    range.selectNodeContents(root);
    return range.toString();
  }

  function getOffsetInRoot(root, container, offset) {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.setEnd(container, offset);
    return range.toString().length;
  }

  function replaceContentEditableRange(range, text) {
    const node = document.createTextNode(text);
    range.deleteContents();
    range.insertNode(node);

    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    const newRange = document.createRange();
    newRange.setStart(node, text.length);
    newRange.collapse(true);
    sel.addRange(newRange);
  }

  function replaceContentEditableByOffsets(root, start, end, text) {
    const startPoint = locateTextPoint(root, start);
    const endPoint = locateTextPoint(root, end);
    if (!startPoint || !endPoint) return false;

    const range = document.createRange();
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);
    replaceContentEditableRange(range, text);
    return true;
  }

  function setContentEditableCaretByOffset(root, offset) {
    setContentEditableSelectionByOffset(root, offset, offset);
  }

  function setContentEditableSelectionByOffset(root, start, end) {
    const startPoint = locateTextPoint(root, start);
    const endPoint = locateTextPoint(root, end);
    if (!startPoint || !endPoint) return;

    const range = document.createRange();
    range.setStart(startPoint.node, startPoint.offset);
    range.setEnd(endPoint.node, endPoint.offset);

    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function locateTextPoint(root, target) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let current;
    while ((current = walker.nextNode())) {
      nodes.push(current);
    }

    if (nodes.length === 0) {
      const textNode = document.createTextNode("");
      root.appendChild(textNode);
      return { node: textNode, offset: 0 };
    }

    let total = 0;
    for (const node of nodes) {
      const len = node.textContent.length;
      if (target <= total + len) {
        return { node, offset: Math.max(0, Math.min(len, target - total)) };
      }
      total += len;
    }

    const last = nodes[nodes.length - 1];
    return { node: last, offset: last.textContent.length };
  }

  function getLineStart(text, index) {
    return text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  }

  function getLineEnd(text, index) {
    const end = text.indexOf("\n", index);
    return end === -1 ? text.length : end;
  }

  function getLineEndForSelection(text, end) {
    if (end > 0 && text[end - 1] === "\n") {
      return end - 1;
    }
    return getLineEnd(text, end);
  }
})();
