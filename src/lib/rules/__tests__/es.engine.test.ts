import { describe, it, expect } from 'vitest'
import { match, getRuleSet, AVAILABLE_JURISDICTIONS, DISCIPLINE_LABELS } from '../index'
import { ES_RULESET, accessibleRooms, accessibleParking, requiredR, stairClass, evacH, safetyStudy, needsProject, madridLicence, SAFETY_STUDY_BUDGET_EUR } from '../datasets/es'
import { ProjectParametersSchema } from '../schema'
import { ES_FIXTURES, ES_RULE_IDS } from './es.fixtures'
import type { ProjectParameters } from '../types'

const P = (over: Partial<ProjectParameters>): ProjectParameters => ({ jurisdiction: 'ES', buildingType: 'non_residential', workType: 'new_build', grossFloorArea: 1000, height: 10, storeys: 3, ...over })

describe('ES rule set — shape', () => {
  it('is registered and versioned', () => {
    expect(getRuleSet('ES')).toBe(ES_RULESET)
    expect(AVAILABLE_JURISDICTIONS).toContain('ES')
    expect(ES_RULESET.version).toBe('ES-0.2')
  })
  it('has unique, well-formed rule IDs', () => {
    const ids = ES_RULESET.rules.map((r) => r.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^ES\.[A-Z]+\.[A-Z0-9_]+$/)
  })
  it('every rule cites one of the four loaded texts, has a Spanish title and belongs to Spain', () => {
    for (const r of ES_RULESET.rules) {
      expect(r.jurisdiction).toBe('ES')
      expect(r.citation, r.id).toMatch(/^(DB-(SI|SUA|HE|HR|HS)|LOE art\.|RD 1627\/1997 art\.|Ordenanza 6\/2022)/)
      expect(r.source, r.id).toMatch(/^(CTE DB-|Ley 38\/1999|RD 1627\/1997|Ordenanza 6\/2022)/)
      expect(r.titleLocal, r.id).toBeTruthy()
    }
  })
  it('has no planning rules yet (PGOUM not loaded), and every area has a Spanish label', () => {
    const disciplines = new Set(ES_RULESET.rules.map((r) => r.discipline))
    expect(disciplines.has('planning')).toBe(false)
    for (const d of disciplines) expect(DISCIPLINE_LABELS[d].es).toBeTruthy()
  })
  it('marks the structure table as not yet eyeballed', () => {
    for (const r of ES_RULESET.rules.filter((x) => x.id.startsWith('ES.FIRE.STRUCTURE_R'))) expect(r.confidence).toBe('medium')
  })
  it('fixtures cover every rule', () => {
    const defined = ES_RULESET.rules.map((r) => r.id)
    expect(ES_RULE_IDS.filter((id) => !defined.includes(id))).toEqual([])
    const expected = new Set(ES_FIXTURES.flatMap((f) => f.expect))
    expect(defined.filter((id) => !expected.has(id))).toEqual([])
    expect(ES_FIXTURES.length).toBeGreaterThanOrEqual(130)
    expect(new Set(ES_FIXTURES.map((f) => f.name)).size).toBe(ES_FIXTURES.length)
  })
})

describe('ES rules engine — fixtures', () => {
  for (const f of ES_FIXTURES) {
    it(f.name, () => {
      const ids = new Set(match(f.params, ES_RULESET).map((c) => c.ruleId))
      for (const id of f.expect) expect(ids, `expected ${id}`).toContain(id)
      for (const id of f.absent ?? []) expect(ids, `did not expect ${id}`).not.toContain(id)
    })
  }
  it('never throws on the bare minimum answers, and predicates are pure', () => {
    const p = P({})
    const a = match(p, ES_RULESET).map((c) => c.ruleId)
    expect(match(p, ES_RULESET).map((c) => c.ruleId)).toEqual(a)
    for (const r of ES_RULESET.rules) expect(() => r.because?.(p)).not.toThrow()
  })
  it('exactly one structure class and at most one stair class per project', () => {
    for (const f of ES_FIXTURES) {
      const ids = match(f.params, ES_RULESET).map((c) => c.ruleId)
      expect(ids.filter((i) => i.startsWith('ES.FIRE.STRUCTURE_R')).length, f.name).toBeLessThanOrEqual(1)
      expect(ids.filter((i) => i.startsWith('ES.FIRE.STAIR_')).length, f.name).toBeLessThanOrEqual(1)
    }
  })
})

describe('ES helpers — figures from the tables', () => {
  it('accessible rooms follow DB-SUA 9 table 1.1', () => {
    const t: [number, number][] = [[4, 0], [5, 1], [50, 1], [51, 2], [100, 2], [101, 4], [150, 4], [151, 6], [200, 6], [201, 8], [250, 8], [251, 9], [300, 9], [301, 10]]
    for (const [n, want] of t) expect(accessibleRooms(n), `${n} rooms`).toBe(want)
  })
  it('accessible parking: 1 per 33 for public uses, 1 per 50 then 1 per 100 for the rest', () => {
    expect(accessibleParking(P({ esUse: 'comercial', parkingSpaces: 33 }))).toBe(1)
    expect(accessibleParking(P({ esUse: 'comercial', parkingSpaces: 34 }))).toBe(2)
    expect(accessibleParking(P({ esUse: 'publica_concurrencia', parkingSpaces: 100 }))).toBe(4)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 50 }))).toBe(1)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 51 }))).toBe(2)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 200 }))).toBe(4)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 201 }))).toBe(5)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 300 }))).toBe(5)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 301 }))).toBe(6)
    expect(accessibleParking(P({ esUse: 'administrativo', parkingSpaces: 0 }))).toBe(0)
  })
  it('structure and stairs use the evacuation height, falling back to the building height', () => {
    expect(evacH(P({ height: 20 }))).toBe(20)
    expect(evacH(P({ height: 20, evacuationHeight: 16 }))).toBe(16)
    expect(requiredR(P({ esUse: 'administrativo', evacuationHeight: 15 }))).toBe(60)
    expect(requiredR(P({ esUse: 'administrativo', evacuationHeight: 15.1 }))).toBe(90)
    expect(requiredR(P({ esUse: 'comercial', evacuationHeight: 28 }))).toBe(120)
    expect(requiredR(P({ esUse: 'comercial', evacuationHeight: 28.1 }))).toBe(180)
    expect(requiredR(P({}))).toBeNull()
    expect(stairClass(P({ esUse: 'docente', evacuationHeight: 14 }))).toBe('unprotected')
    expect(stairClass(P({ esUse: 'docente', evacuationHeight: 14.1 }))).toBe('protected')
    expect(stairClass(P({ esUse: 'aparcamiento' }))).toBeNull()
    expect(stairClass(P({ esUse: 'administrativo', workType: 'demolition' }))).toBeNull()
  })
  it('the checklist shows the worked figure in the reason', () => {
    const list = match(P({ esUse: 'residencial_publico', hotelRooms: 120, parkingSpaces: 0, grossFloorArea: 4000 }), ES_RULESET)
    expect(list.find((c) => c.ruleId === 'ES.ACCESS.HOTEL_ROOMS')?.because).toBe('120 rooms → at least 4 accessible')
    const office = match(P({ esUse: 'administrativo', parkingSpaces: 90, grossFloorArea: 3000 }), ES_RULESET)
    expect(office.find((c) => c.ruleId === 'ES.ENERGY.HE6_EV_CHARGING')?.because).toBe('90 spaces → conduits for at least 18, and 3 charging stations')
    expect(office.find((c) => c.ruleId === 'ES.ACCESS.PARKING')?.because).toContain('at least 2 accessible')
    expect(office.find((c) => c.ruleId === 'ES.ENERGY.HE5_RENEWABLE_ELECTRICITY')?.because).toContain('P1 = 30.0 kW')
    expect(office.find((c) => c.ruleId === 'ES.FIRE.STRUCTURE_R60')?.because).toContain('building height used')
  })
})

describe('ES helpers — LOE, RD 1627 and Madrid', () => {
  it('the safety-study budget is 75 million pesetas at the fixed rate', () => {
    expect(SAFETY_STUDY_BUDGET_EUR).toBe(Math.round((75_000_000 / 166.386) * 100) / 100)
  })
  it('safety study is decided only when every test can be answered', () => {
    expect(safetyStudy(P({}))).toBeNull()
    expect(safetyStudy(P({ esBudget: 1_000_000 }))).toBe('full')
    expect(safetyStudy(P({ esBudget: 100, constructionDays: 25 }))).toBeNull() // person-days unknown
    expect(safetyStudy(P({ esBudget: 100, constructionDays: 25, personDays: 100 }))).toBe('basic')
    expect(safetyStudy(P({ esBudget: 100, peakWorkers: 20, personDays: 500 }))).toBe('basic')
    expect(safetyStudy(P({ esBudget: 100, constructionDays: 25, peakWorkers: 20 }))).toBe('basic') // 500 person-days at most
    expect(safetyStudy(P({ esBudget: 100, constructionDays: 26, peakWorkers: 20 }))).toBeNull()   // could be 520
  })
  it('needsProject never assumes on an unclear reform', () => {
    expect(needsProject(P({ workType: 'reconstruction' }))).toBeNull()
    expect(needsProject(P({ workType: 'reconstruction', alterConfiguration: false }))).toBe(false)
    expect(needsProject(P({ workType: 'demolition', heritage: true }))).toBe(false)
  })
  it('Madrid route is only decided for the city of Madrid', () => {
    expect(madridLicence(P({ esUse: 'administrativo' }))).toBeNull()
    expect(madridLicence(P({ esUse: 'administrativo', esMadrid: false }))).toBeNull()
    expect(madridLicence(P({ esUse: 'administrativo', esMadrid: true }))).toBe(true)
  })
  it('the safety-study reason names the trigger', () => {
    const list = match(P({ esUse: 'administrativo', esBudget: 2_000_000, constructionDays: 200, peakWorkers: 40 }), ES_RULESET)
    expect(list.find((c) => c.ruleId === 'ES.SAFETY.STUDY_FULL')?.because).toBe('budget €2,000,000 ≥ €450,759.08; 200 working days with 40 workers at once')
  })
})

describe('ES questionnaire schema', () => {
  it('accepts the Spanish answers', () => {
    const r = ProjectParametersSchema.safeParse(P({ esUse: 'residencial_publico', evacuationHeight: 12.5, occupancy: 120, hotelRooms: 60, upperUsefulArea: 900, fullRenovation: false, envelopeOver25: true, dhwLitresPerDay: 3000, esRadonZone: 'I', salesArea: 0, esBudget: 1_200_000.5, personDays: 900, designers: 2, contractors: 4, constructionDays: 180, peakWorkers: 25, publicClient: true, alterConfiguration: true, esMadrid: true }))
    expect(r.success).toBe(true)
  })
  it('rejects an unknown use or radon zone', () => {
    expect(ProjectParametersSchema.safeParse({ ...P({}), esUse: 'oficina' }).success).toBe(false)
    expect(ProjectParametersSchema.safeParse({ ...P({}), esRadonZone: 'III' }).success).toBe(false)
    expect(ProjectParametersSchema.safeParse({ ...P({}), occupancy: -1 }).success).toBe(false)
  })
  it('an Estonian or English project gets no Spanish rule, and Spanish answers add nothing to theirs', () => {
    const ee = getRuleSet('EE')!, gb = getRuleSet('GB')!
    const base: ProjectParameters = { jurisdiction: 'EE', buildingType: 'non_residential', workType: 'new_build', grossFloorArea: 1800, height: 14, storeys: 4 }
    const withEs = { ...base, esUse: 'administrativo' as const, evacuationHeight: 30, hotelRooms: 80, esRadonZone: 'II' as const, esBudget: 5e6, designers: 3, esMadrid: true, alterConfiguration: true, publicClient: true }
    expect(match(withEs, ee).map((c) => c.ruleId)).toEqual(match(base, ee).map((c) => c.ruleId))
    expect(match({ ...withEs, jurisdiction: 'GB' }, gb).map((c) => c.ruleId)).toEqual(match({ ...base, jurisdiction: 'GB' }, gb).map((c) => c.ruleId))
    expect(match(withEs, ee).some((c) => c.ruleId.startsWith('ES.'))).toBe(false)
  })
})
