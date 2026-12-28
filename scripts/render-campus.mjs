// From repo root: node scripts/render-campus.mjs (Playwright Chromium).
// Set NODE_PATH for an external Playwright installation. No network or user data.
import { createRequire } from "node:module";
import { writeFile } from "node:fs/promises";
import { build } from "esbuild";

const { chromium } = createRequire(import.meta.url)("playwright");
const dir = "src/recap/opening";
const bundle = await build({
  stdin: { resolveDir: process.cwd(), contents: `
    import React from "react";
    import { renderToStaticMarkup } from "react-dom/server.browser";
    import { Owl } from "./src/recap/ui/Artwork";
    import { mountScene } from "./src/recap/opening/scene";
    const root = document.querySelector("main");
    root.querySelector("svg").innerHTML = renderToStaticMarkup(React.createElement(Owl,{x:0,y:0,k:1}));
    window.scene = mountScene(root, {visited:[]});
  ` },
  bundle: true, write: false, define: { "process.env.NODE_ENV": '"production"' },
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({deviceScaleFactor: 2});
  page.on("pageerror", e => console.error(e));
  await page.setContent('<main class="opening"><canvas></canvas><h1></h1><svg viewBox="-70 -60 140 120"></svg></main>');
  await page.addStyleTag({path: dir+"/opening.css"});
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  for (const [name, month] of Object.entries({winter:11,snow:11,thaw:2,spring:4,summer:6,autumn:9})) {
    const cover = name === "winter";
    await page.setViewportSize(cover ? {width:420,height:800} : {width:315,height:630});
    await page.evaluate(async ({cover, month}) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      window.scene.render(7000, cover ? null : {
        previous:month, month, blend:1, flight:.08, fade:1, open:1, end:true
      });
    }, {cover,month});
    const png = await page.screenshot();
    const encoded = await page.evaluate(async data => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext("2d").drawImage(img, 0, 0);
      return canvas.toDataURL("image/webp", .91).split(",")[1];
    }, png.toString("base64"));
    await writeFile(dir+"/"+name+".webp", Buffer.from(encoded,"base64"));
  }
} finally {
  await browser.close();
}
