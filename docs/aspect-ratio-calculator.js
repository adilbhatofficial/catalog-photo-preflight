"use strict";
function aspectRatio(width, height, side, size) {
  if (![width, height, size].every(n => Number.isSafeInteger(n) && n >= 1 && n <= 1000000) ||
      !["width", "height"].includes(side)) throw new RangeError("Enter whole dimensions from 1 to 1,000,000 pixels.");
  let a = width, b = height;
  while (b) [a, b] = [b, a % b];
  const numerator = size * (side === "width" ? height : width);
  const denominator = side === "width" ? width : height;
  const scaled = Math.round(numerator / denominator);
  if (scaled < 1) throw new RangeError("The matching dimension rounds to 0 px. Choose a larger new size.");
  return {ratio: `${width / a}:${height / a}`, width: side === "width" ? size : scaled,
    height: side === "width" ? scaled : size, approximate: numerator % denominator !== 0};
}

if (typeof module !== "undefined") module.exports = {aspectRatio};
if (typeof document !== "undefined") {
  const field = id => document.getElementById(id);
  const form = field("ratio-form");
  const result = field("ratio-result");
  const update = () => {
    try {
      const r = aspectRatio(field("original-width").valueAsNumber, field("original-height").valueAsNumber,
        field("target-side").value, field("target-size").valueAsNumber);
      result.textContent = `Original ratio: ${r.ratio}. New dimensions: ${r.width} × ${r.height} px.` +
        (r.approximate ? " The calculated dimension was rounded to the nearest pixel." : "");
    } catch (e) { result.textContent = e.message; }
  };
  form.addEventListener("input", () => { result.textContent = ""; });
  form.addEventListener("submit", e => { e.preventDefault(); update(); });
  update();
}
