"use strict";
(() => {
  const categories = {all: "全书", guide: "管理手册", reference: "命令与配置", api: "API", other: "其他"};
  const pageSize = 24;

  // The export already carries stable, unique heading IDs. Build once on first
  // use, without fetching a second copy of the text (also works over file://).
  function buildIndex(root) {
    const entries = [];
    for (const chapter of root.querySelectorAll(".book-chapter")) {
      const category = /^page-(guide|reference|api)-/.exec(chapter.dataset.pagekey)?.[1] || "other";
      const parents = [];
      let entry;
      const walker = document.createTreeWalker(chapter, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
          if (node.matches("nav, button, script, style, [hidden]")) return NodeFilter.FILTER_REJECT;
          return /^H[1-6]$/.test(node.tagName) && node.id ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
      });
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.nodeType === Node.TEXT_NODE) {
          if (entry && !entry.heading.contains(node)) entry.parts.push(node.data);
          continue;
        }
        const level = Number(node.tagName.slice(1));
        parents.length = level - 1;
        const title = node.textContent.trim();
        const operation = category === "api" && level >= 3 ? parents[2] || title : "";
        const method = /^(GET|POST|PUT|DELETE)\s+\//.exec(operation)?.[1];
        entry = {heading: node, category, title, method, path: parents.filter(Boolean).join("  ›  "), parts: []};
        entries.push(entry);
        parents.push(title);
      }
    }
    for (const item of entries) {
      item.body = item.parts.join(" ").replace(/\s+/g, " ").trim();
      delete item.parts;
      item.search = [item.title, item.path, item.body].map(value => value.toLowerCase());
    }
    return entries;
  }

  function search(entries, query, category, method) {
    const words = [...new Set(query.toLowerCase().trim().split(/\s+/).filter(Boolean))];
    if (!words.length && !method) return {words, hits: []};
    const hits = [];
    for (const item of entries) {
      if (category !== "all" && category !== item.category) continue;
      if (method && method !== item.method) continue;
      const [title, path, body] = item.search;
      // A section must itself match at least one term. A match only in a
      // breadcrumb would otherwise repeat every child of a large chapter.
      let local = !words.length && item.title.startsWith(method + " /");
      let score = 0;
      let first = Infinity;
      let matches = true;
      for (const word of words) {
        const pos = body.indexOf(word);
        if (title.includes(word)) {
          score += title === word ? 12 : title.startsWith(word) ? 8 : 5;
          local = true;
        } else if (pos >= 0) {
          score += 2;
          local = true;
          first = Math.min(first, pos);
        } else if (!path.includes(word)) {
          matches = false;
          break;
        }
      }
      if (matches && local) {
        const start = first === Infinity ? 0 : Math.max(0, first - 36);
        const excerpt = (start ? "…" : "") + item.body.slice(start, start + 140) +
          (item.body.length > start + 140 ? "…" : "");
        hits.push({item, score, excerpt});
      }
    }
    return {words, hits: hits.sort((a, b) => b.score - a.score)};
  }

  if (typeof document === "undefined") {
    module.exports = {search};
    return;
  }
  const dialog = document.querySelector("#book-finder");
  if (!dialog?.showModal) return;
  const open = document.querySelector("#open-finder");
  const field = dialog.querySelector("input");
  const filters = dialog.querySelector(".finder-filters");
  const method = dialog.querySelector("select");
  const status = dialog.querySelector("[role=status]");
  const list = dialog.querySelector("ol");
  const more = dialog.querySelector(".finder-more");
  let index, timer, result, shown;
  let category = "all";

  function highlight(parent, value) {
    const lower = value.toLowerCase();
    let start = 0;
    while (start < value.length) {
      let pos = Infinity, size = 0;
      for (const word of result.words) {
        const next = lower.indexOf(word, start);
        if (next >= 0 && (next < pos || (next === pos && word.length > size))) {
          pos = next;
          size = word.length;
        }
      }
      if (!size) break;
      parent.append(value.slice(start, pos));
      const mark = document.createElement("mark");
      mark.textContent = value.slice(pos, pos + size);
      parent.append(mark);
      start = pos + size;
    }
    parent.append(value.slice(start));
  }

  function appendPage() {
    for (const {item, excerpt} of result.hits.slice(shown, shown + pageSize)) {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = "#" + encodeURIComponent(item.heading.id);
      const path = document.createElement("small");
      highlight(path, [categories[item.category], item.path].filter(Boolean).join("  ›  "));
      const title = document.createElement("strong");
      highlight(title, item.title);
      const snippet = document.createElement("span");
      highlight(snippet, excerpt);
      link.append(path, title, snippet);
      link.addEventListener("click", event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        dialog.close();
        document.body.classList.remove("nav-open");
        document.querySelector(".nav-toggle")?.setAttribute("aria-expanded", "false");
        for (let node = item.heading.parentElement; node; node = node.parentElement) {
          if (node.tagName === "DETAILS") node.open = true;
        }
        item.heading.tabIndex = -1;
        item.heading.focus({preventScroll: true});
      });
      li.append(link);
      list.append(li);
    }
    shown = list.childElementCount;
    more.hidden = shown >= result.hits.length;
    more.textContent = "显示更多（还有 " + (result.hits.length - shown) + " 条）";
  }

  function update() {
    clearTimeout(timer);
    timer = null;
    index ??= buildIndex(document.querySelector(".book-content"));
    result = search(index, field.value, category, method.value);
    list.replaceChildren();
    shown = 0;
    appendPage();
    list.scrollTop = 0;
    status.textContent = result.hits.length ? "找到 " + result.hits.length + " 个小节" :
      result.words.length || method.value ? "没有匹配的小节。试试减少关键词或更换范围。" :
      "可用空格组合关键词，例如「快照 回滚」或「qemu vmid」。";
  }
  for (const [key, label] of Object.entries(categories)) {
    if (key === "other") continue;
    const button = document.createElement("button");
    button.textContent = label;
    button.setAttribute("aria-pressed", String(key === category));
    button.addEventListener("click", () => {
      category = key;
      for (const child of filters.children) child.setAttribute("aria-pressed", String(child === button));
      method.hidden = key !== "api";
      if (method.hidden) method.value = "";
      update();
    });
    filters.append(button);
  }
  field.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(update, 120);
  });
  method.addEventListener("change", update);
  more.addEventListener("click", () => {
    const previous = shown;
    appendPage();
    list.children[previous]?.firstElementChild.focus();
  });
  dialog.addEventListener("keydown", event => {
    if (event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const target = event.target;
    if (target !== field && !list.contains(target)) return;
    if (target === field && event.key === "Enter") {
      event.preventDefault();
      if (timer) update();
      list.querySelector("a")?.click();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (timer) update();
      const current = target.closest("li");
      if (event.key === "ArrowUp") {
        (current?.previousElementSibling?.firstElementChild || field).focus();
      } else {
        (current ? current.nextElementSibling?.firstElementChild || (!more.hidden && more)
                 : list.querySelector("a"))?.focus?.();
      }
    }
  });
  open.hidden = false;
  open.addEventListener("click", () => {
    dialog.showModal();
    field.select();
    if (!result) update();
  });
  dialog.querySelector(".finder-close").addEventListener("click", () => dialog.close());
  document.addEventListener("keydown", event => {
    if (event.key !== "/" || event.isComposing || event.altKey || event.metaKey || event.ctrlKey ||
        dialog.open || event.target.closest("input,textarea,select,[contenteditable]")) return;
    event.preventDefault();
    open.click();
  });
})();
