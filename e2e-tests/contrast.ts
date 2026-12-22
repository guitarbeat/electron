import type { Locator } from "@playwright/test";

/**
 * Lowest text contrast inside a tinted sheet, with the sheet's own background composited over the
 * frame surface as it looks under the open-notch scrim (#c8c8c8 at 64% is about rgb(130, 131, 134)).
 */
export function sheetContrast(sheet: Locator, selectors: string[]) {
  return sheet.evaluate((element, targets) => {
    const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const paint = (...colors: string[]) => {
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb: number[]) => {
      const [r, g, b] = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    // The tint may sit on the sheet itself or on the notch surface behind it (including a ::before layer).
    const transparent = (color: string) => color === "transparent" || /rgba\([^)]*,\s*0\)$/.test(color);
    let tint = "rgba(0, 0, 0, 0)";
    for (let node: Element | null = element; node; node = node.parentElement) {
      const own = getComputedStyle(node).backgroundColor;
      if (!transparent(own)) { tint = own; break; }
      const before = getComputedStyle(node, "::before");
      if (before.content !== "none" && !transparent(before.backgroundColor)) { tint = before.backgroundColor; break; }
    }
    const surface = ["rgb(130, 131, 134)", tint];
    const back = luminance(paint(...surface));
    const ratios = targets.flatMap((selector) => {
      const found = [...element.querySelectorAll(selector)];
      if (!found.length) throw new Error(`No ${selector} in the sheet`);
      return found.map((node) => {
        const front = luminance(paint(...surface, getComputedStyle(node).color));
        return (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
      });
    });
    return Math.min(...ratios);
  }, selectors);
}
