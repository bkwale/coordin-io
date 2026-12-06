/**
 * Country defaults in one place. Coordin serves practices in Estonia, the UK, Spain and Nigeria (CWA);
 * everything that differs by country — currency, VAT, time zone, rule set, stage framework,
 * address wording, bank format — is read from here, never hard-coded in a page.
 * Client-safe: no database access.
 */

export type CountryCode = 'EE' | 'GB' | 'ES' | 'NG'
export type RuleJurisdiction = 'EE' | 'GB' | 'ES'
export type CurrencyCode = 'EUR' | 'GBP' | 'NGN' | 'USD'
export type StageFramework = 'EVS_932' | 'RIBA' | 'ES_PROYECTO' | 'NIGERIAN_CWA' | 'INTERNATIONAL' | 'DESIGN_BUILD' | 'CUSTOM'
export type BankFormat = 'iban' | 'uk_sort_code' | 'nuban'

export interface CountryProfile {
  code: CountryCode
  name: string
  currency: CurrencyCode
  /** Standard VAT rate, percent. EE 24% from 1 July 2025; GB 20%; ES 21% (IVA tipo general, Ley 37/1992 art. 90); NG 7.5%. */
  vatRate: number
  timezone: string
  /** Rule set on the Regulatory page, or null where Coordin has none yet. */
  jurisdiction: RuleJurisdiction | null
  stageFramework: StageFramework
  bankFormat: BankFormat
  phonePrefix: string
  regionLabel: string
  placeholders: { region: string; city: string; postcode: string; planningAuthority: string; buildingControl: string; address: string }
  /** Hint under the planning-authority field. */
  planningHint: string
}

export const COUNTRIES: Record<CountryCode, CountryProfile> = {
  EE: {
    code: 'EE', name: 'Estonia', currency: 'EUR', vatRate: 24, timezone: 'Europe/Tallinn', jurisdiction: 'EE', stageFramework: 'EVS_932', bankFormat: 'iban', phonePrefix: '+372',
    regionLabel: 'County (maakond)',
    placeholders: { region: 'e.g. Harju maakond', city: 'e.g. Tallinn', postcode: 'e.g. 10111', planningAuthority: 'e.g. Tallinna Linnaplaneerimise Amet', buildingControl: 'e.g. Tallinna Linnaplaneerimise Amet (ehitusluba)', address: 'e.g. Narva mnt 5, Tallinn' },
    planningHint: 'The local government that issues planning conditions and the building permit',
  },
  GB: {
    code: 'GB', name: 'United Kingdom', currency: 'GBP', vatRate: 20, timezone: 'Europe/London', jurisdiction: 'GB', stageFramework: 'RIBA', bankFormat: 'uk_sort_code', phonePrefix: '+44',
    regionLabel: 'County',
    placeholders: { region: 'e.g. Greater Manchester', city: 'e.g. Manchester', postcode: 'e.g. M1 1AE', planningAuthority: 'e.g. Manchester City Council', buildingControl: 'e.g. Registered building control approver or local authority', address: 'e.g. 12 Ancoats Yard, Manchester' },
    planningHint: 'UK local planning authority for this site',
  },
  // Spain: Building Code rule set only (see rules/datasets/es.ts). Mainland and Balearics only: the Canaries, Ceuta and Melilla use other taxes (IGIC, IPSI), not IVA.
  ES: {
    code: 'ES', name: 'Spain', currency: 'EUR', vatRate: 21, timezone: 'Europe/Madrid', jurisdiction: 'ES', stageFramework: 'ES_PROYECTO', bankFormat: 'iban', phonePrefix: '+34',
    regionLabel: 'Province / region (provincia / comunidad autónoma)',
    placeholders: { region: 'e.g. Comunidad de Madrid', city: 'e.g. Madrid', postcode: 'e.g. 28013', planningAuthority: 'e.g. Ayuntamiento de Madrid (Agencia de Actividades)', buildingControl: 'e.g. Ayuntamiento de Madrid, or a collaborating body (ECU)', address: 'e.g. Calle de Alcalá 45, Madrid' },
    planningHint: 'The town hall (ayuntamiento) that grants the building licence',
  },
  NG: {
    code: 'NG', name: 'Nigeria', currency: 'NGN', vatRate: 7.5, timezone: 'Africa/Lagos', jurisdiction: null, stageFramework: 'NIGERIAN_CWA', bankFormat: 'nuban', phonePrefix: '+234',
    regionLabel: 'State',
    placeholders: { region: 'e.g. Lagos State', city: 'e.g. Lagos', postcode: 'e.g. 101233', planningAuthority: 'e.g. Lagos State Physical Planning Permit Authority', buildingControl: 'e.g. LASBCA', address: 'e.g. 5 Admiralty Way, Lekki' },
    planningHint: 'Nigerian state planning authority or FCT equivalent',
  },
}

/** Order shown in country pickers. */
export const COUNTRY_OPTIONS: CountryCode[] = ['EE', 'GB', 'ES', 'NG']

/** Any stored country text ("Estonia", "EE", "England", "United Kingdom", "Spain", "España", "Nigeria", "NG") → code, or null. */
export function countryCode(v: string | null | undefined): CountryCode | null {
  const t = (v ?? '').trim().toLowerCase()
  if (!t) return null
  if (t === 'ee' || t.startsWith('eston') || t === 'eesti') return 'EE'
  if (t === 'gb' || t === 'uk' || t.startsWith('england') || t.startsWith('united kingdom') || t.startsWith('great britain')) return 'GB'
  if (t === 'es' || t.startsWith('spain') || t.startsWith('españa') || t.startsWith('espana')) return 'ES'
  if (t === 'ng' || t.startsWith('nigeria')) return 'NG'
  return null
}

export function countryProfile(v: string | null | undefined): CountryProfile | null {
  const c = countryCode(v)
  return c ? COUNTRIES[c] : null
}

const CURRENCY_COUNTRY: Partial<Record<string, CountryCode>> = { NGN: 'NG', GBP: 'GB' }

/**
 * The firm's home country: an explicit settings.country, a sandbox region, the head office, then its currency.
 * EUR alone is not enough to say Estonia — returns null rather than guess.
 */
export function orgCountry(org: { settings?: unknown; defaultCurrency?: string | null; offices?: Array<{ country?: string | null; isHeadOffice?: boolean | null }> | null } | null | undefined): CountryCode | null {
  if (!org) return null
  const s = (org.settings && typeof org.settings === 'object' ? org.settings : {}) as Record<string, unknown>
  const explicit = countryCode(typeof s.country === 'string' ? s.country : null)
  if (explicit) return explicit
  const sb = s.sandbox as { region?: string; convertedAt?: string | null } | undefined
  const fromSandbox = sb && !sb.convertedAt ? countryCode(sb.region) : null
  if (fromSandbox) return fromSandbox
  const offices = org.offices ?? []
  const head = offices.find((o) => o.isHeadOffice) ?? offices[0]
  const fromOffice = countryCode(head?.country)
  if (fromOffice) return fromOffice
  return CURRENCY_COUNTRY[org.defaultCurrency ?? ''] ?? null
}

/**
 * Which rule set a project's questionnaire opens on. Both stay selectable — this only picks the start.
 * Order: the project's own jurisdiction/country → the firm's country.
 */
export function defaultJurisdiction(input: { projectJurisdiction?: string | null; siteCountry?: string | null; orgCountry?: CountryCode | null }): RuleJurisdiction | null {
  for (const v of [input.projectJurisdiction, input.siteCountry]) {
    const c = countryCode(v)
    if (c) return COUNTRIES[c].jurisdiction
  }
  return input.orgCountry ? COUNTRIES[input.orgCountry].jurisdiction : null
}

/** Currency for a new record: what was sent → the project's → the firm's → by firm country → EUR. */
export function resolveCurrency(...candidates: Array<string | null | undefined>): CurrencyCode {
  for (const c of candidates) if (c === 'EUR' || c === 'GBP' || c === 'NGN' || c === 'USD') return c
  return 'EUR'
}

/**
 * The firm's currency. organisations.default_currency is NOT NULL with an old NGN default, so a stored NGN on a
 * non-Nigerian firm is treated as "never chosen" and the country's currency wins.
 */
export function firmCurrency(org: { defaultCurrency?: string | null } | null | undefined, country: CountryCode | null | undefined): CurrencyCode {
  if (org?.defaultCurrency === 'NGN' && country && country !== 'NG') return COUNTRIES[country].currency
  return resolveCurrency(org?.defaultCurrency, country ? COUNTRIES[country].currency : null)
}

/** Standard VAT rate for a firm/country; null = unknown (caller asks the user). */
export function vatRateFor(country: CountryCode | null | undefined): number | null {
  return country ? COUNTRIES[country].vatRate : null
}

/** Default currency when a firm is created for a country. */
export function currencyForCountry(country: CountryCode | null | undefined): CurrencyCode | null {
  return country ? COUNTRIES[country].currency : null
}

/* ── Planning / permits wording by country ─────────────────── */

export interface PlanningProfile {
  /** Page title. */
  title: string
  /** Suggested application types (the field stays free text). */
  applicationTypes: string[]
  placeholders: { authority: string; type: string; reference: string; portal: string; consultant: string; trigger: string; submission: string }
  /** Country wording for the shared status list; anything not listed keeps the default label. */
  statusLabels: Partial<Record<string, string>>
  conditionTypeLabels: Partial<Record<string, string>>
  /** What the document the AI reads is called here, or null if Coordin has no reader for this country. */
  sourceDocument: string | null
}

const GB_PLANNING: PlanningProfile = {
  title: 'Planning Applications',
  applicationTypes: ['Full planning', 'Outline planning', 'Reserved matters', 'Householder', 'Listed building consent', 'Prior approval', 'Lawful development certificate', 'Discharge of conditions', 'Variation of condition (s73)', 'Non-material amendment (s96A)'],
  placeholders: { authority: 'e.g. London Borough of Camden', type: 'e.g. Full planning, Listed building consent', reference: 'e.g. 2026/1234/FUL', portal: 'https://planning.authority.gov.uk/...', consultant: 'e.g. Smith Planning Ltd', trigger: 'e.g. Before superstructure', submission: 'e.g. Drainage strategy report' },
  statusLabels: {},
  conditionTypeLabels: {},
  sourceDocument: 'planning decision notice',
}

export const PLANNING: Record<CountryCode, PlanningProfile> = {
  GB: GB_PLANNING,
  EE: {
    title: 'Permits & Planning',
    applicationTypes: ['Projekteerimistingimused (design conditions)', 'Detailplaneering (detailed plan)', 'Ehitusteatis (building notice)', 'Ehitusluba (building permit)', 'Kasutusteatis (use notice)', 'Kasutusluba (use permit)', 'Muinsuskaitse kooskõlastus (heritage approval)'],
    placeholders: { authority: 'e.g. Tallinna Linnaplaneerimise Amet', type: 'e.g. Ehitusluba (building permit)', reference: 'e.g. EHR application number', portal: 'https://livekluster.ehr.ee/...', consultant: 'e.g. planning or heritage consultant', trigger: 'e.g. Before construction starts', submission: 'e.g. Tuleohutuse osa (fire safety part)' },
    statusLabels: {
      SUBMITTED: 'Submitted in EHR', INVALID_INFORMATION_REQUIRED: 'Returned — more information needed',
      VALIDATED: 'Accepted for processing (menetluses)', CONSULTATION: 'Public display / opinions', COMMITTEE: 'Coordination with agencies (kooskõlastamine)',
      APPROVED: 'Granted', APPEAL: 'Challenge (vaie)', CONDITIONS_DISCHARGE: 'Meeting conditions',
    },
    conditionTypeLabels: { PRE_COMMENCEMENT: 'Before construction starts', PRE_OCCUPATION: 'Before the use permit' },
    sourceDocument: 'design conditions (projekteerimistingimused)',
  },
  // Spain: licences are granted by the town hall. Names are the usual Spanish ones; the exact route (licence or
  // sworn declaration) depends on the region and the town. No document reader for Spain yet.
  ES: {
    title: 'Licences & Planning',
    applicationTypes: ['Consulta urbanística (planning enquiry)', 'Licencia de obra mayor (major works licence)', 'Declaración responsable de obras (sworn declaration for works)', 'Licencia de actividad (activity licence)', 'Declaración responsable de actividad (sworn declaration for activity)', 'Licencia de primera ocupación / funcionamiento (first occupation / operation)', 'Autorización de patrimonio (heritage authorisation)', 'Visado colegial (professional college endorsement)'],
    placeholders: { authority: 'e.g. Ayuntamiento de Madrid (Agencia de Actividades)', type: 'e.g. Licencia de obra mayor', reference: 'e.g. expediente number', portal: 'https://sede.madrid.es/...', consultant: 'e.g. planning consultant or collaborating body (ECU)', trigger: 'e.g. Before works start', submission: 'e.g. Proyecto de ejecución visado' },
    statusLabels: {
      SUBMITTED: 'Submitted (registro de entrada)', INVALID_INFORMATION_REQUIRED: 'Requirement issued (requerimiento de subsanación)',
      VALIDATED: 'Accepted for processing (en tramitación)', CONSULTATION: 'Public information / sector reports', COMMITTEE: 'Technical reports (informes técnicos)',
      APPROVED: 'Granted (concedida)', APPEAL: 'Appeal (recurso)', CONDITIONS_DISCHARGE: 'Meeting conditions',
    },
    conditionTypeLabels: { PRE_COMMENCEMENT: 'Before works start', PRE_OCCUPATION: 'Before first occupation / operation' },
    sourceDocument: null,
  },
  // Nigerian firms keep the wording they have always had; Coordin has no document reader for Nigeria
  NG: { ...GB_PLANNING, sourceDocument: null },
}

/** Planning wording for a country; unknown country gets the neutral UK-English set. */
export function planningProfile(country: CountryCode | null | undefined): PlanningProfile {
  return country ? PLANNING[country] : GB_PLANNING
}

/**
 * Hotel-only parts of a project (schedule of accommodation, operator, room keys).
 * Nigerian firms and projects of unknown country keep them on every project, as before.
 */
export function showsHospitality(input: { country: CountryCode | null | undefined; projectType?: string | null }): boolean {
  if (!input.country || input.country === 'NG') return true
  return input.projectType === 'HOTEL' || input.projectType === 'RESORT'
}

/* ── Leave rules by country ────────────────────────────────── */

export interface LeaveRules {
  /** 'working' counts Mon–Fri; 'calendar' counts every day (Estonia: Töölepingu seadus § 55). */
  dayBasis: 'working' | 'calendar'
  /** Annual allowance used when a person has none set. */
  annualDays: number
  /** Public holidays inside annual leave are not counted as leave (Estonia). */
  skipPublicHolidays: boolean
  /** Longest single request before HR must be involved. */
  maxRequestDays: number
}

const DEFAULT_LEAVE: LeaveRules = { dayBasis: 'working', annualDays: 25, skipPublicHolidays: false, maxRequestDays: 25 }
const EE_LEAVE: LeaveRules = { dayBasis: 'calendar', annualDays: 28, skipPublicHolidays: true, maxRequestDays: 35 }
// Spain: at least 30 calendar days a year (Estatuto de los Trabajadores, art. 38.1). Counted in calendar days, so
// weekends and public holidays inside a leave period count. A collective agreement may give more, or set working days.
const ES_LEAVE: LeaveRules = { dayBasis: 'calendar', annualDays: 30, skipPublicHolidays: false, maxRequestDays: 30 }

/** Leave rules for a firm's country. Estonia and Spain count calendar days; everyone else keeps working days and 25. */
export function leaveRules(country: CountryCode | null | undefined): LeaveRules {
  return country === 'EE' ? EE_LEAVE : country === 'ES' ? ES_LEAVE : DEFAULT_LEAVE
}

/** Easter Sunday (Gregorian), as a local date. */
function easterSunday(year: number): Date {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

/**
 * Estonia's public holidays for a year (national day and public holidays under the Public Holidays and Days of
 * National Importance Act). Used so annual leave is counted correctly even before a firm has entered its own list.
 */
export function estonianPublicHolidays(year: number): Date[] {
  const easter = easterSunday(year)
  const plus = (n: number) => new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() + n)
  const fixed: Array<[number, number]> = [[1, 1], [2, 24], [5, 1], [6, 23], [6, 24], [8, 20], [12, 24], [12, 25], [12, 26]]
  return [...fixed.map(([m, d]) => new Date(year, m - 1, d)), plus(-2), easter, plus(49)]
}

/**
 * Spain's national public holidays for a year, plus Good Friday, under the yearly labour calendar. These are the
 * dates that apply in every region. Each region moves or swaps a few (and adds its own), and each town adds two
 * local days, so a firm should check the list against its region's official calendar.
 * A holiday that falls on a Sunday is NOT moved here: whether it moves to the Monday is each region's decision.
 */
export function spanishNationalHolidays(year: number): Array<{ date: Date; name: string }> {
  const easter = easterSunday(year)
  const goodFriday = new Date(easter.getFullYear(), easter.getMonth(), easter.getDate() - 2)
  const fixed: Array<[number, number, string]> = [
    [1, 1, 'Año Nuevo'], [1, 6, 'Epifanía del Señor'], [5, 1, 'Fiesta del Trabajo'], [8, 15, 'Asunción de la Virgen'],
    [10, 12, 'Fiesta Nacional de España'], [11, 1, 'Todos los Santos'], [12, 6, 'Día de la Constitución Española'],
    [12, 8, 'Inmaculada Concepción'], [12, 25, 'Natividad del Señor'],
  ]
  return [...fixed.map(([m, d, name]) => ({ date: new Date(year, m - 1, d), name })), { date: goodFriday, name: 'Viernes Santo' }].sort((a, b) => a.date.getTime() - b.date.getTime())
}

/**
 * The official 2027 calendar for the Community of Madrid (12 dates approved by its government on 30 September 2026),
 * with the two local days of Madrid city. Other years and other regions are not held here: a firm enters its own.
 */
export const MADRID_HOLIDAYS_2027: Array<{ date: string; name: string; local?: true }> = [
  { date: '2027-01-01', name: 'Año Nuevo' },
  { date: '2027-01-06', name: 'Epifanía del Señor' },
  { date: '2027-03-19', name: 'San José' },
  { date: '2027-03-25', name: 'Jueves Santo' },
  { date: '2027-03-26', name: 'Viernes Santo' },
  { date: '2027-05-01', name: 'Fiesta del Trabajo' },
  { date: '2027-05-15', name: 'San Isidro (Madrid city)', local: true },
  { date: '2027-08-16', name: 'Asunción de la Virgen (moved from Sunday 15 August)' },
  { date: '2027-10-12', name: 'Fiesta Nacional de España' },
  { date: '2027-11-01', name: 'Todos los Santos' },
  { date: '2027-11-09', name: 'Nuestra Señora de la Almudena (Madrid city)', local: true },
  { date: '2027-12-06', name: 'Día de la Constitución Española' },
  { date: '2027-12-08', name: 'Inmaculada Concepción' },
  { date: '2027-12-25', name: 'Natividad del Señor' },
]
