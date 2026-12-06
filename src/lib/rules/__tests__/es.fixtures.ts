/**
 * Rules-engine fixtures for Spain — CTE, LOE, RD 1627/1997 and Madrid licensing. Each fixture names the rule IDs that must appear
 * and the ones that must not. Thresholds are the ones printed in the Documentos Básicos on codigotecnico.org
 * (DB-SI 4 March 2025, DB-SUA and DB-HE 14 June 2022), the consolidated LOE and RD 1627/1997 from the BOE, and Madrid's
 * Ordenanza 6/2022 (version of 22 October 2026). Not yet reviewed by a Spanish architect.
 *
 * Rule ID convention: ES.<DISCIPLINE>.<NAME>
 */
import type { ProjectParameters } from '../types'
import type { Fixture } from './ee.fixtures'

const base = (over: Partial<ProjectParameters> = {}): ProjectParameters => ({
  jurisdiction: 'ES', buildingType: 'non_residential', workType: 'new_build',
  grossFloorArea: 1800, height: 14, storeys: 4, evacuationHeight: 10.5, parkingSpaces: 0, esRadonZone: 'none', ...over,
})
const office = (over: Partial<ProjectParameters> = {}) => base({ esUse: 'administrativo', ...over })
const shop = (over: Partial<ProjectParameters> = {}) => base({ esUse: 'comercial', grossFloorArea: 1200, storeys: 2, height: 9, evacuationHeight: 4.5, ...over })
const venue = (over: Partial<ProjectParameters> = {}) => base({ esUse: 'publica_concurrencia', grossFloorArea: 800, storeys: 2, height: 9, evacuationHeight: 4.5, occupancy: 300, ...over })
const hotel = (over: Partial<ProjectParameters> = {}) => base({ esUse: 'residencial_publico', grossFloorArea: 3000, storeys: 5, height: 17, evacuationHeight: 13, hotelRooms: 60, occupancy: 120, ...over })
const school = (over: Partial<ProjectParameters> = {}) => base({ esUse: 'docente', grossFloorArea: 3000, storeys: 3, height: 11, evacuationHeight: 7, ...over })
const flats = (over: Partial<ProjectParameters> = {}) => base({ esUse: 'vivienda', buildingType: 'apartment_block', grossFloorArea: 2000, storeys: 5, height: 16, evacuationHeight: 12.5, apartments: 20, parkingSpaces: 20, ...over })

export const ES_FIXTURES: Fixture[] = [
  // ── Fire: general (DB-SI) ───────────────────────────────────────────────────
  { name: 'office new build — DB-SI justification, occupancy, extinguishers', params: office(), expect: ['ES.FIRE.DBSI_JUSTIFICATION', 'ES.FIRE.OCCUPANCY_CALC', 'ES.FIRE.EXTINGUISHERS'], absent: ['ES.FIRE.EXISTING_BUILDING'] },
  { name: 'office reform — existing-building criteria apply', params: office({ workType: 'reconstruction' }), expect: ['ES.FIRE.EXISTING_BUILDING', 'ES.ACCESS.EXISTING_BUILDING'] },
  { name: 'change of use — existing-building criteria apply', params: shop({ workType: 'change_of_use' }), expect: ['ES.FIRE.EXISTING_BUILDING'] },
  { name: 'demolition — nothing from the Building Code', params: office({ workType: 'demolition' }), expect: [], absent: ['ES.FIRE.DBSI_JUSTIFICATION', 'ES.FIRE.EXTINGUISHERS', 'ES.ACCESS.ROUTE_TO_ENTRANCE', 'ES.ENERGY.HE1_ENVELOPE', 'ES.HEALTH.RADON_CHECK'] },
  { name: 'no use stated — general items only, no use thresholds', params: base(), expect: ['ES.FIRE.DBSI_JUSTIFICATION', 'ES.FIRE.EXTINGUISHERS', 'ES.ACCESS.ROUTE_TO_ENTRANCE'], absent: ['ES.FIRE.STRUCTURE_R60', 'ES.FIRE.STRUCTURE_R90', 'ES.FIRE.BIE', 'ES.ACCESS.LIFT_REQUIRED', 'ES.ACCESS.TOILETS'] },

  // ── Fire: sectors (SI 1 table 1.1) ──────────────────────────────────────────
  { name: 'office 2,500 m² exactly — one sector allowed', params: office({ grossFloorArea: 2500 }), expect: [], absent: ['ES.FIRE.SECTOR_2500'] },
  { name: 'office 2,501 m² — must be divided into sectors', params: office({ grossFloorArea: 2501 }), expect: ['ES.FIRE.SECTOR_2500'] },
  { name: 'hotel 3,000 m² — sectors of 2,500 m²', params: hotel(), expect: ['ES.FIRE.SECTOR_2500', 'ES.FIRE.HOTEL_ROOMS_EI60'] },
  { name: 'assembly 3,000 m² — sectors of 2,500 m²', params: venue({ grossFloorArea: 3000 }), expect: ['ES.FIRE.SECTOR_2500'] },
  { name: 'school 3,000 m² — under the 4,000 m² teaching limit', params: school(), expect: [], absent: ['ES.FIRE.SECTOR_DOCENTE_4000', 'ES.FIRE.SECTOR_2500'] },
  { name: 'school 4,500 m², 3 storeys — 4,000 m² sectors', params: school({ grossFloorArea: 4500 }), expect: ['ES.FIRE.SECTOR_DOCENTE_4000'], absent: ['ES.FIRE.SECTOR_2500'] },
  { name: 'single-storey school 4,500 m² — no sector limit', params: school({ grossFloorArea: 4500, storeys: 1, height: 4, evacuationHeight: 0 }), expect: [], absent: ['ES.FIRE.SECTOR_DOCENTE_4000'] },
  { name: 'office with basement parking — car park is its own sector', params: office({ parkingSpaces: 30 }), expect: ['ES.FIRE.CARPARK_OWN_SECTOR'] },
  { name: 'flats — EI 60 between dwellings', params: flats(), expect: ['ES.FIRE.DWELLING_SEPARATION_EI60'], absent: ['ES.FIRE.HOTEL_ROOMS_EI60'] },

  // ── Fire: stairs (SI 3 table 5.1) ───────────────────────────────────────────
  { name: 'office evacuation height 14 m — unprotected stairs allowed', params: office({ evacuationHeight: 14 }), expect: [], absent: ['ES.FIRE.STAIR_PROTECTED', 'ES.FIRE.STAIR_SPECIALLY_PROTECTED'] },
  { name: 'office 14.5 m — protected stairs', params: office({ evacuationHeight: 14.5, height: 18 }), expect: ['ES.FIRE.STAIR_PROTECTED'], absent: ['ES.FIRE.STAIR_SPECIALLY_PROTECTED'] },
  { name: 'office 28 m — still protected', params: office({ evacuationHeight: 28, height: 32, storeys: 9 }), expect: ['ES.FIRE.STAIR_PROTECTED'], absent: ['ES.FIRE.STAIR_SPECIALLY_PROTECTED'] },
  { name: 'office 30 m — specially protected', params: office({ evacuationHeight: 30, height: 34, storeys: 10 }), expect: ['ES.FIRE.STAIR_SPECIALLY_PROTECTED'], absent: ['ES.FIRE.STAIR_PROTECTED'] },
  { name: 'retail 10 m — unprotected allowed', params: shop({ evacuationHeight: 10, height: 14, storeys: 3 }), expect: [], absent: ['ES.FIRE.STAIR_PROTECTED'] },
  { name: 'retail 12 m — protected (limit is 10 m)', params: shop({ evacuationHeight: 12, height: 16, storeys: 4 }), expect: ['ES.FIRE.STAIR_PROTECTED'] },
  { name: 'assembly 21 m — specially protected (limit is 20 m)', params: venue({ evacuationHeight: 21, height: 25, storeys: 6 }), expect: ['ES.FIRE.STAIR_SPECIALLY_PROTECTED'] },
  { name: 'hotel ground + one — unprotected allowed', params: hotel({ storeys: 2, height: 7, evacuationHeight: 3.5 }), expect: [], absent: ['ES.FIRE.STAIR_PROTECTED'] },
  { name: 'hotel 5 storeys — protected stairs', params: hotel(), expect: ['ES.FIRE.STAIR_PROTECTED'] },
  { name: 'evacuation height missing — building height is used', params: office({ evacuationHeight: undefined, height: 16 }), expect: ['ES.FIRE.STAIR_PROTECTED'], note: 'Conservative: the building height is never below the evacuation height' },

  // ── Fire: structure (SI 6 table 3.1) ────────────────────────────────────────
  { name: 'office ≤ 15 m — R 60', params: office({ evacuationHeight: 15 }), expect: ['ES.FIRE.STRUCTURE_R60'], absent: ['ES.FIRE.STRUCTURE_R90', 'ES.FIRE.STRUCTURE_R120'] },
  { name: 'office 20 m — R 90', params: office({ evacuationHeight: 20, height: 24, storeys: 7 }), expect: ['ES.FIRE.STRUCTURE_R90'], absent: ['ES.FIRE.STRUCTURE_R60'] },
  { name: 'office 30 m — R 120', params: office({ evacuationHeight: 30, height: 34, storeys: 10 }), expect: ['ES.FIRE.STRUCTURE_R120'], absent: ['ES.FIRE.STRUCTURE_R90', 'ES.FIRE.STRUCTURE_R180'] },
  { name: 'retail ≤ 15 m — R 90', params: shop(), expect: ['ES.FIRE.STRUCTURE_R90'], absent: ['ES.FIRE.STRUCTURE_R60'] },
  { name: 'assembly 20 m — R 120', params: venue({ evacuationHeight: 20, height: 24, storeys: 6 }), expect: ['ES.FIRE.STRUCTURE_R120'] },
  { name: 'retail 30 m — R 180', params: shop({ evacuationHeight: 30, height: 34, storeys: 8 }), expect: ['ES.FIRE.STRUCTURE_R180'], absent: ['ES.FIRE.STRUCTURE_R120'] },
  { name: 'car park building — R 90', params: base({ esUse: 'aparcamiento', parkingSpaces: 200 }), expect: ['ES.FIRE.STRUCTURE_R90'] },

  // ── Fire: installations (SI 4 table 1.1) ────────────────────────────────────
  { name: 'office 1,800 m² — alarm, no hose reels, no detection', params: office(), expect: ['ES.FIRE.ALARM'], absent: ['ES.FIRE.BIE', 'ES.FIRE.DETECTION', 'ES.FIRE.DETECTION_HIGH_RISK'] },
  { name: 'office 1,000 m² exactly — no alarm', params: office({ grossFloorArea: 1000 }), expect: [], absent: ['ES.FIRE.ALARM'] },
  { name: 'office 2,400 m² — hose reels and detection in high-risk zones', params: office({ grossFloorArea: 2400 }), expect: ['ES.FIRE.BIE', 'ES.FIRE.DETECTION_HIGH_RISK'], absent: ['ES.FIRE.DETECTION'] },
  { name: 'office 6,000 m² — detection throughout and a hydrant', params: office({ grossFloorArea: 6000 }), expect: ['ES.FIRE.DETECTION', 'ES.FIRE.HYDRANT', 'ES.FIRE.BIE'], absent: ['ES.FIRE.DETECTION_HIGH_RISK'] },
  { name: 'retail 600 m² — hose reels only', params: shop({ grossFloorArea: 600 }), expect: ['ES.FIRE.BIE'], absent: ['ES.FIRE.ALARM', 'ES.FIRE.DETECTION', 'ES.FIRE.HYDRANT', 'ES.FIRE.SPRINKLERS_RETAIL_CHECK'] },
  { name: 'retail 500 m² exactly — no hose reels', params: shop({ grossFloorArea: 500 }), expect: [], absent: ['ES.FIRE.BIE'] },
  { name: 'retail 2,200 m² — alarm, detection, hydrant, sprinkler check', params: shop({ grossFloorArea: 2200 }), expect: ['ES.FIRE.ALARM', 'ES.FIRE.DETECTION', 'ES.FIRE.HYDRANT', 'ES.FIRE.SPRINKLERS_RETAIL_CHECK'] },
  { name: 'retail 2,200 m² with a 1,200 m² sales area — no sprinkler check', params: shop({ grossFloorArea: 2200, salesArea: 1200 }), expect: ['ES.FIRE.DETECTION'], absent: ['ES.FIRE.SPRINKLERS_RETAIL_CHECK'] },
  { name: 'assembly 800 m², 300 people — hose reels, no alarm', params: venue(), expect: ['ES.FIRE.BIE', 'ES.FIRE.TWO_EXITS'], absent: ['ES.FIRE.ALARM', 'ES.FIRE.DETECTION'] },
  { name: 'assembly 1,200 m², 600 people — voice alarm and detection', params: venue({ grossFloorArea: 1200, occupancy: 600 }), expect: ['ES.FIRE.ALARM', 'ES.FIRE.DETECTION'] },
  { name: 'small hotel 600 m², 60 people — hose reels and detection', params: hotel({ grossFloorArea: 600, occupancy: 60, hotelRooms: 30 }), expect: ['ES.FIRE.BIE', 'ES.FIRE.DETECTION'], absent: ['ES.FIRE.SPRINKLERS', 'ES.FIRE.HYDRANT'] },
  { name: 'hotel 6,000 m² — sprinklers', params: hotel({ grossFloorArea: 6000 }), expect: ['ES.FIRE.SPRINKLERS', 'ES.FIRE.HYDRANT'] },
  { name: 'hotel 30 m — sprinklers, emergency lift, dry riser', params: hotel({ evacuationHeight: 30, height: 34, storeys: 10 }), expect: ['ES.FIRE.SPRINKLERS', 'ES.FIRE.EMERGENCY_LIFT', 'ES.FIRE.DRY_RISER'] },
  { name: 'office 24 m exactly — no dry riser', params: office({ evacuationHeight: 24, height: 28, storeys: 8 }), expect: [], absent: ['ES.FIRE.DRY_RISER', 'ES.FIRE.EMERGENCY_LIFT'] },
  { name: 'office 25 m — dry riser, no emergency lift', params: office({ evacuationHeight: 25, height: 29, storeys: 8 }), expect: ['ES.FIRE.DRY_RISER'], absent: ['ES.FIRE.EMERGENCY_LIFT', 'ES.FIRE.SPRINKLERS'] },
  { name: 'office 85 m tower — sprinklers', params: office({ evacuationHeight: 85, height: 90, storeys: 25, grossFloorArea: 20000 }), expect: ['ES.FIRE.SPRINKLERS', 'ES.FIRE.EMERGENCY_LIFT', 'ES.FIRE.HYDRANT'] },
  { name: 'office 10.5 m — firefighter manoeuvring space', params: office(), expect: ['ES.FIRE.FIREFIGHTER_ACCESS'] },
  { name: 'retail 4.5 m — no manoeuvring space', params: shop(), expect: [], absent: ['ES.FIRE.FIREFIGHTER_ACCESS'] },
  { name: 'occupancy 100 — single exit still possible', params: office({ occupancy: 100 }), expect: [], absent: ['ES.FIRE.TWO_EXITS'] },

  // ── Accessibility (DB-SUA 9) ────────────────────────────────────────────────
  { name: 'office 4 storeys — accessible lift', params: office(), expect: ['ES.ACCESS.ROUTE_TO_ENTRANCE', 'ES.ACCESS.LIFT_REQUIRED', 'ES.ACCESS.ROUTE_EACH_FLOOR', 'ES.ACCESS.TOILETS', 'ES.ACCESS.ATTENTION_POINT'], absent: ['ES.ACCESS.PUBLIC_FLOOR_CHECK'] },
  { name: 'office 3 storeys, small upper floors — no lift by the general rule, check public floors', params: office({ storeys: 3, upperUsefulArea: 180 }), expect: ['ES.ACCESS.PUBLIC_FLOOR_CHECK'], absent: ['ES.ACCESS.LIFT_REQUIRED'] },
  { name: 'office 2 storeys with 201 m² upstairs — accessible lift', params: office({ storeys: 2, upperUsefulArea: 201 }), expect: ['ES.ACCESS.LIFT_REQUIRED'] },
  { name: 'office 2 storeys with 200 m² upstairs exactly — no lift by the general rule', params: office({ storeys: 2, upperUsefulArea: 200 }), expect: ['ES.ACCESS.PUBLIC_FLOOR_CHECK'], absent: ['ES.ACCESS.LIFT_REQUIRED'] },
  { name: 'single-storey shop — no lift items', params: shop({ storeys: 1, height: 5, evacuationHeight: 0 }), expect: ['ES.ACCESS.ROUTE_TO_ENTRANCE'], absent: ['ES.ACCESS.LIFT_REQUIRED', 'ES.ACCESS.PUBLIC_FLOOR_CHECK'] },
  { name: 'hotel 60 rooms — accessible rooms', params: hotel(), expect: ['ES.ACCESS.HOTEL_ROOMS'], absent: ['ES.ACCESS.HOTEL_ROOMS_UNKNOWN'] },
  { name: 'hotel 4 rooms — below the threshold', params: hotel({ hotelRooms: 4 }), expect: [], absent: ['ES.ACCESS.HOTEL_ROOMS', 'ES.ACCESS.HOTEL_ROOMS_UNKNOWN'] },
  { name: 'hotel, rooms not entered — asks for the number', params: hotel({ hotelRooms: undefined }), expect: ['ES.ACCESS.HOTEL_ROOMS_UNKNOWN'], absent: ['ES.ACCESS.HOTEL_ROOMS'] },
  { name: 'hotel with parking — one accessible space per accessible room', params: hotel({ parkingSpaces: 40 }), expect: ['ES.ACCESS.PARKING_HOTEL'], absent: ['ES.ACCESS.PARKING'] },
  { name: 'office with 60 spaces — accessible parking', params: office({ parkingSpaces: 60 }), expect: ['ES.ACCESS.PARKING'], absent: ['ES.ACCESS.PARKING_HOTEL', 'ES.ACCESS.PARKING_HOUSING'] },
  { name: 'office without parking — no parking item', params: office(), expect: [], absent: ['ES.ACCESS.PARKING'] },
  { name: 'assembly — reserved seats', params: venue(), expect: ['ES.ACCESS.RESERVED_SEATS'] },
  { name: 'office — no reserved-seat item', params: office(), expect: [], absent: ['ES.ACCESS.RESERVED_SEATS'] },
  { name: 'flats 5 storeys — lift, accessible dwellings per other rules', params: flats(), expect: ['ES.ACCESS.LIFT_REQUIRED_HOUSING', 'ES.ACCESS.DWELLINGS_PER_REGULATION', 'ES.ACCESS.PARKING_HOUSING'], absent: ['ES.ACCESS.LIFT_REQUIRED', 'ES.ACCESS.LIFT_PROVISION_HOUSING', 'ES.ACCESS.TOILETS'] },
  { name: 'flats 3 storeys, 8 dwellings — provision for a future lift', params: flats({ storeys: 3, height: 10, evacuationHeight: 6.5, apartments: 8 }), expect: ['ES.ACCESS.LIFT_PROVISION_HOUSING'], absent: ['ES.ACCESS.LIFT_REQUIRED_HOUSING'] },

  // ── Energy (DB-HE) ──────────────────────────────────────────────────────────
  { name: 'office new build 1,800 m² — HE 0, 1, 2, 3 and 5', params: office(), expect: ['ES.ENERGY.HE0_CONSUMPTION', 'ES.ENERGY.HE1_ENVELOPE', 'ES.ENERGY.HE2_RITE', 'ES.ENERGY.HE3_LIGHTING', 'ES.ENERGY.HE5_RENEWABLE_ELECTRICITY'], absent: ['ES.ENERGY.HE4_HOT_WATER', 'ES.ENERGY.HERITAGE'] },
  { name: 'office 1,000 m² exactly — no HE 5', params: office({ grossFloorArea: 1000 }), expect: ['ES.ENERGY.HE0_CONSUMPTION'], absent: ['ES.ENERGY.HE5_RENEWABLE_ELECTRICITY'] },
  { name: 'office reform, envelope under 25% — HE 1 but not HE 0', params: office({ workType: 'reconstruction' }), expect: ['ES.ENERGY.HE1_ENVELOPE', 'ES.ENERGY.HE3_LIGHTING'], absent: ['ES.ENERGY.HE0_CONSUMPTION', 'ES.ENERGY.HE5_RENEWABLE_ELECTRICITY'] },
  { name: 'office reform, envelope over 25% with plant — HE 0', params: office({ workType: 'reconstruction', envelopeOver25: true }), expect: ['ES.ENERGY.HE0_CONSUMPTION'] },
  { name: 'office full renovation 1,800 m² — HE 5', params: office({ workType: 'reconstruction', fullRenovation: true }), expect: ['ES.ENERGY.HE5_RENEWABLE_ELECTRICITY'] },
  { name: 'small reform 800 m² — lighting section not triggered', params: office({ workType: 'reconstruction', grossFloorArea: 800 }), expect: ['ES.ENERGY.HE1_ENVELOPE'], absent: ['ES.ENERGY.HE3_LIGHTING'] },
  { name: 'extension 40 m² — no HE 0', params: office({ workType: 'extension', grossFloorArea: 40, storeys: 1 }), expect: ['ES.ENERGY.HE1_ENVELOPE'], absent: ['ES.ENERGY.HE0_CONSUMPTION'] },
  { name: 'change of use 60 m² — HE 0', params: shop({ workType: 'change_of_use', grossFloorArea: 60, storeys: 1 }), expect: ['ES.ENERGY.HE0_CONSUMPTION'] },
  { name: 'temporary building — outside HE 0 and HE 1', params: office({ temporary: true }), expect: ['ES.FIRE.DBSI_JUSTIFICATION'], absent: ['ES.ENERGY.HE0_CONSUMPTION', 'ES.ENERGY.HE1_ENVELOPE'] },
  { name: 'protected building — energy measures agreed with the authority', params: office({ workType: 'reconstruction', heritage: true }), expect: ['ES.ENERGY.HERITAGE'] },
  { name: 'hotel — hot water renewable share assumed', params: hotel(), expect: ['ES.ENERGY.HE4_HOT_WATER'] },
  { name: 'office with 80 l/day hot water — no HE 4', params: office({ dhwLitresPerDay: 80 }), expect: [], absent: ['ES.ENERGY.HE4_HOT_WATER'] },
  { name: 'office with 150 l/day hot water — HE 4', params: office({ dhwLitresPerDay: 150 }), expect: ['ES.ENERGY.HE4_HOT_WATER'] },
  { name: 'office with 10 spaces — no EV charging duty', params: office({ parkingSpaces: 10 }), expect: [], absent: ['ES.ENERGY.HE6_EV_CHARGING'] },
  { name: 'office with 11 spaces — EV charging', params: office({ parkingSpaces: 11 }), expect: ['ES.ENERGY.HE6_EV_CHARGING', 'ES.HEALTH.HS3_CARPARK'], absent: ['ES.ENERGY.HE6_EV_HOUSING', 'ES.ENERGY.HE6_EXISTING_CHECK'] },
  { name: 'office reform with 60 spaces — check the existing car park', params: office({ workType: 'reconstruction', parkingSpaces: 60 }), expect: ['ES.ENERGY.HE6_EXISTING_CHECK'], absent: ['ES.ENERGY.HE6_EV_CHARGING'] },
  { name: 'flats with parking — conduits for every space', params: flats(), expect: ['ES.ENERGY.HE6_EV_HOUSING', 'ES.ENERGY.HE4_HOT_WATER', 'ES.HEALTH.HS3_HOUSING'], absent: ['ES.ENERGY.HE6_EV_CHARGING', 'ES.ENERGY.HE3_LIGHTING', 'ES.HEALTH.HS3_CARPARK'] },

  // ── Noise (DB-HR) and health (DB-HS) ────────────────────────────────────────
  { name: 'office new build — DB-HR applies', params: office(), expect: ['ES.SOUND.DBHR_APPLIES', 'ES.SOUND.LARGE_ROOM_STUDY'], absent: ['ES.SOUND.PERFORMANCE_VENUE_STUDY', 'ES.SOUND.CHANGE_OF_USE_CHECK'] },
  { name: 'office reform — DB-HR does not apply', params: office({ workType: 'reconstruction' }), expect: [], absent: ['ES.SOUND.DBHR_APPLIES', 'ES.SOUND.LARGE_ROOM_STUDY'] },
  { name: 'office full rehabilitation — DB-HR applies', params: office({ workType: 'reconstruction', fullRenovation: true }), expect: ['ES.SOUND.DBHR_APPLIES'] },
  { name: 'protected building, full rehabilitation — DB-HR not listed', params: office({ workType: 'reconstruction', fullRenovation: true, heritage: true }), expect: [], absent: ['ES.SOUND.DBHR_APPLIES'] },
  { name: 'extension — DB-HR does not apply', params: office({ workType: 'extension' }), expect: [], absent: ['ES.SOUND.DBHR_APPLIES'] },
  { name: 'change of use — flagged to check', params: shop({ workType: 'change_of_use' }), expect: ['ES.SOUND.CHANGE_OF_USE_CHECK'], absent: ['ES.SOUND.DBHR_APPLIES'] },
  { name: 'assembly new build — performance venue study', params: venue(), expect: ['ES.SOUND.PERFORMANCE_VENUE_STUDY'] },
  { name: 'Madrid city — not on the radon list', params: office(), expect: [], absent: ['ES.HEALTH.RADON_ZONE_I', 'ES.HEALTH.RADON_ZONE_II', 'ES.HEALTH.RADON_CHECK'] },
  { name: 'radon zone I — barrier', params: office({ esRadonZone: 'I' }), expect: ['ES.HEALTH.RADON_ZONE_I'], absent: ['ES.HEALTH.RADON_ZONE_II'] },
  { name: 'radon zone II — barrier plus system', params: office({ esRadonZone: 'II' }), expect: ['ES.HEALTH.RADON_ZONE_II'], absent: ['ES.HEALTH.RADON_ZONE_I'] },
  { name: 'radon not checked — asks to check', params: office({ esRadonZone: undefined }), expect: ['ES.HEALTH.RADON_CHECK'] },

  // ── LOE ─────────────────────────────────────────────────────────────────────
  { name: 'LOE: office new build — project, architect signs, architect + technical architect direct', params: office(), expect: ['ES.DESIGN.PROJECT_REQUIRED', 'ES.DESIGN.ARCHITECT_SIGNS', 'ES.SUPERVISION.DIRECTOR_OBRA_ARCHITECT', 'ES.SUPERVISION.DIRECTOR_EJECUCION_AT', 'ES.SUPERVISION.RECEPTION', 'ES.SUPERVISION.BUILDING_BOOK', 'ES.SUPERVISION.LIABILITY_PERIODS'], absent: ['ES.DESIGN.DESIGNER_BY_COMPETENCE', 'ES.SUPERVISION.DIRECTORS_BY_COMPETENCE', 'ES.DESIGN.PROJECT_CHECK', 'ES.PERMIT.DECENNIAL_INSURANCE'] },
  { name: 'LOE: retail new build — signed by competence', params: shop(), expect: ['ES.DESIGN.DESIGNER_BY_COMPETENCE', 'ES.SUPERVISION.DIRECTORS_BY_COMPETENCE'], absent: ['ES.DESIGN.ARCHITECT_SIGNS', 'ES.SUPERVISION.DIRECTOR_EJECUCION_AT'] },
  { name: 'LOE: assembly — check whether cultural', params: venue(), expect: ['ES.DESIGN.ASSEMBLY_GROUP_CHECK', 'ES.SUPERVISION.DIRECTORS_BY_COMPETENCE'], absent: ['ES.DESIGN.ARCHITECT_SIGNS', 'ES.DESIGN.DESIGNER_BY_COMPETENCE'] },
  { name: 'LOE: hotel and school are group a)', params: hotel(), expect: ['ES.DESIGN.ARCHITECT_SIGNS', 'ES.SUPERVISION.DIRECTOR_EJECUCION_AT'] },
  { name: 'LOE: flats — ten-year insurance', params: flats(), expect: ['ES.PERMIT.DECENNIAL_INSURANCE', 'ES.DESIGN.ARCHITECT_SIGNS'] },
  { name: 'LOE: change of use — project required', params: shop({ workType: 'change_of_use' }), expect: ['ES.DESIGN.PROJECT_REQUIRED'] },
  { name: 'LOE: extension — project required', params: office({ workType: 'extension' }), expect: ['ES.DESIGN.PROJECT_REQUIRED'] },
  { name: 'LOE: reform, effect unknown — asks', params: office({ workType: 'reconstruction' }), expect: ['ES.DESIGN.PROJECT_CHECK'], absent: ['ES.DESIGN.PROJECT_REQUIRED', 'ES.DESIGN.ARCHITECT_SIGNS', 'ES.SUPERVISION.RECEPTION'] },
  { name: 'LOE: reform that changes the facade — project', params: office({ workType: 'reconstruction', alterConfiguration: true }), expect: ['ES.DESIGN.PROJECT_REQUIRED', 'ES.DESIGN.ARCHITECT_SIGNS'], absent: ['ES.DESIGN.PROJECT_CHECK'] },
  { name: 'LOE: interior reform, no change to exterior or structure — no project', params: office({ workType: 'reconstruction', alterConfiguration: false }), expect: [], absent: ['ES.DESIGN.PROJECT_REQUIRED', 'ES.DESIGN.PROJECT_CHECK'] },
  { name: 'LOE: full renovation — project', params: office({ workType: 'reconstruction', fullRenovation: true }), expect: ['ES.DESIGN.PROJECT_REQUIRED'] },
  { name: 'LOE: protected building reform — project', params: office({ workType: 'reconstruction', heritage: true }), expect: ['ES.DESIGN.PROJECT_REQUIRED'] },
  { name: 'LOE: demolition — no project items', params: office({ workType: 'demolition' }), expect: [], absent: ['ES.DESIGN.PROJECT_REQUIRED', 'ES.DESIGN.PROJECT_CHECK', 'ES.SUPERVISION.RECEPTION'] },

  // ── RD 1627/1997 ────────────────────────────────────────────────────────────
  { name: 'safety: nothing entered — asks for budget, workers and contractors', params: office(), expect: ['ES.SAFETY.STUDY_CHECK', 'ES.SAFETY.COORDINATOR_CHECK', 'ES.SAFETY.PLAN', 'ES.SAFETY.INCIDENT_BOOK', 'ES.SAFETY.OPENING_NOTICE'], absent: ['ES.SAFETY.STUDY_FULL', 'ES.SAFETY.STUDY_BASIC'] },
  { name: 'safety: budget €450,759.08 exactly — full study', params: office({ esBudget: 450_759.08 }), expect: ['ES.SAFETY.STUDY_FULL'], absent: ['ES.SAFETY.STUDY_BASIC', 'ES.SAFETY.STUDY_CHECK'] },
  { name: 'safety: budget €450,000, durations unknown — asks', params: office({ esBudget: 450_000 }), expect: ['ES.SAFETY.STUDY_CHECK'], absent: ['ES.SAFETY.STUDY_FULL', 'ES.SAFETY.STUDY_BASIC'] },
  { name: 'safety: 31 days, 21 workers — full study', params: office({ esBudget: 100_000, constructionDays: 31, peakWorkers: 21 }), expect: ['ES.SAFETY.STUDY_FULL'] },
  { name: 'safety: 30 days, 21 workers, 501 person-days — full study', params: office({ esBudget: 100_000, constructionDays: 30, peakWorkers: 21, personDays: 501 }), expect: ['ES.SAFETY.STUDY_FULL'] },
  { name: 'safety: small job, all below — basic study', params: office({ esBudget: 100_000, constructionDays: 40, peakWorkers: 6, personDays: 200 }), expect: ['ES.SAFETY.STUDY_BASIC'], absent: ['ES.SAFETY.STUDY_FULL', 'ES.SAFETY.STUDY_CHECK'] },
  { name: 'safety: person-days worked out from 20 days × 10 workers — basic study', params: office({ esBudget: 50_000, constructionDays: 20, peakWorkers: 10 }), expect: ['ES.SAFETY.STUDY_BASIC'] },
  { name: 'safety: 60 days × 15 workers, person-days unknown — asks', params: office({ esBudget: 50_000, constructionDays: 60, peakWorkers: 15 }), expect: ['ES.SAFETY.STUDY_CHECK'] },
  { name: 'safety: two designers — design-stage coordinator', params: office({ designers: 2 }), expect: ['ES.SAFETY.COORDINATOR_DESIGN'] },
  { name: 'safety: one designer — no design-stage coordinator', params: office({ designers: 1 }), expect: [], absent: ['ES.SAFETY.COORDINATOR_DESIGN'] },
  { name: 'safety: three contractors — site coordinator', params: office({ contractors: 3 }), expect: ['ES.SAFETY.COORDINATOR_EXECUTION'], absent: ['ES.SAFETY.COORDINATOR_CHECK'] },
  { name: 'safety: one contractor — no site coordinator', params: office({ contractors: 1 }), expect: [], absent: ['ES.SAFETY.COORDINATOR_EXECUTION', 'ES.SAFETY.COORDINATOR_CHECK'] },
  { name: 'safety: demolition is still a construction site', params: office({ workType: 'demolition', contractors: 2 }), expect: ['ES.SAFETY.PLAN', 'ES.SAFETY.OPENING_NOTICE', 'ES.SAFETY.COORDINATOR_EXECUTION'] },

  // ── Madrid — Ordenanza 6/2022 ───────────────────────────────────────────────
  { name: 'Madrid not stated — licensing flagged as not covered', params: office(), expect: ['ES.PERMIT.LICENSING_NOT_COVERED'], absent: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_DECLARATION', 'ES.PERMIT.MADRID_WASTE_GUARANTEE'] },
  { name: 'Madrid office new build — licence, 3 months, validity, licencia básica, early site works, guarantees', params: office({ esMadrid: true }), expect: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_DECISION_3_MONTHS', 'ES.PERMIT.MADRID_LICENCE_VALIDITY', 'ES.PERMIT.MADRID_BASIC_LICENCE', 'ES.PERMIT.MADRID_EARLY_SITEWORKS', 'ES.PERMIT.MADRID_START_NOTICE', 'ES.PERMIT.MADRID_WASTE_GUARANTEE', 'ES.PERMIT.MADRID_PUBLIC_REALM_GUARANTEE', 'ES.PERMIT.MADRID_FIRST_OCCUPATION_DECLARATION'], absent: ['ES.PERMIT.MADRID_DECLARATION', 'ES.PERMIT.LICENSING_NOT_COVERED', 'ES.PERMIT.MADRID_FIRST_OCCUPATION_LICENCE', 'ES.PERMIT.MADRID_RETAIL_CHECK'] },
  { name: 'Madrid interior reform — declaración responsable', params: office({ esMadrid: true, workType: 'reconstruction', alterConfiguration: false }), expect: ['ES.PERMIT.MADRID_DECLARATION', 'ES.PERMIT.MADRID_DECLARATION_VALIDITY', 'ES.PERMIT.MADRID_WASTE_GUARANTEE'], absent: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_PUBLIC_REALM_GUARANTEE', 'ES.PERMIT.MADRID_BASIC_LICENCE'] },
  { name: 'Madrid reform, effect unknown — asks', params: office({ esMadrid: true, workType: 'reconstruction' }), expect: ['ES.PERMIT.MADRID_ROUTE_CHECK'], absent: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_DECLARATION'] },
  { name: 'Madrid full renovation — licence and licencia básica option', params: office({ esMadrid: true, workType: 'reconstruction', fullRenovation: true }), expect: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_BASIC_LICENCE'], absent: ['ES.PERMIT.MADRID_EARLY_SITEWORKS'] },
  { name: 'Madrid demolition — declaration, plus waste guarantee', params: office({ esMadrid: true, workType: 'demolition' }), expect: ['ES.PERMIT.MADRID_DECLARATION', 'ES.PERMIT.MADRID_WASTE_GUARANTEE'], absent: ['ES.PERMIT.MADRID_LICENCE'] },
  { name: 'Madrid demolition of a protected building — licence', params: office({ esMadrid: true, workType: 'demolition', heritage: true }), expect: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_PUBLIC_REALM_GUARANTEE'] },
  { name: 'Madrid new hotel — licence and first occupation licence', params: hotel({ esMadrid: true }), expect: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_FIRST_OCCUPATION_LICENCE'], absent: ['ES.PERMIT.MADRID_FIRST_OCCUPATION_DECLARATION'] },
  { name: 'Madrid retail new build — flag the commerce law', params: shop({ esMadrid: true }), expect: ['ES.PERMIT.MADRID_LICENCE', 'ES.PERMIT.MADRID_RETAIL_CHECK'] },
  { name: 'Madrid 7,000 m² car park — licence', params: base({ esUse: 'aparcamiento', esMadrid: true, workType: 'reconstruction', alterConfiguration: false, grossFloorArea: 7000, parkingSpaces: 250 }), expect: ['ES.PERMIT.MADRID_LICENCE', 'ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'Madrid 30 m office — fire report', params: office({ esMadrid: true, evacuationHeight: 30, height: 34, storeys: 10 }), expect: ['ES.FIRE.MADRID_FIRE_REPORT'], absent: ['ES.FIRE.MADRID_FIRE_REPORT_CHECK'] },
  { name: 'Madrid 28 m exactly — fire report (28 m or more)', params: office({ esMadrid: true, evacuationHeight: 28, height: 32, storeys: 9 }), expect: ['ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'Madrid hotel with 250 people — fire report', params: hotel({ esMadrid: true, occupancy: 250 }), expect: ['ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'Madrid hotel with 120 people — no fire report', params: hotel({ esMadrid: true }), expect: [], absent: ['ES.FIRE.MADRID_FIRE_REPORT', 'ES.FIRE.MADRID_FIRE_REPORT_CHECK'] },
  { name: 'Madrid assembly with 600 people — fire report', params: venue({ esMadrid: true, occupancy: 600 }), expect: ['ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'Madrid assembly with 300 people — check (shows and dance over 200)', params: venue({ esMadrid: true }), expect: ['ES.FIRE.MADRID_FIRE_REPORT_CHECK'], absent: ['ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'Madrid office 3,000 m² — check public-facing area', params: office({ esMadrid: true, grossFloorArea: 3000, occupancy: 250 }), expect: ['ES.FIRE.MADRID_FIRE_REPORT_CHECK'], absent: ['ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'Madrid school 4,500 m² — fire report', params: school({ esMadrid: true, grossFloorArea: 4500, occupancy: 600 }), expect: ['ES.FIRE.MADRID_FIRE_REPORT'] },
  { name: 'outside Madrid — no Madrid fire report', params: office({ esMadrid: false, evacuationHeight: 30, height: 34 }), expect: ['ES.PERMIT.LICENSING_NOT_COVERED'], absent: ['ES.FIRE.MADRID_FIRE_REPORT'] },
]

export const ES_RULE_IDS = [...new Set(ES_FIXTURES.flatMap((f) => [...f.expect, ...(f.absent ?? [])]))].sort()
