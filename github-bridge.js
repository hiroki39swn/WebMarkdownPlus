(() => {
  "use strict";

  if (window.__webMarkdownPlusBridgeInstalled) return;
  window.__webMarkdownPlusBridgeInstalled = true;

  const LIST_PREFIX_RE = /^(\s*)([-*+]|\d+\.)\s+/;
  const READY_ATTR = "data-webmarkdownplus-bridge-ready";

  function getView() {
    const focused = document.querySelector(".cm-editor.cm-focused .cm-content");
    if (!focused) return null;

    // GitHub's CodeMirror uses cmTile.view instead of cmView.rootView.view
    const candidates = [
      focused.cmTile && focused.cmTile.view,
      focused.cmView && focused.cmView.rootView && focused.cmView.rootView.view,
    ];
    for (const view of candidates) {
      if (view && view.state && typeof view.dispatch === "function") return view;
    }
    return null;
  }

  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Tab") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const view = getView();
      if (!view) return;

      const doc = view.state.doc;
      const outdent = event.shiftKey;
      const lineNumbers = new Set();

      for (const range of view.state.selection.ranges) {
        const startLine = doc.lineAt(range.from).number;
        const anchor =
          range.to > range.from ? Math.max(range.from, range.to - 1) : range.to;
        const endLine = doc.lineAt(anchor).number;
        for (let i = startLine; i <= endLine; i++) {
          lineNumbers.add(i);
        }
      }

      const lines = [...lineNumbers]
        .sort((a, b) => b - a)
        .map((n) => doc.line(n));
      const changes = [];

      for (const line of lines) {
        if (!LIST_PREFIX_RE.test(line.text)) continue;
        if (outdent) {
          const leading = line.text.match(/^\s*/)[0].length;
          const removeCount = Math.min(2, leading);
          if (removeCount === 0) continue;
          changes.push({ from: line.from, to: line.from + removeCount, insert: "" });
        } else {
          changes.push({ from: line.from, to: line.from, insert: "  " });
        }
      }

      if (changes.length === 0) return;

      event.preventDefault();
      event.stopPropagation();
      view.dispatch({ changes });
    },
    true
  );

  document.documentElement.setAttribute(READY_ATTR, "1");
})();
