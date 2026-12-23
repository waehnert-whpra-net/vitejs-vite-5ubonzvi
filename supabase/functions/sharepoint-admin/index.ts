// supabase/functions/sharepoint-admin/index.ts
// Verwaltung der SharePoint-Verbindung – ausschließlich für Super-Admins.
//
// Aktionen (POST { action, payload }):
//   getConfig      – Konfiguration lesen (Secret wird NIE zurückgegeben, nur ob eines gesetzt ist)
//   saveConfig     – Konfiguration speichern (Zugangsdaten werden vorher gegen Microsoft getestet)
//   testConnection – gespeicherte Verbindung prüfen
//   checkFolders   – benötigte Verzeichnisse prüfen
//   createFolders  – fehlende Verzeichnisse anlegen (löscht/überschreibt nie etwas)
//   getLog         – Änderungsprotokoll
//
// Sicherheit:
//   * JWT wird serverseitig geprüft, Rolle "Super-Admin" wird in der DB geprüft (nicht nur im UI)
//   * Secret liegt im Supabase Vault; Zugriff nur über service_role-Funktionen
//   * Eingaben werden streng validiert (GUIDs, nur *.sharepoint.com, Pfade ohne ".."), kein SSRF
//   * Jede Aktion wird unveränderlich protokolliert (ohne Secrets)
//   * Fehlermeldungen von Microsoft werden gekürzt weitergegeben
//
// Dashboard-Deployment: Diese Datei ist eigenständig (keine _shared-Imports).

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!
const APP_URL = Deno.env.get('APP_URL') ?? 'https://flox.natureandfriends.de'

// Erlaubte Ursprünge (Browser). Weitere per ALLOWED_ORIGINS (kommagetrennt).
const ALLOWED_ORIGINS = new Set<string>([
  APP_URL,
  'https://flox-natureandfriends.web.app',
  'https://flox-natureandfriends.firebaseapp.com',
  'http://localhost:5173',
  ...(Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map(s => s.trim()).filter(Boolean),
])

function corsFor(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? ''
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin) ? origin : APP_URL,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

// ─── Validierung ──────────────────────────────────────────────────────────────
const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/

function validGuid(v: unknown, label: string): string {
  const s = String(v ?? '').trim()
  if (!GUID_RE.test(s)) throw new HttpError(400, `${label} muss eine GUID sein (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)`)
  return s.toLowerCase()
}

// Nur https://<name>.sharepoint.com[/sites|teams/<name>] – verhindert Umleitungen auf fremde Hosts
function validSiteUrl(v: unknown): { normalized: string; host: string; path: string } {
  let u: URL
  try { u = new URL(String(v ?? '').trim()) } catch { throw new HttpError(400, 'Site-URL ungültig') }
  if (u.protocol !== 'https:') throw new HttpError(400, 'Site-URL muss mit https:// beginnen')
  if (u.username || u.password || u.port) throw new HttpError(400, 'Site-URL darf keine Zugangsdaten oder Ports enthalten')
  if (!/^[a-z0-9-]+\.sharepoint\.com$/i.test(u.hostname)) throw new HttpError(400, 'Site-URL muss auf *.sharepoint.com zeigen')
  const path = u.pathname.replace(/\/+$/, '')
  if (path && !/^\/(sites|teams)\/[A-Za-z0-9._~%-]+$/.test(path)) {
    throw new HttpError(400, 'Site-URL muss die Form https://firma.sharepoint.com/sites/Name haben')
  }
  return { normalized: `https://${u.hostname.toLowerCase()}${path}`, host: u.hostname.toLowerCase(), path }
}

// Drive-Pfad: beginnt mit "/", keine "..", keine Steuer-/Sonderzeichen
function validPath(v: unknown, label: string, allowEmpty = true): string {
  const raw = String(v ?? '').trim()
  if (!raw) {
    if (allowEmpty) return ''
    throw new HttpError(400, `${label} fehlt`)
  }
  if (raw.length > 300 || /[\u0000-\u001f\\<>:"|?*#%]/.test(raw)) throw new HttpError(400, `${label} enthält ungültige Zeichen`)
  const parts = raw.split('/').filter(Boolean)
  if (parts.some(p => p === '.' || p === '..' || p !== p.trim() || p.endsWith('.'))) {
    throw new HttpError(400, `${label} ist ungültig`)
  }
  return '/' + parts.join('/')
}

function validSecret(v: unknown): string {
  const s = String(v ?? '')
  if (s.length < 8 || s.length > 256 || /[\s\u0000-\u001f]/.test(s)) {
    throw new HttpError(400, 'Client-Secret ungültig (8–256 Zeichen, keine Leerzeichen)')
  }
  return s
}

// ─── Microsoft Graph ──────────────────────────────────────────────────────────
const shortErr = (v: unknown) => String(v ?? '').split(/[\r\n]/)[0].slice(0, 220)

async function getToken(tenant: string, client: string, secret: string): Promise<string> {
  const res = await fetch(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: client,
      client_secret: secret,
      scope: 'https://graph.microsoft.com/.default',
    }).toString(),
  })
  if (!res.ok) {
    const j = await res.json().catch(() => null)
    throw new HttpError(400, `Anmeldung bei Microsoft fehlgeschlagen: ${shortErr(j?.error_description ?? j?.error ?? res.status)}`)
  }
  return (await res.json()).access_token
}

async function graph(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
  })
  const json = await res.json().catch(() => null)
  return { ok: res.ok, status: res.status, json }
}

const encPath = (p: string) => p.split('/').filter(Boolean).map(encodeURIComponent).join('/')

// Prüft Anmeldung → Site → Standard-Dokumentbibliothek → Lesezugriff
async function testGraph(tenant: string, client: string, secret: string, siteUrl: string) {
  const token = await getToken(tenant, client, secret)
  const { host, path } = validSiteUrl(siteUrl)
  const siteRes = await graph(token, `/sites/${host}${path ? ':' + path : ''}?$select=id,displayName,webUrl`)
  if (!siteRes.ok) {
    throw new HttpError(400, `Site nicht erreichbar (${siteRes.status}): ${shortErr(siteRes.json?.error?.message)}. Hat die App Zugriff auf diese Site (Berechtigung Sites.Selected bzw. Files.ReadWrite.All)?`)
  }
  const driveRes = await graph(token, `/sites/${siteRes.json.id}/drive?$select=id,name,webUrl`)
  if (!driveRes.ok) {
    throw new HttpError(400, `Dokumentbibliothek nicht erreichbar (${driveRes.status}): ${shortErr(driveRes.json?.error?.message)}`)
  }
  const rootRes = await graph(token, `/drives/${driveRes.json.id}/root/children?$top=1&$select=id`)
  if (!rootRes.ok) {
    throw new HttpError(400, `Kein Lesezugriff auf die Bibliothek (${rootRes.status}): ${shortErr(rootRes.json?.error?.message)}`)
  }
  return {
    token,
    siteName: String(siteRes.json.displayName ?? ''),
    driveId: String(driveRes.json.id),
    driveName: String(driveRes.json.name ?? ''),
    driveWebUrl: String(driveRes.json.webUrl ?? ''),
  }
}

// ─── Benötigte Verzeichnisse (aus den App-Einstellungen) ──────────────────────
const FOLDER_SETTINGS: Array<{ key: string; label: string; fallback: string | null }> = [
  { key: 'default_template_folder',         label: 'Vorlagen',                fallback: '/FLOX/Templates' },
  { key: 'default_documents_folder',        label: 'Dokumente',               fallback: '/FLOX/Dokumente' },
  { key: 'default_belege_folder',           label: 'Belege',                  fallback: '/FLOX/Belege' },
  { key: 'default_belege_folder_eingang',   label: 'Belege – Eingangsrechnungen', fallback: '/FLOX/Belege/Eingangsrechnungen' },
  { key: 'default_belege_folder_ausgang',   label: 'Belege – Ausgangsrechnungen', fallback: '/FLOX/Belege/Ausgangsrechnungen' },
  { key: 'default_belege_folder_sonstiges', label: 'Belege – Sonstiges',      fallback: '/FLOX/Belege/Sonstiges' },
  { key: 'documents_folder_angebot',        label: 'Angebote (PDF)',          fallback: null },
  { key: 'documents_folder_rechnung',       label: 'Rechnungen (PDF)',        fallback: null },
]

async function requiredFolders(admin: any, restriction: string) {
  const { data } = await admin.from('app_settings').select('key, value').in('key', FOLDER_SETTINGS.map(f => f.key))
  const values: Record<string, string | null> = {}
  for (const r of data ?? []) values[r.key] = r.value
  const out: Array<{ key: string; label: string; path: string; blocked?: string }> = []
  const seen = new Set<string>()
  for (const f of FOLDER_SETTINGS) {
    const raw = (values[f.key] ?? '').trim() || f.fallback
    if (!raw) continue
    let path: string
    try { path = validPath(raw, f.label, false) } catch { out.push({ key: f.key, label: f.label, path: raw, blocked: 'ungültiger Pfad' }); continue }
    if (seen.has(path)) continue
    seen.add(path)
    const outside = restriction && !(path === restriction || path.startsWith(restriction + '/'))
    out.push({ key: f.key, label: f.label, path, ...(outside ? { blocked: `außerhalb des Wurzelordners ${restriction}` } : {}) })
  }
  return out
}

async function folderExists(token: string, driveId: string, path: string) {
  const r = await graph(token, `/drives/${driveId}/root:/${encPath(path)}?$select=id,folder`)
  return r.ok && !!r.json?.folder
}

async function ensureFolder(token: string, driveId: string, path: string): Promise<string[]> {
  const created: string[] = []
  const parts = path.split('/').filter(Boolean)
  let current = ''
  for (const name of parts) {
    const next = `${current}/${name}`
    if (!(await folderExists(token, driveId, next))) {
      const url = current
        ? `/drives/${driveId}/root:/${encPath(current)}:/children`
        : `/drives/${driveId}/root/children`
      const r = await graph(token, url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
      })
      if (!r.ok && r.json?.error?.code !== 'nameAlreadyExists') {
        throw new HttpError(400, `Ordner ${next} konnte nicht angelegt werden (${r.status}): ${shortErr(r.json?.error?.message)}`)
      }
      if (r.ok) created.push(next)
    }
    current = next
  }
  return created
}

// ─── Hilfen ───────────────────────────────────────────────────────────────────
async function loadSettings(admin: any) {
  const { data, error } = await admin.from('sharepoint_settings').select('*').eq('id', 1).maybeSingle()
  if (error) throw new HttpError(500, `Einstellungen konnten nicht gelesen werden – wurde die Migration 20261223_sharepoint_settings.sql ausgeführt? (${shortErr(error.message)})`)
  return data ?? {}
}

async function readSecret(admin: any): Promise<string> {
  const { data } = await admin.rpc('sharepoint_read_secret')
  return (data as string) ?? ''
}

function publicConfig(s: any) {
  return {
    tenantId: s.tenant_id ?? '',
    clientId: s.client_id ?? '',
    secretSet: !!s.client_secret_id,
    secretExpiresOn: s.secret_expires_on ?? '',
    siteUrl: s.site_url ?? '',
    driveId: s.drive_id ?? '',
    driveWebUrl: s.drive_web_url ?? '',
    senderEmail: s.sender_email ?? '',
    rootRestriction: s.root_restriction ?? '',
    invoiceTemplatePath: s.invoice_template_path ?? '/FLOX/Templates/Briefkopf_naf.docx',
    verifiedAt: s.verified_at ?? null,
    verifiedByName: s.verified_by_name ?? '',
    updatedAt: s.updated_at ?? null,
    updatedByName: s.updated_by_name ?? '',
  }
}

// ─── Handler ──────────────────────────────────────────────────────────────────
serve(async (req) => {
  const cors = corsFor(req)
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ success: false, error: 'Nur POST erlaubt' }, 405)

  try {
    // 1. Aufrufer authentifizieren (echter Nutzer, nicht der öffentliche anon-Key)
    const authHeader = req.headers.get('authorization') ?? ''
    const callerClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } })
    const { data: { user }, error: authError } = await callerClient.auth.getUser()
    if (authError || !user) throw new HttpError(401, 'Nicht authentifiziert')

    // 2. Super-Admin-Rolle in der Datenbank prüfen
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    const { data: roleRows, error: roleError } = await admin.from('user_roles').select('roles(name)').eq('user_id', user.id)
    if (roleError) throw new HttpError(500, 'Rollenprüfung fehlgeschlagen')
    if (!(roleRows ?? []).some((r: any) => r?.roles?.name === 'Super-Admin')) {
      throw new HttpError(403, 'Keine Berechtigung (Super-Admin erforderlich)')
    }

    const { action, payload = {} } = await req.json()
    const callerName = user.email ?? user.id
    const audit = (act: string, details: Record<string, unknown> = {}) =>
      admin.from('sharepoint_audit_log').insert({ user_id: user.id, user_email: user.email, action: act, details })

    switch (action) {
      case 'getConfig': {
        const s = await loadSettings(admin)
        return json({ success: true, config: publicConfig(s) })
      }

      case 'saveConfig': {
        const cur = await loadSettings(admin)
        const tenantId = validGuid(payload.tenantId, 'Mandanten-ID (Tenant)')
        const clientId = validGuid(payload.clientId, 'Anwendungs-ID (Client)')
        const site = validSiteUrl(payload.siteUrl)
        const senderEmail = String(payload.senderEmail ?? '').trim()
        if (senderEmail && !EMAIL_RE.test(senderEmail)) throw new HttpError(400, 'Absender-E-Mail ungültig')
        const rootRestriction = validPath(payload.rootRestriction, 'Wurzelordner')
        const templatePath = validPath(payload.invoiceTemplatePath || '/FLOX/Templates/Briefkopf_naf.docx', 'Vorlagenpfad', false)
        const expires = String(payload.secretExpiresOn ?? '').trim()
        if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) throw new HttpError(400, 'Ablaufdatum ungültig')

        const newSecret = payload.clientSecret ? validSecret(payload.clientSecret) : ''
        const secret = newSecret || await readSecret(admin)
        if (!secret) throw new HttpError(400, 'Bitte ein Client-Secret eingeben')

        const credentialsChanged =
          !!newSecret || tenantId !== cur.tenant_id || clientId !== cur.client_id ||
          site.normalized !== cur.site_url || !cur.drive_id

        let driveId = cur.drive_id as string | null
        let driveWebUrl = cur.drive_web_url as string | null
        let verified: { siteName?: string; driveName?: string } = {}
        let verifiedAt = cur.verified_at as string | null
        let verifiedBy = cur.verified_by_name as string | null

        if (credentialsChanged) {
          // Erst testen, dann speichern – ein Tippfehler legt so nie den Betrieb lahm
          const t = await testGraph(tenantId, clientId, secret, site.normalized)
          driveId = t.driveId
          driveWebUrl = t.driveWebUrl
          verified = { siteName: t.siteName, driveName: t.driveName }
          verifiedAt = new Date().toISOString()
          verifiedBy = callerName
          if (newSecret) {
            const { error } = await admin.rpc('sharepoint_store_secret', { p_secret: newSecret })
            if (error) throw new HttpError(500, `Secret konnte nicht im Vault gespeichert werden: ${shortErr(error.message)}`)
          }
        }

        const { error: upErr } = await admin.from('sharepoint_settings').update({
          tenant_id: tenantId,
          client_id: clientId,
          site_url: site.normalized,
          drive_id: driveId,
          drive_web_url: driveWebUrl,
          sender_email: senderEmail || null,
          root_restriction: rootRestriction || null,
          invoice_template_path: templatePath,
          secret_expires_on: expires || null,
          verified_at: verifiedAt,
          verified_by_name: verifiedBy,
          updated_at: new Date().toISOString(),
          updated_by_name: callerName,
        }).eq('id', 1)
        if (upErr) throw new HttpError(500, `Speichern fehlgeschlagen: ${shortErr(upErr.message)}`)

        // Protokoll: nur Feldnamen / Nicht-geheime Werte
        const changed: string[] = []
        if (tenantId !== cur.tenant_id) changed.push('tenant_id')
        if (clientId !== cur.client_id) changed.push('client_id')
        if (newSecret) changed.push('client_secret')
        if (site.normalized !== cur.site_url) changed.push('site_url')
        if ((senderEmail || null) !== (cur.sender_email ?? null)) changed.push('sender_email')
        if ((rootRestriction || null) !== (cur.root_restriction ?? null)) changed.push('root_restriction')
        if (templatePath !== cur.invoice_template_path) changed.push('invoice_template_path')
        if ((expires || null) !== (cur.secret_expires_on ?? null)) changed.push('secret_expires_on')
        await audit('config_saved', {
          changed,
          site_url: site.normalized,
          tested: credentialsChanged,
          ...verified,
        })

        const fresh = await loadSettings(admin)
        return json({ success: true, config: publicConfig(fresh), verified })
      }

      case 'testConnection': {
        const s = await loadSettings(admin)
        const secret = await readSecret(admin)
        if (!s.tenant_id || !s.client_id || !s.site_url || !secret) throw new HttpError(400, 'Verbindung ist noch nicht vollständig konfiguriert')
        try {
          const t = await testGraph(s.tenant_id, s.client_id, secret, s.site_url)
          await admin.from('sharepoint_settings').update({
            drive_id: t.driveId, drive_web_url: t.driveWebUrl,
            verified_at: new Date().toISOString(), verified_by_name: callerName,
          }).eq('id', 1)
          await audit('connection_test', { ok: true, site: t.siteName, library: t.driveName })
          return json({ success: true, siteName: t.siteName, driveName: t.driveName })
        } catch (err) {
          await audit('connection_test', { ok: false, error: shortErr((err as Error).message) })
          throw err
        }
      }

      case 'checkFolders':
      case 'createFolders': {
        const s = await loadSettings(admin)
        const secret = await readSecret(admin)
        if (!s.tenant_id || !s.client_id || !s.drive_id || !secret) throw new HttpError(400, 'Verbindung ist noch nicht vollständig konfiguriert')
        const token = await getToken(s.tenant_id, s.client_id, secret)
        const restriction = s.root_restriction ?? ''
        const folders = await requiredFolders(admin, restriction)

        const results = await Promise.all(folders.map(async f => ({
          ...f,
          exists: f.blocked ? false : await folderExists(token, s.drive_id, f.path),
        })))

        // Vorlagendatei prüfen (kann nicht automatisch angelegt werden)
        const tpl = validPath(s.invoice_template_path || '/FLOX/Templates/Briefkopf_naf.docx', 'Vorlagenpfad', false)
        const tplRes = await graph(token, `/drives/${s.drive_id}/root:/${encPath(tpl)}?$select=id,file`)
        const template = { path: tpl, exists: tplRes.ok && !!tplRes.json?.file }

        if (action === 'checkFolders') {
          await audit('folders_checked', { missing: results.filter(r => !r.exists && !r.blocked).map(r => r.path) })
          return json({ success: true, folders: results, template })
        }

        const created: string[] = []
        for (const r of results) {
          if (r.exists || r.blocked) continue
          created.push(...await ensureFolder(token, s.drive_id, r.path))
        }
        await audit('folders_created', { created })
        const after = await Promise.all(folders.map(async f => ({
          ...f,
          exists: f.blocked ? false : await folderExists(token, s.drive_id, f.path),
        })))
        return json({ success: true, created, folders: after, template })
      }

      case 'getLog': {
        const limit = Math.min(Math.max(parseInt(payload.limit) || 50, 1), 200)
        const { data, error } = await admin.from('sharepoint_audit_log')
          .select('id, at, user_email, action, details').order('at', { ascending: false }).limit(limit)
        if (error) throw new HttpError(500, shortErr(error.message))
        return json({ success: true, log: data ?? [] })
      }

      default:
        throw new HttpError(400, 'Unbekannte Aktion')
    }
  } catch (err) {
    if (err instanceof HttpError) return json({ success: false, error: err.message }, err.status)
    console.error('sharepoint-admin error:', err)
    return json({ success: false, error: 'Interner Fehler' }, 500)
  }
})
