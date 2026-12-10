// Compare screenshots/before et screenshots/after, écrit screenshots/compare.html.
// Usage : node scripts/visual/compare.mjs [avant] [après] [sortie]
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";

const before = process.argv[2] ?? "screenshots/before";
const after = process.argv[3] ?? "screenshots/after";
const output = process.argv[4] ?? "screenshots/compare.html";
const diffDir = join(dirname(output), "diff");
mkdirSync(diffDir, { recursive: true });

const pad = (png, width, height) => {
  if (png.width === width && png.height === height) return png.data;
  const out = new PNG({ width, height });
  out.data.fill(255);
  PNG.bitblt(png, out, 0, 0, Math.min(png.width, width), Math.min(png.height, height), 0, 0);
  return out.data;
};

const names = [
  ...new Set([...readdirSync(before), ...(existsSync(after) ? readdirSync(after) : [])]),
].filter((n) => n.endsWith(".png"));
const rows = [];
// Les captures de l'assistant n'ont pas d'« avant » : elles forment leur propre section.
const added = names.filter((n) => n.startsWith("assistant-") && !existsSync(join(before, n)));
for (const name of names.filter((n) => !added.includes(n))) {
  const a = join(before, name);
  const b = join(after, name);
  if (!existsSync(a) || !existsSync(b)) {
    rows.push({ name, ratio: 1, missing: existsSync(a) ? "après" : "avant" });
    continue;
  }
  const pa = PNG.sync.read(readFileSync(a));
  const pb = PNG.sync.read(readFileSync(b));
  const width = Math.max(pa.width, pb.width);
  const height = Math.max(pa.height, pb.height);
  const diff = new PNG({ width, height });
  const count = pixelmatch(pad(pa, width, height), pad(pb, width, height), diff.data, width, height, {
    threshold: 0.1,
  });
  writeFileSync(join(diffDir, name), PNG.sync.write(diff));
  rows.push({
    name,
    ratio: count / (width * height),
    count,
    size: `${pa.width}×${pa.height} → ${pb.width}×${pb.height}`,
  });
}
rows.sort((x, y) => y.ratio - x.ratio || x.name.localeCompare(y.name));

const rel = (p) => relative(dirname(output), p);
const pct = (r) => `${(r * 100).toFixed(3)} %`;
const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Avant / après — migration shadcn</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:0;background:#f4f4f2;color:#1b1b1b}
header{position:sticky;top:0;background:#fff;border-bottom:1px solid #ddd;padding:12px 20px;z-index:1}
h1{font-size:18px;margin:0 0 4px}
section{padding:16px 20px;border-bottom:1px solid #ddd}
h2{font-size:15px;margin:0 0 8px;display:flex;gap:12px;align-items:baseline}
.badge{font-variant-numeric:tabular-nums;padding:2px 8px;border-radius:99px;background:#e6f2e9}
.badge.warn{background:#fde9c8}.badge.bad{background:#f8d0cc}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;align-items:start}
figure{margin:0}figcaption{font-size:12px;color:#666;margin-bottom:4px}
img{width:100%;border:1px solid #ccc;background:#fff}
small{color:#777}
</style></head><body>
<header><h1>Avant / après — migration shadcn/ui (base UI SDK)</h1>
<small>${rows.length} captures comparées (assistant masqué), triées par pourcentage de pixels différents (pixelmatch, seuil 0,1). ${rows.filter((r) => r.ratio > 0).length} différentes.</small></header>
${
  added.length
    ? `<section id="assistant"><h2>Assistant du portfolio<span class="badge">nouveau</span><small>${added.length} captures : fermé, ouvert, conversation · desktop et mobile · clair et sombre (réponses simulées)</small></h2>
<div class="grid">${added
        .sort()
        .map(
          (n) =>
            `<figure><figcaption>${n}</figcaption><img loading="lazy" src="${rel(join(after, n))}"></figure>`,
        )
        .join("")}</div></section>`
    : ""
}
${rows
  .map((r) => {
    const cls = r.ratio > 0.01 ? "bad" : r.ratio > 0 ? "warn" : "";
    if (r.missing)
      return `<section><h2>${r.name}<span class="badge bad">capture ${r.missing} manquante</span></h2></section>`;
    return `<section id="${basename(r.name, ".png")}"><h2>${r.name}<span class="badge ${cls}">${pct(r.ratio)}</span><small>${r.count} px · ${r.size}</small></h2>
<div class="grid"><figure><figcaption>Avant</figcaption><img loading="lazy" src="${rel(join(before, r.name))}"></figure>
<figure><figcaption>Après</figcaption><img loading="lazy" src="${rel(join(after, r.name))}"></figure>
<figure><figcaption>Diff</figcaption><img loading="lazy" src="${rel(join(diffDir, r.name))}"></figure></div></section>`;
  })
  .join("\n")}
</body></html>`;
writeFileSync(output, html);
for (const r of rows.filter((r) => r.ratio > 0))
  console.log(pct(r.ratio).padStart(10), r.missing ? `manquante (${r.missing})` : "", r.name);
console.log(`${rows.filter((r) => r.ratio > 0).length}/${rows.length} différentes → ${output}`);
