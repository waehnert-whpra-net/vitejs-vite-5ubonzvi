import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useHasRole, useIsAdmin, useIsSuperAdmin, useMyRoleName, useIsSaunameister } from '@/hooks/usePermissions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Info, ShieldCheck, UserCheck, UserX,
  LayoutDashboard, Home, Users, CalendarDays,
  BookOpen, Receipt, CreditCard, FileInput, BookMarked, Tag,
  Contact2, MapPin, Wrench, UsersRound, Package, FileText,
  Pencil, Trash2, Plus, X, Check, ListChecks, Cloud,
} from 'lucide-react'
import {
  useContactTypes,
  useCreateContactType,
  useUpdateContactType,
  useDeleteContactType,
} from '@/hooks/useContacts'
import type { ContactType } from '@/hooks/useContacts'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

// ── Menüstruktur (identisch mit Layout) ──────────────────────────────────────
const MAIN_ITEMS = [
  { path: '/dashboard',         label: 'Dashboard',       icon: LayoutDashboard },
  { path: '/properties/units',  label: 'Einheiten',       icon: Home },
  { path: '/properties/usages', label: 'Nutzungen',       icon: Users },
  { path: '/calendar',          label: 'Kalender',        icon: CalendarDays },
  { path: '/todo',              label: 'ToDo',            icon: ListChecks },
]

const ACCOUNTING_ITEMS = [
  { path: '/documents',                  label: 'Belege',            icon: FileText },
  { path: '/accounting/buchungssaetze',  label: 'Buchungssätze',    icon: BookOpen },
  { path: '/accounting/buchungen',       label: 'Buchungen',         icon: Receipt },
  { path: '/accounting/transactions',    label: 'Geldkonten',        icon: CreditCard },
  { path: '/accounting/import-patterns', label: 'Importmuster',      icon: FileInput },
  { path: '/accounting/skr03',           label: 'Kontenrahmen SKR03',icon: BookMarked },
  { path: '/accounting/account-types',   label: 'Kontoarten',        icon: Tag },
]

// ── Kontaktarten-Dialog ───────────────────────────────────────────────────────
function ContactTypesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data: types = [], isLoading, error: loadError } = useContactTypes()
  const createType = useCreateContactType()
  const updateType = useUpdateContactType()
  const deleteType = useDeleteContactType()

  // Bearbeitungsstatus
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState('')
  const [editError, setEditError] = useState<string | null>(null)

  // Neu-Anlage
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState('#6366f1')
  const [newError, setNewError] = useState<string | null>(null)

  const [deletingId, setDeletingId] = useState<string | null>(null)

  function startEdit(t: ContactType) {
    setEditingId(t.id)
    setEditName(t.name)
    setEditColor(t.color ?? '#6366f1')
    setEditError(null)
    setAdding(false)
  }

  async function saveEdit() {
    if (!editingId || !editName.trim()) return
    setEditError(null)
    try {
      await updateType.mutateAsync({ id: editingId, name: editName.trim(), color: editColor || null })
      setEditingId(null)
    } catch (e: any) {
      setEditError(e?.message ?? 'Fehler beim Speichern')
    }
  }

  async function saveNew() {
    if (!newName.trim()) return
    setNewError(null)
    try {
      const nextOrder = types.length > 0 ? Math.max(...types.map(t => t.sort_order ?? 0)) + 1 : 1
      await createType.mutateAsync({ name: newName.trim(), color: newColor || null, sort_order: nextOrder })
      setAdding(false)
      setNewName('')
      setNewColor('#6366f1')
    } catch (e: any) {
      setNewError(e?.message ?? 'Fehler beim Anlegen')
    }
  }

  async function confirmDelete(id: string) {
    await deleteType.mutateAsync(id)
    setDeletingId(null)
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v) onClose() }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Tag className="h-4 w-4" />
            Kontaktarten verwalten
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-2 mt-2 max-h-[60vh] overflow-y-auto pr-1">
          {isLoading && (
            <p className="text-sm text-gray-400 py-4 text-center">Lädt…</p>
          )}
          {loadError && (
            <p className="text-xs text-red-600 py-2">
              Fehler beim Laden: {(loadError as any)?.message ?? String(loadError)}
            </p>
          )}

          {/* Bestehende Typen */}
          {types.map(t => (
            <div key={t.id} className="border rounded-lg px-3 py-2.5 bg-white">
              {editingId === t.id ? (
                /* Bearbeitungszeile */
                <div className="space-y-2">
                  <div className="flex gap-2 items-center">
                    <input
                      type="color"
                      value={editColor}
                      onChange={e => setEditColor(e.target.value)}
                      className="h-8 w-8 rounded cursor-pointer border border-gray-300 p-0.5"
                      title="Farbe wählen"
                    />
                    <Input
                      value={editName}
                      onChange={e => setEditName(e.target.value)}
                      placeholder="Name"
                      className="h-8 text-sm flex-1"
                      autoFocus
                      onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditingId(null) }}
                    />
                  </div>
                  {editError && <p className="text-xs text-red-600">{editError}</p>}
                  <div className="flex gap-2 justify-end">
                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)} className="h-7 px-2">
                      <X className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" onClick={saveEdit} disabled={!editName.trim() || updateType.isPending} className="h-7 px-3">
                      <Check className="h-3.5 w-3.5 mr-1" /> Speichern
                    </Button>
                  </div>
                </div>
              ) : deletingId === t.id ? (
                /* Lösch-Bestätigung */
                <div className="flex items-center gap-2">
                  <span className="text-sm text-red-700 flex-1">„{t.name}" wirklich löschen?</span>
                  <Button size="sm" variant="ghost" onClick={() => setDeletingId(null)} className="h-7 px-2">
                    <X className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => confirmDelete(t.id)} disabled={deleteType.isPending} className="h-7 px-3">
                    Löschen
                  </Button>
                </div>
              ) : (
                /* Anzeigezeile */
                <div className="flex items-center gap-2">
                  {t.color && (
                    <span
                      className="h-3.5 w-3.5 rounded-full flex-shrink-0 border border-gray-200"
                      style={{ backgroundColor: t.color }}
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <span className="text-sm font-medium text-gray-800">{t.name}</span>
                  </div>
                  <button
                    onClick={() => startEdit(t)}
                    className="text-gray-400 hover:text-gray-700 transition-colors p-1 rounded"
                    title="Bearbeiten"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => setDeletingId(t.id)}
                    className="text-gray-400 hover:text-red-600 transition-colors p-1 rounded"
                    title="Löschen"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}

          {/* Neue Kontaktart anlegen */}
          {adding ? (
            <div className="border rounded-lg px-3 py-2.5 bg-violet-50 border-violet-200 space-y-2">
              <div className="flex gap-2 items-center">
                <input
                  type="color"
                  value={newColor}
                  onChange={e => setNewColor(e.target.value)}
                  className="h-8 w-8 rounded cursor-pointer border border-gray-300 p-0.5"
                  title="Farbe wählen"
                />
                <Input
                  value={newName}
                  onChange={e => setNewName(e.target.value)}
                  placeholder="Name der Kontaktart"
                  className="h-8 text-sm flex-1"
                  autoFocus
                  onKeyDown={e => { if (e.key === 'Enter') saveNew(); if (e.key === 'Escape') setAdding(false) }}
                />
              </div>
              {newError && <p className="text-xs text-red-600">{newError}</p>}
              <div className="flex gap-2 justify-end">
                <Button size="sm" variant="ghost" onClick={() => setAdding(false)} className="h-7 px-2">
                  <X className="h-3.5 w-3.5" />
                </Button>
                <Button size="sm" onClick={saveNew} disabled={!newName.trim() || createType.isPending} className="h-7 px-3">
                  <Check className="h-3.5 w-3.5 mr-1" /> Anlegen
                </Button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => { setAdding(true); setEditingId(null) }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-violet-300 text-violet-600 hover:bg-violet-50 transition-colors text-sm"
            >
              <Plus className="h-4 w-4" />
              Neue Kontaktart anlegen
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─────────────────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { data: hasRole, isLoading } = useHasRole()
  const isAdmin = useIsAdmin()
  const { data: isSuperAdmin } = useIsSuperAdmin()
  const { data: myRoleName } = useMyRoleName()

  const [contactTypesOpen, setContactTypesOpen] = useState(false)
  const isSaunameister = useIsSaunameister()

  // ── Rolle bestimmen (echter Rollenname aus der Datenbank) ───────────────
  const roleName = myRoleName ?? (isSuperAdmin ? 'Super-Admin' : hasRole ? 'Mitarbeiter' : 'Gast')

  const roleColor =
    isSuperAdmin ? 'bg-red-100    text-red-800    border-red-200'    :
    isAdmin       ? 'bg-red-100    text-red-800    border-red-200'    :
    hasRole       ? 'bg-green-100  text-green-700  border-green-200'  :
                    'bg-gray-100   text-gray-600   border-gray-200'

  const RoleIcon = isSuperAdmin ? ShieldCheck : isAdmin ? ShieldCheck : hasRole ? UserCheck : UserX

  // ── Login-Methode ────────────────────────────────────────────────────────
  const provider = user?.app_metadata?.provider
  const providerLabel =
    provider === 'azure'  ? 'Microsoft Account' :
    provider === 'google' ? 'Google Account'    :
    provider === 'email'  ? 'E-Mail / Passwort' :
    provider ?? 'Unbekannt'

  const fullName =
    user?.user_metadata?.full_name ??
    user?.user_metadata?.name ??
    null

  // ── Sonstige Menüpunkte (rollenbezogen) ─────────────────────────────────
  const OTHER_ITEMS = [
    { path: '/contacts',              label: 'Kontakte',        icon: Contact2  },
    { path: '/properties/areas',      label: 'Bereiche',        icon: MapPin    },
    { path: '/documents/articles',    label: 'Artikel',         icon: Package   },
    { path: '/documents/klauseln',    label: 'Klauseln',        icon: FileText  },
    ...(isAdmin || isSuperAdmin
      ? [{ path: '/users',  label: 'Nutzer & Rechte', icon: UsersRound }]
      : []),
    ...(isSuperAdmin
      ? [{ path: '/setup', label: 'Setup',            icon: Wrench }]
      : []),
    ...(isSuperAdmin
      ? [{ path: '/sharepoint', label: 'SharePoint',  icon: Cloud, colorClass: 'bg-red-100 text-red-800 border-red-200 hover:bg-red-200' }]
      : []),
  ]

  // ── Button-Komponente ────────────────────────────────────────────────────
  const NavBtn = ({
    path, label, icon: Icon, colorClass,
  }: { path: string; label: string; icon: React.ElementType; colorClass: string }) => (
    <button
      onClick={() => navigate(path)}
      className={`flex items-center gap-2.5 px-4 py-3 rounded-lg text-sm font-medium transition-all hover:scale-[1.02] hover:shadow-md border ${colorClass}`}
    >
      <Icon className="h-4 w-4 flex-shrink-0" />
      {label}
    </button>
  )

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto space-y-6">

      {/* ── Überschrift ───────────────────────────────────────────────────── */}
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
      </div>

      {/* ── Login-Info + Rolle ────────────────────────────────────────────── */}
      {user && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
          <div className="min-w-0 text-gray-600 text-sm space-y-0.5">
            <p>
              <span className="font-medium text-gray-800">{providerLabel}:</span>{' '}
              <span className="font-mono text-gray-700 break-all">{user.email}</span>
            </p>
            {fullName && (
              <p className="text-lg font-semibold text-gray-900">
                Herzlich Willkommen, {fullName}!
              </p>
            )}
          </div>

          {/* Rollen-Badge rechts neben dem Willkommensspruch */}
          {!isLoading && (
            <div className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-semibold self-start sm:self-auto sm:whitespace-nowrap sm:flex-shrink-0 ${roleColor}`}>
              <RoleIcon className="h-4 w-4" />
              Du bist als <span className="font-bold">{roleName}</span> eingeloggt
            </div>
          )}
        </div>
      )}

      {/* ── Hinweis für neue Nutzer ohne Rolle ───────────────────────────── */}
      {!isLoading && hasRole === false && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-4 flex items-start gap-3">
            <Info className="h-5 w-5 text-blue-600 mt-0.5 flex-shrink-0" />
            <div className="text-sm text-blue-800">
              <p className="font-medium">Dein Zugang wird noch eingerichtet</p>
              <p className="mt-1 text-blue-700">
                Vielen Dank für deine Registrierung! Ein Administrator wurde automatisch
                informiert und wird sich per E-Mail bei dir melden, sobald dein Zugang
                freigeschaltet ist. Bis dahin kannst du nur diese Übersichtsseite sehen.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Navigationsübersicht ─────────────────────────────────────────── */}
      {hasRole && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base text-gray-700">Schnellnavigation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">

            {/* Hauptbereich */}
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Hauptbereiche</p>
              <div className="flex flex-wrap gap-2">
                {MAIN_ITEMS.filter(i => i.path !== '/todo' || !isSaunameister).map(item => (
                  <NavBtn
                    key={item.path}
                    {...item}
                    colorClass="bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                  />
                ))}
              </div>
            </div>

            {/* Buchhaltung */}
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Buchhaltung</p>
              <div className="flex flex-wrap gap-2">
                {ACCOUNTING_ITEMS.map(item => (
                  <NavBtn
                    key={item.path}
                    {...item}
                    colorClass="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                  />
                ))}
              </div>
            </div>

            {/* Sonstiges */}
            <div>
              <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Sonstiges</p>
              <div className="flex flex-wrap gap-2">
                {OTHER_ITEMS.map(item => (
                  <NavBtn
                    key={item.path}
                    colorClass="bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100"
                    {...item}
                  />
                ))}

                {/* Kontaktarten-Button */}
                <button
                  onClick={() => setContactTypesOpen(true)}
                  className="flex items-center gap-2.5 px-4 py-3 rounded-lg text-sm font-medium transition-all hover:scale-[1.02] hover:shadow-md border bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100"
                >
                  <Tag className="h-4 w-4 flex-shrink-0" />
                  Kontaktarten
                </button>
              </div>
            </div>

          </CardContent>
        </Card>
      )}

      {/* ── Kontaktarten-Dialog ───────────────────────────────────────────── */}
      <ContactTypesDialog open={contactTypesOpen} onClose={() => setContactTypesOpen(false)} />
    </div>
  )
}
