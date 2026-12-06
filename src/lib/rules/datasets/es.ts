/**
 * Spain — Código Técnico de la Edificación (CTE) rule set v0.1
 *
 * SCOPE: the Building Code's Documentos Básicos only — DB-SI (fire, version of 4 March 2025), DB-SUA 9 (accessibility,
 * 14 June 2022), DB-HE (energy, 14 June 2022), DB-HR (noise) and DB-HS 3 / HS 6 (air quality, radon).
 * NOT covered: who must sign the project (LOE), the health and safety study (RD 1627/1997), construction waste,
 * the energy certificate, and which licence route applies in Madrid. Those need the legal texts read from the
 * official gazette and are not in this version.
 *
 * Source: codigotecnico.org (Ministerio de Vivienda y Agenda Urbana). Confidence:
 *   high   — the figure was read in the official document text
 *   medium — the figure comes from a table read through text extraction (columns not eyeballed), or the rule
 *            simplifies a per-floor / per-room condition to a whole-building answer
 *   low    — the document does not settle the point; the item asks the architect to check
 *
 * First cut is aimed at commercial and public buildings. Housing has the headline rules only.
 * Rules are predicates over ProjectParameters. No I/O. No model.
 */
import type { ProjectParameters as P, Rule, RuleSet } from '../types'

type Use = NonNullable<P['esUse']>

// ── helpers ──────────────────────────────────────────────────────────────────
const use = (p: P): Use | undefined => p.esUse ?? (p.buildingType === 'apartment_block' ? 'vivienda' : undefined)
const is = (p: P, ...u: Use[]) => { const x = use(p); return !!x && u.includes(x) }
const isWork = (p: P) => p.workType !== 'demolition'
const isNew = (p: P) => p.workType === 'new_build'
const isExisting = (p: P) => p.workType === 'extension' || p.workType === 'reconstruction' || p.workType === 'change_of_use'
const area = (p: P) => p.grossFloorArea ?? 0
const st = (p: P) => p.storeys ?? 1
const park = (p: P) => p.parkingSpaces ?? 0
/** Descending evacuation height. Falls back to the building height, which is never lower than the real figure. */
export const evacH = (p: P) => p.evacuationHeight ?? p.height ?? 0
const hNote = (p: P) => (p.evacuationHeight == null ? ' (building height used: enter the evacuation height for a firmer answer)' : '')
const USE_LABEL: Record<Use, string> = {
  administrativo: 'Administrativo', comercial: 'Comercial', publica_concurrencia: 'Pública Concurrencia',
  residencial_publico: 'Residencial Público', docente: 'Docente', vivienda: 'Residencial Vivienda', aparcamiento: 'Aparcamiento',
}
const label = (p: P) => { const u = use(p); return u ? USE_LABEL[u] : 'use not stated' }

// DB-SI SI 3, table 5.1 — height limits for descending-evacuation stairs: [not protected up to, protected up to]
const stairLimits = (p: P): [number, number] | null =>
  is(p, 'vivienda', 'administrativo', 'docente') ? [14, 28] : is(p, 'comercial', 'publica_concurrencia') ? [10, 20] : null
const hotelNeedsProtected = (p: P) => is(p, 'residencial_publico') && st(p) > 2 // unprotected only up to ground + one
export const stairClass = (p: P): 'unprotected' | 'protected' | 'specially_protected' | null => {
  if (!isWork(p)) return null
  const h = evacH(p)
  if (is(p, 'residencial_publico')) return h > 28 ? 'specially_protected' : hotelNeedsProtected(p) ? 'protected' : 'unprotected'
  const l = stairLimits(p)
  if (!l) return null
  return h > l[1] ? 'specially_protected' : h > l[0] ? 'protected' : 'unprotected'
}

// DB-SI SI 6, table 3.1 — structural fire resistance of floors above ground, by evacuation height
export const requiredR = (p: P): 60 | 90 | 120 | 180 | null => {
  if (!isWork(p)) return null
  const h = evacH(p)
  if (is(p, 'vivienda', 'residencial_publico', 'docente', 'administrativo')) return h <= 15 ? 60 : h <= 28 ? 90 : 120
  if (is(p, 'comercial', 'publica_concurrencia')) return h <= 15 ? 90 : h <= 28 ? 120 : 180
  if (is(p, 'aparcamiento')) return 90
  return null
}

// DB-SUA 9, table 1.1 — accessible rooms
export const accessibleRooms = (n: number): number =>
  n < 5 ? 0 : n <= 50 ? 1 : n <= 100 ? 2 : n <= 150 ? 4 : n <= 200 ? 6 : 8 + (n > 250 ? Math.ceil((n - 250) / 50) : 0)
// DB-SUA 9, 1.2.3 — accessible parking spaces (uses other than housing and hotels)
export const accessibleParking = (p: P): number => {
  const n = park(p)
  if (n <= 0) return 0
  if (is(p, 'comercial', 'publica_concurrencia', 'aparcamiento')) return Math.ceil(n / 33)
  return n <= 200 ? Math.ceil(n / 50) : 4 + Math.ceil((n - 200) / 100)
}

const liftOtherUses = (p: P) => isWork(p) && !!use(p) && !is(p, 'vivienda') && (st(p) - 1 > 2 || (p.upperUsefulArea ?? 0) > 200)
const liftHousing = (p: P) => isWork(p) && is(p, 'vivienda') && (st(p) - 1 > 2 || (p.apartments ?? 0) > 12)

const energyScope = (p: P) => isWork(p) && !p.temporary
const he0 = (p: P) => energyScope(p) && (isNew(p) || (p.workType === 'extension' && area(p) > 50) || (p.workType === 'change_of_use' && area(p) > 50) || (p.workType === 'reconstruction' && !!p.envelopeOver25))
const he5 = (p: P) => isWork(p) && area(p) > 1000 && (isNew(p) || p.workType === 'extension' || p.workType === 'change_of_use' || (p.workType === 'reconstruction' && !!p.fullRenovation))
const dhw = (p: P) => p.dhwLitresPerDay ?? (is(p, 'vivienda', 'residencial_publico') ? 101 : 0) // homes and hotels always pass 100 l/day in practice
const he4 = (p: P) => isWork(p) && dhw(p) > 100 && (isNew(p) || p.workType === 'change_of_use' || (p.workType === 'reconstruction' && !!p.fullRenovation))
const evNew = (p: P) => isNew(p) || p.workType === 'change_of_use'
const dbhr = (p: P) => (isNew(p) || (p.workType === 'reconstruction' && !!p.fullRenovation)) && !(p.heritage && !isNew(p))

const SI = 'CTE DB-SI Seguridad en caso de incendio (4 marzo 2025)'
const SUA = 'CTE DB-SUA Seguridad de utilización y accesibilidad (14 junio 2022)'
const HE = 'CTE DB-HE Ahorro de energía (14 junio 2022)'
const HR = 'CTE DB-HR Protección frente al ruido'
const HS = 'CTE DB-HS Salubridad'

const rules: Rule[] = [
  // ── FIRE — DB-SI ───────────────────────────────────────────────────────────
  { id: 'ES.FIRE.DBSI_JUSTIFICATION', jurisdiction: 'ES', discipline: 'fire', title: 'Show compliance with DB-SI in the project', titleLocal: 'Justificación del cumplimiento del DB-SI en el proyecto', citation: 'DB-SI, Introducción II', source: SI, confidence: 'high',
    applies: isWork, requirement: 'The project must justify each of the six sections SI 1 to SI 6. Industrial establishments follow their own regulation instead.' },
  { id: 'ES.FIRE.EXISTING_BUILDING', jurisdiction: 'ES', discipline: 'fire', title: 'Existing building: DB-SI applies to what you change, and safety may not get worse', titleLocal: 'Edificio existente: aplicación del DB-SI a lo modificado sin menoscabar la seguridad', citation: 'DB-SI, Introducción III, criterios 8 a 11', source: SI, confidence: 'high',
    applies: (p) => isExisting(p), because: (p) => `Work type is ${p.workType.replace(/_/g, ' ')}`,
    requirement: 'Change of use: apply DB-SI to the part changed and its evacuation routes to the safe exterior. Reform: apply it to the elements modified, and to evacuation if occupancy changes. Works may never reduce existing safety.' },
  { id: 'ES.FIRE.OCCUPANCY_CALC', jurisdiction: 'ES', discipline: 'fire', title: 'Calculate occupancy from the DB-SI densities', titleLocal: 'Cálculo de la ocupación según la tabla 2.1', citation: 'DB-SI SI 3, 2 y tabla 2.1', source: SI, confidence: 'high',
    applies: isWork, requirement: 'Occupancy drives exits, stairs and alarm thresholds. Examples: offices 10 m² per person, sales areas 2 to 3, classrooms 1.5, hotel accommodation 20.' },
  { id: 'ES.FIRE.SECTOR_2500', jurisdiction: 'ES', discipline: 'fire', title: 'Divide the building into fire sectors of no more than 2,500 m²', titleLocal: 'Compartimentación en sectores de incendio de 2.500 m² como máximo', citation: 'DB-SI SI 1, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda', 'administrativo', 'comercial', 'residencial_publico', 'publica_concurrencia') && area(p) > 2500,
    because: (p) => `${label(p)}, built area ${area(p)} m² > 2,500 m²`,
    requirement: 'Sector limits may double where the sector has an automatic extinguishing system. Comercial and Pública Concurrencia have listed exceptions (whole-building sprinklered shopping centres, fixed-seat halls): check table 1.1.' },
  { id: 'ES.FIRE.SECTOR_DOCENTE_4000', jurisdiction: 'ES', discipline: 'fire', title: 'Teaching building: fire sectors of no more than 4,000 m²', titleLocal: 'Docente: sectores de incendio de 4.000 m² como máximo', citation: 'DB-SI SI 1, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'docente') && st(p) > 1 && area(p) > 4000, because: (p) => `Docente, ${st(p)} storeys, built area ${area(p)} m² > 4,000 m²`,
    requirement: 'Applies where the building has more than one storey. A single-storey teaching building need not be divided into sectors.' },
  { id: 'ES.FIRE.CARPARK_OWN_SECTOR', jurisdiction: 'ES', discipline: 'fire', title: 'Car park inside the building forms its own fire sector', titleLocal: 'El aparcamiento integrado constituye sector de incendio diferenciado', citation: 'DB-SI SI 1, tabla 1.1', source: SI, confidence: 'medium',
    applies: (p) => isWork(p) && !!use(p) && !is(p, 'aparcamiento') && park(p) > 0, because: (p) => `${park(p)} parking spaces in a ${label(p)} building`,
    requirement: 'Applies to a car park integrated in a building of another use with more than 100 m² built. Connect it to other uses through independence lobbies. Does not apply to open-air parking.' },
  { id: 'ES.FIRE.HOTEL_ROOMS_EI60', jurisdiction: 'ES', discipline: 'fire', title: 'Accommodation rooms: EI 60 walls', titleLocal: 'Habitaciones de alojamiento: paredes EI 60', citation: 'DB-SI SI 1, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'residencial_publico'), requirement: 'Every accommodation room needs EI 60 walls. Where the establishment exceeds 500 m² built, room doors must be EI2 30-C5.' },
  { id: 'ES.FIRE.DWELLING_SEPARATION_EI60', jurisdiction: 'ES', discipline: 'fire', title: 'Separation between dwellings: at least EI 60', titleLocal: 'Separación entre viviendas: EI 60 como mínimo', citation: 'DB-SI SI 1, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda') },
  { id: 'ES.FIRE.TWO_EXITS', jurisdiction: 'ES', discipline: 'fire', title: 'More than one exit where a floor or room holds over 100 people', titleLocal: 'Más de una salida de planta o recinto cuando la ocupación excede de 100 personas', citation: 'DB-SI SI 3, tabla 3.1', source: SI, confidence: 'medium',
    applies: (p) => isWork(p) && (p.occupancy ?? 0) > 100, because: (p) => `Occupancy ${p.occupancy} persons > 100`,
    requirement: 'The test is per floor and per room, so check each one. With a single exit the travel distance is 25 m at most; with more than one, 50 m (35 m where people sleep).' },
  { id: 'ES.FIRE.STAIR_PROTECTED', jurisdiction: 'ES', discipline: 'fire', title: 'Evacuation stairs must be protected', titleLocal: 'Escaleras protegidas para evacuación descendente', citation: 'DB-SI SI 3, tabla 5.1', source: SI, confidence: 'high',
    applies: (p) => stairClass(p) === 'protected',
    because: (p) => is(p, 'residencial_publico') ? `Residencial Público with ${st(p)} storeys: unprotected stairs only up to ground plus one` : `${label(p)}, evacuation height ${evacH(p)} m > ${stairLimits(p)?.[0]} m${hNote(p)}`,
    requirement: 'A hotel with fewer than 20 places may fit detection and alarm instead of a protected stair.' },
  { id: 'ES.FIRE.STAIR_SPECIALLY_PROTECTED', jurisdiction: 'ES', discipline: 'fire', title: 'Evacuation stairs must be specially protected', titleLocal: 'Escaleras especialmente protegidas para evacuación descendente', citation: 'DB-SI SI 3, tabla 5.1', source: SI, confidence: 'high',
    applies: (p) => stairClass(p) === 'specially_protected',
    because: (p) => `${label(p)}, evacuation height ${evacH(p)} m > ${is(p, 'residencial_publico') ? 28 : stairLimits(p)?.[1]} m${hNote(p)}` },
  ...([60, 90, 120, 180] as const).map((r): Rule => ({
    id: `ES.FIRE.STRUCTURE_R${r}`, jurisdiction: 'ES', discipline: 'fire', title: `Load-bearing structure: fire resistance R ${r} above ground`, titleLocal: `Resistencia al fuego de la estructura: R ${r} en plantas sobre rasante`, citation: 'DB-SI SI 6, tabla 3.1', source: SI, confidence: 'medium',
    applies: (p) => requiredR(p) === r, because: (p) => `${label(p)}, evacuation height ${evacH(p)} m${hNote(p)}`,
    requirement: 'Basement floors need R 120 (R 180 in Comercial and Pública Concurrencia buildings over 28 m). Special-risk zones: R 90 low, R 120 medium, R 180 high. Check the table columns against the PDF before relying on this value.',
  })),
  { id: 'ES.FIRE.EXTINGUISHERS', jurisdiction: 'ES', discipline: 'fire', title: 'Portable extinguishers within 15 m of every point', titleLocal: 'Extintores portátiles 21A-113B a 15 m de recorrido como máximo', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: isWork, requirement: 'One 21A-113B extinguisher within 15 m travel on each floor from every evacuation origin, and in special-risk zones.' },
  { id: 'ES.FIRE.BIE', jurisdiction: 'ES', discipline: 'fire', title: 'Fire hose reels (BIE) required', titleLocal: 'Bocas de incendio equipadas', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && ((is(p, 'administrativo', 'docente') && area(p) > 2000) || (is(p, 'residencial_publico') && (area(p) > 1000 || (p.occupancy ?? 0) > 50)) || (is(p, 'comercial', 'publica_concurrencia') && area(p) > 500)),
    because: (p) => is(p, 'residencial_publico') && area(p) <= 1000 ? `Residencial Público housing ${p.occupancy} people > 50` : `${label(p)}, built area ${area(p)} m² > ${is(p, 'administrativo', 'docente') ? '2,000' : is(p, 'residencial_publico') ? '1,000' : '500'} m²` },
  { id: 'ES.FIRE.DRY_RISER', jurisdiction: 'ES', discipline: 'fire', title: 'Dry riser required', titleLocal: 'Columna seca', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda', 'administrativo', 'residencial_publico', 'docente', 'comercial', 'publica_concurrencia') && evacH(p) > 24,
    because: (p) => `Evacuation height ${evacH(p)} m > 24 m${hNote(p)}`, requirement: 'The municipality may allow hose reels in place of the dry riser where the fire service could not use it.' },
  { id: 'ES.FIRE.ALARM', jurisdiction: 'ES', discipline: 'fire', title: 'Fire alarm system required', titleLocal: 'Sistema de alarma', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && ((is(p, 'administrativo', 'docente', 'comercial') && area(p) > 1000) || (is(p, 'publica_concurrencia') && (p.occupancy ?? 0) > 500)),
    because: (p) => is(p, 'publica_concurrencia') ? `Pública Concurrencia, occupancy ${p.occupancy} > 500 persons` : `${label(p)}, built area ${area(p)} m² > 1,000 m²`,
    requirement: 'In Pública Concurrencia the system must be able to broadcast voice messages.' },
  { id: 'ES.FIRE.DETECTION_HIGH_RISK', jurisdiction: 'ES', discipline: 'fire', title: 'Fire detection in high-risk zones', titleLocal: 'Detección de incendio en zonas de riesgo alto', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'administrativo', 'docente') && area(p) > 2000 && area(p) <= 5000, because: (p) => `${label(p)}, built area ${area(p)} m² between 2,000 and 5,000 m²` },
  { id: 'ES.FIRE.DETECTION', jurisdiction: 'ES', discipline: 'fire', title: 'Fire detection system throughout', titleLocal: 'Sistema de detección de incendio', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && ((is(p, 'administrativo', 'docente') && area(p) > 5000) || (is(p, 'residencial_publico') && area(p) > 500) || (is(p, 'comercial') && area(p) > 2000) || (is(p, 'publica_concurrencia') && area(p) > 1000) || (is(p, 'vivienda') && evacH(p) > 50)),
    because: (p) => is(p, 'vivienda') ? `Residencial Vivienda, evacuation height ${evacH(p)} m > 50 m` : `${label(p)}, built area ${area(p)} m² > ${is(p, 'administrativo', 'docente') ? '5,000' : is(p, 'residencial_publico') ? '500' : is(p, 'comercial') ? '2,000' : '1,000'} m²`,
    requirement: 'In Residencial Público the requirement is for detection and alarm together.' },
  { id: 'ES.FIRE.SPRINKLERS', jurisdiction: 'ES', discipline: 'fire', title: 'Automatic extinguishing system (sprinklers) required', titleLocal: 'Instalación automática de extinción', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && (evacH(p) > 80 || (is(p, 'residencial_publico') && (evacH(p) > 28 || area(p) > 5000))),
    because: (p) => evacH(p) > 80 ? `Evacuation height ${evacH(p)} m > 80 m` : evacH(p) > 28 ? `Residencial Público, evacuation height ${evacH(p)} m > 28 m${hNote(p)}` : `Residencial Público, built area ${area(p)} m² > 5,000 m²`,
    requirement: 'Kitchens over 20 kW in hotels (50 kW in other uses) also need automatic extinguishing.' },
  { id: 'ES.FIRE.SPRINKLERS_RETAIL_CHECK', jurisdiction: 'ES', discipline: 'fire', title: 'Retail: check whether the sales area needs sprinklers', titleLocal: 'Comercial: comprobar la exigencia de extinción automática en el área de ventas', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'comercial') && (p.salesArea ?? area(p)) > 1500,
    because: (p) => p.salesArea != null ? `Public sales area ${p.salesArea} m² > 1,500 m²` : `Built area ${area(p)} m² > 1,500 m² and no sales area entered`,
    requirement: 'Required where the public sales area exceeds 1,500 m² and the fire load density of the goods exceeds 500 MJ/m². The fire load needs calculating.' },
  { id: 'ES.FIRE.EMERGENCY_LIFT', jurisdiction: 'ES', discipline: 'fire', title: 'Emergency lift required', titleLocal: 'Ascensor de emergencia', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && evacH(p) > 28, because: (p) => `Evacuation height ${evacH(p)} m > 28 m${hNote(p)}`, requirement: 'Serves the floors whose evacuation height exceeds 28 m.' },
  { id: 'ES.FIRE.HYDRANT', jurisdiction: 'ES', discipline: 'fire', title: 'External fire hydrant required', titleLocal: 'Hidrantes exteriores', citation: 'DB-SI SI 4, tabla 1.1', source: SI, confidence: 'high',
    applies: (p) => isWork(p) && (evacH(p) > 28 || (is(p, 'vivienda', 'administrativo', 'docente') && area(p) >= 5000) || (is(p, 'residencial_publico') && area(p) >= 2000) || (is(p, 'comercial') && area(p) >= 1000)),
    because: (p) => evacH(p) > 28 ? `Evacuation height ${evacH(p)} m > 28 m` : `${label(p)}, built area ${area(p)} m²`,
    requirement: 'One hydrant up to 10,000 m² built, one more per further 10,000 m² or fraction. Hydrants in the public street within 100 m of the accessible façade count.' },
  { id: 'ES.FIRE.FIREFIGHTER_ACCESS', jurisdiction: 'ES', discipline: 'fire', title: 'Manoeuvring space for fire appliances along the façade', titleLocal: 'Espacio de maniobra para los vehículos de bomberos', citation: 'DB-SI SI 5, 1.2', source: SI, confidence: 'medium',
    applies: (p) => isWork(p) && evacH(p) > 9, because: (p) => `Evacuation height ${evacH(p)} m > 9 m${hNote(p)}`,
    requirement: 'Approach roads: 3.5 m clear width, 4.5 m clear height, 20 kN/m² bearing capacity.' },

  // ── ACCESSIBILITY — DB-SUA 9 ───────────────────────────────────────────────
  { id: 'ES.ACCESS.ROUTE_TO_ENTRANCE', jurisdiction: 'ES', discipline: 'accessibility', title: 'Accessible route from the street to a main entrance', titleLocal: 'Itinerario accesible desde la vía pública hasta una entrada principal', citation: 'DB-SUA 9, 1.1.1', source: SUA, confidence: 'high',
    applies: isWork },
  { id: 'ES.ACCESS.EXISTING_BUILDING', jurisdiction: 'ES', discipline: 'accessibility', title: 'Existing building: accessibility for the part you change', titleLocal: 'Edificio existente: accesibilidad de la parte afectada', citation: 'DB-SUA, Introducción III', source: SUA, confidence: 'high',
    applies: isExisting, because: (p) => `Work type is ${p.workType.replace(/_/g, ' ')}`,
    requirement: 'Apply DB-SUA to the part changed and, where SUA 9 asks for it, give that part an accessible route to the street. Where that is not viable, justify the closest achievable solution in the project.' },
  { id: 'ES.ACCESS.LIFT_REQUIRED', jurisdiction: 'ES', discipline: 'accessibility', title: 'Accessible lift or ramp required', titleLocal: 'Ascensor accesible o rampa accesible', citation: 'DB-SUA 9, 1.1.2.2', source: SUA, confidence: 'high',
    applies: liftOtherUses,
    because: (p) => st(p) - 1 > 2 ? `${st(p)} storeys: more than two floors to climb from the entrance` : `${p.upperUsefulArea} m² useful area on floors without an accessible entrance > 200 m²`,
    requirement: 'Floors of zero occupancy do not count. The storey count assumes the accessible entrance is at ground level.' },
  { id: 'ES.ACCESS.PUBLIC_FLOOR_CHECK', jurisdiction: 'ES', discipline: 'accessibility', title: 'Check each upper floor for public areas over 100 m²', titleLocal: 'Plantas con zonas de uso público de más de 100 m²: ascensor o rampa accesible', citation: 'DB-SUA 9, 1.1.2.2', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && !!use(p) && !is(p, 'vivienda') && st(p) > 1 && !liftOtherUses(p), because: (p) => `${st(p)} storeys and no lift required by the general rule`,
    requirement: 'A floor with public-use zones over 100 m² useful area, or with accessible elements (accessible parking, accessible rooms, reserved seats), needs an accessible lift or ramp to the entrance floor.' },
  { id: 'ES.ACCESS.ROUTE_EACH_FLOOR', jurisdiction: 'ES', discipline: 'accessibility', title: 'Accessible route on every floor', titleLocal: 'Itinerario accesible en cada planta', citation: 'DB-SUA 9, 1.1.3.2', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && !!use(p) && !is(p, 'vivienda'), requirement: 'Links the accessible access of each floor with public-use zones, evacuation origins of private-use zones and all accessible elements.' },
  { id: 'ES.ACCESS.LIFT_REQUIRED_HOUSING', jurisdiction: 'ES', discipline: 'accessibility', title: 'Housing: accessible lift or ramp required', titleLocal: 'Vivienda: ascensor accesible o rampa accesible', citation: 'DB-SUA 9, 1.1.2.1', source: SUA, confidence: 'medium',
    applies: liftHousing, because: (p) => st(p) - 1 > 2 ? `${st(p)} storeys: more than two floors to climb` : `${p.apartments} dwellings > 12`,
    requirement: 'The 12-dwelling test counts dwellings on floors without an accessible entrance. Total dwellings were used here, so check the count.' },
  { id: 'ES.ACCESS.LIFT_PROVISION_HOUSING', jurisdiction: 'ES', discipline: 'accessibility', title: 'Housing: leave space and structure for a future accessible lift', titleLocal: 'Vivienda: previsión dimensional y estructural para un ascensor accesible', citation: 'DB-SUA 9, 1.1.2.1', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda') && st(p) > 1 && !liftHousing(p) },
  { id: 'ES.ACCESS.DWELLINGS_PER_REGULATION', jurisdiction: 'ES', discipline: 'accessibility', title: 'Housing: number of accessible dwellings set by other regulation', titleLocal: 'Viviendas accesibles según la reglamentación aplicable', citation: 'DB-SUA 9, 1.2.1', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda'), requirement: 'The Building Code does not give the number. Check the regional and state rules that do.' },
  { id: 'ES.ACCESS.HOTEL_ROOMS', jurisdiction: 'ES', discipline: 'accessibility', title: 'Accessible accommodation rooms', titleLocal: 'Alojamientos accesibles', citation: 'DB-SUA 9, 1.2.2 y tabla 1.1', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'residencial_publico') && (p.hotelRooms ?? 0) >= 5,
    because: (p) => `${p.hotelRooms} rooms → at least ${accessibleRooms(p.hotelRooms ?? 0)} accessible`,
    requirement: '5 to 50 rooms: 1. 51 to 100: 2. 101 to 150: 4. 151 to 200: 6. Over 200: 8, plus one per 50 rooms or fraction above 250.' },
  { id: 'ES.ACCESS.HOTEL_ROOMS_UNKNOWN', jurisdiction: 'ES', discipline: 'accessibility', title: 'Enter the number of rooms to size accessible accommodation', titleLocal: 'Alojamientos accesibles: falta el número de alojamientos', citation: 'DB-SUA 9, 1.2.2', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'residencial_publico') && p.hotelRooms == null, requirement: 'Establishments with 5 or more rooms need accessible ones.' },
  { id: 'ES.ACCESS.PARKING', jurisdiction: 'ES', discipline: 'accessibility', title: 'Accessible parking spaces', titleLocal: 'Plazas de aparcamiento accesibles', citation: 'DB-SUA 9, 1.2.3', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && !!use(p) && !is(p, 'vivienda', 'residencial_publico') && park(p) > 0 && area(p) > 100,
    because: (p) => `${park(p)} spaces, ${label(p)} → at least ${accessibleParking(p)} accessible`,
    requirement: 'Comercial, Pública Concurrencia and public car parks: 1 per 33 spaces or fraction. Other uses: 1 per 50 up to 200 spaces, then 1 per further 100. Always at least 1 per wheelchair-reserved seat.' },
  { id: 'ES.ACCESS.PARKING_HOTEL', jurisdiction: 'ES', discipline: 'accessibility', title: 'One accessible parking space per accessible room', titleLocal: 'Una plaza de aparcamiento accesible por cada alojamiento accesible', citation: 'DB-SUA 9, 1.2.3', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'residencial_publico') && park(p) > 0 && area(p) > 100 },
  { id: 'ES.ACCESS.PARKING_HOUSING', jurisdiction: 'ES', discipline: 'accessibility', title: 'Housing: one accessible parking space per wheelchair-accessible dwelling', titleLocal: 'Vivienda: una plaza accesible por cada vivienda accesible para usuarios de silla de ruedas', citation: 'DB-SUA 9, 1.2.3', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda') && park(p) > 0 },
  { id: 'ES.ACCESS.TOILETS', jurisdiction: 'ES', discipline: 'accessibility', title: 'One accessible toilet per 10 WCs', titleLocal: 'Un aseo accesible por cada 10 inodoros o fracción', citation: 'DB-SUA 9, 1.2.6', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && !!use(p) && !is(p, 'vivienda', 'aparcamiento'), requirement: 'Applies where toilets are legally required. Whether they are required comes from workplace and municipal rules, not from the Building Code. Changing rooms: one accessible cabin, toilet and shower per 10 units.' },
  { id: 'ES.ACCESS.ATTENTION_POINT', jurisdiction: 'ES', discipline: 'accessibility', title: 'Accessible public attention point', titleLocal: 'Punto de atención accesible', citation: 'DB-SUA 9, 1.2.7', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'administrativo', 'comercial', 'publica_concurrencia', 'residencial_publico', 'docente'), requirement: 'Where there is a counter or desk for the public, at least one accessible attention point or an accessible call point.' },
  { id: 'ES.ACCESS.RESERVED_SEATS', jurisdiction: 'ES', discipline: 'accessibility', title: 'Reserved wheelchair and hearing-loop seats in fixed-seat halls', titleLocal: 'Plazas reservadas en espacios con asientos fijos', citation: 'DB-SUA 9, 1.2.4', source: SUA, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'publica_concurrencia', 'docente'), requirement: 'One wheelchair space per 100 fixed seats or fraction. In halls with more than 50 fixed seats and a listening activity, one hearing-impaired seat per 50 or fraction.' },

  // ── ENERGY — DB-HE ─────────────────────────────────────────────────────────
  { id: 'ES.ENERGY.HE0_CONSUMPTION', jurisdiction: 'ES', discipline: 'energy', title: 'Energy consumption limit (HE 0)', titleLocal: 'HE 0 Limitación del consumo energético', citation: 'DB-HE HE 0, 1', source: HE, confidence: 'high',
    applies: he0,
    because: (p) => isNew(p) ? 'New build' : p.workType === 'extension' ? `Extension of ${area(p)} m² > 50 m²: applies if it also adds more than 10% to the area or volume` : p.workType === 'change_of_use' ? `Change of use of ${area(p)} m² > 50 m²` : 'More than 25% of the envelope renewed together with the heat or cold generators',
    requirement: 'Excluded: temporary buildings (2 years or less), isolated buildings under 50 m² useful area, and protected buildings as far as compliance would alter their character.' },
  { id: 'ES.ENERGY.HE1_ENVELOPE', jurisdiction: 'ES', discipline: 'energy', title: 'Envelope and energy demand control (HE 1)', titleLocal: 'HE 1 Condiciones para el control de la demanda energética', citation: 'DB-HE HE 1, 1', source: HE, confidence: 'high',
    applies: energyScope, requirement: 'Applies to new build, extensions, changes of use and reforms. In a reform the level required depends on how much of the envelope is touched.' },
  { id: 'ES.ENERGY.HE2_RITE', jurisdiction: 'ES', discipline: 'energy', title: 'Thermal installations follow the RITE (HE 2)', titleLocal: 'HE 2 Condiciones de las instalaciones térmicas (RITE)', citation: 'DB-HE HE 2', source: HE, confidence: 'high',
    applies: energyScope, requirement: 'Heating, cooling, ventilation and hot water installations must comply with the Reglamento de Instalaciones Térmicas en los Edificios.' },
  { id: 'ES.ENERGY.HE3_LIGHTING', jurisdiction: 'ES', discipline: 'energy', title: 'Lighting installation efficiency (HE 3)', titleLocal: 'HE 3 Condiciones de las instalaciones de iluminación', citation: 'DB-HE HE 3, 1', source: HE, confidence: 'high',
    applies: (p) => energyScope(p) && !!use(p) && !is(p, 'vivienda') && (p.workType !== 'reconstruction' || area(p) > 1000),
    because: (p) => p.workType === 'reconstruction' ? `Reform of a building of ${area(p)} m² > 1,000 m²: applies if more than 25% of the lit area is renewed` : undefined,
    requirement: 'Does not apply inside dwellings.' },
  { id: 'ES.ENERGY.HE4_HOT_WATER', jurisdiction: 'ES', discipline: 'energy', title: 'Renewable share of hot water demand (HE 4)', titleLocal: 'HE 4 Contribución mínima de energía renovable para cubrir la demanda de ACS', citation: 'DB-HE HE 4, 1 y 3.1', source: HE, confidence: 'high',
    applies: he4, because: (p) => p.dhwLitresPerDay != null ? `Hot water demand ${p.dhwLitresPerDay} l/day > 100 l/day` : `${label(p)}: demand assumed above 100 l/day`,
    requirement: 'At least 70% of annual hot water demand from renewable sources; 60% where demand is below 5,000 l/day.' },
  { id: 'ES.ENERGY.HE5_RENEWABLE_ELECTRICITY', jurisdiction: 'ES', discipline: 'energy', title: 'On-site renewable electricity generation (HE 5)', titleLocal: 'HE 5 Generación mínima de energía eléctrica procedente de fuentes renovables', citation: 'DB-HE HE 5, 1 y 3', source: HE, confidence: 'high',
    applies: he5,
    because: (p) => `Built area ${area(p)} m² > 1,000 m² → P1 = ${(area(p) * (is(p, 'vivienda') ? 0.005 : 0.01)).toFixed(1)} kW`,
    requirement: 'Minimum power is the lower of P1 = F × built area (F = 0.010 kW/m², or 0.005 for housing) and P2 = 0.1 × (0.5 × non-walkable roof area − roof area taken by solar thermal). Applies to all uses. An extension counts only if it adds more than 1,000 m².' },
  { id: 'ES.ENERGY.HE6_EV_CHARGING', jurisdiction: 'ES', discipline: 'energy', title: 'Electric vehicle charging (HE 6)', titleLocal: 'HE 6 Dotaciones mínimas para la infraestructura de recarga de vehículos eléctricos', citation: 'DB-HE HE 6, 1 y 3.2', source: HE, confidence: 'high',
    applies: (p) => isWork(p) && evNew(p) && !!use(p) && !is(p, 'vivienda') && park(p) > 10,
    because: (p) => `${park(p)} spaces → conduits for at least ${Math.ceil(park(p) * 0.2)}, and ${Math.ceil(park(p) / 40)} charging station${Math.ceil(park(p) / 40) > 1 ? 's' : ''}`,
    requirement: 'Cable conduits for 20% of spaces and one charging station per 40 spaces or fraction. One charging station per 5 accessible spaces. Buildings of the central state administration: one per 20.' },
  { id: 'ES.ENERGY.HE6_EV_HOUSING', jurisdiction: 'ES', discipline: 'energy', title: 'Housing: charging conduits for every parking space (HE 6)', titleLocal: 'HE 6 Vivienda: canalizaciones para el 100% de las plazas', citation: 'DB-HE HE 6, 3.1', source: HE, confidence: 'high',
    applies: (p) => isWork(p) && evNew(p) && is(p, 'vivienda') && park(p) > 0, because: (p) => `${park(p)} parking spaces` },
  { id: 'ES.ENERGY.HE6_EXISTING_CHECK', jurisdiction: 'ES', discipline: 'energy', title: 'Existing car park: check whether the works trigger HE 6', titleLocal: 'HE 6 Edificio existente: comprobar si la intervención alcanza el aparcamiento', citation: 'DB-HE HE 6, 1', source: HE, confidence: 'medium',
    applies: (p) => isWork(p) && !evNew(p) && !!use(p) && park(p) > (is(p, 'vivienda') ? 0 : 10), because: (p) => `${park(p)} spaces in an existing building`,
    requirement: 'HE 6 applies where an extension or reform touches the car park past the thresholds, or electrical works affect more than half the installed power. Excluded where the cost would pass 7% of the works (existing buildings with 20 spaces or fewer, and existing housing).' },
  { id: 'ES.ENERGY.HERITAGE', jurisdiction: 'ES', discipline: 'energy', title: 'Protected building: agree energy measures with the protecting authority', titleLocal: 'Edificio protegido: las medidas de HE 0 y HE 1 dependen de la autoridad que dicta la protección', citation: 'DB-HE HE 0, 1 y HE 1, 1', source: HE, confidence: 'high',
    applies: (p) => energyScope(p) && !!p.heritage, requirement: 'HE 0 and HE 1 give way as far as compliance would unacceptably alter the building. The authority that protects it decides which elements cannot change.' },

  // ── NOISE — DB-HR ──────────────────────────────────────────────────────────
  { id: 'ES.SOUND.DBHR_APPLIES', jurisdiction: 'ES', discipline: 'sound', title: 'Noise protection (DB-HR) applies', titleLocal: 'Aplicación del DB-HR Protección frente al ruido', citation: 'DB-HR, Introducción II', source: HR, confidence: 'high',
    applies: (p) => isWork(p) && dbhr(p), because: (p) => isNew(p) ? 'New build' : 'Full rehabilitation',
    requirement: 'Extensions, reforms and partial rehabilitation of existing buildings are outside DB-HR. Noisy rooms follow their own regulation.' },
  { id: 'ES.SOUND.CHANGE_OF_USE_CHECK', jurisdiction: 'ES', discipline: 'sound', title: 'Change of use: check whether DB-HR applies', titleLocal: 'Cambio de uso: comprobar la aplicación del DB-HR', citation: 'DB-HR, Introducción II.d)', source: HR, confidence: 'low',
    applies: (p) => p.workType === 'change_of_use', requirement: 'The exclusion list names extension, modification, reform and rehabilitation, not change of use. Confirm with the municipality or the technical architect.' },
  { id: 'ES.SOUND.LARGE_ROOM_STUDY', jurisdiction: 'ES', discipline: 'sound', title: 'Classrooms and conference rooms over 350 m³ need an acoustic study', titleLocal: 'Aulas y salas de conferencias de más de 350 m³: estudio específico', citation: 'DB-HR, Introducción II.c)', source: HR, confidence: 'high',
    applies: (p) => isWork(p) && dbhr(p) && is(p, 'docente', 'administrativo', 'publica_concurrencia', 'residencial_publico') },
  { id: 'ES.SOUND.PERFORMANCE_VENUE_STUDY', jurisdiction: 'ES', discipline: 'sound', title: 'Performance venues need a special acoustic study', titleLocal: 'Recintos de espectáculos: estudio especial', citation: 'DB-HR, Introducción II.b)', source: HR, confidence: 'high',
    applies: (p) => isWork(p) && dbhr(p) && is(p, 'publica_concurrencia'), requirement: 'Auditoria, music halls, theatres and cinemas.' },

  // ── HEALTH — DB-HS ─────────────────────────────────────────────────────────
  { id: 'ES.HEALTH.HS3_CARPARK', jurisdiction: 'ES', discipline: 'infrastructure', title: 'Car park ventilation follows DB-HS 3; other rooms follow the RITE', titleLocal: 'HS 3 Calidad del aire interior en aparcamientos; resto de locales según RITE', citation: 'DB-HS HS 3, 1.1', source: HS, confidence: 'high',
    applies: (p) => isWork(p) && !!use(p) && !is(p, 'vivienda') && park(p) > 0, because: (p) => `${park(p)} parking spaces`, requirement: 'Applies to interior car parks and garages. Does not apply to open-air parking.' },
  { id: 'ES.HEALTH.HS3_HOUSING', jurisdiction: 'ES', discipline: 'infrastructure', title: 'Housing: indoor air quality (DB-HS 3)', titleLocal: 'HS 3 Calidad del aire interior en viviendas', citation: 'DB-HS HS 3, 1.1', source: HS, confidence: 'high',
    applies: (p) => isWork(p) && is(p, 'vivienda'), requirement: 'Covers dwellings, waste stores, storage rooms, and car parks and garages.' },
  { id: 'ES.HEALTH.RADON_ZONE_I', jurisdiction: 'ES', discipline: 'environment', title: 'Radon zone I: protection barrier', titleLocal: 'Radón, zona I: barrera de protección', citation: 'DB-HS HS 6, 1 y 3.1', source: HS, confidence: 'high',
    applies: (p) => isWork(p) && p.esRadonZone === 'I', requirement: 'A radon barrier between the ground and habitable rooms, or a ventilated air chamber. Reference level 300 Bq/m³ annual average.' },
  { id: 'ES.HEALTH.RADON_ZONE_II', jurisdiction: 'ES', discipline: 'environment', title: 'Radon zone II: barrier plus an additional system', titleLocal: 'Radón, zona II: barrera de protección y sistema adicional', citation: 'DB-HS HS 6, 1 y 3.1', source: HS, confidence: 'high',
    applies: (p) => isWork(p) && p.esRadonZone === 'II', requirement: 'A radon barrier plus a ventilated containment space or ground depressurisation. Reference level 300 Bq/m³ annual average.' },
  { id: 'ES.HEALTH.RADON_CHECK', jurisdiction: 'ES', discipline: 'environment', title: 'Check the municipality against the radon list', titleLocal: 'Radón: comprobar el municipio en el Apéndice B del DB-HS 6', citation: 'DB-HS HS 6, 1 y Apéndice B', source: HS, confidence: 'high',
    applies: (p) => isWork(p) && p.esRadonZone == null, requirement: 'The city of Madrid is not listed. Many nearby municipalities are (for example Alcobendas, Getafe and Leganés in zone I; Las Rozas and Tres Cantos in zone II).' },
]

export const ES_RULESET: RuleSet = {
  jurisdiction: 'ES',
  version: 'ES-CTE-0.1',
  effectiveFrom: '2025-03-04',
  sourceUrl: 'https://www.codigotecnico.org/',
  rules,
}
