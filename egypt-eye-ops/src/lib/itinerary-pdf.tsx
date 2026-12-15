import "server-only";
import path from "node:path";
import { Document, Font, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ComponentProps, ReactNode } from "react";
import { hasArabic, scriptRuns, type CustomerModel, type FontKey, type SheetModel } from "./pdf-content";

// The two booking PDFs, drawn with @react-pdf/renderer. Everything here only
// DRAWS a model made by pdf-content.ts; no database is touched and no field
// that is not in the model can appear.
//
// Fonts: Noto Sans (Latin, Latin extended) and Noto Naskh Arabic, shipped in
// ./fonts (SIL Open Font License) so a guest's name in Arabic prints correctly
// and nothing is downloaded at run time.

const FONT_DIR = path.join(process.cwd(), "fonts");
const FAMILY: Record<FontKey, string> = { latin: "EE Sans", latinExt: "EE Sans Ext", arabic: "EE Naskh" };

let registered = false;
function registerFonts() {
  if (registered) return;
  const pair = (file: string) => [
    { src: path.join(FONT_DIR, `${file}-400-normal.woff`), fontWeight: 400 as const },
    { src: path.join(FONT_DIR, `${file}-700-normal.woff`), fontWeight: 700 as const },
  ];
  Font.register({ family: FAMILY.latin, fonts: pair("noto-sans-latin") });
  Font.register({ family: FAMILY.latinExt, fonts: pair("noto-sans-latin-ext") });
  Font.register({ family: FAMILY.arabic, fonts: pair("noto-naskh-arabic-arabic") });
  // Never break words with a hyphen: a name or a place must stay exactly as written.
  Font.registerHyphenationCallback((word) => [word]);
  registered = true;
}

type Style = NonNullable<ComponentProps<typeof View>["style"]>;

const INK = "#1f2a30";
const SOFT = "#5c6b73";
const GOLD = "#8a6a1f";
const LINE = "#d9d4c7";

const s = StyleSheet.create({
  page: { paddingTop: 44, paddingBottom: 56, paddingHorizontal: 44, fontFamily: FAMILY.latin, fontSize: 10.5, color: INK, lineHeight: 1.4 },
  brand: { fontSize: 9, letterSpacing: 2, color: GOLD, fontWeight: 700 },
  title: { fontSize: 22, fontWeight: 700, marginTop: 4 },
  banner: { marginTop: 8, paddingVertical: 5, paddingHorizontal: 8, backgroundColor: "#f3e7c4", color: INK, fontSize: 9, fontWeight: 700 },
  bannerRed: { marginTop: 8, paddingVertical: 5, paddingHorizontal: 8, backgroundColor: "#f4d6cf", color: INK, fontSize: 9, fontWeight: 700 },
  meta: { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: LINE, flexDirection: "row", flexWrap: "wrap" },
  metaItem: { width: "50%", marginBottom: 6 },
  label: { fontSize: 8, color: SOFT, letterSpacing: 1, fontWeight: 700 },
  value: { fontSize: 11 },
  dayBox: { marginTop: 14 },
  dayHead: { backgroundColor: "#efeadb", paddingVertical: 5, paddingHorizontal: 8, flexDirection: "row", justifyContent: "space-between" },
  dayTitle: { fontSize: 11.5, fontWeight: 700 },
  dayPlace: { fontSize: 10, color: SOFT },
  block: { marginTop: 6, paddingHorizontal: 2 },
  line: { marginTop: 3 },
  act: { flexDirection: "row", marginTop: 7, paddingTop: 6, borderTopWidth: 1, borderTopColor: LINE },
  actTime: { width: 52, fontWeight: 700 },
  actBody: { flex: 1 },
  actTitle: { fontWeight: 700 },
  small: { fontSize: 9.5, color: SOFT },
  footer: { position: "absolute", left: 44, right: 44, bottom: 26, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: SOFT },
  empty: { marginTop: 14, color: SOFT },
});

/** Text in whatever scripts it holds, each in the font that has its letters. */
function Txt({ children, bold, style }: { children: string; bold?: boolean; style?: Style }) {
  const runs = scriptRuns(children);
  const right = hasArabic(children) && !/[A-Za-z]/.test(children);
  return (
    <Text style={[right ? { textAlign: "right" } : {}, style ?? {}]}>
      {runs.map((r, i) => (
        <Text key={i} style={{ fontFamily: FAMILY[r.font], fontWeight: bold ? 700 : 400 }}>
          {r.text}
        </Text>
      ))}
    </Text>
  );
}

function Pair({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <View style={s.metaItem}>
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <Txt style={s.value}>{value}</Txt>
    </View>
  );
}

function Footer({ left }: { left: string }) {
  return (
    <View style={s.footer} fixed>
      <Txt>{left}</Txt>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}

function Labelled({ label, children, style }: { label: string; children: string | null; style?: Style }): ReactNode {
  if (!children) return null;
  return (
    <View style={[s.line, style ?? {}]}>
      <Text style={s.label}>{label.toUpperCase()}</Text>
      <Txt>{children}</Txt>
    </View>
  );
}

const pickup = (time: string | null, place: string | null): string | null =>
  time || place ? [time, place].filter(Boolean).join(" · ") : null;

// ---------------------------------------------------------------------------
// The customer itinerary
// ---------------------------------------------------------------------------

function CustomerDocument({ m }: { m: CustomerModel }) {
  return (
    <Document title={`Itinerary ${m.ref}`} author="Egypt Eye" subject="Your itinerary" language="en">
      <Page size="A4" style={s.page}>
        <Text style={s.brand}>EGYPT EYE</Text>
        <Text style={s.title}>Your itinerary</Text>
        <View style={s.meta}>
          <Pair label="Booking" value={m.ref} />
          <Pair label="Guest" value={m.guestName} />
          <Pair label="Experience" value={m.service} />
          <Pair label="Guests" value={m.guests > 0 ? String(m.guests) : null} />
        </View>

        {m.days.length === 0 ? <Text style={s.empty}>The days of this trip have not been planned yet.</Text> : null}

        {m.days.map((d, i) => (
          <View key={d.date} style={s.dayBox}>
            <View style={s.dayHead} minPresenceAhead={70}>
              <Text style={s.dayTitle}>
                {m.days.length > 1 ? `Day ${i + 1} · ` : ""}
                {d.dateLabel}
              </Text>
              {d.place ? <Txt style={s.dayPlace}>{d.place}</Txt> : null}
            </View>
            <View style={s.block}>
              {d.plan ? <Txt>{d.plan}</Txt> : null}
              <Labelled label="Pickup" style={{ marginTop: d.plan ? 6 : 0 }}>
                {pickup(d.pickupTime, d.pickupPlace)}
              </Labelled>
              {d.activities.map((a, j) => (
                <View key={j} style={s.act} wrap={false}>
                  <Text style={s.actTime}>{a.startTime ?? ""}</Text>
                  <View style={s.actBody}>
                    <Txt bold style={s.actTitle}>
                      {a.title}
                    </Txt>
                    {a.place ? <Txt style={s.small}>{a.place}</Txt> : null}
                    {a.description ? <Txt style={{ marginTop: 2 }}>{a.description}</Txt> : null}
                    {pickup(a.pickupTime, a.pickupPlace) ? <Txt style={s.small}>{`Pickup: ${pickup(a.pickupTime, a.pickupPlace)}`}</Txt> : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
        <Footer left={`Egypt Eye · ${m.ref}`} />
      </Page>
    </Document>
  );
}

// ---------------------------------------------------------------------------
// The internal Operations sheet
// ---------------------------------------------------------------------------

function SheetDocument({ m }: { m: SheetModel }) {
  const cancelled = m.status === "cancelled";
  return (
    <Document title={`Operations sheet ${m.ref}`} author="Egypt Eye" subject="Internal operations sheet" language="en">
      <Page size="A4" style={s.page}>
        <Text style={s.brand}>EGYPT EYE · OPERATIONS</Text>
        <Text style={s.title}>{m.ref}</Text>
        <Text style={s.banner}>INTERNAL — STAFF ONLY. NOT FOR CUSTOMERS.</Text>
        {cancelled ? <Txt style={s.bannerRed}>{`CANCELLED${m.cancelledReason ? ` — ${m.cancelledReason}` : ""}`}</Txt> : null}
        <View style={s.meta}>
          <Pair label="Status" value={m.status} />
          <Pair label="Service" value={m.service} />
          <Pair label="Guests" value={String(m.guests)} />
          <Pair label="Customer" value={m.clientName} />
          <Pair label="Customer phone" value={m.clientPhone} />
        </View>
        <Labelled label="Special requests">{m.specialRequests}</Labelled>
        <Labelled label="Booking notes">{m.bookingNotes}</Labelled>
        <Labelled label="Operations notes">{m.opsNotes}</Labelled>

        {m.days.length === 0 ? <Text style={s.empty}>No days on this booking yet.</Text> : null}

        {m.days.map((d, i) => (
          <View key={d.date} style={s.dayBox}>
            <View style={s.dayHead} minPresenceAhead={70}>
              <Text style={s.dayTitle}>
                {`Day ${i + 1} · ${d.dateLabel}${d.completed ? " · completed" : ""}`}
              </Text>
              {d.place ? <Txt style={s.dayPlace}>{d.place}</Txt> : null}
            </View>
            <View style={s.block}>
              <Labelled label="Pickup">{pickup(d.pickupTime, d.pickupPlace)}</Labelled>
              <Labelled label="Assigned to">{d.assignedTo}</Labelled>
              <Labelled label="Driver">{d.driver}</Labelled>
              <Labelled label="Guide">{d.guide}</Labelled>
              <Labelled label="Plan">{d.plan}</Labelled>
              <Labelled label="Day notes">{d.notes}</Labelled>
              {d.activities.map((a, j) => (
                <View key={j} style={s.act} wrap={false}>
                  <Text style={s.actTime}>{a.startTime ?? ""}</Text>
                  <View style={s.actBody}>
                    <Txt bold style={s.actTitle}>{`${a.title}${a.status !== "planned" ? ` (${a.status})` : ""}`}</Txt>
                    {a.place ? <Txt style={s.small}>{a.place}</Txt> : null}
                    {a.description ? <Txt style={{ marginTop: 2 }}>{a.description}</Txt> : null}
                    {pickup(a.pickupTime, a.pickupPlace) ? <Txt style={s.small}>{`Pickup: ${pickup(a.pickupTime, a.pickupPlace)}`}</Txt> : null}
                    {a.instructions ? <Txt style={{ marginTop: 2 }}>{`Instructions: ${a.instructions}`}</Txt> : null}
                    {a.contacts.map((c, k) => (
                      <Txt key={k} style={s.small}>{`${c.role}: ${c.name}${c.phone ? ` · ${c.phone}` : ""}`}</Txt>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
        <Footer left={`Internal · ${m.ref} · no prices or costs on this sheet`} />
      </Page>
    </Document>
  );
}

export async function renderCustomerPdf(m: CustomerModel): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<CustomerDocument m={m} />);
}

export async function renderSheetPdf(m: SheetModel): Promise<Buffer> {
  registerFonts();
  return renderToBuffer(<SheetDocument m={m} />);
}
