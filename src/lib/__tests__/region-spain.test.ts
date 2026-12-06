import { describe, it, expect } from 'vitest'
import { COUNTRIES, COUNTRY_OPTIONS, countryCode, countryProfile, orgCountry, defaultJurisdiction, vatRateFor, currencyForCountry, firmCurrency, leaveRules, planningProfile, showsHospitality, spanishNationalHolidays, MADRID_HOLIDAYS_2027 } from '@/lib/region'
import { bankFormatFor, normaliseIban, validateBank } from '@/lib/bank-format'
import { calculateLeaveDays } from '@/lib/leave-utils'
import { buildStages, ES_STAGES, FRAMEWORK_LABELS, TEMPLATE_VERSIONS } from '@/lib/delivery/frameworks'

const d = (s: string) => new Date(s + 'T00:00:00')

describe('Spain as a country', () => {
  it('is recognised however it is written', () => {
    for (const v of ['ES', 'es', 'Spain', 'spain ', 'España', 'ESPAÑA', 'Espana']) expect(countryCode(v)).toBe('ES')
    for (const v of ['Estonia', 'EE', 'eesti']) expect(countryCode(v)).toBe('EE') // "es…" must not swallow Estonia
    expect(countryCode('Espoo')).toBeNull()
  })
  it('has euro, 21% VAT, Madrid time, IBAN and Spanish stages', () => {
    expect(countryProfile('Spain')).toMatchObject({ code: 'ES', currency: 'EUR', vatRate: 21, timezone: 'Europe/Madrid', bankFormat: 'iban', phonePrefix: '+34', stageFramework: 'ES_PROYECTO' })
    expect(vatRateFor('ES')).toBe(21)
    expect(currencyForCountry('ES')).toBe('EUR')
    expect(COUNTRY_OPTIONS).toContain('ES')
  })
  it('has no rule set yet, so no questionnaire is opened for it', () => {
    expect(COUNTRIES.ES.jurisdiction).toBeNull()
    expect(defaultJurisdiction({ siteCountry: 'Spain', orgCountry: 'ES' })).toBeNull()
    expect(defaultJurisdiction({ siteCountry: 'Estonia', orgCountry: 'ES' })).toBe('EE') // a Spanish firm's Estonian project still gets Estonia
  })
  it('a firm is Spanish from its settings or its head office, and a stale NGN default becomes EUR', () => {
    expect(orgCountry({ settings: { country: 'ES' } })).toBe('ES')
    expect(orgCountry({ offices: [{ country: 'España', isHeadOffice: true }] })).toBe('ES')
    expect(orgCountry({ defaultCurrency: 'EUR' })).toBeNull() // euro alone says nothing
    expect(firmCurrency({ defaultCurrency: 'NGN' }, 'ES')).toBe('EUR')
  })
  it('does not change Estonia, the UK or Nigeria', () => {
    expect(COUNTRIES.EE).toMatchObject({ vatRate: 24, timezone: 'Europe/Tallinn', jurisdiction: 'EE', stageFramework: 'EVS_932' })
    expect(COUNTRIES.GB).toMatchObject({ vatRate: 20, currency: 'GBP', jurisdiction: 'GB', stageFramework: 'RIBA' })
    expect(COUNTRIES.NG).toMatchObject({ vatRate: 7.5, currency: 'NGN', jurisdiction: null, stageFramework: 'NIGERIAN_CWA' })
  })
})

describe('Spanish planning wording and project parts', () => {
  it('uses licences from the town hall, and offers no document reader yet', () => {
    const p = planningProfile('ES')
    expect(p.title).toBe('Licences & Planning')
    expect(p.applicationTypes.join(' ')).toMatch(/Licencia de obra mayor/)
    expect(p.applicationTypes.join(' ')).toMatch(/Declaración responsable/)
    expect(p.sourceDocument).toBeNull()
    expect(p.statusLabels.APPROVED).toMatch(/concedida/)
  })
  it('hotel-only parts show only on hotel projects, as in Estonia', () => {
    expect(showsHospitality({ country: 'ES', projectType: 'OFFICE' })).toBe(false)
    expect(showsHospitality({ country: 'ES', projectType: 'HOTEL' })).toBe(true)
  })
})

describe('Spanish leave', () => {
  it('30 calendar days, public holidays inside leave count', () => {
    expect(leaveRules('ES')).toEqual({ dayBasis: 'calendar', annualDays: 30, skipPublicHolidays: false, maxRequestDays: 30 })
  })
  it('a full August is 31 calendar days, more than one request allows; 1–30 August is exactly 30', () => {
    expect(calculateLeaveDays(d('2027-08-01'), d('2027-08-30'), 'calendar')).toBe(30)
    expect(calculateLeaveDays(d('2027-08-01'), d('2027-08-31'), 'calendar')).toBe(31)
  })
  it('Estonia and the rest are unchanged', () => {
    expect(leaveRules('EE')).toMatchObject({ annualDays: 28, skipPublicHolidays: true })
    for (const c of ['GB', 'NG', null] as const) expect(leaveRules(c)).toMatchObject({ dayBasis: 'working', annualDays: 25 })
  })
})

describe('Spanish holidays', () => {
  const key = (x: Date) => `${x.getMonth() + 1}-${x.getDate()}`
  it('national dates for 2027, with Good Friday on 26 March', () => {
    const h = spanishNationalHolidays(2027)
    expect(h.map((x) => key(x.date))).toEqual(['1-1', '1-6', '3-26', '5-1', '8-15', '10-12', '11-1', '12-6', '12-8', '12-25'])
    expect(h.find((x) => key(x.date) === '3-26')?.name).toBe('Viernes Santo')
  })
  it('Good Friday moves with Easter (3 April 2026, 14 April 2028)', () => {
    expect(spanishNationalHolidays(2026).map((x) => key(x.date))).toContain('4-3')
    expect(spanishNationalHolidays(2028).map((x) => key(x.date))).toContain('4-14')
  })
  it('the Madrid 2027 calendar is the 12 regional dates plus the city’s two', () => {
    expect(MADRID_HOLIDAYS_2027).toHaveLength(14)
    expect(MADRID_HOLIDAYS_2027.filter((h) => !h.local).map((h) => h.date)).toEqual(['2027-01-01', '2027-01-06', '2027-03-19', '2027-03-25', '2027-03-26', '2027-05-01', '2027-08-16', '2027-10-12', '2027-11-01', '2027-12-06', '2027-12-08', '2027-12-25'])
    expect(MADRID_HOLIDAYS_2027.filter((h) => h.local).map((h) => h.date)).toEqual(['2027-05-15', '2027-11-09'])
    // every date is a real day, in order, with no repeats
    const dates = MADRID_HOLIDAYS_2027.map((h) => h.date)
    expect([...dates].sort()).toEqual(dates)
    expect(new Set(dates).size).toBe(dates.length)
    for (const x of dates) expect(new Date(`${x}T00:00:00Z`).toISOString().slice(0, 10)).toBe(x)
  })
  it('the regional calendar agrees with the national rule, except where Madrid moved or added a day', () => {
    const national = spanishNationalHolidays(2027).map((x) => `2027-${String(x.date.getMonth() + 1).padStart(2, '0')}-${String(x.date.getDate()).padStart(2, '0')}`)
    const madrid = new Set(MADRID_HOLIDAYS_2027.map((h) => h.date))
    // 15 August 2027 is a Sunday: Madrid moved it to Monday 16
    expect(national.filter((x) => !madrid.has(x))).toEqual(['2027-08-15'])
    expect(new Date('2027-08-15T00:00:00Z').getUTCDay()).toBe(0)
  })
})

describe('Spanish bank details', () => {
  it('a Spanish office asks for an IBAN', () => {
    expect(bankFormatFor('Spain', null)).toBe('iban')
    expect(bankFormatFor(null, 'ES')).toBe('iban')
  })
  it('accepts a valid Spanish IBAN (24 characters) with or without spaces', () => {
    expect(normaliseIban('ES91 2100 0418 4502 0005 1332')).toBe('ES9121000418450200051332')
    expect(validateBank('iban', { accountNumber: 'ES9121000418450200051332', bankCode: 'CAIXESBBXXX' })).toMatchObject({ ok: true, bankCode: 'CAIXESBBXXX' })
  })
  it('rejects a Spanish IBAN of the wrong length or with a wrong check digit', () => {
    expect(normaliseIban('ES91 2100 0418 4502 0005 133')).toBeNull()
    expect(normaliseIban('ES92 2100 0418 4502 0005 1332')).toBeNull()
    const r = validateBank('iban', { accountNumber: 'ES00' })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/Spanish ones start with ES and have 24/)
  })
  it('Estonian and UK IBANs still pass', () => {
    expect(normaliseIban('EE38 2200 2210 2014 5685')).toBe('EE382200221020145685')
    expect(normaliseIban('GB29 NWBK 6016 1331 9268 19')).toBe('GB29NWBK60161331926819')
  })
})

describe('Spanish project phases', () => {
  it('six phases from estudios previos to final de obra', () => {
    expect(ES_STAGES.map((s) => s.code)).toEqual(['ES1', 'ES2', 'ES3', 'ES4', 'ES5', 'ES6'])
    expect(FRAMEWORK_LABELS.ES).toMatch(/Spanish project phases/)
    expect(TEMPLATE_VERSIONS.ES).toBe('ES-LOE-CTE-1')
  })
  it('the licence sits on the proyecto básico and works start only after the proyecto de ejecución', () => {
    const built = buildStages('ES')
    expect(built).toHaveLength(6)
    expect(built[2].items.map((i) => i.title).join(' ')).toMatch(/licence applied for, or sworn declaration filed/i)
    expect(built[3].items.map((i) => i.title).join(' ')).toMatch(/before works start/)
    expect(built[5].items.map((i) => i.title).join(' ')).toMatch(/certificado final de obra/)
    // no CWA approval chain or UK wording leaks in
    expect(built.flatMap((s) => s.items).some((i) => /CWA|RIBA|Accor/.test(i.title))).toBe(false)
  })
  it('the other frameworks are untouched', () => {
    expect(buildStages('EVS')).toHaveLength(6)
    expect(buildStages('RIBA')).toHaveLength(8)
  })
})
