const SVG_NS = "http://www.w3.org/2000/svg";

let refreshing = false;

function labelText(el) {
  if (!el.dataset.text) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".fancy-text-svg").forEach((node) => node.remove());
    el.dataset.text = clone.textContent.trim();
  }
  const raw = el.dataset.text;
  return getComputedStyle(el).textTransform === "uppercase"
    ? raw.toUpperCase()
    : raw;
}

function ensureDefs() {
  if (document.getElementById("fancy-text-defs")) return;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.id = "fancy-text-defs";
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.position = "absolute";
  svg.innerHTML = `
    <defs>
      <linearGradient id="fancy-fill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6d9669"></stop>
        <stop offset="100%" stop-color="#2e7093"></stop>
      </linearGradient>
      <linearGradient id="fancy-stroke" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#F6F9F6"></stop>
        <stop offset="100%" stop-color="#859FAD"></stop>
      </linearGradient>
    </defs>
  `;
  document.body.append(svg);
}

function makeText(kind) {
  const text = document.createElementNS(SVG_NS, "text");
  text.dataset.kind = kind;
  if (kind === "stroke") {
    text.setAttribute("fill", "none");
    text.setAttribute("stroke", "url(#fancy-stroke)");
    text.setAttribute("stroke-linejoin", "round");
    text.setAttribute("stroke-linecap", "round");
  } else {
    text.setAttribute("fill", "url(#fancy-fill)");
    text.setAttribute("stroke", "none");
  }
  return text;
}

function upgrade(el) {
  if (el.querySelector(".fancy-text-svg")) return;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.classList.add("fancy-text-svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.append(makeText("stroke"), makeText("fill"));
  el.append(svg);
}

function sizeText(text, el, content) {
  const style = getComputedStyle(el);
  text.textContent = content;
  text.setAttribute("font-family", style.fontFamily);
  text.setAttribute("font-size", style.fontSize);
  text.setAttribute("font-weight", style.fontWeight);
  text.setAttribute("letter-spacing", style.letterSpacing);
  text.setAttribute("x", "0");
  text.setAttribute("y", "0");
  text.setAttribute("dominant-baseline", "hanging");
}

function isMeasurable(el) {
  return el.getClientRects().length > 0;
}

function size(el) {
  const svg = el.querySelector(".fancy-text-svg");
  const strokeText = svg?.querySelector('[data-kind="stroke"]');
  const fillText = svg?.querySelector('[data-kind="fill"]');
  if (!svg || !strokeText || !fillText) return;
  // Hidden faces have no box, so getBBox() collapses and the centered SVG
  // paints the label off to one side once the face is shown.
  if (!isMeasurable(el)) return;

  const style = getComputedStyle(el);
  const fontSize = Number.parseFloat(style.fontSize) || 16;
  const outside = Math.max(1.25, fontSize * 0.12);
  const content = labelText(el);

  sizeText(strokeText, el, content);
  sizeText(fillText, el, content);
  // SVG strokes are centered on the path. Doubling the width and covering
  // the inner half with the fill leaves the stroke fully outside the letters.
  strokeText.setAttribute("stroke-width", String(outside * 2));

  const box = fillText.getBBox();
  if (!box.width || !box.height) return;
  const pad = outside;
  svg.setAttribute(
    "viewBox",
    `${box.x - pad} ${box.y - pad} ${box.width + pad * 2} ${box.height + pad * 2}`,
  );
  svg.style.width = `${box.width + pad * 2}px`;
  svg.style.height = `${box.height + pad * 2}px`;
  el.classList.add("is-fancy-ready");
}

function refresh() {
  if (refreshing) return;
  refreshing = true;
  ensureDefs();
  document.querySelectorAll(".fancy-text").forEach((el) => {
    upgrade(el);
    size(el);
  });
  refreshing = false;
}

refresh();
document.fonts?.ready.then(refresh);
window.addEventListener("resize", refresh);
window.addEventListener("fancy-text:refresh", refresh);
