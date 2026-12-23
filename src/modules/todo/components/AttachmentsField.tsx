import { useEffect, useMemo, useRef, useState } from 'react'
import { Paperclip, X, Upload, FileImage } from 'lucide-react'
import { openTodoAttachment, useAttachmentUrl, isImageAttachment, type TodoAttachment } from '../hooks'

const formatSize = (bytes: number | null) => {
  if (bytes == null) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Vorschaubild; fällt bei nicht darstellbaren Formaten (z. B. HEIC) auf ein Symbol zurück. */
function Thumb({
  src, name, title, onOpen, onRemove, pending,
}: { src: string | undefined; name: string; title?: string; onOpen?: () => void; onRemove?: () => void; pending?: boolean }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => { setBroken(false) }, [src])
  return (
    <div
      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-md border bg-gray-50 ${pending ? 'border-blue-300' : 'border-gray-200'}`}
      title={title ?? name}
    >
      <button type="button" onClick={onOpen} disabled={!onOpen} className="block h-full w-full" aria-label={name}>
        {src && !broken ? (
          <img src={src} alt={name} loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full w-full flex-col items-center justify-center gap-0.5 px-1 text-gray-400">
            <FileImage className="h-5 w-5" />
            <span className="w-full truncate text-center text-[9px]">{name}</span>
          </span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute right-0.5 top-0.5 rounded-full bg-white/90 p-0.5 text-gray-500 shadow hover:text-red-600"
          title={pending ? 'Entfernen' : 'Anhang löschen'}
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </div>
  )
}

function AttachmentThumb({ att, canEdit, onOpen, onRemove }: {
  att: TodoAttachment; canEdit: boolean; onOpen: () => void; onRemove: () => void
}) {
  const { data: url } = useAttachmentUrl(att.storage_path)
  return <Thumb src={url} name={att.file_name} title={`${att.file_name} ${formatSize(att.size_bytes)}`.trim()} onOpen={onOpen} onRemove={canEdit ? onRemove : undefined} />
}

type Props = {
  attachments: TodoAttachment[]
  pending: File[]
  canEdit: boolean
  onAddFiles: (files: File[]) => void
  onRemovePending: (index: number) => void
  onRemoveAttachment: (att: TodoAttachment) => void
  busy?: boolean
}

/** Dateianhänge: Drag & Drop oder Dateiauswahl (auch vom Smartphone), Anzeige als Chips. */
export default function AttachmentsField({
  attachments, pending, canEdit, onAddFiles, onRemovePending, onRemoveAttachment, busy,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  // Vorschau für neu gewählte, noch nicht gespeicherte Fotos
  const pendingUrls = useMemo(
    () => pending.map(f => (f.type.startsWith('image/') || isImageAttachment({ file_name: f.name })) ? URL.createObjectURL(f) : null),
    [pending],
  )
  useEffect(() => () => { pendingUrls.forEach(u => u && URL.revokeObjectURL(u)) }, [pendingUrls])

  const imageAtts = attachments.filter(isImageAttachment)
  const otherAtts = attachments.filter(a => !isImageAttachment(a))

  const open = async (att: TodoAttachment) => {
    try { await openTodoAttachment(att) } catch (e: any) { alert(e?.message ?? 'Datei nicht verfügbar') }
  }

  return (
    <div
      onDragOver={canEdit ? e => { e.preventDefault(); setDragOver(true) } : undefined}
      onDragLeave={canEdit ? () => setDragOver(false) : undefined}
      onDrop={canEdit ? e => {
        e.preventDefault(); setDragOver(false)
        const files = Array.from(e.dataTransfer.files ?? [])
        if (files.length) onAddFiles(files)
      } : undefined}
      className={`rounded-md border border-dashed p-2 text-sm ${dragOver ? 'border-blue-400 bg-blue-50' : 'border-gray-300'}`}
    >
      {(imageAtts.length > 0 || pendingUrls.some(Boolean)) && (
        <div className="mb-2 flex flex-wrap gap-2">
          {imageAtts.map(a => (
            <AttachmentThumb key={a.id} att={a} canEdit={canEdit} onOpen={() => open(a)} onRemove={() => onRemoveAttachment(a)} />
          ))}
          {pending.map((f, i) => pendingUrls[i] && (
            <Thumb key={`${f.name}-${i}`} src={pendingUrls[i]!} name={f.name} pending onRemove={() => onRemovePending(i)} />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        {otherAtts.map(a => (
          <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-gray-100 pl-2 pr-1 py-0.5 text-xs">
            <button type="button" onClick={() => open(a)} className="inline-flex items-center gap-1 hover:text-blue-700" title={formatSize(a.size_bytes)}>
              <Paperclip className="h-3 w-3" />
              <span className="max-w-[10rem] truncate">{a.file_name}</span>
            </button>
            {canEdit && (
              <button type="button" onClick={() => onRemoveAttachment(a)} className="p-0.5 rounded-full hover:bg-gray-200 text-gray-400 hover:text-red-600" title="Anhang löschen">
                <X className="h-3 w-3" />
              </button>
            )}
          </span>
        ))}
        {pending.map((f, i) => pendingUrls[i] ? null : (
          <span key={`${f.name}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-blue-50 border border-blue-200 pl-2 pr-1 py-0.5 text-xs text-blue-800">
            <Paperclip className="h-3 w-3" />
            <span className="max-w-[10rem] truncate">{f.name}</span>
            <button type="button" onClick={() => onRemovePending(i)} className="p-0.5 rounded-full hover:bg-blue-100" title="Entfernen">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        {attachments.length === 0 && pending.length === 0 && (
          <span className="text-xs text-gray-400">Keine Dateianhänge</span>
        )}
        {canEdit && (
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-full border border-gray-300 px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            <Upload className="h-3 w-3" /> Datei
          </button>
        )}
      </div>
      {canEdit && (
        <>
          <p className="mt-1 text-[11px] text-gray-400 hidden sm:block">Dateien hierher ziehen oder „Datei“ wählen</p>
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
        </>
      )}
    </div>
  )
}
