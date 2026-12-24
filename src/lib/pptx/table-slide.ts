/**
 * Combined Total ("Campaign Overview") slide table filler.
 *
 * Replaces the old approach of scanning the whole slide for named
 * {{PERIOD_REACH}}-style tags one at a time, which had a structural
 * weakness: if a single tag's name ever drifted from what the data layer
 * produced (a template edit, a typo, anything), replaceTagRun's "not found"
 * case is silently swallowed — the literal, unfilled "{{TAG}}" text just
 * stays in the slide with no error, and that column *looks* broken or
 * missing depending on the viewer.
 *
 * This fills the table positionally instead: locate the <a:tbl>, walk its
 * rows and cells by index, and write into exactly the row/column the data
 * layer's grid (see report-data.ts's buildCombinedTotalTableGrid) says to.
 * The template's table must always be exactly 3 rows by NATIVE_COLS columns
 * and every cell must have a run to fill — that's validated (and enforced
 * with a thrown error) BEFORE any row/column is hidden or grown, so a shape
 * mismatch fails loudly at generation time instead of quietly dropping a
 * column.
 *
 * Column count is otherwise dynamic, not fixed at NATIVE_COLS: when the data
 * has fewer than 2 objectives, `hideColIndexes` removes the unused result
 * pair (same as always). When it has 3 or more (Fix 1 — no objective should
 * ever be dropped, however many are running simultaneously), the table
 * GROWS past its native width instead: the last result-column pair is
 * cloned as many extra times as needed, in both <a:tblGrid> and every row,
 * and every column's width is then rescaled so the table's total width is
 * unchanged — just spread across more, narrower columns — rather than
 * overflowing the slide.
 */

import { escapeXmlText } from "./ooxml";
import { fitFontSizePt } from "./text-fit";

const EXPECTED_ROWS = 3;
/** The template's own physical column count — the grid can ask for more (grown) or fewer (hidden), but this is what's actually baked into templates/dark.pptx. */
const NATIVE_COLS = 10;
const STATIC_COLS = 6;

interface Span {
  xml: string;
  start: number;
  end: number;
}

function findSpans(xml: string, tagRegex: RegExp): Span[] {
  const spans: Span[] = [];
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(xml))) {
    spans.push({ xml: match[0], start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

/** Removes the spans at the given indexes, right-to-left so earlier offsets stay valid. */
function removeSpans(xml: string, spans: Span[], indexesToRemove: number[]): string {
  const toRemove = new Set(indexesToRemove);
  let out = xml;
  for (let i = spans.length - 1; i >= 0; i--) {
    if (toRemove.has(i)) out = out.slice(0, spans[i].start) + out.slice(spans[i].end);
  }
  return out;
}

/**
 * Overrides (or inserts) the sz="..." attribute — hundredths of a point,
 * e.g. 900 = 9pt — on an <a:rPr> block's opening tag. Handles both the
 * self-closing (<a:rPr .../>) and open/close (<a:rPr ...>...</a:rPr>) forms;
 * only the opening tag's attributes are touched, so any children (e.g. a
 * <a:solidFill> color override) survive untouched. A no-op when `rPrXml`
 * has no <a:rPr> at all (a run with fully inherited/default properties).
 */
function setRunFontSize(rPrXml: string, sizeHundredths: number): string {
  const openTagMatch = /<a:rPr\b[^>]*>/.exec(rPrXml);
  if (!openTagMatch) return rPrXml;
  const openTag = openTagMatch[0];
  const newOpenTag = /\bsz="\d+"/.test(openTag)
    ? openTag.replace(/\bsz="\d+"/, `sz="${sizeHundredths}"`)
    : openTag.replace(/^<a:rPr\b/, `<a:rPr sz="${sizeHundredths}"`);
  return rPrXml.slice(0, openTagMatch.index) + newOpenTag + rPrXml.slice(openTagMatch.index + openTag.length);
}

/** Extracts the numeric sz="..." value (hundredths of a point) from an <a:rPr> block, or null when absent (inherited/default size). */
function readRunFontSize(rPrXml: string): number | null {
  const m = /<a:rPr\b[^>]*\bsz="(\d+)"/.exec(rPrXml);
  return m ? parseInt(m[1], 10) : null;
}

function setCellText(
  cellXml: string,
  value: string,
  rowIndex: number,
  colIndex: number,
  fontSizeHundredths?: number,
): string {
  const runRegex = /<a:r>((?:(?!<\/a:r>)[\s\S])*?)<a:t>[^<]*<\/a:t><\/a:r>/;
  const match = runRegex.exec(cellXml);
  if (!match) {
    throw new Error(
      `Combined Total table cell [row ${rowIndex}, col ${colIndex}] has no text run to fill (tried to write "${value}") — the template's table structure has changed.`,
    );
  }
  const originalRPrBlock = match[1] ?? "";
  const rPrBlock = fontSizeHundredths ? setRunFontSize(originalRPrBlock, fontSizeHundredths) : originalRPrBlock;
  // Verification logging (product owner explicitly asked to confirm the
  // actual before/after sz values being written, since a previous round's
  // font-size change reportedly didn't visibly take effect) — only logs
  // when this call is actually overriding the size, so a normal fill isn't
  // spammed for cells the font-size floors don't apply to.
  if (fontSizeHundredths) {
    const oldSize = readRunFontSize(originalRPrBlock);
    console.log(
      `[table-slide] font size [row ${rowIndex}, col ${colIndex}]: ${oldSize !== null ? oldSize / 100 + "pt" : "inherited/default"} -> ${fontSizeHundredths / 100}pt`,
    );
  }
  const lines = String(value).split("\n");
  const runs = lines.map((line) => `<a:r>${rPrBlock}<a:t>${escapeXmlText(line)}</a:t></a:r>`).join("<a:br/>");
  const filled = cellXml.slice(0, match.index) + runs + cellXml.slice(match.index + match[0].length);
  if (colIndex === 0 && value.startsWith("Previous month\n")) {
    return filled.replace(/<a:pPr\b[^>]*>/g, tag => /\balgn=/.test(tag) ? tag.replace(/algn="[^"]*"/, 'algn="ctr"') : tag.replace("<a:pPr", '<a:pPr algn="ctr"'));
  }
  return filled;
}

/**
 * Fills only the first `values.length` cells of the row, left to right —
 * NOT necessarily every cell physically in the row. When the grid is
 * narrower than the row's current cell count (fewer than 2 objectives, no
 * growth happened), the untouched trailing cells are exactly the ones
 * `hideColIndexes` removes right afterward, so their stale placeholder
 * content never matters. When the grid matches or exceeds the row's native
 * width (2 objectives, or 3+ after growing), this fills every cell.
 *
 * `fontSizeForCol`, when given, is called per column index to get that
 * cell's font-size override (hundredths of a point) — lets the header row
 * use one flat size while data rows use a different size for column 0 (the
 * row's own date-range label) vs. every other column (the numeric values).
 */
function fillRow(rowXml: string, values: string[], rowIndex: number, fontSizeForCol?: (colIndex: number) => number): string {
  const cells = findSpans(rowXml, /<a:tc[\s\S]*?<\/a:tc>/g);
  if (values.length > cells.length) {
    throw new Error(
      `Combined Total table row ${rowIndex} needs ${values.length} columns but only has ${cells.length} at fill time.`,
    );
  }

  let out = rowXml;
  // Right-to-left so each cell's stored [start, end) offset is still valid
  // for every earlier (lower-indexed) cell not yet processed.
  for (let c = values.length - 1; c >= 0; c--) {
    const cell = cells[c];
    const filled = setCellText(cell.xml, values[c], rowIndex, c, fontSizeForCol?.(c));
    out = out.slice(0, cell.start) + filled + out.slice(cell.end);
  }
  return out;
}

/**
 * Column-overflow fix: when the header row has to grow to fit 3+ objective
 * pairs (see the file header for the growth mechanism), plain full-length
 * labels/cost-labels start crowding their narrower columns. Only the
 * OBJECTIVE labels themselves are still abbreviated (WEBSITE LEADS -> WEB
 * LEADS, META FORM LEADS -> FORM LEADS) — product owner feedback: the "CP
 * ..." cost-label abbreviations (CP LEAD, CP 1K REACH, CP LPV) read as
 * unclear/cryptic, so those cost labels are spelled out in full instead
 * ("Cost Per ..."); a 2-line wrap in a narrow header cell is preferred over
 * an ambiguous abbreviation. Website Leads' own cost label keeps a short
 * "WEB" (matching its objective label) rather than the full "WEBSITE", the
 * one abbreviation still needed to keep that particular header from being
 * the widest cell in the row. Landing Page Views still abbreviates too
 * (unchanged from before) since it was never called out as unclear.
 * Applied ONLY to the header row's text, never the data rows' own numbers.
 * A cell that wraps to 2 lines under its real column width is expected and
 * fine — <a:tr h="..."> is a minimum, not a fixed height, so PowerPoint/
 * LibreOffice auto-grows the row to fit wrapped header text; no extra
 * height-management code is needed here.
 */
const HEADER_ABBREVIATIONS: Record<string, string> = {
  "WEBSITE LEADS": "WEB LEADS",
  "META FORM LEADS": "FORM LEADS",
  "MESSAGING / CONVERSATIONS": "MSG CONV",
  "COST PER WEBSITE LEAD": "COST PER WEB LEAD",
  "COST PER CONVERSATION": "COST PER\nCONVERSATION",
  "LANDING PAGE VIEWS": "LP VIEWS",
};

function abbreviateHeaderRow(headerRow: string[]): string[] {
  return headerRow.map((cell, index) => index === 2 && /^reach$/i.test(cell) ? "CAMPAIGN REACH*" : cell === "Impressions" || cell === "IMPRESSIONS" ? "Impr." : HEADER_ABBREVIATIONS[cell] ?? cell);
}

/** Removes the given 0-indexed columns from one row's cells. */
function removeColumnsFromRow(rowXml: string, colIndexes: number[]): string {
  const cells = findSpans(rowXml, /<a:tc[\s\S]*?<\/a:tc>/g);
  return removeSpans(rowXml, cells, colIndexes);
}

/**
 * Removes the given 0-indexed columns from <a:tblGrid> and redistributes
 * their freed width evenly across whatever columns remain, so the table
 * still fills its original total width instead of leaving a blank gap.
 */
function removeGridColumns(tblGridXml: string, colIndexes: number[]): string {
  const cols = findSpans(tblGridXml, /<a:gridCol[^/]*\/>/g);
  const totalWidth = cols.reduce((sum, c) => {
    const m = /w="(\d+)"/.exec(c.xml);
    return sum + (m ? parseInt(m[1], 10) : 0);
  }, 0);
  const remainingCount = cols.length - colIndexes.length;
  const newWidth = remainingCount > 0 ? Math.round(totalWidth / remainingCount) : 0;
  const removeSet = new Set(colIndexes);

  let out = tblGridXml;
  for (let i = cols.length - 1; i >= 0; i--) {
    const replacement = removeSet.has(i) ? "" : `<a:gridCol w="${newWidth}"/>`;
    out = out.slice(0, cols[i].start) + replacement + out.slice(cols[i].end);
  }
  return out;
}

/** Sum of every <a:gridCol>'s width in `tblGridXml`. */
function totalGridWidth(tblGridXml: string): number {
  const cols = findSpans(tblGridXml, /<a:gridCol[^/]*\/>/g);
  return cols.reduce((sum, c) => {
    const m = /w="(\d+)"/.exec(c.xml);
    return sum + (m ? parseInt(m[1], 10) : 0);
  }, 0);
}

/** Appends `extraPairs` clones of the LAST TWO <a:gridCol> entries (the last result-column pair) to `tblGridXml`. */
function cloneLastGridColumnPair(tblGridXml: string, extraPairs: number): string {
  const cols = findSpans(tblGridXml, /<a:gridCol[^/]*\/>/g);
  const lastPairXml = cols[cols.length - 2].xml + cols[cols.length - 1].xml;
  const insertAt = cols[cols.length - 1].end;
  return tblGridXml.slice(0, insertAt) + lastPairXml.repeat(extraPairs) + tblGridXml.slice(insertAt);
}

/** Appends `extraPairs` clones of the LAST TWO <a:tc> cells (the last result-column pair) to one row, reusing that row's own styling. */
function cloneLastColumnPairInRow(rowXml: string, extraPairs: number): string {
  const cells = findSpans(rowXml, /<a:tc[\s\S]*?<\/a:tc>/g);
  const lastPairXml = cells[cells.length - 2].xml + cells[cells.length - 1].xml;
  const insertAt = cells[cells.length - 1].end;
  return rowXml.slice(0, insertAt) + lastPairXml.repeat(extraPairs) + rowXml.slice(insertAt);
}

/** Appends `extraRows` clones of the last <a:tr> in a table — for Multi-Month Historical comparison slides. */
function cloneLastTableRows(tblXml: string, extraRows: number): string {
  const rows = findSpans(tblXml, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
  if (rows.length === 0 || extraRows <= 0) return tblXml;
  const lastRow = rows[rows.length - 1];
  return tblXml.slice(0, lastRow.end) + lastRow.xml.repeat(extraRows) + tblXml.slice(lastRow.end);
}

/** Rescales every <a:gridCol> width proportionally so the columns' total width equals `targetTotalWidth` — used after growing the table so it doesn't overflow the slide. */
function rescaleGridColumnsToWidth(tblGridXml: string, targetTotalWidth: number): string {
  const cols = findSpans(tblGridXml, /<a:gridCol[^/]*\/>/g);
  const currentTotal = cols.reduce((sum, c) => {
    const m = /w="(\d+)"/.exec(c.xml);
    return sum + (m ? parseInt(m[1], 10) : 0);
  }, 0);
  if (currentTotal === 0) return tblGridXml;
  const scale = targetTotalWidth / currentTotal;

  let out = tblGridXml;
  for (let i = cols.length - 1; i >= 0; i--) {
    const m = /w="(\d+)"/.exec(cols[i].xml);
    const w = m ? parseInt(m[1], 10) : 0;
    const newWidth = Math.max(1, Math.round(w * scale));
    const replacement = cols[i].xml.replace(/w="\d+"/, `w="${newWidth}"`);
    out = out.slice(0, cols[i].start) + replacement + out.slice(cols[i].end);
  }
  return out;
}

export interface TableVisibilityOptions {
  /** Paginated Daily tables retain full objective names. */
  preserveHeaderLabels?: boolean;
  /** 0-indexed row(s) to remove entirely after filling — e.g. the Period row when there's no Previous Month Data. */
  hideRowIndexes?: number[];
  /** 0-indexed column(s) to remove entirely after filling, with freed width redistributed across what remains — e.g. the second result-type columns when there's only one objective. Mutually exclusive with growing (see the file header) — only meaningful when the grid is narrower than NATIVE_COLS. */
  hideColIndexes?: number[];
  /** Selects the Previous Month row's highlight fill (see PERIOD_ROW_FILL_HEX below) — the dark-theme shade reads as a near-invisible near-black smudge against the light template's own light card background, so the light template needs its own, lighter shade. Defaults to false (the original dark-template shade), matching every existing caller. */
  isLightTemplate?: boolean;
  /** 0-indexed row to highlight as the Previous Month / period row (stacked layout uses a different row index than horizontal). */
  periodHighlightRowIndex?: number;
}

/**
 * Fills the Combined Total table's 3-row grid by position, then optionally
 * hides specific rows/columns, or grows the table when `grid` is wider than
 * the template's native column count. `grid` must be produced by
 * report-data.ts's buildCombinedTotalTableGrid.
 */
export function fillCombinedTotalTable(
  xml: string,
  grid: string[][],
  options: TableVisibilityOptions = {},
): string {
  const targetCols = grid[0]?.length ?? 0;
  // Font-size floors (product owner spec — Fix 4a raised the header row from
  // 11pt to 12pt): header row 12pt normally, data ROW LABEL cells (column 0,
  // the Period/MTD date-range text) 11pt, data VALUE cells (every other
  // column — the numbers/currency) 12pt. 11pt is the absolute floor for the
  // header — the only thing allowed to shrink below the normal size at all
  // is the header when 3+ objective pairs force it to grow past the
  // template's native 10 columns, and even then it stops at 11pt, never
  // lower. Applies uniformly across all 3 templates (dark, light, Google)
  // since this is the shared XML-filling layer they all route through.
  const HEADER_FONT_SIZE = 1300; // 13pt
  const HEADER_FONT_SIZE_OVERFLOW = 1200; // 12pt — floor, 3+ objective pairs only
  const ROW_LABEL_FONT_SIZE = 1200; // 12pt — data rows' own column-0 date-range text
  const DATA_VALUE_FONT_SIZE = 1300; // 13pt — data rows' numeric/currency cells
  const isStackedLayout = targetCols === STATIC_COLS;
  const objectivePairCount = isStackedLayout ? 0 : (targetCols - STATIC_COLS) / 2;
  const headerFontSizeHundredths = objectivePairCount >= 3 ? HEADER_FONT_SIZE_OVERFLOW : HEADER_FONT_SIZE;
  console.log(
    `[table-slide] fillCombinedTotalTable: ${isStackedLayout ? "stacked" : `${objectivePairCount} objective pair(s)`} -> header ${headerFontSizeHundredths / 100}pt, row label ${ROW_LABEL_FONT_SIZE / 100}pt, data values ${DATA_VALUE_FONT_SIZE / 100}pt`,
  );
  const validShape =
    grid.length >= 2 &&
    grid.every((row) => row.length === targetCols) &&
    (isStackedLayout ||
      (targetCols >= STATIC_COLS + 2 && (targetCols - STATIC_COLS) % 2 === 0));
  if (!validShape) {
    throw new Error(
      `Combined Total table grid must be a header row plus one or more data rows, each with ${STATIC_COLS} + an even number ` +
        `(2 or more) of result columns — got ${grid.length} row(s)` +
        (grid[0] ? `, ${grid[0].length} column(s) in the first row` : "") +
        ".",
    );
  }

  const tblMatch = /<a:tbl>[\s\S]*?<\/a:tbl>/.exec(xml);
  if (!tblMatch) throw new Error("Combined Total slide template has no <a:tbl> element to fill.");

  let newTbl = tblMatch[0];
  const nativeRowsBeforeGrow = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
  if (grid.length > nativeRowsBeforeGrow.length) {
    newTbl = cloneLastTableRows(newTbl, grid.length - nativeRowsBeforeGrow.length);
  } else if (grid.length < nativeRowsBeforeGrow.length) {
    // A final page with one date or month needs only one of the two body rows.
    // Remove the unused template cells before formatting so no raw tags survive.
    const unused = nativeRowsBeforeGrow.slice(grid.length).map((_, index) => grid.length + index);
    newTbl = removeSpans(newTbl, nativeRowsBeforeGrow, unused);
  }

  const nativeRows = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
  if (nativeRows.length < grid.length) {
    throw new Error(
      `Combined Total table must have at least ${grid.length} rows after growing, found ${nativeRows.length}.`,
    );
  }
  const nativeCells = findSpans(nativeRows[0].xml, /<a:tc[\s\S]*?<\/a:tc>/g);
  if (nativeCells.length !== NATIVE_COLS) {
    throw new Error(
      `Combined Total table must have ${NATIVE_COLS} columns in the template, found ${nativeCells.length}.`,
    );
  }

  // Grow beyond the template's native column count when 3+ objectives exist
  // (targetCols > NATIVE_COLS) — clone the last result-column pair as many
  // extra times as needed, in <a:tblGrid> and every row, then rescale every
  // column's width so the table's total width is unchanged (Fix 1: no
  // objective should ever be dropped, however many are running at once).
  if (targetCols > NATIVE_COLS) {
    const extraPairs = (targetCols - NATIVE_COLS) / 2;
    const gridMatch = /<a:tblGrid>[\s\S]*?<\/a:tblGrid>/.exec(newTbl);
    if (!gridMatch) throw new Error("Combined Total table template has no <a:tblGrid> to grow.");
    const originalTotalWidth = totalGridWidth(gridMatch[0]);
    let newGrid = cloneLastGridColumnPair(gridMatch[0], extraPairs);
    newGrid = rescaleGridColumnsToWidth(newGrid, originalTotalWidth);
    newTbl = newTbl.slice(0, gridMatch.index) + newGrid + newTbl.slice(gridMatch.index + gridMatch[0].length);

    // Re-locate rows: string offsets shifted after editing <a:tblGrid> above.
    const rowsToGrow = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
    let grown = newTbl;
    for (let r = rowsToGrow.length - 1; r >= 0; r--) {
      const row = rowsToGrow[r];
      const grownRow = cloneLastColumnPairInRow(row.xml, extraPairs);
      grown = grown.slice(0, row.start) + grownRow + grown.slice(row.end);
    }
    newTbl = grown;
  }

  // Keep “Previous month” on its own line without shrinking its type.
  // Redistribute column widths while retaining the table's total width.
  if (targetCols <= NATIVE_COLS && grid.some(row => row[0]?.startsWith("Previous month\n"))) {
    newTbl = newTbl.replace(/<a:tblGrid>[\s\S]*?<\/a:tblGrid>/, tableGrid => {
      const widths = [...tableGrid.matchAll(/<a:gridCol\b[^>]*\bw="(\d+)"/g)].map(match => Number(match[1]));
      const total = widths.reduce((sum, width) => sum + width, 0);
      // Preserve long headings (notably Impressions and objective names).
      // Spend and the two short rate headings have room to donate width.
      const donors = [1, 4, 5].filter(index => index < widths.length);
      const capacity = donors.reduce((sum, index) => sum + Math.max(0, widths[index] - 76 * 12700), 0);
      const desired = Math.max(widths[0], Math.min(Math.round(total * 0.15), 118 * 12700));
      const extra = Math.min(desired - widths[0], capacity);
      const nextWidths = [...widths];
      nextWidths[0] += extra;
      let remaining = extra;
      donors.forEach((index, position) => {
        const share = position === donors.length - 1 ? remaining : Math.round(extra * Math.max(0, widths[index] - 76 * 12700) / (capacity || 1));
        nextWidths[index] -= share;
        remaining -= share;
      });
      let index = 0;
      return tableGrid.replace(/(<a:gridCol\b[^>]*\bw=")(\d+)(")/g, (_, prefix, _width, suffix) => `${prefix}${nextWidths[index++]}${suffix}`);
    });
  }

  // Fill exactly grid[r].length cells of each row — its full native width
  // when the grid is 8-10 columns wide (nothing left over), or the grown
  // width when it's wider. When the grid is narrower than 10 (1 objective),
  // the untouched trailing native cells are removed next by hideColIndexes.
  // Row 0 (the header) gets abbreviated labels once space is genuinely
  // tight (3+ objective pairs) plus the header font size; rows 1-2
  // (Period/MTD data) get the row-label size in column 0 and the data-value
  // size everywhere else.
  const headerWidths = [...(newTbl.match(/<a:tblGrid>[\s\S]*?<\/a:tblGrid>/)?.[0] ?? "").matchAll(/<a:gridCol\b[^>]*\bw="(\d+)"/g)].map(match => Number(match[1]) / 12700 - 10);
  const rowsToFill = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
  for (let r = grid.length - 1; r >= 0; r--) {
    const row = rowsToFill[r];
    const isHeaderRow = r === 0;
    const rowValues = isHeaderRow && !options.preserveHeaderLabels
      ? (objectivePairCount >= 3 ? abbreviateHeaderRow(grid[r]) : grid[r].map((cell, index) => index === 2 && /^reach$/i.test(cell) ? "CAMPAIGN REACH*" : cell))
      : grid[r];
    const fontSizeForCol = isHeaderRow
      ? (c: number) => {
          const longest = (rowValues[c] ?? "").split(/\s+/).sort((a, b) => b.length - a.length)[0] ?? "";
          return longest.length >= 8 && headerWidths[c]
            ? Math.round(fitFontSizePt(longest, headerWidths[c], [headerFontSizeHundredths / 100, 12]) * 100)
            : headerFontSizeHundredths;
        }
      : (c: number) => (c === 0 ? ROW_LABEL_FONT_SIZE : DATA_VALUE_FONT_SIZE);
    let filled = fillRow(row.xml, rowValues, r, fontSizeForCol);
    if (isHeaderRow) filled = setRowCellFill(filled, "1e3a5f");
    newTbl = newTbl.slice(0, row.start) + filled + newTbl.slice(row.end);
  }

  const hideCols = options.hideColIndexes ?? [];
  if (hideCols.length > 0) {
    const gridMatch = /<a:tblGrid>[\s\S]*?<\/a:tblGrid>/.exec(newTbl);
    if (gridMatch) {
      const newGrid = removeGridColumns(gridMatch[0], hideCols);
      newTbl = newTbl.slice(0, gridMatch.index) + newGrid + newTbl.slice(gridMatch.index + gridMatch[0].length);
    }
    // Re-locate rows: string offsets shifted after editing <a:tblGrid> above.
    const rowsAfterGridEdit = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
    let out = newTbl;
    for (let r = rowsAfterGridEdit.length - 1; r >= 0; r--) {
      const row = rowsAfterGridEdit[r];
      const newRowXml = removeColumnsFromRow(row.xml, hideCols);
      out = out.slice(0, row.start) + newRowXml + out.slice(row.end);
    }
    newTbl = out;
  }

  // Fix 4: give the Previous Month row (index 1) a slightly lighter
  // background than the MTD row below it, so the two are visually
  // distinguishable even before reading the labels — applied after
  // growing/hiding columns above so it covers whatever cells the row
  // actually ends up with, not just its native 10.
  const rowsForFill = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
  const periodHighlightRowIndex =
    options.periodHighlightRowIndex ?? (grid.length === EXPECTED_ROWS && !isStackedLayout ? 1 : undefined);
  if (periodHighlightRowIndex != null && rowsForFill[periodHighlightRowIndex]) {
    const fillHex = options.isLightTemplate ? PERIOD_ROW_FILL_HEX_LIGHT : PERIOD_ROW_FILL_HEX;
    const filledRow = setRowCellFill(rowsForFill[periodHighlightRowIndex].xml, fillHex);
    newTbl =
      newTbl.slice(0, rowsForFill[periodHighlightRowIndex].start) +
      filledRow +
      newTbl.slice(rowsForFill[periodHighlightRowIndex].end);
  }

  const hideRows = options.hideRowIndexes ?? [];
  if (hideRows.length > 0) {
    const rowsToRemove = findSpans(newTbl, /<a:tr[^>]*>[\s\S]*?<\/a:tr>/g);
    newTbl = removeSpans(newTbl, rowsToRemove, hideRows);
  }

  return xml.slice(0, tblMatch.index) + newTbl + xml.slice(tblMatch.index + tblMatch[0].length);
}

/** Previous Month row background (Fix 4) — one shade lighter than the template's own #0d1b2e dark navy, matching the app's own --color-navy-panel token. */
const PERIOD_ROW_FILL_HEX = "111F35";
/** Light-template Previous Month row — warm sand tint readable on white table cells. */
const PERIOD_ROW_FILL_HEX_LIGHT = "EDE6DA";

/** Override direct cell backgrounds without changing nested border fills.
 * Templates can inherit their background entirely from a table style; add an
 * explicit fill in that case so the style cannot retain a rainbow header.
 */
function setRowCellFill(rowXml: string, hexColor: string): string {
  const cells = findSpans(rowXml, /<a:tc[\s\S]*?<\/a:tc>/g);
  let out = rowXml;
  for (let i = cells.length - 1; i >= 0; i--) {
    const cell = cells[i];
    const tcPrMatch = /<a:tcPr[^>]*>[\s\S]*?<\/a:tcPr>/.exec(cell.xml);
    if (!tcPrMatch) {
      const newCell = cell.xml.replace("</a:tc>", `<a:tcPr><a:solidFill><a:srgbClr val="${hexColor}"/></a:solidFill></a:tcPr></a:tc>`);
      out = out.slice(0, cell.start) + newCell + out.slice(cell.end);
      continue;
    }
    // Border line colors are nested fills, not the cell background. A table
    // style can supply the background without any direct fill in tcPr.
    const borderSpans = findSpans(tcPrMatch[0], /<a:ln[LRTB][^>]*>[\s\S]*?<\/a:ln[LRTB]>/g);
    const fills = [...tcPrMatch[0].matchAll(/<a:solidFill>[\s\S]*?<\/a:solidFill>/g)]
      .filter(fill => !borderSpans.some(border => fill.index! >= border.start && fill.index! < border.end));
    const lastFill = fills.at(-1);
    const background = `<a:solidFill><a:srgbClr val="${hexColor}"/></a:solidFill>`;
    const newTcPr = lastFill
      ? tcPrMatch[0].slice(0, lastFill.index) + background + tcPrMatch[0].slice(lastFill.index! + lastFill[0].length)
      : tcPrMatch[0].replace(/(<a:extLst\b|<\/a:tcPr>)/, background + "$1");
    const newCellXml = cell.xml.slice(0, tcPrMatch.index) + newTcPr + cell.xml.slice(tcPrMatch.index + tcPrMatch[0].length);
    out = out.slice(0, cell.start) + newCellXml + out.slice(cell.end);
  }
  return out;
}

