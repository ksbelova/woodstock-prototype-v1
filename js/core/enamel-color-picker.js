/* Shared palette for both independently persisted enamel colors. */
(() => {
  "use strict";
  const script = document.currentScript;
  if (!script || !document.body.classList.contains("detailed-panels-page")) return;
  const root = document.getElementById("panelForm");
  if (!root || document.getElementById("enamelColorDialog")) return;
  const url = (path) => new URL(path, script.src).href;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = url("../../css/enamel-color-picker.css?v=20261217-1");
  document.head.append(css);

  const catalogs = [
    { id: "ral-classic", label: "RAL Classic" },
    { id: "ral-design", label: "RAL Design" },
    { id: "ral-effect", label: "RAL Effect" },
    { id: "ncs", label: "NCS" },
  ];
  const names = new Map(catalogs.map(({ id, label }) => [id, label]));
  const cache = new Map();
  const byCode = new Map();
  const PAGE_SIZE = 120;
  const normal = (value) => String(value ?? "").toLocaleLowerCase("ru")
    .replace(/ё/g, "е").replace(/рал/g, "ral").replace(/нцс/g, "ncs")
    .replace(/[\s\-‐‑‒–—−]+/g, "");
  const findColor = (value) => byCode.get(normal(value));
  const controlSelector = "#enamelColorInput, #enamelBackColorInput";
  const fields = () => [...root.querySelectorAll(controlSelector)];
  const isCurrentControl = (input) => input?.matches?.(controlSelector) && root.contains(input);
  const finish = () => document.getElementById("finishSelect");
  let loading = null, failed = [], selected = "", active = "all", visible = PAGE_SIZE;
  let target = null, opening = 0;

  function load() {
    if (loading) return loading;
    const pending = catalogs.filter(({ id }) => !cache.has(id));
    if (!pending.length) return Promise.resolve();
    loading = Promise.allSettled(pending.map(async ({ id }) => {
      const response = await fetch(url(`../../data/${id}.json`));
      if (!response.ok) throw new Error(`${id}: ${response.status}`);
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length || rows.some((row) =>
        typeof row?.code !== "string" || !row.code.trim() ||
        !/^#[0-9a-f]{6}$/i.test(row.hex) || (row.name != null && typeof row.name !== "string"))) {
        throw new Error(`${id}: invalid palette`);
      }
      const entries = rows.map(({ code, name, hex }) => ({ code, name, hex, catalog: id,
        key: normal(code), search: normal(`${code} ${name || ""}`),
      }));
      cache.set(id, entries);
      entries.forEach((entry) => byCode.set(entry.key, entry));
    })).then((results) => {
      failed = pending.filter((_, index) => results[index].status === "rejected").map(({ id }) => id);
      fields().forEach(syncField);
    }).finally(() => { loading = null; });
    return loading;
  }

  const dialog = document.createElement("dialog");
  dialog.id = "enamelColorDialog";
  dialog.className = "download-modal enamel-picker";
  dialog.setAttribute("aria-labelledby", "enamelColorTitle");
  // Outside the calculator form: transient controls are never saved in its snapshot.
  dialog.innerHTML = `
    <div class="download-modal__content enamel-picker__content">
      <button type="button" class="download-modal__close" data-enamel-close aria-label="Закрыть">×</button>
      <h2 class="download-modal__title" id="enamelColorTitle">Выбор цвета эмали</h2>
      <div class="enamel-picker__filters">
        <div class="enamel-picker__catalogs" role="group" aria-label="Каталог цветов"></div>
        <label class="field enamel-picker__search">
          <span class="field__label">Поиск по номеру или названию</span>
          <input type="search" placeholder="Введите номер или название" autocomplete="off" spellcheck="false" autofocus>
        </label>
        <div class="enamel-picker__status" role="status" aria-live="polite"></div>
        <button type="button" class="secondary-button enamel-picker__retry" hidden>Повторить загрузку</button>
      </div>
      <div class="enamel-picker__scroll" tabindex="0" aria-label="Палитра цветов">
        <div class="enamel-picker__grid"></div>
        <button type="button" class="secondary-button enamel-picker__more" hidden>Показать ещё</button>
      </div>
      <div class="enamel-picker__footer">
        <div class="enamel-picker__selection" aria-live="polite">
          <span class="enamel-picker__preview" aria-hidden="true"></span>
          <div class="enamel-picker__selection-text"><span class="field__label">Выбранный цвет</span><strong></strong><span class="enamel-picker__selection-name"></span></div>
          <button type="button" class="enamel-picker__clear">Сбросить</button>
        </div>
        <div class="enamel-picker__actions">
          <button type="button" class="secondary-button" data-enamel-close>Отмена</button>
          <button type="button" class="next-step-button enamel-picker__apply">Выбрать</button>
        </div>
      </div>
    </div>`;
  document.body.append(dialog);
  const $ = (selector) => dialog.querySelector(selector);
  const tabs = $(".enamel-picker__catalogs"), search = $("input"), grid = $(".enamel-picker__grid");
  const scroller = $(".enamel-picker__scroll"), status = $(".enamel-picker__status");
  const more = $(".enamel-picker__more"), retry = $(".enamel-picker__retry");
  const clear = $(".enamel-picker__clear"), apply = $(".enamel-picker__apply");
  for (const { id, label } of [{ id: "all", label: "Все" }, ...catalogs]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "enamel-picker__catalog";
    button.dataset.catalog = id;
    button.textContent = label;
    tabs.append(button);
  }

  function syncField(input) {
    if (!input.readOnly) input.readOnly = true;
    input.classList.add("enamel-picker-trigger");
    input.setAttribute("role", "button");
    input.setAttribute("aria-haspopup", "dialog");
    input.setAttribute("aria-controls", dialog.id);
    const label = input.closest(".field")?.querySelector(".field__label")?.textContent || "Цвет эмали";
    input.setAttribute("aria-label", `${label}: ${input.value || "Выберите цвет"}`);
    input.placeholder = "Выберите цвет";
    const color = findColor(input.value);
    input.classList.toggle("enamel-picker-trigger--color", Boolean(color));
    if (color) input.style.setProperty("--enamel-preview", color.hex);
    else input.style.removeProperty("--enamel-preview");
    // Restored legacy values stay intact even when absent from the catalogs.
  }

  function updateSelection() {
    const entry = findColor(selected);
    const preview = $(".enamel-picker__preview");
    preview.hidden = !entry;
    preview.style.backgroundColor = entry?.hex || "";
    $(".enamel-picker__selection-text strong").textContent = selected || "Не выбран";
    $(".enamel-picker__selection-name").textContent = entry ?
      [names.get(entry.catalog), entry.name].filter(Boolean).join(" · ") : "";
    clear.disabled = !selected;
    // An empty value is allowed (the existing calculator never required a color).
    apply.disabled = !target || selected === target.value;
    grid.querySelectorAll("button[data-code]").forEach((button) => {
      button.setAttribute("aria-pressed", String(normal(button.dataset.code) === normal(selected)));
    });
  }

  function matches(entry, query) {
    if (!query) return true;
    const key = normal(query);
    return !key || entry.search.includes(key) || normal(`${names.get(entry.catalog)} ${entry.code}`).includes(key);
  }

  function results() {
    return catalogs.filter(({ id }) => active === "all" || active === id)
      .flatMap(({ id }) => cache.get(id) || []).filter((entry) => matches(entry, search.value));
  }

  function render(reset = true) {
    if (reset) { visible = PAGE_SIZE; scroller.scrollTop = 0; }
    tabs.querySelectorAll("button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.catalog === active));
    });
    const rows = results();
    const fragment = document.createDocumentFragment();
    for (const entry of rows.slice(0, visible)) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "enamel-picker__color";
      button.dataset.code = entry.code;
      button.setAttribute("aria-label", [entry.code, entry.name, names.get(entry.catalog)].filter(Boolean).join(", "));
      const swatch = document.createElement("span");
      swatch.className = "enamel-picker__swatch";
      swatch.style.backgroundColor = entry.hex;
      swatch.setAttribute("aria-hidden", "true");
      const code = document.createElement("span");
      code.className = "enamel-picker__code";
      code.textContent = entry.code;
      button.append(swatch, code);
      if (entry.name) {
        const name = document.createElement("span");
        name.className = "enamel-picker__name";
        name.textContent = entry.name;
        button.append(name);
      }
      fragment.append(button);
    }
    grid.replaceChildren(fragment);
    more.hidden = rows.length <= visible;
    retry.hidden = loading !== null || !failed.length;
    const failure = failed.length ? `Не удалось загрузить: ${failed.map((id) => names.get(id)).join(", ")}.` : "";
    status.textContent = loading ? "Загрузка цветов…" : [
      rows.length ? `Найдено: ${rows.length.toLocaleString("ru-RU")}` : "Цвета не найдены.", failure,
    ].filter(Boolean).join(" ");
    updateSelection();
  }

  async function refresh() {
    const version = opening;
    const promise = load();
    render();
    await promise;
    if (dialog.open && version === opening) {
      const entry = findColor(selected);
      if (entry && !search.value && active === "all") active = entry.catalog;
      render();
    }
  }

  function isAvailable(input) {
    return input && !input.disabled && finish()?.value === "enamel" && input.getClientRects().length > 0;
  }

  function open(input) {
    if (!isAvailable(input) || dialog.open) return;
    opening++;
    target = input;
    selected = input.value;
    active = findColor(selected)?.catalog || "all";
    search.value = "";
    dialog.showModal();
    refresh();
  }

  function close() { if (dialog.open) dialog.close(); }
  dialog.addEventListener("close", () => {
    opening++;
    const input = target;
    target = null;
    if (isAvailable(input)) input.focus({ preventScroll: true });
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog || event.target.closest("[data-enamel-close]")) close();
  });
  tabs.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-catalog]");
    if (button) { active = button.dataset.catalog; render(); }
  });
  search.addEventListener("input", () => render());
  grid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-code]");
    if (button) { selected = button.dataset.code; updateSelection(); }
  });
  more.addEventListener("click", () => {
    const previous = grid.children.length;
    visible += PAGE_SIZE;
    render(false);
    grid.children[previous]?.focus({ preventScroll: true });
  });
  retry.addEventListener("click", refresh);
  clear.addEventListener("click", () => { selected = ""; updateSelection(); });
  apply.addEventListener("click", () => {
    if (!isCurrentControl(target) || !isAvailable(target)) { close(); return; }
    const input = target;
    if (input.value !== selected) {
      input.value = selected;
      // Same event as the previous text entry: existing recalc/persistence are unchanged.
      input.dispatchEvent(new Event("input", { bubbles: true }));
      syncField(input);
    }
    close();
  });
  document.addEventListener("click", (event) => {
    if (isCurrentControl(event.target)) open(event.target);
  });
  document.addEventListener("keydown", (event) => {
    if (isCurrentControl(event.target) && ["Enter", " "].includes(event.key)) {
      event.preventDefault(); open(event.target);
    }
  });
  root.addEventListener("input", (event) => { if (isCurrentControl(event.target)) syncField(event.target); });
  function syncRestored() {
    const inputs = fields();
    inputs.forEach(syncField);
    if (inputs.some((input) => input.value) && !cache.size && !loading && !failed.length) load();
    if (dialog.open && (!isCurrentControl(target) || !isAvailable(target))) close();
  }
  // The specification restores form HTML and input values in place. Do not retain
  // references to obsolete fields or add controls inside that saved form.
  const observer = new MutationObserver(syncRestored);
  observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["value", "readonly"] });
  syncRestored();
})();
