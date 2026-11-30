import type { sheets_v4 } from "googleapis";

type Cell = string | number | boolean;

/** Snapshot adapter for the existing synchronous Apps Script business rules.
 * Changes become one atomic Sheets batch; reads never migrate the live sheet.
 */
export class ScheduleSheet {
  readonly requests: sheets_v4.Schema$Request[] = [];
  readonly id: number;
  readonly rows: Cell[][];
  readonly notes: string[][];
  constructor(id: number, rows: Cell[][], notes: string[][] = []) {
    this.id = id; this.rows = rows; this.notes = notes;
  }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map(row => row.length)); }
  getDataRange() { return this.getRange(1, 1, this.getLastRow(), this.getLastColumn()); }
  getRange(row: number, col: number, height = 1, width = 1) {
    const range = { sheetId: this.id, startRowIndex: row - 1, endRowIndex: row - 1 + height, startColumnIndex: col - 1, endColumnIndex: col - 1 + width };
    return {
      getValues: () => Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => this.rows[row - 1 + r]?.[col - 1 + c] ?? "")),
      getNotes: () => Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => this.notes[row - 1 + r]?.[col - 1 + c] ?? "")),
      setValues: (values: Cell[][]) => {
        values.forEach((cells, r) => cells.forEach((value, c) => {
          this.rows[row - 1 + r] ??= [];
          this.rows[row - 1 + r][col - 1 + c] = value;
        }));
        this.requests.push({ updateCells: { range, fields: "userEnteredValue", rows: values.map(cells => ({ values: cells.map(value => ({ userEnteredValue: typeof value === "number" ? { numberValue: value } : typeof value === "boolean" ? { boolValue: value } : { stringValue: String(value) } })) })) } });
      },
      setNumberFormat: () => {}, // Explicit stringValue above prevents formula/date coercion.
    };
  }
  setFrozenRows(count: number) {
    this.requests.push({ updateSheetProperties: { properties: { sheetId: this.id, gridProperties: { frozenRowCount: count } }, fields: "gridProperties.frozenRowCount" } });
  }
  appendRow(values: Cell[]) { this.getRange(this.rows.length + 1, 1, 1, values.length).setValues([values]); }
  deleteRow(row: number) {
    this.rows.splice(row - 1, 1);
    this.requests.push({ deleteDimension: { range: { sheetId: this.id, dimension: "ROWS", startIndex: row - 1, endIndex: row } } });
  }
}
