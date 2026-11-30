export const NFC_SHAPE_HEADER = "NFC Shape";
export const NFC_SHAPES = ["Circle", "Rectangle", "Irregular", "C-shaped"] as const;
export type NfcShape = typeof NFC_SHAPES[number];
export const NFC_NUMERIC_HEADERS = { diameter: "NFC Diameter (mm)", length: "NFC Length (mm)", width: "NFC Width (mm)", area: "NFC Area (mm²)" } as const;
export type NfcNumericField = keyof typeof NFC_NUMERIC_HEADERS;
export function nfcNumericField(header: string): NfcNumericField | undefined {
  return (Object.keys(NFC_NUMERIC_HEADERS) as NfcNumericField[]).find(field => header.trim() === NFC_NUMERIC_HEADERS[field]);
}
export function nfcFields(shape: string): NfcNumericField[] {
  switch (nfcShape(shape)) {
    case "Circle": return ["diameter"];
    case "Rectangle": case "C-shaped": return ["length", "width"];
    case "Irregular": return ["area"];
    default: return [];
  }
}
export function changeNfcCell(headers: string[], row: string[], column: number, value: string): string[] {
  const shapeChanged = column === nfcColumns(headers).shape;
  return headers.map((header, index) => {
    const field = nfcNumericField(header);
    if (index === column) return value;
    if (shapeChanged && field && !nfcFields(value).includes(field)) return "";
    return row[index] ?? "";
  });
}
export function nfcRowError(headers: string[], row: string[]): string | null {
  const columns = nfcColumns(headers);
  if (!headers.some(header => nfcNumericField(header))) return columns.size < 0 ? null : nfcValueError(row[columns.shape] ?? "", row[columns.size] ?? "");
  const shape = row[columns.shape] ?? "";
  if (shape && !nfcShape(shape)) return "Choose Circle, Rectangle, Irregular or C-shaped for NFC Shape.";
  for (let column = 0; column < headers.length; column++) {
    const field = nfcNumericField(headers[column]);
    const value = (row[column] ?? "").trim();
    if (!field || !value) continue;
    if (!nfcFields(shape).includes(field)) return `NFC ${field} is not used for this shape. Choose the matching NFC Shape or clear this value.`;
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value)) || Number(value) <= 0) return `${headers[column]}: enter a positive number only, without units or X*Y / D= notation.`;
  }
  return null;
}
const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function nfcColumns(headers: string[]) {
  return {
    size: headers.findIndex(header => ["nfcsize", "nfcsizearea", "nfcsizexyordxmm"].includes(normalizeHeader(header))),
    shape: headers.findIndex(header => normalizeHeader(header) === "nfcshape"),
  };
}

export function nfcShape(value: string): NfcShape | "" {
  return NFC_SHAPES.find(shape => shape.toLowerCase() === value.trim().toLowerCase()) ?? "";
}

export type NfcMeasurement =
  | { kind: "dimensions"; x: number; y: number }
  | { kind: "diameter"; diameter: number }
  | { kind: "area"; area: number; unit: "mm²" | "cm²" | "m²" };

/** Dimensions remain dimensions: C-shaped bounding sizes are not actual antenna areas. */
export function parseNfcMeasurement(value: string): NfcMeasurement | null {
  const number = "(\\d+(?:\\.\\d*)?|\\.\\d+)";
  const text = value.trim();
  const dimensions = text.match(new RegExp(`^${number}\\s*[*x×]\\s*${number}$`, "i"));
  const diameter = text.match(new RegExp(`^D\\s*=\\s*${number}$`, "i"));
  const area = text.match(new RegExp(`^${number}\\s*(mm|cm|m)(?:²|\\^?2)$`, "i"));
  const positive = (raw: string) => Number.isFinite(Number(raw)) && Number(raw) > 0;
  if (dimensions && positive(dimensions[1]) && positive(dimensions[2])) return { kind: "dimensions", x: Number(dimensions[1]), y: Number(dimensions[2]) };
  if (diameter && positive(diameter[1])) return { kind: "diameter", diameter: Number(diameter[1]) };
  if (area && positive(area[1])) return { kind: "area", area: Number(area[1]), unit: `${area[2].toLowerCase()}²` as "mm²" | "cm²" | "m²" };
  return null;
}

export function inferNfcShape(value: string): NfcShape | "" {
  const parsed = parseNfcMeasurement(value);
  // Existing X*Y records are provisionally rectangular, as confirmed by the data owner.
  return parsed?.kind === "diameter" ? "Circle" : parsed?.kind === "dimensions" ? "Rectangle" : parsed?.kind === "area" ? "Irregular" : "";
}

export function initialNfcShape(shape: string, value: string): string {
  if (!shape.trim() || shape.trim().toLowerCase() === "regular") return inferNfcShape(value);
  return nfcShape(shape) || shape;
}

export function nfcValueError(shapeValue: string, value: string): string | null {
  const shape = nfcShape(shapeValue);
  if (shapeValue.trim() && !shape) return "Choose Circle, Rectangle, Irregular or C-shaped for NFC Shape.";
  if (!value.trim()) return null;
  if (!shape) return "Choose NFC Shape before saving a new or changed NFC value.";
  const parsed = parseNfcMeasurement(value);
  if (shape === "Circle" && parsed?.kind === "diameter") return null;
  if (shape === "Rectangle" && parsed?.kind === "dimensions") return null;
  if (shape === "Irregular" && parsed?.kind === "area") return null;
  if (shape === "C-shaped" && parsed?.kind === "dimensions") return null;
  return shape === "Irregular" ? "Irregular NFC: enter positive total area with a square unit, e.g. 750mm² (mm², cm² or m²)."
    : shape === "C-shaped" ? "C-shaped NFC: enter positive maximum X*Y, e.g. 25*33, without units."
    : shape === "Circle" ? "Circular NFC: enter positive D=diameter, e.g. D=55, without units."
    : "Rectangular NFC: enter positive X*Y, e.g. 25*33, without units.";
}

/** Only validate touched NFC cells; untouched legacy dimensions may await shape confirmation. */
export function nfcChangesError(headers: string[], rows: string[][], cells: { row: number; column: number; value: string }[]): string | null {
  const columns = nfcColumns(headers);
  const changes = new Map<number, Map<number, string>>();
  for (const cell of cells) if (cell.column === columns.size || cell.column === columns.shape || nfcNumericField(headers[cell.column] ?? "")) {
    if (!changes.has(cell.row)) changes.set(cell.row, new Map());
    changes.get(cell.row)!.set(cell.column, cell.value);
  }
  for (const [row, changed] of changes) {
    const error = nfcRowError(headers, headers.map((_, column) => changed.get(column) ?? rows[row]?.[column] ?? ""));
    if (error) return `Row ${row + 2}: ${error}`;
  }
  return null;
}
