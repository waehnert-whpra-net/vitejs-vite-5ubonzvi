import { useEffect, useRef, useState } from 'react'
import { useEditor, useEditorState, EditorContent, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useCanWrite, useMyProfile } from '@/hooks/usePermissions'
import {
  useChatEntries, useAddChatEntry, useUpdateChatEntry, useDeleteChatEntry,
  useAddChatAttachments, useDeleteChatAttachment, openChatAttachment,
  type ChatEntry, type ChatAttachment, type ChatTarget,
} from '@/hooks/useUsageChat'
import {
  ChevronDown, ChevronRight, MessageSquare, Paperclip, X, Trash2, Save, Plus, Loader2,
  Bold, Italic, Underline, List, ListOrdered, Highlighter,
} from 'lucide-react'

// ─── Hilfsfunktionen ─────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0')

/** ISO-Zeitpunkt → Wert für <input type="datetime-local"> (lokale Zeit) */
function toLocalInput(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fromLocalInput = (v: string) => new Date(v).toISOString()

const isEmptyHtml = (html: string) =>
  !html || html.replace(/<[^>]*>/g, '').trim() === ''

const formatSize = (bytes: number | null) => {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const TEXT_COLORS = ['#dc2626', '#ea580c', '#16a34a', '#2563eb', '#9333ea']
const HIGHLIGHT_COLORS = ['#fef08a', '#bbf7d0', '#fecaca', '#bfdbfe', '#e9d5ff']

// ─── Texteditor mit Farben ───────────────────────────────────────────────────────────────

function ToolbarButton({ active, title, onClick, children }: {
  active?: boolean; title: string; onClick: () => void; children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      // mouseDown verhindern, damit die Textauswahl im Editor erhalten bleibt
      onMouseDown={e => e.preventDefault()}
      onClick={onClick}
      className={`p-1.5 rounded hover:bg-gray-200 ${active ? 'bg-gray-200 text-gray-900' : 'text-gray-600'}`}
    >
      {children}
    </button>
  )
}

function EditorToolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive('bold'),
      italic: editor.isActive('italic'),
      underline: editor.isActive('underline'),
      bullet: editor.isActive('bulletList'),
      ordered: editor.isActive('orderedList'),
    }),
  })

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b bg-gray-50 px-1.5 py-1 rounded-t-md">
      <ToolbarButton title="Fett" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
        <Bold className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Kursiv" active={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>
        <Italic className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Unterstrichen" active={state.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}>
        <Underline className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Aufzählung" active={state.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}>
        <List className="h-4 w-4" />
      </ToolbarButton>
      <ToolbarButton title="Nummerierte Liste" active={state.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered className="h-4 w-4" />
      </ToolbarButton>

      <span className="mx-1 h-5 w-px bg-gray-300" />

      <span className="text-xs text-gray-400 px-1">Text</span>
      {TEXT_COLORS.map(c => (
        <button
          key={c}
          type="button"
          title="Textfarbe"
          onMouseDown={e => e.preventDefault()}
          onClick={() => editor.chain().focus().setColor(c).run()}
          className="h-5 w-5 rounded-full border border-white ring-1 ring-gray-300 hover:scale-110 transition-transform"
          style={{ backgroundColor: c }}
        />
      ))}
      <ToolbarButton title="Textfarbe zurücksetzen" onClick={() => editor.chain().focus().unsetColor().run()}>
        <X className="h-3.5 w-3.5" />
      </ToolbarButton>

      <span className="mx-1 h-5 w-px bg-gray-300" />

      <Highlighter className="h-3.5 w-3.5 text-gray-400 mx-0.5" />
      {HIGHLIGHT_COLORS.map(c => (
        <button
          key={c}
          type="button"
          title="Hintergrundfarbe (Markierung)"
          onMouseDown={e => e.preventDefault()}
          onClick={() => editor.chain().focus().setHighlight({ color: c }).run()}
          className="h-5 w-5 rounded border border-gray-300 hover:scale-110 transition-transform"
          style={{ backgroundColor: c }}
        />
      ))}
      <ToolbarButton title="Markierung entfernen" onClick={() => editor.chain().focus().unsetHighlight().run()}>
        <X className="h-3.5 w-3.5" />
      </ToolbarButton>
    </div>
  )
}

function RichNoteEditor({ html, editable, onChange }: {
  html: string
  editable: boolean
  onChange?: (html: string) => void
}) {
  const editor = useEditor({
    extensions: [StarterKit, TextStyle, Color, Highlight.configure({ multicolor: true })],
    content: html,
    editable,
    onUpdate: ({ editor }) => onChange?.(editor.isEmpty ? '' : editor.getHTML()),
  })

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable)
  }, [editor, editable])

  if (!editor) return null

  return (
    <div className={`rounded-md border bg-white ${editable ? 'border-input' : 'border-gray-200 bg-gray-50'}`}>
      {editable && <EditorToolbar editor={editor} />}
      <div className={`chat-editor ${editable ? '' : 'chat-editor-readonly'}`}>
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

// ─── Anhänge ─────────────────────────────────────────────────────────────────────────────

function AttachmentsBox({ attachments, pending, canEdit, busy, onAddFiles, onRemoveAttachment, onRemovePending }: {
  attachments: ChatAttachment[]
  pending?: File[]
  canEdit: boolean
  busy?: boolean
  onAddFiles: (files: File[]) => void
  onRemoveAttachment?: (att: ChatAttachment) => void
  onRemovePending?: (index: number) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)
  const [openError, setOpenError] = useState<string | null>(null)

  const handleOpen = async (att: ChatAttachment) => {
    setOpenError(null)
    try { await openChatAttachment(att) }
    catch (err: any) { setOpenError(err?.message ?? 'Datei konnte nicht geöffnet werden') }
  }

  return (
    <div className="space-y-1.5">
      {attachments.map(att => (
        <div key={att.id} className="flex items-center gap-1.5 text-xs bg-gray-50 border rounded px-2 py-1">
          <Paperclip className="h-3 w-3 text-gray-400 shrink-0" />
          <button
            type="button"
            onClick={() => handleOpen(att)}
            className="flex-1 min-w-0 truncate text-left text-blue-700 hover:underline"
            title={att.file_name}
          >
            {att.file_name}
          </button>
          <span className="text-gray-400 shrink-0">{formatSize(att.size_bytes)}</span>
          {canEdit && (
            <button
              type="button"
              title="Anhang entfernen"
              onClick={() => onRemoveAttachment?.(att)}
              className="text-gray-400 hover:text-red-600 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}

      {(pending ?? []).map((f, i) => (
        <div key={`${f.name}-${i}`} className="flex items-center gap-1.5 text-xs bg-amber-50 border border-amber-200 rounded px-2 py-1">
          <Paperclip className="h-3 w-3 text-amber-500 shrink-0" />
          <span className="flex-1 min-w-0 truncate" title={f.name}>{f.name}</span>
          <span className="text-gray-400 shrink-0">{formatSize(f.size)}</span>
          <button
            type="button"
            title="Entfernen"
            onClick={() => onRemovePending?.(i)}
            className="text-gray-400 hover:text-red-600 shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {attachments.length === 0 && (pending ?? []).length === 0 && !canEdit && (
        <p className="text-xs text-gray-400">Keine Anhänge</p>
      )}

      {canEdit && (
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => {
            e.preventDefault()
            setDragOver(false)
            const files = Array.from(e.dataTransfer.files ?? [])
            if (files.length) onAddFiles(files)
          }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-md border-2 border-dashed px-2 py-3 text-center text-xs transition-colors ${
            dragOver ? 'border-indigo-400 bg-indigo-50 text-indigo-700' : 'border-gray-300 text-gray-500 hover:border-gray-400'
          }`}
        >
          {busy
            ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Wird hochgeladen…</span>
            : <>Dateien hierher ziehen<br />oder klicken zum Auswählen</>}
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              const files = Array.from(e.target.files ?? [])
              if (files.length) onAddFiles(files)
              e.target.value = ''
            }}
          />
        </div>
      )}
      {openError && <p className="text-xs text-red-600">{openError}</p>}
    </div>
  )
}

// ─── Layout eines Eintrags: links 1/4 (Ersteller, Zeit, Anhänge), rechts 3/4 (Text) ─────

function EntryLayout({ creator, dateField, attachments, editor, footer }: {
  creator: React.ReactNode
  dateField: React.ReactNode
  attachments: React.ReactNode
  editor: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <div className="grid gap-3 md:grid-cols-4">
        <div className="md:col-span-1 space-y-3 min-w-0">
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Ersteller</label>
            {creator}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Datum und Uhrzeit</label>
            {dateField}
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-500 mb-1">Dateianhänge</label>
            {attachments}
          </div>
        </div>
        <div className="md:col-span-3 min-w-0">{editor}</div>
      </div>
      {footer && <div className="mt-3 flex items-center justify-end gap-2">{footer}</div>}
    </div>
  )
}

const fieldClass =
  'w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:bg-gray-50 disabled:text-gray-600'

// ─── Bestehender Eintrag ─────────────────────────────────────────────────────────────────

function ExistingEntry({ entry, isOwner, target }: { entry: ChatEntry; isOwner: boolean; target: ChatTarget }) {
  const update = useUpdateChatEntry(target)
  const remove = useDeleteChatEntry(target)
  const addFiles = useAddChatAttachments(target)
  const removeAtt = useDeleteChatAttachment(target)

  const [entryAt, setEntryAt] = useState(toLocalInput(entry.entry_at))
  const [html, setHtml] = useState(entry.body_html)
  const [error, setError] = useState<string | null>(null)

  // Nach Speichern/Neuladen den lokalen Stand mit dem Server abgleichen
  useEffect(() => {
    setEntryAt(toLocalInput(entry.entry_at))
    setHtml(entry.body_html)
  }, [entry.id, entry.updated_at, entry.entry_at, entry.body_html])

  const dirty = entryAt !== toLocalInput(entry.entry_at) || html !== entry.body_html

  const save = async () => {
    setError(null)
    if (!entryAt) { setError('Bitte Datum und Uhrzeit angeben.'); return }
    try {
      await update.mutateAsync({ id: entry.id, entryAt: fromLocalInput(entryAt), bodyHtml: html })
    } catch (err: any) { setError(err?.message ?? 'Speichern fehlgeschlagen') }
  }

  const handleDelete = async () => {
    if (!window.confirm('Diesen Chat-Eintrag samt Anhängen wirklich löschen?')) return
    setError(null)
    try { await remove.mutateAsync(entry) }
    catch (err: any) { setError(err?.message ?? 'Löschen fehlgeschlagen') }
  }

  return (
    <EntryLayout
      creator={<input className={fieldClass} value={entry.created_by_name ?? 'Unbekannt'} disabled readOnly />}
      dateField={
        <input
          type="datetime-local"
          className={fieldClass}
          value={entryAt}
          disabled={!isOwner}
          onChange={e => setEntryAt(e.target.value)}
        />
      }
      attachments={
        <AttachmentsBox
          attachments={entry.attachments ?? []}
          canEdit={isOwner}
          busy={addFiles.isPending}
          onAddFiles={async files => {
            setError(null)
            try { await addFiles.mutateAsync({ entryId: entry.id, files }) }
            catch (err: any) { setError(err?.message ?? 'Upload fehlgeschlagen') }
          }}
          onRemoveAttachment={async att => {
            setError(null)
            try { await removeAtt.mutateAsync(att) }
            catch (err: any) { setError(err?.message ?? 'Entfernen fehlgeschlagen') }
          }}
        />
      }
      editor={
        <RichNoteEditor
          key={`${entry.id}-${entry.updated_at}`}
          html={entry.body_html}
          editable={isOwner}
          onChange={setHtml}
        />
      }
      footer={
        <>
          {error && <span className="text-xs text-red-600 mr-auto">{error}</span>}
          {isOwner && (
            <>
              <Button type="button" variant="ghost" size="sm" className="gap-1 text-destructive hover:text-destructive" onClick={handleDelete} disabled={remove.isPending}>
                <Trash2 className="h-4 w-4" /> Löschen
              </Button>
              {dirty && (
                <Button type="button" size="sm" className="gap-1" onClick={save} disabled={update.isPending}>
                  {update.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Änderungen speichern
                </Button>
              )}
            </>
          )}
        </>
      }
    />
  )
}

// ─── Neuer Eintrag ───────────────────────────────────────────────────────────────────────

function NewEntry({ target, creatorName }: { target: ChatTarget; creatorName: string }) {
  const add = useAddChatEntry(target)
  const [entryAt, setEntryAt] = useState(() => toLocalInput(new Date()))
  const [html, setHtml] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [resetKey, setResetKey] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const canSubmit = !!entryAt && (!isEmptyHtml(html) || files.length > 0)

  const submit = async () => {
    setError(null)
    try {
      await add.mutateAsync({ entryAt: fromLocalInput(entryAt), bodyHtml: html, files })
      setHtml(''); setFiles([]); setEntryAt(toLocalInput(new Date())); setResetKey(k => k + 1)
    } catch (err: any) {
      setError(err?.message ?? 'Eintrag konnte nicht gespeichert werden')
      // Der Eintrag selbst kann angelegt sein, nur Anhänge fehlgeschlagen → Entwurf leeren, um Doppelungen zu vermeiden
      if (String(err?.message ?? '').startsWith('Anhänge')) {
        setHtml(''); setFiles([]); setResetKey(k => k + 1)
      }
    }
  }

  return (
    <div className="rounded-lg border-2 border-dashed border-indigo-200 bg-indigo-50/40 p-0.5">
      <EntryLayout
        creator={<input className={fieldClass} value={creatorName} disabled readOnly />}
        dateField={
          <input type="datetime-local" className={fieldClass} value={entryAt} onChange={e => setEntryAt(e.target.value)} />
        }
        attachments={
          <AttachmentsBox
            attachments={[]}
            pending={files}
            canEdit
            onAddFiles={f => setFiles(prev => [...prev, ...f])}
            onRemovePending={i => setFiles(prev => prev.filter((_, j) => j !== i))}
          />
        }
        editor={<RichNoteEditor key={resetKey} html="" editable onChange={setHtml} />}
        footer={
          <>
            {error && <span className="text-xs text-red-600 mr-auto">{error}</span>}
            <Button type="button" size="sm" className="gap-1" onClick={submit} disabled={!canSubmit || add.isPending}>
              {add.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Eintrag hinzufügen
            </Button>
          </>
        }
      />
    </div>
  )
}

// ─── Kasten "Interner Chat" ──────────────────────────────────────────────────────────────

export default function UsageChat({ usageId, groupId }: ChatTarget) {
  const target: ChatTarget = { usageId, groupId }
  const hasTarget = !!(usageId || groupId)
  const [open, setOpen] = useState(false)
  const { data: entries = [], isLoading, error } = useChatEntries(target)
  const canWrite = useCanWrite()
  const { data: myProfile } = useMyProfile()

  return (
    <Card>
      <CardHeader className="p-0">
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          className="flex w-full items-center gap-2 px-6 py-4 text-left"
          aria-expanded={open}
        >
          {open ? <ChevronDown className="h-4 w-4 text-gray-500" /> : <ChevronRight className="h-4 w-4 text-gray-500" />}
          <MessageSquare className="h-4 w-4 text-indigo-500" />
          <CardTitle className="text-lg">Interner Chat</CardTitle>
          {hasTarget && entries.length > 0 && (
            <span className="ml-1 rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-700">
              {entries.length}
            </span>
          )}
        </button>
      </CardHeader>

      {open && (
        <CardContent className="space-y-3 pt-0">
          {!hasTarget && (
            <p className="text-sm text-gray-500">
              Der Chat steht zur Verfügung, sobald der Datensatz zum ersten Mal gespeichert wurde.
            </p>
          )}

          {hasTarget && isLoading && (
            <p className="text-sm text-gray-400 flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Lade Chat…</p>
          )}

          {hasTarget && error && (
            <p className="text-sm text-red-600">Chat konnte nicht geladen werden: {(error as Error).message}</p>
          )}

          {hasTarget && !isLoading && !error && entries.length === 0 && (
            <p className="text-sm text-gray-400">Noch keine Einträge.</p>
          )}

          {hasTarget && entries.map(entry => (
            <ExistingEntry
              key={entry.id}
              entry={entry}
              isOwner={!!myProfile?.id && entry.created_by_user_id === myProfile.id}
              target={target}
            />
          ))}

          {hasTarget && !error && canWrite && (
            <NewEntry target={target} creatorName={myProfile?.displayName ?? myProfile?.email ?? 'Ich'} />
          )}
        </CardContent>
      )}
    </Card>
  )
}
