/**
 * A minimal ANSI screen model for Ink output.
 *
 * Ink renders incrementally: each flush carries cursor moves and line erases,
 * not a full frame. `driveTui`'s frame text is therefore only the last chunk.
 * This model replays those chunks onto a fixed grid so a test can assert what a
 * person actually sees.
 */
export type Screen = {
  readonly columns: number;
  readonly rows: number;
  write(chunk: string): void;
  lines(): string[];
  cell(row: number, column: number): string;
  text(): string;
};

export function createScreen(columns = 80, rows = 24): Screen {
  let cells: string[][] = empty(columns, rows);
  let row = 0;
  let col = 0;
  let pending = "";

  const scroll = (): void => {
    cells.shift();
    cells.push(blankRow(columns));
    row = rows - 1;
  };

  const put = (text: string, width: number): void => {
    if (col + width > columns) {
      col = 0;
      row += 1;
      if (row >= rows) scroll();
    }
    const line = cells[row];
    if (line === undefined) return;
    line[col] = text;
    if (width === 2) line[col + 1] = "";
    col += width;
  };

  const write = (chunk: string): void => {
    const input = pending + chunk;
    pending = "";
    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      if (ch === undefined) continue;
      if (ch === "\u001b") {
        const rest = input.slice(i);
        const osc = /^\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/.exec(rest);
        if (osc !== null) {
          i += osc[0].length - 1;
          continue;
        }
        const csi = /^\u001b\[([0-9;?]*)([A-Za-z])/.exec(rest);
        if (csi !== null) {
          i += csi[0].length - 1;
          const params = csi[1] ?? "";
          const final = csi[2] ?? "";
          const n = Number.parseInt(params.replace(/\?/g, ""), 10);
          const count = Number.isFinite(n) && n > 0 ? n : 1;
          switch (final) {
            case "A":
              row = Math.max(0, row - count);
              break;
            case "B":
              row = Math.min(rows - 1, row + count);
              break;
            case "C":
              col = Math.min(columns - 1, col + count);
              break;
            case "D":
              col = Math.max(0, col - count);
              break;
            case "G":
              col = Math.min(columns - 1, Math.max(0, count - 1));
              break;
            case "H": {
              const [rawRow, rawCol] = params.split(";");
              const r = Number.parseInt(rawRow ?? "", 10);
              const c = Number.parseInt(rawCol ?? "", 10);
              const targetRow = Number.isFinite(r) && r > 0 ? r : 1;
              const targetCol = Number.isFinite(c) && c > 0 ? c : 1;
              row = Math.min(rows - 1, targetRow - 1);
              col = Math.min(columns - 1, targetCol - 1);
              break;
            }
            case "J": {
              if (params === "0" || params === "") {
                const current = cells[row];
                if (current === undefined) break;
                for (let c = col; c < columns; c += 1) current[c] = " ";
                for (let r = row + 1; r < rows; r += 1) {
                  cells[r] = blankRow(columns);
                }
              } else if (params === "1") {
                for (let r = 0; r < row; r += 1) cells[r] = blankRow(columns);
                const current = cells[row];
                if (current === undefined) break;
                for (let c = 0; c <= col; c += 1) current[c] = " ";
              } else if (params === "2") {
                cells = empty(columns, rows);
                row = 0;
                col = 0;
              }
              break;
            }
            case "K": {
              const from = params === "1" || params === "2" ? 0 : col;
              const to = params === "1" ? Math.min(columns, col + 1) : columns;
              const current = cells[row];
              if (current === undefined) break;
              for (let c = from; c < to; c += 1) current[c] = " ";
              break;
            }
            default:
              break;
          }
          continue;
        }
        if (/^\u001b(?:\[[0-9;?]*|\][^\u0007\u001b]*)?$/.test(rest)) {
          pending = rest;
          break;
        }
        i += 1;
        continue;
      }
      if (ch === "\r") {
        col = 0;
        continue;
      }
      if (ch === "\n") {
        row += 1;
        col = 0;
        if (row >= rows) scroll();
        continue;
      }
      if (ch === "\b") {
        col = Math.max(0, col - 1);
        continue;
      }
      if (ch === "\u0007") continue;
      const code = ch.codePointAt(0) ?? 0;
      if (code >= 0xd800 && code <= 0xdbff && i === input.length - 1) {
        pending = ch;
        break;
      }
      const width = cellWidth(code);
      put(code > 0xffff ? String.fromCodePoint(code) : ch, width);
      if (code > 0xffff) i += 1;
    }
  };

  const lines = (): string[] => {
    const out = cells.map((line) => line.join("").replace(/\s+$/, ""));
    while (out.length > 0 && out.at(-1) === "") out.pop();
    return out;
  };

  return {
    columns,
    rows,
    write,
    lines,
    cell: (row, column) => cells[row]?.[column] ?? " ",
    text: () => lines().join("\n"),
  };
}

function cellWidth(code: number): number {
  if (
    (code >= 0x1100 && code <= 0x115f) ||
    (code >= 0x2e80 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  ) {
    return 2;
  }
  return 1;
}

function blankRow(columns: number): string[] {
  return Array.from({ length: columns }, () => " ");
}

function empty(columns: number, rows: number): string[][] {
  return Array.from({ length: rows }, () => blankRow(columns));
}
