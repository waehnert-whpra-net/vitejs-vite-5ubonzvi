import { useEmployeeContacts } from '@/hooks/useContacts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UserCog } from 'lucide-react'

export type HandoverReturnValues = {
  handover_date: string
  handover_time: string
  handover_by_contact_id: string
  handover_notes: string
  return_date: string
  return_time: string
  return_by_contact_id: string
  return_notes: string
}

type Props = {
  values: HandoverReturnValues
  onChange: (field: keyof HandoverReturnValues, value: string) => void
  /** Datum, Uhrzeit und "Durch wen" in einer Zeile (sonst: Durch wen unter Datum/Uhrzeit) */
  singleRow?: boolean
}

/** Kästen "Übergabe" und "Rückgabe" (identisch für Einzelnutzung und Gastro-Event). "Durch wen": nur Mitarbeiter. */
export default function HandoverReturnCards({ values, onChange, singleRow = false }: Props) {
  const { data: employees = [] } = useEmployeeContacts()

  const section = (
    title: string,
    prefix: 'handover' | 'return',
    am: string,
    um: string,
    notesLabel: string,
  ) => {
    const byField = `${prefix}_by_contact_id` as keyof HandoverReturnValues
    const byValue = values[byField] ?? ''
    const known = employees.some(e => e.id === byValue)
    return (
      <Card>
        <CardHeader><CardTitle className="text-lg">{title}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className={singleRow ? 'grid grid-cols-[10rem_7rem_minmax(0,1fr)] gap-3' : 'space-y-4'}>
            <div className={singleRow ? 'contents' : 'grid grid-cols-2 gap-3'}>
            <div>
              <Label>{am}</Label>
              <Input className="mt-1" type="date"
                value={values[`${prefix}_date` as keyof HandoverReturnValues] ?? ''}
                onChange={e => onChange(`${prefix}_date` as keyof HandoverReturnValues, e.target.value)} />
            </div>
            <div>
              <Label>{um}</Label>
              <Input className="mt-1" type="time"
                value={values[`${prefix}_time` as keyof HandoverReturnValues] ?? ''}
                onChange={e => onChange(`${prefix}_time` as keyof HandoverReturnValues, e.target.value)} />
            </div>
            </div>
          <div>
            <Label className="flex items-center gap-1.5">
              <UserCog className="h-3.5 w-3.5 text-gray-400" />
              Durch wen
              {!singleRow && <span className="text-xs font-normal text-gray-400 ml-1">(Mitarbeiter)</span>}
            </Label>
            <select
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
              value={byValue}
              onChange={e => onChange(byField, e.target.value)}
            >
              <option value="">— Mitarbeiter auswählen —</option>
              {byValue && !known && <option value={byValue}>(gespeicherter Kontakt)</option>}
              {employees.map(e => (
                <option key={e.id} value={e.id}>
                  {[e.first_name, e.last_name].filter(Boolean).join(' ')}
                </option>
              ))}
            </select>
          </div>
          </div>
          <div>
            <Label>{notesLabel}</Label>
            <textarea
              className="mt-1 w-full min-h-16 p-3 rounded-md border border-input bg-background text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              value={values[`${prefix}_notes` as keyof HandoverReturnValues] ?? ''}
              onChange={e => onChange(`${prefix}_notes` as keyof HandoverReturnValues, e.target.value)}
            />
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <>
      {section('Übergabe', 'handover', 'Übergabe am', 'Übergabe um', 'Übergabe Bemerkungen')}
      {section('Rückgabe', 'return', 'Rückgabe am', 'Rückgabe um', 'Rückgabe Bemerkungen')}
    </>
  )
}
