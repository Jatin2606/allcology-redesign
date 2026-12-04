const DATA_URL = "/brd-tool/DATA_SIMS_BRD.A_2026-2.csv";
const BASE_BRD = Object.freeze({ width: 77, height: 65, sideHeight: 53 });
const CRAB_ROLLS = Array.from({ length: 50 }, (_, index) => index);
const TERRAPIN_ROLLS = Array.from({ length: 31 }, (_, index) => index);
const TEMPLATE_VERTEX_COUNT = 224;
const CRAB_TEMPLATE = simplifyPolygon(buildCrabTemplate(), TEMPLATE_VERTEX_COUNT);
const TERRAPIN_TEMPLATE = simplifyPolygon(buildTerrapinTemplate(), TEMPLATE_VERTEX_COUNT);
const PRIORITY_OPTIONS = Object.freeze({
  0: { value: "protection", label: "Maximize terrapin protection" },
  1: { value: "balanced", label: "Maximize both" },
  2: { value: "catch", label: "Maximize blue crab size" }
});

let referenceProfiles = [];
let referenceStats = null;
let referencePopulation = null;
let activeProfiles = [];
let activePopulation = null;
let activePopulationSignature = "";
let recommendation = null;
let rankedVariants = [];
let variantCache = null;
let datasetReady = false;
let lastCrabMeasurement = "width";

function buildCrabTemplate() {
  const rightSide = [
    [0.10, 0.48],
    [0.30, 0.42],
    [0.48, 0.25],
    [0.50, 0.05],
    [0.45, -0.18],
    [0.30, -0.42],
    [0.10, -0.50]
  ];
  const leftSide = rightSide
    .map(([x, z]) => [-x, z])
    .reverse();
  const rightInverted = rightSide
    .map(([x, z]) => [x, -z])
    .reverse();
  return normalizeTemplate(chaikinSmooth([...leftSide, ...rightInverted], 4));
}

function buildTerrapinTemplate() {
  const rightSide = [
    [0.00, 1.00],
    [0.20, 0.95],
    [0.38, 0.80],
    [0.50, 0.55],
    [0.48, 0.28],
    [0.35, 0.08],
    [0.15, 0.00],
    [0.00, 0.00]
  ];
  const leftSide = rightSide
    .map(([x, z]) => [-x, z])
    .reverse();
  const vertices = [
    ...leftSide.slice(0, -1),
    ...rightSide.slice(0, -1)
  ];
  return normalizeTemplate(chaikinSmooth(vertices, 4), true);
}

function chaikinSmooth(points, iterations) {
  let smoothedPoints = points;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const nextPoints = [];
    smoothedPoints.forEach((point, index) => {
      const next = smoothedPoints[(index + 1) % smoothedPoints.length];
      nextPoints.push([
        0.75 * point[0] + 0.25 * next[0],
        0.75 * point[1] + 0.25 * next[1]
      ]);
      nextPoints.push([
        0.25 * point[0] + 0.75 * next[0],
        0.25 * point[1] + 0.75 * next[1]
      ]);
    });
    smoothedPoints = nextPoints;
  }
  return smoothedPoints;
}

function normalizeTemplate(points, centerZ = false) {
  const xValues = points.map(point => point[0]);
  const zValues = points.map(point => point[1]);
  const xSpan = Math.max(...xValues) - Math.min(...xValues);
  const zSpan = Math.max(...zValues) - Math.min(...zValues);
  return points.map(([x, z]) => [
    x / xSpan,
    z / zSpan - (centerZ ? 0.5 : 0)
  ]);
}

function simplifyPolygon(points, targetCount) {
  if (points.length <= targetCount) return points;
  return Array.from({ length: targetCount }, (_, index) => {
    const sourceIndex = Math.floor(index * points.length / targetCount);
    return points[sourceIndex];
  });
}

function terrapinTemplate(width, height) {
  return TERRAPIN_TEMPLATE.map(([x, z]) => [x * width, z * height]);
}

function parseCsvLine(line) {
  const values = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += character;
    }
  }
  values.push(value);
  return values;
}

function parseProfiles(csvText) {
  const lines = csvText.trim().split(/\r?\n/);
  const headers = parseCsvLine(lines.shift());
  return lines.map(line => {
    const values = parseCsvLine(line);
    const row = Object.fromEntries(headers.map((header, index) => [header, values[index]]));
    const species = row.Species;
    const sex = species === "Terrapin"
      ? row.ID.startsWith("m_") ? "m" : row.ID.startsWith("f_") ? "f" : "unknown"
      : "";
    return {
      id: row.ID,
      species,
      sex,
      cl: Number(row.CL),
      cw: Number(row.CW),
      height: Number(row.HT),
      weight: 1
    };
  }).filter(profile =>
    ["Crab", "Terrapin"].includes(profile.species) &&
    [profile.cl, profile.cw, profile.height].every(Number.isFinite)
  );
}

function collapseProfiles(profiles) {
  const grouped = new Map();
  profiles.forEach(profile => {
    const key = profile.species === "Crab"
      ? `Crab|${profile.cl.toFixed(5)}|${profile.cw.toFixed(5)}|${profile.height.toFixed(5)}`
      : `Terrapin|${profile.sex}|${profile.cw.toFixed(5)}|${profile.height.toFixed(5)}`;
    if (grouped.has(key)) {
      grouped.get(key).weight += profile.weight;
    } else {
      grouped.set(key, { ...profile, projections: new Map() });
    }
  });
  return [...grouped.values()];
}

function dimensionStats(profiles, selector) {
  let minimum = Infinity;
  let maximum = -Infinity;
  let weightedTotal = 0;
  let totalWeight = 0;
  profiles.forEach(profile => {
    const value = selector(profile);
    minimum = Math.min(minimum, value);
    maximum = Math.max(maximum, value);
    weightedTotal += value * profile.weight;
    totalWeight += profile.weight;
  });
  return { min: minimum, mean: weightedTotal / totalWeight, max: maximum };
}

function getReferenceStats(profiles) {
  const crabs = profiles.filter(profile => profile.species === "Crab");
  const maleTerrapins = profiles.filter(profile => profile.species === "Terrapin" && profile.sex === "m");
  const femaleTerrapins = profiles.filter(profile => profile.species === "Terrapin" && profile.sex === "f");
  return {
    crab: {
      length: dimensionStats(crabs, profile => profile.cl),
      width: dimensionStats(crabs, profile => profile.cw),
      height: dimensionStats(crabs, profile => profile.height)
    },
    maleTerrapin: {
      width: dimensionStats(maleTerrapins, profile => profile.cw),
      height: dimensionStats(maleTerrapins, profile => profile.height)
    },
    femaleTerrapin: {
      width: dimensionStats(femaleTerrapins, profile => profile.cw),
      height: dimensionStats(femaleTerrapins, profile => profile.height)
    }
  };
}

function populationFromStats(stats, crabMeasurement = "width") {
  const crabSize = crabMeasurement === "width" ? stats.crab.width : stats.crab.length;
  return Object.freeze({
    crabMeasurement,
    crabMeanSize: round(crabSize.mean),
    crabMaxSize: crabSize.max,
    crabMeanHeight: round(stats.crab.height.mean),
    crabMaxHeight: stats.crab.height.max,
    maleTerrapinMeanWidth: round(stats.maleTerrapin.width.mean),
    maleTerrapinMaxWidth: stats.maleTerrapin.width.max,
    maleTerrapinMeanHeight: round(stats.maleTerrapin.height.mean),
    maleTerrapinMaxHeight: stats.maleTerrapin.height.max,
    femaleTerrapinMeanWidth: round(stats.femaleTerrapin.width.mean),
    femaleTerrapinMaxWidth: stats.femaleTerrapin.width.max,
    femaleTerrapinMeanHeight: round(stats.femaleTerrapin.height.mean),
    femaleTerrapinMaxHeight: stats.femaleTerrapin.height.max
  });
}

async function loadReferenceData() {
  const response = await fetch(DATA_URL);
  if (!response.ok) throw new Error(`Could not load the revised dataset (HTTP ${response.status}).`);
  referenceProfiles = parseProfiles(await response.text());
  const crabCount = referenceProfiles.filter(profile => profile.species === "Crab").length;
  const maleCount = referenceProfiles.filter(profile => profile.species === "Terrapin" && profile.sex === "m").length;
  const femaleCount = referenceProfiles.filter(profile => profile.species === "Terrapin" && profile.sex === "f").length;
  if (crabCount !== 1089 || maleCount !== 376 || femaleCount !== 830) {
    throw new Error("The revised dataset does not contain the expected crab and adult terrapin records.");
  }
  referenceStats = getReferenceStats(referenceProfiles);
  referencePopulation = populationFromStats(referenceStats);
  activeProfiles = collapseProfiles(referenceProfiles);
  activePopulation = { ...referencePopulation, label: "" };
  activePopulationSignature = populationSignature(referencePopulation);
  datasetReady = true;
}

function scaleDimension(value, reference, targetMean, targetMax) {
  if (value >= reference.mean) {
    const position = (value - reference.mean) / Math.max(reference.max - reference.mean, 1e-9);
    return targetMean + position * (targetMax - targetMean);
  }
  const lowerSpreadRatio = (reference.mean - reference.min) / Math.max(reference.max - reference.mean, 1e-9);
  const targetMin = Math.max(1, targetMean - (targetMax - targetMean) * lowerSpreadRatio);
  const position = (value - reference.min) / Math.max(reference.mean - reference.min, 1e-9);
  return targetMin + position * (targetMean - targetMin);
}

function buildRegionalProfiles(population) {
  const scaled = referenceProfiles.map(profile => {
    if (profile.species === "Crab") {
      const sourceStats = population.crabMeasurement === "width" ? referenceStats.crab.width : referenceStats.crab.length;
      const sourceValue = population.crabMeasurement === "width" ? profile.cw : profile.cl;
      const scaledSize = scaleDimension(sourceValue, sourceStats, population.crabMeanSize, population.crabMaxSize);
      const scaleRatio = scaledSize / sourceValue;
      return {
        ...profile,
        cl: population.crabMeasurement === "length" ? scaledSize : profile.cl * scaleRatio,
        cw: population.crabMeasurement === "width" ? scaledSize : profile.cw * scaleRatio,
        height: scaleDimension(profile.height, referenceStats.crab.height, population.crabMeanHeight, population.crabMaxHeight)
      };
    }
    const stats = profile.sex === "m" ? referenceStats.maleTerrapin : referenceStats.femaleTerrapin;
    const prefix = profile.sex === "m" ? "maleTerrapin" : "femaleTerrapin";
    return {
      ...profile,
      cw: scaleDimension(profile.cw, stats.width, population[`${prefix}MeanWidth`], population[`${prefix}MaxWidth`]),
      height: scaleDimension(profile.height, stats.height, population[`${prefix}MeanHeight`], population[`${prefix}MaxHeight`])
    };
  });
  return collapseProfiles(scaled);
}

function openingHeightAtX(x, brd) {
  const halfWidth = brd.width / 2;
  if (x > halfWidth) return 0;
  const normalized = Math.min(1, Math.abs(x) / halfWidth);
  const archRise = brd.height - brd.sideHeight;
  return brd.sideHeight + archRise * Math.sqrt(Math.max(0, 1 - normalized * normalized));
}

function projectProfile(profile, degrees) {
  const angle = degrees * Math.PI / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const sourcePoints = profile.species === "Terrapin"
    ? terrapinTemplate(profile.cw, profile.height)
    : CRAB_TEMPLATE.map(([x, z]) => [x * profile.cl, z * profile.height]);
  const vertices = new Float64Array(sourcePoints.length * 2);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  sourcePoints.forEach(([x, z], index) => {
    const rotatedX = x * cosine - z * sine;
    const rotatedZ = x * sine + z * cosine;
    vertices[index * 2] = rotatedX;
    vertices[index * 2 + 1] = rotatedZ;
    minX = Math.min(minX, rotatedX);
    maxX = Math.max(maxX, rotatedX);
    minZ = Math.min(minZ, rotatedZ);
    maxZ = Math.max(maxZ, rotatedZ);
  });

  return {
    vertices,
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    height: maxZ - minZ
  };
}

function getProjection(profile, degrees) {
  if (!profile.projections.has(degrees)) {
    profile.projections.set(degrees, projectProfile(profile, degrees));
  }
  return profile.projections.get(degrees);
}

function searchCenters(minimum, maximum, count, useCosine) {
  if (count === 1 || Math.abs(maximum - minimum) < 1e-9) {
    return [(minimum + maximum) / 2];
  }
  const values = Array.from({ length: count }, (_, index) => {
    const position = useCosine
      ? (1 - Math.cos(Math.PI * index / (count - 1))) / 2
      : index / (count - 1);
    return minimum + position * (maximum - minimum);
  });
  if (minimum <= 0 && maximum >= 0) values.push(0);
  return [...new Set(values)].sort((a, b) => Math.abs(a) - Math.abs(b));
}

function projectionPassesCore(projection, brd, centerCount, useCosine) {
  const halfWidth = brd.width / 2;
  const minimumCenter = -halfWidth - projection.minX;
  const maximumCenter = halfWidth - projection.maxX;
  if (minimumCenter > maximumCenter) return false;

  for (const centerX of searchCenters(minimumCenter, maximumCenter, centerCount, useCosine)) {
    let lowerCenterZ = -Infinity;
    let upperCenterZ = Infinity;
    for (let index = 0; index < projection.vertices.length; index += 2) {
      const x = projection.vertices[index] + centerX;
      const z = projection.vertices[index + 1];
      if (Math.abs(x) > halfWidth + 1e-9) {
        lowerCenterZ = 1;
        upperCenterZ = 0;
        break;
      }
      const halfHeight = openingHeightAtX(Math.abs(x), brd) / 2;
      lowerCenterZ = Math.max(lowerCenterZ, -halfHeight - z);
      upperCenterZ = Math.min(upperCenterZ, halfHeight - z);
      if (lowerCenterZ > upperCenterZ + 1e-9) break;
    }
    if (lowerCenterZ <= upperCenterZ + 1e-9) return true;
  }
  return false;
}

function projectionPasses(projection, brd) {
  if (projection.width > brd.width || projection.height > brd.height) return false;
  if (projectionPassesCore(projection, brd, 8, false)) return true;
  return projectionPassesCore(projection, brd, 60, true);
}

function evaluateProfile(profile, brd, includeAllAngles = false) {
  const rolls = profile.species === "Terrapin" ? TERRAPIN_ROLLS : CRAB_ROLLS;
  const maxRollNatural = round(Math.atan(brd.height / brd.width) * 180 / Math.PI);
  const validAngles = rolls.filter(angle => angle <= maxRollNatural + 1e-7);
  let passingAngles = 0;
  for (const angle of validAngles) {
    if (projectionPasses(getProjection(profile, angle), brd)) {
      passingAngles += 1;
      if (!includeAllAngles) break;
    }
  }
  return { passes: passingAngles > 0, passingAngles, validAngles: validAngles.length };
}

function runModel(brd, includeAllAngles = false) {
  const totals = {
    crabs: 0,
    crabsPassing: 0,
    maxCrabWidthPassing: 0,
    maxCrabLengthPassing: 0,
    terrapins: 0,
    terrapinsBlocked: 0,
    maleTerrapins: 0,
    maleTerrapinsBlocked: 0,
    femaleTerrapins: 0,
    femaleTerrapinsBlocked: 0,
    blocked: 0,
    profiles: 0,
    passingAngles: 0,
    validAngles: 0
  };

  activeProfiles.forEach(profile => {
    const result = evaluateProfile(profile, brd, includeAllAngles);
    const weight = profile.weight;
    totals.profiles += weight;
    if (includeAllAngles) {
      totals.passingAngles += result.passingAngles * weight;
      totals.validAngles += result.validAngles * weight;
    }
    if (!result.passes) totals.blocked += weight;
    if (profile.species === "Crab") {
      totals.crabs += weight;
      if (result.passes) {
        totals.crabsPassing += weight;
        totals.maxCrabWidthPassing = Math.max(totals.maxCrabWidthPassing, profile.cw);
        totals.maxCrabLengthPassing = Math.max(totals.maxCrabLengthPassing, profile.cl);
      }
    } else {
      totals.terrapins += weight;
      if (!result.passes) totals.terrapinsBlocked += weight;
      if (profile.sex === "m") {
        totals.maleTerrapins += weight;
        if (!result.passes) totals.maleTerrapinsBlocked += weight;
      } else {
        totals.femaleTerrapins += weight;
        if (!result.passes) totals.femaleTerrapinsBlocked += weight;
      }
    }
  });

  return {
    ...totals,
    crabPassPercent: percent(totals.crabsPassing, totals.crabs),
    terrapinBlockPercent: percent(totals.terrapinsBlocked, totals.terrapins),
    maleTerrapinBlockPercent: percent(totals.maleTerrapinsBlocked, totals.maleTerrapins),
    femaleTerrapinBlockPercent: percent(totals.femaleTerrapinsBlocked, totals.femaleTerrapins),
    allBlockedPercent: percent(totals.blocked, totals.profiles),
    orientationPercent: includeAllAngles ? percent(totals.passingAngles, totals.validAngles) : NaN,
    rollLimit: round(Math.atan(brd.height / brd.width) * 180 / Math.PI)
  };
}

function percent(value, total) {
  return total ? value / total * 100 : 0;
}

function sensitivityVariants() {
  const widths = Array.from({ length: 7 }, (_, index) => BASE_BRD.width - 10 + index * 5);
  const heights = Array.from({ length: 7 }, (_, index) => BASE_BRD.height - 10 + index * 5);
  return widths.flatMap(width => heights.map(height => ({
    width,
    height,
    sideHeight: round(BASE_BRD.sideHeight * height / BASE_BRD.height)
  })));
}

function scoreVariant(metrics, priority) {
  if (priority === "protection") return metrics.terrapinBlockPercent * 1000 + metrics.crabPassPercent;
  if (priority === "catch") return metrics.maxCrabWidthPassing * 1000 + metrics.crabPassPercent;
  return Math.sqrt(metrics.crabPassPercent * metrics.terrapinBlockPercent);
}

function rankVariants(priority) {
  if (!variantCache) {
    variantCache = sensitivityVariants().map(brd => ({ brd, metrics: runModel(brd, false) }));
  }
  return variantCache
    .map(({ brd, metrics }) => ({ brd, metrics, score: scoreVariant(metrics, priority) }))
    .sort((a, b) => b.score - a.score || openingArea(a.brd) - openingArea(b.brd));
}

function openingArea(brd) {
  return brd.width * (brd.sideHeight + Math.PI * (brd.height - brd.sideHeight) / 4);
}

function round(value) {
  return Math.round(value * 10) / 10;
}

function formatPercent(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)}%` : "n.a.";
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatMillimeters(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} mm` : "n.a.";
}

function selectedPriority() {
  const sliderValue = document.querySelector("#brd-priority").value;
  return PRIORITY_OPTIONS[sliderValue] || PRIORITY_OPTIONS[1];
}

function updatePriorityControl() {
  const priority = selectedPriority();
  document.querySelector("#priority-value").textContent = priority.label;
  document.querySelector("#brd-priority").setAttribute("aria-valuetext", priority.label);
}

function syncNumericSlider(numberInput) {
  const slider = document.querySelector(`#${numberInput.id}-slider`);
  if (!slider) return;
  slider.min = numberInput.min;
  slider.max = numberInput.max;
  slider.step = numberInput.step || "1";
  const value = Number(numberInput.value);
  if (Number.isFinite(value)) slider.value = String(value);
}

function setupNumericSliders() {
  document.querySelectorAll('#brd-form input[type="number"]').forEach(numberInput => {
    const slider = document.createElement("input");
    const fieldLabel = document.querySelector(`label[for="${numberInput.id}"]`)?.textContent.trim() || "Measurement";
    slider.type = "range";
    slider.id = `${numberInput.id}-slider`;
    slider.className = "numeric-slider";
    slider.setAttribute("aria-label", `${fieldLabel} slider`);
    slider.setAttribute("aria-controls", numberInput.id);
    numberInput.closest(".unit-input").insertAdjacentElement("afterend", slider);
    syncNumericSlider(numberInput);

    slider.addEventListener("input", () => {
      const decimals = (numberInput.step.split(".")[1] || "").length;
      numberInput.value = Number(slider.value).toFixed(decimals);
      numberInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    numberInput.addEventListener("input", () => syncNumericSlider(numberInput));
  });
}

function readOpeningForm() {
  return {
    width: Number(document.querySelector("#brd-width").value),
    height: Number(document.querySelector("#brd-height").value),
    sideHeight: Number(document.querySelector("#brd-side-height").value)
  };
}

function selectedCrabMeasurement() {
  return document.querySelector('input[name="crabMeasurement"]:checked')?.value || "width";
}

function referencePopulationForMeasurement(measurement) {
  return populationFromStats(referenceStats, measurement);
}

function readPopulationForm() {
  return {
    label: document.querySelector("#population-label").value.trim(),
    crabMeasurement: selectedCrabMeasurement(),
    crabMeanSize: Number(document.querySelector("#crab-mean-size").value),
    crabMaxSize: Number(document.querySelector("#crab-max-size").value),
    crabMeanHeight: Number(document.querySelector("#crab-mean-height").value),
    crabMaxHeight: Number(document.querySelector("#crab-max-height").value),
    maleTerrapinMeanWidth: Number(document.querySelector("#male-terrapin-mean-width").value),
    maleTerrapinMaxWidth: Number(document.querySelector("#male-terrapin-max-width").value),
    maleTerrapinMeanHeight: Number(document.querySelector("#male-terrapin-mean-height").value),
    maleTerrapinMaxHeight: Number(document.querySelector("#male-terrapin-max-height").value),
    femaleTerrapinMeanWidth: Number(document.querySelector("#female-terrapin-mean-width").value),
    femaleTerrapinMaxWidth: Number(document.querySelector("#female-terrapin-max-width").value),
    femaleTerrapinMeanHeight: Number(document.querySelector("#female-terrapin-mean-height").value),
    femaleTerrapinMaxHeight: Number(document.querySelector("#female-terrapin-max-height").value)
  };
}

function validateOpening(brd) {
  if (![brd.width, brd.height, brd.sideHeight].every(Number.isFinite)) return "Enter a number for each opening dimension.";
  if (brd.width < 60 || brd.width > 100) return "Maximum width must be between 60 and 100 mm.";
  if (brd.height < 48 || brd.height > 90) return "Maximum height must be between 48 and 90 mm.";
  if (brd.sideHeight < 40 || brd.sideHeight > brd.height) return "Side height must be at least 40 mm and cannot exceed maximum height.";
  return "";
}

function validatePopulation(population) {
  const crabSizeLabel = population.crabMeasurement === "width" ? "Crab side-to-side width" : "Crab carapace length";
  const crabSizeMinimum = population.crabMeasurement === "width" ? 40 : 20;
  const crabSizeMaximum = population.crabMeasurement === "width" ? 300 : 250;
  const ranges = [
    [population.crabMeanSize, crabSizeMinimum, crabSizeMaximum, `${crabSizeLabel} mean`],
    [population.crabMaxSize, crabSizeMinimum, crabSizeMaximum, `${crabSizeLabel} maximum`],
    [population.crabMeanHeight, 10, 120, "Crab mean height"],
    [population.crabMaxHeight, 10, 150, "Crab maximum height"],
    [population.maleTerrapinMeanWidth, 20, 250, "Adult male terrapin mean width"],
    [population.maleTerrapinMaxWidth, 20, 320, "Adult male terrapin maximum width"],
    [population.maleTerrapinMeanHeight, 10, 150, "Adult male terrapin mean height"],
    [population.maleTerrapinMaxHeight, 10, 200, "Adult male terrapin maximum height"],
    [population.femaleTerrapinMeanWidth, 20, 250, "Adult female terrapin mean width"],
    [population.femaleTerrapinMaxWidth, 20, 320, "Adult female terrapin maximum width"],
    [population.femaleTerrapinMeanHeight, 10, 150, "Adult female terrapin mean height"],
    [population.femaleTerrapinMaxHeight, 10, 200, "Adult female terrapin maximum height"]
  ];
  const invalid = ranges.find(([value, minimum, maximum]) =>
    !Number.isFinite(value) || value < minimum || value > maximum
  );
  if (invalid) return `${invalid[3]} must be between ${invalid[1]} and ${invalid[2]} mm.`;

  const pairs = [
    [population.crabMeanSize, population.crabMaxSize, `${crabSizeLabel} maximum`],
    [population.crabMeanHeight, population.crabMaxHeight, "Crab maximum height"],
    [population.maleTerrapinMeanWidth, population.maleTerrapinMaxWidth, "Adult male terrapin maximum width"],
    [population.maleTerrapinMeanHeight, population.maleTerrapinMaxHeight, "Adult male terrapin maximum height"],
    [population.femaleTerrapinMeanWidth, population.femaleTerrapinMaxWidth, "Adult female terrapin maximum width"],
    [population.femaleTerrapinMeanHeight, population.femaleTerrapinMaxHeight, "Adult female terrapin maximum height"]
  ];
  const reversed = pairs.find(([mean, maximum]) => maximum < mean);
  if (reversed) return `${reversed[2]} must be equal to or greater than its mean.`;
  return "";
}

function populationSignature(population) {
  return [
    population.crabMeasurement,
    population.crabMeanSize,
    population.crabMaxSize,
    population.crabMeanHeight,
    population.crabMaxHeight,
    population.maleTerrapinMeanWidth,
    population.maleTerrapinMaxWidth,
    population.maleTerrapinMeanHeight,
    population.maleTerrapinMaxHeight,
    population.femaleTerrapinMeanWidth,
    population.femaleTerrapinMaxWidth,
    population.femaleTerrapinMeanHeight,
    population.femaleTerrapinMaxHeight
  ].join("|");
}

function isReferencePopulation(population) {
  const reference = referencePopulationForMeasurement(population.crabMeasurement);
  return Object.entries(reference).every(([key, value]) =>
    typeof value === "number" ? Math.abs(population[key] - value) < 0.05 : population[key] === value
  );
}

function preparePopulation() {
  if (!datasetReady) return "The revised dataset is still loading.";
  const population = readPopulationForm();
  const message = validatePopulation(population);
  if (message) return message;
  const signature = populationSignature(population);
  const usesReferenceData = isReferencePopulation(population);
  if (signature !== activePopulationSignature) {
    activeProfiles = usesReferenceData ? collapseProfiles(referenceProfiles) : buildRegionalProfiles(population);
    activePopulationSignature = signature;
    variantCache = null;
  }
  activePopulation = population;
  const prefix = population.label ? `${population.label}: ` : "";
  const crabBasis = population.crabMeasurement === "width"
    ? "side-to-side crab width is converted to the paired carapace-length profile"
    : "carapace length is converted to the paired side-to-side crab width";
  document.querySelector("#population-basis").textContent = usesReferenceData
    ? `${prefix}using the revised reference measurements; ${crabBasis}. Adult male and female terrapins are modeled separately.`
    : `${prefix}${crabBasis}, then the crab and terrapin profiles are scaled to the regional means and maxima entered above.`;
  return "";
}

function showLoading(message = "Running geometric projections across the regional size profile.") {
  document.querySelector(".brd-output").setAttribute("aria-busy", "true");
  document.querySelector("#brd-loading").hidden = false;
  document.querySelector("#brd-loading p").textContent = message;
  document.querySelector("#brd-results").hidden = true;
  document.querySelector("#brd-error-state").hidden = true;
}

function showError(message) {
  const error = document.querySelector("#brd-form-error");
  error.textContent = message;
  error.hidden = false;
  document.querySelector(".brd-output").setAttribute("aria-busy", "false");
  document.querySelector("#brd-loading").hidden = true;
  document.querySelector("#brd-results").hidden = true;
  document.querySelector("#brd-error-state").hidden = false;
  document.querySelector("#brd-comparison").innerHTML = '<p class="brd-empty">Correct the measurements to compare designs.</p>';
}

function clearError() {
  const error = document.querySelector("#brd-form-error");
  error.textContent = "";
  error.hidden = true;
}

function renderOpening(brd) {
  const opening = document.querySelector("#brd-opening");
  opening.style.setProperty("--opening-width", `${Math.round(brd.width / 100 * 330)}px`);
  opening.style.setProperty("--opening-height", `${Math.round(brd.height / 90 * 240)}px`);
  opening.style.setProperty("--opening-side", `${Math.max(15, brd.sideHeight / brd.height * 46)}%`);
  opening.querySelector("span").textContent = brd.width.toFixed(1);
  opening.querySelector("i").textContent = brd.height.toFixed(1);
  document.querySelector("#opening-size").textContent = `${brd.width.toFixed(1)} × ${brd.height.toFixed(1)} mm`;
  document.querySelector("#roll-limit").textContent = `${round(Math.atan(brd.height / brd.width) * 180 / Math.PI).toFixed(1)}°`;
  const widthDelta = brd.width - BASE_BRD.width;
  const heightDelta = brd.height - BASE_BRD.height;
  document.querySelector("#opening-change").textContent =
    Math.abs(widthDelta) < 0.05 && Math.abs(heightDelta) < 0.05
      ? "Revised baseline size"
      : `${signed(widthDelta)} mm width, ${signed(heightDelta)} mm height`;
}

function signed(value) {
  const rounded = round(value);
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)}`;
}

function renderResults(brd, metrics, mode = "custom") {
  renderOpening(brd);
  document.querySelector(".brd-output").setAttribute("aria-busy", "false");
  document.querySelector("#brd-loading").hidden = true;
  document.querySelector("#brd-error-state").hidden = true;
  document.querySelector("#brd-results").hidden = false;
  const isRecommendation = mode === "recommendation";
  const populationName = activePopulation.label ||
    (isReferencePopulation(activePopulation) ? "Revised reference population" : "Regional population");
  document.querySelector("#result-label").textContent = isRecommendation
    ? `${populationName}, ${selectedPriority().label.toLowerCase()} recommendation from 49 variants`
    : `${populationName}, custom simulation`;
  document.querySelector("#result-title").textContent = isRecommendation
    ? `${brd.width.toFixed(1)} × ${brd.height.toFixed(1)} mm opening`
    : "Modeled outcome";
  document.querySelector("#apply-recommendation").hidden = !isRecommendation;
  document.querySelector("#metric-crabs").textContent = formatPercent(metrics.crabPassPercent);
  document.querySelector("#metric-crabs-count").textContent = `${formatNumber(metrics.crabsPassing)} of ${formatNumber(metrics.crabs)} profiles`;
  document.querySelector("#metric-crab-size").textContent = formatMillimeters(metrics.maxCrabWidthPassing);
  document.querySelector("#metric-crab-size-note").textContent = `Side-to-side width (${metrics.maxCrabLengthPassing.toFixed(1)} mm modeled length)`;
  document.querySelector("#metric-terrapins").textContent = formatPercent(metrics.terrapinBlockPercent);
  document.querySelector("#metric-terrapins-count").textContent = `${formatNumber(metrics.terrapinsBlocked)} of ${formatNumber(metrics.terrapins)} profiles`;
  document.querySelector("#metric-male-terrapins").textContent = formatPercent(metrics.maleTerrapinBlockPercent);
  document.querySelector("#metric-male-terrapins-count").textContent = `${formatNumber(metrics.maleTerrapinsBlocked)} of ${formatNumber(metrics.maleTerrapins)} profiles`;
  document.querySelector("#metric-female-terrapins").textContent = formatPercent(metrics.femaleTerrapinBlockPercent);
  document.querySelector("#metric-female-terrapins-count").textContent = `${formatNumber(metrics.femaleTerrapinsBlocked)} of ${formatNumber(metrics.femaleTerrapins)} profiles`;
  document.querySelector("#metric-blocked").textContent = formatPercent(metrics.allBlockedPercent);
  document.querySelector("#metric-blocked-count").textContent = `${formatNumber(metrics.blocked)} of ${formatNumber(metrics.profiles)} profiles`;
  document.querySelector("#metric-angles").textContent = formatPercent(metrics.orientationPercent);
  document.querySelector("#result-interpretation").textContent = interpretation(metrics, isRecommendation);
}

function interpretation(metrics, isRecommendation) {
  const prefix = isRecommendation ? `For “${selectedPriority().label},” this 5 mm grid design` : "This custom opening";
  const catchPhrase = metrics.crabPassPercent >= 70
    ? "retains broad modeled crab access"
    : metrics.crabPassPercent >= 40
      ? "retains moderate modeled crab access"
      : "restricts much of the modeled crab size range";
  const protectionPhrase = metrics.terrapinBlockPercent >= 80
    ? "blocks most modeled adult terrapin profiles"
    : metrics.terrapinBlockPercent >= 50
      ? "blocks more than half of modeled adult terrapin profiles"
      : "allows many modeled adult terrapin profiles to pass";
  const lowerSex = metrics.maleTerrapinBlockPercent <= metrics.femaleTerrapinBlockPercent
    ? "adult males"
    : "adult females";
  return `${prefix} ${catchPhrase}, allows crabs up to ${metrics.maxCrabWidthPassing.toFixed(1)} mm side-to-side width, and ${protectionPhrase}. The lower modeled blocking rate is for ${lowerSex}. Compare this geometry with field requirements before fabrication.`;
}

function renderComparison(items) {
  const target = document.querySelector("#brd-comparison");
  if (!items.length) {
    target.innerHTML = '<p class="brd-empty">No comparison designs are available.</p>';
    return;
  }
  target.innerHTML = items.slice(0, 5).map((item, index) => `
    <button class="brd-comparison-row" type="button" data-variant-index="${index}">
      <span class="brd-rank">${index === 0 ? "Recommended" : `Alternative ${index}`}</span>
      <strong>${item.brd.width.toFixed(1)} × ${item.brd.height.toFixed(1)} mm</strong>
      <span><b>${formatPercent(item.metrics.crabPassPercent)}</b> crabs passing</span>
      <span><b>${formatPercent(item.metrics.terrapinBlockPercent)}</b> adult terrapins blocked</span>
    </button>`).join("");
  target.querySelectorAll("[data-variant-index]").forEach(button => {
    button.addEventListener("click", () => showRankedVariant(Number(button.dataset.variantIndex)));
  });
}

function showRankedVariant(index) {
  showLoading("Calculating the full roll-angle result for this BRD-A opening.");
  window.setTimeout(() => {
    const selected = rankedVariants[index];
    recommendation = {
      ...selected,
      metrics: runModel(selected.brd, true)
    };
    renderResults(recommendation.brd, recommendation.metrics, "recommendation");
    document.querySelector(".brd-output").scrollIntoView({
      behavior: reducedMotion() ? "auto" : "smooth",
      block: "start"
    });
  }, reducedMotion() ? 0 : 80);
}

function findRecommendation() {
  clearError();
  const populationMessage = preparePopulation();
  if (populationMessage) {
    showError(populationMessage);
    return;
  }
  showLoading("Evaluating the revised 5 mm BRD-A grid.");
  window.setTimeout(() => {
    try {
      rankedVariants = rankVariants(selectedPriority().value);
      const top = rankedVariants[0];
      recommendation = { ...top, metrics: runModel(top.brd, true) };
      rankedVariants[0] = recommendation;
      renderResults(recommendation.brd, recommendation.metrics, "recommendation");
      renderComparison(rankedVariants);
    } catch (error) {
      console.error(error);
      showError("The model encountered an unexpected error. Try again.");
    }
  }, reducedMotion() ? 0 : 120);
}

function runCustomSimulation() {
  clearError();
  const populationMessage = preparePopulation();
  if (populationMessage) {
    showError(populationMessage);
    return;
  }
  const brd = readOpeningForm();
  const message = validateOpening(brd);
  if (message) {
    showError(message);
    return;
  }
  showLoading();
  window.setTimeout(() => {
    try {
      renderResults(brd, runModel(brd, true), "custom");
    } catch (error) {
      console.error(error);
      showError("The model encountered an unexpected error. Try again.");
    }
  }, reducedMotion() ? 0 : 100);
}

function applyRecommendation() {
  if (!recommendation) return;
  [
    ["#brd-width", recommendation.brd.width],
    ["#brd-height", recommendation.brd.height],
    ["#brd-side-height", recommendation.brd.sideHeight]
  ].forEach(([selector, value]) => {
    const input = document.querySelector(selector);
    input.value = value.toFixed(1);
    syncNumericSlider(input);
  });
  runCustomSimulation();
  document.querySelector("#brd-width").focus();
}

function updateCrabMeasurementUi() {
  const measurement = selectedCrabMeasurement();
  const isWidth = measurement === "width";
  document.querySelector("#crab-mean-size-label").textContent = isWidth ? "Mean side-to-side width" : "Mean carapace length";
  document.querySelector("#crab-max-size-label").textContent = isWidth ? "Maximum side-to-side width" : "Maximum carapace length";
  document.querySelector("#crab-measurement-note").textContent = isWidth
    ? "The supplied crab records convert side-to-side width to the carapace-length profile used by the entry model."
    : "The supplied crab records convert carapace length to the side-to-side width reported in the results.";
  [document.querySelector("#crab-mean-size"), document.querySelector("#crab-max-size")].forEach(input => {
    input.min = isWidth ? "40" : "20";
    input.max = isWidth ? "300" : "250";
    syncNumericSlider(input);
  });
}

function handleCrabMeasurementChange() {
  const nextMeasurement = selectedCrabMeasurement();
  const meanInput = document.querySelector("#crab-mean-size");
  const maxInput = document.querySelector("#crab-max-size");
  if (datasetReady && nextMeasurement !== lastCrabMeasurement) {
    const fromStats = lastCrabMeasurement === "width" ? referenceStats.crab.width : referenceStats.crab.length;
    const toStats = nextMeasurement === "width" ? referenceStats.crab.width : referenceStats.crab.length;
    const currentMean = Number(meanInput.value);
    const currentMax = Number(maxInput.value);
    meanInput.value = Number.isFinite(currentMean)
      ? (currentMean * toStats.mean / fromStats.mean).toFixed(1)
      : round(toStats.mean).toFixed(1);
    maxInput.value = Number.isFinite(currentMax)
      ? (currentMax * toStats.max / fromStats.max).toFixed(1)
      : toStats.max.toFixed(1);
  }
  lastCrabMeasurement = nextMeasurement;
  updateCrabMeasurementUi();
  syncNumericSlider(meanInput);
  syncNumericSlider(maxInput);
  if (datasetReady) findRecommendation();
}

function writeReferenceInputs() {
  document.querySelector("#population-label").value = "";
  document.querySelector('input[name="crabMeasurement"][value="width"]').checked = true;
  lastCrabMeasurement = "width";
  updateCrabMeasurementUi();
  const reference = referencePopulationForMeasurement("width");
  Object.entries({
    "#crab-mean-size": reference.crabMeanSize,
    "#crab-max-size": reference.crabMaxSize,
    "#crab-mean-height": reference.crabMeanHeight,
    "#crab-max-height": reference.crabMaxHeight,
    "#male-terrapin-mean-width": reference.maleTerrapinMeanWidth,
    "#male-terrapin-max-width": reference.maleTerrapinMaxWidth,
    "#male-terrapin-mean-height": reference.maleTerrapinMeanHeight,
    "#male-terrapin-max-height": reference.maleTerrapinMaxHeight,
    "#female-terrapin-mean-width": reference.femaleTerrapinMeanWidth,
    "#female-terrapin-max-width": reference.femaleTerrapinMaxWidth,
    "#female-terrapin-mean-height": reference.femaleTerrapinMeanHeight,
    "#female-terrapin-max-height": reference.femaleTerrapinMaxHeight
  }).forEach(([selector, value]) => {
    const input = document.querySelector(selector);
    input.value = value.toFixed(1);
    syncNumericSlider(input);
  });
}

function resetPopulation() {
  if (!datasetReady) return;
  writeReferenceInputs();
  findRecommendation();
}

function setControlsDisabled(disabled) {
  document.querySelectorAll("#brd-form input, #brd-form select, #brd-form button").forEach(control => {
    control.disabled = disabled;
  });
}

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

async function initialize() {
  setupNumericSliders();
  document.querySelector("#brd-form").addEventListener("submit", event => {
    event.preventDefault();
    runCustomSimulation();
  });
  document.querySelector("#recommend-button").addEventListener("click", findRecommendation);
  document.querySelector("#apply-recommendation").addEventListener("click", applyRecommendation);
  document.querySelector("#brd-priority").addEventListener("input", updatePriorityControl);
  document.querySelector("#brd-priority").addEventListener("change", findRecommendation);
  document.querySelectorAll('input[name="crabMeasurement"]').forEach(input => {
    input.addEventListener("change", handleCrabMeasurementChange);
  });
  document.querySelector("#reset-population").addEventListener("click", resetPopulation);

  updatePriorityControl();
  updateCrabMeasurementUi();
  setControlsDisabled(true);
  showLoading("Loading the professor's revised crab and terrapin dataset.");
  try {
    await loadReferenceData();
    writeReferenceInputs();
    setControlsDisabled(false);
    findRecommendation();
  } catch (error) {
    console.error(error);
    showError("The revised dataset could not be loaded. Refresh the page and try again.");
  }
}

initialize();
