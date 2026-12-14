#!/usr/bin/env node
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const ROOT = process.cwd();
const FPS = 30;
const TOTAL_FRAMES = 13875;

const moduleCache = new Map();

function resolveFilePath(specifier, fromDir) {
  const base = path.resolve(fromDir, specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return null;
}

/**
 * Transpile and execute TypeScript modules purely in memory without writing
 * any compiled .js artifacts to the workspace.
 */
const EXTERNAL_STUBS = {
  react: {
    createContext: (val) => ({ Provider: () => null, _defaultValue: val }),
    useContext: (ctx) => ctx?._defaultValue,
    useMemo: (fn) => fn(),
    useId: () => 'stub-id',
    createElement: () => null,
  },
  remotion: {
    Easing: {
      in: (fn) => fn,
      out: (fn) => fn,
      inOut: (fn) => fn,
      cubic: (t) => t,
      quad: (t) => t,
      back: () => (t) => t,
      bezier: () => (t) => t,
      linear: (t) => t,
    },
    interpolate: (v, input, output) => {
      const [in0, in1] = input;
      const [out0, out1] = output;
      if (in1 === in0) return out0;
      const frac = Math.min(1, Math.max(0, (v - in0) / (in1 - in0)));
      return out0 + (out1 - out0) * frac;
    },
  },
};
EXTERNAL_STUBS.react.default = EXTERNAL_STUBS.react;

function loadTsModule(filePath) {
  const absPath = path.resolve(filePath);
  if (moduleCache.has(absPath)) {
    return moduleCache.get(absPath).exports;
  }

  if (absPath.endsWith('.json')) {
    const parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    moduleCache.set(absPath, { exports: parsed });
    return parsed;
  }

  const mod = { exports: {} };
  moduleCache.set(absPath, mod);

  const source = fs.readFileSync(absPath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    fileName: absPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
      resolveJsonModule: true,
    },
  });

  const dir = path.dirname(absPath);
  const localRequire = (specifier) => {
    if (specifier.startsWith('.') || path.isAbsolute(specifier)) {
      const target = resolveFilePath(specifier, dir);
      if (!target) {
        throw new Error(`Cannot resolve relative module "${specifier}" from ${absPath}`);
      }
      if (/\.(ts|tsx|mts|json)$/.test(target)) {
        return loadTsModule(target);
      }
      return require(target);
    }
    if (Object.prototype.hasOwnProperty.call(EXTERNAL_STUBS, specifier)) {
      return EXTERNAL_STUBS[specifier];
    }
    return createRequire(absPath)(specifier);
  };

  const wrapped = `(function (exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`;
  const script = new vm.Script(wrapped, { filename: absPath });
  const fn = script.runInThisContext();
  fn(mod.exports, localRequire, mod, absPath, dir);

  return mod.exports;
}

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing required file: ${relPath}`);
    return null;
  }
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

// ---------------------------------------------------------------------------
// 1. Validate timestamps & unchanged assets
// ---------------------------------------------------------------------------
const pubTimestamps = readJson('public/current/timestamps.json');
const srcTimestamps = readJson('src/timestamps.json');

if (pubTimestamps && srcTimestamps) {
  if (!Array.isArray(pubTimestamps) || pubTimestamps.length !== 1245) {
    fail(
      `public/current/timestamps.json must have 1245 words, found ${
        Array.isArray(pubTimestamps) ? pubTimestamps.length : typeof pubTimestamps
      }`
    );
  }
  if (JSON.stringify(pubTimestamps) !== JSON.stringify(srcTimestamps)) {
    fail('public/current/timestamps.json does not match src/timestamps.json');
  }
  if (Array.isArray(pubTimestamps) && pubTimestamps.length > 0) {
    const first = pubTimestamps[0];
    const last = pubTimestamps[pubTimestamps.length - 1];
    if (Math.abs(first.start - 0) > 1e-6) {
      fail(`timestamps.json first word start expected 0.00s, found ${first.start}s`);
    }
    if (Math.abs(last.end - 461.28) > 0.05) {
      fail(`timestamps.json last word end expected ~461.28s, found ${last.end}s`);
    }
    for (let i = 0; i < pubTimestamps.length; i++) {
      const w = pubTimestamps[i];
      if (typeof w.word !== 'string' || typeof w.start !== 'number' || typeof w.end !== 'number') {
        fail(`Invalid timestamp entry at index ${i}`);
        break;
      }
      if (w.end < w.start) {
        fail(`Timestamp entry ${i} ("${w.word}") has end < start (${w.end} < ${w.start})`);
      }
    }
  }
}

for (const reqFile of ['public/current/audio.mp3', 'script.txt']) {
  const full = path.join(ROOT, reqFile);
  if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
    fail(`Missing or empty required asset: ${reqFile}`);
  }
}

// ---------------------------------------------------------------------------
// 2. Validate preserved config, entrypoints, and CI
// ---------------------------------------------------------------------------
const pkg = readJson('package.json');
if (pkg) {
  const expectedRender = 'remotion render src/index.ts MainExplainer out/video.mp4';
  if (pkg.scripts?.render !== expectedRender) {
    fail(`package.json scripts.render must be "${expectedRender}", found "${pkg.scripts?.render}"`);
  }
}

const ciPath = path.join(ROOT, '.github/workflows/render-video.yml');
if (!fs.existsSync(ciPath)) {
  fail('Missing .github/workflows/render-video.yml');
} else {
  const ciText = fs.readFileSync(ciPath, 'utf8');
  if (!ciText.includes('npm run render') || !ciText.includes('out/video.mp4')) {
    fail('.github/workflows/render-video.yml must invoke `npm run render` and upload `out/video.mp4`');
  }
}

const themePath = path.join(ROOT, 'src/engine/theme.ts');
if (!fs.existsSync(themePath)) {
  fail('Missing src/engine/theme.ts');
} else {
  const themeText = fs.readFileSync(themePath, 'utf8');
  const requiredDesignKeys = [
    'VisualDesignConfig',
    'backgroundColor',
    'surfaceColor',
    'textColor',
    'mutedColor',
    'primaryIconColor',
    'secondaryAccentColor',
    'positiveChartColor',
    'negativeChartColor',
    'defaultAnimationSpeed',
    'motionIntensity',
    'iconStrokeWidth',
    'cameraIntensity',
    'fontFamily',
  ];
  for (const key of requiredDesignKeys) {
    if (!themeText.includes(key)) {
      fail(`src/engine/theme.ts missing VisualDesignConfig field/symbol "${key}"`);
    }
  }
}

const rootPath = path.join(ROOT, 'src/Root.tsx');
if (!fs.existsSync(rootPath)) {
  fail('Missing src/Root.tsx');
} else {
  const rootText = fs.readFileSync(rootPath, 'utf8');
  for (const required of ['id="MainExplainer"', 'TOTAL_FRAMES = 13875', 'FPS = 30', 'WIDTH = 1920', 'HEIGHT = 1080', 'calculateMetadata']) {
    if (!rootText.includes(required)) {
      fail(`src/Root.tsx missing preserved configuration "${required}"`);
    }
  }
}

// ---------------------------------------------------------------------------
// 3. Load src/engine/timeline.ts & src/motionSpec.ts in memory
// ---------------------------------------------------------------------------
const timelineMod = loadTsModule(path.join(ROOT, 'src/engine/timeline.ts'));
const motionSpecMod = loadTsModule(path.join(ROOT, 'src/motionSpec.ts'));
const MAIN_MOTION_SPEC = motionSpecMod.MAIN_MOTION_SPEC;
const timestamps = pubTimestamps || [];

if (!MAIN_MOTION_SPEC || !Array.isArray(MAIN_MOTION_SPEC.scenes)) {
  fail('MAIN_MOTION_SPEC.scenes is missing or not an array');
}

// Check Two-Color Law & Dekko font in MAIN_MOTION_SPEC
if (MAIN_MOTION_SPEC?.preset && MAIN_MOTION_SPEC.preset !== 'cream-teal') {
  fail(`MAIN_MOTION_SPEC.preset must be 'cream-teal', found '${MAIN_MOTION_SPEC.preset}'`);
}
if (MAIN_MOTION_SPEC?.design) {
  const allowedDesignColors = {
    backgroundColor: '#F2EBD5',
    textColor: '#067373',
    primaryIconColor: '#067373',
    secondaryAccentColor: '#067373',
    positiveChartColor: '#067373',
    negativeChartColor: '#067373',
  };
  for (const [k, v] of Object.entries(allowedDesignColors)) {
    if (MAIN_MOTION_SPEC.design[k] && String(MAIN_MOTION_SPEC.design[k]).toUpperCase() !== v) {
      fail(`MAIN_MOTION_SPEC.design.${k} violates Two-Color Law: expected ${v}, found ${MAIN_MOTION_SPEC.design[k]}`);
    }
  }
}

// ---------------------------------------------------------------------------
// 4. Resolve scenes & verify contiguous [0, 3105) coverage
// ---------------------------------------------------------------------------
const scenes = MAIN_MOTION_SPEC?.scenes ?? [];
const resolvedScenes = [];

for (let i = 0; i < scenes.length; i++) {
  const scene = scenes[i];
  let startFrame = scene.startFrame;
  if (startFrame === undefined && scene.at) {
    startFrame = timelineMod.resolveTriggerToMasterFrame(scene.at, {
      fps: FPS,
      timestamps,
      sceneStartSec: 0,
      sceneEndSec: TOTAL_FRAMES / FPS,
      shotStartSec: 0,
      shotEndSec: TOTAL_FRAMES / FPS,
    });
  }
  if (startFrame === undefined) {
    fail(`Scene "${scene.id}" is missing both startFrame and at`);
    startFrame = 0;
  }
  resolvedScenes.push({ scene, startFrame });
}

for (let i = 0; i < resolvedScenes.length; i++) {
  const { scene, startFrame } = resolvedScenes[i];
  const nextStart =
    i < resolvedScenes.length - 1 ? resolvedScenes[i + 1].startFrame : TOTAL_FRAMES;
  const durationInFrames = scene.durationInFrames ?? Math.max(1, nextStart - startFrame);
  const endFrame = startFrame + durationInFrames;

  if (durationInFrames <= 0) {
    fail(`Scene "${scene.id}" has non-positive durationInFrames=${durationInFrames}`);
  }
  if (i === 0 && startFrame !== 0) {
    fail(`First scene "${scene.id}" must start at frame 0, found ${startFrame}`);
  }
  if (i < resolvedScenes.length - 1) {
    const nextScene = resolvedScenes[i + 1];
    if (endFrame < nextScene.startFrame) {
      fail(
        `Gap between scene "${scene.id}" (ends ${endFrame}) and "${nextScene.scene.id}" (starts ${nextScene.startFrame})`
      );
    } else if (endFrame > nextScene.startFrame) {
      fail(
        `Overlap between scene "${scene.id}" (ends ${endFrame}) and "${nextScene.scene.id}" (starts ${nextScene.startFrame})`
      );
    }
  } else {
    if (endFrame !== TOTAL_FRAMES) {
      fail(`Last scene "${scene.id}" must end at frame ${TOTAL_FRAMES}, found ${endFrame}`);
    }
  }

  resolvedScenes[i].durationInFrames = durationInFrames;
  resolvedScenes[i].endFrame = endFrame;
  resolvedScenes[i].sceneStartSec = startFrame / FPS;
  resolvedScenes[i].sceneEndSec = endFrame / FPS;
}

// ---------------------------------------------------------------------------
// Helper: resolve shots identically to SceneRenderer.tsx
// ---------------------------------------------------------------------------
function resolveShotsForScene(scene, sceneStartSec, sceneEndSec) {
  const shots = scene.shots ?? [];
  if (shots.length === 0) return [];
  const sceneDurFrames = Math.max(1, Math.round((sceneEndSec - sceneStartSec) * FPS));
  const baseCtx = {
    fps: FPS,
    timestamps,
    sceneStartSec,
    sceneEndSec,
    shotStartSec: sceneStartSec,
    shotEndSec: sceneEndSec,
  };

  const starts = shots.map((shot, idx) => {
    if (idx === 0 && !shot.at) return 0;
    if (!shot.at) {
      return Math.round((idx / shots.length) * sceneDurFrames);
    }
    const masterF = timelineMod.resolveTriggerToMasterFrame(shot.at, baseCtx);
    return Math.max(0, Math.min(sceneDurFrames - 2, masterF - Math.round(sceneStartSec * FPS)));
  });

  for (let i = 1; i < starts.length; i++) {
    if (starts[i] <= starts[i - 1]) {
      fail(
        `Scene "${scene.id}" shot "${shots[i].id}" start (${starts[i]}) is not strictly after previous shot (${starts[i - 1]})`
      );
      starts[i] = Math.min(sceneDurFrames - 1, starts[i - 1] + 2);
    }
  }

  return shots.map((shot, idx) => {
    const startFrame = starts[idx];
    const endFrame = idx < shots.length - 1 ? starts[idx + 1] : sceneDurFrames;
    return {
      shot,
      startFrame,
      endFrame,
      shotStartSec: sceneStartSec + startFrame / FPS,
      shotEndSec: sceneStartSec + endFrame / FPS,
    };
  });
}

// ---------------------------------------------------------------------------
// 5. Trigger validation & Serial-number check
// ---------------------------------------------------------------------------
function validateWordOrPhraseTrigger(trigger, label, ctx) {
  if (!trigger || typeof trigger !== 'object') return;
  if (trigger.type !== 'word' && trigger.type !== 'phrase') return;

  const scope = trigger.scope ?? 'scene';
  let minSec = ctx.sceneStartSec;
  let maxSec = ctx.sceneEndSec;
  if (scope === 'shot') {
    minSec = ctx.shotStartSec;
    maxSec = ctx.shotEndSec;
  } else if (scope === 'global') {
    minSec = 0;
    maxSec = Infinity;
  } else if (scope !== 'scene') {
    fail(`${label}: invalid trigger scope "${scope}"`);
  }

  const matched = timelineMod.findWordOrPhraseMatch(timestamps, trigger.value, {
    occurrence: trigger.occurrence ?? 1,
    edge: trigger.edge ?? 'start',
    minSec,
    maxSec,
  });

  if (matched === null) {
    fail(
      `${label}: trigger { type: "${trigger.type}", value: "${trigger.value}", occurrence: ${
        trigger.occurrence ?? 1
      }, scope: "${scope}" } failed to match in [${minSec.toFixed(2)}s, ${
        maxSec === Infinity ? 'Infinity' : maxSec.toFixed(2) + 's'
      }]`
    );
    return;
  }

  // Cross-check resolveTriggerToSeconds matches (does not fall back)
  const resolvedSec = timelineMod.resolveTriggerToSeconds(trigger, ctx, -9999);
  if (resolvedSec < 0) {
    fail(`${label}: resolveTriggerToSeconds fell back unexpectedly for "${trigger.value}"`);
  }
}

function isBannedSerialPrefix(text, isTitleOrTopic) {
  const s = String(text ?? '');
  // Zero-padded serial numbers like "01 CLARITY", "02. Foo", "03: Bar" are always banned
  if (/^\s*0\d+[\s.):-]/.test(s)) {
    return true;
  }
  // Explicit numbered list markers like "1. Title", "2) Title", "3 - Title", "4: Title"
  if (/^\s*\d+(?:[.)]|\s+-|\s*:)\s+\S/.test(s)) {
    return true;
  }
  if (isTitleOrTopic) {
    if (/^\s*0?\d+[\s.):-]/.test(s)) {
      // Allow legitimate non-serial numerical formats if ever placed in a title/label:
      // - clock times: "2:00 AM", "4:00 AM"
      // - hyphenated compound terms: "1-Year Cumulative Volume", "30-DAY CHALLENGE"
      // - math expressions: "1 > 0"
      if (
        /^\s*\d{1,2}:\d{2}\b/.test(s) ||
        /^\s*\d+-[A-Za-z]/.test(s) ||
        /^\s*\d+\s*[><=+\-*/]\s*\d+/.test(s)
      ) {
        return false;
      }
      return true;
    }
  }
  return false;
}

function checkElementTriggersAndTitles(el, prefix, ctx) {
  if (el.enter?.at) {
    validateWordOrPhraseTrigger(el.enter.at, `${prefix} > enter.at`, ctx);
  }
  if (el.exit?.at) {
    validateWordOrPhraseTrigger(el.exit.at, `${prefix} > exit.at`, ctx);
  }
  if (el.animateAt) {
    validateWordOrPhraseTrigger(el.animateAt, `${prefix} > animateAt`, ctx);
  }
  if (el.endAt) {
    validateWordOrPhraseTrigger(el.endAt, `${prefix} > endAt`, ctx);
  }
  if (el.morphAt) {
    validateWordOrPhraseTrigger(el.morphAt, `${prefix} > morphAt`, ctx);
  }
  if (Array.isArray(el.emphasis)) {
    el.emphasis.forEach((emp, idx) => {
      validateWordOrPhraseTrigger(emp.at, `${prefix} > emphasis[${idx}].at`, ctx);
    });
  }
  if (Array.isArray(el.keyframes)) {
    el.keyframes.forEach((kf, idx) => {
      if (kf.at && typeof kf.at === 'object') {
        validateWordOrPhraseTrigger(kf.at, `${prefix} > keyframes[${idx}].at`, ctx);
      }
    });
  }
  if (el.underline && typeof el.underline === 'object' && el.underline.at) {
    validateWordOrPhraseTrigger(el.underline.at, `${prefix} > underline.at`, ctx);
  }
  if (el.strikethrough && typeof el.strikethrough === 'object' && el.strikethrough.at) {
    validateWordOrPhraseTrigger(el.strikethrough.at, `${prefix} > strikethrough.at`, ctx);
  }
  if (Array.isArray(el.nodeTriggers)) {
    el.nodeTriggers.forEach((nt, idx) => {
      validateWordOrPhraseTrigger(nt, `${prefix} > nodeTriggers[${idx}]`, ctx);
    });
  }

  // Serial-number checks
  if (el.type === 'text') {
    const isTitleRole = ['display', 'headline', 'title', 'subtitle'].includes(el.role ?? '');
    if (isBannedSerialPrefix(el.text, isTitleRole)) {
      fail(`${prefix}: banned serial-number prefix in text "${el.text}"`);
    }
  }
  if ((el.type === 'lineChart' || el.type === 'barChart') && el.title) {
    if (isBannedSerialPrefix(el.title, true)) {
      fail(`${prefix}: banned serial-number prefix in chart title "${el.title}"`);
    }
  }
  if (el.type === 'counter' && el.label) {
    if (isBannedSerialPrefix(el.label, true)) {
      fail(`${prefix}: banned serial-number prefix in counter label "${el.label}"`);
    }
  }
  if (el.type === 'diagram') {
    for (const node of el.nodes ?? []) {
      if (node.label && isBannedSerialPrefix(node.label, true)) {
        fail(`${prefix}: banned serial-number prefix in diagram node label "${node.label}"`);
      }
    }
    for (const edge of el.edges ?? []) {
      if (edge.label && isBannedSerialPrefix(edge.label, true)) {
        fail(`${prefix}: banned serial-number prefix in diagram edge label "${edge.label}"`);
      }
    }
  }

  if (el.type === 'group' && Array.isArray(el.children)) {
    for (const child of el.children) {
      checkElementTriggersAndTitles(child, `${prefix} > ${child.id}`, ctx);
    }
  }

  // Two-Color Law & Negative-Prompt Element Checks
  for (const colorKey of ['color', 'secondaryColor', 'haloColor', 'highlightColor']) {
    const val = el[colorKey];
    if (typeof val === 'string' && val.startsWith('#')) {
      const upper = val.toUpperCase();
      if (upper !== '#F2EBD5' && upper !== '#067373') {
        fail(`${prefix}.${colorKey}: forbidden color "${val}" (Two-Color Law allows only #F2EBD5 / #067373)`);
      }
    }
  }
  if (el.enter?.easing === 'linear' || el.exit?.easing === 'linear') {
    fail(`${prefix}: linear easing is banned`);
  }
  if (el.enter?.duration !== undefined && el.enter.type !== 'none' && el.enter.duration < 0.6) {
    fail(`${prefix}: enter.duration=${el.enter.duration}s < 0.6s minimum`);
  }
  if (el.exit?.duration !== undefined && el.exit.type !== 'none' && el.exit.duration < 0.6) {
    fail(`${prefix}: exit.duration=${el.exit.duration}s < 0.6s minimum`);
  }
  if (el.type === 'arrow' && el.drawDuration !== undefined && el.drawDuration < 0.6) {
    fail(`${prefix}: arrow drawDuration=${el.drawDuration}s < 0.6s minimum`);
  }
}

// ---------------------------------------------------------------------------
// 6. Chart/diagram pacing & continuous motion coverage analysis
// ---------------------------------------------------------------------------
function mergeIntervals(intervals, minBound, maxBound) {
  const clamped = intervals
    .map(([a, b]) => [Math.max(minBound, a), Math.min(maxBound, b)])
    .filter(([a, b]) => b > a + 1e-4)
    .sort((x, y) => x[0] - y[0]);

  if (clamped.length === 0) return [];
  const merged = [clamped[0]];
  for (let i = 1; i < clamped.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = clamped[i];
    if (curr[0] <= prev[1] + 0.05) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr);
    }
  }
  return merged;
}

function findGaps(merged, minBound, maxBound) {
  const gaps = [];
  let cursor = minBound;
  for (const [a, b] of merged) {
    if (a > cursor) {
      gaps.push({ start: cursor, end: a, duration: a - cursor });
    }
    cursor = Math.max(cursor, b);
  }
  if (cursor < maxBound) {
    gaps.push({ start: cursor, end: maxBound, duration: maxBound - cursor });
  }
  return gaps;
}

function collectMotionIntervals(el, ctx, beatLabel, outIntervals) {
  const enterDelay = el.enter?.delay ?? 0;
  const enterStartSec =
    timelineMod.resolveTriggerToSeconds(el.enter?.at, ctx, ctx.shotStartSec) + enterDelay;
  const enterDurSec = el.enter?.type === 'none' ? 0 : el.enter?.duration ?? 0.55;
  const enterEndSec = enterStartSec + enterDurSec;

  const exitEndSec = el.exit && el.exit.type !== 'none'
    ? timelineMod.resolveTriggerToSeconds(el.exit.at, ctx, ctx.shotEndSec)
    : ctx.shotEndSec;
  const exitDurSec = el.exit && el.exit.type !== 'none' ? el.exit.duration ?? 0.4 : 0;
  const exitStartSec = exitEndSec - exitDurSec;

  if (enterDurSec > 0) {
    outIntervals.push([enterStartSec, enterEndSec]);
  }
  if (exitDurSec > 0) {
    outIntervals.push([exitStartSec, exitEndSec]);
  }

  if (el.idle && el.idle.type !== 'none') {
    outIntervals.push([enterStartSec, exitEndSec]);
  }

  if (Array.isArray(el.emphasis)) {
    for (const emp of el.emphasis) {
      const s = timelineMod.resolveTriggerToSeconds(emp.at, ctx, ctx.shotStartSec);
      outIntervals.push([s, s + (emp.duration ?? 0.5)]);
    }
  }

  if (Array.isArray(el.keyframes) && el.keyframes.length > 0) {
    const kTimes = el.keyframes.map((k) =>
      typeof k.at === 'number'
        ? enterStartSec + k.at
        : timelineMod.resolveTriggerToSeconds(k.at, ctx, ctx.shotStartSec)
    );
    const minK = Math.min(...kTimes);
    const maxK = Math.max(...kTimes);
    if (maxK > minK) {
      outIntervals.push([minK, maxK]);
    }
  }

  if (el.morphAt) {
    const m = timelineMod.resolveTriggerToSeconds(el.morphAt, ctx, ctx.shotStartSec);
    outIntervals.push([m, m + 0.6]);
  }

  if (el.underline && typeof el.underline === 'object' && el.underline.at) {
    const uStart = timelineMod.resolveTriggerToSeconds(el.underline.at, ctx, enterStartSec);
    outIntervals.push([uStart, uStart + (el.underline.duration ?? 0.45)]);
  }

  if (el.strikethrough && typeof el.strikethrough === 'object' && el.strikethrough.at) {
    const sStart = timelineMod.resolveTriggerToSeconds(el.strikethrough.at, ctx, enterStartSec);
    outIntervals.push([sStart, sStart + (el.strikethrough.duration ?? 0.35)]);
  }

  if (el.type === 'text' && el.syncToVoice) {
    const minSec =
      (el.enter?.at
        ? timelineMod.resolveTriggerToSeconds(el.enter.at, ctx, ctx.shotStartSec)
        : ctx.shotStartSec) - 0.05;
    const words = String(el.text ?? '').split(/\s+/).filter(Boolean);
    if (typeof timelineMod.matchWordsSequentially === 'function') {
      const matched = timelineMod.matchWordsSequentially(
        timestamps,
        words,
        minSec,
        ctx.shotEndSec
      );
      const valid = matched.filter((v) => typeof v === 'number');
      if (valid.length > 0) {
        outIntervals.push([Math.min(...valid), Math.max(...valid) + 0.35]);
      }
    }
  }

  if (el.type === 'lineChart' || el.type === 'barChart') {
    const animStart = timelineMod.resolveTriggerToSeconds(
      el.animateAt ?? el.enter?.at,
      ctx,
      ctx.shotStartSec
    );
    const beatDur = ctx.shotEndSec - ctx.shotStartSec;
    const defaultDraw = el.type === 'barChart' ? 0.55 : 1.5;

    if (!el.endAt) {
      const dur = el.drawDuration ?? defaultDraw;
      if (dur < 2.0) {
        fail(
          `${beatLabel} > ${el.id}: ${el.type} has drawDuration=${dur}s < 2.0s without endAt spanning its beat`
        );
      }
      outIntervals.push([animStart, animStart + dur]);
    } else {
      const animEnd = timelineMod.resolveTriggerToSeconds(el.endAt, ctx, ctx.shotEndSec);
      if (animEnd <= animStart) {
        fail(
          `${beatLabel} > ${el.id}: ${el.type} endAt (${animEnd.toFixed(
            2
          )}s) must be after animateAt (${animStart.toFixed(2)}s)`
        );
      }
      if (beatDur >= 2.0 && animEnd - animStart < 2.0) {
        fail(
          `${beatLabel} > ${el.id}: ${el.type} paced duration ${(animEnd - animStart).toFixed(
            2
          )}s is < 2.0s`
        );
      }
      if (ctx.shotEndSec - animEnd > 1.5) {
        fail(
          `${beatLabel} > ${el.id}: ${el.type} endAt (${animEnd.toFixed(
            2
          )}s) ends ${(ctx.shotEndSec - animEnd).toFixed(2)}s before beat end (${ctx.shotEndSec.toFixed(
            2
          )}s)`
        );
      }
      outIntervals.push([animStart, animEnd]);
    }
  }

  if (el.type === 'counter') {
    const animStart = timelineMod.resolveTriggerToSeconds(
      el.animateAt ?? el.enter?.at,
      ctx,
      ctx.shotStartSec
    );
    const animEnd = el.endAt
      ? timelineMod.resolveTriggerToSeconds(el.endAt, ctx, ctx.shotEndSec)
      : animStart + (el.countDuration ?? 1.4);
    outIntervals.push([animStart, animEnd]);
  }

  if (el.type === 'arrow') {
    const animStart = timelineMod.resolveTriggerToSeconds(
      el.animateAt ?? el.enter?.at,
      ctx,
      ctx.shotStartSec
    );
    outIntervals.push([animStart, animStart + (el.drawDuration ?? 0.6)]);
  }

  if (el.type === 'diagram') {
    const animStart = timelineMod.resolveTriggerToSeconds(
      el.animateAt ?? el.enter?.at,
      ctx,
      ctx.shotStartSec
    );
    const beatDur = ctx.shotEndSec - ctx.shotStartSec;
    if (el.drawDuration !== undefined && el.drawDuration < 2.0 && !el.endAt) {
      fail(
        `${beatLabel} > ${el.id}: diagram has drawDuration=${el.drawDuration}s < 2.0s without endAt`
      );
    }
    if (el.endAt) {
      const animEnd = timelineMod.resolveTriggerToSeconds(el.endAt, ctx, ctx.shotEndSec);
      if (ctx.shotEndSec - animEnd > 1.5) {
        fail(
          `${beatLabel} > ${el.id}: diagram endAt (${animEnd.toFixed(
            2
          )}s) leaves ${(ctx.shotEndSec - animEnd).toFixed(2)}s wait gap`
        );
      }
      outIntervals.push([animStart, animEnd]);
    } else if (Array.isArray(el.nodeTriggers) && el.nodeTriggers.length > 0) {
      const times = el.nodeTriggers.map((t) =>
        timelineMod.resolveTriggerToSeconds(t, ctx, animStart)
      );
      outIntervals.push([Math.min(...times), Math.max(...times) + 0.5]);
    } else {
      const estDur = (el.nodes?.length ?? 1) * (el.stagger ?? 0.25) + 0.6;
      if (beatDur >= 3.5 && estDur < 2.0) {
        fail(
          `${beatLabel} > ${el.id}: diagram spans only ${estDur.toFixed(
            2
          )}s of a ${beatDur.toFixed(2)}s beat without endAt`
        );
      }
      outIntervals.push([animStart, animStart + estDur]);
    }
  }

  if (el.type === 'group' && Array.isArray(el.children)) {
    for (const child of el.children) {
      collectMotionIntervals(child, ctx, beatLabel, outIntervals);
    }
  }
}

for (const rs of resolvedScenes) {
  const { scene, sceneStartSec, sceneEndSec } = rs;
  const sceneCtx = {
    fps: FPS,
    timestamps,
    sceneStartSec,
    sceneEndSec,
    shotStartSec: sceneStartSec,
    shotEndSec: sceneEndSec,
  };

  if (scene.at) {
    validateWordOrPhraseTrigger(scene.at, `scene "${scene.id}" > at`, {
      ...sceneCtx,
      sceneStartSec: 0,
      sceneEndSec: TOTAL_FRAMES / FPS,
    });
  }

  if (scene.camera?.type && /^pan/.test(scene.camera.type)) {
    fail(`scene "${scene.id}": banned pan camera move "${scene.camera.type}"`);
  }
  if (scene.transitionIn?.type && /^(slide|wipe|cut)/.test(scene.transitionIn.type)) {
    fail(`scene "${scene.id}": banned slide/wipe/cut transition "${scene.transitionIn.type}"`);
  }
  if (scene.background?.type && scene.background.type !== 'solid') {
    fail(`scene "${scene.id}": background.type must be 'solid' (no gradients/variants)`);
  }
  if (scene.background?.vignette && scene.background.vignette > 0) {
    fail(`scene "${scene.id}": background.vignette is forbidden`);
  }
  if (scene.inverted) {
    const allSceneEls = [
      ...(scene.elements ?? []),
      ...(scene.shots ?? []).flatMap((s) => s.elements ?? []),
    ];
    if (allSceneEls.some((e) => e.type !== 'text')) {
      fail(`scene "${scene.id}": inverted scene must contain ONLY text elements`);
    }
  }

  if (scene.camera?.keyframes) {
    scene.camera.keyframes.forEach((kf, idx) => {
      if (kf.at && typeof kf.at === 'object') {
        validateWordOrPhraseTrigger(kf.at, `scene "${scene.id}" > camera.keyframes[${idx}].at`, sceneCtx);
      }
    });
  }

  for (const el of scene.elements ?? []) {
    checkElementTriggersAndTitles(el, `scene "${scene.id}" > ${el.id}`, sceneCtx);
  }

  const shots = resolveShotsForScene(scene, sceneStartSec, sceneEndSec);
  if (shots.length > 0) {
    for (const sh of shots) {
      const shotCtx = {
        fps: FPS,
        timestamps,
        sceneStartSec,
        sceneEndSec,
        shotStartSec: sh.shotStartSec,
        shotEndSec: sh.shotEndSec,
      };
      if (sh.shot.at) {
        validateWordOrPhraseTrigger(sh.shot.at, `scene "${scene.id}" > shot "${sh.shot.id}" > at`, sceneCtx);
      }
      if (sh.shot.camera?.type && /^pan/.test(sh.shot.camera.type)) {
        fail(`scene "${scene.id}" > shot "${sh.shot.id}": banned pan camera move "${sh.shot.camera.type}"`);
      }
      if (sh.shot.transitionIn?.type && /^(slide|wipe)/.test(sh.shot.transitionIn.type)) {
        fail(`scene "${scene.id}" > shot "${sh.shot.id}": banned transition "${sh.shot.transitionIn.type}"`);
      }
      if (sh.shot.inverted && (sh.shot.elements ?? []).some((e) => e.type !== 'text')) {
        fail(`scene "${scene.id}" > shot "${sh.shot.id}": inverted shot must contain ONLY text elements`);
      }
      if (sh.shot.camera?.keyframes) {
        const shotFrameOffset = Math.round(
          (shotCtx.shotStartSec - shotCtx.sceneStartSec) * FPS
        );
        const shotDurFrames = sh.endFrame - sh.startFrame;
        sh.shot.camera.keyframes.forEach((kf, idx) => {
          if (kf.at && typeof kf.at === 'object') {
            validateWordOrPhraseTrigger(
              kf.at,
              `scene "${scene.id}" > shot "${sh.shot.id}" > camera.keyframes[${idx}].at`,
              shotCtx
            );
            const resolvedShotFrame =
              timelineMod.resolveTriggerToSceneFrame(kf.at, shotCtx) - shotFrameOffset;
            if (resolvedShotFrame < 0 || resolvedShotFrame > shotDurFrames) {
              fail(
                `scene "${scene.id}" > shot "${sh.shot.id}" > camera.keyframes[${idx}].at resolved to frame ${resolvedShotFrame}, outside shot [0, ${shotDurFrames}]`
              );
            }
          }
        });
      }
      for (const el of sh.shot.elements ?? []) {
        checkElementTriggersAndTitles(
          el,
          `scene "${scene.id}" > shot "${sh.shot.id}" > ${el.id}`,
          shotCtx
        );
      }

      // Check continuous motion across this shot
      const intervals = [];
      const beatLabel = `scene "${scene.id}" > shot "${sh.shot.id}"`;
      for (const el of scene.elements ?? []) {
        collectMotionIntervals(el, shotCtx, beatLabel, intervals);
      }
      for (const el of sh.shot.elements ?? []) {
        collectMotionIntervals(el, shotCtx, beatLabel, intervals);
      }
      const merged = mergeIntervals(intervals, sh.shotStartSec, sh.shotEndSec);
      const gaps = findGaps(merged, sh.shotStartSec, sh.shotEndSec);
      for (const g of gaps) {
        if (g.duration > 1.5) {
          fail(
            `${beatLabel}: static/pan-only wait gap of ${g.duration.toFixed(
              2
            )}s [${g.start.toFixed(2)}s..${g.end.toFixed(2)}s] (> 1.5s limit)`
          );
        }
      }
    }
  } else {
    const intervals = [];
    const beatLabel = `scene "${scene.id}"`;
    for (const el of scene.elements ?? []) {
      collectMotionIntervals(el, sceneCtx, beatLabel, intervals);
    }
    const merged = mergeIntervals(intervals, sceneStartSec, sceneEndSec);
    const gaps = findGaps(merged, sceneStartSec, sceneEndSec);
    for (const g of gaps) {
      if (g.duration > 1.5) {
        fail(
          `${beatLabel}: static/pan-only wait gap of ${g.duration.toFixed(
            2
          )}s [${g.start.toFixed(2)}s..${g.end.toFixed(2)}s] (> 1.5s limit)`
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 7. LineChart Y-axis range & formatting regression checks
// ---------------------------------------------------------------------------
const lineChartMod = loadTsModule(
  path.join(ROOT, 'src/engine/components/AnimatedLineChart.tsx')
);

if (
  typeof lineChartMod.computeLineChartValueRange !== 'function' ||
  typeof lineChartMod.formatChartValue !== 'function'
) {
  fail(
    'AnimatedLineChart.tsx must export computeLineChartValueRange and formatChartValue'
  );
} else {
  const { computeLineChartValueRange, formatChartValue } = lineChartMod;

  if (formatChartValue(-15, '+', '%') !== '-15%') {
    fail(
      `formatChartValue(-15, '+', '%') expected '-15%', got '${formatChartValue(
        -15,
        '+',
        '%'
      )}'`
    );
  }
  if (formatChartValue(-32.6, '+', '%') !== '-33%') {
    fail(
      `formatChartValue(-32.6, '+', '%') expected '-33%', got '${formatChartValue(
        -32.6,
        '+',
        '%'
      )}'`
    );
  }
  if (formatChartValue(0, '+', '%') !== '0%') {
    fail(
      `formatChartValue(0, '+', '%') expected '0%', got '${formatChartValue(
        0,
        '+',
        '%'
      )}'`
    );
  }

  const compoundRange = computeLineChartValueRange([10, 28, 72, 175, 365], '%');
  const compoundMinLabel = formatChartValue(compoundRange.minVal, '+', '%');
  if (compoundRange.minVal < 0 || compoundMinLabel.includes('+-')) {
    fail(
      `[10, 28, 72, 175, 365] '%' regression failed: minVal=${compoundRange.minVal}, label='${compoundMinLabel}'`
    );
  }

  const motivationRange = computeLineChartValueRange([50, 92, 35, 12, 4], '%');
  if (motivationRange.minVal < 0 || motivationRange.maxVal > 100) {
    fail(
      `[50, 92, 35, 12, 4] '%' regression failed: minVal=${motivationRange.minVal}, maxVal=${motivationRange.maxVal}`
    );
  }

  function checkLineChartElement(el, prefix) {
    if (el.type === 'lineChart') {
      const values = (el.data ?? []).map((d) => d.value);
      const rawMin = values.length > 0 ? Math.min(...values) : 0;
      const rawMax = values.length > 0 ? Math.max(...values) : 100;
      const { minVal, maxVal } = computeLineChartValueRange(values, el.valueSuffix);

      if (rawMin >= 0 && minVal < 0) {
        fail(
          `${prefix}: lineChart with non-negative values [${rawMin}..${rawMax}] produced negative minVal=${minVal}`
        );
      }
      if (rawMin >= 0 && rawMax <= 100 && el.valueSuffix === '%' && maxVal > 100) {
        fail(
          `${prefix}: percentage lineChart [${rawMin}..${rawMax}]% exceeded 100% with maxVal=${maxVal}`
        );
      }

      const minLabel = formatChartValue(minVal, el.valuePrefix ?? '', el.valueSuffix ?? '');
      const maxLabel = formatChartValue(maxVal, el.valuePrefix ?? '', el.valueSuffix ?? '');
      if (minLabel.includes('+-') || maxLabel.includes('+-')) {
        fail(
          `${prefix}: lineChart formatted Y-axis label contains '+-' (min='${minLabel}', max='${maxLabel}')`
        );
      }
    }
    if (el.type === 'group' && Array.isArray(el.children)) {
      el.children.forEach((child) => checkLineChartElement(child, `${prefix} > ${child.id}`));
    }
  }

  for (const rs of resolvedScenes) {
    for (const el of rs.scene.elements ?? []) {
      checkLineChartElement(el, `scene "${rs.scene.id}" > ${el.id}`);
    }
    for (const sh of rs.scene.shots ?? []) {
      for (const el of sh.elements ?? []) {
        checkLineChartElement(el, `scene "${rs.scene.id}" > shot "${sh.id}" > ${el.id}`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Summary Output
// ---------------------------------------------------------------------------
console.log('=== Motion Spec Verification Summary ===');
console.log(`Timestamps: ${timestamps.length} words (0.00s -> ${timestamps.at(-1)?.end ?? '?'}s)`);
console.log(`Scenes: ${resolvedScenes.length} (0 -> ${resolvedScenes.at(-1)?.endFrame ?? '?'} frames)`);
for (const rs of resolvedScenes) {
  const shotCount = rs.scene.shots?.length ?? 0;
  console.log(
    `  - ${rs.scene.id}: frames [${rs.startFrame}, ${rs.endFrame}) | ${rs.sceneStartSec.toFixed(
      2
    )}s-${rs.sceneEndSec.toFixed(2)}s | shots=${shotCount}`
  );
}

if (warnings.length > 0) {
  console.log(`\nWarnings (${warnings.length}):`);
  for (const w of warnings) console.log(`  [WARN] ${w}`);
}

if (errors.length > 0) {
  console.error(`\nFAILED with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  [FAIL] ${e}`);
  process.exit(1);
}

console.log('\nPASS: All motion spec, trigger, pacing, asset, and continuity checks passed.');
