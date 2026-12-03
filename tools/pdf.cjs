// index.html의 장(지금 서른한 장)을 한 장 한 쪽으로 찍어 portfolio.pdf를 만든다.
// 본 페이지는 고치지 않는다. 인쇄 규칙은 찍을 때만 끼워 넣는다.
//
//   node tools/pdf.cjs [출력 경로]
//
// Playwright가 필요하다. 전역에 없으면 PLAYWRIGHT 환경 변수에 패키지 경로를 준다.

const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'portfolio.pdf'));
const SITE = 'https://serenwoon.github.io/portfolio/';
const WIDTH = 1440;          // 데스크톱 12칸 그리드가 그대로 나오는 폭
const MIN_H = 810;           // 짧은 장도 16:9보다 낮아지지 않게

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: WIDTH, height: MIN_H } });
  // 등장 효과를 끄면 모든 장이 처음부터 보인다
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'networkidle' });

  await page.evaluate(async (site) => {
    // 지연 로딩 그림을 모두 받는다
    const imgs = [...document.images];
    imgs.forEach((i) => { i.loading = 'eager'; });
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    await document.fonts.ready;
    // PDF 안에서 자기 자신을 가리키는 「PDF로 보기」는 뺀다
    document.querySelectorAll('a[href$="portfolio.pdf"]').forEach((a) => a.remove());
    // 상대 주소는 공개 주소로 바꾼다. 장 사이 이동(#)은 그대로 둔다
    document.querySelectorAll('a[href]').forEach((a) => {
      const h = a.getAttribute('href');
      if (!/^(https?:|mailto:|#)/.test(h)) a.href = new URL(h, site).href;
    });
    // PDF 책갈피는 장 제목만 — 「Deck — Solar for Bid 화면 시안」처럼 한글 꼬리를 붙인다
    // 책갈피 이름은 그려진 제목 글자에서 나온다. 보이는 제목은 책갈피에서 빼고,
    // 같은 자리에 투명한 1px 제목(「Deck — Solar for Bid 화면 시안」)을 따로 둔다
    document.querySelectorAll('.spread h2').forEach((h) => {
      const ko = h.parentElement.querySelector('.ko');
      const en = h.innerText.replace(/\s+/g, ' ').trim();
      const mark = document.createElement('span');
      mark.setAttribute('role', 'heading');
      mark.setAttribute('aria-level', '2');
      mark.textContent = ko ? `${en} — ${ko.textContent.trim()}` : en;
      mark.style.cssText = 'position:absolute;left:0;top:0;font-size:1px;line-height:1px;color:transparent;white-space:nowrap;pointer-events:none;';
      h.setAttribute('role', 'none');
      h.parentElement.style.position = 'relative';
      h.parentElement.prepend(mark);
    });
    document.querySelectorAll('.spread h3').forEach((h) => h.setAttribute('role', 'none'));
  }, SITE);

  const heights = await page.evaluate((minH) =>
    [...document.querySelectorAll('.spread')].map((s) => Math.max(minH, Math.ceil(s.getBoundingClientRect().height))), MIN_H);

  // 장마다 이름 붙은 쪽을 주고, 쪽 높이를 그 장의 높이에 맞춘다
  // 기본 쪽도 폭을 같게 둔다. 안 두면 Letter 폭으로 짜여 장이 길어진다
  let css = `
    @page { size: ${WIDTH}px ${MIN_H}px; margin: 0; }
    html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .spread { break-after: page; break-inside: avoid; overflow: hidden; }
    .spread:last-of-type { break-after: auto; }
  `;
  heights.forEach((h, i) => {
    css += `
    @page p${i + 1} { size: ${WIDTH}px ${h}px; }
    .spread:nth-of-type(${i + 1}) { page: p${i + 1}; height: ${h}px; min-height: ${h}px; }`;
  });
  await page.addStyleTag({ content: css });

  await page.pdf({
    path: OUT,
    // 미디어 쿼리는 이 폭으로 판정된다. 안 주면 Letter 폭(816px)으로 짜여 태블릿 판이 나온다
    width: `${WIDTH}px`,
    height: `${MIN_H}px`,
    preferCSSPageSize: true,
    printBackground: true,
    outline: true,
    tagged: true,
  });
  await browser.close();
  console.log(`${OUT} — ${heights.length}쪽, 폭 ${WIDTH}px, 높이 ${Math.min(...heights)}~${Math.max(...heights)}px`);
})();
