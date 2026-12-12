const LETTER_OPTIONS = ["XS", "S", "M", "L", "XL", "XXL"];
function normalizeCategory(input) {
  const value = (input || "").trim().toLowerCase();
  if (value.startsWith("top")) return "Tops";
  if (value.startsWith("bottom")) return "Bottoms";
  if (value.startsWith("outer")) return "Outerwear";
  return input;
}

function normalizeLetterSizes(str) {
  if (!str) return [];
  const clean = String(str)
    .toUpperCase()
    .replace(/XX-LARGE/g, "XXL")
    .replace(/X-LARGE/g, "XL")
    .replace(/\s+/g, "");
  return [
    ...new Set(
      clean
        .split(/[\/,|-]/)
        .map((token) => {
          if (token === "2XL") return "XXL";
          if (token === "3XL") return "XXXL";
          return token;
        })
        .filter((token) => LETTER_OPTIONS.includes(token)),
    ),
  ];
}

function normalizeWaistSizes(str) {
  if (!str) return [];
  const text = String(str);
  const values = new Set();

  text.split("/").forEach((chunk) => {
    const part = chunk.trim();
    const range = part.match(/(\d{2})\s*-\s*(\d{2})/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      const min = Math.min(start, end);
      const max = Math.max(start, end);
      if (max - min <= 6) {
        for (let n = min; n <= max; n += 1) values.add(n);
      } else {
        values.add(start);
        values.add(end);
      }
      return;
    }

    const nums = part.match(/\d{2}/g);
    if (nums) nums.forEach((n) => values.add(Number(n)));
  });

  return [...values];
}
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else inQuotes = !inQuotes;
      continue;
    }
    if (ch === "," && !inQuotes) {
      row.push(cell);
      cell = "";
      continue;
    }
    if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }

  if (cell.length || row.length) {
    row.push(cell);
    if (row.some((v) => v.trim() !== "")) rows.push(row);
  }

  if (inQuotes) throw new Error("CSV format error: unmatched quote.");
  return rows;
}

function csvRowsToItems(rows) {
  const requiredHeader = [
    "id",
    "title",
    "category",
    "price",
    "size",
    "fitsLike",
    "condition",
    "status",
    "notes",
    "images",
    "createdAt",
    "featured",
    "audience",
  ];
  if (!rows.length) throw new Error("CSV format error: file is empty.");

  const header = rows[0].map((h) => h.trim());
  const ok =
    requiredHeader.length === header.length &&
    requiredHeader.every((name, idx) => header[idx] === name);
  if (!ok)
    throw new Error(
      `CSV format error: header must be exactly ${requiredHeader.join(",")}`,
    );

  return rows.slice(1).map((values, rowIndex) => {
    if (values.length !== requiredHeader.length) {
      throw new Error(
        `CSV format error: row ${rowIndex + 2} has ${values.length} columns; expected ${requiredHeader.length}.`,
      );
    }

    const raw = Object.fromEntries(
      requiredHeader.map((key, idx) => [key, values[idx].trim()]),
    );
    return {
      ...raw,
      category: normalizeCategory(raw.category),
      price: Number(raw.price),
      status: raw.status.toLowerCase(),
      images: raw.images
        ? raw.images
            .split("|")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      featured: raw.featured.toLowerCase() === "true",
      audience: (raw.audience || "").toLowerCase(),
    };
  });
}

async function loadItems() {
  const res = await fetch("data/items.csv", { cache: "no-cache" });
  if (!res.ok) throw new Error("Could not load inventory CSV");
  return csvRowsToItems(parseCsv(await res.text()));
}

const $ = (s) => document.querySelector(s),
  main = $("main"),
  modal = $("dialog");
const page = document.body.dataset.page,
  params = new URLSearchParams(location.search);
const shop = "catalog.html?v=rose4",
  ig = "https://www.instagram.com/perlethriftedgoods/";
const escapeText = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const money = (n) =>
  "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const heart =
  '<svg viewBox="0 0 24 24"><path d="M12 21 3 12C-3 4 7 0 12 6C17 0 27 4 21 12Z"/></svg>';
const closeButton =
  '<button class="close circle" aria-label="Close" data-close>×</button>';
const memory = {};
function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || memory[key] || [];
  } catch {
    return memory[key] || [];
  }
}
function store(key, v) {
  memory[key] = v;
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    notify("Saved for this page only");
  }
}
let items = [],
  stock = [],
  bag = [],
  likes = [],
  recent = [],
  timer;
const find = (id) => items.find((i) => i.id === id);
const options = (i) =>
  i.condition === "New" && i.size.includes("/") ? i.size.split("/") : [];
const denim = (i) => /denim|jeans/i.test(i.title);
const label = (i) =>
  i.title.replace("Indidgo", "Indigo").replace(/([^ ])\(/, "$1 (");
function notify(msg) {
  const node = $("#toast");
  node.textContent = msg;
  node.classList.add("on");
  clearTimeout(timer);
  timer = setTimeout(() => node.classList.remove("on"), 2600);
}
function sync() {
  $("#count").textContent = bag.length;
  $("#saved").textContent = likes.length || "";
  document
    .querySelectorAll("[data-like]")
    .forEach((el) =>
      el.setAttribute("aria-pressed", likes.includes(el.dataset.like)),
    );
}
function pic(i, n = 0, lazy = true) {
  return (
    "<img " +
    (lazy ? 'loading="lazy" ' : "") +
    'src="' +
    escapeText(i.images[n]) +
    '" alt="' +
    escapeText(label(i)) +
    '">'
  );
}
function grid(list) {
  return list
    .map(
      (i) => `<article>
 <button class="photo" data-open="${i.id}">${pic(i)}${i.images[1] ? pic(i, 1) : ""}
 <span class="quick">Quick view +</span></button>
 <button class="like circle" data-like="${i.id}" aria-label="Save ${escapeText(label(i))}" aria-pressed="${likes.includes(i.id)}">${heart}</button>
 <div class="cardline"><button data-open="${i.id}">${escapeText(label(i))}</button><b>${money(i.price)}</b></div>
 <small>${escapeText(i.size)} &nbsp;·&nbsp; ${i.status === "available" ? escapeText(i.condition) : i.status}</small></article>`,
    )
    .join("");
}
function heading(title, link = shop, text = "Shop all →") {
  return (
    '<div class="heading"><h2>' +
    title +
    '</h2><a href="' +
    link +
    '">' +
    text +
    "</a></div>"
  );
}
function home() {
  const picks = ["0001", "0018", "0008", "0003", "0006", "0014"]
    .map((n) => find("ptg-" + n))
    .filter((i) => i?.status === "available");
  const slides = [
    ...new Set([...picks, ...stock.filter((i) => i.status === "available")]),
  ].slice(0, 6);
  main.innerHTML = `<section class="hero"><div class="wrap split">
 <div class="intro"><div class="eyebrow">✦ &nbsp; Colleyville, TX &nbsp; / &nbsp; Est. 2024</div>
 <h1>Thrifted<br><em>Goods.</em></h1>
 <p>Vintage sportswear, everyday streetwear and baggy denim. Handpicked by Perle.</p>
 <div class="actions"><a class="pill" href="${shop}">Shop all &nbsp; →</a><a class="under" href="${shop}&view=denim">Shop denim</a></div></div>
 <div class="stage"><div class="arch"></div><span class="spark">✦</span><span class="spark second">✦</span>
 <div id="rack"></div><div class="controls"><button class="circle" id="prev" aria-label="Previous piece">←</button><button id="caption"></button><button class="circle" id="next" aria-label="Next piece">→</button><button id="pause" class="circle"></button></div></div>
 </div></section>
 <div class="ribbon">${[
   ["denim", "Denim"],
   ["Tops", "Tops"],
   ["Bottoms", "Bottoms"],
   ["Outerwear", "Outerwear"],
 ]
   .map(([k, v]) => '<a href="' + shop + "&view=" + k + '">' + v + "</a>")
   .join("<span>✦</span>")}</div>
 <div class="wrap">${heading("The Perle edit")}<div class="grid">${grid([...new Set([...picks, ...stock])].slice(0, 8))}</div>
 <section class="mixer"><div><div class="eyebrow">Perle styling room</div><h2>Build a fit</h2><p>Mix tops and bottoms. Tap either piece to see sizes and details.</p><button id="shuffle" class="pill">Shuffle look →</button></div><div id="look"></div></section>
 <div id="recent"></div></div>`;
  function historyRow() {
    const viewed = recent.map(find).filter(Boolean).slice(0, 4);
    $("#recent").innerHTML = viewed.length
      ? heading("Recently viewed", shop + "&view=saved", "Saved pieces →") +
        '<div class="grid">' +
        grid(viewed) +
        "</div>"
      : "";
  }
  historyRow();
  modal.addEventListener("close", historyRow);
  let pos = 0,
    auto;
  function slide(step) {
    pos = (pos + step + slides.length) % slides.length;
    const item = slides[pos];
    $("#rack").innerHTML = [-1, 1, 0]
      .map((d) => {
        const i = slides[(pos + d + slides.length) % slides.length];
        return (
          '<button class="layer l' +
          d +
          '" data-open="' +
          i.id +
          '">' +
          pic(i, 0, false) +
          "</button>"
        );
      })
      .join("");
    $("#caption").dataset.open = item.id;
    $("#caption").textContent = label(item) + " · " + money(item.price);
  }
  function play(on) {
    clearInterval(auto);
    auto = on
      ? setInterval(() => {
          if (
            !document.hidden &&
            !modal.open &&
            !$("#rack").matches(":hover,:focus-within")
          )
            slide(1);
        }, 6000)
      : null;
    $("#pause").textContent = on ? "II" : "▶";
    $("#pause").setAttribute(
      "aria-label",
      on ? "Pause rotation" : "Start rotation",
    );
  }
  if (slides.length) {
    slide(0);
    play(!matchMedia("(prefers-reduced-motion: reduce)").matches);
    $("#prev").onclick = () => {
      play(false);
      slide(-1);
    };
    $("#next").onclick = () => {
      play(false);
      slide(1);
    };
    $("#pause").onclick = () => play(!auto);
    swipe($("#rack"), (d) => {
      play(false);
      slide(d);
    });
  } else $(".stage").hidden = true;
  let last = [];
  function mix() {
    const pair = [true, false].map((bottom, n) => {
      const pool = stock.filter(
        (i) =>
          (i.category === "Bottoms") === bottom &&
          i.status === "available" &&
          i !== last[n],
      );
      return pool[Math.floor(Math.random() * pool.length)] || last[n];
    });
    if (pair.includes(undefined)) {
      $(".mixer").hidden = true;
      return;
    }
    $("#look").innerHTML = [...pair]
      .reverse()
      .map(
        (i) =>
          '<button data-open="' +
          i.id +
          '">' +
          pic(i) +
          "<b>" +
          money(i.price) +
          "</b></button>",
      )
      .join("");
    last = pair;
  }
  mix();
  $("#shuffle").onclick = mix;
}
function swipe(node, fn) {
  let x, y;
  node.ontouchstart = (e) => {
    x = e.touches[0].clientX;
    y = e.touches[0].clientY;
  };
  node.ontouchend = (e) => {
    const t = e.changedTouches[0],
      dx = t.clientX - x;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(t.clientY - y))
      fn(dx < 0 ? 1 : -1);
  };
}
const categories = {
  all: "All pieces",
  denim: "Denim",
  Tops: "Tops",
  Bottoms: "Bottoms",
  Outerwear: "Outerwear",
  saved: "Saved",
};
let refresh = () => {};
function catalog(sold = false) {
  let view = Object.hasOwn(categories, params.get("view"))
    ? params.get("view")
    : "all";
  const source = sold ? items.filter((i) => i.status === "sold") : stock;
  const sizes = (i) => [
    ...new Set(
      [i.size, i.fitsLike].flatMap((s) => [
        ...normalizeLetterSizes(s),
        ...normalizeWaistSizes(s).map(String),
      ]),
    ),
  ];
  const letters = LETTER_OPTIONS.filter((l) =>
    source.some((i) => sizes(i).includes(l)),
  );
  const waists = [
    ...new Set(source.flatMap(sizes).filter((s) => /^\d+$/.test(s))),
  ].sort();
  const opts = (arr) => arr.map((v) => "<option>" + v + "</option>").join("");
  main.innerHTML = `<div class="banner"><div class="wrap"><div class="eyebrow">Perle &nbsp; / &nbsp; ${sold ? "Past pieces" : "Collection"}</div><h1 id="title"></h1></div></div>
 <section class="wrap"><div class="tabs">${Object.entries(categories)
   .map(([k, v]) => '<button data-view="' + k + '">' + v + "</button>")
   .join("")}</div>
 <div class="filters"><input id="q" type="search" placeholder="Search by name, color or ID" aria-label="Search pieces">
 <select aria-label="Size or fit" id="size"><option value="">Size or fit</option><optgroup label="Letter sizes">${opts(letters)}</optgroup><optgroup label="Waist (inches)">${opts(waists)}</optgroup></select>
 <select id="sort" aria-label="Sort"><option>Newest</option><option>Price ↑</option><option>Price ↓</option></select>
 <button id="more" aria-expanded="false">Filters +</button></div>
 <div class="filters extra" hidden><select aria-label="Condition" id="condition"><option value="">All conditions</option>${opts(["New", "Very Good", "Good", "Fair"])}</select>
 <select aria-label="Audience" id="aud"><option value="">All fits</option><option value="mens">Men’s</option><option value="womens">Women’s</option><option value="unisex">Unisex</option></select>
 <label><input type="checkbox" id="fresh"> Last 7 days</label><label><input type="checkbox" id="budget"> Under $30</label></div>
 <div class="summary"><span id="results" role="status"></span><button class="under" id="reset">Reset all</button></div>
 <div class="grid" id="products"></div></section>`;
  $("#more").onclick = () => {
    const el = $(".extra");
    el.hidden = !el.hidden;
    $("#more").setAttribute("aria-expanded", !el.hidden);
    $("#more").textContent = el.hidden ? "Filters +" : "Filters −";
  };
  refresh = () => {
    $("#title").textContent = sold
      ? "Sold archive"
      : view === "all"
        ? "Shop all"
        : categories[view];
    document
      .querySelectorAll("[data-view]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.view === view));
    const terms = $("#q").value.trim().toLowerCase().split(/\s+/);
    const list = (view === "saved" && !sold ? items : source).filter(
      (i) =>
        (view === "all" ||
          view === i.category ||
          (view === "saved" && likes.includes(i.id)) ||
          (view === "denim" && denim(i))) &&
        (!$("#size").value || sizes(i).includes($("#size").value)) &&
        (!$("#condition").value || i.condition === $("#condition").value) &&
        (!$("#aud").value || i.audience === $("#aud").value) &&
        (!$("#fresh").checked ||
          Date.now() - Date.parse(i.createdAt) <= 604800000) &&
        (!$("#budget").checked || i.price < 30) &&
        terms.every((t) =>
          [label(i), i.id, i.notes, i.category]
            .join(" ")
            .toLowerCase()
            .includes(t),
        ),
    );
    const sort = $("#sort").selectedIndex;
    list.sort((a, b) =>
      sort
        ? (a.price - b.price) * (sort === 1 ? 1 : -1)
        : Date.parse(b.createdAt) - Date.parse(a.createdAt),
    );
    $("#results").textContent =
      list.length + (list.length === 1 ? " piece" : " pieces");
    $("#products").innerHTML =
      grid(list) ||
      '<div class="empty">' +
        (view === "saved" && !likes.length
          ? "Tap the heart on a piece to save it here."
          : "No matches. Try another size or reset the filters.") +
        ' <a class="under" href="' +
        shop +
        '">Shop all</a></div>';
  };
  function switchView(v) {
    view = v;
    const u = new URL(location);
    u.searchParams.set("view", view);
    history.replaceState(null, "", u);
    refresh();
  }
  $(".tabs").onclick = (e) => {
    if (e.target.dataset.view) switchView(e.target.dataset.view);
  };
  $("#reset").onclick = () => {
    document
      .querySelectorAll(".filters input,.filters select")
      .forEach((el) => {
        if (el.type === "checkbox") el.checked = false;
        else if (el.tagName === "SELECT") el.selectedIndex = 0;
        else el.value = "";
      });
    switchView("all");
  };
  document.querySelectorAll(".filters").forEach((el) => (el.oninput = refresh));
  refresh();
}
async function copy(value, button) {
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = "Copied ✓";
    setTimeout(() => (button.textContent = button.dataset.copy), 1800);
  } catch {
    prompt("Copy this text", value);
  }
}
function preview(i) {
  if (!i) return;
  recent = [i.id, ...recent.filter((id) => id !== i.id)].slice(0, 8);
  store("ptg-recent", recent);
  const sizes = options(i),
    sold = i.status !== "available";
  const selected = bag.find((b) => b.id === i.id)?.size;
  const related = stock
    .filter((j) => j !== i && j.category === i.category)
    .sort(
      (a, b) => Number(denim(b) === denim(i)) - Number(denim(a) === denim(i)),
    )
    .slice(0, 3);
  modal.innerHTML =
    closeButton +
    `<div class="detail"><div><div class="gallery">
 <button id="zoom" aria-label="Zoom photo" aria-pressed="false">${pic(i, 0, false)}</button>
 ${i.images.length > 1 ? '<button class="circle back" aria-label="Previous photo">←</button><button class="circle forward" aria-label="Next photo">→</button>' : ""}</div>
 <div class="thumbs">${i.images.length > 1 ? i.images.map((s, n) => '<button data-n="' + n + '">' + pic(i, n, false) + "</button>").join("") : ""}</div></div>
 <div class="details"><div class="eyebrow">${escapeText(i.category)} &nbsp; / &nbsp; ${escapeText(i.status)}</div>
 <h2>${escapeText(label(i))}</h2><strong>${money(i.price)}</strong>
 <p>${escapeText(i.notes)}</p><small>${escapeText(i.condition)} · ${{ mens: "Men’s", womens: "Women’s", unisex: "Unisex" }[i.audience] || ""}</small>
 <p>${sizes.length ? "Select a size to inquire" : "Size " + escapeText(i.size) + (i.size !== i.fitsLike && i.fitsLike !== "N/A" ? " · Fits like " + escapeText(i.fitsLike) : "")}</p>
 <div class="sizes">${sizes.map((s) => '<button aria-pressed="' + (selected === s) + '">' + escapeText(s) + "</button>").join("")}</div>
 <div class="actions">${sold ? '<a class="pill" href="' + shop + '">Shop available pieces</a>' : '<button class="pill" id="add">Add to cart</button>'}
 <button class="circle like" data-like="${i.id}" aria-label="Save piece">${heart}</button></div>
 <p><button data-copy="Copy ID" class="under">Copy ID</button> · ${i.id} &nbsp; <button data-copy="Share piece" class="under">Share piece</button></p>
 ${sold ? "" : `<small>Message <a class="under" href="${ig}">@perlethriftedgoods</a> to confirm availability. A cart does not reserve items.</small>`}
 </div></div>${related.length ? '<h3>More to explore</h3><div class="related">' + related.map((j) => '<button data-open="' + j.id + '">' + pic(j) + " " + money(j.price) + "</button>").join("") + "</div>" : ""}`;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  sync();
  let n = 0;
  function photo(d) {
    n = (n + d + i.images.length) % i.images.length;
    $("#zoom").innerHTML = pic(i, n, false);
    $("#zoom").setAttribute("aria-pressed", "false");
    document
      .querySelectorAll("[data-n]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", Number(b.dataset.n) === n),
      );
  }
  photo(0);
  $("#zoom").onclick = (e) => {
    const b = e.currentTarget;
    b.style.setProperty("--x", (100 * e.offsetX) / b.clientWidth + "%");
    b.style.setProperty("--y", (100 * e.offsetY) / b.clientHeight + "%");
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
  };
  if ($(".forward")) {
    $(".forward").onclick = () => photo(1);
    $(".back").onclick = () => photo(-1);
    swipe($(".gallery"), photo);
    $(".thumbs").onclick = (e) => {
      const b = e.target.closest("button");
      if (b) photo(Number(b.dataset.n) - n);
    };
  }
  modal.onkeydown = (e) => {
    if (e.key === "ArrowRight") photo(1);
    if (e.key === "ArrowLeft") photo(-1);
  };
  $('[data-copy="Copy ID"]').onclick = (e) => copy(i.id, e.target);
  $('[data-copy="Share piece"]').onclick = (e) =>
    copy(new URL(shop + "&piece=" + i.id, location).href, e.target);
  if (sold) return;
  let size = selected || "";
  function action() {
    const added = bag.some((b) => b.id === i.id && b.size === size);
    $("#add").textContent = added
      ? "View cart →"
      : sizes.length && !size
        ? "Choose a size"
        : selected
          ? "Update size"
          : "Add to cart";
    $("#add").disabled = !!sizes.length && !size;
    $("#add").onclick = () => {
      if (added) {
        location.href = "cart.html?v=rose4";
        return;
      }
      bag = bag.filter((b) => b.id !== i.id).concat({ id: i.id, size });
      persist();
      action();
      $("#add").focus();
    };
  }
  $(".sizes").onclick = (e) => {
    if (e.target.tagName !== "BUTTON") return;
    size = e.target.textContent;
    document
      .querySelectorAll(".sizes button")
      .forEach((b) => b.setAttribute("aria-pressed", b.textContent === size));
    action();
  };
  action();
}
function persist() {
  store(
    "ptg-cart",
    bag.map((b) => b.id),
  );
  store("ptg-sizes", Object.fromEntries(bag.map((b) => [b.id, b.size])));
  sync();
  if (page === "cart") cart();
}
function cart() {
  const total = bag.reduce((sum, b) => sum + find(b.id).price, 0);
  main.innerHTML =
    '<div class="banner"><div class="wrap"><h1>Your cart</h1></div></div><div class="wrap basket">' +
    (bag.length
      ? `<div>${bag
          .map(({ id, size }) => {
            const i = find(id);
            return `<div class="line"><button data-open="${id}">${pic(i)}</button><div><button data-open="${id}">${escapeText(label(i))}</button>
 <p>${id} · ${escapeText(size || (options(i).length ? "Choose size" : i.size))}</p><button class="under" data-remove="${id}">Remove</button></div><b>${money(i.price)}</b></div>`;
          })
          .join("")}<button id="clear" class="under">Clear cart</button></div>
 <aside><h2>Subtotal &nbsp; ${money(total)}</h2><p>Copy your link and send it to Perle on Instagram to request a hold. We’ll confirm sizes and availability by DM.</p>
 <button class="pill" id="share" data-copy="Copy cart link">Copy cart link</button><a class="under" href="${ig}">Message Perle →</a></aside>`
      : '<div class="empty">Your cart is empty. <a class="under" href="' +
        shop +
        '">Explore the collection →</a></div>') +
    "</div>";
  if (!bag.length) return;
  $("#clear").onclick = () => {
    if (confirm("Clear your cart?")) {
      bag = [];
      persist();
    }
  };
  $("#share").onclick = (e) => {
    const missing = bag.find((b) => options(find(b.id)).length && !b.size);
    if (missing) return preview(find(missing.id));
    const url = new URL("cart.html?v=rose4", location);
    url.searchParams.set(
      "items",
      bag.map((b) => b.id + (b.size ? ":" + b.size : "")).join("|"),
    );
    copy(url.href, e.target);
  };
}
function editorial() {
  const about = page === "about";
  main.innerHTML = `<section class="wrap story"><div><div class="eyebrow">Colleyville, Texas &nbsp; ✦ &nbsp; Since 2024</div><h1>${about ? "Our story" : "Store info"}</h1>
 ${
   about
     ? '<p>Daniel, David and Timi started Perle in 2024 with a simple idea. Good streetwear should be within reach.</p><p>We hunt for pieces that feel right together, from a worn-in Cowboys hoodie to a pair of wide-leg jeans. Alongside our thrift finds, we source new denim in multiple sizes.</p><a class="pill" href="' +
       shop +
       '">Explore the shop →</a>'
     : '<h3>How do I reserve a piece?</h3><p>Send the item ID, a screenshot or your cart link to <a class="under" href="' +
       ig +
       '">@perlethriftedgoods</a>. Include your size for multi-size styles. We confirm holds in order of request.</p><h3>How long is a hold?</h3><p>Up to 24 hours. If payment or pickup isn’t completed by then, the piece becomes available again.</p><h3>Where and how can I pay?</h3><p>We’re based in Colleyville, TX. We accept cash, Zelle, Apple Pay and Cash App. Message us to arrange pickup.</p>'
 }</div>
 <div class="poster"><div class="brand">Perle<span>✦</span></div>${stock.length ? '<button data-open="' + stock[0].id + '">' + pic(stock[0]) + "</button>" : ""}<div class="eyebrow">Thrifted Goods</div></div></section>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const { open, like, remove, close } = b.dataset;
  if (close !== undefined) modal.close();
  if (open) preview(find(open));
  if (like) {
    likes = likes.includes(like)
      ? likes.filter((id) => id !== like)
      : [like, ...likes];
    store("ptg-liked", likes);
    sync();
    if (!modal.open && $("[data-view=saved][aria-pressed=true]")) refresh();
  }
  if (remove) {
    bag = bag.filter((b) => b.id !== remove);
    persist();
  }
});
modal.onclick = (e) => {
  if (e.target === modal) {
    const r = modal.getBoundingClientRect();
    if (
      e.clientX < r.left ||
      e.clientX > r.right ||
      e.clientY < r.top ||
      e.clientY > r.bottom
    )
      modal.close();
  }
};
modal.onclose = () => {
  if ($("[data-view=saved][aria-pressed=true]")) refresh();
  if (params.has("piece")) {
    const u = new URL(location);
    u.searchParams.delete("piece");
    history.replaceState(null, "", u);
  }
};
function restore() {
  const ids = (key) =>
    Array.isArray(read(key)) ? [...new Set(read(key))].filter(find) : [];
  likes = ids("ptg-liked");
  recent = ids("ptg-recent");
  const sizes = read("ptg-sizes");
  bag = ids("ptg-cart")
    .filter((id) => find(id).status !== "sold")
    .map((id) => ({
      id,
      size: options(find(id)).includes(sizes[id]) ? sizes[id] : "",
    }));
  sync();
}
async function start() {
  items = (await loadItems()).filter(
    (i) => /^[a-z0-9_-]+$/i.test(i.id) && Number.isFinite(i.price),
  );
  stock = items.filter((i) => i.status !== "sold");
  restore();
  if (page === "cart" && params.has("items")) {
    const incoming = [];
    for (const pair of params.get("items").split("|")) {
      const [id, s] = pair.split(":"),
        i = find(id);
      if (i && i.status !== "sold" && !incoming.some((b) => b.id === id))
        incoming.push({ id, size: options(i).includes(s) ? s : "" });
    }
    if (incoming.length) {
      const different =
        bag.length && JSON.stringify(bag) !== JSON.stringify(incoming);
      if (
        !different ||
        confirm(
          "Open the shared cart in place of your current cart? Cancel to keep yours.",
        )
      ) {
        bag = incoming;
        persist();
      }
    }
    history.replaceState(null, "", "cart.html?v=rose4");
  }
  if (page === "index") home();
  else if (page === "catalog" || page === "recently-sold")
    catalog(page === "recently-sold");
  else if (page === "cart") cart();
  else editorial();
  if (params.has("piece")) preview(find(params.get("piece")));
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) {
      restore();
      refresh();
      if (page === "cart") cart();
    }
  });
}
start().catch((err) => {
  console.error(err);
  main.innerHTML =
    '<div class="empty">The collection couldn’t load. <button class="under" id="retry">Try again</button></div>';
  $("#retry").onclick = () => location.reload();
});
