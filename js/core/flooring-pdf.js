/* Shared A4 engineering flooring specification. No calculations are performed here. */
(() => {
  "use strict";
  // Original PNG embedded in the supplied logo.svg (211 × 36); no downsampling.
  const logo =
    "data:image/png;base64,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";
  const chatQr =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAJMAAACTAQAAAACinha4AAAC30lEQVR42uVWsY7TShQ9Y0eMC4gX0fCkWcYIPoDtZqWVnAJpy/cHr+AL4qVFcSIaqiR8wFLwF3QTgeR0+wWIyToSSK/xhGYiTXwpCOwuy6IdShi5urrjc8+ZY59hhB/XIsLl9QfVWIL5pkw2ZW+JDcuACAR/1uLRABFatGc1BwdE8PmH1Tp7qZdM7x419AyI4PTd4fe+Gv9dhcsWj6Herfbk0YzudUY7QAQYc65nOPwFD0ryZp5N+fI3NEgr80qBevtHV/Z1gCw7P0sBgBpypTMpYcBjeksLMj/HSHqfzjTYxWsA5MFsJYqvTwNOJkJ0HjtBAkRgw5tntRt4BICIyBJSEoWmERFdhfuz2gqbIUAMdLikZLFzfa1AjSKr4xYm1TRxcnJ9XJCtBCDbHIVGHzJoZqiPk+r96I3vKrmj3k1DZqZKsMoXTk6cbEE2SKu9j+U+T9PF6QmeaxamFQeUL3VNlemrUL7xSGdTiNVa3sMiCsRNHbpKNrweK5OG4KaWTk/odI5Xe9lqfvAkSGeNlGrrkDqfutiGeKOBHKNuIJBLS3GArzpg7qElTN3/3ZMHt/bXz0O+/VtJxXpskYjj3j+3dYYgnXMBLga5bBE38GUI31bRWHlGoqhkq2oK4vti0fBlHzXWxs4RNLN10mrZQE6cnFRhZ0QE8Hqc160iq0P8DGrzukU80p453wWCtGpywYhaJfq8njhTBO3ldQtRUk1EIy3DPJmbATd9VTcwUCG4HbAXcexY2mzu6IPi3wc+7IzQ536Q+y6PG4gy7IzIEkptUmcKCvznsKS7lhE/eAIx3frqQu5v+y7k/hbX5abNfUo1VXJEMZHpwOn18Fp8zUHp/IDHY+6BbaZcyP1fe3zOn1rD3mSpmw2vr3PnG/yhMbPqOBH9K/deyP2tN8gNeD3RZLVscxRkIiTAZb69T5fe15nd/6x3T4Hj3uz2SHSBH3L/233ofO4DANhfdhf9ApZRogiuFcJCAAAAAElFTkSuQmCC";
  const careQr =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADsAAAA7AQAAAADtXs8eAAAB6klEQVR42i3LT0iTYRzA8e9+z8tyMdyWCQtsLQwsMio8lC3pJQmLyO4VuLBDEYkW9IcI3rp0qJtEByE9JhQZmFBIvivRKEkSAyPJpy1hgZZrY073vr5d/Nw/WE6+98acnTQ42nBFD+T6ZKTYt8b1bZak1ekHl4o5VMQodg1uKWcFNABCcC5eOqaRmLpQveSFkEkAspZxtRDLlPyNcbzlu+WLK54W1pvCmf+6sPvUNFWFkBEtj8eNMw/D/YObVr8JgOOBEZqYLozVR0z1IntgufL9RL+AAT6g0wxGTxy0IKiujbqjLVoARRSoaYmMZ8smsjSzNLuiK5K43t/uYo9fky+sqaGo30aH/iRjmZSNb6ZD1d3JJQVA2wJdI+6vDz9aNe+a720YyIxp8VlYAL6t7VVPX9X/mzKGKh7ZHbUbkXBcqLYF0om0t+YENF2FmHqbeGnjWItNRfexxmFxuOje1zy5GWypTKPV56YhAofOLgjrjFxu8+9zq88aJWxP7vw5nkIQugFUW36xfdfrkyad+/Ij+2v82ue+CUfbegOrIubwPNkIyjfaczl9/FM1JHKueyuv5Qh4jg1KIt/PB27Hngtez2xdcwoBlMEOk+2HKxOlGb9We8sfGwJtrVFJAWFT4souTdV+qV/Y8x+Y1cxJDdEg0gAAAABJRU5ErkJggg==";
  // Numbering is local to this prototype; production must assign it on the server.
  const volatile = new Map();
  function read(key, session = false) {
    try {
      return (
        (session ? window.sessionStorage : window.localStorage).getItem(key) || volatile.get(key) || null
      );
    } catch {
      return volatile.get(key) || null;
    }
  }
  function write(key, value, session = false) {
    volatile.set(key, value);
    try {
      (session ? window.sessionStorage : window.localStorage).setItem(key, value);
    } catch {}
  }
  function fingerprint(data) {
    const value = JSON.stringify({ ...data, createdAt: undefined, number: undefined });
    let a = 2166136261,
      b = 2246822519;
    for (let i = 0; i < value.length; i++) {
      a = Math.imul(a ^ value.charCodeAt(i), 16777619);
      b = Math.imul(b ^ value.charCodeAt(i), 3266489917);
    }
    return (a >>> 0).toString(16) + (b >>> 0).toString(16);
  }
  function numberFor(data) {
    const key = "woodstock:calculation:last:" + data.mode;
    const signature = fingerprint(data);
    let last = null;
    try {
      last = JSON.parse(read(key, true) || "null");
    } catch {}
    if (last?.signature === signature) return last;
    const date = new Date(data.createdAt || Date.now());
    const pad = (n) => String(n).padStart(2, "0");
    const day = String(date.getFullYear()) + pad(date.getMonth() + 1) + pad(date.getDate());
    const counterKey = "woodstock:calculation:sequence:" + day;
    const previous = Number(read(counterKey) || 0);
    const sequence = (Number.isSafeInteger(previous) && previous >= 0 ? previous : 0) + 1;
    write(counterKey, String(sequence));
    const next = {
      signature,
      number: "№" + day + "-" + String(sequence).padStart(4, "0"),
      createdAt: date.toISOString(),
    };
    write(key, JSON.stringify(next), true);
    return next;
  }
  const ink = "#202020",
    muted = "#65645F",
    pale = "#F3F1ED",
    rule = "#D4D0C8";
  const fmt = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 });
  const rub = new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  const present = (v) => v !== null && v !== undefined && String(v).trim() !== "" && String(v).trim() !== "—";
  const amount = (v, fallback = "Уточняется") => (Number.isFinite(v) ? rub.format(v) : fallback);
  const unit = (v, u) => (Number.isFinite(v) ? `${fmt.format(v)}${u}` : "");
  function names(v) {
    if (!Array.isArray(v)) return "";
    const parts = [];
    for (const f of v) {
      const name = typeof f === "string" ? f : f?.name;
      if (!present(name)) continue;
      if (parts.length) parts.push({ text: ", " });
      const url = typeof f === "object" ? f.downloadUrl || f.url : null;
      parts.push({
        text: String(name),
        ...(typeof url === "string" && /^https:\/\//i.test(url)
          ? { link: url, decoration: "underline" }
          : {}),
      });
    }
    return parts.length ? parts : "";
  }
  const link = (text, url) => [{ text, link: url, decoration: "underline" }];
  const val = (v, fallback = "—") => (present(v) ? String(v) : fallback);
  const lines = (rows) => rows.filter((r) => present(r[1]));
  const heading = (text, margin = [0, 17, 0, 5]) => ({
    text,
    style: "sectionTitle",
    margin,
    headlineLevel: 1,
  });
  const layout = {
    hLineWidth: (i, node) => (i === 0 ? 0.65 : i === node.table.body.length ? 0 : 0.4),
    vLineWidth: () => 0,
    hLineColor: (i) => (i === 0 ? "#55544F" : rule),
    paddingLeft: () => 0,
    paddingRight: () => 0,
    paddingTop: () => 1.8,
    paddingBottom: () => 1.8,
  };
  function rowsTable(rows, { top = true, widths = ["44%", "*"], empty = "Нет данных" } = {}) {
    const usable = lines(rows);
    if (!usable.length) return { text: empty, color: muted, fontSize: 8, margin: [0, 2, 0, 3] };
    return {
      table: {
        widths,
        body: usable.map(([label, value, bold]) => [
          { text: String(label), color: muted, fontSize: 8 },
          {
            text: Array.isArray(value) ? value : String(value),
            alignment: "right",
            bold: Boolean(bold),
            fontSize: 8,
          },
        ]),
        dontBreakRows: false,
      },
      layout: {
        ...layout,
        hLineWidth: (i, node) => (i === 0 ? (top ? 0.65 : 0) : i === node.table.body.length ? 0 : 0.4),
      },
    };
  }
  function card(stack, margin = [0, 0, 0, 8], width = 539) {
    const cap = (top) => ({
      svg: top
        ? '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          width +
          '" height="4"><path d="M0 4 Q0 0 4 0 H' +
          (width - 4) +
          " Q" +
          width +
          " 0 " +
          width +
          ' 4 Z" fill="' +
          pale +
          '"/></svg>'
        : '<svg xmlns="http://www.w3.org/2000/svg" width="' +
          width +
          '" height="4"><path d="M0 0 H' +
          width +
          " Q" +
          width +
          " 4 " +
          (width - 4) +
          ' 4 H4 Q0 4 0 0 Z" fill="' +
          pale +
          '"/></svg>',
      width,
    });
    return {
      stack: [
        cap(true),
        {
          table: { widths: ["*"], body: stack.map((node) => [node]), dontBreakRows: false },
          layout: {
            hLineWidth: () => 0,
            vLineWidth: () => 0,
            fillColor: () => pale,
            paddingLeft: () => 15,
            paddingRight: () => 15,
            paddingTop: (i) => (i === 0 ? 7 : 3),
            paddingBottom: (i, node) => (i === node.table.body.length - 1 ? 7 : 3),
          },
        },
        cap(false),
      ],
      margin,
      unbreakable: true,
    };
  }
  // Split long comments into bounded chunks; keep the label on each continuation.
  function commentRows(label, value) {
    if (!present(value)) return [];
    const text = String(value),
      chunks = [];
    for (let offset = 0; offset < text.length;) {
      let end = Math.min(text.length, offset + 950);
      if (end < text.length) {
        const boundary = text.lastIndexOf(" ", end);
        if (boundary > offset + 600) end = boundary + 1;
      }
      chunks.push([chunks.length ? label + " (продолжение)" : label, text.slice(offset, end)]);
      offset = end;
    }
    return chunks;
  }
  function placeholder(label, caption, w, h) {
    return {
      stack: [
        {
          canvas: [
            { type: "rect", x: 0, y: 0, w, h, color: "#E7E4DF", lineColor: "#D5D1CA", lineWidth: 0.5 },
            {
              type: "line",
              x1: w / 2 - 9,
              y1: h / 2 - 9,
              x2: w / 2 + 9,
              y2: h / 2 + 9,
              lineWidth: 0.5,
              lineColor: "#A39D92",
            },
            {
              type: "line",
              x1: w / 2 + 9,
              y1: h / 2 - 9,
              x2: w / 2 - 9,
              y2: h / 2 + 9,
              lineWidth: 0.5,
              lineColor: "#A39D92",
            },
          ],
        },
        { text: label, fontSize: 7, color: muted, margin: [0, 3, 0, 1] },
        { text: val(caption), fontSize: 7.5, margin: [0, 0, 0, 6] },
      ],
    };
  }
  function positionCard(p, index) {
    const material = lines([
      ["Коллекция", p.collection],
      ["Наименование", p.collection ? p.name : ""],
      ["Порода", p.collection ? "" : p.species],
      ["Тип", p.type],
      ["Страна происхождения", p.country],
      ["Рисунок", p.grain],
      ["Верхний слой", p.topLayer],
      ["Нижний слой", [p.base, unit(p.baseThickness, " мм")].filter(present).join(" · ")],
      ["Общая толщина", unit(p.totalThickness, " мм")],
    ]);
    const dimensions =
      Number.isFinite(p.length) && Number.isFinite(p.width)
        ? `${fmt.format(p.length)} × ${fmt.format(p.width)} мм`
        : "";
    const metrage = lines([
      ["Раскладка", p.layout],
      ["Размер доски", dimensions],
      ["Длина", dimensions ? "" : unit(p.length, " мм")],
      ["Ширина", dimensions ? "" : unit(p.width, " мм")],
      ["Угол торцевого реза", p.angleText || unit(p.angle, "°")],
      ["Площадь помещения", unit(p.area, " м²")],
      ["Запас на укладку", unit(p.waste, "%")],
      ["Метраж с запасом", unit(p.areaWithWaste, " м²")],
      ["Цена за м² с НДС", amount(p.unitPrice, p.priceFallback)],
      ["Стоимость позиции с НДС", amount(p.total, p.priceFallback), true],
    ]);
    const finish = lines([
      ["Фаска", p.chamfer],
      ["Соединение", p.connection],
      [
        "Покрытие",
        Number.isFinite(p.gloss)
          ? String(p.coating || "")
              .replace(/\s*[—–-]\s*\d+(?:[.,]\d+)?%\s*блеска\s*$/i, "")
              .replace(/,\s*блеск\s*\d+(?:[.,]\d+)?%\s*$/i, "")
          : p.coating,
      ],
      ["Степень блеска", unit(p.gloss, "%")],
      ["Водяной тёплый пол", p.heating],
      ["Сортировка", p.sorting],
      ["Конструкция", p.construction],
    ]);
    const shownLabels = new Set([...material, ...metrage, ...finish].map((r) => r[0]));
    const more = lines(p.extraRows || []).filter(([k]) => !shownLabels.has(k));
    const stack = [
      { text: `ПОЗИЦИЯ ${index + 1}`, bold: true, fontSize: 8.5, margin: [0, 0, 0, 3] },
      {
        columns: [
          {
            width: "*",
            stack: [
              rowsTable(material, { top: false }),
              { ...rowsTable(metrage, { top: false }), margin: [0, 7, 0, 0] },
              { ...rowsTable(finish, { top: false }), margin: [0, 7, 0, 0] },
            ],
          },
          {
            width: 105,
            stack: [
              placeholder("Изображение шпона", p.species || p.name, 105, 125),
              placeholder("Изображение раскладки", p.layout, 52, 62),
            ],
          },
        ],
        columnGap: 20,
      },
    ];
    const custom = lines([
      ...commentRows("Комментарий к раскладке", p.layoutComment),
      ["Файлы к раскладке", names(p.layoutFiles)],
      ...more,
    ]);
    if (p.connection === "Паз-паз на шпонку")
      stack.push({ text: "Шпонка поставляется в комплекте.", color: muted, fontSize: 8 });
    if (p.warnings?.length) stack.push({ text: p.warnings.join("\n"), color: muted, fontSize: 8 });
    const main = card(stack);
    if (!custom.length) return main;
    const extra = [];
    for (let i = 0; i < custom.length; i += 4) {
      const rows = custom.slice(i, i + 4);
      // Long individual comments get their own card rather than a clipped oversized block.
      for (const row of rows)
        extra.push(
          card([
            { text: "ПОЗИЦИЯ " + (index + 1) + " · ДОПОЛНИТЕЛЬНО", bold: true, fontSize: 8 },
            rowsTable([row], { top: false }),
          ]),
        );
    }
    return { stack: [main, ...extra] };
  }
  function build(data) {
    if (!data.positions?.length) throw Error("Добавьте хотя бы одну позицию.");
    const client = data.client || {},
      manager = data.manager || {},
      number = numberFor(data),
      date = new Date(number.createdAt);
    const dateText = Number.isFinite(date.getTime()) ? date.toLocaleDateString("ru-RU") : "";
    const label = data.mode === "quick" ? "Краткий расчёт" : "Подробный расчёт";
    const total = data.total || {};
    const clientRows = lines([
      ["Имя", client.name],
      ["Телефон", client.phone],
      ["Компания", client.company],
      ["ИНН", client.inn],
      ["Город", client.city],
      ["Почта", client.email],
    ]);
    const contactRows = [
      ["Имя", "Николай"],
      ["Рабочий телефон", link("+7 (495) 617-17-99 доб. 1367", "tel:+74956171799;ext=1367")],
      ["Телефон", link("+7 (926) 776-00-91", "tel:+79267760091")],
      ["Почта", link("kudryavcev@wood-s.com", "mailto:kudryavcev@wood-s.com")],
    ];
    const content = [
      { text: "ИНЖЕНЕРНАЯ ДОСКА", fontSize: 21, bold: true, margin: [0, 0, 0, 2] },
      {
        text: "Пол, с которого начинается интерьер",
        fontSize: 12,
        bold: true,
        color: "#92908A",
        margin: [0, 0, 0, 19],
      },
      {
        columns: [
          { width: "*", stack: [{ text: "КЛИЕНТ", style: "sectionTitle" }, rowsTable(clientRows)] },
          {
            width: "*",
            stack: [
              { text: "КОНТАКТЫ WOODSTOCK", style: "sectionTitle" },
              {
                columns: [
                  {
                    width: "*",
                    stack: [
                      rowsTable(contactRows, { widths: ["36%", "*"] }),
                      {
                        text: "Менеджер свяжется с вами, чтобы уточнить детали заказа.",
                        fontSize: 7.5,
                        bold: true,
                        margin: [0, 5, 0, 0],
                      },
                    ],
                  },
                  {
                    width: 54,
                    stack: [
                      { image: chatQr, width: 54 },
                      { text: "Перейти в чат", fontSize: 6.5, color: muted, margin: [3, 2, 0, 0] },
                    ],
                  },
                ],
                columnGap: 7,
              },
            ],
          },
        ],
        columnGap: 13,
      },
      ...(present(data.status) || present(manager.name) || present(manager.branch)
        ? [
            {
              text: [
                present(data.status) ? `Статус расчёта: ${data.status}` : "",
                present(manager.name) ? `Менеджер / ЛПР: ${manager.name}` : "",
                present(manager.branch) ? `Филиал: ${manager.branch}` : "",
              ]
                .filter(Boolean)
                .join(" · "),
              fontSize: 8,
              color: muted,
              margin: [0, 8, 0, 0],
            },
          ]
        : []),
      heading("СОСТАВ ЗАКАЗА", [0, 20, 0, 6]),
      ...data.positions.map(positionCard),
    ];
    const add = lines([
      ...commentRows("Комментарий к заказу", data.comment),
      ["Файлы к заказу", names(data.files)],
      ...data.positions.flatMap((p, i) =>
        data.mode === "detailed"
          ? lines([
              ...commentRows("Позиция " + (i + 1) + " · комментарий", p.comment),
              ["Позиция " + (i + 1) + " · файлы", names(p.files)],
            ])
          : [],
      ),
    ]);
    let batch = [],
      size = 0,
      part = 0;
    function flush() {
      if (batch.length) {
        content.push(
          card([
            {
              text: "ДОПОЛНИТЕЛЬНАЯ ИНФОРМАЦИЯ" + (part++ ? " · ПРОДОЛЖЕНИЕ" : ""),
              bold: true,
              fontSize: 8.5,
            },
            rowsTable(batch, { top: false }),
          ]),
        );
        batch = [];
        size = 0;
      }
    }
    for (const row of add) {
      const len = JSON.stringify(row).length;
      if (batch.length && size + len > 1300) flush();
      batch.push(row);
      size += len;
    }
    flush();
    if (data.conditions?.length)
      content.push(
        heading("ПРИМЕНЁННЫЕ ЦЕНОВЫЕ УСЛОВИЯ"),
        rowsTable(data.conditions.map((c) => [c[0], c[1]])),
      );
    if (data.services?.length || present(data.serviceComment))
      content.push(
        heading("УПАКОВКА И УСЛУГИ"),
        rowsTable([...(data.services || []), ["Комментарий к услугам", data.serviceComment]]),
      );
    const totalLabel =
      data.mode === "quick"
        ? "Ориентировочная стоимость с НДС"
        : total.partial
          ? "Стоимость рассчитанной части с НДС"
          : "Итого с НДС";
    const totalRows = [
      [totalLabel, amount(total.value, data.mode === "quick" ? "По запросу" : "Уточняется"), true],
      ["В том числе НДС", amount(total.vat, "—")],
      ["Не входит в расчёт", "Доставка, монтаж"],
    ];
    content.push({
      stack: [
        heading("ИТОГ ЗАКАЗА"),
        {
          columns: [
            {
              width: "*",
              stack: [
                rowsTable(totalRows),
                ...(total.partial
                  ? [
                      {
                        text: "Полная стоимость уточняется. Учтены только рассчитанные составляющие.",
                        fontSize: 8.5,
                        bold: true,
                        margin: [0, 5, 0, 0],
                      },
                    ]
                  : []),
              ],
            },
            {
              width: 125,
              columns: [
                {
                  width: 57,
                  stack: [
                    { image: careQr, width: 53, margin: [2, 2, 0, 0] },
                    { text: "Монтаж и уход", fontSize: 6.5, color: muted, margin: [0, 4, 0, 0] },
                  ],
                },
                {
                  width: "*",
                  text: "Для больших объёмов заказа предусмотрена скидка. Её размер подскажет менеджер.",
                  fontSize: 7,
                  color: muted,
                },
              ],
              columnGap: 7,
            },
          ],
          columnGap: 18,
        },
      ],
      unbreakable: true,
    });
    const benefits = [
      [
        "Многослойный верхний слой",
        "Склеен из нескольких листов шпона, подобранных по цвету, поэтому однороден на всю толщину и не требует тонировки и циклёвки.",
      ],
      [
        "Устойчивость к деформациям",
        "Запатентованная конструкция доски выдерживает влагу и перепады температур без изменения формы.",
      ],
      [
        "Тот же шпон для стен и мебели",
        "Можно заказать стеновые панели, фасады и мебель из тех же пачек шпона, без разнотона.",
      ],
      ["Более 500 позиций шпона", "От дуба и ореха до экзотических пород."],
    ];
    const icons = [
      '<path d="M1 4 6 1 11 4 6 7Z M1 6 6 9 11 6 M1 8 6 11 11 8"/>',
      '<path d="M6 1 11 10H1Z M6 4V7 M6 8V9"/>',
      '<path d="M1 2H7V7H1Z M5 5H11V10H5Z"/>',
      '<path d="M1 1H11V11H1Z M4.3 1V11 M7.7 1V11 M1 4.3H11 M1 7.7H11"/>',
    ];
    const benefit = ([title, description], i) => ({
      width: "*",
      columns: [
        {
          width: 10,
          svg:
            '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" fill="none" stroke="#65645F" stroke-width=".65">' +
            icons[i] +
            "</svg>",
        },
        {
          width: "*",
          stack: [
            { text: title, bold: true, fontSize: 8.5, margin: [0, 0, 0, 3] },
            { text: description, fontSize: 7.5, color: muted },
          ],
        },
      ],
      columnGap: 5,
    });
    content.push({
      stack: [
        heading("ЧТО ОТЛИЧАЕТ ДОСКУ WOODSTOCK", [0, 18, 0, 7]),
        {
          columns: [
            {
              width: 399,
              stack: [
                card(
                  [
                    { columns: benefits.slice(0, 2).map((b, i) => benefit(b, i)), columnGap: 12 },
                    { columns: benefits.slice(2).map((b, i) => benefit(b, i + 2)), columnGap: 12 },
                  ],
                  [0, 0, 0, 0],
                  399,
                ),
              ],
            },
            { width: "*", text: "" },
          ],
        },
      ],
      unbreakable: true,
    });
    const steps = [
      "Менеджер уточняет детали",
      "Договор и оплата",
      "Выбор пачек шпона",
      "Образец-эталон",
      "Производство",
      "Отгрузка",
    ];
    const track = 399,
      stepWidth = (track - 5 * 5) / 6,
      centers = steps.map((_, i) => stepWidth / 2 + i * (stepWidth + 5));
    const timeline = {
      stack: [
        {
          canvas: [
            { type: "line", x1: centers[0], y1: 6, x2: centers[5], y2: 6, lineWidth: 0.6, lineColor: rule },
            ...centers.map((x) => ({
              type: "ellipse",
              x,
              y: 6,
              r1: 5.5,
              r2: 5.5,
              color: "#E7E4DF",
              lineColor: rule,
              lineWidth: 0.5,
            })),
          ],
        },
        {
          columns: steps.map((_, i) => ({
            width: "*",
            text: String(i + 1),
            fontSize: 7,
            bold: true,
            alignment: "center",
          })),
          columnGap: 5,
          margin: [0, -10, 0, 5],
        },
        {
          columns: steps.map((text) => ({ width: "*", text, fontSize: 7.5, alignment: "center" })),
          columnGap: 5,
        },
      ],
    };
    content.push({
      stack: [
        heading("ЧТО ДАЛЬШЕ", [0, 18, 0, 8]),
        {
          columns: [
            { width: 399, stack: [timeline] },
            {
              width: 125,
              stack: [
                {
                  text: "Срок производства: 1,5 месяца после оплаты и согласования образца. Минимальная партия 20 м².",
                  fontSize: 7.5,
                  color: muted,
                  margin: [0, 0, 0, 4],
                },
                {
                  text: "Изделия изготавливаются по вашему заказу, поэтому изделия надлежащего качества обмену и возврату не подлежат.",
                  fontSize: 7.5,
                  color: muted,
                },
              ],
            },
          ],
          columnGap: 15,
        },
      ],
      unbreakable: true,
    });
    return {
      pageSize: "A4",
      pageMargins: [28, 76, 28, 65],
      defaultStyle: { font: "Roboto", fontSize: 8.5, color: ink, lineHeight: 1.15 },
      styles: { sectionTitle: { fontSize: 8.5, bold: true, margin: [0, 0, 0, 3] } },
      info: { title: "WOODSTOCK — Инженерная доска", subject: label, author: "WOODSTOCK" },
      header: () => ({
        columns: [
          { image: logo, width: 98 },
          {
            width: "*",
            stack: [
              { text: number.number, bold: true, fontSize: 10, alignment: "right" },
              { text: dateText, fontSize: 8, alignment: "right" },
            ],
          },
        ],
        margin: [28, 20, 28, 0],
      }),
      footer: (currentPage, pageCount) => ({
        stack: [
          {
            canvas: [{ type: "line", x1: 0, y1: 0, x2: 539, y2: 0, lineWidth: 0.6, lineColor: rule }],
            margin: [0, 0, 0, 6],
          },
          {
            columns: [
              {
                width: 181,
                stack: [
                  { text: "АО «Вудсток»", fontSize: 7.5 },
                  { text: "ИНН / ОГРН: 7714659391 / 5067746131130", fontSize: 7.1, margin: [0, 3, 0, 0] },
                ],
              },
              {
                width: 105,
                stack: [
                  { text: "+7 (495) 617-17-99", fontSize: 7.5 },
                  { text: "info@wood-s.com", fontSize: 7.5, margin: [0, 3, 0, 0] },
                ],
              },
              {
                width: "*",
                stack: [
                  { text: "Расчёт не является публичной офертой.", fontSize: 7.5, alignment: "right" },
                  {
                    text: "Окончательная стоимость согласовывается с менеджером перед оплатой.",
                    fontSize: 7.5,
                    alignment: "right",
                    color: muted,
                  },
                  {
                    text: `${currentPage} / ${pageCount}`,
                    fontSize: 7,
                    alignment: "right",
                    color: muted,
                    margin: [0, 3, 0, 0],
                  },
                ],
              },
            ],
            columnGap: 8,
          },
        ],
        margin: [28, 5, 28, 0],
      }),
      content,
      pageBreakBefore: (current, following) => Boolean(current.headlineLevel === 1 && !following.length),
    };
  }
  window.WoodstockFlooringPdf = { build, numberFor };
})();
