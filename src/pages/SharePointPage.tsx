import { useEffect, useState, useCallback } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useIsSuperAdmin } from '@/hooks/usePermissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Cloud, ShieldCheck, Save, FolderCheck, FolderPlus, CheckCircle2, XCircle,
  AlertTriangle, Loader2, KeyRound, History, Info,
} from 'lucide-react'

const ADMIN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sharepoint-admin`

type Config = {
  tenantId: string; clientId: string; secretSet: boolean; secretExpiresOn: string
  siteUrl: string; driveId: string; driveWebUrl: string; senderEmail: string
  rootRestriction: string; invoiceTemplatePath: string
  verifiedAt: string | null; verifiedByName: string
  updatedAt: string | null; updatedByName: string
}
type FolderRow = { key: string; label: string; path: string; exists: boolean; blocked?: string }
type TemplateRow = { path: string; exists: boolean }
type LogRow = { id: number; at: string; user_email: string | null; action: string; details: any }

async function callAdmin<T = any>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(ADMIN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify({ action, payload }),
  })
  const json = await res.json().catch(() => null)
  if (!res.ok || !json?.success) throw new Error(json?.error ?? `Fehler (${res.status})`)
  return json as T
}

const fmt = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString('de-DE') : '–'

const ACTION_LABELS: Record<string, string> = {
  config_saved: 'Konfiguration gespeichert',
  connection_test: 'Verbindung geprüft',
  folders_checked: 'Verzeichnisse geprüft',
  folders_created: 'Verzeichnisse angelegt',
}

function logDetail(row: LogRow): string {
  const d = row.details ?? {}
  switch (row.action) {
    case 'config_saved':
      return `Geändert: ${(d.changed ?? []).join(', ') || '–'}${d.tested ? ' · Verbindung getestet' : ''}`
    case 'connection_test':
      return d.ok ? `Erfolgreich (${d.site ?? ''} / ${d.library ?? ''})` : `Fehlgeschlagen: ${d.error ?? ''}`
    case 'folders_checked':
      return (d.missing ?? []).length ? `Fehlend: ${(d.missing as string[]).join(', ')}` : 'Alles vorhanden'
    case 'folders_created':
      return (d.created ?? []).length ? `Angelegt: ${(d.created as string[]).join(', ')}` : 'Nichts anzulegen'
    default:
      return ''
  }
}

export default function SharePointPage() {
  const { data: isSuperAdmin, isLoading: roleLoading } = useIsSuperAdmin()

  const [config, setConfig] = useState<Config | null>(null)
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({
    tenantId: '', clientId: '', clientSecret: '', secretExpiresOn: '',
    siteUrl: '', senderEmail: '', rootRestriction: '', invoiceTemplatePath: '',
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [folders, setFolders] = useState<FolderRow[] | null>(null)
  const [template, setTemplate] = useState<TemplateRow | null>(null)
  const [log, setLog] = useState<LogRow[]>([])

  const applyConfig = (c: Config) => {
    setConfig(c)
    setForm({
      tenantId: c.tenantId, clientId: c.clientId, clientSecret: '',
      secretExpiresOn: c.secretExpiresOn, siteUrl: c.siteUrl, senderEmail: c.senderEmail,
      rootRestriction: c.rootRestriction, invoiceTemplatePath: c.invoiceTemplatePath,
    })
  }

  const loadLog = useCallback(async () => {
    try { setLog((await callAdmin<{ log: LogRow[] }>('getLog', { limit: 30 })).log) } catch { /* ignorieren */ }
  }, [])

  useEffect(() => {
    if (!isSuperAdmin) return
    ;(async () => {
      try {
        applyConfig((await callAdmin<{ config: Config }>('getConfig')).config)
        await loadLog()
      } catch (e: any) {
        setError(e.message)
      } finally {
        setLoading(false)
      }
    })()
  }, [isSuperAdmin, loadLog])

  if (roleLoading) return <div className="p-6 text-gray-500">Wird geladen…</div>
  if (!isSuperAdmin) return <Navigate to="/" replace />

  const set = (k: keyof typeof form, v: string) => setForm(f => ({ ...f, [k]: v }))
  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name); setError(null); setInfo(null)
    try { await fn() } catch (e: any) { setError(e.message) } finally { setBusy(null) }
  }

  const credentialsChanged = !!config && (
    !!form.clientSecret || form.tenantId !== config.tenantId ||
    form.clientId !== config.clientId || form.siteUrl !== config.siteUrl
  )

  const save = () => run('save', async () => {
    if (config?.verifiedAt && credentialsChanged &&
      !confirm('Achtung: Die Zugangsdaten bzw. die Site werden geändert. Ab sofort greift FLOX für Belege, PDFs und Dokumente auf diese SharePoint-Site zu.\n\nFortfahren? (Die neuen Daten werden vor dem Speichern gegen Microsoft geprüft.)')) return
    const res = await callAdmin<{ config: Config; verified?: { siteName?: string; driveName?: string } }>('saveConfig', form)
    applyConfig(res.config)
    setInfo(res.verified?.siteName
      ? `Gespeichert. Verbindung erfolgreich geprüft (Site „${res.verified.siteName}", Bibliothek „${res.verified.driveName}").`
      : 'Gespeichert.')
    await loadLog()
  })

  const test = () => run('test', async () => {
    const res = await callAdmin<{ siteName: string; driveName: string }>('testConnection')
    setInfo(`Verbindung erfolgreich: Site „${res.siteName}", Bibliothek „${res.driveName}".`)
    applyConfig((await callAdmin<{ config: Config }>('getConfig')).config)
    await loadLog()
  })

  const checkFolders = () => run('check', async () => {
    const res = await callAdmin<{ folders: FolderRow[]; template: TemplateRow }>('checkFolders')
    setFolders(res.folders); setTemplate(res.template)
    await loadLog()
  })

  const createFolders = () => run('create', async () => {
    const res = await callAdmin<{ created: string[]; folders: FolderRow[]; template: TemplateRow }>('createFolders')
    setFolders(res.folders); setTemplate(res.template)
    setInfo(res.created.length ? `${res.created.length} Verzeichnis(se) angelegt.` : 'Es war nichts anzulegen.')
    await loadLog()
  })

  const missing = (folders ?? []).filter(f => !f.exists && !f.blocked)
  const daysLeft = form.secretExpiresOn
    ? Math.ceil((new Date(form.secretExpiresOn).getTime() - Date.now()) / 86400000)
    : null

  if (loading) return <div className="p-6 text-gray-500">Wird geladen…</div>

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-5">
      <div className="flex items-center gap-3">
        <Cloud className="h-7 w-7 text-blue-500" />
        <div>
          <h1 className="text-2xl font-bold text-gray-900">SharePoint</h1>
          <p className="text-sm text-gray-500">Anbindung der Dokumentenablage (nur für Super-Admins sichtbar)</p>
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-md text-sm">{error}</div>}
      {info && <div className="p-3 bg-green-50 border border-green-200 text-green-800 rounded-md text-sm">{info}</div>}

      {/* Status */}
      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-blue-500" /> Status</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {config?.verifiedAt ? (
            <div className="flex items-start gap-2 text-green-700">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              <span>Verbindung zuletzt erfolgreich geprüft am {fmt(config.verifiedAt)}{config.verifiedByName ? ` (${config.verifiedByName})` : ''}.</span>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-amber-700">
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>Noch keine geprüfte Verbindung hinterlegt. Solange hier nichts gespeichert ist, verwendet FLOX die bisherigen Server-Einstellungen.</span>
            </div>
          )}
          {config?.driveWebUrl && <div className="text-gray-500 break-all">Bibliothek: {config.driveWebUrl}</div>}
          {daysLeft !== null && daysLeft <= 30 && (
            <div className={`flex items-start gap-2 ${daysLeft < 0 ? 'text-red-700' : 'text-amber-700'}`}>
              <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{daysLeft < 0 ? 'Das Client-Secret ist abgelaufen!' : `Das Client-Secret läuft in ${daysLeft} Tag(en) ab.`} Bitte rechtzeitig in Microsoft Entra erneuern und hier eintragen.</span>
            </div>
          )}
          {config?.updatedAt && <div className="text-xs text-gray-400">Zuletzt geändert: {fmt(config.updatedAt)}{config.updatedByName ? ` · ${config.updatedByName}` : ''}</div>}
          <div className="pt-1">
            <Button variant="outline" size="sm" className="gap-2" onClick={test} disabled={!!busy || !config?.secretSet}>
              {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />} Verbindung prüfen
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Zugangsdaten */}
      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><KeyRound className="h-4 w-4 text-blue-500" /> Zugangsdaten</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Label>Mandanten-ID (Tenant)</Label>
              <Input className="mt-1 font-mono text-xs" value={form.tenantId} onChange={e => set('tenantId', e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autoComplete="off" />
            </div>
            <div>
              <Label>Anwendungs-ID (Client)</Label>
              <Input className="mt-1 font-mono text-xs" value={form.clientId} onChange={e => set('clientId', e.target.value)}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autoComplete="off" />
            </div>
            <div>
              <Label>Client-Secret {config?.secretSet && <span className="text-green-600 font-normal">(hinterlegt)</span>}</Label>
              <Input className="mt-1" type="password" value={form.clientSecret} onChange={e => set('clientSecret', e.target.value)}
                placeholder={config?.secretSet ? '•••••••• – leer lassen zum Beibehalten' : 'Secret-Wert aus Microsoft Entra'}
                autoComplete="new-password" />
              <p className="text-xs text-gray-400 mt-1">Wird verschlüsselt im Vault gespeichert und nie wieder angezeigt.</p>
            </div>
            <div>
              <Label>Secret läuft ab am</Label>
              <Input className="mt-1" type="date" value={form.secretExpiresOn} onChange={e => set('secretExpiresOn', e.target.value)} />
            </div>
            <div className="md:col-span-2">
              <Label>SharePoint-Site (URL)</Label>
              <Input className="mt-1" value={form.siteUrl} onChange={e => set('siteUrl', e.target.value)}
                placeholder="https://firma.sharepoint.com/sites/Akten" autoComplete="off" />
              <p className="text-xs text-gray-400 mt-1">Nur Adressen der Form https://….sharepoint.com/sites/… sind erlaubt. Es wird die Standard-Dokumentbibliothek der Site verwendet.</p>
            </div>
            <div>
              <Label>Absender-E-Mail (optional)</Label>
              <Input className="mt-1" type="email" value={form.senderEmail} onChange={e => set('senderEmail', e.target.value)}
                placeholder="info@firma.de" autoComplete="off" />
            </div>
            <div>
              <Label>Wurzelordner-Beschränkung (optional)</Label>
              <Input className="mt-1" value={form.rootRestriction} onChange={e => set('rootRestriction', e.target.value)} placeholder="/FLOX" autoComplete="off" />
              <p className="text-xs text-gray-400 mt-1">Wenn gesetzt, darf FLOX nur unterhalb dieses Ordners lesen und schreiben (empfohlen: /FLOX).</p>
            </div>
            <div className="md:col-span-2">
              <Label>Pfad der Beleg-Vorlage (Word)</Label>
              <Input className="mt-1 font-mono text-xs" value={form.invoiceTemplatePath} onChange={e => set('invoiceTemplatePath', e.target.value)}
                placeholder="/FLOX/Templates/Briefkopf_naf.docx" autoComplete="off" />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={save} disabled={!!busy} className="gap-2">
              {busy === 'save' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {credentialsChanged ? 'Prüfen & speichern' : 'Speichern'}
            </Button>
            {credentialsChanged && <span className="text-xs text-gray-500">Neue Zugangsdaten werden vor dem Speichern gegen Microsoft getestet.</span>}
          </div>
        </CardContent>
      </Card>

      {/* Verzeichnisse */}
      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><FolderCheck className="h-4 w-4 text-blue-500" /> Verzeichnisse</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-gray-500">
            Prüft, ob alle in den Einstellungen verwendeten Verzeichnisse (Vorlagen, Dokumente, Belege, Angebote/Rechnungen) auf der verbundenen Site vorhanden sind. Fehlende können automatisch angelegt werden – vorhandene Inhalte werden dabei nie verändert oder gelöscht.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="gap-2" onClick={checkFolders} disabled={!!busy || !config?.verifiedAt}>
              {busy === 'check' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderCheck className="h-4 w-4" />} Verzeichnisse prüfen
            </Button>
            <Button className="gap-2" onClick={createFolders} disabled={!!busy || !folders || missing.length === 0}>
              {busy === 'create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderPlus className="h-4 w-4" />}
              Fehlende anlegen{folders ? ` (${missing.length})` : ''}
            </Button>
          </div>
          {folders && (
            <ul className="divide-y border rounded-md text-sm">
              {folders.map(f => (
                <li key={f.key} className="flex items-center gap-3 px-3 py-2">
                  {f.exists
                    ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    : f.blocked
                      ? <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                      : <XCircle className="h-4 w-4 text-red-500 shrink-0" />}
                  <span className="w-56 shrink-0 text-gray-700">{f.label}</span>
                  <span className="font-mono text-xs text-gray-600 break-all">{f.path}</span>
                  {f.blocked && <span className="text-xs text-amber-600 ml-auto">{f.blocked}</span>}
                  {!f.exists && !f.blocked && <span className="text-xs text-red-600 ml-auto">fehlt</span>}
                </li>
              ))}
              {template && (
                <li className="flex items-center gap-3 px-3 py-2">
                  {template.exists
                    ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                    : <XCircle className="h-4 w-4 text-red-500 shrink-0" />}
                  <span className="w-56 shrink-0 text-gray-700">Beleg-Vorlage (Datei)</span>
                  <span className="font-mono text-xs text-gray-600 break-all">{template.path}</span>
                  {!template.exists && <span className="text-xs text-red-600 ml-auto">fehlt – bitte Word-Vorlage hochladen</span>}
                </li>
              )}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Einrichtungshilfe */}
      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Info className="h-4 w-4 text-blue-500" /> Einrichtung bei Microsoft (einmalig)</CardTitle></CardHeader>
        <CardContent className="text-sm text-gray-600 space-y-1.5">
          <ol className="list-decimal pl-5 space-y-1">
            <li>Microsoft-365-Mandanten mit SharePoint besitzen und eine Website mit Dokumentbibliothek anlegen.</li>
            <li>In <b>Microsoft Entra ID</b> unter „App-Registrierungen" eine neue Anwendung „FLOX" anlegen. Mandanten-ID und Anwendungs-ID stehen auf der Übersichtsseite.</li>
            <li>Unter „Zertifikate &amp; Geheimnisse" ein <b>Client-Secret</b> erstellen (Wert sofort kopieren) und das Ablaufdatum hier eintragen.</li>
            <li>Unter „API-Berechtigungen" Microsoft Graph → <b>Anwendungsberechtigungen</b>: am sichersten <code>Sites.Selected</code> (nur diese Site) und dann der Site „Schreiben"-Zugriff für die App gewähren; alternativ <code>Files.ReadWrite.All</code>. Für E-Mails zusätzlich <code>Mail.Send</code>. Anschließend „Administratorzustimmung erteilen".</li>
            <li>Hier die Daten eintragen und „Prüfen &amp; speichern" klicken, danach „Verzeichnisse prüfen".</li>
          </ol>
          <p className="text-xs text-gray-400 pt-1">Ein Wechsel auf eine andere SharePoint-Umgebung funktioniert genauso: neue Zugangsdaten eintragen, speichern, Verzeichnisse anlegen lassen. Vorhandene Dateien müssen separat umgezogen werden.</p>
        </CardContent>
      </Card>

      {/* Protokoll */}
      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><History className="h-4 w-4 text-blue-500" /> Änderungsprotokoll</CardTitle></CardHeader>
        <CardContent>
          {log.length === 0 ? (
            <div className="text-sm text-gray-400">Noch keine Einträge</div>
          ) : (
            <ul className="divide-y text-sm">
              {log.map(row => (
                <li key={row.id} className="py-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    <span className="text-gray-400 text-xs w-36 shrink-0">{fmt(row.at)}</span>
                    <span className="font-medium text-gray-800">{ACTION_LABELS[row.action] ?? row.action}</span>
                    <span className="text-gray-500 text-xs">{row.user_email ?? ''}</span>
                  </div>
                  <div className="text-xs text-gray-500 sm:pl-[10.5rem] break-words">{logDetail(row)}</div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
