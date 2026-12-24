#!/usr/bin/env node
/**
 * Full-Catalogue AutoTrader Price Scraper
 *
 * Scrapes AutoTrader UK for every car in:
 *   1. data/priceAnchors.ts  (ICE/hybrid, ~260 entries)
 *   2. data/evData.ts        (EVs, ~114 entries)
 *   3. data/carGenerations.json (any remaining cars not in 1 or 2, ~500 total)
 *
 * Writes results to:
 *   - backend/benchmark/autotrader-prices-{YYYY-MM-DD}.json  (priceJudge.js uses this)
 *   - Redis (35-day TTL) — so Gemini gets live price context at generation time
 *
 * Usage: node --env-file=backend/.env backend/benchmark/scrapeAllPrices.mjs
 * Output: backend/benchmark/autotrader-prices-{YYYY-MM-DD}.json
 */

import puppeteer from 'puppeteer';
import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { Redis } from '@upstash/redis';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

const DATA_DIR    = join(__dirname, '..', '..', 'data');
const OUTPUT_FILE = join(__dirname, `autotrader-prices-${new Date().toISOString().slice(0, 10)}.json`);

// Redis — lazy init, silently skipped if env vars missing (e.g. local dev runs)
const redis = (process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN)
  ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
  : null;
const REDIS_TTL = 35 * 24 * 60 * 60; // 35 days — survives until next monthly run

function toRedisKey(carName) {
  return `price:${carName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
}

async function writeToRedis(displayName, median) {
  if (!redis || !median) return;
  try {
    await redis.set(toRedisKey(displayName), {
      consensus:  median,
      sources:    { autotrader: median },
      scrapedAt:  new Date().toISOString(),
    }, { ex: REDIS_TTL });
  } catch (err) {
    console.warn(`  ⚠ Redis write failed for "${displayName}": ${err.message}`);
  }
}

// ── Make/model overrides for AutoTrader's exact URL parameters ────────────────
// Covers non-trivial cases: VW aliases, Mercedes-Benz, Range Rover, Alfa Romeo,
// two-word makes, unusual model names, EV models, etc.
// Fallback for anything not listed: first word → title-cased make, rest → title-cased model.
const AT_PARAMS_OVERRIDE = {
  // ── VW aliases (vw → Volkswagen) ────────────────────────────────────────────
  'vw polo':              { make: 'Volkswagen', model: 'Polo' },
  'vw polo gti':          { make: 'Volkswagen', model: 'Polo GTI' },
  'vw golf':              { make: 'Volkswagen', model: 'Golf' },
  'vw golf gti':          { make: 'Volkswagen', model: 'Golf GTI' },
  'vw golf r':            { make: 'Volkswagen', model: 'Golf R' },
  'vw golf gtd':          { make: 'Volkswagen', model: 'Golf GTD' },
  'vw t-roc':             { make: 'Volkswagen', model: 'T-Roc' },
  'vw tiguan':            { make: 'Volkswagen', model: 'Tiguan' },
  'vw up':                { make: 'Volkswagen', model: 'Up!' },
  'vw t-cross':           { make: 'Volkswagen', model: 'T-Cross' },

  // ── Volkswagen canonical names ───────────────────────────────────────────────
  'volkswagen polo gti':  { make: 'Volkswagen', model: 'Polo GTI' },
  'volkswagen golf gti':  { make: 'Volkswagen', model: 'Golf GTI' },
  'volkswagen golf r':    { make: 'Volkswagen', model: 'Golf R' },
  'volkswagen golf gtd':  { make: 'Volkswagen', model: 'Golf GTD' },
  'volkswagen t-roc':     { make: 'Volkswagen', model: 'T-Roc' },
  'volkswagen tiguan':    { make: 'Volkswagen', model: 'Tiguan' },
  'volkswagen up':        { make: 'Volkswagen', model: 'Up!' },
  'volkswagen t-cross':   { make: 'Volkswagen', model: 'T-Cross' },
  'volkswagen id.3':      { make: 'Volkswagen', model: 'ID.3' },
  'volkswagen id.4':      { make: 'Volkswagen', model: 'ID.4' },
  'volkswagen id.5':      { make: 'Volkswagen', model: 'ID.5' },
  'volkswagen id.7':      { make: 'Volkswagen', model: 'ID.7' },
  'volkswagen id.buzz':   { make: 'Volkswagen', model: 'ID. Buzz' },
  'volkswagen e-golf':    { make: 'Volkswagen', model: 'e-Golf' },

  // ── Mercedes-Benz ────────────────────────────────────────────────────────────
  'mercedes a-class':     { make: 'Mercedes-Benz', model: 'A-Class' },
  'mercedes b-class':     { make: 'Mercedes-Benz', model: 'B-Class' },
  'mercedes c-class':     { make: 'Mercedes-Benz', model: 'C-Class' },
  'mercedes e-class':     { make: 'Mercedes-Benz', model: 'E-Class' },
  'mercedes s-class':     { make: 'Mercedes-Benz', model: 'S-Class' },
  'mercedes cla':         { make: 'Mercedes-Benz', model: 'CLA' },
  'mercedes gla':         { make: 'Mercedes-Benz', model: 'GLA' },
  'mercedes glb':         { make: 'Mercedes-Benz', model: 'GLB' },
  'mercedes glc':         { make: 'Mercedes-Benz', model: 'GLC' },
  'mercedes gle':         { make: 'Mercedes-Benz', model: 'GLE' },
  'mercedes sl':          { make: 'Mercedes-Benz', model: 'SL' },
  'mercedes eqa':         { make: 'Mercedes-Benz', model: 'EQA' },
  'mercedes eqb':         { make: 'Mercedes-Benz', model: 'EQB' },
  'mercedes eqc':         { make: 'Mercedes-Benz', model: 'EQC' },
  'mercedes eqe':         { make: 'Mercedes-Benz', model: 'EQE' },
  'mercedes eqs':         { make: 'Mercedes-Benz', model: 'EQS' },

  // ── Range Rover (make = Land Rover on AutoTrader) ────────────────────────────
  'range rover evoque':   { make: 'Land Rover', model: 'Range Rover Evoque' },
  'range rover sport':    { make: 'Land Rover', model: 'Range Rover Sport' },
  'range rover velar':    { make: 'Land Rover', model: 'Range Rover Velar' },
  'range rover':          { make: 'Land Rover', model: 'Range Rover' },

  // ── Land Rover (two-word make) ───────────────────────────────────────────────
  'land rover defender':  { make: 'Land Rover', model: 'Defender' },
  'land rover discovery': { make: 'Land Rover', model: 'Discovery' },
  'land rover discovery sport': { make: 'Land Rover', model: 'Discovery Sport' },

  // ── Alfa Romeo (two-word make) ───────────────────────────────────────────────
  'alfa romeo giulia':    { make: 'Alfa Romeo', model: 'Giulia' },
  'alfa romeo stelvio':   { make: 'Alfa Romeo', model: 'Stelvio' },
  'alfa romeo tonale':    { make: 'Alfa Romeo', model: 'Tonale' },

  // ── DS (model includes "DS ") ────────────────────────────────────────────────
  'ds 3':                 { make: 'DS', model: 'DS 3' },
  'ds 4':                 { make: 'DS', model: 'DS 4' },
  'ds 7':                 { make: 'DS', model: 'DS 7' },
  'ds 9':                 { make: 'DS', model: 'DS 9' },

  // ── MG ───────────────────────────────────────────────────────────────────────
  'mg mg3':               { make: 'MG', model: 'MG3' },
  'mg zs':                { make: 'MG', model: 'ZS' },
  'mg hs':                { make: 'MG', model: 'HS' },
  'mg mg4':               { make: 'MG', model: 'MG4' },
  'mg4':                  { make: 'MG', model: 'MG4' },
  'mg mg5':               { make: 'MG', model: 'MG5' },
  'mg zs ev':             { make: 'MG', model: 'ZS EV' },
  'mg marvel r':          { make: 'MG', model: 'Marvel R' },
  'mg cyberster':         { make: 'MG', model: 'Cyberster' },

  // ── BYD ──────────────────────────────────────────────────────────────────────
  'byd atto 2':           { make: 'BYD', model: 'Atto 2' },
  'byd atto 3':           { make: 'BYD', model: 'Atto 3' },
  'byd dolphin':          { make: 'BYD', model: 'Dolphin' },
  'byd han':              { make: 'BYD', model: 'Han' },
  'byd seal':             { make: 'BYD', model: 'Seal' },
  'byd seal u':           { make: 'BYD', model: 'Seal U' },
  'byd tang':             { make: 'BYD', model: 'Tang' },

  // ── BMW special models ───────────────────────────────────────────────────────
  'bmw z4':               { make: 'BMW', model: 'Z4' },
  'bmw m3':               { make: 'BMW', model: 'M3' },
  'bmw m4':               { make: 'BMW', model: 'M4' },
  'bmw ix':               { make: 'BMW', model: 'iX' },
  'bmw ix1':              { make: 'BMW', model: 'iX1' },
  'bmw ix3':              { make: 'BMW', model: 'iX3' },
  'bmw i3':               { make: 'BMW', model: 'i3' },
  'bmw i4':               { make: 'BMW', model: 'i4' },
  'bmw i5':               { make: 'BMW', model: 'i5' },
  'bmw i7':               { make: 'BMW', model: 'i7' },

  // ── Toyota special model names ────────────────────────────────────────────────
  'toyota c-hr':          { make: 'Toyota', model: 'C-HR' },
  'toyota rav4':          { make: 'Toyota', model: 'RAV4' },
  'toyota bz4x':          { make: 'Toyota', model: 'bZ4X' },

  // ── Honda ────────────────────────────────────────────────────────────────────
  'honda cr-v':           { make: 'Honda', model: 'CR-V' },
  'honda hr-v':           { make: 'Honda', model: 'HR-V' },
  'honda zr-v':           { make: 'Honda', model: 'ZR-V' },
  'honda e':              { make: 'Honda', model: 'e' },

  // ── Kia ──────────────────────────────────────────────────────────────────────
  'kia xceed':            { make: 'Kia', model: 'XCeed' },
  'kia e-niro':           { make: 'Kia', model: 'e-Niro' },
  'kia ev3':              { make: 'Kia', model: 'EV3' },
  'kia ev6':              { make: 'Kia', model: 'EV6' },
  'kia ev9':              { make: 'Kia', model: 'EV9' },
  'kia niro ev':          { make: 'Kia', model: 'Niro EV' },
  'kia soul ev':          { make: 'Kia', model: 'Soul EV' },

  // ── Hyundai i-series (lowercase 'i' prefix required) ─────────────────────────
  'hyundai i10':          { make: 'Hyundai', model: 'i10' },
  'hyundai i20':          { make: 'Hyundai', model: 'i20' },
  'hyundai i30':          { make: 'Hyundai', model: 'i30' },
  'hyundai ioniq':        { make: 'Hyundai', model: 'IONIQ' },
  'hyundai ioniq 5':      { make: 'Hyundai', model: 'IONIQ 5' },
  'hyundai ioniq 6':      { make: 'Hyundai', model: 'IONIQ 6' },
  'hyundai kona electric':{ make: 'Hyundai', model: 'Kona Electric' },

  // ── Nissan ───────────────────────────────────────────────────────────────────
  'nissan x-trail':       { make: 'Nissan', model: 'X-Trail' },

  // ── Renault EVs ──────────────────────────────────────────────────────────────
  'renault zoe':           { make: 'Renault', model: 'Zoe' },
  'renault 5 e-tech':      { make: 'Renault', model: '5 E-Tech Electric' },
  'renault megane e-tech': { make: 'Renault', model: 'Megane E-Tech Electric' },
  'renault scenic e-tech': { make: 'Renault', model: 'Scenic E-Tech Electric' },

  // ── Citroen ──────────────────────────────────────────────────────────────────
  'citroen c3 aircross':  { make: 'Citroen', model: 'C3 Aircross' },
  'citroen c5 aircross':  { make: 'Citroen', model: 'C5 Aircross' },
  'citroen e-c4':         { make: 'Citroen', model: 'e-C4' },

  // ── Peugeot EVs ──────────────────────────────────────────────────────────────
  'peugeot e-208':        { make: 'Peugeot', model: 'e-208' },
  'peugeot e-2008':       { make: 'Peugeot', model: 'e-2008' },
  'peugeot e-3008':       { make: 'Peugeot', model: 'e-3008' },

  // ── Vauxhall EVs ─────────────────────────────────────────────────────────────
  'vauxhall corsa-e':     { make: 'Vauxhall', model: 'Corsa-e' },
  'vauxhall mokka-e':     { make: 'Vauxhall', model: 'Mokka-e' },

  // ── Fiat ─────────────────────────────────────────────────────────────────────
  'fiat 500x':            { make: 'Fiat', model: '500X' },
  'fiat 500e':            { make: 'Fiat', model: '500e' },

  // ── Ford EV ──────────────────────────────────────────────────────────────────
  'ford mustang mach-e':  { make: 'Ford', model: 'Mustang Mach-E' },
  'ford focus st':        { make: 'Ford', model: 'Focus ST' },
  'ford s-max':           { make: 'Ford', model: 'S-Max' },

  // ── Mazda CX / MX (uppercase prefix) ─────────────────────────────────────────
  'mazda cx-30':          { make: 'Mazda', model: 'CX-30' },
  'mazda cx-5':           { make: 'Mazda', model: 'CX-5' },
  'mazda cx-60':          { make: 'Mazda', model: 'CX-60' },
  'mazda mx-5':           { make: 'Mazda', model: 'MX-5' },
  'mazda mx-30':          { make: 'Mazda', model: 'MX-30' },

  // ── Volvo XC series (uppercase prefix) ───────────────────────────────────────
  'volvo xc40':           { make: 'Volvo', model: 'XC40' },
  'volvo xc60':           { make: 'Volvo', model: 'XC60' },
  'volvo xc90':           { make: 'Volvo', model: 'XC90' },
  'volvo xc40 recharge':  { make: 'Volvo', model: 'XC40 Recharge' },
  'volvo ex30':           { make: 'Volvo', model: 'EX30' },
  'volvo ex40':           { make: 'Volvo', model: 'EX40' },
  'volvo c40':            { make: 'Volvo', model: 'C40' },

  // ── Porsche ──────────────────────────────────────────────────────────────────
  'porsche 911':          { make: 'Porsche', model: '911' },
  'porsche 718 boxster':  { make: 'Porsche', model: '718 Boxster' },
  'porsche 718 cayman':   { make: 'Porsche', model: '718 Cayman' },

  // ── Tesla ────────────────────────────────────────────────────────────────────
  'tesla model 3':        { make: 'Tesla', model: 'Model 3' },
  'tesla model s':        { make: 'Tesla', model: 'Model S' },
  'tesla model x':        { make: 'Tesla', model: 'Model X' },
  'tesla model y':        { make: 'Tesla', model: 'Model Y' },

  // ── Smart ────────────────────────────────────────────────────────────────────
  'smart #1':             { make: 'Smart', model: '#1' },
  'smart #3':             { make: 'Smart', model: '#3' },

  // ── Genesis ──────────────────────────────────────────────────────────────────
  'genesis gv60':         { make: 'Genesis', model: 'GV60' },
  'genesis gv70':         { make: 'Genesis', model: 'GV70' },
  'genesis g70':          { make: 'Genesis', model: 'G70' },

  // ── Polestar ─────────────────────────────────────────────────────────────────
  'polestar 2':           { make: 'Polestar', model: '2' },
  'polestar 3':           { make: 'Polestar', model: '3' },

  // ── Lexus (two-letter model codes need uppercase) ─────────────────────────────
  'lexus ct':             { make: 'Lexus', model: 'CT' },
  'lexus is':             { make: 'Lexus', model: 'IS' },
  'lexus nx':             { make: 'Lexus', model: 'NX' },
  'lexus rx':             { make: 'Lexus', model: 'RX' },
  'lexus ux':             { make: 'Lexus', model: 'UX' },
  'lexus es':             { make: 'Lexus', model: 'ES' },
  'lexus lbx':            { make: 'Lexus', model: 'LBX' },
  'lexus ux 300e':        { make: 'Lexus', model: 'UX 300e' },
  'lexus rz':             { make: 'Lexus', model: 'RZ' },

  // ── Jaguar ────────────────────────────────────────────────────────────────────
  'jaguar i-pace':        { make: 'Jaguar', model: 'I-PACE' },
  'jaguar e-pace':        { make: 'Jaguar', model: 'E-PACE' },
  'jaguar f-pace':        { make: 'Jaguar', model: 'F-PACE' },
  'jaguar f-type':        { make: 'Jaguar', model: 'F-TYPE' },
  'jaguar xe':            { make: 'Jaguar', model: 'XE' },
  'jaguar xf':            { make: 'Jaguar', model: 'XF' },

  // ── Cupra ─────────────────────────────────────────────────────────────────────
  'cupra formentor':      { make: 'CUPRA', model: 'Formentor' },
  'cupra leon':           { make: 'CUPRA', model: 'Leon' },
  'cupra ateca':          { make: 'CUPRA', model: 'Ateca' },
  'cupra born':           { make: 'CUPRA', model: 'Born' },

  // ── Audi RS models ────────────────────────────────────────────────────────────
  'audi rs3':             { make: 'Audi', model: 'RS 3' },
  'audi rs4':             { make: 'Audi', model: 'RS 4' },
  'audi rs6':             { make: 'Audi', model: 'RS 6' },
  'audi e-tron':          { make: 'Audi', model: 'e-tron' },
  'audi e-tron gt':       { make: 'Audi', model: 'e-tron GT' },
  'audi q4 e-tron':       { make: 'Audi', model: 'Q4 e-tron' },
  'audi q8 e-tron':       { make: 'Audi', model: 'Q8 e-tron' },

  // ── Abarth ────────────────────────────────────────────────────────────────────
  'abarth 500':           { make: 'Abarth', model: '500' },
  'abarth 595':           { make: 'Abarth', model: '595' },
  'abarth 695':           { make: 'Abarth', model: '695' },

  // ── Alpine ────────────────────────────────────────────────────────────────────
  'alpine a110':          { make: 'Alpine', model: 'A110' },

  // ── Dacia Stepway (multi-word model) ─────────────────────────────────────────
  'dacia sandero stepway':{ make: 'Dacia', model: 'Sandero Stepway' },
  'dacia spring':         { make: 'Dacia', model: 'Spring' },

  // ── Subaru ───────────────────────────────────────────────────────────────────
  'subaru crosstrek':     { make: 'Subaru', model: 'Crosstrek' },

  // ── Suzuki S-Cross ────────────────────────────────────────────────────────────
  'suzuki s-cross':       { make: 'Suzuki', model: 'S-Cross' },

  // ── Skoda Enyaq ───────────────────────────────────────────────────────────────
  'skoda enyaq':          { make: 'Skoda', model: 'Enyaq iV' },

  // ── Other Chinese brands ──────────────────────────────────────────────────────
  'omoda e5':             { make: 'Omoda', model: 'E5' },
  'deepal s07':           { make: 'Deepal', model: 'S07' },
  'leapmotor t03':        { make: 'Leapmotor', model: 'T03' },
  'leapmotor c10':        { make: 'Leapmotor', model: 'C10' },
  'xpeng g6':             { make: 'Xpeng', model: 'G6' },

  // ── Mitsubishi ───────────────────────────────────────────────────────────────
  'mitsubishi asx':       { make: 'Mitsubishi', model: 'ASX' },
  'mitsubishi l200':      { make: 'Mitsubishi', model: 'L200' },

  // ── BMW extra ────────────────────────────────────────────────────────────────
  'bmw ix2':              { make: 'BMW', model: 'iX2' },
  'bmw 6 series':         { make: 'BMW', model: '6 Series' },
  'bmw 8 series':         { make: 'BMW', model: '8 Series' },
  'bmw 2 series gran coupe': { make: 'BMW', model: '2 Series Gran Coupe' },

  // ── Citroen e-C3 ─────────────────────────────────────────────────────────────
  'citroen e-c3':         { make: 'Citroen', model: 'ë-C3' },

  // ── Peugeot e-Rifter ──────────────────────────────────────────────────────────
  'peugeot e-rifter':     { make: 'Peugeot', model: 'e-Rifter' },

  // ── Cupra Tavascan ────────────────────────────────────────────────────────────
  'cupra tavascan':       { make: 'CUPRA', model: 'Tavascan' },

  // ── Toyota Proace City ────────────────────────────────────────────────────────
  'toyota proace city':   { make: 'Toyota', model: 'Proace City' },
  'toyota gr86':          { make: 'Toyota', model: 'GR86' },

  // ── VW people-movers ─────────────────────────────────────────────────────────
  'volkswagen multivan':  { make: 'Volkswagen', model: 'Multivan' },
  'volkswagen caravelle': { make: 'Volkswagen', model: 'Caravelle' },
  'volkswagen amarok':    { make: 'Volkswagen', model: 'Amarok' },

  // ── Hyundai IONIQ 9 ───────────────────────────────────────────────────────────
  'hyundai ioniq 9':      { make: 'Hyundai', model: 'IONIQ 9' },

  // ── Audi Q6 ───────────────────────────────────────────────────────────────────
  'audi q6 e-tron':       { make: 'Audi', model: 'Q6 e-tron' },

  // ── Nissan extras ─────────────────────────────────────────────────────────────
  'nissan navara':        { make: 'Nissan', model: 'Navara' },
  'nissan leaf e+':       { make: 'Nissan', model: 'Leaf' },

  // ── VW ID.Buzz spelling variant ───────────────────────────────────────────────
  'volkswagen id. buzz':  { make: 'Volkswagen', model: 'ID. Buzz' },
};

// Make-level overrides (first word of key → AT make string)
const MAKE_OVERRIDES = {
  'vw':         'Volkswagen',
  'bmw':        'BMW',
  'mg':         'MG',
  'ds':         'DS',
  'mini':       'MINI',
  'toyota':     'Toyota',
  'ford':       'Ford',
  'vauxhall':   'Vauxhall',
  'audi':       'Audi',
  'skoda':      'Skoda',
  'seat':       'SEAT',
  'kia':        'Kia',
  'hyundai':    'Hyundai',
  'nissan':     'Nissan',
  'renault':    'Renault',
  'peugeot':    'Peugeot',
  'citroen':    'Citroen',
  'dacia':      'Dacia',
  'suzuki':     'Suzuki',
  'mazda':      'Mazda',
  'fiat':       'Fiat',
  'volvo':      'Volvo',
  'subaru':     'Subaru',
  'porsche':    'Porsche',
  'jeep':       'Jeep',
  'honda':      'Honda',
  'genesis':    'Genesis',
  'polestar':   'Polestar',
  'tesla':      'Tesla',
  'smart':      'Smart',
  'lexus':      'Lexus',
  'jaguar':     'Jaguar',
  'cupra':      'CUPRA',
  'abarth':     'Abarth',
  'alpine':     'Alpine',
  'omoda':      'Omoda',
  'deepal':     'Deepal',
  'leapmotor':  'Leapmotor',
  'xpeng':      'Xpeng',
  'byd':        'BYD',
};

// Models launched after 2021 — use 2022–2024 year range instead of 2020–2022
const NEWER_MODEL_KEYS = new Set([
  'toyota aygo x', 'toyota bz4x',
  'honda zr-v', 'honda hr-v',
  'hyundai bayon', 'hyundai ioniq 6', 'hyundai kona electric',
  'kia ev3', 'kia ev6', 'kia ev9', 'kia niro ev', 'kia soul ev',
  'volkswagen taigo', 'volkswagen t-cross', 'volkswagen id.5', 'volkswagen id.7', 'volkswagen id.buzz',
  'renault arkana', 'renault austral', 'renault scenic', 'renault 5 e-tech', 'renault megane e-tech', 'renault scenic e-tech',
  'peugeot 408', 'peugeot e-3008',
  'ds 3', 'ds 4',
  'fiat grande panda',
  'jeep avenger',
  'lexus lbx', 'lexus rx', 'lexus rz',
  'skoda enyaq',
  'cupra born',
  'volvo ex30', 'volvo ex40', 'volvo c40', 'volvo xc40 recharge',
  'genesis gv60', 'genesis gv70',
  'mercedes eqe', 'mercedes eqs',
  'bmw i5', 'bmw i7', 'bmw ix1', 'bmw ix3',
  'polestar 3',
  'smart #1', 'smart #3',
  'ford mustang mach-e',
  'nissan ariya', 'nissan x-trail',
  'audi e-tron gt', 'audi q8 e-tron', 'audi q4 e-tron',
  'byd atto 2', 'byd atto 3', 'byd dolphin', 'byd han', 'byd seal', 'byd seal u', 'byd tang',
  'omoda e5', 'deepal s07', 'leapmotor t03', 'leapmotor c10', 'xpeng g6',
  'mg cyberster',
  'porsche taycan',
  'renault zoe',
  'citroen e-c4',
  'vauxhall corsa-e', 'vauxhall mokka-e',
  'fiat 500e',
  'peugeot e-208', 'peugeot e-2008',
  'bmw i4',
  'tesla model y',
  'skoda kodiaq',
  'nissan leaf',
  // Newly added
  'bmw ix2', 'citroen e-c3', 'cupra tavascan', 'mini aceman',
  'volkswagen multivan', 'volkswagen caravelle',
  'kia carnival', 'nissan note', 'toyota proace city', 'toyota gr86',
  'hyundai ioniq 9', 'audi q6 e-tron',
  'seat alhambra', 'volkswagen amarok', 'ford tourneo connect',
  'volkswagen id. buzz', 'nissan leaf e+',
]);

// ── Title-case a word (handles hyphens: "s-max" → "S-Max") ───────────────────
function toTitleCase(word) {
  return word.replace(/(^|-)([a-zA-Z])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

// ── Map anchor key to AutoTrader make + model ─────────────────────────────────
function toAutoTraderParams(key) {
  if (AT_PARAMS_OVERRIDE[key]) return AT_PARAMS_OVERRIDE[key];
  const words = key.split(' ');
  const makeWord = words[0];
  const make  = MAKE_OVERRIDES[makeWord] || toTitleCase(makeWord);
  const model = words.slice(1).map(toTitleCase).join(' ');
  return { make, model };
}

// ── Extract (key → existing price) pairs from a TypeScript data file ──────────
// Handles both single-line entries: 'key': { ..., typicalUsedPrice2026: N, ... },
// and multi-line entries.
function extractKeysAndPrices(content) {
  const results = [];
  const lines   = content.split('\n');
  let currentKey = null;
  let inEntry    = false;

  for (const line of lines) {
    // Detect entry start: '  'key': {'
    const keyMatch = line.match(/^\s+'([^']+)':\s*\{/);
    if (keyMatch) {
      currentKey = keyMatch[1];
      inEntry    = true;
      // Check if price is on the same line (single-line entry)
      const priceMatch = line.match(/typicalUsedPrice2026:\s*(\d+)/);
      if (priceMatch) {
        results.push({ key: currentKey, price: parseInt(priceMatch[1], 10) });
        currentKey = null;
        inEntry    = false;
      }
      continue;
    }

    if (inEntry && currentKey) {
      const priceMatch = line.match(/typicalUsedPrice2026:\s*(\d+)/);
      if (priceMatch) {
        results.push({ key: currentKey, price: parseInt(priceMatch[1], 10) });
        currentKey = null;
        inEntry    = false;
        continue;
      }
      // End of entry without finding price (entry has no typicalUsedPrice2026)
      if (/^\s+\},?\s*$/.test(line)) {
        currentKey = null;
        inEntry    = false;
      }
    }
  }
  return results;
}

// ── Expand task list from carGenerations.json ─────────────────────────────────
// Adds any car from carGenerations.json not already covered by priceAnchors/evData.
// Uses the most recent generation to derive year range.
const MULTI_WORD_MAKES = ['Land Rover', 'Range Rover', 'Aston Martin', 'Alfa Romeo', 'DS Automobiles'];
const EV_KEYWORDS = /\b(ev\d*|electric|ioniq|id\.|leaf|zoe|e-tron|i-pace|model [s3xy]|mach-e|bz4x|atto|ora|mg4|mx-30)\b/i;

function buildCarGenerationsTasks(groupMap) {
  const CURRENT_YEAR = new Date().getFullYear();
  let carGens;
  try {
    carGens = JSON.parse(readFileSync(join(DATA_DIR, 'carGenerations.json'), 'utf8'));
  } catch { return; }

  let added = 0;
  for (const [carName, gens] of Object.entries(carGens)) {
    const key = carName.toLowerCase();
    const params = toAutoTraderParams(key);
    if (!params.model) continue;

    const groupKey = `${params.make}|${params.model}`;
    if (groupMap.has(groupKey)) continue; // already covered

    // Use the most recent generation's year range
    const gen = gens[gens.length - 1];
    const genEnd = gen.endYear ?? CURRENT_YEAR;
    const yearTo   = Math.min(genEnd, CURRENT_YEAR - 1);
    const yearFrom = Math.max(gen.startYear, yearTo - 4);
    if (yearTo < 2018 || yearFrom > yearTo) continue; // too old or too new

    const isEV = EV_KEYWORDS.test(carName);

    groupMap.set(groupKey, {
      anchorKey:     key,
      displayName:   carName,
      allAnchorKeys: [{ key, sourceFile: 'carGenerations', existingPrice: null }],
      atMake:        params.make,
      atModel:       params.model,
      yearFrom,
      yearTo,
      isEV,
      url:           '',
    });
    added++;
  }
  console.log(`   + ${added} additional cars from carGenerations.json`);
}

// ── AutoTrader URL builder ────────────────────────────────────────────────────
function buildScrapeUrl(atMake, atModel, yearFrom, yearTo, isEV) {
  const base   = 'https://www.autotrader.co.uk/car-search';
  const params = new URLSearchParams({
    make:           atMake,
    model:          atModel,
    'year-from':    String(yearFrom),
    'year-to':      String(yearTo),
    'mileage-from': '20000',
    'mileage-to':   '60000',
    'seller-type':  'trade',
    postcode:       'SW1A1AA',
    radius:         '1500',
    sort:           'relevance',
    'page-size':    '100',
  });
  if (isEV) params.set('fuel-type', 'Electric');
  return `${base}?${params.toString()}`;
}

// ── Statistics helpers ────────────────────────────────────────────────────────
function percentile(sorted, p) {
  const idx = (p / 100) * (sorted.length - 1);
  const lo  = Math.floor(idx);
  const hi  = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeStats(prices) {
  if (!prices.length) return null;
  const sorted   = [...prices].sort((a, b) => a - b);
  const mean     = prices.reduce((a, b) => a + b, 0) / prices.length;
  const variance = prices.reduce((a, b) => a + (b - mean) ** 2, 0) / prices.length;
  const q1  = percentile(sorted, 25);
  const q3  = percentile(sorted, 75);
  const iqr = q3 - q1;
  const filtered = sorted.filter(p => p >= q1 - 2 * iqr && p <= q3 + 2 * iqr);
  const filteredMean = filtered.reduce((a, b) => a + b, 0) / filtered.length;
  return {
    count:     prices.length,
    usedCount: filtered.length,
    p25:       Math.round(percentile(filtered, 25)),
    median:    Math.round(percentile(filtered, 50)),
    p75:       Math.round(percentile(filtered, 75)),
    mean:      Math.round(filteredMean),
    stddev:    Math.round(Math.sqrt(variance)),
    min:       sorted[0],
    max:       sorted[sorted.length - 1],
  };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ── Extract prices from a loaded AutoTrader page ──────────────────────────────
async function extractPrices(page) {
  return page.evaluate(() => {
    const seen   = new Set();
    const prices = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const text = node.nodeValue || '';
      const m    = text.match(/^£([\d,]+)$/);
      if (m) {
        const val = parseInt(m[1].replace(/,/g, ''), 10);
        if (val >= 1500 && val <= 200000) {
          const pathKey = val + '|' + (node.parentElement?.className?.slice(0, 30) || '');
          if (!seen.has(pathKey)) {
            seen.add(pathKey);
            prices.push(val);
          }
        }
      }
    }
    return prices;
  });
}

// ── Dismiss cookie banner ─────────────────────────────────────────────────────
async function dismissCookies(page) {
  await page.evaluate(() => {
    const btns  = [...document.querySelectorAll('button, a')];
    const accept = btns.find(b => {
      const t = (b.innerText || b.textContent || '').toLowerCase();
      return t.includes('accept') || t.includes('agree') || t.includes('consent');
    });
    if (accept) accept.click();
  });
  await sleep(800);
}

// ── Scrape a single task ──────────────────────────────────────────────────────
async function scrapeOne(browser, task) {
  const page = await browser.newPage();
  try {
    await page.setUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    );
    await page.setViewport({ width: 1440, height: 900 });
    await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-GB,en;q=0.9' });

    await page.goto(task.url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await sleep(1500);
    await dismissCookies(page);
    await page.waitForSelector('article, [data-testid], .search-page__result', { timeout: 8000 }).catch(() => {});
    await sleep(1000);

    const prices = await extractPrices(page);
    const stats  = computeStats(prices);

    const statusMsg = stats
      ? `→ median £${stats.median.toLocaleString()} (${prices.length} prices)`
      : `→ no data (${prices.length} prices found)`;
    console.log(`  ${task.anchorKey.padEnd(35)} ${statusMsg}`);

    await page.close();
    return { prices, stats };
  } catch (err) {
    await page.close().catch(() => {});
    console.warn(`  ⚠ Failed ${task.anchorKey}: ${err.message}`);
    return { prices: [], stats: null, error: err.message };
  }
}

// ── Launch a fresh Puppeteer browser ─────────────────────────────────────────
function launchBrowser() {
  const executablePath = process.platform === 'darwin'
    ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : (process.env.CHROME_PATH || '/usr/bin/google-chrome-stable');

  return puppeteer.launch({
    headless: 'new',
    executablePath,
    protocolTimeout: 120000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--memory-pressure-off'],
  });
}

const BROWSER_RESTART_EVERY = 10;

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  // ── Read source files ──────────────────────────────────────────────────────
  const priceAnchorsContent = readFileSync(join(DATA_DIR, 'priceAnchors.ts'), 'utf8');
  const evDataContent       = readFileSync(join(DATA_DIR, 'evData.ts'),       'utf8');

  const iceEntries = extractKeysAndPrices(priceAnchorsContent).map(e => ({ ...e, sourceFile: 'priceAnchors' }));
  const evEntries  = extractKeysAndPrices(evDataContent).map(e => ({ ...e, sourceFile: 'evData' }));

  console.log(`\n📋 Found ${iceEntries.length} ICE/hybrid anchors, ${evEntries.length} EV anchors`);

  // ── Build scrape tasks — group by unique AT (make, model) ──────────────────
  // Multiple TS keys can map to the same AT query (e.g. 'vw golf' + 'volkswagen golf')
  const groupMap = new Map(); // 'Make|Model' → task

  const allEntries = [...iceEntries, ...evEntries];
  for (const entry of allEntries) {
    const params = toAutoTraderParams(entry.key);
    if (!params.model) {
      console.warn(`  ⚠ Skipping '${entry.key}' — no model resolved`);
      continue;
    }
    const groupKey = `${params.make}|${params.model}`;
    if (!groupMap.has(groupKey)) {
      // First time seeing this AT make+model — create a new task
      const isNewer = NEWER_MODEL_KEYS.has(entry.key);
      const isEV    = entry.sourceFile === 'evData';
      // displayName: title-case the anchor key for use as Redis key
      const displayName = entry.key.replace(/\b\w/g, c => c.toUpperCase());
      groupMap.set(groupKey, {
        anchorKey:      entry.key,
        displayName,
        allAnchorKeys:  [{ key: entry.key, sourceFile: entry.sourceFile, existingPrice: entry.price }],
        atMake:         params.make,
        atModel:        params.model,
        yearFrom:       isNewer ? 2022 : 2020,
        yearTo:         isNewer ? 2024 : 2022,
        isEV,
        url:            '',   // filled below
      });
    } else {
      // Additional TS key mapping to the same AT query — register it for bulk update
      const task = groupMap.get(groupKey);
      const alreadyAdded = task.allAnchorKeys.some(k => k.key === entry.key && k.sourceFile === entry.sourceFile);
      if (!alreadyAdded) {
        task.allAnchorKeys.push({ key: entry.key, sourceFile: entry.sourceFile, existingPrice: entry.price });
      }
    }
  }

  // Add cars from carGenerations.json not already in the map
  buildCarGenerationsTasks(groupMap);

  // Assign URLs
  for (const task of groupMap.values()) {
    task.url = buildScrapeUrl(task.atMake, task.atModel, task.yearFrom, task.yearTo, task.isEV);
  }

  const tasks = Array.from(groupMap.values());
  console.log(`\n🔍 AutoTrader Full-Catalogue Scraper — ${new Date().toLocaleDateString('en-GB')}`);
  console.log(`   Scraping ${tasks.length} unique make/model combinations`);
  console.log(`   Redis: ${redis ? 'enabled (35-day TTL)' : 'disabled (no env vars)'}\n`);

  // ── Scrape ─────────────────────────────────────────────────────────────────
  let browser = await launchBrowser();
  const results = [];

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];

    // Restart browser every N cars to avoid memory/timeout accumulation
    if (i > 0 && i % BROWSER_RESTART_EVERY === 0) {
      console.log('\n♻  Restarting browser...');
      await browser.close().catch(() => {});
      await sleep(1500);
      browser = await launchBrowser();
    }

    const { prices, stats, error } = await scrapeOne(browser, task);

    const entry = {
      anchorKey:     task.anchorKey,
      allAnchorKeys: task.allAnchorKeys,
      atMake:        task.atMake,
      atModel:       task.atModel,
      yearFrom:      task.yearFrom,
      yearTo:        task.yearTo,
      isEV:          task.isEV,
      scrapedMedian: stats?.median || null,
      priceCount:    prices.length,
      stats,
      url:           task.url,
      error:         error || null,
    };
    results.push(entry);

    // Write to Redis so Gemini gets fresh price context at generation time
    if (stats?.median) {
      const displayName = task.displayName || task.anchorKey;
      await writeToRedis(displayName, stats.median);
    }

    // Incremental save after every car (crash-safe)
    saveResults(results, tasks.length, 'partial');

    // Polite delay between requests
    await sleep(1500 + Math.random() * 1000);
  }

  await browser.close();
  saveResults(results, tasks.length, 'final');

  // Record last-run timestamp in Redis
  if (redis) {
    await redis.set('price-scrape:last-run', new Date().toISOString(), { ex: REDIS_TTL }).catch(() => {});
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  const withData  = results.filter(r => r.scrapedMedian);
  const withError = results.filter(r => r.error);
  const redisWrites = withData.length;
  console.log('\n── Summary ─────────────────────────────────────────────────────────');
  console.log(`  Cars with usable data: ${withData.length} / ${results.length}`);
  console.log(`  Errors / no results:   ${withError.length + (results.length - withData.length - withError.length)}`);
  if (redis) console.log(`  Redis writes:          ${redisWrites} prices cached (35-day TTL)`);
  console.log(`\n  Output: ${OUTPUT_FILE}`);
}

function saveResults(results, totalTasks, label) {
  const payload = {
    generated:        new Date().toISOString(),
    source:           'AutoTrader UK trade listings (dealer only)',
    mileageRange:     '20,000–60,000 miles',
    sellerType:       'trade',
    totalTasks,
    completedTasks:   results.length,
    status:           label,
    results,
  };
  writeFileSync(OUTPUT_FILE, JSON.stringify(payload, null, 2));
}

main().catch(e => {
  console.error('Fatal error:', e);
  process.exit(1);
});
