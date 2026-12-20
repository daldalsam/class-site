// 견본 SQL을 클립보드에 담고, 내 Supabase 프로젝트의 SQL Editor 주소를 알려 줍니다.
// Claude가 「견본 SQL ④ 반영해」를 받으면 이것을 돌립니다. Supabase에는 잇지 않습니다 — 붙여 넣고 Run은 선생님이 합니다.
//
// 쓰는 법
//   node sql/클립보드에-담기.mjs 4               ← 번호로(sql/4-….sql)
//   node sql/클립보드에-담기.mjs 견본-시험-답     ← 파일 이름의 일부로
//   node sql/클립보드에-담기.mjs 세어 --덩이 2   ← 덩이로 나눈 파일에서 덩이 하나만(「-- 덩이 2 · …」 줄부터 다음 덩이 앞까지)
//   node sql/클립보드에-담기.mjs -               ← 표준 입력으로 받은 SQL
//   끝에 --open을 붙이면 SQL Editor를 브라우저로 엽니다.
// 덩이가 둘 이상인 파일(세어 보고 지우기)은 통째로 담지 않습니다 — 세어 보기 전에 지우기까지 한꺼번에 돌지 않게.
//
// 설치할 것은 없습니다(Node에 든 것만 씀). 한글이 깨지지 않게 맥은 pbcopy(UTF-8), 윈도우는 PowerShell로 담습니다.

import { readFileSync, readdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
function fail(message) {
  console.error("✗ " + message);
  process.exit(1);
}

const args = process.argv.slice(2).map((a) => a.normalize("NFC"));
let wantOpen = false;
let chunkNo = null;
const rest = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--open") wantOpen = true;
  else if (args[i] === "--덩이") chunkNo = args[++i] ?? "";
  else rest.push(args[i]);
}
const pick = rest[0];
if (chunkNo !== null && !/^\d+$/.test(chunkNo)) fail("--덩이 뒤에 덩이 번호를 적어 주세요. 예) --덩이 1");

// 1. 담을 SQL 고르기
if (!pick) fail("어느 SQL인지 적어 주세요. 예) node sql/클립보드에-담기.mjs 4");

let name;
let sql;
if (pick === "-") {
  name = "받은 SQL";
  sql = readFileSync(0, "utf8");
} else {
  const want = pick.normalize("NFC");
  const files = readdirSync(here).filter((f) => f.endsWith(".sql"));
  const hits = /^\d+$/.test(want)
    ? files.filter((f) => f.normalize("NFC").startsWith(want + "-"))
    : files.filter((f) => f.normalize("NFC").includes(want));
  if (hits.length !== 1) {
    const list = files.map((f) => "  " + f.normalize("NFC")).join("\n");
    fail(`「${want}」에 맞는 파일이 ${hits.length ? "여럿이에" : "없어"}요. sql/에 있는 파일:\n${list}`);
  }
  name = hits[0].normalize("NFC");
  sql = readFileSync(join(here, hits[0]), "utf8");
}
sql = sql.replace(/^\uFEFF/, "").normalize("NFC");
if (!sql.trim()) fail("담을 SQL이 비어 있어요.");

// 덩이 찾기: 「-- 덩이 N · …」 줄부터 다음 덩이 · 구역 머리(-- ───) · 주석 칸의 처음과 끝 앞까지
function findChunks(text) {
  const lines = text.split("\n");
  const found = [];
  let cur = null;
  let inComment = false;
  const close = (end) => {
    if (cur) found.push({ ...cur, text: lines.slice(cur.start, end).join("\n").replace(/\s+$/, "") + "\n" });
    cur = null;
  };
  lines.forEach((line, i) => {
    const head = line.match(/^-- 덩이 (\d+) ·/);
    if (head || /^--\s*─/.test(line) || /^─/.test(line) || /^\/\*/.test(line) || /\*\/\s*$/.test(line)) close(i);
    if (/^\/\*/.test(line)) inComment = true;
    if (head) cur = { no: head[1], start: i, inComment };
    if (/\*\/\s*$/.test(line)) inComment = false;
  });
  close(lines.length);
  return found;
}

const chunks = findChunks(sql);
if (chunkNo !== null) {
  const hit = chunks.find((c) => c.no === String(Number(chunkNo)));
  if (!hit) {
    fail(chunks.length
      ? `덩이 ${chunkNo}이 없어요. 이 파일의 덩이: ${chunks.map((c) => c.no).join(", ")}`
      : "이 SQL에는 「-- 덩이 N」으로 나눈 덩이가 없어요. --덩이 없이 담아 주세요.");
  }
  name += ` 덩이 ${hit.no}`;
  sql = hit.text;
} else if (chunks.filter((c) => !c.inComment).length >= 2) {
  fail(`${name}은 덩이로 나눠 실행하는 SQL이라 통째로 담지 않아요. 덩이 하나씩 담아요. 예) node sql/클립보드에-담기.mjs ${pick} --덩이 1`);
}

// 2. 클립보드에 담기
function copy(text) {
  if (process.platform === "darwin") {
    const env = { ...process.env, LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" };
    const r = spawnSync("pbcopy", [], { input: text, env });
    if (r.error || r.status !== 0) return false;
    const back = spawnSync("pbpaste", [], { env, encoding: "utf8" });
    return !back.error && back.stdout === text;
  }
  if (process.platform === "win32") {
    // 글을 임시 파일(UTF-8)에 두고 PowerShell이 UTF-8로 읽어 담습니다(파이프로 넘기면 한글이 깨질 수 있음).
    const tmp = join(tmpdir(), `class-site-sql-${process.pid}.sql`);
    writeFileSync(tmp, text, "utf8");
    try {
      const r = spawnSync(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command",
          "Set-Clipboard -Value ([IO.File]::ReadAllText($env:CLASS_SITE_SQL, [Text.Encoding]::UTF8))"],
        { env: { ...process.env, CLASS_SITE_SQL: tmp } },
      );
      return !r.error && r.status === 0;
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  for (const [cmd, a] of [["wl-copy", []], ["xclip", ["-selection", "clipboard"]], ["xsel", ["--clipboard", "--input"]]]) {
    const r = spawnSync(cmd, a, { input: text });
    if (!r.error && r.status === 0) return true;
  }
  return false;
}

if (!copy(sql)) {
  fail(pick === "-"
    ? "클립보드에 담지 못했어요. 받은 SQL을 직접 복사해 SQL Editor에 붙여 넣어 주세요."
    : `클립보드에 담지 못했어요. sql/${name} 파일을 열어 전체를 복사해 SQL Editor에 붙여 넣어 주세요.`);
}

// 3. SQL Editor 주소 — site.config.js의 Supabase 주소에서 프로젝트 번호를 읽습니다. 비어 있으면 마지막에 연 프로젝트로 갑니다(_).
let ref = "_";
const configPath = join(here, "..", "site.config.js");
if (existsSync(configPath)) {
  const m = readFileSync(configPath, "utf8").match(/supabaseUrl:\s*["'`]https:\/\/([a-z0-9]+)\.supabase\.co/);
  if (m) ref = m[1];
}
const editorUrl = `https://supabase.com/dashboard/project/${ref}/sql/new`;

if (wantOpen) {
  const opener =
    process.platform === "darwin" ? ["open", [editorUrl]]
    : process.platform === "win32" ? ["explorer.exe", [editorUrl]]
    : ["xdg-open", [editorUrl]];
  spawnSync(opener[0], opener[1], { stdio: "ignore" });
}

// 4. 알림
const lines = sql.replace(/\n$/, "").split("\n").length;
console.log(`✓ 클립보드에 담았어요: ${name} (${lines}줄)`);
console.log(`  SQL Editor: ${editorUrl}${wantOpen ? " (브라우저로 열었어요)" : ""}`);
console.log("  붙여 넣기(Ctrl+V · 맥은 ⌘V) → Run → 결과를 Claude에게 알려 주세요.");
if (sql.includes("여기에-내-AIDEN-메일")) {
  console.log("  ⚠ Run 전에 「여기에-내-AIDEN-메일」을 내 AIDEN 메일로 바꿔 주세요(SQL Editor 안에서 직접).");
}
const expected = chunkNo !== null && sql.match(/expected int := (\d+);\s*-- ← (덩이 \d+)에서 본 개수/);
if (expected) {
  console.log(`  ⚠ Run 전에 「expected int := ${expected[1]}」의 숫자를 ${expected[2]}에서 본 개수로 바꿔 주세요(SQL Editor 안에서 직접).`);
}
