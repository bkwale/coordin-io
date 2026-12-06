import type { Jurisdiction, RuleSet } from './types'
import { EE_RULESET } from './datasets/ee'
import { GB_RULESET } from './datasets/gb'
import { ES_RULESET } from './datasets/es'

export * from './types'
export { match, groupByDiscipline, diffChecklists } from './engine'

/** Registry of jurisdiction rule sets. UK and PL datasets slot in here. */
const RULESETS: Partial<Record<Jurisdiction, RuleSet>> = {
  EE: EE_RULESET,
  GB: GB_RULESET, // England only (v1)
  ES: ES_RULESET, // Building Code (CTE) only: fire, accessibility, energy, noise, health. No LOE, site safety or licensing yet
}

export function getRuleSet(jurisdiction: Jurisdiction): RuleSet | null {
  return RULESETS[jurisdiction] ?? null
}

export const AVAILABLE_JURISDICTIONS = Object.keys(RULESETS) as Jurisdiction[]

export const DISCIPLINE_LABELS: Record<string, { en: string; et: string; es: string }> = {
  permit: { en: 'Permits & notices', et: 'Load ja teatised', es: 'Licencias' },
  planning: { en: 'Planning', et: 'Planeering', es: 'Urbanismo' },
  design: { en: 'Design documentation', et: 'Projekteerimine', es: 'Proyecto' },
  supervision: { en: 'Supervision', et: 'Järelevalve', es: 'Dirección de obra' },
  fire: { en: 'Fire safety', et: 'Tuleohutus', es: 'Seguridad en caso de incendio' },
  energy: { en: 'Energy performance', et: 'Energiatõhusus', es: 'Ahorro de energía' },
  sound: { en: 'Sound insulation', et: 'Heliisolatsioon', es: 'Protección frente al ruido' },
  accessibility: { en: 'Accessibility', et: 'Ligipääsetavus', es: 'Accesibilidad' },
  infrastructure: { en: 'Infrastructure & utilities', et: 'Taristu ja tehnovõrgud', es: 'Instalaciones y salubridad' },
  environment: { en: 'Environment', et: 'Keskkond', es: 'Medio ambiente' },
}
