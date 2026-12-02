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
  const cards = [
    ["text-counter", "文字数カウント", "文章", "文字数・行数・段落数・原稿用紙の目安を確認。"],
    ["json-formatter", "JSON整形・検証", "開発", "JSONの構文を確認して読みやすく整形。"],
    ["url-encoder", "URLエンコード・デコード", "開発", "日本語や記号をURL向けに変換・復元。"],
    ["base64", "Base64変換", "開発", "日本語に対応したUTF-8のBase64変換。"],
    ["password-generator", "パスワード生成", "セキュリティ", "端末の暗号学的乱数から安全な文字列を生成。"],
  ].map(([slug, name, category, description]) => `<article class="tool-card"><span class="tool-icon" aria-hidden="true">${slug === "text-counter" ? "文" : slug === "json-formatter" ? "{ }" : slug === "url-encoder" ? "↗" : slug === "base64" ? "64" : "＊"}</span><div><span class="badge">${category}</span><h3><a href="/tools/${slug}/">${name}</a></h3><p>${description}</p><a href="/tools/${slug}/">ツールを使う →</a></div></article>`).join("\n          ");
  const articles = indexablePosts.slice(0, 3).map(post => `<article class="article-card"><div class="article-meta">${esc(post.category)} ・ ${esc(post.date)} ・ 出典${post.sources.length}件</div><h3><a href="/morely/${encodeURIComponent(post.slug)}/">${esc(post.title)}</a></h3><p>${esc(post.excerpt)}</p><a href="/morely/${encodeURIComponent(post.slug)}/">記事を読む →</a></article>`).join("\n          ");
  const jsonLd = `<script type="application/ld+json">${JSON.stringify({"@context":"https://schema.org","@type":"WebSite",name:"ToolSpot",url:`${SITE}/`,description:"無料で使えるシンプルなオンラインツール集。入力内容はブラウザー内で処理します。",publisher:{"@type":"Organization",name:"ToolSpot"}}).replace(/</g,"\\u003c")}</script>`;
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#f5f8fa"><title>ToolSpot｜無料で使えるシンプルなオンラインツール</title><meta name="description" content="文字数カウント、JSON整形、URL・Base64変換、パスワード生成。登録不要、ブラウザーですぐ使える無料ツール集 ToolSpot。"><link rel="canonical" href="${SITE}/"><meta property="og:type" content="website"><meta property="og:title" content="ToolSpot｜無料オンラインツール"><meta property="og:description" content="毎日の作業に、ちょうどいい道具。無料・登録不要のシンプルなオンラインツール集。"><link rel="icon" type="image/svg+xml" href="/tools/favicon.svg"><link rel="stylesheet" href="/tools/toolspot.css"><script defer src="/site-nav.js"></script>${ADSENSE_SCRIPT}${jsonLd}</head>
<body><div class="wrap"><header class="head"><a class="wordmark" href="/">ToolSpot</a><span>毎日の作業に、ちょうどいい道具。</span></header><main><section class="intro"><div class="eyebrow">FREE · SIMPLE · PRIVATE</div><h1>毎日の作業に、<br>ちょうどいい道具。</h1><p>ToolSpotは、文章やデータの小さな作業を手早く済ませる無料ツール集です。登録不要。入力内容はブラウザー内で処理します。</p><a class="primary-link" href="/tools/">すべてのツールを見る →</a></section><section class="cards"><div class="section-head"><div><h2>ツールから選ぶ</h2><p>目的のツールを選んで、すぐに使い始められます。</p></div><a href="/tools/">ツール一覧 →</a></div><div class="tool-grid">${cards}</div></section><section class="guide"><h2>安心して使うために</h2><p>文字数の数え方や変換の仕様、使い方と注意点をそれぞれのページに記載しています。テキストの処理はお使いのブラウザーで行い、入力内容を当サイトのサーバーへ送信しません。共有端末や機密情報の取り扱いにはご注意ください。</p><h2>ToolSpotについて</h2><p>見やすさと使いやすさを優先し、必要な操作をわかりやすい日本語で案内しています。キーボード操作、画面幅、文字の読みやすさに配慮したページづくりを目指します。</p><p><a href="https://design.digital.go.jp/dads/" target="_blank" rel="noopener noreferrer">デジタル庁デザインシステム</a>の考え方を参考に、色のコントラスト、文字、フォーカス表示、操作領域を設計しています。</p></section><section class="articles"><div class="section-head"><div><h2>解説記事</h2><p>一次資料をもとに、AI・テクノロジーや社会の話題を解説しています。</p></div><a href="/morely/">記事一覧 →</a></div><div class="article-grid">${articles}</div></section></main><footer><nav aria-label="サイト情報"><a href="/tools/">ツール一覧</a><a href="/morely/">解説記事</a><a href="/about">運営者・編集方針</a><a href="/contact">お問い合わせ</a><a href="/privacy">プライバシーポリシー</a><a href="/disclaimer">免責事項</a></nav><small>© ToolSpot</small></footer></div></body></html>`;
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
  require("./tools/build-toolspot.js");
  const templateDir = path.join(ROOT, ".github", "templates");
  if (fs.existsSync(templateDir)) {
    fs.writeFileSync(path.join(templateDir, "overview.html"), overviewHtml);
  }

  // Generate clean Cloudflare Pages canonical sitemap (zero .html 308 redirects!)
  const latestDate = indexablePosts[0]?.date || new Date().toISOString().slice(0, 10);
  const sitemapEntries = [
    { loc: `${SITE}/`, lastmod: latestDate },
    { loc: `${SITE}/tools/`, lastmod: latestDate },
    ...["text-counter", "json-formatter", "url-encoder", "base64", "password-generator"].map((slug) => ({
      loc: `${SITE}/tools/${slug}/`, lastmod: latestDate,
    })),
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
    `Generated ToolSpot homepage and tools, AICaster (no-ads), Morely homepage, ${indexablePosts.length} indexable articles, and clean sitemap (${sitemapEntries.length} URLs).`
  );
}

main();
