(() => {
  "use strict";
  const State = window.WoodstockSpecificationState,
    Common = window.WoodstockQuickCommon;
  const $ = (id) => document.getElementById(id);
  const esc = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char],
    );
  const n = (value) =>
    Number.isFinite(value) ? new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 4 }).format(value) : "—";
  const money = (value) =>
    Number.isFinite(value)
      ? new Intl.NumberFormat("ru-RU", {
          style: "currency",
          currency: "RUB",
          maximumFractionDigits: 2,
        }).format(value)
      : "Уточняется";
  // Each displayed monetary line is rounded to kopecks before order summation.
  const moneyCents = (value) =>
    Math.round((value + Math.sign(value) * Number.EPSILON * Math.max(1, Math.abs(value))) * 100);
  const roundMoney = (value) => (Number.isFinite(value) ? moneyCents(value) / 100 : null);
  const join = (values) =>
    values.filter((value) => value !== undefined && value !== null && value !== "").join("\n");
  const uid = () =>
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "position_" + Date.now() + "_" + Math.random().toString(36).slice(2);
  const metadataKey = "woodstockDetailedOrder";
  let records = [],
    otherRecords = [],
    order = {},
    busy = false,
    editorIndex = null,
    editorController = null,
    engineWindow = null,
    pendingEditor = null,
    editingRow = 0;
  const requestedType =
    new URLSearchParams(location.search).get("product") ||
    sessionStorage.getItem("woodstockSpecificationProduct");
  let productType = requestedType === "flooring" ? "flooring" : "plate";
  const expandedCards = new Set();
  let restoringFocus = false,
    sourceRegistry = new Map(),
    editorOriginalRecords = null;
  const pendingChanges = new Set();
  const serviceNames = {
    delivery: "Доставка",
    installation: "Монтаж",
    measurement: "Замер",
    design: "Конструкторские услуги",
    other: "Другое",
  };
  const panelHeaders = [
    "№",
    "Основа",
    "Шпон А / Б",
    "Раскладка",
    "Размеры и количество",
    "Обработка",
    "Площадь, объём, вес основы",
    "Цена с НДС",
    "Сумма с НДС",
    "Примечания и дополнительные параметры",
  ];
  const floorHeaders = [
    "№",
    "Конструкция и шпон",
    "Сортировка и рисунок",
    "Размеры и соединение",
    "Раскладка",
    "Площадь и запас",
    "Покрытие",
    "Цена за м² с НДС",
    "Сумма с НДС",
    "Примечания и дополнительные параметры",
  ];
  const edgeHeaders = [
    "Изделие",
    "Кромка",
    "Ширина / толщина, мм",
    "Торцы",
    "Геометрический метраж, пог. м",
    "Расход / к заказу, пог. м",
    "Цена за пог. м с НДС",
    "Материал с НДС",
    "Кромление с НДС",
  ];
  function persist(next = records) {
    State.write([...otherRecords, ...next]);
    records = next;
    pruneSizeApprovals();
  }
  function status(message) {
    $("pageStatus").textContent = message;
  }
  function saveOrder() {
    const next = { ...order };
    document
      .querySelectorAll("[data-order]")
      .forEach((node) => (next[node.id] = node.type === "checkbox" ? node.checked : node.value));
    if (next.packagingSelect !== order.packagingSelect) {
      next.packagingCostInput = "";
      $("packagingCostInput").value = "";
    }
    try {
      sessionStorage.setItem(metadataKey, JSON.stringify(next));
      order = next;
      renderExtras();
    } catch (error) {
      status("Не удалось сохранить данные заказа: " + error.message);
    }
  }
  function services() {
    return [
      ...(order.packagingSelect ? ["Упаковка: " + order.packagingSelect] : []),
      ...Object.entries(serviceNames)
        .filter(([id]) => order[id])
        .map(([, label]) => label),
    ];
  }
  function packagingState() {
    const selected = Boolean(order.packagingSelect);
    const cost = decimal(order.packagingCostInput);
    const clientCost = cost === null ? null : roundMoney(cost * 1.5);
    const valid =
      selected &&
      cost !== null &&
      Number.isSafeInteger(Math.round(cost * 100)) &&
      Number.isSafeInteger(Math.round(clientCost * 100));
    return {
      selected,
      valid,
      cost: valid ? cost : null,
      clientCost: valid ? clientCost : null,
      partial: selected && !valid,
    };
  }
  function serviceRows() {
    const packaging = packagingState();
    return [
      ...(packaging.selected
        ? [
            [
              "Упаковка: " + order.packagingSelect,
              packaging.valid ? money(packaging.clientCost) : "Уточняется",
            ],
          ]
        : []),
      ...Object.entries(serviceNames)
        .filter(([id]) => order[id])
        .map(([, name]) => [name, "Уточняется"]),
    ];
  }
  function known(record) {
    if (
      record.pricingUnavailable ||
      (editorController &&
        records[editorIndex]?.id === record.id &&
        editorController.result?.()?.pricingUnavailable)
    )
      return null;
    // A partial record with no calculated monetary amount is unknown, not a zero-ruble offer.
    if (inProduction(record)) {
      const materialCost = materialKnown(record);
      return moneyCents(materialCost) !== 0 ? materialCost : null;
    }
    if (editorController && editorIndex !== null && records[editorIndex]?.id === record.id) {
      const live = editorController.result?.();
      const value = live?.finalTotal ?? live?.total ?? null;
      const rounded = roundMoney(value);
      return partial(record) && (!Number.isFinite(rounded) || moneyCents(rounded) === 0) ? null : rounded;
    }
    const value = Number.isFinite(record.specification?.knownTotal)
      ? record.specification.knownTotal
      : Number.isFinite(record.total)
        ? record.total
        : null;
    const rounded = Number.isFinite(value) ? roundMoney(value + edgeDiscount(record).delta) : null;
    return partial(record) && (!Number.isFinite(rounded) || moneyCents(rounded) === 0) ? null : rounded;
  }
  function partial(record) {
    if (sizeApprovalPending(record)) return true;
    if (record.sizes?.some((row) => row.productionFitStatus === "unconfirmed")) return true;
    if (inProduction(record)) return !quoteState().valid || !materialsComplete(record);
    if (editorController && editorIndex !== null && records[editorIndex]?.id === record.id) {
      const live = editorController.result?.();
      return (
        !live || (productType === "plate" ? !live.priceCalculationComplete : !Number.isFinite(live.total))
      );
    }
    return record.pricingPartial === true || !Number.isFinite(record.total);
  }
  // Production quote belongs to the order and is never allocated to individual rows.
  const productionReason = (reason) =>
    /^(Стоимость производства|Основа и производственные операции|Работа с толстым шпоном|Операция кромления:|Калибровка:|Фаска:|Финишное покрытие|Присадка:|Интегрированная ручка:)/.test(
      reason,
    );
  const productionEligible = (record) => record.productType === "plate";
  const productionRequired = (record) =>
    productionEligible(record) &&
    (record.productionCosts?.some((q) => q.required) || record.requiresProductionCost);
  function sizeApprovalsFor(record) {
    return record.productType === "plate"
      ? (record.sizes || []).filter((row) => row.sizeApproval?.required)
      : [];
  }
  function sizeApprovalKey(record, row) {
    return JSON.stringify([record.id, row.position, row.sizeApproval.signature]);
  }
  function sizeApprovalPending(record) {
    return sizeApprovalsFor(record).some(
      (row) => !(order.sizeApprovals || []).includes(sizeApprovalKey(record, row)),
    );
  }
  function pruneSizeApprovals() {
    if (productType !== "plate") return;
    const valid = new Set(
      records.flatMap((record) => sizeApprovalsFor(record).map((row) => sizeApprovalKey(record, row))),
    );
    const previous = order.sizeApprovals || [],
      next = previous.filter((key) => valid.has(key));
    if (next.length !== previous.length) {
      order.sizeApprovals = next;
      sessionStorage.setItem(metadataKey, JSON.stringify(order));
    }
  }
  function productionScope() {
    // When any plate needs a production quote, the request covers the whole
    // plate order, including standard products already priced by the calculator.
    return records.some(productionRequired) ? records.filter(productionEligible) : [];
  }
  function inProduction(record) {
    return productionScope().some((item) => item.id === record.id);
  }
  function publicPlatePriceText(value) {
    return typeof value === "string"
      ? value.replace(/\s*·\s*Прайс[-‑– ]лист[^·»\n;]*?(?=\s*·|»|\n|;|$)/gi, "").trim()
      : value;
  }
  function effectiveWarnings(record) {
    const warnings =
      inProduction(record) && quoteState().valid && materialsComplete(record)
        ? (record.warnings || []).filter(
            (note) =>
              !/ставк|стоимость.*производ|цен.*производ|производственн.*сумм|производственн.*стоим/i.test(
                note,
              ),
          )
        : record.warnings || [];
    return record.productType === "plate" ? [...new Set(warnings.map(publicPlatePriceText))] : warnings;
  }
  function separatelyAddedMaterial(record, item) {
    return (
      (record.calibration?.separatelyPriced && /^Калибровка основы$/.test(item.label)) ||
      /^(Шпон|Чернов|Готовая рубашка)/.test(item.label) ||
      (record.edge?.mode === "separate" && /^Кромка отдельно — материал/.test(item.label))
    );
  }
  function materialParts(record) {
    return (record.specification?.breakdown || []).filter((item) => separatelyAddedMaterial(record, item));
  }
  function materialKnown(record) {
    const subtotal = materialParts(record).reduce(
      (sum, item) => sum + (Number.isFinite(item.value) ? item.value : 0),
      0,
    );
    return roundMoney(subtotal + (record.edge?.mode === "separate" ? edgeDiscount(record).delta : 0));
  }
  function materialsComplete(record) {
    if (record.sizes?.some((row) => row.productionFitStatus === "unconfirmed")) return false;
    const missing = (record.sizes || [])
      .flatMap((row) => row.pendingCosts || [])
      .filter(
        (reason) =>
          !productionReason(reason) &&
          !(record.edge?.mode === "attached" && /^Материал кромки:/.test(reason)),
      );
    return (
      !missing.length &&
      Object.values(record.pricing?.veneer || {})
        .flat()
        .every(
          (item) =>
            Number.isFinite(item.calculatedCost) &&
            !item.condition?.unresolved &&
            !item.condition?.requiresPriceAgreement,
        ) &&
      (record.veneerConsumptions || []).every((item) => Number.isFinite(item.materialCost)) &&
      (record.pricing?.readyShirts || []).every(
        (item) =>
          item.requirementStatus === "calculated" &&
          Number.isFinite(item.materialCost) &&
          !item.priceCondition?.unresolved,
      ) &&
      (record.edge?.mode === "none" ||
        record.edge?.mode === "attached" ||
        !record.edge ||
        ["calculated", "calculated_manual_order_price", "not_required"].includes(
          record.edge.materialPricingStatus,
        ))
    );
  }
  function quoteSignature() {
    // Include the complete production request. Descriptive order/contact edits do not affect it.
    return JSON.stringify({
      version: 2,
      scope: productionScope().map((record) => ({
        id: record.id,
        pricingRevision: record.pricingRevision,
        base: record.baseId,
        thickness: record.baseThickness,
        sides: record.sides,
        materials: record.materialSides,
        layout: record.layoutId,
        layoutB: record.layoutBId,
        sanding: record.sanding,
        calibration: record.calibration,
        finish: record.finishParameters,
        finishByPosition: record.finishByPosition,
        sizes: record.sizes.map((row) => ({
          length: row.length,
          width: row.width,
          quantity: row.quantity,
          manufacturing: row.manufacturingType,
          transition: row.transition,
          comment: row.comment,
          files: row.files,
        })),
        edge: {
          mode: record.edge?.mode,
          type: record.edge?.typeId,
          material: record.edge?.catalogItemId,
          thickness: record.edge?.thicknessMm,
          width: record.edge?.widthMm,
          bevel: record.edge?.bevel,
          meters: record.edge?.meters,
          positions: record.edge?.positionSettings?.map((item) => ({
            position: item.position,
            sides: item.sidesId,
            thickness: item.thicknessMm,
            width: item.widthMm,
            meters: item.calculatedMeters,
          })),
        },
        additionalOperations: record.additionalOperations,
        comment: record.comment,
        files: record.files,
        layoutComment: record.layoutTzComment,
        layoutFiles: record.layoutTzFiles,
      })),
    });
  }
  function decimal(value) {
    const raw = String(value ?? "")
      .trim()
      .replace(/\s/g, "");
    return /^\d+(?:[.,]\d{1,2})?$/.test(raw) ? Number(raw.replace(",", ".")) : null;
  }
  function quoteState() {
    const scope = productionScope(),
      quote = order.productionQuote;
    const valid =
      scope.length > 0 &&
      !!quote &&
      quote.signature === quoteSignature() &&
      quote.cost > 0 &&
      quote.markup >= 0 &&
      Number.isSafeInteger(Math.round(quote.cost * 100)) &&
      Number.isSafeInteger(Math.round(quote.cost * (1 + quote.markup / 100) * 100));
    return {
      scope,
      valid,
      stale: !!quote && !valid,
      cost: valid ? quote.cost : null,
      markup: valid ? quote.markup : null,
      clientCost: valid ? roundMoney(quote.cost * (1 + quote.markup / 100)) : null,
    };
  }
  function renderProduction() {
    const section = $("productionSection");
    if (!section) return;
    const state = quoteState();
    const approvals = records.some((record) => sizeApprovalsFor(record).length);
    section.classList.toggle("is-hidden", productType !== "plate" || (!state.scope.length && !approvals));
    $("productionHeading").textContent = state.scope.length
      ? "Стоимость производства"
      : "Согласование размеров";
    $("productionSubtitle").textContent = state.scope.length
      ? "Общая стоимость производства по всему заказу"
      : "Подтвердите размеры деталей с производством.";
    if (productType !== "plate") return;
    renderRequest();
    $("productionStatus").textContent = !state.scope.length
      ? ""
      : state.valid
        ? "Стоимость подтверждена."
        : state.stale
          ? "Параметры запроса изменились. Подтвердите стоимость повторно."
          : "Введите общую стоимость производства для указанных изделий.";
    $("productionSummary").innerHTML = costLines([
      ["Себестоимость производства", money(state.cost)],
      [
        "Наценка, " + (state.valid ? n(state.markup) : $("productionMarkupInput").value) + "%",
        state.valid ? money(state.clientCost - state.cost) : "Уточняется",
      ],
      ["Производство для клиента", money(state.clientCost)],
    ]);
    document.querySelector(".spec-production-coverage").classList.toggle("is-hidden", !state.scope.length);
    $("confirmProduction").disabled = !!editorController || busy || !state.scope.length;
    $("productionInputs").classList.toggle("is-hidden", !state.scope.length);
    $("productionSummary").classList.toggle("is-hidden", !state.scope.length);
  }
  function edgeEntries() {
    return records.flatMap((record) => {
      const edge = record.edge;
      if (!edge || edge.mode === "none") return [];
      const parts =
        edge.mode === "attached"
          ? (edge.positionSettings || []).filter((item) => item.applies)
          : [{ ...edge, position: null, calculatedMeters: edge.orderedMeters ?? edge.meters }];
      return parts.map((part) => {
        // У кромления каждой детали собственный материал, ширина и тариф в selection.
        // Общие параметры edge нельзя использовать вместо них при разных позициях.
        const selection = part.selection || part;
        const catalog =
          selection.catalogItemId ||
          part.catalogItemId ||
          (edge.mode === "attached" ? null : edge.catalogItemId);
        const width = part.widthMm ?? selection.widthMm ?? edge.widthMm;
        const thickness = part.thicknessMm ?? selection.thicknessMm ?? edge.thicknessMm;
        return {
          record,
          part,
          key: JSON.stringify([
            catalog || [
              selection.displayName || part.displayName || edge.displayName || edge.veneerName,
              selection.typeId || edge.typeId,
              selection.manualOrderPricePerM2 ?? part.manualOrderPricePerM2,
            ],
            width,
            thickness,
          ]),
          catalog,
          customAttached:
            edge.mode === "attached" &&
            Boolean(
              selection.orderedProgram ||
              selection.customOrder ||
              part.orderedProgram ||
              ((selection.orderPosition || part.orderPosition) &&
                !(selection.stockProgram || part.stockProgram)),
            ),
          embeddedExtra: part.minimumExtraMeters || 0,
          standardDiscount:
            (record.sizes || []).find((row) => row.position === part.position)?.standardOrderDiscount || null,
          retailRate: selection.retailPricePerRunningM ?? part.retailPricePerRunningM,
          meters: part.calculatedMeters || 0,
          originalRate:
            selection.pricePerRunningM ??
            part.pricePerRunningM ??
            (edge.mode === "attached" ? null : edge.pricePerRunningM),
          levels: selection.volumePriceLevels ?? part.volumePriceLevels ?? edge.volumePriceLevels,
          ranges: selection.volumePriceRanges ?? part.volumePriceRanges ?? edge.volumePriceRanges,
        };
      });
    });
  }
  function edgeDiscount(record) {
    const all = edgeEntries(),
      entries = all
        .filter((entry) => entry.record.id === record.id)
        .map((entry) => {
          const total = all
            .filter((other) => other.key === entry.key && other.catalog)
            .reduce((sum, other) => sum + other.meters, 0);
          const range = entry.ranges?.find(
            (range) =>
              (range.minExclusive ? total > range.minRunningM : total >= range.minRunningM) &&
              (range.maxRunningM === null ||
                range.maxRunningM === undefined ||
                (range.maxExclusive ? total < range.maxRunningM : total <= range.maxRunningM)),
          );
          const volume = range ? entry.levels?.[range.id] : null;
          const retailRate = Number.isFinite(entry.retailRate) ? entry.retailRate : entry.originalRate;
          const rate = entry.standardDiscount
            ? retailRate * (1 - entry.standardDiscount.percent / 100)
            : entry.catalog && Number.isFinite(volume) && Number.isFinite(entry.originalRate)
              ? Math.min(volume, entry.originalRate)
              : entry.originalRate;
          const group = all.filter((other) => other.key === entry.key);
          const groupMeters = group.reduce((sum, other) => sum + other.meters, 0);
          // Charge the order minimum once, then remove any minimum already included
          // by the individual calculators. Work meters are never changed here.
          const extra =
            entry.customAttached && group.find((other) => other.customAttached) === entry
              ? Math.max(50 - groupMeters, 0)
              : 0;
          return {
            ...entry,
            rate,
            total,
            minimumExtraMeters: extra,
            billableMeters: entry.meters + extra,
            condition: rate < entry.originalRate ? range : null,
            delta:
              Number.isFinite(rate) && Number.isFinite(entry.originalRate)
                ? roundMoney(
                    entry.standardDiscount
                      ? (extra - entry.embeddedExtra) * rate
                      : entry.meters * (rate - entry.originalRate) +
                          extra * rate -
                          entry.embeddedExtra * entry.originalRate,
                  )
                : 0,
          };
        });
    return { entries, delta: entries.reduce((sum, entry) => sum + entry.delta, 0) };
  }
  function effectiveEdge(record) {
    const edge = record.edge;
    if (!edge || edge.mode === "none") return edge;
    const discount = edgeDiscount(record),
      rates = [...new Set(discount.entries.map((entry) => entry.rate))];
    return {
      ...edge,
      materialCost: Number.isFinite(edge.materialCost)
        ? roundMoney(
            discount.entries.reduce((sum, entry) => sum + (entry.billableMeters || 0) * (entry.rate || 0), 0),
          )
        : null,
      pricePerRunningM: rates.length === 1 ? rates[0] : null,
      positionSettings: edge.positionSettings?.map((item) => {
        const entry = discount.entries.find((entry) => entry.part.position === item.position);
        return {
          ...item,
          billableMeters: entry?.billableMeters ?? item.calculatedMeters,
          minimumExtraMeters: entry?.minimumExtraMeters ?? 0,
          pricePerRunningM: entry?.rate ?? item.selection?.pricePerRunningM ?? item.pricePerRunningM,
        };
      }),
      operationPricingStatus:
        inProduction(record) && quoteState().valid
          ? "included_in_production_quote"
          : edge.operationPricingStatus,
    };
  }
  function productionRows() {
    const state = quoteState();
    return state.scope.length
      ? [
          [
            "Производственный запрос",
            state.scope.map((record) => "Изделие " + (records.indexOf(record) + 1)).join(", "),
          ],
          ["Себестоимость производства с НДС", money(state.cost)],
          ["Наценка", state.valid ? n(state.markup) + "%" : "Уточняется"],
          ["Производство для клиента с НДС", money(state.clientCost)],
          ["Статус", state.valid ? "Подтверждено" : "Требуется подтверждение стоимости производства"],
        ]
      : [];
  }

  function edgeMinimumIssues() {
    const groups = new Map();
    records
      .filter((record) => record.productType === "plate" && record.edge?.mode === "separate")
      .forEach((record) => {
        const edge = record.edge;
        // Only exactly matching roll products share a minimum; panel edging is outside this check.
        const key = JSON.stringify([
          edge.catalogItemId || record.id,
          edge.typeId,
          edge.widthMm,
          edge.thicknessMm,
        ]);
        const group = groups.get(key) || {
          meters: 0,
          name: edge.displayName || edge.veneerName || edge.name || "Кромка",
          width: edge.widthMm,
          thickness: edge.thicknessMm,
        };
        group.meters += Number(edge.orderedMeters ?? edge.meters) || 0;
        groups.set(key, group);
      });
    return [...groups.values()]
      .filter((group) => group.meters < 50 - 1e-9)
      .map(
        (group) =>
          group.name +
          " · " +
          n(group.width) +
          " × " +
          n(group.thickness) +
          " мм: " +
          n(group.meters) +
          " пог. м из минимальных 50 пог. м.",
      );
  }
  function totals() {
    if (records.some(sizeApprovalPending)) return { total: null, vat: null, partial: true };
    if (
      records.some((record) => record.pricingUnavailable) ||
      editorController?.result?.()?.pricingUnavailable
    )
      return { total: null, vat: null, partial: true };
    const values = records.map(known).filter(Number.isFinite);
    const quote = quoteState(),
      packaging = packagingState();
    // Sum only already rounded order lines in integer kopecks.
    const cents =
      values.reduce((sum, value) => sum + moneyCents(value), 0) +
      (quote.valid ? moneyCents(quote.clientCost) : 0) +
      (packaging.valid ? moneyCents(packaging.clientCost) : 0);
    const hasKnownAmount = values.length > 0 || quote.valid || packaging.valid;
    const total = hasKnownAmount ? cents / 100 : null;
    const vats = records.map((record, index) =>
      editorController && index === editorIndex
        ? (editorController.result?.()?.vat ?? null)
        : (record.specification?.knownVat ?? record.vat),
    );
    // VAT is included in the rounded gross total, not added on top.
    const vat =
      productType === "plate"
        ? hasKnownAmount
          ? roundMoney((total * 0.22) / 1.22)
          : null
        : records.length && values.length === records.length && vats.every(Number.isFinite)
          ? roundMoney(
              vats.reduce((sum, value) => sum + value, 0) +
                (packaging.valid ? (packaging.clientCost * 0.22) / 1.22 : 0),
            )
          : null;
    return {
      total,
      vat,
      partial:
        records.some(partial) ||
        packaging.partial ||
        Object.keys(serviceNames).some((id) => order[id]) ||
        edgeMinimumIssues().length > 0,
    };
  }
  function table(headers, rows, classes = "") {
    return (
      '<div class="spec-table-wrap"><table class="spec-table ' +
      classes +
      '"><thead><tr>' +
      headers.map((value) => '<th scope="col">' + esc(value) + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows
        .map((row) => "<tr>" + row.map((value) => "<td>" + esc(value ?? "—") + "</td>").join("") + "</tr>")
        .join("") +
      "</tbody></table></div>"
    );
  }
  function material(side, fallback) {
    return side
      ? join([
          side.displayName || side.name,
          side.pricePositionName && side.pricePositionName !== (side.displayName || side.name)
            ? "Сорт: " + side.pricePositionName
            : "",
          side.article ? "Артикул: " + side.article : "",
          side.typeName,
          Number.isFinite(side.thicknessMm) ? n(side.thicknessMm) + " мм" : "",
        ])
      : fallback || "—";
  }
  function additionalOperationText(record, row) {
    if (row && row.manufacturingType !== "exact") return "";
    const ops = record.additionalOperations || {};
    return join([
      ops.boring ? "Присадка: по чертежу" : "",
      ops.integratedHandle ? "Интегрированная ручка: да" : "",
      ops.boring && ops.files?.length ? "Чертёж: " + ops.files.join(", ") : "",
    ]);
  }
  function panelCells(record, row, label) {
    const delta = edgeDiscount(record)
      .entries.filter((entry) => entry.part.position === row.position)
      .reduce((sum, entry) => sum + entry.delta, 0);
    row = {
      ...row,
      knownSubtotal: Number.isFinite(row.knownSubtotal) ? row.knownSubtotal + delta : row.knownSubtotal,
      knownPricePerPiece: Number.isFinite(row.knownPricePerPiece)
        ? row.knownPricePerPiece + delta / row.quantity
        : row.knownPricePerPiece,
      knownPricePerM2: Number.isFinite(row.knownPricePerM2)
        ? row.knownPricePerM2 + delta / row.area
        : row.knownPricePerM2,
    };
    const edge = effectiveEdge(record) || {},
      attached =
        edge.mode === "attached"
          ? edge.positionSettings?.find((item) => item.position === row.position)
          : null;
    const tech = record.technologicalOperations || {};
    const finish =
      record.finishByPosition?.find((item) => item.position === row.position)?.summary ||
      record.finish ||
      "—";
    const price = (value) =>
      record.pricingUnavailable
        ? "Уточняется"
        : inProduction(record)
          ? "Производство общей суммой; материалы — в итоге изделия"
          : money(value) + (row.pricingPartial && Number.isFinite(value) ? " *" : "");
    const weightText =
      record.specification?.sizes?.[record.sizes.findIndex((item) => item.position === row.position)]?.find(
        ([key]) => key === "Расчётный вес основы, кг",
      )?.[1] || "—";
    const volume = record.specification?.sizes?.[
      record.sizes.findIndex((item) => item.position === row.position)
    ]?.find(([key]) => key === "Объём, м³")?.[1];
    return [
      label,
      join([
        record.productKind?.name,
        record.base,
        "Основа: " + record.baseThickness + " мм",
        record.calibration?.enabled
          ? "После калибровки: " + n(record.calibration.baseThicknessAfterCalibrationMm) + " мм"
          : "",
      ]),
      join([
        "А: " + material(record.materialSides?.A, record.veneerA),
        "Б / оборот: " +
          (record.sides === 2 ? material(record.materialSides?.B, record.sideB) : record.sideB),
        "Фанеровка: " + record.sides + " ст.",
      ]),
      join([
        "А: " + (record.layout || "—"),
        "Б: " + (record.layoutB || "—"),
        record.veneerCut ? "Рисунок А: " + record.veneerCut : "",
        record.veneerBCut ? "Рисунок Б: " + record.veneerBCut : "",
      ]),
      join([n(row.length) + " × " + n(row.width) + " мм", n(row.quantity) + " шт.", row.classificationName]),
      join([
        "Шлифовка: " + (record.sanding ? "да" : "нет"),
        "Финиш: " + finish,
        attached?.applies
          ? "Кромка: " +
            (attached.sidesName || attached.sides || attached.sidesId || "—") +
            " · " +
            n(attached.calculatedMeters) +
            " пог. м"
          : edge.mode === "separate"
            ? "Кромка отдельно"
            : "Кромка: нет",
        edge.bevel ? "Фаска на кромке: да" : "",
        tech.calibration
          ? tech.calibrationRequiresProductionCost
            ? "Калибровка: входит в общую стоимость от производства"
            : "Калибровка: да"
          : "",
        row.cleanCuttingRequired ? "Чистовой припил: да" : "",
        tech.gluing ? "Проклейка основы: да" : "",
        row.transition ? "Переход рисунка: да" : "",
        additionalOperationText(record, row),
        row.comment ? "Комментарий: " + row.comment : "",
        row.files?.length ? "Файлы: " + row.files.join(", ") : "",
      ]),
      join([n(row.area) + " м²", "Объём: " + (volume || "—") + " м³", "Вес основы: " + weightText + " кг"]),
      inProduction(record)
        ? "Производство — общей суммой"
        : price(row.knownPricePerPiece ?? row.pricePerPiece) +
          " / шт.\n" +
          price(row.knownPricePerM2 ?? row.pricePerM2) +
          " / м²",
      inProduction(record) ? "Материалы — в итоге изделия" : price(row.knownSubtotal ?? row.total),
      remainingParameters(record, row),
    ];
  }
  function floorCells(record, label) {
    return [
      label,
      join([
        record.base,
        "Нижний слой: " + n(record.baseThickness) + " мм",
        "Верхний слой: " + (record.topLayer || "—"),
        "Общая толщина: " + n(record.totalThickness) + " мм",
        record.species,
        record.materialType,
      ]),
      join([record.sorting, record.patternType]),
      join([
        n(record.length) + " × " + n(record.width) + " мм",
        "Соединение: " + (record.connection || "—"),
        "Фаска: " + (record.chamfer || "—"),
      ]),
      join([
        record.patternName,
        Number.isFinite(record.angle) ? "Торцевой рез: " + n(record.angle) + "°" : "",
        record.customPatternDescription,
        record.customPatternFile?.length
          ? "Файлы: " + record.customPatternFile.map((file) => file.name || file).join(", ")
          : "",
      ]),
      join([
        "Помещение: " + n(record.baseArea) + " м²",
        "Запас: " + n(record.wastePercent) + "%",
        "К расчёту: " + n(record.areaWithWaste) + " м²",
      ]),
      join([record.coatingName, Number.isFinite(record.gloss) ? "Блеск: " + n(record.gloss) + "%" : ""]),
      money(record.finalUnitPrice),
      money(record.total),
      remainingParameters(record),
    ];
  }
  function productRows(type) {
    return records.flatMap((record, index) =>
      record.productType === type
        ? type === "flooring"
          ? [{ cells: floorCells(record, String(index + 1)), index, row: 0 }]
          : record.sizes.map((row, rowIndex) => ({
              cells: panelCells(record, row, index + 1 + "." + (row.position ?? rowIndex + 1)),
              index,
              row: rowIndex,
            }))
        : [],
    );
  }
  function edgeRows() {
    return records.flatMap((record, index) => {
      const edge = effectiveEdge(record);
      if (!edge || edge.mode === "none") return [];
      const base = [
        String(index + 1),
        join([edge.typeName, edge.displayName || edge.veneerName || edge.name, edge.comment]),
        n(edge.widthMm) + " / " + (edge.thicknessApplicable ? n(edge.thicknessMm) : "—"),
      ];
      const rows = [];
      if (edge.mode === "attached") {
        (edge.positionSettings || [])
          .filter((item) => item.applies)
          .forEach((item) =>
            rows.push([
              index + 1 + "." + item.position,
              join([edge.typeName, edge.displayName || edge.veneerName || edge.name, edge.comment]),
              n(item.widthMm ?? edge.widthMm) + " / " + n(item.thicknessMm ?? edge.thicknessMm),
              item.sidesName || item.sides || item.sidesId || "—",
              n(item.geometricMeters),
              join([
                n(item.billableMeters ?? item.calculatedMeters),
                item.minimumExtraMeters > 0 ? "Минимум 50 пог. м одинаковой заказной кромки по заказу" : "",
              ]),
              money(item.pricePerRunningM ?? item.selection?.pricePerRunningM ?? edge.pricePerRunningM),
              "В составе итога ниже",
              "В составе итога ниже",
            ]),
          );
      }
      rows.push([
        ...base,
        edge.mode === "attached" ? "Итого по изделию" : edge.sides || "—",
        n(edge.geometricMeters),
        join([
          n(edge.orderedMeters ?? edge.meters ?? edge.calculatedMeters),
          edge.manuallyAdjusted ? "Ручная корректировка" : "Автоматически",
        ]),
        money(edge.pricePerRunningM),
        inProduction(record) && edge.mode === "attached"
          ? quoteState().valid
            ? "В стоимости производства"
            : "Уточняется"
          : money(edge.materialCost),
        edge.operationPricingStatus === "included_in_production_quote"
          ? "В стоимости производства"
          : edge.operationPricingStatus === "not_required"
            ? "Не требуется"
            : money(edge.operationCost),
      ]);
      return rows;
    });
  }
  function conditions() {
    return records.flatMap((record, index) => {
      const prefix = String(index + 1),
        rows = [];
      edgeDiscount(record)
        .entries.filter(
          (entry) => entry.condition && !(inProduction(record) && record.edge?.mode === "attached"),
        )
        .forEach((entry) =>
          rows.push([
            prefix,
            "Материал кромки",
            publicPlatePriceText(entry.condition.name),
            "Общий метраж " + n(entry.total) + " пог. м",
            money(entry.rate) + " / пог. м",
          ]),
        );
      edgeDiscount(record)
        .entries.filter((entry) => entry.minimumExtraMeters > 0)
        .forEach((entry) =>
          rows.push([
            prefix,
            "Материал заказной кромки",
            "Минимальная партия 50 пог. м",
            "Расход по заказу " +
              n(
                edgeEntries()
                  .filter((other) => other.key === entry.key)
                  .reduce((sum, other) => sum + other.meters, 0),
              ) +
              " пог. м",
            inProduction(record)
              ? "Учтено в запросе производству"
              : "Учтено в цене материала; работа — без запаса",
          ]),
        );
      if (record.productType === "flooring") {
        if (record.discountPercent)
          rows.push([
            prefix,
            "Изделие",
            record.pricingTier?.name || "Скидка",
            n(record.discountPercent) + "%",
            money(record.discountAmount),
          ]);
        (record.markups || [])
          .filter((item) => item.percent)
          .forEach((item) =>
            rows.push([
              prefix,
              "Изделие",
              item.name || item.label || item.id,
              n(item.percent) + "%",
              "Учтено в цене",
            ]),
          );
      } else {
        const pricing = record.pricing || {};
        (inProduction(record) ? [] : pricing.standardOrderDiscounts || []).forEach((item) =>
          rows.push([
            prefix + "." + item.position,
            "Стандартная плита под заказ",
            pricing.clientConditionName,
            n(item.percent) + "% от розничной стоимости изделия",
            money(item.finalTotal),
          ]),
        );
        Object.entries(pricing.veneer || {}).forEach(([side, items]) =>
          (Array.isArray(items) ? items : []).forEach((item) => {
            const condition = item.condition;
            if (
              condition &&
              condition.id !== "retail" &&
              !(pricing.standardOrderDiscounts?.length && item.pricingMode === "standard")
            )
              rows.push([
                prefix,
                "Шпон " + side,
                condition.name,
                "Цена: " + money(item.finalPricePerM2) + " / м²",
                condition.unresolved ? "Требует уточнения" : "Учтено в цене",
              ]);
          }),
        );
        (inProduction(record) ? [] : pricing.mdf || [])
          .filter((item) => item.conditionId !== "retail")
          .forEach((item) =>
            rows.push([
              prefix,
              "Основа " + item.size,
              item.conditionName,
              n(item.actualConditionPercent) + "%",
              money(item.actualConditionPricePerSheet) + " / лист",
            ]),
          );
        (inProduction(record) ? [] : pricing.baseRates || [])
          .filter(
            (item) =>
              (item.conditionId !== "retail" || item.actualDiscountPercent) &&
              !pricing.standardOrderDiscounts?.some((discount) => discount.position === item.position),
          )
          .forEach((item) =>
            rows.push([
              prefix + (item.position ? "." + item.position : ""),
              item.component,
              item.conditionName,
              n(item.actualDiscountPercent) + "%",
              money(item.finalRatePerM2) + " / м²",
            ]),
          );
        const edge = record.edge;
        if (
          edge?.priceCondition &&
          edge.priceCondition.id !== "retail" &&
          !(inProduction(record) && edge.mode === "attached")
        )
          rows.push([
            prefix,
            "Кромка",
            publicPlatePriceText(edge.priceCondition.name),
            "Цена: " + money(edge.pricePerRunningM) + " / пог. м",
            "Учтено в цене",
          ]);
      }
      return rows;
    });
  }
  function supplemental(record) {
    const rows = [...(record.specification?.characteristics || [])].filter(
      ([key]) => record.productType !== "plate" || !/^Источник цены/i.test(key),
    );
    if (
      record.layoutTzComment &&
      !rows.some(([key]) => ["Комментарий к раскладке", "Требования к раскладке"].includes(key))
    )
      rows.push(["Комментарий к раскладке", record.layoutTzComment]);
    if (record.layoutTzFiles?.length && !rows.some(([key]) => key === "Файлы к раскладке"))
      rows.push(["Файлы к раскладке", record.layoutTzFiles.join(", ")]);
    if (record.comment && !rows.some(([key]) => key === "Комментарий"))
      rows.push(["Комментарий", record.comment]);
    if (record.files?.length && !rows.some(([key]) => ["Файлы", "Файлы к позиции"].includes(key)))
      rows.push(["Файлы", record.files.map((file) => file.name || file).join(", ")]);
    return rows;
  }
  function remainingParameters(record, row) {
    const details = supplemental(record);
    const shown =
      record.productType === "flooring"
        ? /^(Нижний слой|Верхний слой|Толщина|Порода дерева|Наименование|Тип шпона|Тип рисунка|Сортировка|Ширина|Длина|Наличие фаски|Тип соединения|Раскладка|Угол торцевого реза|Описание раскладки|Файлы индивидуальной раскладки|Итого к расчёту|Площадь помещения|Запас на укладку|Финишное покрытие|Степень блеска|Цена за м² с НДС)$/
        : /^(Тип шпона|Толщина|Тип рисунка|Раскладка|Основа|Толщина основы|Фанерованные стороны|Сторона А|Лицевая сторона|Тип шпона стороны А|Тип шпона лицевой стороны|Толщина шпона стороны А|Толщина шпона лицевой стороны|Тип рисунка стороны А|Тип рисунка лицевой стороны|Раскладка А|Раскладка Б|Сторона Б|Обратная сторона|Материал стороны Б|Материал обратной стороны|Порода на обратной стороне|Тип шпона стороны Б|Тип шпона обратной стороны|Толщина материала стороны Б|Толщина материала обратной стороны|Тип рисунка стороны Б|Тип рисунка обратной стороны|Шлифовка|Финишное покрытие|Кромка|Стороны кромления|Ширина кромки|Толщина кромки|Калибровка|Чистовой припил|Проклейка основы|Фаска на кромке)$/;
    return join(
      details
        .filter(
          ([key, value]) =>
            !["Сорт", "Позиция прайса (сорт)"].includes(key) ||
            ![
              record.veneerA,
              record.sideB,
              record.materialSides?.A?.name,
              record.materialSides?.B?.name,
            ].includes(value),
        )
        .filter(
          ([key]) =>
            !shown.test(key) &&
            !/^Геометрический метраж кромки|^Расход кромки|^Метраж к заказу|^Расчётный метраж кромки|^Кромка · Позиция/.test(
              key,
            ),
        )
        .filter(
          ([key]) =>
            !/^Финиш · Позиция/.test(key) || Number(key.match(/Позиция\s+(\d+)/)?.[1]) === row?.position,
        )
        .map(([key, value]) => key + ": " + value),
    );
  }
  function actionButton(action, label, index, row) {
    return (
      '<button class="secondary-button" type="button" data-action="' +
      action +
      '" data-index="' +
      index +
      '" data-row="' +
      row +
      '"' +
      (busy ? " disabled" : "") +
      ">" +
      label +
      "</button>"
    );
  }
  function parameterList(rows) {
    return (
      '<dl class="spec-parameters">' +
      rows
        .filter(([, value]) => value !== undefined && value !== null && value !== "")
        .map(([label, value]) => "<div><dt>" + esc(label) + "</dt><dd>" + esc(value) + "</dd></div>")
        .join("") +
      "</dl>"
    );
  }
  function costLines(rows) {
    return rows
      .map(
        ([label, value, note]) =>
          '<div class="spec-money-line"><span>' +
          esc(label) +
          (note ? "<small>" + esc(note) + "</small>" : "") +
          "</span><strong>" +
          esc(value ?? "Уточняется") +
          "</strong></div>",
      )
      .join("");
  }
  function rollCost(record) {
    return record.edge?.mode === "separate" && !record.pricingUnavailable
      ? effectiveEdge(record)?.materialCost
      : null;
  }
  function productDisplayCost(record) {
    const value = known(record),
      edge = rollCost(record);
    return Number.isFinite(value) && Number.isFinite(edge) ? roundMoney(value - edge) : value;
  }
  // Display-only labels use the saved calculation parameters, never an inferred product purpose.
  function specificationTitle(record) {
    if (!record) return "Новая позиция";
    if (record.productType === "flooring") return record.species || "Инженерная доска";
    const base =
      record.title ||
      [record.base, record.baseThickness != null ? record.baseThickness + " мм" : ""]
        .filter(Boolean)
        .join(" ");
    const face = record.materialSides?.A?.displayName || record.materialSides?.A?.name || record.veneerA;
    return [base, face].filter(Boolean).join(" · ") || "Плитное изделие";
  }
  function thicknessLabel(value) {
    if (value === null || value === undefined || value === "") return "";
    return typeof value === "number"
      ? n(value) + " мм"
      : /\s*мм\s*$/i.test(String(value))
        ? String(value)
        : String(value).replace(".", ",") + " мм";
  }
  function positionSubtitle(record) {
    if (!record) return "";
    if (record.productType === "flooring") {
      const size = [
        Number.isFinite(record.length) ? "Длина " + n(record.length) + " мм" : "",
        Number.isFinite(record.width) ? "Ширина " + n(record.width) + " мм" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return [
        record.patternName,
        thicknessLabel(record.totalThickness) ? "Общая толщина " + thicknessLabel(record.totalThickness) : "",
        size,
      ]
        .filter(Boolean)
        .join(" · ");
    }
    const sizes = record.sizes || [];
    const kinds = [...new Set(sizes.map(manufacturingLabel).filter(Boolean))];
    const thickness = thicknessLabel(record.materialSides?.A?.thicknessMm ?? record.veneerThickness);
    const face = record.materialSides?.A?.displayName || record.materialSides?.A?.name || record.veneerA || "";
    const hasThickness = thickness && face.replace(/\./g, ",").includes(thickness.replace(/\./g, ","));
    return [
      kinds.length === 1 ? kinds[0] : kinds.length > 1 ? "Разные типы изготовления" : "",
      thickness && !hasThickness
        ? (record.materialType === "ready_shirt" ? "Толщина лицевой рубашки " : "Лицевой шпон ") + thickness
        : "",
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function manufacturingLabel(row) {
    return (
      {
        standard: "Стандартная панель",
        allowance20: "Нестандартный полуфабрикат",
        exact: "Деталь в чистовой размер",
      }[row.manufacturingType] || ""
    );
  }
  function overviewMetrics(metrics) {
    return (
      '<div class="spec-metric-grid">' +
      metrics
        .map(
          ([label, value]) => "<div><span>" + esc(label) + "</span><strong>" + esc(value) + "</strong></div>",
        )
        .join("") +
      "</div>"
    );
  }
  function positionOverview(record, index) {
    if (!record) return "";
    if (record.productType === "flooring") {
      const metrics = [
        ["Площадь помещения", Number.isFinite(record.baseArea) ? n(record.baseArea) + " м²" : "—"],
        ["Запас на укладку", Number.isFinite(record.wastePercent) ? n(record.wastePercent) + "%" : "—"],
        ["Итого к расчёту", Number.isFinite(record.areaWithWaste) ? n(record.areaWithWaste) + " м²" : "—"],
        ["Цена за м² с НДС", money(record.finalUnitPrice)],
      ];
      return (
        '<div class="spec-position-overview spec-floor-overview">' +
        metrics
          .map(
            ([label, value]) =>
              "<div><span>" + esc(label) + "</span><strong>" + esc(value) + "</strong></div>",
          )
          .join("") +
        "</div>"
      );
    }
    const sizes = record.sizes || [],
      quantity = sizes.reduce((sum, row) => sum + Number(row.quantity || 0), 0),
      area = sizes.reduce((sum, row) => sum + Number(row.area || 0), 0);
    const entries = sizes
      .map((row, i) => {
        const metrics = [
          ["Размер, мм", n(row.length) + " × " + n(row.width)],
          ["Количество", n(row.quantity) + " шт."],
          ["Площадь", n(row.area) + " м²"],
        ];
        return (
          '<div class="spec-size-overview">' +
          (sizes.length > 1
            ? '<p class="spec-size-caption">Размер ' +
              (row.position ?? i + 1) +
              (manufacturingLabel(row) ? " · " + esc(manufacturingLabel(row)) : "") +
              "</p>"
            : "") +
          overviewMetrics(metrics) +
          "</div>"
        );
      })
      .join("");
    return (
      '<div class="spec-position-overview spec-panel-overview">' +
      entries +
      (sizes.length > 1
        ? '<p class="spec-overview-total">Итого: <strong>' +
          esc(n(quantity)) +
          " шт. · " +
          esc(n(area)) +
          " м²</strong></p>"
        : "") +
      "</div>"
    );
  }
  function priceDetails(record, index) {
    if (record.productType === "flooring") {
      const rows = [["Розничная цена", money(record.catalogPrice) + " / м²"]];
      if (record.discountPercent) {
        const label = record.pricingTier?.name || "Скидка";
        rows.push([
          label.replace(/\s*\d+(?:[.,]\d+)?\s*%\s*$/, "").trim() || "Скидка",
          "−" + n(record.discountPercent) + "%",
        ]);
      }
      (record.markups || [])
        .filter((item) => item.percent)
        .forEach((item) => rows.push([item.name || item.label || item.id, "+" + n(item.percent) + "%"]));
      rows.push(
        ["Цена с учётом условий", money(record.finalUnitPrice) + " / м²"],
        ["Метраж к расчёту", n(record.areaWithWaste) + " м²"],
        ["Итого с НДС", money(record.total)],
      );
      return costLines(rows);
    }
    const shared = inProduction(record);
    const items = (shared ? materialParts(record) : record.specification?.breakdown || []).filter(
      (item) => !(record.edge?.mode === "separate" && /^Кромка отдельно — материал/.test(item.label)),
    );
    const rows = items.map((item) => [item.label, breakdownValue(record, item)]);
    if (record.edge?.mode !== "separate" && edgeDiscount(record).delta && !shared)
      rows.push(["Корректировка стоимости кромки", money(edgeDiscount(record).delta)]);
    if (shared)
      rows.push([
        "Производственные работы и основа",
        quoteState().valid ? "Учтены общей суммой" : "Уточняются",
      ]);
    const applied = conditions().filter(
      (row) =>
        String(row[0]).split(".")[0] === String(index + 1) &&
        !(record.edge?.mode === "separate" && /кромк/i.test(row[1])),
    );
    let markup = costLines(rows);
    if (applied.length)
      markup +=
        '<h4 class="spec-price-subhead">Применённые условия</h4>' +
        costLines(applied.map((row) => [row[1] + " · " + row[2], row[4], row[3]]));
    if (record.specification?.unallocatedCost && record.edge?.mode !== "separate")
      markup +=
        '<p class="field__note">Общие затраты ' +
        money(record.specification.unallocatedCost) +
        " учтены в расчёте; по размерам не распределены.</p>";
    markup += costLines([
      [
        shared ? "Материалы изделия" : partial(record) ? "Рассчитанная часть" : "Итого с НДС",
        money(productDisplayCost(record)),
      ],
    ]);
    return markup;
  }
  function positionStatus(record) {
    const shared = inProduction(record),
      quote = quoteState(),
      incomplete = partial(record),
      amount = productDisplayCost(record);
    const requiresQuote = shared && !quote.valid;
    const label = shared
      ? "Материалы изделия; производство отдельно"
      : incomplete && Number.isFinite(amount)
        ? "Рассчитанная часть с НДС"
        : "";
    const price =
      "<strong>" + money(amount) + "</strong>" + (label ? "<small>" + esc(label) + "</small>" : "");
    const warnings = [...effectiveWarnings(record)];
    const reasons = requiresQuote ? requestReasons(record) : [];
    const pending = (record.sizes || [])
      .flatMap((row) => row.pendingCosts || [])
      .filter((reason) => !shared || !productionReason(reason))
      .map((reason) => (record.productType === "plate" ? publicPlatePriceText(reason) : reason));
    const notes = [...new Set([...warnings, ...(incomplete ? pending : [])])].filter(
      (note) => !reasons.includes(note),
    );
    const warningTitle = requiresQuote
      ? "Требуется стоимость от производства"
      : incomplete
        ? "Расчёт требует уточнения"
        : "";
    let notice = "";
    if (warningTitle || notes.length || reasons.length) {
      notice =
        '<div class="spec-card-notices">' +
        (warningTitle
          ? '<div class="spec-card-warning"><strong>' +
            esc(warningTitle) +
            "</strong>" +
            reasons.map((reason) => "<p>" + esc(reason) + "</p>").join("") +
            "</div>"
          : "") +
        notes.map((note) => '<p class="field__note">' + esc(note) + "</p>").join("") +
        "</div>";
    }
    return { price, notice };
  }
  function refreshPositionStatuses() {
    document.querySelectorAll("[data-spec-record]").forEach((card) => {
      const record = records[Number(card.dataset.specRecord)];
      if (!record) return;
      const state = positionStatus(record);
      card.querySelector("[data-position-price]").innerHTML = state.price;
      card.querySelector("[data-position-notice]").innerHTML = state.notice;
      const priceBody = card.querySelector("[data-position-cost]");
      if (priceBody) priceBody.innerHTML = priceDetails(record, Number(card.dataset.specRecord));
    });
  }
  function productTools(record, index) {
    return (
      actionButton("edit", "Редактировать", index, 0) +
      (record.productType === "flooring" || record.sizes.length === 1
        ? actionButton("duplicate", "Дублировать", index, 0) + actionButton("delete", "Удалить", index, 0)
        : "")
    );
  }
  function rollCard(record, index) {
    const edge = effectiveEdge(record),
      key = record.id + "-roll",
      meters = edge.orderedMeters ?? edge.meters ?? edge.calculatedMeters;
    const detail =
      parameterList([
        ["Материал", edge.displayName || edge.veneerName || edge.name],
        ["Тип кромки", edge.typeName],
        ["Ширина / толщина", n(edge.widthMm) + " × " + n(edge.thicknessMm) + " мм"],
        ["Метраж к заказу", n(meters) + " пог. м"],
        ["Цена за пог. м с НДС", money(edge.pricePerRunningM)],
        ["Комментарий", edge.comment],
      ]) +
      '<p class="field__note">Кромка поставляется отдельно в рулоне. Стоимость входит в итог заказа один раз; работы по облицовке деталей не заказываются.</p>';
    return (
      '<article class="spec-position spec-roll-card"><div class="spec-position-head"><div><p class="kicker">Кромка в рулоне · к изделию ' +
      (index + 1) +
      "</p><h3>" +
      esc(join([edge.typeName, edge.displayName || edge.veneerName || edge.name]).replace(/\n/g, " · ")) +
      '</h3><p class="field__note">' +
      esc(n(edge.widthMm) + " × " + n(edge.thicknessMm) + " мм · " + n(meters) + " пог. м") +
      '</p></div><div class="spec-position-price"><strong>' +
      money(rollCost(record)) +
      '</strong></div></div><details class="spec-position-details" data-card-key="' +
      esc(key) +
      '" ' +
      (expandedCards.has(key) ? "open" : "") +
      "><summary>Характеристики кромки</summary><div>" +
      detail +
      '</div></details><div class="spec-position-tools">' +
      actionButton("edit", "Редактировать", index, 0) +
      "</div></article>"
    );
  }
  function recordDetails(record, index) {
    if (!record) return "";
    if (record.productType === "flooring") {
      const cells = floorCells(record, String(index + 1));
      return parameterList([
        ["Конструкция и шпон", cells[1]],
        ["Сортировка и рисунок", cells[2]],
        ["Размеры и соединение", cells[3]],
        ["Раскладка", cells[4]],
        ["Площадь и запас", cells[5]],
        ["Покрытие", cells[6]],
        ["Цена за м² с НДС", cells[7]],
        ["Примечания", cells[9]],
      ]);
    }
    const common = parameterList([
      ["Тип изделия", record.productKind?.name],
      ["Основа", record.base + " · " + record.baseThickness + " мм"],
      ["Лицевая сторона", material(record.materialSides?.A, record.veneerA)],
      [
        "Обратная сторона",
        record.sides === 2 ? material(record.materialSides?.B, record.sideB) : record.sideB,
      ],
      [
        "Раскладка / рисунок",
        join([
          "Лицевая: " + (record.layout || "—"),
          record.sides === 2 ? "Обратная: " + (record.layoutB || "—") : "",
          record.veneerCut ? "Рисунок лицевой стороны: " + record.veneerCut : "",
          record.veneerBCut ? "Рисунок обратной стороны: " + record.veneerBCut : "",
        ]),
      ],
    ]);
    const consumptionDetails = (record.veneerConsumptions || [])
      .map((item) => {
        const side =
          { "A": "лицевая сторона", "B": "обратная сторона", "A+B": "обе стороны" }[item.side] || item.side;
        const area = (value) => (Number.isFinite(value) ? n(value) + " м²" : "Уточняется");
        const rows = [
          ["Расчётная потребность", area(item.requiredVeneerAreaM2)],
          ["Рекомендуемый расход", area(item.recommendedVeneerAreaM2)],
          ["Фактическое количество", area(item.actualVeneerAreaM2)],
          [
            "Фактический отход",
            area(item.actualWasteAreaM2) +
              (Number.isFinite(item.actualWastePercent) ? " · " + n(item.actualWastePercent) + "%" : ""),
          ],
          ["Оплачиваемое количество", area(item.paidVeneerAreaM2)],
        ];
        if (Number.isFinite(item.purchasedWholeSheets))
          rows.push(["Количество оплачиваемых листов", n(item.purchasedWholeSheets)]);
        return (
          '<h4 class="spec-price-subhead">' +
          esc(
            join([
              item.material,
              side,
              item.panelSize
                ? n(item.panelSize.lengthMm) + " × " + n(item.panelSize.widthMm) + " мм"
                : item.pricingMode === "nonstandard"
                  ? "Нестандарт"
                  : item.pricingMode === "standard"
                    ? "Стандарт по запросу"
                    : "",
            ]).replace(/\n/g, " · "),
          ) +
          "</h4>" +
          parameterList(rows)
        );
      })
      .join("");
    return (
      common +
      record.sizes
        .map((row, i) => {
          const cells = panelCells(record, row, index + 1 + "." + (row.position ?? i + 1));
          const edge = effectiveEdge(record),
            part = edge?.positionSettings?.find((item) => item.position === row.position);
          const edgeText =
            edge?.mode === "attached" && part?.applies
              ? join([
                  edge.typeName,
                  edge.displayName || edge.veneerName || edge.name,
                  part.sidesName || part.sides || part.sidesId,
                  n(part.thicknessMm ?? edge.thicknessMm) + " × " + n(part.widthMm ?? edge.widthMm) + " мм",
                  "По торцам: " + n(part.geometricMeters) + " пог. м",
                  "С запасом: " + n(part.calculatedMeters) + " пог. м",
                  "К заказу: " + n(part.billableMeters ?? part.calculatedMeters) + " пог. м",
                ])
              : "";
          return (
            '<section class="spec-size"><div class="spec-dimension"><strong>' +
            (index + 1) +
            "." +
            (row.position ?? i + 1) +
            "</strong><span>" +
            esc(n(row.length) + " × " + n(row.width)) +
            " мм</span><span>" +
            esc(n(row.quantity)) +
            " шт.</span><span>" +
            esc(n(row.area)) +
            " м²</span></div>" +
            parameterList([
              ["Изготовление", requestManufacturing(row, false)],
              ["Обработка", cells[5]],
              ["Облицовка кромкой", edgeText],
              ["Объём и вес", cells[6].split("\n").slice(1).join("\n")],
              ...(!inProduction(record)
                ? [
                    ["Цена с НДС", cells[7]],
                    ["Сумма с НДС", cells[8]],
                  ]
                : []),
              ["Примечания", cells[9]],
            ]) +
            (record.sizes.length > 1
              ? '<div class="spec-row-actions">' +
                actionButton("edit", "Редактировать изделие", index, i) +
                actionButton("duplicate", "Дублировать размер", index, i) +
                actionButton("delete", "Удалить размер", index, i) +
                "</div>"
              : "") +
            "</section>"
          );
        })
        .join("") +
      (consumptionDetails ? '<h4 class="spec-price-subhead">Расход шпона</h4>' + consumptionDetails : "")
    );
  }
  function requestReasons(record) {
    const reasons = [
      ...(record.productionCosts || []).flatMap((item) => item.coveredReasons || []),
      ...(record.sizes || []).flatMap((row) => row.pendingCosts || []).filter(productionReason),
    ];
    if (!reasons.length) {
      if (record.requiresBaseProductionCost) reasons.push("Стоимость основы и производственных работ");
      if (record.requiresLayoutProductionCost) reasons.push("Стоимость выбранной раскладки");
      if (record.requiresAllowanceProductionCost) reasons.push("Стоимость изготовления выбранных размеров");
      if (record.requiresOperationProductionCost)
        reasons.push("Стоимость выбранных производственных операций");
      if (record.requiresFinishProductionCost) reasons.push("Стоимость покрытия");
      if (record.requiresReadyShirtProductionCost) reasons.push("Стоимость фанеровки готовой рубашкой");
    }
    if (!reasons.length && inProduction(record))
      reasons.push(
        productionRequired(record)
          ? "Требуется стоимость производства по выбранным параметрам"
          : "Включено в общий производственный запрос по заказу",
      );
    for (const row of sizeApprovalsFor(record)) reasons.push(row.sizeApproval.reason);
    return [
      ...new Set(
        (reasons.length ? reasons : ["Стоимость производства не требуется"]).map((reason) =>
          record.productType === "plate" ? publicPlatePriceText(reason) : reason,
        ),
      ),
    ];
  }
  function requestParameters(record) {
    const edge = effectiveEdge(record) || {};
    return [
      ["Тип изделия", record.productKind?.name],
      ["Дополнительные операции", additionalOperationText(record)],
      ["Основа", join([record.base, String(record.baseThickness ?? "—") + " мм"])],
      ["Лицевая сторона", material(record.materialSides?.A, record.veneerA)],
      [
        "Обратная сторона",
        record.sides === 2 ? material(record.materialSides?.B, record.sideB) : record.sideB,
      ],
      [
        "Раскладка",
        join([
          "Лицевая: " + (record.layout || "—"),
          record.sides === 2 ? "Обратная: " + (record.layoutB || "—") : "",
          record.veneerCut ? "Рисунок: " + record.veneerCut : "",
        ]),
      ],
      [
        "Обработка",
        join([
          "Шлифовка: " + (record.sanding ? "да" : "нет"),
          "Покрытие: " + (record.finish || "Не требуется"),
          record.calibration?.enabled
            ? "Калибровка: " + n(record.calibration.baseThicknessAfterCalibrationMm) + " мм"
            : "",
          record.technologicalOperations?.gluing ? "Проклейка основы: да" : "",
        ]),
      ],
      ["Отдельно от суммы производства", join(materialParts(record).map((item) => item.label))],
      [
        "Облицовка кромкой",
        edge.mode === "attached"
          ? join([
              edge.typeName,
              edge.displayName || edge.veneerName || edge.name,
              n(edge.thicknessMm) + " × " + n(edge.widthMm) + " мм",
            ])
          : "Не требуется",
      ],
      ["Комментарий", record.comment],
      ["Файлы", record.files?.map((file) => file.name || file).join(", ")],
      ["Требования к раскладке", record.layoutTzComment],
      ["Файлы к раскладке", record.layoutTzFiles?.join(", ")],
    ];
  }
  function requestManufacturing(row, includeCutting = true) {
    const type =
      {
        standard: "Стандартная панель",
        allowance20: "Нестандартный полуфабрикат",
        exact: "Деталь в чистовой размер",
      }[row.manufacturingType] || "Тип изготовления не указан";
    const otherSize =
      Number.isFinite(row.productionLength) &&
      Number.isFinite(row.productionWidth) &&
      (row.productionLength !== row.length || row.productionWidth !== row.width);
    return join([
      type,
      row.classificationName || "",
      otherSize
        ? "Размер в производство: " + n(row.productionLength) + " × " + n(row.productionWidth) + " мм"
        : "",
      includeCutting && row.cleanCuttingRequired ? "Чистовой припил: да" : "",
    ]);
  }
  function requestSizeRows(record) {
    return (record.sizes || []).map((row, i) => {
      const edge = effectiveEdge(record),
        position = edge?.positionSettings?.find((item) => item.position === row.position);
      return [
        records.indexOf(record) + 1 + "." + (row.position ?? i + 1),
        n(row.length) + " × " + n(row.width),
        row.quantity,
        requestManufacturing(row),
        record.finishByPosition?.find((item) => item.position === row.position)?.summary ||
          record.finish ||
          "Не требуется",
        position?.applies
          ? join([
              position.sidesName || position.sides || position.sidesId,
              n(position.thicknessMm ?? edge.thicknessMm) +
                " × " +
                n(position.widthMm ?? edge.widthMm) +
                " мм",
              position.selection?.displayName || position.selection?.name,
              n(position.calculatedMeters) + " пог. м",
            ])
          : "Нет",
        row.transition ? "Да" : "Нет",
        join([additionalOperationText(record, row), row.comment, row.files?.join(", ")]),
      ];
    });
  }
  function renderRequest() {
    const opened = new Set(
      Array.from(document.querySelectorAll("[data-request-open][open]")).map(
        (node) => node.dataset.requestOpen,
      ),
    );
    const costScope = quoteState().scope,
      scope = records.filter(
        (record) => costScope.some((item) => item.id === record.id) || sizeApprovalsFor(record).length,
      );
    $("productionRequest").innerHTML =
      (scope.length ? '<h3 class="spec-production-step">Запрос производству</h3>' : "") +
      scope
        .map((record) => {
          const count = record.sizes.reduce((sum, row) => sum + Number(row.quantity || 0), 0);
          return (
            '<section class="spec-scope-card"><h3>Изделие ' +
            (records.indexOf(record) + 1) +
            " · " +
            esc(specificationTitle(record)) +
            "</h3><p>" +
            esc(
              record.sizes.length +
                " разм. · " +
                n(count) +
                " шт." +
                (costScope.some((item) => item.id === record.id) ? " · одна общая сумма" : ""),
            ) +
            "</p><p>Причина запроса: " +
            esc(requestReasons(record).join("; ")) +
            '</p><details data-request-open="' +
            esc(record.id) +
            '" ' +
            (opened.has(record.id) ? "open" : "") +
            "><summary>Параметры запроса</summary>" +
            parameterList(requestParameters(record)) +
            requestSizeRows(record)
              .map(
                (row) =>
                  '<div class="spec-request-size"><h4>Строка ' +
                  esc(row[0]) +
                  "</h4>" +
                  parameterList(
                    [
                      "Размер, мм",
                      "Количество, шт.",
                      "Изготовление",
                      "Покрытие",
                      "Кромка: стороны и материал",
                      "Переход рисунка",
                      "Комментарии и файлы",
                    ].map((label, i) => [label, row[i + 1]]),
                  ) +
                  "</div>",
              )
              .join("") +
            "</details>" +
            sizeApprovalsFor(record)
              .map((row) => {
                const approval = row.sizeApproval,
                  key = sizeApprovalKey(record, row);
                return (
                  '<div class="spec-request-size"><p><strong>' +
                  esc("Позиция " + row.position + " · " + approval.reason) +
                  "</strong></p><p>" +
                  esc(
                    n(row.length) +
                      " × " +
                      n(row.width) +
                      " мм · " +
                      (record.base || "") +
                      " · " +
                      n(approval.thicknessMm) +
                      " мм" +
                      (Number.isFinite(approval.weightKg) ? " · " + n(approval.weightKg) + " кг" : ""),
                  ) +
                  '</p><label><input type="checkbox" data-size-approval="' +
                  esc(key) +
                  '" ' +
                  ((order.sizeApprovals || []).includes(key) ? "checked" : "") +
                  (busy || editorController ? " disabled" : "") +
                  "> Производство подтвердило размер</label></div>"
                );
              })
              .join("") +
            "</section>"
          );
        })
        .join("") +
      (costScope.length
        ? '<p class="field__note">Не входят в расчёт стоимости производства: ' +
          esc(
            [
              ...records
                .filter((record) => !inProduction(record))
                .map((record) => "изделие " + (records.indexOf(record) + 1)),
              ...records
                .filter((record) => record.edge?.mode === "separate")
                .map((record) => "кромка в рулоне к изделию " + (records.indexOf(record) + 1)),
              "упаковка и услуги",
            ].join("; "),
          ) +
          ".</p>"
        : "");
  }
  document.addEventListener("change", (event) => {
    const input = event.target.closest("[data-size-approval]");
    if (!input || busy || editorController) return;
    const key = input.dataset.sizeApproval;
    if (
      !records.some((record) => sizeApprovalsFor(record).some((row) => sizeApprovalKey(record, row) === key))
    )
      return;
    const approvals = new Set(order.sizeApprovals || []);
    if (input.checked) approvals.add(key);
    else approvals.delete(key);
    order.sizeApprovals = [...approvals];
    saveOrder();
    render();
  });
  function render() {
    const suppress = restoringFocus;
    restoringFocus = true;
    sourceRegistry.clear();
    widgetSequence = 0;
    $("emptyState").classList.toggle(
      "is-hidden",
      !!records.length || (editorIndex === null && !!editorController),
    );
    $("downloadSpecification").disabled = !records.length || !!editorController || busy;
    $("downloadExcel").disabled = !records.length || !!editorController || busy;
    $("addPosition").disabled = busy || !!editorController;
    $("calculationMeta").textContent = new Date(order.createdAt).toLocaleDateString("ru-RU");
    const rows = productRows(productType);
    if (editorController && editorIndex === null)
      rows.push({ cells: [String(records.length + 1), ...Array(9).fill("—")], index: null, row: 0 });
    const headers = [...(productType === "plate" ? panelHeaders : floorHeaders), "Действия"];
    const container = document.createElement("div");
    container.innerHTML = table(
      headers,
      rows.map((item) => [...item.cells, ""]),
    );
    container.querySelectorAll("tbody tr").forEach((tr, i) => {
      const item = rows[i];
      tr.dataset.record = String(item.index);
      tr.dataset.size = String(item.row);
      const editing =
        !!editorController &&
        item.index === editorIndex &&
        (productType !== "plate" || item.row === editingRow);
      tr.lastElementChild.innerHTML = editing
        ? actionButton("save", "Сохранить", item.index, item.row) +
          actionButton("cancel", "Отменить", item.index, item.row)
        : actionButton("edit", "Редактировать", item.index, item.row) +
          actionButton("duplicate", "Дублировать", item.index, item.row) +
          actionButton("delete", "Удалить", item.index, item.row);
      if (editing) fillEditorRow(tr, item.row);
    });
    const cards = document.createElement("div");
    const grouped = new Map();
    rows.forEach((item, i) => {
      if (!grouped.has(item.index)) grouped.set(item.index, []);
      grouped.get(item.index).push(container.querySelectorAll("tbody tr")[i]);
    });
    grouped.forEach((trs, index) => {
      const record = records[index],
        key = record?.id || "new";
      const editing = !!editorController && index === editorIndex;
      const card = document.createElement("article");
      card.className = "spec-position";
      const isFloor = record?.productType === "flooring";
      const subtitle = positionSubtitle(record);
      if (record) card.dataset.specRecord = String(index);
      card.innerHTML =
        '<div class="spec-position-head"><div><p class="kicker">Изделие №' +
        (index === null ? records.length + 1 : index + 1) +
        (isFloor ? " · Инженерная доска" : "") +
        "</p><h3>" +
        esc(specificationTitle(record)) +
        "</h3>" +
        (subtitle ? '<p class="field__note">' + esc(subtitle) + "</p>" : "") +
        '</div><div class="spec-position-price" data-position-price><strong>' +
        money(record ? productDisplayCost(record) : null) +
        "</strong></div></div>" +
        positionOverview(record, index) +
        "<div data-position-notice></div>";
      const tools = document.createElement("div");
      tools.className = "spec-position-tools";
      tools.innerHTML = record && !editing ? productTools(record, index) : "";
      const details = document.createElement("details");
      details.className = "spec-position-details" + (editing ? " spec-editing" : "");
      details.dataset.cardKey = key;
      details.open = editing || expandedCards.has(key);
      details.innerHTML =
        "<summary>" + (isFloor ? "Все характеристики" : "Характеристики и обработка") + "</summary>";
      const wrap = document.createElement("div");
      if (editing) {
        wrap.className = "spec-editor";
        wrap.innerHTML = table(headers, []);
        const tbody = wrap.querySelector("tbody");
        trs.forEach((tr) => {
          Array.from(tr.cells).forEach((td, i) => (td.dataset.label = headers[i]));
          tr.classList.toggle("spec-editing-row", tr.hasAttribute("data-edit-group"));
          tbody.append(tr);
        });
      } else wrap.innerHTML = recordDetails(record, index);
      details.append(wrap);
      card.append(details);
      if (record && !editing) {
        const cost = document.createElement("details");
        cost.className = "spec-position-details spec-price-details";
        cost.dataset.cardKey = key + "-cost";
        cost.open = expandedCards.has(key + "-cost");
        cost.innerHTML = "<summary>Детализация стоимости</summary><div data-position-cost></div>";
        card.append(cost);
      }
      if (tools.innerHTML) card.append(tools);
      cards.append(card);
      if (record?.edge?.mode === "separate" && !editing) {
        const holder = document.createElement("div");
        holder.innerHTML = rollCard(record, index);
        cards.append(holder.firstElementChild);
      }
    });
    $("productTables").innerHTML = cards.innerHTML;
    // cloneNode/innerHTML do not retain current values or FileLists; synchronize from the source controls.
    syncProxyValues();
    renderEdgeTable();
    renderExtras();
    restoringFocus = suppress;
  }
  function renderExtras() {
    renderProduction();
    ["companyNameField", "innField"].forEach((id) =>
      $(id).classList.toggle("is-hidden", order.clientTypeSelect !== "company"),
    );
    const selected = services(),
      packaging = packagingState();
    $("packagingCostField").classList.toggle("is-hidden", !packaging.selected);
    $("packagingCostError").classList.toggle(
      "is-hidden",
      !packaging.selected || !String(order.packagingCostInput ?? "").trim() || packaging.valid,
    );
    $("servicesTable").innerHTML = costLines(serviceRows());
    const result = totals();
    $("totalLabel").textContent = result.partial ? "Стоимость рассчитанной части с НДС" : "Итого с НДС";
    $("orderTotal").textContent = money(result.total);
    $("orderVat").textContent = "В том числе НДС: " + money(result.vat);
    const displayRows = records.flatMap((record, index) => [
      [
        "Изделие №" + (index + 1),
        money(productDisplayCost(record)),
        inProduction(record) ? "Материалы изделия" : partial(record) ? "Рассчитанная часть" : "",
      ],
      ...(record.edge?.mode === "separate"
        ? [["Кромка в рулоне · к изделию " + (index + 1), money(rollCost(record)), "Материал отдельно"]]
        : []),
    ]);
    if (quoteState().scope.length)
      displayRows.push(["Производство для клиента", money(quoteState().clientCost), ""]);
    displayRows.push(
      ...serviceRows().map((row) => [
        ...row,
        row[0].startsWith("Упаковка:") && packaging.valid ? "Наценка 50% включена" : "",
      ]),
    );
    $("orderBreakdown").innerHTML = costLines(displayRows);
    $("summaryState").textContent = !records.length
      ? "Нет позиций"
      : result.partial
        ? "Неполный расчёт"
        : "Расчёт выполнен";
    $("summaryState").classList.toggle("spec-tag--warning", result.partial);
    $("finalOrderStatus").classList.toggle("is-hidden", !result.partial);
    $("orderVat").classList.toggle("is-hidden", result.partial);
    $("contactsPreview").textContent =
      "Менеджер: " +
      (order.managerNameInput || "не указан") +
      " · Клиент: " +
      (order.clientNameInput || "не указан");
    $("servicesPreview").textContent = selected.length ? selected.join(", ") : "Упаковка и услуги не выбраны";
    const quote = quoteState(),
      pendingApproval = records.some(sizeApprovalPending),
      hasApproval = records.some((record) => sizeApprovalsFor(record).length);
    $("productionState").textContent = pendingApproval
      ? "Размеры не согласованы"
      : !quote.scope.length
        ? hasApproval
          ? "Размеры согласованы"
          : "Не требуется"
        : quote.valid
          ? "Сумма подтверждена"
          : quote.stale
            ? "Нужно повторное подтверждение"
            : "Не подтверждена";
    $("productionState").classList.toggle(
      "spec-tag--warning",
      pendingApproval || (!!quote.scope.length && !quote.valid),
    );
    if (pendingApproval) $("totalLabel").textContent = "Итого после согласования размеров";

    const pendingNotes = [
      ...(pendingApproval ? ["Для завершения расчёта согласуйте размеры деталей с производством."] : []),
      ...edgeMinimumIssues(),
      ...(packaging.partial ? ["Стоимость упаковки не включена: укажите сумму от производства."] : []),
    ];
    $("partialNote").classList.toggle("is-hidden", !pendingNotes.length);
    $("partialNote").textContent = pendingNotes.join(" ");
    refreshPositionStatuses();
  }
  function closeEditor() {
    if (editorOriginalRecords) {
      records = editorOriginalRecords;
      editorOriginalRecords = null;
    }
    editorController = null;
    editorIndex = null;
    editingRow = 0;
    sourceRegistry.clear();
    pendingChanges.clear();
    $("calculationEngine").src = "about:blank";
    engineWindow = null;
  }
  function loadEngine(type, record = null) {
    if (pendingEditor) return Promise.reject(new Error("Дождитесь завершения расчёта."));
    const promise = new Promise((resolve, reject) => (pendingEditor = { resolve, reject, record }));
    $("calculationEngine").src = (type === "flooring" ? "flooring.html" : "panels.html") + "?specEngine=1";
    return promise;
  }
  function openEditor(index = null, row = 0) {
    if (busy || editorController) return;
    const record = records[index];
    if (!record) return;
    const page = record.productType === "flooring" ? "flooring.html" : "panels.html";
    location.href = page + "?fromSpecification=1&editPosition=" + encodeURIComponent(record.id);
  }
  function groupId(record) {
    return record?.calculationGroupId || record?.id;
  }
  function restorePlateContext(controller, next, index) {
    engineWindow.WoodstockSpecificationContext = { items: State.clone(next.filter((_, i) => i !== index)) };
    controller.restoreRecord(State.clone(next[index]));
  }
  function recalculatePlateGroup(next, index, controller) {
    const id = groupId(next[index]);
    const indexes = next.map((record, i) => (groupId(record) === id ? i : null)).filter((i) => i !== null);
    if (!indexes.length) return next;
    // A manually specified MixMatch batch is shared by these linked rows, just as before editing.
    const edited = next[index],
      overrides = edited.editorState?.priceAdjustmentOverrides || [];
    const batch = overrides.find(([key]) => key === "mixmatch:actualVeneerAreaM2");
    indexes.forEach((i) => {
      if (next[i].materialSides?.A?.id !== edited.materialSides?.A?.id || next[i].layoutId !== "mixmatch")
        return;
      next[i] = State.clone(next[i]);
      next[i].editorState.priceAdjustmentOverrides = next[i].editorState.priceAdjustmentOverrides.filter(
        ([key]) => key !== "mixmatch:actualVeneerAreaM2",
      );
      if (batch) next[i].editorState.priceAdjustmentOverrides.push(State.clone(batch));
    });
    for (const i of indexes) {
      const original = next[i];
      restorePlateContext(controller, next, i);
      const updated = controller.capture();
      if (!updated) throw new Error("Проверьте параметры связанных позиций.");
      next[i] = { ...updated, id: original.id, createdAt: original.createdAt, calculationGroupId: id };
    }
    restorePlateContext(controller, next, index);
    return next;
  }
  function separateEditedRow() {
    const original = records[editorIndex];
    if (productType !== "plate" || !original || original.sizes.length < 2) return;
    const parts = editorController.isolateRow(editingRow),
      id = groupId(original);
    const split = [parts.before, parts.selected, parts.after]
      .filter(Boolean)
      .map((record, i) => ({
        ...record,
        id: i === 0 ? original.id : uid(),
        createdAt: original.createdAt,
        calculationGroupId: id,
      }));
    const next = records.slice();
    next.splice(editorIndex, 1, ...split);
    editorIndex += parts.before ? 1 : 0;
    editingRow = 0;
    records = recalculatePlateGroup(next, editorIndex, editorController);
    restorePlateContext(editorController, records, editorIndex);
  }
  function refreshPlateGroup() {
    if (productType !== "plate" || editorIndex === null || editorController.issues().length) return;
    const id = groupId(records[editorIndex]);
    if (records.filter((record) => groupId(record) === id).length < 2) return;
    const current = editorController.capture();
    if (!current) return;
    const next = records.slice();
    next[editorIndex] = {
      ...current,
      id: records[editorIndex].id,
      createdAt: records[editorIndex].createdAt,
      calculationGroupId: id,
    };
    records = recalculatePlateGroup(next, editorIndex, editorController);
  }
  function rowSpecificChange(source, event) {
    if (
      productType !== "plate" ||
      !records[editorIndex] ||
      records[editorIndex].sizes.length < 2 ||
      records[editorIndex].sizes.some((row) => row.transition)
    )
      return false;
    if (
      source.closest(
        "[data-size-row],#positionFinishOverrides,#positionEdgeOverrides,#priceAdjustmentsList,#veneerConsumptionEditor,#veneerConsumptionList",
      )
    )
      return false;
    // Descriptions and uploaded documents belong to the calculation; per-row fields remain available separately.
    if (
      [
        "commentInput",
        "filesInput",
        "layoutTzComment",
        "layoutTzFiles",
        "sizeGroupComment",
        "sizeGroupFiles",
      ].includes(source.id)
    )
      return false;
    if (event.type === "input" || event.type === "change")
      return source.type === "checkbox" || source.type === "radio"
        ? source.checked !== event.target.checked
        : source.value !== event.target.value;
    return event.type === "click" && source.tagName === "BUTTON";
  }
  function commitEditor() {
    try {
      const record = editorController.capture();
      if (!record) {
        status(engineWindow.document.getElementById("saveStatus")?.textContent || "Проверьте поля позиции.");
        renderKeepingFocus();
        return;
      }
      const next = records.slice();
      record.id = editorIndex === null ? uid() : records[editorIndex].id;
      if (editorIndex === null) next.push(record);
      else next[editorIndex] = { ...record, createdAt: records[editorIndex].createdAt };
      if (productType === "plate" && editorIndex !== null)
        recalculatePlateGroup(next, editorIndex, editorController);
      persist(next);
      editorOriginalRecords = null;
      closeEditor();
      busy = false;
      render();
      status("Позиция сохранена. Спецификация пересчитана.");
    } catch (error) {
      status("Не удалось сохранить позицию: " + error.message);
    }
  }
  async function mutate(action, index, row) {
    if (busy || editorController) {
      status("Сначала сохраните или отмените изменения позиции.");
      return;
    }
    const record = records[index];
    if (!record) return;
    busy = true;
    render();
    try {
      let next;
      if (action === "delete" && (record.productType === "flooring" || record.sizes.length === 1)) {
        next = records.filter((_, i) => i !== index);
        if (productType === "plate") {
          const remaining = next.findIndex((item) => groupId(item) === groupId(record));
          if (remaining >= 0) {
            const controller = await loadEngine(productType, next[remaining]);
            recalculatePlateGroup(next, remaining, controller);
          }
        }
      } else if (record.productType === "flooring" && action === "duplicate") {
        next = State.clone(records);
        const copy = State.clone(record);
        copy.id = uid();
        next.splice(index + 1, 0, copy);
      } else {
        const controller = await loadEngine(productType, record),
          updated = controller.modifyRow(action, row);
        if (!updated) throw new Error("Проверьте параметры изделия перед сохранением изменения.");
        next = records.slice();
        next[index] = { ...updated, id: record.id };
        recalculatePlateGroup(next, index, controller);
      }
      persist(next);
      status(
        action === "delete"
          ? "Позиция удалена. Связанные данные пересчитаны."
          : "Позиция продублирована. Связанные данные пересчитаны.",
      );
    } catch (error) {
      status(error.message);
    } finally {
      closeEditor();
      busy = false;
      render();
    }
  }
  function visibleSource(node) {
    if (!node) return false;
    for (let parent = node; parent && parent !== engineWindow.document.body; parent = parent.parentElement) {
      if (parent.hidden || parent.classList.contains("is-hidden") || parent.style.display === "none")
        return false;
    }
    return true;
  }
  function sourceToken(node) {
    if (node.id) return "id:" + node.id;
    const indexes = [];
    let current = node;
    while (current && current !== engineWindow.document.body) {
      indexes.unshift(Array.from(current.parentElement.children).indexOf(current));
      current = current.parentElement;
    }
    return "path:" + indexes.join(".");
  }
  let widgetSequence = 0;
  function widget(source, force = false) {
    if (!source || (!force && !visibleSource(source))) return "";
    const copy = source.cloneNode(true),
      originals = [source, ...source.querySelectorAll("*")],
      copies = [copy, ...copy.querySelectorAll("*")];
    const prefix = "spec-field-" + widgetSequence++ + "-";
    const idMap = new Map(originals.filter((node) => node.id).map((node) => [node.id, prefix + node.id]));
    originals.forEach((node, index) => {
      const target = copies[index];
      if (node.id) target.id = idMap.get(node.id);
      if (target.hasAttribute("for") && idMap.has(target.htmlFor)) target.htmlFor = idMap.get(target.htmlFor);
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(node.tagName)) {
        const token = sourceToken(node);
        sourceRegistry.set(token, node);
        target.dataset.specSource = token;
        if (node.tagName === "SELECT")
          Array.from(target.options).forEach((option, i) =>
            option.toggleAttribute("selected", node.options[i].selected),
          );
        else if (node.tagName === "TEXTAREA") target.textContent = node.value;
        else if (node.tagName === "INPUT" && node.type !== "file") {
          target.setAttribute("value", node.value);
          target.toggleAttribute("checked", node.checked);
        }
      }
    });
    return copy.outerHTML;
  }
  function sourceFields(ids) {
    const used = new Set();
    return ids
      .map((id) => {
        const node = engineWindow.document.getElementById(id);
        if (!visibleSource(node)) return "";
        const root = node.closest(".field,.toggle-line") || node;
        if (used.has(root)) return "";
        used.add(root);
        return widget(root);
      })
      .join("");
  }
  function fileOutput(input, output) {
    return input?.closest(".field")?.contains(output) ? "" : widget(output);
  }
  function sizeFields(row, selector) {
    const node = row?.querySelector(selector);
    return node ? widget(node.closest(".field,.toggle-line") || node) : "";
  }
  function syncProxyValues() {
    document.querySelectorAll("[data-spec-source]").forEach((node) => {
      const source = sourceRegistry.get(node.dataset.specSource);
      if (!source) return;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(node.tagName) && node.type !== "file") {
        node.value = source.value;
        if (node.type === "checkbox" || node.type === "radio") node.checked = source.checked;
      }
    });
  }
  function fillEditorRow(tr, rowIndex) {
    const cells = tr.cells,
      doc = engineWindow.document;
    tr.dataset.editGroup = "";
    tr.dataset.editRow = String(rowIndex);
    const set = (index, html) => {
      if (html) cells[index].innerHTML = html;
    };
    if (productType === "flooring") {
      set(
        1,
        sourceFields(["materialTypeSelect", "speciesInput", "topLayerSelect", "baseThicknessInput"]) +
          widget(doc.getElementById("baseThicknessToggle")),
      );
      set(2, sourceFields(["sortingSelect", "patternTypeSelect"]));
      set(3, sourceFields(["widthInput", "lengthInput"]));
      set(
        4,
        sourceFields(["patternSelect", "angleSelect", "customPatternInput", "customPatternFileInput"]) +
          fileOutput(
            doc.getElementById("customPatternFileInput"),
            doc.getElementById("customPatternFileName"),
          ),
      );
      set(5, sourceFields(["boardAreaInput", "wasteInput"]));
      set(6, sourceFields(["coatingSelect", "glossInput"]));
      set(
        7,
        sourceFields(["loyaltySelect"]) +
          widget(doc.getElementById("selectionSurchargeOptions")) +
          widget(doc.getElementById("priceAdjustmentsList")) +
          "<p>" +
          esc(doc.getElementById("specFinalUnitPrice")?.textContent || "—") +
          "</p>",
      );
      cells[8].textContent = doc.getElementById("specTotal")?.textContent || "—";
      set(
        9,
        sourceFields(["commentInput", "filesInput"]) +
          fileOutput(doc.getElementById("filesInput"), doc.getElementById("selectedFiles")),
      );
    } else {
      const row = doc.querySelectorAll("[data-size-row]")[rowIndex];
      set(1, sourceFields(["productKindSelect", "baseSelect", "baseThicknessSelect"]));
      set(
        2,
        sourceFields([
          "veneerTypeSelect",
          "veneerAInput",
          "veneerThicknessSelect",
          "veneerAPricePositionSelect",
          "veneeredSidesSelect",
          "reverseSideSelect",
          "veneerBModeSelect",
          "veneerBInput",
          "veneerBPricePositionSelect",
          "veneerBRoughThicknessSelect",
        ]) +
          widget(
            doc.getElementById("veneerConsumptionEditor") || doc.getElementById("veneerConsumptionList"),
          ),
      );
      set(
        3,
        sourceFields([
          "layoutSelect",
          "layoutBSelect",
          "veneerCutSelect",
          "veneerBCutSelect",
          "layoutTzComment",
          "layoutTzFiles",
        ]) + fileOutput(doc.getElementById("layoutTzFiles"), doc.getElementById("layoutTzFileNames")),
      );
      set(
        4,
        widget(row?.querySelector(".standard-size-list")) +
          sizeFields(row, "[data-size-manufacturing]") +
          sizeFields(row, "[data-size-manufacturing-type]") +
          widget(row?.querySelector("[data-size-fields]")),
      );
      set(
        5,
        sourceFields([
          "edgeModeSelect",
          "calibrationSelect",
          "calibrationTargetInput",
          "finishSelect",
          "lacquerExecutionSelect",
          "lacquerGlossSelect",
          "lacquerProcessSelect",
          "enamelVariantSelect",
          "enamelColorInput",
          "enamelBackColorInput",
          "finishSidesSelect",
          "toningSelect",
          "isolatorSelect",
        ]) +
          widget(doc.getElementById("positionFinishToggle")) +
          widget(doc.querySelector('[data-position-finish-row="' + row?.dataset.rowId + '"]')) +
          sizeFields(row, "[data-size-transition]") +
          sourceFields(["boringSelect", "integratedHandleSelect", "boringFilesInput"]),
      );
      const result = editorController.result(),
        item = result?.itemResults?.[rowIndex];
      if (result?.pricingUnavailable) {
        cells[7].textContent = "Уточняется";
        cells[8].textContent = "Уточняется";
      }
      if (item && !result?.pricingUnavailable) {
        cells[6].textContent = join([
          n(item.area) + " м²",
          item.weight
            ? "Вес основы: " +
              n(item.weight.min) +
              (item.weight.min !== item.weight.max ? "–" + n(item.weight.max) : "") +
              " кг"
            : "Вес основы: —",
        ]);
        cells[7].textContent = join([
          money(item.positionKnownPricePerPiece ?? item.positionPricePerPiece) + " / шт.",
          money(item.positionKnownPricePerM2 ?? item.positionPricePerM2) + " / м²",
        ]);
        cells[8].textContent = money(item.positionKnownTotal ?? item.positionTotal);
      }
      set(
        7,
        sourceFields(["clientConditionSelect"]) +
          widget(doc.getElementById("priceAdjustmentsList")) +
          "<p>" +
          esc(cells[7].textContent) +
          "</p>",
      );
      const groupFields = doc.getElementById("sizeGroupFields");
      const sizeNotes = groupFields
        ? widget(groupFields)
        : sizeFields(row, "[data-size-comment]") +
          sizeFields(row, "[data-size-files]") +
          fileOutput(row?.querySelector("[data-size-files]"), row?.querySelector("[data-size-file-names]"));
      set(
        9,
        sizeNotes +
          sourceFields(["commentInput", "filesInput"]) +
          fileOutput(doc.getElementById("filesInput"), doc.getElementById("selectedFiles")),
      );
    }
  }
  function renderKeepingFocus() {
    const active = document.activeElement,
      token = active?.dataset.specSource,
      tr = active?.closest("tr"),
      row = tr?.dataset.editRow;
    let selection = null;
    try {
      selection = [active.selectionStart, active.selectionEnd];
    } catch {}
    const scrolls = Array.from(document.querySelectorAll(".spec-table-wrap")).map((node) => ({
      left: node.scrollLeft,
      top: node.scrollTop,
    }));
    const viewport = { x: window.scrollX, y: window.scrollY };
    render();
    document.querySelectorAll(".spec-table-wrap").forEach((node, index) => {
      if (scrolls[index]) {
        node.scrollLeft = scrolls[index].left;
        node.scrollTop = scrolls[index].top;
      }
    });
    window.scrollTo(viewport.x, viewport.y);
    if (token) {
      const next = Array.from(document.querySelectorAll("[data-spec-source]")).find(
        (node) =>
          node.dataset.specSource === token &&
          (row === undefined || node.closest("tr")?.dataset.editRow === row),
      );
      if (next) {
        restoringFocus = true;
        next.focus({ preventScroll: true });
        try {
          if (selection && selection[0] !== null) next.setSelectionRange(...selection);
        } catch {}
        restoringFocus = false;
      }
    }
  }
  function proxyEvent(event) {
    const target = event.target.closest("[data-spec-source]");
    if (!target || !editorController || restoringFocus) return;
    const source = sourceRegistry.get(target.dataset.specSource);
    if (!source) return;
    const SourceEvent = engineWindow.Event;
    if (event.type === "keydown") {
      const keyboard = new engineWindow.KeyboardEvent("keydown", {
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        bubbles: true,
        cancelable: true,
      });
      if (!source.dispatchEvent(keyboard)) event.preventDefault();
      return;
    }
    if (event.type === "mousedown" && target.closest(".autocomplete-menu")) {
      event.preventDefault();
      return;
    }
    if (event.type === "focusin") {
      if (source.closest(".autocomplete-field")) {
        source.dispatchEvent(new SourceEvent("focus"));
        const menu = source.closest(".autocomplete-field").querySelector(".autocomplete-menu"),
          local = target.closest(".autocomplete-field")?.querySelector(".autocomplete-menu");
        if (menu && local) {
          const holder = document.createElement("div");
          holder.innerHTML = widget(menu, true);
          const replacement = holder.firstElementChild;
          local.replaceWith(replacement);
          target.setAttribute("aria-controls", replacement.id);
          target.setAttribute("aria-expanded", "true");
        }
      }
      return;
    }
    if (event.type === "focusout") {
      if (pendingChanges.delete(target.dataset.specSource))
        source.dispatchEvent(new SourceEvent("change", { bubbles: true }));
      source.dispatchEvent(new SourceEvent("blur"));
      source.dispatchEvent(new SourceEvent("focusout", { bubbles: true }));
      refreshPlateGroup();
      // Change handlers may rebuild dynamic price controls. Reconnect their proxies.
      sourceRegistry.forEach((original, token) => {
        if (original.isConnected) return;
        const live = token.startsWith("id:")
          ? engineWindow.document.getElementById(token.slice(3))
          : token
              .slice(5)
              .split(".")
              .reduce((node, index) => node?.children[Number(index)], engineWindow.document.body);
        if (live) sourceRegistry.set(token, live);
      });
      syncProxyValues();
      // Keep the destination of a click or Tab in the DOM while applying validation.
      document.querySelectorAll("[data-spec-source]").forEach((proxy) => {
        const original = sourceRegistry.get(proxy.dataset.specSource);
        const from = original?.closest(".field,.toggle-line"),
          to = proxy.closest(".field,.toggle-line");
        if (!from || !to) return;
        const messages = from.querySelectorAll(".field__error,.field__note");
        to.querySelectorAll(".field__error,.field__note").forEach((node, index) => {
          const message = messages[index];
          if (message) {
            node.textContent = message.textContent;
            node.className = message.className;
            node.hidden = message.hidden;
          }
        });
      });
      const displayRows = productRows(productType);
      document.querySelectorAll("#productTables tbody tr:not([data-edit-group])").forEach((tr) => {
        const item = displayRows.find(
          (item) => String(item.index) === tr.dataset.record && String(item.row) === tr.dataset.size,
        );
        if (item) item.cells.forEach((value, index) => (tr.cells[index].textContent = value ?? "—"));
      });
      const result = editorController.result();
      document.querySelectorAll("#productTables tr[data-edit-group]").forEach((tr) => {
        if (productType === "flooring") {
          tr.cells[7].querySelector("p:last-child").textContent =
            engineWindow.document.getElementById("specFinalUnitPrice")?.textContent || "—";
          tr.cells[8].textContent = engineWindow.document.getElementById("specTotal")?.textContent || "—";
        } else {
          const item = result?.itemResults?.[Number(tr.dataset.editRow)];
          if (item) {
            tr.cells[6].textContent = join([
              n(item.area) + " м²",
              item.weight
                ? "Вес основы: " +
                  n(item.weight.min) +
                  (item.weight.min !== item.weight.max ? "–" + n(item.weight.max) : "") +
                  " кг"
                : "Вес основы: —",
            ]);
            tr.cells[7].querySelector("p:last-child").textContent = join([
              money(item.positionKnownPricePerPiece ?? item.positionPricePerPiece) + " / шт.",
              money(item.positionKnownPricePerM2 ?? item.positionPricePerM2) + " / м²",
            ]);
            tr.cells[8].textContent = money(item.positionKnownTotal ?? item.positionTotal);
          }
        }
      });
      renderExtras();
      const field = target.closest(".autocomplete-field");
      if (field)
        setTimeout(() => {
          if (!field.contains(document.activeElement)) {
            field.querySelector(".autocomplete-menu")?.classList.add("is-hidden");
            target.setAttribute("aria-expanded", "false");
          }
        }, 150);
      return;
    }
    try {
      if (event.type === "click") {
        if (source.tagName !== "BUTTON") return;
        if (rowSpecificChange(source, event)) separateEditedRow();
        event.preventDefault();
        source.click();
        refreshPlateGroup();
        renderKeepingFocus();
        return;
      }
      if (!["input", "change"].includes(event.type)) return;
      if (rowSpecificChange(source, event)) separateEditedRow();
      if (source.type === "file") {
        if (event.type !== "change") return;
        source.files = target.files;
      } else if (source.type === "checkbox" || source.type === "radio") source.checked = target.checked;
      else source.value = target.value;
      const sourceType =
        event.type === "input" &&
        (source.tagName === "SELECT" || source.type === "checkbox" || source.type === "radio")
          ? "change"
          : event.type;
      if (sourceType === "input" && source.type !== "file") pendingChanges.add(target.dataset.specSource);
      else if (sourceType === "change") pendingChanges.delete(target.dataset.specSource);
      source.dispatchEvent(new SourceEvent(sourceType, { bubbles: true }));
      if (!(sourceType === "input" && source.closest("#priceAdjustmentsList,#veneerConsumptionList")))
        refreshPlateGroup();
      renderKeepingFocus();
    } catch (error) {
      status("Не удалось изменить поле: " + error.message);
    }
  }
  function renderEdgeTable() {
    if (!editorController || productType !== "plate") {
      $("edgeSection").classList.add("is-hidden");
      $("edgeTable").innerHTML = "";
      return;
    }
    let rows = [];
    if (editorController && productType === "plate") {
      if (editorIndex !== null)
        rows = rows.filter(
          (row) =>
            !String(row[0]).startsWith(String(editorIndex + 1) + ".") &&
            String(row[0]) !== String(editorIndex + 1),
        );
      const edge = editorController.result()?.edge;
      if (edge && edge.mode !== "none") {
        // В отдельной кромке расчётный метраж по торцам может отличаться от вручную заказанного.
        const metersToOrder =
          edge.mode === "separate"
            ? (edge.orderedMeters ?? edge.meters ?? edge.calculatedMeters)
            : edge.calculatedMeters;
        rows.push([
          editorIndex === null ? "Новая позиция" : String(editorIndex + 1),
          "",
          "",
          "",
          n(edge.geometricMeters),
          n(metersToOrder),
          money(edge.pricePerRunningM),
          money(edge.materialCost),
          edge.operationPricingStatus === "included_in_production_quote"
            ? "В стоимости производства"
            : edge.operationPricingStatus === "not_required"
              ? "Не требуется"
              : money(edge.operationCost),
          "",
        ]);
      }
    }
    $("edgeSection").classList.toggle("is-hidden", !rows.length);
    if (!rows.length) {
      $("edgeTable").innerHTML = "";
      return;
    }
    const container = document.createElement("div");
    container.innerHTML = table([...edgeHeaders, "Действия"], rows);
    edgeMinimumIssues().forEach((message) => {
      const note = document.createElement("p");
      note.className = "field-warning";
      note.textContent = message + " Добавьте недостающий метраж одинаковой кромки или измените заказ.";
      container.append(note);
    });
    container.querySelectorAll("tbody tr").forEach((tr, i) => {
      const last =
        !!editorController &&
        productType === "plate" &&
        editorController.result()?.edge?.mode !== "none" &&
        i === rows.length - 1;
      if (last) {
        tr.dataset.editRow = "edge";
        tr.dataset.editGroup = "";
        const doc = engineWindow.document,
          separate = editorController.result()?.edge?.mode === "separate",
          prefix = separate ? "separateEdge" : "edge";
        tr.cells[1].innerHTML = sourceFields([prefix + "TypeSelect", prefix + "MaterialInput"]);
        tr.cells[2].innerHTML = sourceFields([
          prefix + "ThicknessSelect",
          prefix + "WidthSelect",
          prefix + "OrderWidthInput",
        ]);
        tr.cells[3].innerHTML =
          sourceFields([
            separate ? "separateEdgeSidesSelect" : "edgeSidesSelect",
            "edgeBevelSelect",
            "edgeCommentInput",
          ]) +
          widget(doc.getElementById("positionEdgeToggle")) +
          widget(doc.getElementById("positionEdgeOverrides"));
        tr.cells[5].innerHTML =
          sourceFields(separate ? ["separateEdgeMetersInput"] : []) +
          widget(doc.getElementById("separateEdgeMetersReset")) +
          "<p>" +
          esc(tr.cells[5].textContent) +
          "</p>";
        tr.lastElementChild.innerHTML =
          actionButton("save", "Сохранить", editorIndex, editingRow) +
          actionButton("cancel", "Отменить", editorIndex, editingRow);
      } else {
        const index = Number(String(rows[i][0]).split(".")[0]) - 1;
        tr.lastElementChild.innerHTML = actionButton("edit", "Редактировать", index, 0);
      }
    });
    container.querySelectorAll("tbody tr").forEach((tr, i) => {
      if (tr.hasAttribute("data-edit-group")) {
        Array.from(tr.cells).forEach((td, k) => (td.dataset.label = [...edgeHeaders, "Действия"][k]));
        return;
      }
      const article = document.createElement("article");
      article.className = "spec-edge-card";
      article.innerHTML =
        "<h3>Кромка · изделие " +
        esc(rows[i][0]) +
        "</h3>" +
        parameterList(edgeHeaders.slice(1).map((label, k) => [label, rows[i][k + 1]])) +
        '<div class="spec-row-actions">' +
        tr.lastElementChild.innerHTML +
        "</div>";
      tr.closest(".spec-table-wrap").before(article);
      tr.remove();
    });
    container.querySelectorAll(".spec-table-wrap").forEach((wrap) => {
      if (!wrap.querySelector("tbody tr")) wrap.remove();
      else wrap.classList.add("spec-edge-editor");
    });
    $("edgeTable").innerHTML = container.innerHTML;
    syncProxyValues();
  }

  async function prepareLegacyRecords() {
    const indexes = records
      .map((record, index) =>
        (record.productType === "plate" && record.pricingRevision !== "20261124-confirmed-answers") ||
        !record.editorState ||
        !record.specification ||
        (record.productType === "plate" && record.sizes.some((row) => !Object.hasOwn(row, "knownSubtotal")))
          ? index
          : null,
      )
      .filter((index) => index !== null);
    if (!indexes.length) return;
    busy = true;
    render();
    status("Подготовка сохранённых позиций…");
    const next = records.slice(),
      unresolved = [];
    try {
      for (const index of indexes) {
        try {
          const controller = await loadEngine(productType, records[index]),
            updated = controller.capture();
          if (updated)
            next[index] = {
              ...records[index],
              ...updated,
              id: records[index].id,
              createdAt: records[index].createdAt,
            };
          else {
            next[index] = { ...records[index], pricingUnavailable: true, pricingPartial: true };
            unresolved.push(String(index + 1));
          }
        } catch (error) {
          next[index] = { ...records[index], pricingUnavailable: true, pricingPartial: true };
          unresolved.push(String(index + 1));
        }
        closeEditor();
      }
      persist(next);
      status(
        unresolved.length
          ? "Проверьте параметры ранее сохранённых изделий: " + unresolved.join(", ") + "."
          : "",
      );
    } catch (error) {
      status("Не удалось обновить сохранённые позиции: " + error.message);
    } finally {
      closeEditor();
      busy = false;
      render();
    }
  }
  function validateOrder() {
    if (edgeMinimumIssues().length)
      return "Минимальный заказ одинаковой кромки — 50 пог. м. " + edgeMinimumIssues().join(" ");
    return "";
  }
  function pdfTable(title, headers, rows, widths) {
    return [
      { text: title, style: "sectionTitle" },
      {
        table: {
          headerRows: 1,
          dontBreakRows: false,
          widths: Common.fitPdfTableWidths(widths || headers.map(() => 1), 1.4),
          body: [
            headers.map((text) => ({ text, style: "tableHeader" })),
            ...rows.map((row) => row.map((value) => String(value ?? "—"))),
          ],
        },
        layout: { ...Common.pdfTableLayout(), paddingLeft: () => 1.4, paddingRight: () => 1.4 },
        margin: [0, 0, 0, 10],
      },
    ];
  }
  function breakdownValue(record, item) {
    if (inProduction(record) && !separatelyAddedMaterial(record, item))
      return quoteState().valid ? "В стоимости производства" : "Уточняется";
    const quotes = (record.productionCosts || []).filter((quote) =>
      quote.coveredReasons?.some((reason) => reason.startsWith("Калибровка:")),
    );
    if (item.value === 0 && /Калибровка/.test(item.label) && quotes.length) {
      return quotes.every((quote) => quote.status === "provided")
        ? "В стоимости производства"
        : quotes.some((quote) => quote.status === "provided")
          ? "Частично в стоимости производства; остаток уточняется"
          : "Уточняется";
    }
    return money(item.value);
  }
  function buildFlooringPdf(result) {
    const positions = records.map((record) => {
      const characteristics = Object.fromEntries(record.specification?.characteristics || []);
      const collection = characteristics["Коллекция"];
      const name = characteristics["Наименование"];
      const shown = new Set([
        "Порода",
        "Порода дерева",
        "Порода дерева и оттенок",
        "Тип",
        "Тип шпона",
        "Страна происхождения",
        "Страна происхождения шпона",
        "Рисунок",
        "Тип рисунка",
        "Коллекция",
        "Наименование",
        "Верхний слой",
        "Нижний слой",
        "Толщина",
        "Общая толщина",
        "Сортировка",
        "Длина",
        "Ширина",
        "Наличие фаски",
        "Тип соединения",
        "Раскладка",
        "Угол торцевого реза",
        "Площадь помещения",
        "Запас на укладку",
        "Метраж с запасом",
        "Итого к расчёту",
        "Покрытие",
        "Финишное покрытие",
        "Степень блеска",
        "Водяной тёплый пол",
        "Конструкция",
        "Цена за м² с НДС",
        "Стоимость до скидки",
        "Скидка",
        "Итого с НДС",
        "В том числе НДС",
        "Комментарий",
        "Файлы",
        "Файлы к позиции",
        "Описание раскладки",
        "Файлы индивидуальной раскладки",
      ]);
      const fallback = "Уточняется";
      return {
        species: record.species,
        collection,
        name,
        type: record.materialType,
        country: record.country,
        grain: record.patternType,
        topLayer: record.topLayer,
        base: record.base,
        baseThickness: record.baseThickness,
        totalThickness: record.totalThickness,
        layout: record.patternName,
        length: record.length,
        width: record.width,
        angle: record.angle,
        area: record.baseArea,
        waste: record.wastePercent,
        areaWithWaste: record.areaWithWaste,
        unitPrice: record.pricingUnavailable ? null : record.finalUnitPrice,
        total: known(record),
        priceFallback: fallback,
        chamfer: record.chamfer,
        connection: record.connection,
        coating: record.coatingName,
        gloss: record.gloss,
        heating: characteristics["Водяной тёплый пол"],
        sorting: record.sorting,
        construction: characteristics["Конструкция"],
        layoutComment: record.customPatternDescription,
        layoutFiles: record.customPatternFile,
        comment: record.comment,
        files: record.files,
        extraRows: [
          ...supplemental(record).filter(([key]) => !shown.has(key)),
          ...(record.specification?.breakdown || []).map((item) => [
            item.label,
            breakdownValue(record, item),
          ]),
          ...(Number.isFinite(record.specification?.unallocatedCost) &&
          record.specification.unallocatedCost !== 0
            ? [["Общие затраты (уже включены в итог)", money(record.specification.unallocatedCost)]]
            : []),
        ],
        warnings: effectiveWarnings(record),
      };
    });
    return window.WoodstockFlooringPdf.build({
      mode: "detailed",
      createdAt: order.createdAt,
      status: order.orderStatusSelect,
      client: {
        name: order.clientNameInput,
        phone: order.clientPhoneInput,
        email: order.clientEmailInput,
        company: order.clientTypeSelect === "company" ? order.companyNameInput : null,
        inn: order.clientTypeSelect === "company" ? order.clientInnInput : null,
      },
      manager: { name: order.managerNameInput, branch: order.branchSelect },
      positions,
      total: { value: result.total, vat: result.vat, partial: result.partial },
      conditions: conditions().map((row) => [
        "Позиция " + row[0] + " · " + row[2],
        [row[3], row[4]].filter(Boolean).join(" · "),
      ]),
      services: serviceRows(),
      serviceComment: order.servicesCommentInput,
    });
  }
  function buildPdf() {
    if (edgeMinimumIssues().length)
      throw new Error("Минимальный заказ одинаковой кромки — 50 пог. м. " + edgeMinimumIssues().join(" "));
    const groups = [productType]
      .map((type) => ({ type, rows: productRows(type) }))
      .filter((group) => group.rows.length);
    const first = groups[0],
      result = totals(),
      before = [];
    if (!first) throw new Error("Добавьте хотя бы одну позицию.");
    if (productType === "flooring") return buildFlooringPdf(result);
    if (productionRows().length)
      before.push(
        ...pdfTable("Общая стоимость производства", ["Параметр", "Значение"], productionRows(), [230, 309]),
      );
    const title = (type) => (type === "plate" ? "Плитные материалы и изделия" : "Инженерная доска");
    const headers = (type) => (type === "plate" ? panelHeaders : floorHeaders);
    const widths = [productType === "plate" ? 24 : 14, 58, 80, 54, 65, 72, 62, 65, 64, 85];
    groups.slice(1).forEach((group) =>
      before.push(
        ...pdfTable(
          title(group.type),
          headers(group.type),
          group.rows.map((item) => item.cells),
          widths,
        ),
      ),
    );
    if (edgeRows().length)
      before.push(
        ...pdfTable("Спецификация кромки — стоимость уже включена в итог изделий", edgeHeaders, edgeRows()),
      );
    before.push(
      ...pdfTable(
        "Данные менеджера и клиента",
        ["Параметр", "Значение"],
        [
          ["Менеджер / ЛПР", order.managerNameInput],
          ["Филиал", order.branchSelect],
          ["Статус расчёта", order.orderStatusSelect],
          ["Тип клиента", order.clientTypeSelect === "company" ? "Юрлицо" : "Физлицо"],
          ...(order.clientTypeSelect === "company"
            ? [
                ["Компания", order.companyNameInput || "—"],
                ["ИНН", order.clientInnInput || "—"],
              ]
            : []),
        ],
        [130, 409],
      ),
    );
    records.forEach((record, index) => {
      if (record.productType !== "plate" && record.specification?.breakdown?.length)
        before.push(
          ...pdfTable(
            "Изделие " + (index + 1) + " — рассчитанные составляющие",
            ["Составляющая", "Стоимость с НДС"],
            (inProduction(record) ? materialParts(record) : record.specification.breakdown)
              .map((item) => [item.label, breakdownValue(record, item)])
              .concat(
                edgeDiscount(record).delta
                  ? [["Объёмная корректировка материала кромки", money(edgeDiscount(record).delta)]]
                  : [],
              ),
            [400, 139],
          ),
        );
      if (effectiveWarnings(record).length)
        before.push({ text: effectiveWarnings(record).join("\n"), style: "infoSmall", margin: [0, 0, 0, 8] });
      if (record.productType !== "plate" && record.specification?.unallocatedCost)
        before.push({
          text:
            "Общие затраты изделия " +
            (index + 1) +
            ", не распределённые по строкам: " +
            money(record.specification.unallocatedCost) +
            ". Уже включены в итог.",
          style: "infoSmall",
        });
    });
    if (services().length)
      before.push(...pdfTable("Упаковка и услуги", ["Услуга", "Стоимость"], serviceRows(), [400, 139]));
    if (order.servicesCommentInput)
      before.push({ text: "Комментарий к услугам: " + order.servicesCommentInput, style: "infoText" });
    if (conditions().length)
      before.push(
        ...pdfTable(
          "Применённые ценовые условия — уже учтены в цене",
          ["Изделие", "Составляющая", "Условие", "Значение", "Результат"],
          conditions(),
          [28, 100, 160, 120, 131],
        ),
      );
    before.push(
      ...pdfTable(
        "Итог по изделиям",
        ["Изделие", "Стоимость с НДС"],
        records
          .map((record, index) => [index + 1 + ". " + (record.title || record.species), money(known(record))])
          .concat(
            quoteState().scope.length
              ? [["Производство для клиента общей суммой", money(quoteState().clientCost)]]
              : [],
          ),
        [400, 139],
      ),
    );
    const product = {
      title: title(first.type),
      subtitle: "Подробный расчёт",
      widths,
      header: headers(first.type).map((text) => ({ text, style: "tableHeader" })),
      rows: first.rows.map((item) =>
        item.cells.map((cell, index) =>
          first.type === "plate" && index === 0 ? { text: String(cell), noWrap: true } : cell,
        ),
      ),
      dontBreakRows: false,
      beforePrice: before,
      afterPrice: [
        {
          text: result.partial
            ? "* Частичная стоимость: учтены только рассчитанные составляющие. Стоимость кромки и общих затрат не начисляется повторно."
            : "Стоимость кромки и общих затрат уже включена в итог.",
          style: "infoSmall",
        },
        ...(result.partial ? [{ text: $("partialNote").textContent, style: "infoText" }] : []),
      ],
    };
    const doc = Common.createPdfDocument(
      {
        createdAt: order.createdAt,
        contact: {
          name: order.clientNameInput,
          phone: order.clientPhoneInput,
          email: order.clientEmailInput,
          city: order.branchSelect,
        },
        pricing: { total: result.total, vat: result.vat, partial: result.partial, finalPricePerM2: null },
      },
      product,
    );
    // Branch belongs to the manager, not to the client. Keep the existing client layout with the correct label.
    const client = doc.content.find((node) => node.table?.body?.[0]?.[0]?.stack?.[0]?.text === "Имя");
    if (client) {
      client.table.body[0][2].stack[0].text = "Компания";
      client.table.body[0][2].stack[1].text =
        order.clientTypeSelect === "company" ? order.companyNameInput || "—" : "—";
    }
    doc.content[0].columns[2].stack = doc.content[0].columns[2].stack.filter(
      (node) => !node.text?.startsWith("Номер расчёта:"),
    );
    // Individual row prices are already shown; an aggregate price must not replace them.
    const totalStack = doc.content.find((node) =>
      node.stack?.some((part) => part.text === "Расчётная цена за м² с НДС"),
    );
    if (totalStack) {
      totalStack.stack = totalStack.stack.slice(3);
      totalStack.unbreakable = true;
    }
    return doc;
  }
  window.WoodstockSpecification = {
    engineReady(controller, sourceWindow) {
      const pending = pendingEditor;
      if (!pending) return;
      try {
        if (pending.record) controller.restoreRecord(State.clone(pending.record));
        engineWindow = sourceWindow;
        pendingEditor = null;
        pending.resolve(controller);
      } catch (error) {
        pendingEditor = null;
        pending.reject(error);
      }
    },
    engineFailed(message) {
      if (pendingEditor) pendingEditor.reject(new Error(message));
      pendingEditor = null;
    },
    context: () => State.clone(records.filter((record) => record.id !== pendingEditor?.record?.id)),
    buildPdf,
    excelSheets,
    totals,
    quoteState,
    edgeDiscount,
    records: () => State.clone(records),
  };
  document.addEventListener(
    "toggle",
    (event) => {
      const node = event.target;
      if (!node.matches?.("[data-card-key]")) return;
      if (node.open) expandedCards.add(node.dataset.cardKey);
      else expandedCards.delete(node.dataset.cardKey);
    },
    true,
  );
  ["productionCostInput", "productionMarkupInput"].forEach((id) =>
    $(id).addEventListener("input", () => {
      order.productionCostDraft = $("productionCostInput").value;
      order.productionMarkupDraft = $("productionMarkupInput").value;
      if (order.productionQuote) order.productionQuote.signature = "";
      saveOrder();
    }),
  );
  $("confirmProduction").addEventListener("click", () => {
    const cost = decimal($("productionCostInput").value),
      markup = decimal($("productionMarkupInput").value);
    if (
      !productionScope().length ||
      cost === null ||
      cost <= 0 ||
      !Number.isSafeInteger(Math.round(cost * 100)) ||
      markup === null ||
      markup < 0 ||
      !Number.isSafeInteger(Math.round(cost * (1 + markup / 100) * 100))
    ) {
      $("productionStatus").textContent =
        "Введите положительную себестоимость с точностью до копеек и неотрицательную наценку. Итоговая сумма должна быть корректным денежным значением.";
      return;
    }
    order.productionQuote = {
      cost,
      markup,
      signature: quoteSignature(),
      scope: productionScope().map((record) => ({
        id: record.id,
        includedComponents: (record.specification?.breakdown || [])
          .filter((item) => !separatelyAddedMaterial(record, item))
          .map((item) => item.label),
        separateComponents: materialParts(record).map((item) => item.label),
      })),
      confirmedAt: new Date().toISOString(),
    };
    saveOrder();
    render();
  });
  $("addPosition").addEventListener("click", () => {
    location.href = (productType === "flooring" ? "flooring.html" : "panels.html") + "?fromSpecification=1";
  });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const index = button.dataset.index === "null" ? null : Number(button.dataset.index),
      row = Number(button.dataset.row);
    if (button.dataset.action === "edit") openEditor(index, row);
    else if (button.dataset.action === "save") commitEditor();
    else if (button.dataset.action === "cancel") {
      closeEditor();
      busy = false;
      render();
      status("Изменения отменены.");
    } else mutate(button.dataset.action, index, row);
  });
  ["input", "change", "click", "focusin", "focusout", "mousedown", "keydown"].forEach((type) =>
    document.addEventListener(type, proxyEvent),
  );
  document.querySelectorAll("[data-order]").forEach((node) => {
    node.addEventListener("input", saveOrder);
    node.addEventListener("change", saveOrder);
  });
  function excelSheets() {
    const result = totals(),
      cost = (value) => (Number.isFinite(value) ? value : "Уточняется");
    const sheets = [
      {
        name: "Спецификация",
        rows: [
          ["WOODSTOCK", productType === "plate" ? "Спецификация плит" : "Спецификация инженерной доски"],
          ["Дата", new Date(order.createdAt).toLocaleDateString("ru-RU")],
          ["Статус", result.partial ? "Неполный расчёт" : "Расчёт выполнен"],
          ["Изделие", "Стоимость с НДС, ₽"],
          ...records.map((record, index) => [
            index +
              1 +
              ". " +
              (record.title || record.species) +
              (inProduction(record) ? " — материалы отдельно" : ""),
            cost(known(record)),
          ]),
          ...(quoteState().scope.length
            ? [["Производство для клиента общей суммой", cost(quoteState().clientCost)]]
            : []),
          [result.partial ? "Стоимость рассчитанной части с НДС, ₽" : "Итого с НДС, ₽", cost(result.total)],
          ["В том числе НДС, ₽", cost(result.vat)],
          ...(result.partial
            ? [["Примечание", "Полная стоимость уточняется. Учтены только известные составляющие."]]
            : []),
          ...records.flatMap((record, index) =>
            effectiveWarnings(record).map((note) => ["Изделие " + (index + 1), note]),
          ),
        ],
      },
    ];
    const detailHeaders =
      productType === "plate"
        ? [
            "№",
            "Основа",
            "Лицевая сторона",
            "Обратная сторона",
            "Раскладка / рисунок",
            "Длина, мм",
            "Ширина, мм",
            "Количество, шт.",
            "Площадь, м²",
            "Обработка",
            "Цена за шт. с НДС, ₽",
            "Цена за м² с НДС, ₽",
            "Сумма с НДС, ₽",
            "Примечания",
          ]
        : [
            "№",
            "Конструкция и шпон",
            "Сортировка и рисунок",
            "Длина, мм",
            "Ширина, мм",
            "Соединение / фаска",
            "Раскладка",
            "Площадь помещения, м²",
            "Запас, %",
            "К расчёту, м²",
            "Покрытие",
            "Цена за м² с НДС, ₽",
            "Сумма с НДС, ₽",
            "Примечания",
          ];
    const detailRows = records.flatMap((record, index) =>
      record.productType === "plate"
        ? record.sizes.map((row, i) => {
            const cells = panelCells(record, row, index + 1 + "." + (row.position ?? i + 1)),
              pricing = !record.pricingUnavailable && !inProduction(record),
              delta = edgeDiscount(record)
                .entries.filter((entry) => entry.part.position === row.position)
                .reduce((sum, entry) => sum + entry.delta, 0);
            const amount = pricing
              ? cost(Number.isFinite(row.knownSubtotal) ? row.knownSubtotal + delta : row.total)
              : inProduction(record)
                ? "Производство общей суммой; материалы в итоге изделия"
                : "Уточняется";
            return [
              cells[0],
              cells[1],
              material(record.materialSides?.A, record.veneerA),
              record.sides === 2 ? material(record.materialSides?.B, record.sideB) : record.sideB,
              cells[3],
              row.length,
              row.width,
              row.quantity,
              row.area,
              cells[5],
              pricing
                ? cost(
                    Number.isFinite(row.knownPricePerPiece)
                      ? row.knownPricePerPiece + delta / row.quantity
                      : row.pricePerPiece,
                  )
                : "Уточняется",
              pricing
                ? cost(
                    Number.isFinite(row.knownPricePerM2)
                      ? row.knownPricePerM2 + delta / row.area
                      : row.pricePerM2,
                  )
                : "Уточняется",
              amount,
              cells[9],
            ];
          })
        : [
            [
              String(index + 1),
              floorCells(record, "")[1],
              join([record.sorting, record.patternType]),
              record.length,
              record.width,
              join([record.connection, record.chamfer]),
              record.patternName,
              record.baseArea,
              record.wastePercent,
              record.areaWithWaste,
              record.coatingName,
              cost(record.finalUnitPrice),
              cost(known(record)),
              remainingParameters(record),
            ],
          ],
    );
    sheets.push({ name: "Деталировка", rows: [detailHeaders, ...detailRows] });
    const edges = edgeRows();
    if (edges.length)
      sheets.push({
        name: "Кромка",
        rows: [["Стоимость уже включена в итог изделий"], edgeHeaders, ...edges],
      });
    const scope = quoteState().scope;
    if (scope.length)
      sheets.push({
        name: "Запрос производства",
        rows: [
          ["WOODSTOCK", "Общий запрос производства"],
          [
            "Состав суммы",
            "Основа, материалы и работы отмеченных изделий; кроме шпона и отдельно заказанной кромки в рулоне. Бумага и кромка для облицовки входят в сумму. Исключения указаны ниже.",
          ],
          ...scope.flatMap((record) => [
            [],
            ["Изделие " + (records.indexOf(record) + 1), record.title],
            ["Причина запроса", requestReasons(record).join("; ")],
            ...requestParameters(record),
            [
              "Строка",
              "Размер, мм",
              "Шт.",
              "Изготовление",
              "Покрытие",
              "Кромка: стороны и материал",
              "Переход рисунка",
              "Комментарии и файлы",
            ],
            ...requestSizeRows(record),
          ]),
          [],
          ["Составляющая", "Сумма с НДС, ₽"],
          ["Себестоимость производства", cost(quoteState().cost)],
          ["Наценка, %", cost(quoteState().markup)],
          ["Производство для клиента", cost(quoteState().clientCost)],
        ],
      });
    sheets.push({
      name: "Оформление",
      rows: [
        ["Параметр", "Значение"],
        ...[
          ["Менеджер / ЛПР", order.managerNameInput],
          ["Филиал", order.branchSelect],
          ["Статус", order.orderStatusSelect],
          ["Клиент", order.clientNameInput],
          ["Телефон", order.clientPhoneInput],
          ["Email", order.clientEmailInput],
          ["Тип клиента", order.clientTypeSelect === "company" ? "Юрлицо" : "Физлицо"],
          ...(order.clientTypeSelect === "company"
            ? [
                ["Компания", order.companyNameInput],
                ["ИНН", order.clientInnInput],
              ]
            : []),
          ...serviceRows().map((row) =>
            row[0].startsWith("Упаковка:") && packagingState().valid
              ? [row[0], packagingState().clientCost]
              : row,
          ),
          ["Комментарий к услугам", order.servicesCommentInput],
        ],
        ...(conditions().length
          ? [
              [],
              ["Применённые условия — уже учтены"],
              ["Изделие", "Составляющая", "Условие", "Значение", "Результат"],
              ...conditions(),
            ]
          : []),
      ],
    });
    return sheets;
  }
  $("downloadExcel").addEventListener("click", () => {
    const output = $("downloadStatus");
    output.textContent = "";
    if (editorController || busy) {
      output.textContent = "Сначала сохраните или отмените изменения позиции.";
      return;
    }
    saveOrder();
    const error = validateOrder();
    if (error) {
      output.textContent = error;
      return;
    }
    if (edgeMinimumIssues().length) {
      output.textContent =
        "Минимальный заказ одинаковой кромки — 50 пог. м. " + edgeMinimumIssues().join(" ");
      return;
    }
    try {
      window.WoodstockExcel.download(excelSheets(), "woodstock-specification.xlsx");
    } catch (error) {
      output.textContent = "Не удалось сформировать Excel: " + error.message;
    }
  });
  $("downloadSpecification").addEventListener("click", () => {
    const output = $("downloadStatus");
    output.textContent = "";
    if (editorController || busy) {
      output.textContent = "Сначала сохраните или отмените изменения позиции.";
      return;
    }
    saveOrder();
    const error = validateOrder();
    if (error) {
      output.textContent = error;
      return;
    }
    try {
      Common.downloadDocument(buildPdf(), "woodstock-specification.pdf", output);
    } catch (error) {
      output.textContent = "Не удалось сформировать PDF: " + error.message;
    }
  });
  try {
    const all = State.read();
    all.forEach((record) => {
      if (record.productType !== "plate") return;
      const fractionalSizes = (record.sizes || []).filter(
        (row) => !Number.isInteger(Number(row.length)) || !Number.isInteger(Number(row.width)),
      );
      if (fractionalSizes.length) {
        const warning = "Ошибка размеров: укажите длину и ширину целыми числами миллиметров.";
        fractionalSizes.forEach((row) => {
          row.pricingPartial = true;
          row.pricingComplete = false;
          row.pendingCosts = [...new Set([...(row.pendingCosts || []), warning])];
        });
        record.pricingPartial = true;
        record.warnings = [...new Set([...(record.warnings || []), warning])];
      }
      if (Number(record.baseThickness) !== 21) return;
      const sizes = (record.sizes || []).filter(
        (row) =>
          row.manufacturingType === "exact" || (!row.manufacturingType && row.cleanCuttingRequired === true),
      );
      if (!sizes.length) return;
      const warning =
        "Максимальный чистовой размер для основы 21 мм не подтверждён. Согласуйте размер с производством.";
      sizes.forEach((row) => {
        row.productionFitStatus = "unconfirmed";
        row.pricingPartial = true;
        row.pricingComplete = false;
        row.pendingCosts = [...new Set([...(row.pendingCosts || []), warning])];
      });
      record.pricingPartial = true;
      if (!(record.warnings || []).some((note) => note.includes(warning)))
        record.warnings = [...(record.warnings || []), warning];
    });
    if (!requestedType && all.length)
      productType = all[all.length - 1].productType === "flooring" ? "flooring" : "plate";
    records = all.filter((record) => record.productType === productType);
    otherRecords = all.filter((record) => record.productType !== productType);
    sessionStorage.setItem("woodstockSpecificationProduct", productType);
    order = JSON.parse(sessionStorage.getItem(metadataKey) || "{}");
    pruneSizeApprovals();
    document.querySelector("h1").textContent =
      productType === "flooring" ? "Спецификация инженерной доски" : "Спецификация плит";
    if (!order.createdAt) order.createdAt = records[0]?.createdAt || new Date().toISOString();
    delete order.number;
    let changed = false;
    records.forEach((record) => {
      if (!record.id) {
        record.id = uid();
        changed = true;
      }
    });
    if (changed) persist();
    document.querySelectorAll("[data-order]").forEach((node) => {
      if (order[node.id] !== undefined) {
        if (node.type === "checkbox") node.checked = order[node.id];
        else node.value = order[node.id];
      }
    });
    $("productionCostInput").value = order.productionCostDraft ?? order.productionQuote?.cost ?? "";
    $("productionMarkupInput").value = order.productionMarkupDraft ?? order.productionQuote?.markup ?? "50";
    saveOrder();
    render();
    prepareLegacyRecords();
  } catch (error) {
    status("Не удалось открыть спецификацию: " + error.message);
    $("downloadSpecification").disabled = true;
  }
})();
