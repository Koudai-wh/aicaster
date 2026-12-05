#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = __dirname;
const SITE = "https://aicaster.pages.dev";
const ADSENSE_SCRIPT =
  '<!-- Google AdSense --><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9836978328238476" crossorigin="anonymous"></script>';
const REQUIRED_HEADINGS = ["はじめに", "背景", "仕組みの解説", "検証・考察", "今後の展望とまとめ"];

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function isIndexable(post) {
  if (!post || post.morely !== true || post.noindex === true) return false;
  const length = String(post.body || "").trim().length;
  const validSources = Array.isArray(post.sources)
    ? post.sources.filter((source) => /^https:\/\//i.test(source.url || "")).length
    : 0;
  return (
    length >= 1500 &&
    length <= 6000 &&
    validSources >= 2 &&
    REQUIRED_HEADINGS.every((heading) =>
      new RegExp(`(?:^|\\n)##\\s+${heading}(?:[:：\\s]|$)`).test(post.body || "")
    )
  );
}

function readingMinutes(text) {
  const len = String(text || "").trim().length;
  return Math.max(2, Math.round(len / 500));
}

function renderBodyWithToc(value) {
  const headings = [];
  let secIdx = 0;
  const html = String(value || "")
    .split(/\n\s*\n/)
    .map((block) => {
      const text = block.trim();
      if (!text) return "";
      if (/^##\s+/.test(text)) {
        secIdx += 1;
        const headingText = text.replace(/^##\s+/, "").trim();
        const id = `sec-${secIdx}`;
        headings.push({ id, text: headingText });
        return `<h2 id="${id}">${esc(headingText)}</h2>`;
      }
      return `<p>${esc(text).replace(/\n/g, "<br>")}</p>`;
    })
    .join("\n");
  return { html, headings };
}

function renderDiagram(post, imageName) {
  const steps = (post.figureSteps || ["出典を確認", "条件を整理", "判断材料にする"]).slice(0, 3);
  while (steps.length < 3) steps.push("次の確認へ");
  const palettes = {
    "AI・テック": { accent: "#1769aa", soft: "#e8f1f8", bg: "#f5f8fb" },
    "経済・社会": { accent: "#0f766e", soft: "#e6f4f1", bg: "#f4faf8" },
    "その他": { accent: "#4338ca", soft: "#eef2ff", bg: "#f6f7fe" },
  };
  const pal = palettes[post.category] || palettes["AI・テック"];
  const boxes = steps
    .map((step, i) => {
      const x = 34 + i * 246;
      return `<g><rect x="${x}" y="112" width="204" height="88" rx="14" fill="${i === 1 ? pal.soft : "#ffffff"}" stroke="#b7c8d8" stroke-width="2"/><circle cx="${x + 24}" cy="136" r="14" fill="${pal.accent}"/><text x="${x + 24}" y="141" text-anchor="middle" class="n">${i + 1}</text><text x="${x + 102}" y="163" text-anchor="middle" class="step">${esc(step)}</text></g>${i < 2 ? `<path d="M${x + 208} 156h30m-8-8 8 8-8 8" fill="none" stroke="${pal.accent}" stroke-width="3"/>` : ""}`;
    })
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="250" viewBox="0 0 800 250" role="img" aria-labelledby="title desc"><title id="title">${esc(post.imageAlt || post.title)}</title><desc id="desc">${esc(post.imageCaption || "記事の要点を三段階で示す解説図")}</desc><rect width="800" height="250" rx="18" fill="${pal.bg}"/><text x="34" y="53" class="eyebrow">MORELY / ${esc(post.category)}</text><text x="34" y="84" class="title">${esc(post.title).slice(0, 32)}</text>${boxes}<style>text{font-family:Arial,'Hiragino Sans','Yu Gothic',sans-serif;fill:#202124}.eyebrow{font-size:13px;letter-spacing:2px;fill:${pal.accent};font-weight:700}.title{font-size:20px;font-weight:700}.step{font-size:15px;font-weight:700}.n{font-size:13px;fill:white;font-weight:700}</style></svg>`;
  fs.writeFileSync(imageName, svg);
}

function pickRelatedPosts(post, indexablePosts) {
  const others = indexablePosts.filter((p) => p.slug !== post.slug);
  const sameCat = others.filter((p) => p.category === post.category);
  const diffCat = others.filter((p) => p.category !== post.category);
  return [...sameCat, ...diffCat].slice(0, 3);
}

function articleHtml(post, indexablePosts) {
  const slug = encodeURIComponent(post.slug);
  const canonical = `${SITE}/morely/${slug}/`;
  const folder = path.join(ROOT, "morely", post.slug);
  fs.mkdirSync(folder, { recursive: true });
  renderDiagram(post, path.join(folder, "diagram.svg"));

  const srcs = (post.sources || []).filter((s) => /^https:\/\//i.test(s.url || ""));
  const sourceHtml = srcs.length
    ? `<section class="sources" aria-labelledby="sources-heading"><h2 id="sources-heading">出典・参照資料（${srcs.length}件）</h2><ol>${srcs
        .map(
          (s) =>
            `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>${s.accessed ? `<small>確認日：${esc(s.accessed)}</small>` : ""}</li>`
        )
        .join("")}</ol></section>`
    : "";

  const length = String(post.body || "").trim().length;
  const mins = readingMinutes(post.body);
  const indexable = isIndexable(post);
  const noindex = indexable ? "" : '<meta name="robots" content="noindex,follow">';
  const adsTag = indexable ? ADSENSE_SCRIPT : "";
  const { html: bodyHtml, headings } = renderBodyWithToc(post.body);

  const tocHtml = headings.length
    ? `<nav class="toc" aria-label="目次"><div class="toc-title">この記事の目次</div><ol>${headings
        .map((h) => `<li><a href="#${h.id}">${esc(h.text)}</a></li>`)
        .join("")}</ol></nav>`
    : "";

  const related = indexable ? pickRelatedPosts(post, indexablePosts) : [];
  const relatedHtml = related.length
    ? `<section class="related" aria-labelledby="related-heading"><h2 id="related-heading">あわせて読みたい解説記事</h2><div class="related-grid">${related
        .map(
          (r) =>
            `<a class="related-card" href="/morely/${encodeURIComponent(r.slug)}/"><span class="r-meta">${esc(r.category)} ・ ${esc(r.date)}</span><strong>${esc(r.title)}</strong><p>${esc(r.excerpt)}</p></a>`
        )
        .join("")}</div></section>`
    : "";

  const jsonLd = indexable
    ? `<script type="application/ld+json">${JSON.stringify([
        {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: post.title,
          description: post.excerpt,
          articleSection: post.category,
          datePublished: post.date,
          dateModified: post.updated || post.date,
          mainEntityOfPage: canonical,
          image: `${canonical}diagram.svg`,
          author: { "@type": "Organization", name: "AI Caster × Morely 編集部", url: `${SITE}/about` },
          publisher: { "@type": "Organization", name: "AI Caster", url: `${SITE}/` },
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "トップ", item: `${SITE}/` },
            { "@type": "ListItem", position: 2, name: "Morely", item: `${SITE}/morely/` },
            { "@type": "ListItem", position: 3, name: post.title, item: canonical },
          ],
        },
      ]).replace(/</g, "\\u003c")}</script>`
    : "";

  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(post.title)}｜Morely</title><meta name="description" content="${esc(post.excerpt)}">${noindex}
<link rel="canonical" href="${canonical}"><script defer src="/site-nav.js"></script><link rel="icon" type="image/png" href="/morely/favicon.png"><meta property="og:type" content="article"><meta property="og:title" content="${esc(post.title)}"><meta property="og:description" content="${esc(post.excerpt)}"><meta property="og:image" content="${canonical}diagram.svg">
${adsTag}
${jsonLd}<style>
:root{--ink:#202124;--muted:#5f6368;--line:#dadce0;--blue:#1769aa;--pale:#f5f8fb;--sans:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic","Noto Sans JP",Meiryo,sans-serif}*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;color:var(--ink);font:17px/1.9 var(--sans);-webkit-font-smoothing:antialiased}a{color:var(--blue)}.wrap{width:min(100% - 36px,820px);margin:auto}.top{padding:20px 0;border-bottom:1px solid var(--line)}.brand{display:inline-flex;align-items:center;text-decoration:none}.brand img{display:block;width:164px;height:auto}.crumb{margin:24px 0 10px;font-size:.85rem;color:var(--muted)}.crumb a{color:var(--blue);text-decoration:none}.crumb a:hover{text-decoration:underline}.meta{font-size:.85rem;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px 12px}h1{font-size:clamp(1.85rem,5.2vw,2.65rem);line-height:1.4;letter-spacing:-.02em;margin:10px 0 18px}.excerpt{font-size:1.05rem;color:#374151;background:var(--pale);padding:18px 20px;border-left:4px solid var(--blue);margin:22px 0;border-radius:0 10px 10px 0}.toc{margin:24px 0 28px;padding:18px 20px;background:#fafcfe;border:1px solid var(--line);border-radius:12px}.toc-title{font-size:.85rem;font-weight:700;color:var(--blue);letter-spacing:.04em;margin-bottom:8px}.toc ol{margin:0;padding-left:20px;font-size:.92rem}.toc li{margin:4px 0}.toc a{text-decoration:none;color:var(--ink)}.toc a:hover{color:var(--blue);text-decoration:underline}.cover{margin:24px 0 36px}.cover img{width:100%;height:auto;display:block;border-radius:12px;border:1px solid var(--line)}.cover figcaption{font-size:.82rem;color:var(--muted);margin-top:8px}.article-body h2{font-size:1.4rem;line-height:1.5;margin:2.1em 0 .7em;padding-bottom:8px;border-bottom:1px solid var(--line);scroll-margin-top:64px}.article-body p{margin:0 0 1.25em}.sources{margin:44px 0 24px;padding:22px;background:var(--pale);border-radius:12px}.sources h2{font-size:1.15rem;margin:0 0 10px}.sources ol{padding-left:22px;margin:0}.sources li{margin:10px 0;font-size:.92rem;overflow-wrap:anywhere}.sources small{display:block;color:var(--muted)}.notice{margin:24px 0;padding:14px 16px;border:1px solid var(--line);border-radius:10px;font-size:.88rem;color:var(--muted)}.related{margin:44px 0 16px}.related h2{font-size:1.2rem;margin:0 0 14px;padding-bottom:8px;border-bottom:2px solid var(--blue)}.related-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.related-card{display:block;padding:16px;border:1px solid var(--line);border-radius:12px;text-decoration:none;color:var(--ink);background:#fff;transition:border-color .15s,transform .15s}.related-card:hover{border-color:var(--blue);transform:translateY(-2px)}.r-meta{display:block;font-size:.75rem;color:var(--blue);font-weight:700;margin-bottom:6px}.related-card strong{display:block;font-size:.95rem;line-height:1.45;margin-bottom:6px}.related-card p{margin:0;font-size:.82rem;color:var(--muted);line-height:1.6}footer{margin-top:52px;padding:24px 0 40px;border-top:1px solid var(--line);font-size:.84rem;color:var(--muted)}footer a{margin-right:14px;text-decoration:none}footer a:hover{text-decoration:underline}@media(max-width:720px){body{font-size:16px}.related-grid{grid-template-columns:1fr}}
</style></head><body><div class="wrap"><header class="top"><a class="brand" href="/morely/"><img src="/morely/logo.png" alt="Morely — More Clearly"></a></header>
<div class="crumb"><a href="/">トップ</a> ／ <a href="/morely/">Morely</a> ／ ${esc(post.category)}</div><main><article><div class="meta"><span>公開日：${esc(post.date)}</span>${post.updated && post.updated !== post.date ? `<span>更新日：${esc(post.updated)}</span>` : ""}<span>約${mins}分で読めます（${length.toLocaleString("ja-JP")}文字）</span><span>一次資料・出典 ${srcs.length}件</span></div><h1>${esc(post.title)}</h1><p class="excerpt">${esc(post.excerpt)}</p>${tocHtml}<figure class="cover"><img src="diagram.svg" alt="${esc(post.imageAlt || post.title)}"><figcaption>${esc(post.imageCaption || "Morelyの解説図")}</figcaption></figure><div class="article-body">${bodyHtml}</div><div class="notice">検証・考察欄は、本文に明記した公開資料・公式統計・ガイドラインの照合に基づきます。未実施の実機検証を体験談として記述せず、確認できた範囲と前提条件を明示しています。</div>${sourceHtml}${relatedHtml}</article></main><footer><a href="/">トップ</a><a href="/morely/">Morely一覧</a><a href="/about">運営者情報・編集方針</a><a href="/contact">お問い合わせ</a><a href="/privacy">プライバシーポリシー</a><a href="/disclaimer">免責事項</a><p>記事は公開一次資料をもとに編集しています。利用・判断の際は出典資料の最新版もあわせてご確認ください。</p></footer></div></body></html>`;
}

function renderMorelyHome(indexablePosts) {
  const groups = ["AI・テック", "経済・社会", "その他"];
  const sections = groups
    .map((group, index) => {
      const items = indexablePosts.filter((post) => post.category === group);
      if (!items.length) return "";
      const id = ["ai-tech", "economy-society", "other"][index];
      return `<section id="${id}"><h2>${group}（${items.length}件）</h2><div class="cards">${items
        .map((post) => {
          const srcsCount = (post.sources || []).filter((s) => /^https:\/\//i.test(s.url || "")).length;
          return `<article class="card"><div class="meta">${esc(post.date)} ・ 約${readingMinutes(post.body)}分 ・ 出典${srcsCount}件</div><h3><a href="/morely/${encodeURIComponent(post.slug)}/">${esc(post.title)}</a></h3><p>${esc(post.excerpt)}</p></article>`;
        })
        .join("")}</div></section>`;
    })
    .join("");
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Morely — More Clearly｜ニュースを背景・一次資料から解説</title><meta name="description" content="Morely（More Clearly）は、AI・テックと経済・社会のニュースを、背景・仕組み・公開一次資料の照合を通じてわかりやすく解説するメディアです。"><link rel="canonical" href="${SITE}/morely/"><script defer src="/site-nav.js"></script><link rel="icon" type="image/png" href="/morely/favicon.png"><style>
:root{--ink:#202124;--muted:#5f6368;--line:#dadce0;--blue:#1769aa;--pale:#f5f8fb;--sans:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic","Noto Sans JP",Meiryo,sans-serif}*{box-sizing:border-box}body{margin:0;color:var(--ink);font:16px/1.8 var(--sans);-webkit-font-smoothing:antialiased}a{color:var(--blue)}.wrap{width:min(100% - 36px,1040px);margin:auto}.top{padding:22px 0;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:center}.brand{display:inline-flex;align-items:center;text-decoration:none}.brand img{display:block;width:188px;height:auto}.hero{padding:48px 0 36px;border-bottom:1px solid var(--line)}.eyebrow{font-size:.75rem;letter-spacing:.22em;color:var(--blue);font-weight:700}.hero h1{font-size:clamp(2.2rem,6vw,3.4rem);line-height:1.25;margin:8px 0 14px}.hero p{max-width:740px;color:#374151;font-size:1.06rem;margin:0}.scope{margin-top:14px;color:var(--muted);font-size:.9rem}.jump{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}.jump a{border:1px solid var(--line);border-radius:999px;padding:7px 14px;text-decoration:none;font-size:.88rem;font-weight:600}.jump a:hover{border-color:var(--blue);background:var(--pale)}main{padding:20px 0 56px}section{padding:24px 0 8px;scroll-margin-top:64px}section h2{font-size:1.35rem;padding-bottom:9px;border-bottom:2px solid var(--blue)}.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 30px}.card{padding:20px 0;border-bottom:1px solid var(--line)}.meta{font-size:.78rem;color:var(--muted)}.card h3{font-size:1.15rem;line-height:1.5;margin:6px 0}.card h3 a{color:var(--ink);text-decoration:none}.card h3 a:hover{color:var(--blue);text-decoration:underline}.card p{color:#4c5054;margin:0;font-size:.92rem}.empty{padding:24px;background:var(--pale);color:var(--muted)}footer{padding:24px 0 38px;border-top:1px solid var(--line);font-size:.84rem;color:var(--muted)}footer a{margin-right:14px;text-decoration:none}footer a:hover{text-decoration:underline}@media(max-width:640px){.cards{grid-template-columns:1fr}.hero{padding:34px 0 26px}.hero p{font-size:1rem}}
</style>${ADSENSE_SCRIPT}</head><body><div class="wrap"><header class="top"><a class="brand" href="/morely/"><img src="/morely/logo.png" alt="Morely — More Clearly"></a></header><section class="hero"><div class="eyebrow">MORE CLEARLY</div><h1>ニュースを、<br>背景と一次資料から深く。</h1><p>AI・テック、経済・社会の話題を見出しの言い換えで終わらせず、公式発表・統計・ガイドラインの一次資料を照合し、仕組みと判断材料を整理しています。</p><p class="scope">すべての記事に出典URLと確認日を記載し、事実・出典元の見解・編集部の整理を明確に分けて記述しています。</p><nav class="jump" aria-label="カテゴリへ移動"><a href="#ai-tech">AI・テック</a><a href="#economy-society">経済・社会</a><a href="#other">その他</a></nav></section><main>${sections || '<div class="empty">記事を準備しています。</div>'}</main><footer><a href="/">トップ</a><a href="/about">運営者情報・編集方針</a><a href="/contact">お問い合わせ</a><a href="/privacy">プライバシーポリシー</a><a href="/disclaimer">免責事項</a><p>Morely は More Clearly から名付けた解説記事メディアです。</p></footer></div></body></html>`;
}

function renderSiteOverview(indexablePosts) {
  const featured = indexablePosts.slice(0, 8);
  const articleCards = featured
    .map((post) => {
      const srcsCount = (post.sources || []).filter((s) => /^https:\/\//i.test(s.url || "")).length;
      const mins = readingMinutes(post.body);
      return `<article class="article-card"><div class="article-meta"><span class="cat-badge">${esc(post.category)}</span><span>${esc(post.date)}</span><span>約${mins}分</span><span>出典${srcsCount}件</span></div><h3><a href="/morely/${encodeURIComponent(post.slug)}/">${esc(post.title)}</a></h3><p>${esc(post.excerpt)}</p><a class="read-more" href="/morely/${encodeURIComponent(post.slug)}/">記事を読む →</a></article>`;
    })
    .join("\n          ");

  const jsonLd = `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "AI Caster × Morely",
    url: `${SITE}/`,
    description: "AI・テック、経済・社会のニュースを一次資料と背景から解説するMorelyと、短時間で要点を把握できるAI Casterの解説メディア。",
    publisher: { "@type": "Organization", name: "AI Caster", url: `${SITE}/` },
  }).replace(/</g, "\\u003c")}</script>`;

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f5f8fb">
  <title>AI Caster × Morely｜ニュースを一次資料と背景からわかりやすく解説</title>
  <meta name="description" content="AI・テック、経済・社会のニュースを、総務省統計・経産省ガイドライン・IEA・OWASPなどの一次資料をもとに深く解説するMorely（More Clearly）とAI Caster。">
  <link rel="canonical" href="${SITE}/">
  <meta property="og:type" content="website">
  <meta property="og:title" content="AI Caster × Morely｜ニュースを一次資料と背景から解説">
  <meta property="og:description" content="AI・テック、経済・社会の話題を一次資料・仕組み・検証の観点から解説するオリジナル記事メディア。">
  <meta property="og:image" content="${SITE}/media/morely-overview.jpg">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" type="image/png" sizes="512x512" href="/favicon.png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <script defer src="/site-nav.js"></script>
  ${ADSENSE_SCRIPT}
  ${jsonLd}
  <style>
    :root{--ink:#182230;--muted:#526071;--blue:#1769aa;--blue-dark:#0d4e83;--blue-soft:#eaf2f9;--line:#dce3eb;--paper:#fff;--bg:#f5f8fb;--sans:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic","Noto Sans JP",Meiryo,sans-serif}
    *{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.85 var(--sans);-webkit-font-smoothing:antialiased}a{color:inherit}.wrap{width:min(100% - 40px,1080px);margin:auto}
    .top{height:72px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line)}.brand{font-size:1.15rem;font-weight:800;text-decoration:none;letter-spacing:.02em}.brand span{color:var(--blue)}
    .hero{padding:52px 0 32px}.eyebrow{font-size:.78rem;letter-spacing:.16em;color:var(--blue);font-weight:800}.hero h1{font-size:clamp(2rem,5.5vw,3.5rem);line-height:1.25;letter-spacing:-.03em;margin:10px 0 16px}.hero p{max-width:780px;margin:0;color:#3c4756;font-size:1.05rem}.hero-actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:22px}.hero-actions a{display:inline-flex;align-items:center;justify-content:center;padding:11px 22px;border-radius:999px;text-decoration:none;font-weight:700;font-size:.92rem;border:1px solid var(--blue);background:var(--blue);color:#fff}.hero-actions a:hover{background:var(--blue-dark);border-color:var(--blue-dark)}.hero-actions a.secondary{background:#fff;color:var(--blue)}.hero-actions a.secondary:hover{background:var(--blue-soft)}
    .section{padding:42px 0 12px}.section-head{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:20px;flex-wrap:wrap}.section-head h2{font-size:1.6rem;line-height:1.35;margin:0 0 6px}.section-head p{margin:0;color:var(--muted);font-size:.95rem}.all-link{color:var(--blue);font-weight:700;font-size:.92rem;text-decoration:none}.all-link:hover{text-decoration:underline}
    .article-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
    .article-card{display:flex;flex-direction:column;padding:24px;background:var(--paper);border:1px solid var(--line);border-radius:16px;transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease}
    .article-card:hover{transform:translateY(-2px);border-color:#8bb7d8;box-shadow:0 12px 26px #19314b10}
    .article-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:.78rem;color:var(--muted);margin-bottom:10px}
    .cat-badge{background:var(--blue-soft);color:var(--blue-dark);font-weight:700;padding:2px 9px;border-radius:999px}
    .article-card h3{font-size:1.18rem;line-height:1.48;margin:0 0 10px}.article-card h3 a{text-decoration:none;color:var(--ink)}.article-card h3 a:hover{color:var(--blue);text-decoration:underline}
    .article-card p{margin:0 0 14px;color:var(--muted);font-size:.93rem;flex:1}
    .read-more{color:var(--blue);font-weight:700;font-size:.88rem;text-decoration:none}.read-more:hover{text-decoration:underline}
    .pillars{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;margin-top:8px}
    .pillar{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:22px}.pillar h3{margin:0 0 8px;font-size:1.05rem;color:var(--blue-dark)}.pillar p{margin:0;font-size:.9rem;color:var(--muted)}
    .video-card{margin-top:16px;background:var(--paper);border:1px solid var(--line);border-radius:18px;padding:14px;box-shadow:0 12px 32px #19314b0d}.video-card video{display:block;width:100%;aspect-ratio:16/9;background:#e8eef5;border-radius:10px;object-fit:cover}.video-caption{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 4px 2px;color:var(--muted);font-size:.88rem}.video-caption strong{color:var(--ink)}
    .tools-box{margin:40px 0 32px;padding:24px;background:var(--blue-soft);border-radius:16px;border:1px solid #cde0f0}.tools-box h2{font-size:1.2rem;margin:0 0 6px}.tools-box p{margin:0 0 16px;color:var(--muted);font-size:.92rem}.tools-links{display:flex;flex-wrap:wrap;gap:10px}.tools-links a{display:inline-flex;align-items:center;padding:9px 16px;border-radius:999px;background:#fff;border:1px solid #b5cde2;color:var(--blue-dark);text-decoration:none;font-weight:700;font-size:.88rem}.tools-links a:hover{background:var(--blue);color:#fff;border-color:var(--blue)}
    footer{padding:24px 0 42px;border-top:1px solid var(--line);color:var(--muted);font-size:.85rem}footer nav{display:flex;flex-wrap:wrap;gap:16px}footer a{text-decoration:none}footer a:hover{text-decoration:underline}footer p{margin:12px 0 0}
    @media(max-width:760px){.wrap{width:min(100% - 28px,1080px)}.article-grid,.pillars{grid-template-columns:1fr}.hero{padding:36px 0 24px}.video-caption{flex-direction:column;align-items:flex-start}}
  </style>
</head>
<body>
  <div class="wrap">
    <header class="top">
      <a class="brand" href="/">AI Caster <span>× Morely</span></a>
      <a class="all-link" href="/morely/">解説記事一覧（${indexablePosts.length}件） →</a>
    </header>
    <main>
      <section class="hero">
        <div class="eyebrow">MORE CLEARLY · PRIMARY-SOURCE EXPLAINERS</div>
        <h1>ニュースを、一次資料と<br>仕組みからわかりやすく。</h1>
        <p><strong>Morely（More Clearly）</strong>は、AI・テクノロジー、経済統計、セキュリティ、制度ガイドラインなどのニュースを、政府公表資料・国際機関レポート・技術仕様書といった一次資料にあたって丁寧に整理・解説するオリジナル記事メディアです。</p>
        <div class="hero-actions">
          <a href="#latest-articles">最新の解説記事を読む</a>
          <a class="secondary" href="/morely/">カテゴリ別一覧を見る</a>
          <a class="secondary" href="/about">編集方針・運営者情報</a>
        </div>
      </section>

      <section class="section" id="latest-articles" aria-labelledby="latest-heading">
        <div class="section-head">
          <div>
            <h2 id="latest-heading">最新の解説記事（Morely）</h2>
            <p>すべての記事に一次資料の出典リンクと確認日を記載し、背景・仕組み・確認できる事実を分けて整理しています。</p>
          </div>
          <a class="all-link" href="/morely/">すべての記事を見る →</a>
        </div>
        <div class="article-grid">
          ${articleCards}
        </div>
      </section>

      <section class="section" aria-labelledby="policy-heading">
        <div class="section-head">
          <div>
            <h2 id="policy-heading">Morely の編集基準と3つの約束</h2>
            <p>見出しの言い換えや根拠のない推測を避け、読者が自分で判断できる材料を届けることを重視しています。</p>
          </div>
        </div>
        <div class="pillars">
          <div class="pillar">
            <h3>1. 一次資料と出典を必ず明示</h3>
            <p>総務省統計局・経済産業省・文化庁・IEA・OWASPなどの公式発表や公開文書を直接参照し、記事末尾に出典URLと確認日を掲載しています。</p>
          </div>
          <div class="pillar">
            <h3>2. 事実と考察を明確に分離</h3>
            <p>公開資料から確認できた数値・条件と、編集部の整理・注意点を切り分けて記述し、未実施の検証を体験談として書くことはありません。</p>
          </div>
          <div class="pillar">
            <h3>3. 図解と段階的な構造化</h3>
            <p>各記事に「要点・背景・仕組み・確認ポイント・まとめ」の5段階構成と独自の解説図を添え、専門外の読者でも全体像をつかめるようにしています。</p>
          </div>
        </div>
      </section>

      <section class="section" aria-labelledby="overview-video-heading">
        <div class="section-head">
          <div>
            <h2 id="overview-video-heading">サイト紹介動画</h2>
            <p>AI Caster（要点把握）と Morely（一次資料ベースの深掘り解説）の使い分けを紹介しています。</p>
          </div>
        </div>
        <div class="video-card">
          <video controls muted loop playsinline preload="metadata" poster="/media/morely-overview.jpg">
            <source src="/media/morely-overview.mp4" type="video/mp4">
            お使いのブラウザーは動画の再生に対応していません。
          </video>
          <div class="video-caption"><strong>AI Caster × Morely</strong><span>まずは短く把握し、気になる話題は一次資料から深く理解する。</span></div>
        </div>
      </section>

      <section class="tools-box" aria-labelledby="tools-heading">
        <h2 id="tools-heading">補助コーナー（AI自動要約・実験機能）</h2>
        <p>解説記事のほかに、ニュース見出しを短時間で把握するための補助ツールも公開しています（検索インデックス対象外の実験ページです）。</p>
        <div class="tools-links">
          <a href="/aicaster/">AI Caster 三行要約ニュース</a>
          <a href="/ai-room">AI会議室（会話形式）</a>
          <a href="/blog">運営メモ（Blog）</a>
        </div>
      </section>
    </main>
    <footer>
      <nav aria-label="サイト情報">
        <a href="/morely/">Morely 解説記事</a>
        <a href="/about">運営者情報・編集方針</a>
        <a href="/contact">お問い合わせ</a>
        <a href="/privacy">プライバシーポリシー</a>
        <a href="/disclaimer">免責事項</a>
      </nav>
      <p>© AI Caster × Morely — 一次資料と背景からニュースをわかりやすく解説する個人運営メディアです。</p>
    </footer>
  </div>
</body>
</html>
`;
}

function main() {
  const file = path.join(ROOT, "blog.json");
  const posts = JSON.parse(fs.readFileSync(file, "utf8"));
  const morelyRoot = path.join(ROOT, "morely");
  fs.mkdirSync(morelyRoot, { recursive: true });

  // Sync aicaster/index.html from news.html with clean extensionless URLs (and NO AdSense tag)
  if (fs.existsSync(path.join(ROOT, "news.html"))) {
    let aicaster = fs.readFileSync(path.join(ROOT, "news.html"), "utf8");
    aicaster = aicaster.replace(/href="index\.html"/g, 'href="/aicaster/"');
    for (const [oldHref, newHref] of [
      ["ai-room.html", "/ai-room"],
      ["blog.html", "/blog"],
      ["about.html", "/about"],
      ["contact.html", "/contact"],
      ["privacy.html", "/privacy"],
      ["disclaimer.html", "/disclaimer"],
    ]) {
      aicaster = aicaster.replaceAll(`href="${oldHref}"`, `href="${newHref}"`);
      aicaster = aicaster.replaceAll(`href="/${oldHref}"`, `href="${newHref}"`);
    }
    aicaster = aicaster.replaceAll('href="#/"', 'href="/aicaster/#/"');
    aicaster = aicaster.replaceAll('"ai-room.html"', '"/ai-room"').replaceAll('"blog.html"', '"/blog"');
    aicaster = aicaster.replace('h: "/blog", t: "Morely"', 'h: "/morely/", t: "Morely"');
    aicaster = aicaster.replaceAll('fetch("news.json"', 'fetch("/news.json"').replaceAll('fetch("ai_room.json"', 'fetch("/ai_room.json"');
    const aicasterDir = path.join(ROOT, "aicaster");
    fs.mkdirSync(aicasterDir, { recursive: true });
    fs.writeFileSync(path.join(aicasterDir, "index.html"), aicaster);
  }

  const indexablePosts = posts
    .filter(isIndexable)
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  const keep = new Set(posts.filter((item) => item.morely).map((item) => item.slug));
  for (const entry of fs.readdirSync(morelyRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && !keep.has(entry.name)) {
      fs.rmSync(path.join(morelyRoot, entry.name), { recursive: true, force: true });
    }
  }

  for (const post of posts.filter((item) => item.morely)) {
    fs.writeFileSync(path.join(morelyRoot, post.slug, "index.html"), articleHtml(post, indexablePosts));
  }
  fs.writeFileSync(path.join(morelyRoot, "index.html"), renderMorelyHome(indexablePosts));

  const overviewHtml = renderSiteOverview(indexablePosts);
  fs.writeFileSync(path.join(ROOT, "index.html"), overviewHtml);
  const templateDir = path.join(ROOT, ".github", "templates");
  if (fs.existsSync(templateDir)) {
    fs.writeFileSync(path.join(templateDir, "overview.html"), overviewHtml);
  }

  // Generate clean Cloudflare Pages canonical sitemap (zero .html 308 redirects!)
  const latestDate = indexablePosts[0]?.date || new Date().toISOString().slice(0, 10);
  const sitemapEntries = [
    { loc: `${SITE}/`, lastmod: latestDate },
    { loc: `${SITE}/morely/`, lastmod: latestDate },
    ...indexablePosts.map((post) => ({
      loc: `${SITE}/morely/${encodeURIComponent(post.slug)}/`,
      lastmod: post.updated || post.date || latestDate,
    })),
    { loc: `${SITE}/about`, lastmod: latestDate },
    { loc: `${SITE}/contact`, lastmod: latestDate },
    { loc: `${SITE}/privacy`, lastmod: latestDate },
    { loc: `${SITE}/disclaimer`, lastmod: latestDate },
  ];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries
    .map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`;
  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap);

  console.log(
    `Generated editorial homepage, AICaster (no-ads), Morely homepage, ${indexablePosts.length} indexable articles, and clean sitemap (${sitemapEntries.length} URLs).`
  );
}

main();
