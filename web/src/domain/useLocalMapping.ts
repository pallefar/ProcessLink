import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'

type Source = 'sample' | 'imported' | 'map'
type Phase = 'running' | 'review' | 'done' | 'cancelled' | 'failed'
type Mapping = Record<string, { step: string; confidence: number }>
type Step = { id: string; name: string }
export type MappingActivity = { status: Phase; review: () => void }

// Only status and a focus action cross the page boundary. Neither workspace
// data nor sidecar output is copied into Skybar, history or browser storage.
export const ReportMapping = createContext<(activity: MappingActivity | null) => void>(() => {})

export function useLocalMapping(source: Source, scope: object | null, vocabulary: string, review: () => void) {
  const report = useContext(ReportMapping)
  const pending = useRef<AbortController | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [phase, setPhase] = useState<Phase | null>(null)
  const allowed = (source === 'sample' || source === 'map') && scope !== null && !!vocabulary

  // Changing a filter, dataset, map or vocabulary invalidates the response,
  // even when a server finishes after the browser aborted the request.
  useLayoutEffect(() => {
    setMapping({})
    setPhase(null)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [scope, source, vocabulary])

  useLayoutEffect(() => {
    report(phase ? { status: phase, review } : null)
    return () => report(null)
  }, [phase, report, review])

  function cancel() {
    if (!pending.current) return
    pending.current.abort()
    pending.current = null
    setPhase('cancelled')
  }

  async function compare(activities: string[], steps: Step[]) {
    if (!allowed || pending.current || !activities.length || !steps.length) return
    const request = new AbortController()
    pending.current = request
    setMapping({})
    setPhase('running')
    try {
      const response = await fetch('http://127.0.0.1:4183/api/map', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        signal: request.signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
        body: JSON.stringify({ activities, steps: steps.map(step => ({ id: step.id, label: step.name })) }),
      })
      if (!response.ok) throw new Error()
      const data = await response.json() as { mapping: Record<string, string>; confidence?: Record<string, number> }
      if (request.signal.aborted) return
      if (!data.mapping || typeof data.mapping !== 'object' || Array.isArray(data.mapping)) throw new Error()
      const labels = new Set(activities)
      const ids = new Set(steps.map(step => step.id))
      const next: Mapping = Object.create(null)
      for (const [label, step] of Object.entries(data.mapping)) {
        const confidence = data.confidence?.[label] ?? 0
        if (!labels.has(label) || !ids.has(step) || !Number.isFinite(confidence)) throw new Error()
        next[label] = { step, confidence }
      }
      setMapping(next)
      setPhase(Object.keys(next).length ? 'review' : 'done')
    } catch {
      if (!request.signal.aborted) setPhase('failed')
    } finally {
      if (pending.current === request) pending.current = null
    }
  }

  return { mapping, compare, cancel, busy: phase === 'running', allowed,
    error: phase === 'failed' ? 'The local comparison failed. Check the sidecar and try again.' : '' }
}
