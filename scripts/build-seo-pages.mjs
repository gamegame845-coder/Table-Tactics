import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const siteUrl = "https://tabletactics.kr";

const pages = [
  {
    slug: "gomoku",
    title: "온라인 오목 대국 | Table Tactics",
    description:
      "Table Tactics에서 렌주룰 기반 온라인 오목을 무료로 플레이하세요. 일반전 방 만들기, 관전, 프로필, 시즌 래더를 지원합니다.",
    eyebrow: "온라인 오목",
    heading: "렌주룰 기반 온라인 오목 대국",
    lead:
      "Table Tactics는 브라우저에서 바로 오목을 플레이할 수 있는 온라인 보드게임 플랫폼입니다. 설치 없이 방을 만들고 상대와 대국하며, 랭크 매칭에서는 시즌 래더를 기준으로 경쟁할 수 있습니다.",
    bullets: [
      "15x15 렌주 보드와 흑 금수 규칙 반영",
      "일반전 방 만들기, 입장, 관전 지원",
      "랭크 매칭, 프로필, 전적, 친구와 쪽지 기능 제공",
    ],
    cta: "오목 플레이하기",
    secondary: "체스도 보기",
    secondaryHref: "/chess",
    accent: "#78dbc9",
  },
  {
    slug: "chess",
    title: "온라인 체스 대국 | Table Tactics",
    description:
      "Table Tactics에서 온라인 체스를 무료로 플레이하세요. 일반전, 랭크 매칭, 프로필, 친구, 채팅 기능을 갖춘 웹 체스 대국 플랫폼입니다.",
    eyebrow: "온라인 체스",
    heading: "브라우저에서 바로 플레이하는 온라인 체스",
    lead:
      "Table Tactics는 체스를 오목, 미니 바둑, 19x19 바둑과 함께 즐길 수 있는 웹 대국 서비스입니다. 별도 설치 없이 접속해 일반전 방에 입장하거나 종목별 랭크 매칭을 시작할 수 있습니다.",
    bullets: [
      "표준 체스 진행과 기보, 잡은 기물 표시",
      "플레이어 기준 보드 방향과 온라인 대국 채팅 지원",
      "랭크 티어, 프로필, 전적, 친구 기능 제공",
    ],
    cta: "체스 플레이하기",
    secondary: "미니 바둑도 보기",
    secondaryHref: "/mini-baduk",
    accent: "#d7b46a",
  },
  {
    slug: "mini-baduk",
    title: "미니 바둑 온라인 대국 | Table Tactics",
    description:
      "9x9 미니 바둑을 온라인으로 빠르게 플레이하세요. 짧은 호흡의 바둑 대국, 포획, 패스, 계가 흐름을 지원합니다.",
    eyebrow: "미니 바둑",
    heading: "짧고 집중감 있는 9x9 미니 바둑",
    lead:
      "Table Tactics의 미니 바둑은 긴 정식 바둑보다 빠르게 끝나는 9x9 대국으로 구성되어 있습니다. 온라인 일반전과 랭크 매칭 흐름 안에서 포획, 패스, 계가를 경험할 수 있습니다.",
    bullets: [
      "9x9 보드와 백 5.5집 덤 적용",
      "포획, 자살수 금지, 단순 패 금지, 연속 패스 후 계가",
      "짧은 시간 안에 즐길 수 있는 온라인 바둑 대국",
    ],
    cta: "미니 바둑 플레이하기",
    secondary: "19x19 바둑도 보기",
    secondaryHref: "/baduk",
    accent: "#8fb46f",
  },
  {
    slug: "baduk",
    title: "온라인 바둑 19x19 대국 | Table Tactics",
    description: "19x19 바둑을 온라인으로 플레이하세요. 일반전, 관전, 랭크 매칭, AI 연습과 사석 확인 후 면적 계가를 지원합니다.",
    eyebrow: "온라인 바둑",
    heading: "19x19 바둑 온라인 대국",
    lead: "Table Tactics의 바둑은 미니 바둑과 분리된 19x19 종목입니다. 일반전에서 상대와 대국하거나, 독립된 시즌 래더에서 랭크 매칭을 진행할 수 있습니다.",
    bullets: [
      "19x19 보드, 백 덤 7.5집, 중국식 면적 계가",
      "포획, 자살수 금지, 동일한 판 모양 반복 금지 적용",
      "연속 패스 후 사석 확인, 양측 계가 동의 또는 대국 재개",
      "일반전 관전, 난이도별 AI 연습, 독립된 전적과 시즌 티어",
    ],
    cta: "바둑 플레이하기",
    secondary: "미니 바둑도 보기",
    secondaryHref: "/mini-baduk",
    accent: "#8fb46f",
  },
];

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderPage(page) {
  const canonical = `${siteUrl}/${page.slug}`;
  const links = pages
    .filter((entry) => entry.slug !== page.slug)
    .map((entry) => `<a href="/${entry.slug}">${escapeHtml(entry.eyebrow)}</a>`)
    .join("");

  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="${escapeHtml(page.description)}" />
    <meta name="robots" content="index, follow" />
    <link rel="canonical" href="${canonical}" />
    <link rel="icon" type="image/png" href="/table-tactics-mark.png" />
    <link rel="apple-touch-icon" href="/table-tactics-mark.png" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:title" content="${escapeHtml(page.title)}" />
    <meta property="og:description" content="${escapeHtml(page.description)}" />
    <meta property="og:image" content="${siteUrl}/table-tactics-mark.png" />
    <meta property="og:site_name" content="Table Tactics" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${escapeHtml(page.title)}" />
    <meta name="twitter:description" content="${escapeHtml(page.description)}" />
    <meta name="twitter:image" content="${siteUrl}/table-tactics-mark.png" />
    <title>${escapeHtml(page.title)}</title>
    <style>
      :root {
        color-scheme: dark;
        --accent: ${page.accent};
        --bg: #100d0a;
        --panel: rgba(37, 31, 24, 0.86);
        --line: rgba(244, 239, 228, 0.13);
        --text: #fff4d8;
        --muted: rgba(244, 239, 228, 0.68);
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        color: var(--text);
        background:
          radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 38rem),
          linear-gradient(180deg, #1b1510 0%, var(--bg) 54%, #0b0908 100%);
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      body::before {
        position: fixed;
        inset: 0;
        pointer-events: none;
        content: "";
        background:
          repeating-linear-gradient(90deg, rgba(255, 255, 255, 0.025) 0 1px, transparent 1px 18px),
          repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.018) 0 1px, transparent 1px 18px);
        opacity: 0.6;
      }
      .shell {
        position: relative;
        width: min(1120px, calc(100% - 32px));
        margin: 0 auto;
        padding: 28px 0 48px;
      }
      .nav, .hero, .section, .footer {
        border: 1px solid var(--line);
        border-radius: 8px;
        background: linear-gradient(180deg, rgba(255, 244, 216, 0.045), rgba(0, 0, 0, 0.08)), var(--panel);
        box-shadow: 0 22px 56px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 244, 216, 0.04);
      }
      .nav {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 14px 18px;
      }
      .brand, .nav-links, .actions { display: flex; align-items: center; gap: 12px; }
      .brand { color: inherit; text-decoration: none; font-weight: 950; letter-spacing: 0.01em; }
      .brand img { width: 38px; height: 38px; object-fit: contain; }
      .nav-links a, .actions a {
        color: var(--muted);
        text-decoration: none;
        font-size: 0.9rem;
        font-weight: 800;
      }
      .hero {
        display: grid;
        grid-template-columns: minmax(0, 1.2fr) minmax(260px, 0.8fr);
        gap: 34px;
        margin-top: 18px;
        padding: clamp(28px, 5vw, 56px);
      }
      .eyebrow {
        margin: 0 0 12px;
        color: var(--accent);
        font-size: 0.82rem;
        font-weight: 950;
      }
      h1 {
        margin: 0;
        max-width: 760px;
        font-size: clamp(2.2rem, 6vw, 4.7rem);
        line-height: 0.98;
        letter-spacing: 0;
      }
      .lead {
        max-width: 720px;
        margin: 22px 0 0;
        color: var(--muted);
        font-size: 1.08rem;
        line-height: 1.75;
        font-weight: 700;
      }
      .actions { margin-top: 28px; flex-wrap: wrap; }
      .primary, .secondary {
        display: inline-flex;
        min-height: 46px;
        align-items: center;
        justify-content: center;
        padding: 0 18px;
        border-radius: 8px;
        text-decoration: none;
        font-weight: 950;
      }
      .primary {
        color: #13100c;
        background: linear-gradient(135deg, var(--accent), #fff1b8);
      }
      .secondary {
        color: var(--text);
        border: 1px solid var(--line);
        background: rgba(255, 255, 255, 0.035);
      }
      .feature-board {
        display: grid;
        gap: 10px;
        align-self: stretch;
        min-height: 340px;
        padding: 22px;
        border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent);
        border-radius: 8px;
        background:
          linear-gradient(135deg, rgba(70, 43, 23, 0.48), rgba(16, 12, 9, 0.86)),
          repeating-linear-gradient(90deg, rgba(215, 180, 106, 0.15) 0 1px, transparent 1px 44px),
          repeating-linear-gradient(0deg, rgba(215, 180, 106, 0.13) 0 1px, transparent 1px 44px);
      }
      .piece-row { display: flex; align-items: flex-end; justify-content: center; gap: 18px; margin-top: auto; }
      .piece {
        width: 54px;
        height: 54px;
        border-radius: 999px;
        box-shadow: inset 0 7px 12px rgba(255, 255, 255, 0.16), 0 14px 26px rgba(0, 0, 0, 0.42);
      }
      .piece.black { background: radial-gradient(circle at 35% 25%, #5f5850, #080706 72%); }
      .piece.white { background: radial-gradient(circle at 35% 25%, #fff7df, #c2aa78 72%); }
      .knight {
        align-self: center;
        justify-self: center;
        color: var(--accent);
        font-size: 5rem;
        filter: drop-shadow(0 16px 24px rgba(0, 0, 0, 0.38));
      }
      .section {
        margin-top: 18px;
        padding: 24px;
      }
      .section h2 {
        margin: 0 0 16px;
        font-size: 1.35rem;
      }
      .section ul {
        display: grid;
        gap: 12px;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .section li {
        padding: 14px 16px;
        border: 1px solid var(--line);
        border-radius: 8px;
        color: var(--muted);
        background: rgba(255, 255, 255, 0.025);
        font-weight: 800;
      }
      .footer {
        margin-top: 18px;
        padding: 18px;
        color: rgba(244, 239, 228, 0.58);
        font-size: 0.86rem;
      }
      @media (max-width: 760px) {
        .nav, .hero { grid-template-columns: 1fr; }
        .nav { align-items: flex-start; flex-direction: column; }
        .nav-links { flex-wrap: wrap; }
        .hero { padding: 24px; }
        .feature-board { min-height: 220px; }
      }
    </style>
  </head>
  <body>
    <main class="shell">
      <nav class="nav" aria-label="Table Tactics 검색 페이지">
        <a class="brand" href="/">
          <img src="/table-tactics-mark.png" alt="" />
          <span>Table Tactics</span>
        </a>
        <div class="nav-links">${links}</div>
      </nav>

      <section class="hero">
        <div>
          <p class="eyebrow">${escapeHtml(page.eyebrow)}</p>
          <h1>${escapeHtml(page.heading)}</h1>
          <p class="lead">${escapeHtml(page.lead)}</p>
          <div class="actions">
            <a class="primary" href="/">${escapeHtml(page.cta)}</a>
            <a class="secondary" href="${page.secondaryHref}">${escapeHtml(page.secondary)}</a>
          </div>
        </div>
        <div class="feature-board" aria-hidden="true">
          <div class="knight">♞</div>
          <div class="piece-row">
            <span class="piece black"></span>
            <span class="piece white"></span>
          </div>
        </div>
      </section>

      <section class="section">
        <h2>Table Tactics에서 지원하는 기능</h2>
        <ul>
          ${page.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}
        </ul>
      </section>

      <footer class="footer">
        © 2026 Table Tactics. All rights reserved. Contact Discord @thilde_7.
      </footer>
    </main>
  </body>
</html>
`;
}

await Promise.all(
  pages.map(async (page) => {
    const targetDir = path.join(distDir, page.slug);
    await mkdir(targetDir, { recursive: true });
    await writeFile(path.join(targetDir, "index.html"), renderPage(page), "utf8");
  }),
);

console.log(`Generated ${pages.length} SEO pages.`);
