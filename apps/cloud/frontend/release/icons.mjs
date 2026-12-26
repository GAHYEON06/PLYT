import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const xml = readFileSync(
  "../android/app/src/main/res/drawable/plyt_wordmark.xml",
  "utf8",
);
const paths = Array.from(
  xml.matchAll(/android:pathData="([^"]+)"/g),
  (m) => '<path fill="#FCFE81" fill-rule="evenodd" d="' + m[1] + '"/>',
).join("");
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const n of [180, 192, 512, 1024]) {
    const page = await browser.newPage({ viewport: { width: n, height: n } });
    await page.setContent(
      '<body style="margin:0;background:#18191E"><svg width="100%" height="100%" viewBox="0 0 188 188"><g transform="translate(6 56)">' +
        paths +
        "</g></svg>",
    );
    await page.screenshot({
      path: n === 1024 ? "../ios/AppIcon.png" : "public/icon-" + n + ".png",
    });
    await page.close();
  }
} finally {
  await browser.close();
}
