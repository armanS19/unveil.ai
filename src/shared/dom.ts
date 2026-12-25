/**
 * Small DOM builders. Text always goes in through textContent, never
 * innerHTML, so nothing from a web page or the model can become markup.
 */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

export function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

const ICONS = {
  chevron: "M4 6l4 4 4-4",
  close: "M4 4l8 8M12 4l-8 8",
  minimize: "M4 8h8",
  settings: "M2 5h6M12 5h2M2 11h2M8 11h6M8 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4 11a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
} as const;

const SVG = "http://www.w3.org/2000/svg";

function svg(viewBox: string): SVGSVGElement {
  const node = document.createElementNS(SVG, "svg");
  node.setAttribute("viewBox", viewBox);
  node.setAttribute("aria-hidden", "true");
  return node;
}

function path(d: string, attributes: Record<string, string>): SVGPathElement {
  const node = document.createElementNS(SVG, "path");
  node.setAttribute("d", d);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const node = svg("0 0 16 16");
  node.append(
    path(ICONS[name], {
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    }),
  );
  return node;
}

export function iconButton(
  name: keyof typeof ICONS,
  label: string,
  onClick: () => void,
): HTMLButtonElement {
  const node = button("", "icon-button", onClick);
  node.append(icon(name));
  node.setAttribute("aria-label", label);
  node.title = label;
  return node;
}

/** Logo and name. Same drawing as public/icons. */
export function brand(): HTMLElement {
  const logo = svg("0 0 20 20");
  logo.append(
    path("M5 0h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5V5a5 5 0 0 1 5-5z", {
      fill: "#182227",
    }),
    path("M10 4.2 15.8 10 10 15.8 4.2 10z", { fill: "none", stroke: "#69bead", "stroke-width": "1.7" }),
    path("M10 8.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3", { fill: "#f4f7f6" }),
  );
  return el("div", "brand", logo, "unveil.ai");
}
