// supabase/functions/graph-service/index.ts
// Generischer Microsoft Graph API Service
//
// Konfiguration: Super-Admin-Seite "SharePoint" in FLOX (Tabelle sharepoint_settings + Vault).
// Fallback (solange dort nichts hinterlegt ist): Umgebungsvariablen GRAPH_TENANT_ID, GRAPH_CLIENT_ID,
// GRAPH_CLIENT_SECRET, GRAPH_DRIVE_ID, GRAPH_SENDER_EMAIL.
//
// Sicherheit:
//   * Aufrufer muss angemeldet sein (Nutzer-JWT) oder die interne Service-Role nutzen. Der öffentliche
//     anon-Key reicht NICHT.
//   * Mailversand nur intern (Service-Role); Lesezugriff-Rolle darf nichts schreiben
//   * Pfade/Dateinamen werden validiert (kein "..", keine Sonderzeichen); optional Wurzelordner-Beschränkung
//   * Diagnose-Aktionen (debugFile, listSite) wurden entfernt
//
// Dashboard-Deployment: Datei ist eigenständig.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

let TENANT_ID = ''
let CLIENT_ID = ''
let CLIENT_SECRET = ''
let SENDER_EMAIL = ''
let DRIVE_ID = ''
let ROOT_RESTRICTION = ''
let cfgLoadedAt = 0

// Konfiguration laden: zuerst Datenbank (Vault), sonst Umgebungsvariablen. 30 s Cache.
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
        SENDER_EMAIL = data.sender_email || Deno.env.get('GRAPH_SENDER_EMAIL') || ''
        ROOT_RESTRICTION = data.root_restriction || ''
        cfgLoadedAt = Date.now()
        return
      }
    }
  } catch (_e) { /* Fallback auf Env */ }
  TENANT_ID = Deno.env.get('GRAPH_TENANT_ID') ?? ''
  CLIENT_ID = Deno.env.get('GRAPH_CLIENT_ID') ?? ''
  CLIENT_SECRET = Deno.env.get('GRAPH_CLIENT_SECRET') ?? ''
  SENDER_EMAIL = Deno.env.get('GRAPH_SENDER_EMAIL') ?? ''
  DRIVE_ID = Deno.env.get('GRAPH_DRIVE_ID') ?? ''
  ROOT_RESTRICTION = ''
  cfgLoadedAt = Date.now()
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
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

type Caller = { kind: 'service' } | { kind: 'user'; id: string; roles: string[] }

// Aufrufer prüfen: Service-Role (interne Functions) oder echter angemeldeter Nutzer
async function authenticate(req: Request): Promise<Caller> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
  if (!token) throw new HttpError(401, 'Nicht authentifiziert')
  if (SERVICE_KEY && timingSafeEqual(token, SERVICE_KEY)) return { kind: 'service' }
  const callerClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: `Bearer ${token}` } } })
  const { data: { user }, error } = await callerClient.auth.getUser()
  if (error || !user) throw new HttpError(401, 'Nicht authentifiziert')
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
  const { data: roleRows } = await admin.from('user_roles').select('roles(name)').eq('user_id', user.id)
  const roles = (roleRows ?? []).map((r: any) => r?.roles?.name).filter(Boolean) as string[]
  return { kind: 'user', id: user.id, roles }
}

// Pfad validieren: kein "..", keine Steuer-/Sonderzeichen, optional Wurzelordner-Beschränkung
function safePath(p: unknown): string {
  if (p === undefined || p === null || p === '') return ROOT_RESTRICTION
  if (typeof p !== 'string' || p.length > 400 || /[\u0000-\u001f\\<>:"|?*]/.test(p)) throw new HttpError(400, 'Ungültiger Pfad')
  const parts = p.split('/').filter(Boolean)
  if (parts.some(x => x === '.' || x === '..')) throw new HttpError(400, 'Ungültiger Pfad')
  const norm = parts.length ? '/' + parts.join('/') : ''
  if (ROOT_RESTRICTION) {
    if (!norm) return ROOT_RESTRICTION
    if (norm !== ROOT_RESTRICTION && !norm.startsWith(ROOT_RESTRICTION + '/')) throw new HttpError(403, 'Pfad liegt außerhalb des freigegebenen Wurzelordners')
  }
  return norm
}

// Datei-/Ordnername: ein einzelnes Segment
function safeName(n: unknown): string {
  if (typeof n !== 'string' || !n.trim() || n.length > 200 || /[\u0000-\u001f\\/<>:"|?*]/.test(n) || n === '.' || n === '..' || n.includes('..')) {
    throw new HttpError(400, 'Ungültiger Datei- oder Ordnername')
  }
  return n
}

// ─── Token holen (Client Credentials Flow) ───────────────────────────────────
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

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Token-Fehler: ${err}`)
  }

  const data = await res.json()
  return data.access_token
}

// ─── Datei aus OneDrive/SharePoint lesen (als ArrayBuffer) ──────────────────
async function readFile(token: string, driveItemPath: string): Promise<ArrayBuffer> {
  // driveItemPath z.B. "/FLOX/Templates/Mietvertrag.docx"
  const url = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${driveItemPath}:/content`
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Datei lesen fehlgeschlagen: ${err}`)
  }

  return res.arrayBuffer()
}

// ─── Datei in OneDrive/SharePoint hochladen ───────────────────────────────────
async function uploadFile(
  token: string,
  driveItemPath: string,
  content: ArrayBuffer,
  mimeType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
): Promise<{ id: string; webUrl: string; name: string }> {
  // driveItemPath z.B. "/FLOX/Dokumente/Mietvertrag_Mustermann.docx"
  const url = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${driveItemPath}:/content`
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': mimeType,
    },
    body: content,
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Upload fehlgeschlagen: ${err}`)
  }

  const data = await res.json()
  return {
    id: data.id,
    webUrl: data.webUrl,
    name: data.name,
  }
}

// ─── E-Mail senden ────────────────────────────────────────────────────────────
async function sendMail(
  token: string,
  to: string[],
  subject: string,
  body: string
): Promise<void> {
  const url = `https://graph.microsoft.com/v1.0/users/${SENDER_EMAIL}/sendMail`
  const payload = {
    message: {
      subject,
      body: { contentType: 'HTML', content: body },
      toRecipients: to.map(email => ({ emailAddress: { address: email } })),
    },
  }

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Mail-Versand fehlgeschlagen: ${err}`)
  }
}

// ─── Haupthandler ─────────────────────────────────────────────────────────────
serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const caller = await authenticate(req)
    await loadConfig()
    if (!TENANT_ID || !CLIENT_ID || !CLIENT_SECRET || !DRIVE_ID) throw new HttpError(503, 'SharePoint ist nicht konfiguriert')

    const { action, payload: rawPayload } = await req.json()
    const payload = { ...(rawPayload ?? {}) } as Record<string, any>

    // Berechtigungen je Aktion
    const WRITE_ACTIONS = ['createFolder', 'uploadFile', 'uploadPdf']
    if (action === 'sendMail' && caller.kind !== 'service') throw new HttpError(403, 'Mailversand nur intern erlaubt')
    if (WRITE_ACTIONS.includes(action) && caller.kind === 'user' && caller.roles.includes('Lesezugriff')) {
      throw new HttpError(403, 'Keine Schreibberechtigung')
    }

    // Eingaben validieren (Pfade, Namen)
    if (action !== 'sendMail') {
      if ('path' in payload) payload.path = safePath(payload.path)
      if ('folderPath' in payload && payload.folderPath) payload.folderPath = safePath(payload.folderPath)
      if ('name' in payload) payload.name = safeName(payload.name)
      if ('fileName' in payload) payload.fileName = safeName(payload.fileName)
    }

    const token = await getGraphToken()

    switch (action) {
      case 'listFolderWithFiles': {
        // payload: { path: string } - listet Ordner UND Dateien
        const lfPath = payload.path && payload.path !== '/' ? payload.path : ''
        const lfUrl = lfPath
          ? `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${lfPath}:/children?$select=id,name,folder,file,size,webUrl&$top=200`
          : `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root/children?$select=id,name,folder,file,size,webUrl&$top=200`
        const lfRes = await fetch(lfUrl, { headers: { Authorization: `Bearer ${token}` } })
        const lfData = await lfRes.json()
        if (!lfRes.ok) return new Response(JSON.stringify({ success: false, error: JSON.stringify(lfData) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
        const folders = (lfData.value ?? [])
          .filter((item: any) => item.folder)
          .map((item: any) => ({ id: item.id, name: item.name, isFolder: true, webUrl: item.webUrl }))
          .sort((a: any, b: any) => a.name.localeCompare(b.name))
        const files = (lfData.value ?? [])
          .filter((item: any) => item.file)
          .map((item: any) => ({ id: item.id, name: item.name, isFolder: false, size: item.size, webUrl: item.webUrl }))
          .sort((a: any, b: any) => a.name.localeCompare(b.name))
        return new Response(JSON.stringify({ success: true, items: [...folders, ...files] }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }

      case 'listFiles': {
        // payload: { path: string } - listet .docx Dateien in einem Ordner
        const fPath = payload.path && payload.path !== '/' ? payload.path : ''
        const fUrl = fPath
          ? `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${fPath}:/children?$select=id,name,file&$top=200`
          : `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root/children?$select=id,name,file&$top=200`
        const fRes = await fetch(fUrl, { headers: { Authorization: `Bearer ${token}` } })
        const fData = await fRes.json()
        if (!fRes.ok) return new Response(JSON.stringify({ success: false, error: JSON.stringify(fData) }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
        const files = (fData.value ?? [])
          .filter((item: any) => item.file && item.name?.toLowerCase().endsWith('.docx'))
          .map((item: any) => ({ id: item.id, name: item.name }))
          .sort((a: any, b: any) => a.name.localeCompare(b.name))
        return new Response(JSON.stringify({ success: true, files }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
      }

      case 'listFolder': {
        // payload: { path: string } - z.B. "/FLOX" oder "/" für root
        const path = payload.path && payload.path !== '/' ? payload.path : ''
        const url = path
          ? `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${path}:/children?$select=id,name,folder,file&$top=200`
          : `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root/children?$select=id,name,folder,file&$top=200`
        const listRes = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        })
        const listData = await listRes.json()
        if (!listRes.ok) {
          return new Response(
            JSON.stringify({ success: false, error: JSON.stringify(listData) }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        const items = (listData.value ?? [])
          .filter((item: any) => item.folder) // nur Ordner
          .map((item: any) => ({ id: item.id, name: item.name }))
          .sort((a: any, b: any) => a.name.localeCompare(b.name))
        return new Response(
          JSON.stringify({ success: true, folders: items }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      case 'createFolder': {
        // payload: { path: string, name: string } - erstellt Unterordner
        const encodedPath = payload.path && payload.path !== '/' ? payload.path : ''
        const createUrl = encodedPath
          ? `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${encodedPath}:/children`
          : `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root/children`
        const createRes = await fetch(createUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: payload.name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
        })
        const createData = await createRes.json()

        // Ordner existiert bereits → bestehenden Ordner holen und dessen webUrl zurückgeben
        if (!createRes.ok) {
          const isConflict = createData?.error?.code === 'nameAlreadyExists'
          if (isConflict) {
            const existingPath = encodedPath ? `${encodedPath}/${payload.name}` : `/${payload.name}`
            const existRes = await fetch(
              `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:${existingPath}?$select=id,name,webUrl`,
              { headers: { Authorization: `Bearer ${token}` } }
            )
            const existData = await existRes.json()
            if (!existRes.ok) {
              return new Response(
                JSON.stringify({ success: false, error: JSON.stringify(existData) }),
                { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            }
            return new Response(
              JSON.stringify({ success: true, id: existData.id, name: existData.name, webUrl: existData.webUrl, alreadyExisted: true }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
          return new Response(
            JSON.stringify({ success: false, error: JSON.stringify(createData) }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({ success: true, id: createData.id, name: createData.name, webUrl: createData.webUrl }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      case 'readFile': {
        // payload: { path: string }
        const buffer = await readFile(token, payload.path)
        const bytes = new Uint8Array(buffer)
        let binary = ''
        const chunkSize = 8192
        for (let i = 0; i < bytes.length; i += chunkSize) {
          const chunk = bytes.subarray(i, i + chunkSize)
          binary += String.fromCharCode(...chunk)
        }
        const base64 = btoa(binary)
        return new Response(
          JSON.stringify({ success: true, data: base64 }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      case 'uploadFile': {
        // payload: { path: string, contentBase64: string, mimeType?: string }
        const binaryString = atob(payload.contentBase64)
        const bytes = new Uint8Array(binaryString.length)
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i)
        }
        const result = await uploadFile(token, payload.path, bytes.buffer, payload.mimeType)
        return new Response(
          JSON.stringify({ success: true, ...result }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      case 'uploadPdf': {
        // payload:
        //   fileName: string          – z.B. "RE-2026-001.pdf"
        //   pdfBase64: string         – PDF-Inhalt als base64
        //   folderUrl?: string        – SharePoint webUrl eines Ordners (Priorität)
        //   folderPath?: string       – SharePoint-Pfad relativ zum Drive-Root (Fallback)
        //
        // Ziel-Pfad-Auflösung:
        //   1. folderUrl  → Drive-Item-ID per Graph-API, dann upload via ID
        //   2. folderPath → direkt als Drive-Pfad verwenden
        //   3. kein Verzeichnis → ins Drive-Root hochladen

        const { fileName, pdfBase64, folderUrl, folderPath } = payload
        if (!fileName) throw new Error('uploadPdf: fileName fehlt')
        if (!pdfBase64) throw new Error('uploadPdf: pdfBase64 fehlt')

        // PDF-Bytes dekodieren
        const pdfBin = atob(pdfBase64)
        const pdfBytes = new Uint8Array(pdfBin.length)
        for (let i = 0; i < pdfBin.length; i++) {
          pdfBytes[i] = pdfBin.charCodeAt(i)
        }

        let uploadUrl: string

        if (folderUrl) {
          // Drive-Item über webUrl ermitteln
          // webUrl-Format: https://whpraede.sharepoint.com/...
          // → graph.microsoft.com/v1.0/drives/{id}/items/{itemId}/children
          const metaRes = await fetch(
            `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root?$select=id,webUrl`,
            { headers: { Authorization: `Bearer ${token}` } }
          )
          const metaData = await metaRes.json()
          const rootWebUrl: string = metaData.webUrl ?? ''

          // Relativen Pfad aus folderUrl extrahieren
          // rootWebUrl z.B. "https://whpraede.sharepoint.com/sites/WHPAkten/Freigegebene%20Dokumente"
          // folderUrl  z.B. "https://whpraede.sharepoint.com/sites/WHPAkten/Freigegebene%20Dokumente/FLOX/Rechnungen"
          if (typeof folderUrl !== 'string' || !rootWebUrl || !folderUrl.startsWith(rootWebUrl)) {
            throw new HttpError(400, 'folderUrl gehört nicht zur verbundenen SharePoint-Bibliothek')
          }
          const relPath = decodeURIComponent(folderUrl.slice(rootWebUrl.length))
          const cleanPath = safePath(relPath).replace(/^\/+/, '')
          uploadUrl = cleanPath
            ? `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:/${cleanPath}/${fileName}:/content`
            : `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:/${fileName}:/content`
        } else if (folderPath) {
          const cleanFP = folderPath.replace(/^\/+/, '').replace(/\/+$/, '')
          uploadUrl = cleanFP
            ? `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:/${cleanFP}/${fileName}:/content`
            : `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:/${fileName}:/content`
        } else {
          uploadUrl = `https://graph.microsoft.com/v1.0/drives/${DRIVE_ID}/root:/${fileName}:/content`
        }

        const uploadRes = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/pdf',
          },
          body: pdfBytes.buffer,
        })

        if (!uploadRes.ok) {
          const errText = await uploadRes.text()
          throw new Error(`PDF-Upload fehlgeschlagen: ${errText}`)
        }

        const uploadData = await uploadRes.json()
        return new Response(
          JSON.stringify({
            success: true,
            webUrl: uploadData.webUrl,
            downloadUrl: uploadData['@microsoft.graph.downloadUrl'],
            id: uploadData.id,
            name: uploadData.name,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      case 'sendMail': {
        // payload: { to: string[], subject: string, body: string }
        await sendMail(token, payload.to, payload.subject, payload.body)
        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      default:
        throw new Error(`Unbekannte Aktion: ${action}`)
    }
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500
    return new Response(
      JSON.stringify({ success: false, error: (err as Error).message }),
      { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
