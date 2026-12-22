// index.html의 장(지금 열네 장)을 한 장 한 쪽으로 찍어 portfolio.pdf를 만든다.
// 본 페이지는 고치지 않는다. 인쇄 규칙은 찍을 때만 끼워 넣는다.
//
//   node tools/pdf.cjs [출력 경로]
//   node tools/pdf.cjs --set=finance     요약판 portfolio-finance.pdf (아래 SETS의 장만, 그 순서로)
//   node tools/pdf.cjs --set=ai          요약판 portfolio-ai.pdf
//
// Playwright가 필요하다. 전역에 없으면 PLAYWRIGHT 환경 변수에 패키지 경로를 준다.

const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

// 요약판에 싣는 장. 이름은 장의 aria-labelledby, 표지는 cover
const SETS = {
  // 금융 IT기획 · PMO — 회사 일, 금융, 문서 대조 순서
  finance: ['cover', 'h-profile', 'h-review', 'h-pms', 'h-pms-build', 'h-ledger', 'h-miri', 'h-harnesses', 'h-contact'],
  // AI 서비스 기획 — 회사 일, AI, 최근 대회 순서
  ai: ['cover', 'h-profile', 'h-pms', 'h-review', 'h-harnesses', 'h-olpark', 'h-maeul', 'h-contests', 'h-contact'],
};

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const setName = (args.find((a) => a.startsWith('--set=')) || '').slice(6);
const ONLY = setName ? SETS[setName] : null;
if (setName && !ONLY) { console.error(`모르는 묶음: ${setName} (${Object.keys(SETS).join(' · ')})`); process.exit(1); }
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, setName ? `portfolio-${setName}.pdf` : 'portfolio.pdf'));
const SITE = 'https://serenwoon.github.io/portfolio/';
const WIDTH = 1440;          // 데스크톱 12칸 그리드가 그대로 나오는 폭
const MIN_H = 810;           // 짧은 장도 16:9보다 낮아지지 않게

(async () => {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const page = await browser.newPage({ viewport: { width: WIDTH, height: MIN_H } });
  // 등장 효과를 끄면 모든 장이 처음부터 보인다
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'networkidle' });

  await page.evaluate(async ({ site, only }) => {
    // 요약판 — 고른 장만 남기고 그 순서로 놓는다. 빠진 장으로 가는 링크는 공개 주소로 돌린다
    if (only) {
      const key = (s) => s.getAttribute('aria-labelledby') || 'cover';
      const all = [...document.querySelectorAll('.spread')];
      const total = all.length;
      const keep = only.map((k) => { const s = all.find((x) => key(x) === k); if (!s) throw new Error('없는 장: ' + k); return s; });
      const parent = all[0].parentElement;
      all.forEach((s) => { if (!keep.includes(s)) s.remove(); });
      keep.forEach((s) => parent.appendChild(s));
      document.querySelectorAll('a[href^="#"]').forEach((a) => {
        if (!document.getElementById(a.getAttribute('href').slice(1))) a.href = site + a.getAttribute('href');
      });
      // 「PDF로 보기」는 전체 판을 가리키게 하고, 표지에 전체 판으로 가는 줄을 더한다
      document.querySelectorAll('a[href$="portfolio.pdf"]').forEach((a) => {
        a.href = site + 'portfolio.pdf'; a.textContent = `전체 PDF (${total}쪽)`; a.dataset.keep = '1';
      });
      // 요약판 표지에는 요약판 링크를 두지 않는다 (자기 자신과 다른 요약판)
      document.querySelectorAll('.cover .contacts a[href^="portfolio-"]').forEach((a) => a.remove());
      const win = document.querySelector('.cover .contacts a[href="windows/"]');
      if (win) {
        const full = win.cloneNode();
        full.href = site; full.textContent = `요약판입니다 · 전체 ${total}장 보기`;
        win.before(full);
      }
    }
    // 지연 로딩 그림을 모두 받는다
    const imgs = [...document.images];
    imgs.forEach((i) => { i.loading = 'eager'; });
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
    await document.fonts.ready;
    // PDF 안에서 자기 자신을 가리키는 「PDF로 보기」는 뺀다
    document.querySelectorAll('a[href$="portfolio.pdf"]:not([data-keep])').forEach((a) => a.remove());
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
      mark.textContent = ko ? `${en} — ${(ko.dataset.short || ko.textContent).trim()}` : en;
      mark.style.cssText = 'position:absolute;left:0;top:0;font-size:1px;line-height:1px;color:transparent;white-space:nowrap;pointer-events:none;';
      h.setAttribute('role', 'none');
      h.parentElement.style.position = 'relative';
      h.parentElement.prepend(mark);
    });
    document.querySelectorAll('.spread h3').forEach((h) => h.setAttribute('role', 'none'));
  }, { site: SITE, only: ONLY });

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
