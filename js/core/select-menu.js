/* Shared popup for existing single-choice selects. Native controls remain the source of truth. */
(() => {
  "use strict";
  const menu = document.createElement("div");
  menu.id = "woodstock-select-menu";
  menu.className = "woodstock-select-menu";
  menu.setAttribute("role", "listbox");
  menu.hidden = true;
  const supportsPopover = typeof menu.showPopover === "function";
  if (supportsPopover) menu.setAttribute("popover", "manual");
  let select = null,
    active = -1,
    entries = [],
    observer = null;
  let press = null,
    lastPointer = null,
    search = "",
    searchTime = 0;
  const now = () => performance.now();
  const findSelect = (target) =>
    target instanceof HTMLSelectElement && !target.multiple && target.size <= 1 ? target : null;
  const available = (node) =>
    node?.isConnected &&
    !node.matches(':disabled,[hidden],[aria-hidden="true"]') &&
    node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility !== "hidden";
  const optionVisible = (option) =>
    !option.hidden &&
    !option.classList.contains("is-hidden") &&
    option.style.display !== "none" &&
    !(option.parentElement?.tagName === "OPTGROUP" && option.parentElement.hidden);
  const optionEnabled = (option) =>
    optionVisible(option) && !option.disabled && !option.parentElement?.matches("optgroup:disabled");
  const optionText = (option) => option.label || option.textContent.trim();
  function close() {
    if (!select) return;
    observer?.disconnect();
    observer = null;
    select.removeAttribute("aria-expanded");
    select.removeAttribute("aria-controls");
    select.removeAttribute("aria-activedescendant");
    if (supportsPopover && menu.matches(":popover-open")) menu.hidePopover();
    menu.hidden = true;
    menu.remove();
    menu.replaceChildren();
    select = null;
    active = -1;
    entries = [];
    search = "";
  }
  function highlight(index, scroll = true) {
    active = entries.some((e) => e.index === index && !e.disabled) ? index : -1;
    for (const entry of entries) entry.node.toggleAttribute("data-active", entry.index === active);
    const entry = entries.find((e) => e.index === active);
    if (entry) {
      select.setAttribute("aria-activedescendant", entry.node.id);
      if (scroll) entry.node.scrollIntoView({ block: "nearest", inline: "nearest" });
    } else select.removeAttribute("aria-activedescendant");
  }
  function render(preferred) {
    const old = preferred ?? select.options[active];
    entries = [];
    menu.replaceChildren();
    let lastGroup = null;
    Array.from(select.options).forEach((option, index) => {
      if (!optionVisible(option)) return;
      const group = option.parentElement?.tagName === "OPTGROUP" ? option.parentElement : null;
      if (group && group !== lastGroup) {
        const heading = document.createElement("div");
        heading.className = "woodstock-select-group";
        heading.textContent = group.label;
        heading.setAttribute("role", "presentation");
        menu.append(heading);
      }
      lastGroup = group;
      const node = document.createElement("div");
      node.className = "woodstock-select-option";
      node.id = `woodstock-select-option-${index}`;
      node.dataset.index = String(index);
      node.setAttribute("role", "option");
      const disabled = !optionEnabled(option),
        selected = index === select.selectedIndex;
      node.setAttribute("aria-disabled", String(disabled));
      node.setAttribute("aria-selected", String(selected));
      const label = document.createElement("span");
      label.textContent = optionText(option);
      const description = option.dataset.optionDescription;
      if (description) {
        const detail = document.createElement("span");
        detail.className = "woodstock-select-option-description";
        detail.textContent = description;
        label.append(detail);
      }
      const mark = document.createElement("span");
      mark.className = "woodstock-select-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = selected ? "✓" : "";
      node.append(label, mark);
      menu.append(node);
      entries.push({ index, option, node, disabled });
    });
    const selected =
      entries.find((e) => e.option === old && !e.disabled) ||
      entries.find((e) => e.index === select.selectedIndex && !e.disabled) ||
      entries.find((e) => !e.disabled);
    highlight(selected?.index ?? -1, false);
  }
  function position() {
    if (!select) return;
    if (!available(select)) {
      close();
      return;
    }
    const rect = select.getBoundingClientRect(),
      vv = window.visualViewport;
    const left = vv?.offsetLeft || 0,
      top = vv?.offsetTop || 0;
    const right = left + (vv?.width || document.documentElement.clientWidth);
    const bottom = top + (vv?.height || window.innerHeight);
    if (rect.bottom < top || rect.top > bottom || rect.right < left || rect.left > right) {
      close();
      return;
    }
    const width = Math.min(Math.max(rect.width, 180), Math.max(0, right - left - 16));
    menu.style.width = `${width}px`;
    menu.style.left = `${Math.max(left + 8, Math.min(rect.left, right - width - 8))}px`;
    menu.style.maxHeight = "320px";
    const desired = Math.min(320, menu.scrollHeight + 2);
    const below = bottom - rect.bottom - 16,
      above = rect.top - top - 16;
    const upward = below < desired && above > below;
    menu.style.maxHeight = `${Math.max(0, Math.min(320, upward ? above : below))}px`;
    menu.style.top = `${upward ? rect.top - menu.getBoundingClientRect().height - 8 : rect.bottom + 8}px`;
  }
  function open(node) {
    if (!available(node)) return;
    if (select === node) {
      close();
      return;
    }
    close();
    select = node;
    active = -1;
    node.focus({ preventScroll: true });
    if (!available(node)) {
      close();
      return;
    }
    const host = node.closest("dialog[open]") || document.body;
    host.append(menu);
    menu.hidden = false;
    const label =
      node.getAttribute("aria-label") ||
      node.labels?.[0]?.querySelector(".field__label")?.textContent?.trim() ||
      node.labels?.[0]?.textContent?.trim();
    menu.setAttribute("aria-label", label || "Варианты выбора");
    node.setAttribute("aria-expanded", "true");
    node.setAttribute("aria-controls", menu.id);
    if (supportsPopover) menu.showPopover();
    render();
    position();
    if (!select) return;
    highlight(active);
    observer = new MutationObserver((records) => {
      if (!select) return;
      if (!available(select)) {
        close();
        return;
      }
      if (records.some((r) => r.target === select || select.contains(r.target))) {
        const previous = entries.find((e) => e.index === active)?.option;
        render(previous);
      }
      position();
    });
    observer.observe(node, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["disabled", "hidden", "aria-hidden", "style", "class", "selected", "label", "value"],
    });
    for (let p = node.parentElement; p; p = p.parentElement)
      observer.observe(p, {
        childList: true,
        attributes: true,
        attributeFilter: ["hidden", "aria-hidden", "style", "class", "disabled", "open"],
      });
  }
  function choose(index) {
    if (!select || !available(select)) {
      close();
      return;
    }
    const entry = entries.find((e) => e.index === index),
      node = select;
    if (!entry || entry.disabled || !optionEnabled(entry.option) || node.options[index] !== entry.option)
      return;
    const changed = node.selectedIndex !== index;
    close();
    node.focus({ preventScroll: true });
    if (!changed) return;
    node.selectedIndex = index;
    node.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function move(key) {
    const enabled = entries.filter((e) => !e.disabled);
    if (!enabled.length) return;
    const at = enabled.findIndex((e) => e.index === active);
    let next = at;
    if (key === "Home") next = 0;
    else if (key === "End") next = enabled.length - 1;
    else if (key === "ArrowDown") next = at + 1;
    else if (key === "ArrowUp") next = at < 0 ? enabled.length - 1 : at - 1;
    else if (key === "PageDown") next = at + 5;
    else if (key === "PageUp") next = at - 5;
    highlight(enabled[Math.max(0, Math.min(enabled.length - 1, next))].index);
  }
  function typeahead(char) {
    const elapsed = now() - searchTime;
    searchTime = now();
    const letter = char.toLocaleLowerCase("ru");
    search = elapsed > 700 ? letter : search + letter;
    const repeated = Array.from(search).every((c) => c === letter);
    const query = repeated ? letter : search;
    const enabled = entries.filter((e) => !e.disabled);
    const at = enabled.findIndex((e) => e.index === active);
    const start = repeated ? at + 1 : Math.max(0, at);
    const ordered = enabled.slice(start).concat(enabled.slice(0, start));
    const found = ordered.find((e) => optionText(e.option).toLocaleLowerCase("ru").startsWith(query));
    if (found) highlight(found.index);
  }
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (menu.contains(event.target)) return;
      const node = findSelect(event.target);
      if (select && node !== select) close();
      if (!node || !available(node) || event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      press = { node, id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    true,
  );
  document.addEventListener(
    "pointerup",
    (event) => {
      if (!press || press.id !== event.pointerId) return;
      const pending = press;
      press = null;
      if (
        findSelect(event.target) !== pending.node ||
        Math.hypot(event.clientX - pending.x, event.clientY - pending.y) > 12
      )
        return;
      event.preventDefault();
      lastPointer = { node: pending.node, time: now() };
      open(pending.node);
    },
    true,
  );
  document.addEventListener(
    "pointercancel",
    () => {
      press = null;
    },
    true,
  );
  document.addEventListener(
    "mousedown",
    (event) => {
      if (
        (findSelect(event.target) && event.button === 0) ||
        event.target.closest?.(".woodstock-select-option")
      )
        event.preventDefault();
    },
    true,
  );
  document.addEventListener(
    "click",
    (event) => {
      const node = findSelect(event.target);
      if (node && available(node)) {
        event.preventDefault();
        if (lastPointer?.node === node && now() - lastPointer.time < 700) {
          lastPointer = null;
          return;
        }
        open(node);
      } else if (select && !menu.contains(event.target)) close();
    },
    true,
  );
  menu.addEventListener("click", (event) => {
    const row = event.target.closest(".woodstock-select-option");
    if (row) choose(Number(row.dataset.index));
  });
  document.addEventListener(
    "keydown",
    (event) => {
      const node = findSelect(event.target);
      if (!node || !available(node)) return;
      const key = event.key,
        opened = select === node;
      if (key === "Tab") {
        if (opened) close();
        return;
      }
      if (key === "Escape" && opened) {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (
        key === "F4" ||
        key === "Enter" ||
        key === " " ||
        (event.altKey && ["ArrowDown", "ArrowUp"].includes(key))
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!opened) open(node);
        else if (key === "Enter" || key === " ") choose(active);
        else close();
        return;
      }
      if (["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"].includes(key)) {
        event.preventDefault();
        event.stopPropagation();
        if (!opened) open(node);
        if (select === node) move(key);
        return;
      }
      if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        if (!opened) open(node);
        if (select === node) typeahead(key);
      }
    },
    true,
  );
  document.addEventListener(
    "focusin",
    (event) => {
      if (select && event.target !== select && !menu.contains(event.target)) close();
    },
    true,
  );
  document.addEventListener(
    "change",
    (event) => {
      if (event.target === select) close();
    },
    true,
  );
  window.addEventListener("resize", position);
  window.addEventListener(
    "scroll",
    (event) => {
      if (!menu.contains(event.target)) position();
    },
    true,
  );
  window.visualViewport?.addEventListener("resize", position);
  window.visualViewport?.addEventListener("scroll", position);
})();

/* The enamel picker is only used by the detailed panel calculation. */
if (document.body.classList.contains("detailed-panels-page") && document.currentScript) {
  const enamelPicker = document.createElement("script");
  enamelPicker.src = new URL("./enamel-color-picker.js?v=20261221-enamel-sides", document.currentScript.src).href;
  document.head.append(enamelPicker);
}
