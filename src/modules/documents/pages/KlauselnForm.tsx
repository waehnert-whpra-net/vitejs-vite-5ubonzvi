import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useKlausel, useSaveKlausel } from '@/modules/documents/hooks/useKlauseln'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { ArrowLeft, Save } from 'lucide-react'

export default function KlauselnForm() {
  const navigate = useNavigate()
  const { id } = useParams()
  const isEdit = !!id
  const { data: existing } = useKlausel(id ?? '')
  const saveKlausel = useSaveKlausel()

  const [form, setForm] = useState({ bezeichnung: '', inhalt: '', sort_order: '0' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!existing) return
    setForm({
      bezeichnung: existing.bezeichnung,
      inhalt: existing.inhalt,
      sort_order: existing.sort_order.toString(),
    })
  }, [existing])

  const set = (k: string, v: string) => setForm(f => ({ ...f, [k]: v }))

  const handleSave = async () => {
    if (!form.bezeichnung.trim()) { setError('Bezeichnung ist erforderlich'); return }
    if (!form.inhalt.trim()) { setError('Inhalt ist erforderlich'); return }
    setSaving(true); setError(null)
    try {
      await saveKlausel.mutateAsync({
        ...(isEdit ? { id } : {}),
        bezeichnung: form.bezeichnung.trim(),
        inhalt: form.inhalt.trim(),
        sort_order: parseInt(form.sort_order) || 0,
      })
      navigate('/documents/klauseln')
    } catch (e: any) {
      setError(e.message ?? 'Fehler beim Speichern')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Button variant="ghost" size="icon" onClick={() => navigate('/documents/klauseln')}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {isEdit ? 'Klausel bearbeiten' : 'Neue Klausel'}
          </h1>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Klauseldetails</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bezeichnung">Klauselbezeichnung</Label>
            <Input
              id="bezeichnung"
              value={form.bezeichnung}
              onChange={e => set('bezeichnung', e.target.value)}
              placeholder="z. B. Stornierungsbedingungen"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="inhalt">Klauselinhalt</Label>
            <Textarea
              id="inhalt"
              value={form.inhalt}
              onChange={e => set('inhalt', e.target.value)}
              placeholder="Hier den Klauseltext eingeben…"
              rows={8}
              className="resize-y font-mono text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sort_order">Reihenfolge</Label>
            <Input
              id="sort_order"
              type="number"
              value={form.sort_order}
              onChange={e => set('sort_order', e.target.value)}
              className="w-24"
            />
          </div>

          {error && <p className="text-sm text-red-600">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => navigate('/documents/klauseln')}>
              Abbrechen
            </Button>
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              <Save className="h-4 w-4" />
              {saving ? 'Wird gespeichert…' : 'Speichern'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
