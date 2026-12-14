// Downloading the customer list. Pure code (no database, no server-only
// imports) so scripts/check.mts can build a file and read it back.
//
// CSV opens in anything. Excel (.xlsx) is built here by hand, because an .xlsx is
// only a zip of a few small XML files: that keeps the app free of a spreadsheet
// library (which would be a large new thing to keep updated) for what is a
// download button.

import { STAGE_LABELS } from "./customers";
import type { CustomerRow } from "./types";

export type Cell = string | number | null | undefined;

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/**
 * A spreadsheet treats a cell that starts with = + - @ (or a tab / return) as a
 * formula. A customer's name or note comes from outside the company, so one
 * typed as =HYPERLINK(...) would run on whoever opens the download. A leading
 * apostrophe makes it plain text.
 */
export function guardFormula(text: string): string {
  return /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
}

function csvCell(value: Cell): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "number" ? String(value) : guardFormula(String(value));
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Comma-separated text with a byte-order mark, so Excel reads accents and Arabic correctly. */
export function toCsv(rows: Cell[][]): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

export type Sheet = { name: string; rows: Cell[][] };

const XML_BAD = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
function xml(text: string): string {
  return text
    .replace(XML_BAD, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** A1, B1 … Z1, AA1 … */
export function columnName(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

const SHEET_NAME_BAD = /[\\/?*[\]:]/g;
export function sheetName(name: string, taken: string[]): string {
  const base = name.replace(SHEET_NAME_BAD, " ").trim().slice(0, 31) || "Sheet";
  let candidate = base;
  let i = 2;
  while (taken.some((t) => t.toLowerCase() === candidate.toLowerCase())) candidate = `${base.slice(0, 28)} ${i++}`;
  return candidate;
}

function sheetXml(rows: Cell[][]): string {
  const widths: number[] = [];
  for (const row of rows) row.forEach((v, i) => (widths[i] = Math.min(60, Math.max(widths[i] ?? 8, String(v ?? "").length + 2))));
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const body = rows
    .map((row, r) => {
      const cells = row
        .map((v, c) => {
          if (v === null || v === undefined || v === "") return "";
          const ref = `${columnName(c)}${r + 1}`;
          const style = r === 0 ? ' s="1"' : "";
          // Text is always stored as text (never as a formula), so no guard is needed here.
          if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${style}><v>${v}</v></c>`;
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xml(String(v))}</t></is></c>`;
        })
        .join("");
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join("");
  const frozen = rows.length > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${frozen}${cols}<sheetData>${body}</sheetData></worksheet>`;
}

// --- a minimal zip writer (entries are stored, not compressed) ---------------

let crcTable: Uint32Array | null = null;
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => Uint8Array.of(v & 255, (v >>> 8) & 255);
  const u32 = (v: number) => Uint8Array.of(v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255);
  const enc = new TextEncoder();
  const join = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };
  // 1980-01-01 00:00 (the zip format needs some date)
  const time = 0;
  const date = (0 << 9) | (1 << 5) | 1;
  for (const file of files) {
    const name = enc.encode(file.name);
    const crc = crc32(file.data);
    const local = join(
      u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(time), u16(date),
      u32(crc), u32(file.data.length), u32(file.data.length), u16(name.length), u16(0), name, file.data,
    );
    central.push(
      join(
        u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(time), u16(date),
        u32(crc), u32(file.data.length), u32(file.data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name,
      ),
    );
    chunks.push(local);
    offset += local.length;
  }
  const centralBytes = join(...central);
  const end = join(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(centralBytes.length), u32(offset), u16(0));
  return join(...chunks, centralBytes, end);
}

export function buildXlsx(sheets: Sheet[]): Uint8Array {
  const enc = new TextEncoder();
  const names: string[] = [];
  const list = sheets.map((s) => {
    const name = sheetName(s.name, names);
    names.push(name);
    return { name, rows: s.rows };
  });
  const files: { name: string; data: Uint8Array }[] = [
    {
      name: "[Content_Types].xml",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`,
      ),
    },
    {
      name: "_rels/.rels",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/workbook.xml",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${list.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
      ),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
      ),
    },
    {
      name: "xl/styles.xml",
      data: enc.encode(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
      ),
    },
    ...list.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: enc.encode(sheetXml(s.rows)) })),
  ];
  return zip(files);
}

// ---------------------------------------------------------------------------
// What the customer download contains
// ---------------------------------------------------------------------------

export type ExportTrip = {
  customer_id: string;
  ref: string;
  status: string;
  service_type: string | null;
  guests: number;
  first_date: string | null;
  last_date: string | null;
  total_cents: number;
  deposit_cents: number;
  balance_cents: number;
  photo_status: string;
  source: string | null;
  created_at?: string;
};

const dollars = (cents: number) => Math.round(cents) / 100;

export const CUSTOMER_HEADERS = [
  "Name", "First name", "Last name", "Stage", "Phone", "WhatsApp", "Email", "Instagram", "Other social media",
  "Nationality", "Country of residence", "Language", "Date of birth", "Age", "Original source", "Other channels",
  "Travel dates", "Number of travelers", "Destinations", "Interests", "Preferences", "Special requests", "Notes",
  "Not yet confirmed", "Bookings", "First trip", "Last trip", "Next trip", "Total booked (USD)", "Archived", "Added on",
] as const;

export const TRIP_HEADERS = [
  "Customer", "Booking", "Status", "Service", "Guests", "First day", "Last day",
  "Total (USD)", "Deposit (USD)", "Balance (USD)", "Photos", "Booking source",
] as const;

/** The two sheets (or the one CSV) of a customer download. Money is included: only management can download. */
export function customerSheets(customers: CustomerRow[], trips: ExportTrip[]): { customers: Cell[][]; bookings: Cell[][] } {
  const byCustomer = new Map<string, ExportTrip[]>();
  for (const t of trips) byCustomer.set(t.customer_id, [...(byCustomer.get(t.customer_id) ?? []), t]);
  const names = new Map(customers.map((c) => [c.id, c.name]));

  const customerRows: Cell[][] = [[...CUSTOMER_HEADERS]];
  for (const c of customers) {
    const own = (byCustomer.get(c.id) ?? []).filter((t) => t.status !== "cancelled");
    customerRows.push([
      c.name, c.first_name, c.last_name, STAGE_LABELS[c.stage] ?? c.stage, c.phone, c.whatsapp, c.email, c.instagram,
      c.other_socials, c.nationality, c.country, c.language, c.birth_date, c.age, c.source, c.channels.join(", "),
      c.travel_dates, c.travelers, c.destinations, c.interests, c.preferences, c.special_requests, c.notes,
      c.unverified.join(", "), c.bookings_count, c.first_travel, c.last_travel, c.next_travel,
      dollars(own.reduce((sum, t) => sum + t.total_cents, 0)), c.archived ? "Yes" : "No", c.created_at.slice(0, 10),
    ]);
  }
  const tripRows: Cell[][] = [[...TRIP_HEADERS]];
  for (const t of trips) {
    if (!names.has(t.customer_id)) continue;
    tripRows.push([
      names.get(t.customer_id), t.ref, t.status, t.service_type, t.guests, t.first_date, t.last_date,
      dollars(t.total_cents), dollars(t.deposit_cents), dollars(t.balance_cents), t.photo_status, t.source,
    ]);
  }
  return { customers: customerRows, bookings: tripRows };
}
