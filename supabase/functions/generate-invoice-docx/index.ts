// supabase/functions/generate-invoice-docx/index.ts
//
// Füllt ein Word-Briefkopf-Template (aus OneDrive/SharePoint) mit Belegdaten,
// konvertiert es via Microsoft Graph API zu PDF und lädt das PDF hoch.
//
// Konfiguration: Super-Admin-Seite "SharePoint" in FLOX (Tabelle sharepoint_settings + Vault).
// Fallback, solange dort nichts hinterlegt ist: Env GRAPH_TENANT_ID, GRAPH_CLIENT_ID,
// GRAPH_CLIENT_SECRET, GRAPH_DRIVE_ID, GRAPH_INVOICE_TEMPLATE_PATH.
//
// Sicherheit: Aufrufer muss angemeldeter Nutzer (kein anon-Key, nicht "Lesezugriff") oder Service-Role sein;
// Dateinamen/Pfade werden validiert.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

// ─── Konfiguration (DB/Vault, Fallback Env) ───────────────────────────────────
let TENANT_ID = ''
let CLIENT_ID = ''
let CLIENT_SECRET = ''
let DRIVE_ID = ''
// Pfad zum Template im Drive, z.B. "/FLOX/Templates/Briefkopf_naf.docx"
let TEMPLATE_PATH = '/FLOX/Templates/Briefkopf_naf.docx'
let ROOT_RESTRICTION = ''
let cfgLoadedAt = 0

async function loadConfig(): Promise<void> {
  if (TENANT_ID && Date.now() - cfgLoadedAt < 30_000) return
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    const { data } = await admin.from('sharepoint_settings').select('*').eq('id', 1).maybeSingle()
    if (data?.tenant_id && data?.client_id && data?.drive_id && data?.client_secret_id) {
      const { data: secret } = await admin.rpc('sharepoint_read_secret')
      if (secret) {
        TENANT_ID = data.tenant_id
        CLIENT_ID = data.client_id
        CLIENT_SECRET = secret as string
        DRIVE_ID = data.drive_id
        TEMPLATE_PATH = data.invoice_template_path || '/FLOX/Templates/Briefkopf_naf.docx'
        ROOT_RESTRICTION = data.root_restriction || ''
        cfgLoadedAt = Date.now()
        return
      }
    }
  } catch (_e) { /* Fallback auf Env */ }
  TENANT_ID = Deno.env.get('GRAPH_TENANT_ID') ?? ''
  CLIENT_ID = Deno.env.get('GRAPH_CLIENT_ID') ?? ''
  CLIENT_SECRET = Deno.env.get('GRAPH_CLIENT_SECRET') ?? ''
  DRIVE_ID = Deno.env.get('GRAPH_DRIVE_ID') ?? ''
  TEMPLATE_PATH = Deno.env.get('GRAPH_INVOICE_TEMPLATE_PATH') ?? '/FLOX/Templates/Briefkopf_naf.docx'
  ROOT_RESTRICTION = ''
  cfgLoadedAt = Date.now()
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// Service-Role oder angemeldeter Nutzer (ohne Rolle "Lesezugriff")
async function authenticate(req: Request): Promise<void> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) throw new HttpError(401, 'Nicht authentifiziert')
  if (SERVICE_KEY && timingSafeEqual(token, SERVICE_KEY)) return
  const callerClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data: { user }, error } = await callerClient.auth.getUser()
  if (error || !user) throw new HttpError(401, 'Nicht authentifiziert')
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const { data: roleRows } = await admin.from('user_roles').select('roles(name)').eq('user_id', user.id)
  const roles = (roleRows ?? []).map((r: any) => r?.roles?.name)
  if (roles.includes('Lesezugriff')) throw new HttpError(403, 'Keine Berechtigung')
}

function safePath(p: string): string {
  if (p.length > 400 || /[\u0000-\u001f\\<>:"|?*]/.test(p)) throw new HttpError(400, 'Ungültiger Pfad')
  const parts = p.split('/').filter(Boolean)
  if (parts.some(x => x === '.' || x === '..')) throw new HttpError(400, 'Ungültiger Pfad')
  const norm = parts.length ? '/' + parts.join('/') : ''
  if (ROOT_RESTRICTION && norm && norm !== ROOT_RESTRICTION && !norm.startsWith(ROOT_RESTRICTION + '/')) {
    throw new HttpError(403, 'Pfad liegt außerhalb des freigegebenen Wurzelordners')
  }
  return norm
}

function safeFileName(n: string): string {
  if (!n || n.length > 200 || /[\u0000-\u001f\\/<>:"|?*]/.test(n) || n.includes('..')) throw new HttpError(400, 'Ungültiger Dateiname')
  return n
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// ─── Typen ────────────────────────────────────────────────────────────────────
interface DocumentItem {
  position: number
  description: string
  quantity: number
  gross_unit_price: number
  vat_rate: number
}

interface ContactCommunication {
  comm_type: string
  value: string
  label?: string | null
  is_primary?: boolean
}

interface Contact {
  first_name?: string | null
  last_name?: string | null
  company_name?: string | null
  is_company?: boolean
  salutation_id?: string | null
  contact_addresses?: Array<{
    street?: string | null
    street_number?: string | null
    postal_code?: string | null
    city?: string | null
    country?: string | null
    is_primary?: boolean
  }>
  contact_communications?: ContactCommunication[]
}

interface DocumentData {
  document_number: string
  date: string
  service_period_from?: string | null
  service_period_to?: string | null
  subject_line2?: string | null
  document_type: {
    name: string
    einleitungssatz?: string | null
    schlusssatz?: string | null
  }
  contact: Contact | null
}

interface FirmaData {
  name: string
  ustid?: string | null
  bankname?: string | null
  iban?: string | null
  bic?: string | null
  geschaeftsfuehrer?: string | null
}

interface RequestPayload {
  document: DocumentData
  items: DocumentItem[]
  firma: FirmaData
  folderUrl?: string | null
  folderPath?: string | null
  fileName: string
  klauselnActive?: boolean
  klauseln?: Array<{ bezeichnung: string; inhalt: string }>
}

// ─── Graph Token ──────────────────────────────────────────────────────────────
async function getGraphToken(): Promise<string> {
  const url = `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    scope: 'https://graph.microsoft.com/.default',
  })
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })
  if (!res.ok) throw new Error(`Token-Fehler: ${await res.text()}`)
  const data = await res.json()
  return data.access_token
}

// ─── Template von OneDrive laden ──────────────────────────────────────────────
async function loadTemplate(token: string): Promise<Uint8Array> {
  const url = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${TEMPLATE_PATH}:/content`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    throw new Error(`Template konnte nicht geladen werden (${TEMPLATE_PATH}): ${await res.text()}`)
  }
  const buf = await res.arrayBuffer()
  return new Uint8Array(buf)
}

// ─── Hilfsfunktionen ──────────────────────────────────────────────────────────
function fmtDate(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = iso.split('T')[0].split('-')
  return `${d[2]}.${d[1]}.${d[0]}`
}

function fmtMoney(val: number): string {
  return val.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

// ─── OOXML-Bausteine ──────────────────────────────────────────────────────────

// Gemeinsamer pPr-Block (passend zum Template-Stil)
const basePPr = `<w:pPr><w:tabs><w:tab w:val="center" w:leader="none" w:pos="1560"/></w:tabs><w:spacing w:after="0" w:line="276" w:lineRule="auto"/><w:ind w:right="1191"/><w:jc w:val="both"/><w:rPr><w:rFonts w:ascii="Arial" w:cs="Arial" w:eastAsia="Arial" w:hAnsi="Arial"/><w:color w:val="000000"/></w:rPr></w:pPr>`

function run(text: string, bold = false): string {
  const b = bold ? '<w:b/><w:bCs/>' : ''
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${b}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
}

function para(content: string, pPr = basePPr): string {
  return `<w:p>${pPr}${content}</w:p>`
}

function emptyPara(): string {
  return `<w:p>${basePPr}</w:p>`
}

// ─── Adressblock ─────────────────────────────────────────────────────────────
function buildAdresse(contact: Contact | null): string {
  if (!contact) return para(run(''))
  const lines: string[] = []

  if (contact.is_company && contact.company_name) {
    lines.push(contact.company_name)
  } else {
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ')
    if (name) lines.push(name)
    if (contact.company_name) lines.push(contact.company_name)
  }

  const addr = contact.contact_addresses?.find(a => a.is_primary) ?? contact.contact_addresses?.[0]
  if (addr) {
    const street = [addr.street, addr.street_number].filter(Boolean).join(' ')
    if (street) lines.push(street)
    const city = [addr.postal_code, addr.city].filter(Boolean).join(' ')
    if (city) lines.push(city)
    if (addr.country && addr.country !== 'Deutschland') lines.push(addr.country)
  }

  if (lines.length === 0) return para(run(''))
  return lines.map(l => para(run(l))).join('')
}

// ─── Anrede ───────────────────────────────────────────────────────────────────
// Hilfsfunktion: Kommunikationseintrag eines bestimmten Typs finden
function getCommValue(contact: Contact | null, type: string): string | null {
  if (!contact?.contact_communications) return null
  const entry = contact.contact_communications.find(c => c.comm_type === type)
  return entry?.value?.trim() || null
}

function buildAnrede(contact: Contact | null): string {
  // Zuerst: individuelle Anrede aus Kommunikationseinträgen
  const custom = getCommValue(contact, 'anrede')
  if (custom) return para(run(esc(custom)))

  // Fallback: automatisch berechnet
  if (!contact || contact.is_company) {
    return para(run('Sehr geehrte Damen und Herren,'))
  }
  if (contact.first_name || contact.last_name) {
    const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ')
    return para(run(`Sehr geehrte/r ${esc(name)},`))
  }
  if (contact.company_name) {
    return para(run(`Sehr geehrte Damen und Herren,`))
  }
  return para(run('Sehr geehrte Damen und Herren,'))
}

function runUnderline(text: string): string {
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:u w:val="single"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`
}

function buildKlauseln(
  klauseln: Array<{ bezeichnung: string; inhalt: string }> | undefined,
  active: boolean | undefined,
): string {
  if (!active || !klauseln || klauseln.length === 0) return emptyPara()
  return klauseln.map(k =>
    para(runUnderline(k.bezeichnung)) +
    para(run(k.inhalt)) +
    emptyPara()
  ).join('')
}

function buildGrussformel(contact: Contact | null): string {
  // Zuerst: individuelle Grußformel aus Kommunikationseinträgen
  const custom = getCommValue(contact, 'grussformel')
  if (custom) return para(run(esc(custom)))
  // Standard
  return para(run('Mit freundlichen Grüßen'))
}

// ─── Bankverbindung ───────────────────────────────────────────────────────────
function buildBankverbindung(firma: FirmaData, doc: DocumentData): string {
  // Nur anzeigen wenn IBAN vorhanden
  if (!firma.iban) return emptyPara()
  const lines: string[] = [
    `IBAN: ${firma.iban}`,
    `Verwendungszweck: ${doc.document_number}`,
  ]
  return lines.map(l => para(run(esc(l)))).join('')
}

// ─── Einleitungssatz / Schlusssatz ────────────────────────────────────────────
// Freie Texte pro Belegtyp; leer → leerer Absatz (Platzhalter bleibt harmlos)

function buildEinleitungssatz(doc: DocumentData): string {
  const text = doc.document_type.einleitungssatz?.trim() ?? ''
  if (!text) return emptyPara()
  // Mehrzeilige Texte (mit \n) als separate Absätze
  return text.split('\n').map(line => para(run(esc(line.trim())))).join('')
}

function buildSchlusssatz(doc: DocumentData, firma: FirmaData): string {
  const text = doc.document_type.schlusssatz?.trim() ?? ''
  if (text) {
    return text.split('\n').map(line => para(run(esc(line.trim())))).join('')
  }
  // Fallback: altes Verhalten (Zahlungshinweis bzw. Angebotsgültigkeit)
  return buildZahlungshinweis(doc, firma)
}

// ─── Betreff ──────────────────────────────────────────────────────────────────
function buildBetreff(doc: DocumentData): string {
  const isRe   = doc.document_type.name === 'Rechnung'
  const line1  = `${isRe ? 'Rechnung' : 'Angebot'} ${doc.document_number}`
  const line2  = doc.subject_line2?.trim() ?? ''
  if (line2) {
    return para(run(esc(line1), true)) + para(run(esc(line2), true))
  }
  return para(run(esc(line1), true))
}

// ─── Re-Daten ─────────────────────────────────────────────────────────────────
function buildReDaten(doc: DocumentData): string {
  // Belegnummer entfällt (steht schon im Betreff)
  const lines: string[] = []
  lines.push(`Datum: ${fmtDate(doc.date)}`)
  if (doc.service_period_from || doc.service_period_to) {
    const from = fmtDate(doc.service_period_from)
    const to   = fmtDate(doc.service_period_to)
    if (from && to) lines.push(`Leistungszeitraum: ${from} – ${to}`)
    else if (from)  lines.push(`Leistungszeitraum ab: ${from}`)
    else if (to)    lines.push(`Leistungszeitraum bis: ${to}`)
  }
  return lines.map(l => para(run(l))).join('')
}

// ─── Positionen-Tabelle ───────────────────────────────────────────────────────
function buildPositionenTabelle(items: DocumentItem[]): string {
  // Spaltenbreiten in Twips (1/1440 Zoll): Pos | Beschreibung | Menge | EP | GP
  const cols = [600, 4720, 600, 1400, 1400]
  const totalW = cols.reduce((a, b) => a + b, 0)

  function tcell(
    text: string,
    width: number,
    opts: { bold?: boolean; align?: 'left' | 'center' | 'right'; fill?: string } = {}
  ): string {
    const { bold = false, align = 'left', fill } = opts
    const jc  = align === 'right' ? 'right' : align === 'center' ? 'center' : 'left'
    const shd = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''
    const b   = bold ? '<w:b/><w:bCs/>' : ''
    return `<w:tc>
      <w:tcPr>
        <w:tcW w:w="${width}" w:type="dxa"/>
        ${shd}
        <w:tcBorders>
          <w:top    w:val="single" w:sz="4" w:space="0" w:color="000000"/>
          <w:left   w:val="single" w:sz="4" w:space="0" w:color="000000"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>
          <w:right  w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        </w:tcBorders>
        <w:tcMar>
          <w:left  w:w="80" w:type="dxa"/>
          <w:right w:w="80" w:type="dxa"/>
        </w:tcMar>
      </w:tcPr>
      <w:p>
        <w:pPr>
          <w:spacing w:after="40" w:before="40"/>
          <w:jc w:val="${jc}"/>
          <w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
        </w:pPr>
        <w:r>
          <w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="18"/><w:szCs w:val="18"/>${b}</w:rPr>
          <w:t xml:space="preserve">${esc(text)}</w:t>
        </w:r>
      </w:p>
    </w:tc>`
  }

  function trow(cells: string): string {
    return `<w:tr>${cells}</w:tr>`
  }

  const headerRow = trow(
    tcell('Pos.',        cols[0], { bold: true, align: 'center', fill: 'D9D9D9' }) +
    tcell('Beschreibung', cols[1], { bold: true, fill: 'D9D9D9' }) +
    tcell('Menge',       cols[2], { bold: true, align: 'center', fill: 'D9D9D9' }) +
    tcell('EP (€)',      cols[3], { bold: true, align: 'right',  fill: 'D9D9D9' }) +
    tcell('GP (€)',      cols[4], { bold: true, align: 'right',  fill: 'D9D9D9' })
  )

  const dataRows = items.map(it => {
    const ep = it.gross_unit_price
    const gp = ep * it.quantity
    return trow(
      tcell(String(it.position),                         cols[0], { align: 'center' }) +
      tcell(it.description,                               cols[1]) +
      tcell(String(it.quantity).replace('.', ','),        cols[2], { align: 'center' }) +
      tcell(fmtMoney(ep),                                 cols[3], { align: 'right' }) +
      tcell(fmtMoney(gp),                                 cols[4], { align: 'right' })
    )
  }).join('')

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalW}" w:type="dxa"/>
      <w:tblBorders>
        <w:top    w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:left   w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:bottom w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:right  w:val="single" w:sz="4" w:space="0" w:color="000000"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid>${cols.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
    ${headerRow}${dataRows}
  </w:tbl>${emptyPara()}`
}

// ─── MwSt-Box ─────────────────────────────────────────────────────────────────
function buildMwstBox(items: DocumentItem[]): string {
  const groups = new Map<number, number>()
  for (const it of items) {
    const netto = (it.gross_unit_price * it.quantity) / (1 + it.vat_rate / 100)
    groups.set(it.vat_rate, (groups.get(it.vat_rate) ?? 0) + netto)
  }
  const bruttoGesamt = items.reduce((s, it) => s + it.gross_unit_price * it.quantity, 0)
  const nettoGesamt  = items.reduce((s, it) => s + (it.gross_unit_price * it.quantity) / (1 + it.vat_rate / 100), 0)
  const mwstGesamt   = bruttoGesamt - nettoGesamt

  const lines: string[] = []
  for (const [rate, netto] of groups.entries()) {
    const mwst = netto * rate / 100
    lines.push(`Nettobetrag (${rate} % MwSt.): ${fmtMoney(netto)} €  |  MwSt.: ${fmtMoney(mwst)} €`)
  }
  if (groups.size > 1) {
    lines.push(`Netto gesamt: ${fmtMoney(nettoGesamt)} €  |  MwSt. gesamt: ${fmtMoney(mwstGesamt)} €`)
  }
  lines.push(`Rechnungsbetrag gesamt: ${fmtMoney(bruttoGesamt)} €`)
  return lines.map((l, i) => para(run(l, i === lines.length - 1))).join('')
}

// ─── Zahlungshinweis ──────────────────────────────────────────────────────────
function buildZahlungshinweis(doc: DocumentData, firma: FirmaData): string {
  if (doc.document_type.name !== 'Rechnung') {
    return para(run('Dieses Angebot ist freibleibend und gilt 30 Tage ab Ausstellungsdatum.'))
  }
  const lines: string[] = [
    'Bitte überweisen Sie den Rechnungsbetrag innerhalb von 14 Tagen auf folgendes Konto:',
  ]
  if (firma.bankname) lines.push(firma.bankname)
  if (firma.iban)     lines.push(`IBAN: ${firma.iban}`)
  if (firma.bic)      lines.push(`BIC: ${firma.bic}`)
  lines.push(`Verwendungszweck: ${doc.document_number}`)
  return lines.map(l => para(run(l))).join('')
}

// ─── DOCX-Template befüllen (ZIP-Manipulation ohne externe Lib) ───────────────
//
// Eine .docx-Datei ist ein ZIP-Archiv. Wir brauchen nur:
//   1. ZIP entpacken  → fflate.unzipSync
//   2. word/document.xml patchen
//   3. ZIP neu packen → fflate.zipSync
//
async function fillTemplate(
  templateBytes: Uint8Array,
  replacements: Map<string, string>
): Promise<Uint8Array> {
  const { unzipSync, zipSync, strToU8, strFromU8 } =
    await import('https://esm.sh/fflate@0.8.2')

  const unzipped = unzipSync(templateBytes)

  const docXmlBytes = unzipped['word/document.xml']
  if (!docXmlBytes) throw new Error('word/document.xml nicht im Template gefunden')

  let xml = strFromU8(docXmlBytes as Uint8Array)

  for (const [placeholder, replacement] of replacements.entries()) {
    // Suche <w:t>{{PH}}</w:t> oder <w:t xml:space="preserve">{{PH}}</w:t>
    let textIdx = xml.indexOf(`<w:t>${placeholder}</w:t>`)
    if (textIdx === -1) textIdx = xml.indexOf(`<w:t xml:space="preserve">${placeholder}</w:t>`)
    if (textIdx === -1) {
      console.warn(`Platzhalter ${placeholder} nicht gefunden — wird übersprungen`)
      continue
    }

    // Rückwärts: Anfang des umgebenden <w:p …>
    let paraStart = xml.lastIndexOf('<w:p ', textIdx)
    if (paraStart === -1) paraStart = xml.lastIndexOf('<w:p>', textIdx)
    if (paraStart === -1) { console.warn(`Absatzbeginn für ${placeholder} nicht gefunden`); continue }

    // Vorwärts: Ende </w:p>
    const paraEnd = xml.indexOf('</w:p>', textIdx)
    if (paraEnd === -1) { console.warn(`Absatzende für ${placeholder} nicht gefunden`); continue }

    xml = xml.slice(0, paraStart) + replacement + xml.slice(paraEnd + 6)
  }

  const newFiles: Record<string, Uint8Array> = {}
  for (const [name, bytes] of Object.entries(unzipped)) {
    newFiles[name] = name === 'word/document.xml'
      ? strToU8(xml)
      : (bytes as Uint8Array)
  }

  return zipSync(newFiles, { level: 6 })
}

// ─── Graph: DOCX hochladen ────────────────────────────────────────────────────
async function uploadDocx(
  token: string,
  content: Uint8Array,
  path: string
): Promise<{ id: string; webUrl: string }> {
  const url = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${path}:/content`
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
    body: content,
  })
  if (!res.ok) throw new Error(`DOCX-Upload fehlgeschlagen: ${await res.text()}`)
  const data = await res.json()
  return { id: data.id, webUrl: data.webUrl }
}

// ─── Graph: DOCX → PDF konvertieren ──────────────────────────────────────────
async function convertToPdf(token: string, itemId: string): Promise<Uint8Array> {
  const url = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/items/${itemId}/content?format=pdf`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'follow',
  })
  if (!res.ok) throw new Error(`PDF-Konvertierung fehlgeschlagen: ${await res.text()}`)
  return new Uint8Array(await res.arrayBuffer())
}

// ─── Graph: PDF hochladen ─────────────────────────────────────────────────────
async function uploadPdf(
  token: string,
  pdfBytes: Uint8Array,
  path: string
): Promise<{ id: string; webUrl: string; downloadUrl: string }> {
  const url = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${path}:/content`
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/pdf',
    },
    body: pdfBytes,
  })
  if (!res.ok) throw new Error(`PDF-Upload fehlgeschlagen: ${await res.text()}`)
  const data = await res.json()
  return {
    id:          data.id,
    webUrl:      data.webUrl,
    downloadUrl: data['@microsoft.graph.downloadUrl'] ?? data.webUrl,
  }
}

// ─── Zielordner aus folderUrl oder folderPath auflösen ────────────────────────
async function resolveFolder(
  token: string,
  folderUrl?: string | null,
  folderPath?: string | null
): Promise<string> {
  if (folderUrl) {
    const metaRes = await fetch(
      `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root?$select=webUrl`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
    const meta = await metaRes.json()
    const rootWebUrl: string = meta.webUrl ?? ''
    if (!rootWebUrl || !folderUrl.startsWith(rootWebUrl)) throw new HttpError(400, 'folderUrl gehört nicht zur verbundenen SharePoint-Bibliothek')
    return safePath(decodeURIComponent(folderUrl.slice(rootWebUrl.length)))
  }
  if (folderPath) {
    return safePath(folderPath)
  }
  return ''
}

// ─── Haupthandler ─────────────────────────────────────────────────────────────
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    await authenticate(req)
    await loadConfig()

    const { document: doc, items, firma, folderUrl, folderPath, fileName: rawFileName, klauselnActive, klauseln } =
      await req.json() as RequestPayload
    const fileName = rawFileName ? safeFileName(rawFileName) : rawFileName

    if (!doc || !items || !firma || !fileName) {
      throw new Error('Fehlende Pflichtfelder: document, items, firma, fileName')
    }

    if (!TENANT_ID || !CLIENT_ID || !CLIENT_SECRET || !DRIVE_ID) {
      throw new Error(`SharePoint nicht konfiguriert: TENANT=${!!TENANT_ID} CLIENT=${!!CLIENT_ID} SECRET=${!!CLIENT_SECRET} DRIVE=${!!DRIVE_ID}`)
    }

    // ── 1. Graph Token ──
    console.log('Schritt 1: Graph Token holen…')
    const token = await getGraphToken()
    console.log('Schritt 1 OK: Token erhalten')

    // ── 2. Template von OneDrive laden ──
    console.log(`Schritt 2: Template laden von ${TEMPLATE_PATH}…`)
    const templateBytes = await loadTemplate(token)
    console.log(`Schritt 2 OK: Template geladen (${templateBytes.length} bytes)`)

    // ── 3. OOXML-Ersetzungen aufbauen ──
    const unterschrift = firma.geschaeftsfuehrer ?? 'Oliver Reetz'

    const replacements = new Map<string, string>([
      ['{{ADRESSE}}',            buildAdresse(doc.contact)],
      ['{{BETREFF}}',            buildBetreff(doc)],
      ['{{RE_DATEN}}',           buildReDaten(doc)],
      ['{{ANREDE}}',             buildAnrede(doc.contact)],
      ['{{EINLEITUNGSSATZ}}',    buildEinleitungssatz(doc)],
      ['{{POSITIONEN_TABELLE}}', buildPositionenTabelle(items)],
      ['{{MWST_BOX}}',           buildMwstBox(items)],
      ['{{BANKVERBINDUNG}}',     buildBankverbindung(firma, doc)],
      ['{{SCHLUSSSATZ}}',        buildSchlusssatz(doc, firma)],
      ['{{GRUSSFORMEL}}',        buildGrussformel(doc.contact)],
      ['{{UNTERSCHRIFT}}',       para(run(unterschrift))],
      ['{{UNTERSCHRIFT_TITEL}}', para(run(firma.name))],
      // Rückwärtskompatibilität – falls noch ein altes Template mit {{ZAHLUNGSHINWEIS}} existiert
      ['{{ZAHLUNGSHINWEIS}}',    buildZahlungshinweis(doc, firma)],
      ['{{KLAUSELN}}',           buildKlauseln(klauseln, klauselnActive)],
    ])

    // ── 4. Template befüllen ──
    const filledDocx = await fillTemplate(templateBytes, replacements)

    // ── 5. Zielordner ermitteln ──
    console.log('Schritt 5: Zielordner ermitteln…')
    const folder = await resolveFolder(token, folderUrl, folderPath)
    console.log(`Schritt 5 OK: Ordner = "${folder}"`)

    // ── 6. Befülltes DOCX temporär hochladen ──
    const docxName = fileName.replace(/\.pdf$/i, '.docx')
    const tempPath = `/FLOX/_temp/${docxName}`
    console.log(`Schritt 6: DOCX hochladen nach ${tempPath}…`)
    const { id: docxId } = await uploadDocx(token, filledDocx, tempPath)
    console.log(`Schritt 6 OK: DOCX-ID = ${docxId}`)

    // ── 7. DOCX → PDF via Graph API ──
    console.log('Schritt 7: DOCX → PDF konvertieren…')
    const pdfBytes = await convertToPdf(token, docxId)
    console.log(`Schritt 7 OK: PDF erhalten (${pdfBytes.length} bytes)`)

    // ── 8. PDF am endgültigen Ort speichern ──
    const pdfPath   = folder ? `${folder}/${fileName}` : `/FLOX/${fileName}`
    console.log(`Schritt 8: PDF hochladen nach ${pdfPath}…`)
    const pdfResult = await uploadPdf(token, pdfBytes, pdfPath)
    console.log(`Schritt 8 OK: PDF-URL = ${pdfResult.webUrl}`)

    // ── 9. Temporäre DOCX löschen ──
    fetch(
      `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/items/${docxId}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
    ).catch(() => { /* nicht kritisch */ })

    // ── 10. Antwort: PDF-URL + base64 für direkten Browser-Download ──
    // Chunked base64-Konvertierung (kein Stack-Overflow bei großen PDFs)
    let binary = ''
    const chunkSize = 8192
    for (let i = 0; i < pdfBytes.length; i += chunkSize) {
      binary += String.fromCharCode(...pdfBytes.subarray(i, i + chunkSize))
    }
    const pdfBase64 = btoa(binary)

    return new Response(
      JSON.stringify({
        success:     true,
        webUrl:      pdfResult.webUrl,
        downloadUrl: pdfResult.downloadUrl,
        pdfBase64,
        fileName,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )

  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error('generate-invoice-docx Fehler:', msg)
    return new Response(
      JSON.stringify({ success: false, error: msg }),
      { status: err instanceof HttpError ? err.status : 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
