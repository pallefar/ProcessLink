import type { SkybarRun } from './SkybarAgents'
import type { MappingActivity } from '../../domain/useLocalMapping'

const stage: Record<MappingActivity['status'], string> = {
  running: 'Comparing steps on this device',
  review: 'Check the suggested matches',
  done: 'No matches returned',
  cancelled: 'Stopped waiting for a comparison',
  failed: 'Check the local sidecar and try again',
}

export function activityRuns(page: string, mapping: MappingActivity | null, answer: 'review' | 'done' | null): SkybarRun[] {
  const runs: SkybarRun[] = []
  if (mapping && (page === 'mining' || page === 'osMaps')) {
    runs.push({ id: 'comparison', agent: page === 'mining' ? 'Sample log alignment' : 'Map comparison',
      status: mapping.status, stage: stage[mapping.status] })
  }
  if (answer) runs.push({ id: 'answer', agent: 'Ask ProcessLink', status: answer,
    stage: answer === 'review' ? 'Check the items marked To verify' : 'Local answer available' })
  return runs
}
