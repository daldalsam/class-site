// ─────────────────────────────────────────────
//  채점 프로그램(예비 길 ②) — 전북AI 모델을 직접 불러 답안 CSV를 채점합니다.
//  보통은 교사 화면 「AI 채점」(앱 안 채점)을 쓰고, 안 되면 내 컴퓨터에서 켠 사이트(localhost:3000/teacher)의
//  같은 단추를 씁니다(예비 길 ①). 그것도 쓸 수 없을 때 이것으로 채점하고,
//  결과 CSV를 교사 화면 「채점 결과 올리기」로 올립니다.
//  내 컴퓨터에서만 돌고, 키는 .env.local(GitHub에 올라가지 않음)에서 읽습니다.
//  AI에게 주는 지시와 결과 읽는 법은 앱 안 채점과 같은 곳(lib/grading.mjs)을 씁니다.
//
//  쓰는 법(보통 Claude가 실행합니다)
//    node 채점/grade.mjs --check     키가 들어 있고 전북AI에 닿는지 확인(키는 화면에 내지 않음)
//    node 채점/grade.mjs             미리 보기: 남은 크레딧 · 채점할 답 수 · 어림 크레딧 (채점은 하지 않음)
//    node 채점/grade.mjs --yes       채점하기
//  고를 것
//    --file 채점/답안-2027-01-22.csv  답안 파일(없으면 채점 폴더의 가장 새 「답안…csv」, 그것도 없으면 견본-답안.csv)
//    --model haiku                     모델(없으면 .env.local의 JBAI_MODEL, 그것도 없으면 가장 새 Sonnet).
//                                      sonnet · opus · haiku는 그 갈래의 가장 새 것(가장 싼 것은 haiku), 모델 ID(claude-sonnet-5-5 등)는 그대로.
//                                      모델을 정해 두면 결과는 「결과-모델-답안….csv」에 따로
//    --limit 5                         앞에서 5개만 채점
//    --rubric 채점/채점-기준.md         채점 기준 파일
//
//  크레딧을 아끼는 장치
//    - 이미 채점한 답은 다시 보내지 않습니다(같은 답 · 같은 기준 · 같은 지시 · 같은 모델이면 채점 기록을 씀).
//      채점 기준이나 AI에게 주는 지시(buildMessages)를 고치면 다시 채점합니다.
//    - AI에는 채점 기준과 답만 보냅니다. 학생 칸(번호 · 별명)은 보내지 않습니다.
//  결과 CSV: 제출번호 · 학생 · 콘텐츠 · 답 · 점수 · 다른 후보(두 점수 사이에서 갈렸을 때) · 피드백 · 모델
// ─────────────────────────────────────────────
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, appendFileSync } from "node:fs";
import { dirname, join, resolve, basename, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import {
  JBAI_BASE_URL,
  MAX_OUTPUT_TOKENS,
  priceOf,
  pickModel,
  buildMessages,
  findNumber,
  round,
  callJbai,
  getCredits as fetchCredits,
  gradeOne as gradeWithJbai,
} from "../lib/grading.mjs";

const HERE = dirname(fileURLToPath(import.meta.url)); // 채점 폴더
const ROOT = resolve(HERE, ".."); // 사이트 폴더
// 전북AI 「연결 정보」의 Base URL(JBAI_BASE_URL은 강사가 프로그램을 시험할 때만 씀)
const BASE_URL = (process.env.JBAI_BASE_URL || JBAI_BASE_URL).replace(/\/+$/, "");
const CONCURRENCY = 3; // 한꺼번에 부르는 수(전북AI 한도: 60초에 300건)
const CACHE_FILE = join(HERE, ".채점-기록.json");
const CREDIT_LOG = join(HERE, "크레딧-기록.csv");

// ── 도우미 ──────────────────────────────────

function fail(message) {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
}

const USAGE = `쓰는 법
  node 채점/grade.mjs --check     키가 들어 있고 전북AI에 닿는지 확인
  node 채점/grade.mjs             미리 보기(채점은 하지 않음)
  node 채점/grade.mjs --yes       채점하기
고를 것
  --file 채점/답안-….csv  답안 파일     --model haiku(또는 모델 ID)     --limit 5(앞에서 5개만)     --rubric 채점/채점-기준.md`;

function parseArgs(argv) {
  const args = { yes: false, check: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      console.log(`\n${USAGE}\n`);
      process.exit(0);
    } else if (a === "--yes" || a === "-y") args.yes = true;
    else if (a === "--check") args.check = true;
    else if (["--file", "--model", "--limit", "--rubric"].includes(a)) {
      const value = argv[++i];
      if (value == null || value.startsWith("--") || !value.trim()) fail(`${a} 뒤에 값을 적어요. 예) ${a} ${{ "--file": "채점/답안-2027-01-22.csv", "--model": "haiku", "--limit": "5", "--rubric": "채점/채점-기준.md" }[a]}`);
      args[a.slice(2)] = value.trim();
    } else fail(`모르는 옵션이에요: ${a}\n\n${USAGE}`);
  }
  if (args.limit != null && !/^[1-9]\d*$/.test(args.limit)) fail("--limit는 1 이상의 숫자로 적어요. 예) --limit 5");
  return args;
}

// .env.local을 읽습니다(메모장이 붙인 BOM · 윈도우 줄바꿈도 괜찮음).
function loadEnv() {
  const file = join(ROOT, ".env.local");
  if (!existsSync(file)) return null;
  const env = {};
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    let value = line.slice(i + 1).trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1).trim();
    env[line.slice(0, i).trim()] = value;
  }
  return env;
}

function resolvePath(p) {
  return isAbsolute(p) ? p : resolve(ROOT, p);
}

// 엑셀이 저장하며 한글 인코딩을 바꿨을 수도 있어 둘 다 시도합니다.
function readText(file) {
  const buf = readFileSync(file);
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("�")) {
    try {
      text = new TextDecoder("euc-kr").decode(buf);
    } catch {
      // 그대로 씁니다.
    }
  }
  return text.replace(/^\uFEFF/, "");
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

function csvCell(value) {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function toCsv(rows) {
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// 답안 CSV를 읽습니다. 교사 화면의 CSV(제출번호 · 학생 · 콘텐츠 · 답)와
// Supabase 표 편집기에서 내려받은 CSV(id · student · content · answer) 모두 됩니다.
function readAnswers(file) {
  const rows = parseCsv(readText(file));
  if (rows.length < 2) fail(`답안 파일에 답이 없어요: ${file}`);
  const header = rows[0].map((h) => h.trim());
  const col = (...names) => header.findIndex((h) => names.includes(h));
  const idx = {
    id: col("제출번호", "id"),
    student: col("학생", "student"),
    content: col("콘텐츠", "content"),
    answer: col("답", "answer"),
  };
  if (idx.answer < 0) fail("답안 파일에 「답」(또는 answer) 칸이 없어요.");
  const unexcel = (v) => (v || "").replace(/^'(?=[=+\-@])/, "");
  return rows.slice(1).map((r, n) => ({
    id: idx.id >= 0 ? r[idx.id] : String(n + 1),
    student: idx.student >= 0 ? unexcel(r[idx.student]) : "",
    content: idx.content >= 0 ? unexcel(r[idx.content]) : "",
    answer: unexcel(r[idx.answer]).trim(),
  }));
}

function pickAnswerFile(arg) {
  if (arg) {
    const p = resolvePath(arg);
    if (!existsSync(p)) fail(`답안 파일이 없어요: ${arg}`);
    return p;
  }
  const mine = readdirSync(HERE)
    .filter((f) => f.startsWith("답안") && f.toLowerCase().endsWith(".csv"))
    .map((f) => join(HERE, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  return mine[0] || join(HERE, "견본-답안.csv");
}

function readRubric(arg) {
  const file = resolvePath(arg || "채점/채점-기준.md");
  if (!existsSync(file)) fail(`채점 기준 파일이 없어요: ${file}`);
  const text = readText(file).trim();
  const max = text.match(/만점\s*[:：]\s*(\d+)/);
  if (!max) fail("채점 기준에 「만점: 숫자」 줄이 없어요. 예) 만점: 3");
  const content = text.match(/^\s*[-*]?\s*콘텐츠\s*[:：]\s*(.+?)\s*$/m);
  return { file, text, maxScore: Number(max[1]), content: content ? content[1] : "" };
}

// AI에게 보내는 글 전체(지시 · 채점 기준 · 답)와 모델로 열쇠를 만듭니다.
function cacheKey(model, rubric, answer) {
  const messages = JSON.stringify(buildMessages(rubric, answer));
  return createHash("sha256").update(`${model}\n${messages}`).digest("hex").slice(0, 32);
}

function loadCache() {
  try {
    return JSON.parse(readFileSync(CACHE_FILE, "utf8"));
  } catch {
    return {};
  }
}

let KEY = "";

function api(method, path, body) {
  return callJbai({ baseUrl: BASE_URL, key: KEY, method, path, body });
}

function getCredits() {
  return fetchCredits({ baseUrl: BASE_URL, key: KEY, where: "cli" });
}

// ── 시작 ────────────────────────────────────

const args = parseArgs(process.argv.slice(2));
const env = loadEnv();
KEY = (env?.JBAI_API_KEY || "").trim();
const modelSetting = (args.model || env?.JBAI_MODEL || "").trim(); // 비우면 가장 새 Sonnet
let model = "";
let modelHow = "";
async function chooseModel() {
  const pick = await pickModel({ baseUrl: BASE_URL, key: KEY, setting: modelSetting });
  model = pick.model;
  modelHow = pick.how;
}

function requireKey() {
  if (!env) fail(".env.local 파일이 없어요. Claude에게 「키 넣을 파일을 메모장으로 열어 줘」라고 해요.");
  if (!KEY) fail(".env.local의 JBAI_API_KEY= 뒤가 비어 있어요. 메모장에서 = 바로 뒤에 키를 붙여 넣고 저장해요.");
  if (/\s/.test(KEY)) fail("키 중간에 빈칸이나 줄바꿈이 들어 있어요. 메모장에서 키를 한 줄로 다시 붙여 넣어요.");
}

if (args.check) {
  requireKey();
  console.log(`키가 들어 있어요(${KEY.length}글자). 전북AI에 닿는지 보는 중…`);
  const c = await getCredits();
  if (c.status !== 200) fail(c.note || `전북AI가 ${c.status}로 답했어요.`); // 200이 아니면(404 · 429 · 500 등) 닿았다고 하지 않음
  await chooseModel();
  console.log(`✓ 전북AI에 닿았어요. 남은 크레딧: ${c.value ?? "(읽지 못함)"} ${c.note}`);
  console.log(`  모델: ${model} (${modelHow})`);
  process.exit(0);
}

const rubric = readRubric(args.rubric);
const answerFile = pickAnswerFile(args.file);
let answers = readAnswers(answerFile).filter((a) => a.answer);
if (rubric.content) answers = answers.filter((a) => !a.content || a.content === rubric.content);
if (answers.length === 0) fail(`채점할 답이 없어요(콘텐츠 「${rubric.content}」의 답이 있는지 확인해요).`);

await chooseModel(); // 키가 없으면 목록을 받지 못해 고정 값(claude-sonnet-5-5 등)으로 어림만 합니다
const cache = loadCache();
const pending = answers.filter((a) => !cache[cacheKey(model, rubric, a.answer)]);
const limit = args.limit ? parseInt(args.limit, 10) : pending.length;
const todo = pending.slice(0, limit);
// 모델을 정해 두고(--model · JBAI_MODEL) 채점하면 결과 파일 이름에 모델을 붙입니다(기본 결과를 덮어쓰지 않게).
const outFile = join(HERE, modelSetting ? `결과-${model}-${basename(answerFile)}` : `결과-${basename(answerFile)}`);

console.log("");
console.log(`답안 파일 : ${basename(answerFile)}`);
console.log(`채점 기준 : ${basename(rubric.file)} (만점 ${rubric.maxScore}${rubric.content ? `, 콘텐츠 「${rubric.content}」` : ""})`);
console.log(`모델      : ${model} (${modelHow})`);
console.log(`답        : 모두 ${answers.length}개 · 이미 채점 ${answers.length - pending.length}개(건너뜀) · 이번에 ${todo.length}개`);

// 우리 셈 어림: 한국어는 대략 한 글자에 한 토큰으로 넉넉히 셉니다.
const price = priceOf(model); // 단가표에 없는 새 모델은 같은 갈래의 단가로
const inChars = todo.reduce((s, a) => s + buildMessages(rubric, a.answer).reduce((t, m) => t + m.content.length, 0), 0);
const roughCredits = price ? round((inChars / 1000) * price[0] + ((todo.length * 150) / 1000) * price[1]) : null;

function writeResults() {
  const out = [["제출번호", "학생", "콘텐츠", "답", "점수", "다른 후보", "피드백", "모델"]];
  for (const a of answers) {
    const hit = cache[cacheKey(model, rubric, a.answer)];
    out.push([a.id, a.student, a.content, a.answer, hit ? hit.score : "", hit?.alt ?? "", hit ? hit.feedback : "", hit ? model : ""]);
  }
  writeFileSync(outFile, toCsv(out));
}

if (todo.length === 0) {
  writeResults();
  console.log(`\n✓ 모두 채점돼 있어요. 결과: 채점/${basename(outFile)}\n`);
  process.exit(0);
}

let before = { value: null, note: "" };
let estimate = null;
if (env && KEY) {
  before = await getCredits();
  const e = await api("POST", "/estimate/", { model, messages: buildMessages(rubric, todo[0].answer), max_tokens: MAX_OUTPUT_TOKENS });
  const one = e.ok ? findNumber(e.data, [/estimat/i, /credit|cost/i, /total/i]) : null;
  if (one != null) estimate = round(one * todo.length);
}
console.log(`남은 크레딧 : ${before.value ?? "(읽지 못함)"}${before.note ? ` — ${before.note}` : ""}`);
console.log(`이번 어림  : 견적 API ${estimate ?? "(읽지 못함)"} · 우리 셈 ${roughCredits ?? "(단가표에 없는 모델)"} 크레딧`);

if (!args.yes) {
  console.log("\n아직 채점하지 않았어요. 채점하려면 --yes를 붙여 다시 실행해요.\n");
  process.exit(0);
}

requireKey();
if ([0, 401, 402, 403].includes(before.status)) fail(before.note); // 키 · 크레딧 · 막힘 · 인터넷 문제면 부르기 전에 멈춤
console.log("\n채점을 시작해요…");

let done = 0;
let failed = 0;
let tokensIn = 0;
let tokensOut = 0;
let charged = null; // 전북AI가 알려 준 차감 크레딧의 합(billing.deducted_credit — 오는 계정만)

async function gradeOne(a) {
  const r = await gradeWithJbai({ baseUrl: BASE_URL, key: KEY, model, rubric, answer: a.answer, where: "cli" });
  if (r.error) {
    if ([0, 401, 402, 403].includes(r.status)) fail(r.error); // 키 · 크레딧 · 막힘 · 인터넷 문제면 멈춤(402 크레딧 · 403 막힘은 다음 답도 같음)
    return { error: r.error };
  }
  tokensIn += r.usage?.in || 0;
  tokensOut += r.usage?.out || 0;
  if (typeof r.usage?.credit === "number") charged = (charged || 0) + r.usage.credit;
  return r;
}

const queue = [...todo];
async function worker() {
  while (queue.length) {
    const a = queue.shift();
    const result = await gradeOne(a);
    if (result.error) {
      failed++;
      console.log(`  제출번호 ${a.id} → ✗ ${result.error}`);
      continue;
    }
    cache[cacheKey(model, rubric, a.answer)] = { score: result.score, alt: result.alt, feedback: result.feedback, model, at: new Date().toISOString() };
    writeFileSync(CACHE_FILE, JSON.stringify(cache));
    done++;
    console.log(`  [${done + failed}/${todo.length}] 제출번호 ${a.id} → ${result.score}점${result.alt != null ? ` (다른 후보 ${result.alt}점)` : ""}`);
  }
}
await Promise.all(Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker));

writeResults();
const after = await getCredits();
const used = before.value != null && after.value != null ? round(before.value - after.value) : null;
const roughUsed = price ? round((tokensIn / 1000) * price[0] + (tokensOut / 1000) * price[1]) : null;

if (!existsSync(CREDIT_LOG)) {
  writeFileSync(CREDIT_LOG, toCsv([["때", "모델", "채점한 답", "쓰기 전 잔액", "쓴 뒤 잔액", "쓴 크레딧(잔액 차이)", "입력 토큰", "출력 토큰", "우리 셈 크레딧"]]));
}
appendFileSync(
  CREDIT_LOG,
  [new Date().toLocaleString("sv-SE", { timeZone: "Asia/Seoul" }), model, done, before.value ?? "", after.value ?? "", used ?? "", tokensIn, tokensOut, roughUsed ?? ""]
    .map(csvCell)
    .join(",") + "\r\n"
);

console.log("");
console.log(`✓ 채점 ${done}개${failed ? ` · 못 한 것 ${failed}개(다시 실행하면 그것만 다시 해요)` : ""}`);
console.log(`결과      : 채점/${basename(outFile)} (엑셀로 열 수 있어요)`);
console.log(`쓴 크레딧 : ${charged != null ? `전북AI 차감 ${round(charged)} · ` : ""}잔액 차이 ${used ?? "(읽지 못함)"} · 토큰 입력 ${tokensIn} / 출력 ${tokensOut} · 우리 셈 ${roughUsed ?? "-"}`);
const perAnswer = charged ?? used;
if (done > 0 && perAnswer != null) console.log(`답 한 개에 약 ${round(perAnswer / done)} 크레딧`);
console.log("");
