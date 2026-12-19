// CSV 만들기 · 내려받기 — 엑셀에서 한글이 깨지지 않게 UTF-8 BOM을 붙여 저장합니다.

// 칸 하나를 CSV 꼴로 바꿉니다.
function csvCell(value) {
  let s = value == null ? "" : String(value);
  // = + - @ 로 시작하면 엑셀이 수식으로 읽으므로 앞에 ' 를 붙입니다.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

// 머리줄(header)과 줄들(rows)로 CSV 글을 만듭니다.
export function toCsv(header, rows) {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// 브라우저에서 CSV 파일로 내려받습니다.
export function downloadCsv(filename, csvText) {
  const blob = new Blob(["\uFEFF" + csvText], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 시각을 한국 시간 「2027-01-22 10:31」 꼴로 바꿉니다.
export function formatKst(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
}

// 파일 이름에 쓸 수 없는 글자를 뺍니다.
export function safeFileName(s) {
  return String(s).replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

// CSV 글을 줄(칸 목록)들로 읽습니다. 따옴표 안의 쉼표 · 줄바꿈도 됩니다.
export function parseCsv(text) {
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

// 고른 CSV 파일을 읽습니다. 엑셀이 저장하며 한글 인코딩을 바꿨을 수도 있어 둘 다 시도합니다.
export async function readCsvFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder("utf-8").decode(buf);
  if (text.includes("�")) {
    try {
      text = new TextDecoder("euc-kr").decode(buf);
    } catch {
      // 그대로 씁니다.
    }
  }
  return parseCsv(text.replace(/^\uFEFF/, ""));
}
