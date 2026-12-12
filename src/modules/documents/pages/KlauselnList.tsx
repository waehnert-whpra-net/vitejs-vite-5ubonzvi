import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useKlauseln, useDeleteKlausel } from '@/modules/documents/hooks/useKlauseln'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Plus, Pencil, Trash2, FileText } from 'lucide-react'

export default function KlauselnList() {
  const navigate = useNavigate()
  const { data: klauseln = [], isLoading } = useKlauseln()
  const deleteKlausel = useDeleteKlausel()
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)

  if (isLoading) return <div className="p-6 text-gray-500">Wird geladen…</div>

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Klauseln</h1>
          <p className="text-gray-500 mt-1 text-sm">Textbausteine für Belege</p>
        </div>
        <Button onClick={() => navigate('/documents/klauseln/new')} className="gap-2">
          <Plus className="h-4 w-4" /> Neue Klausel
        </Button>
      </div>

      {klauseln.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-gray-400">
            <FileText className="h-10 w-10 mx-auto mb-3 opacity-30" />
            Noch keine Klauseln angelegt
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{klauseln.length} Klauseln</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {klauseln.map(k => (
                <div key={k.id} className="flex items-start gap-3 px-4 py-3 hover:bg-gray-50">
                  <div className="w-8 shrink-0 text-right text-sm font-medium text-gray-500 tabular-nums pt-0.5" title="Reihenfolge">
                    {k.sort_order}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-gray-900">{k.bezeichnung}</div>
                    <div className="text-xs text-gray-400 mt-0.5 line-clamp-2 whitespace-pre-line">
                      {k.inhalt}
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button
                      variant="ghost" size="icon"
                      onClick={() => navigate(`/documents/klauseln/${k.id}/edit`)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    {confirmDelete === k.id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          variant="destructive" size="sm"
                          onClick={async () => {
                            await deleteKlausel.mutateAsync(k.id)
                            setConfirmDelete(null)
                          }}
                        >Löschen</Button>
                        <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(null)}>
                          Abbrechen
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="ghost" size="icon"
                        onClick={() => setConfirmDelete(k.id)}
                      >
                        <Trash2 className="h-4 w-4 text-red-400" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
