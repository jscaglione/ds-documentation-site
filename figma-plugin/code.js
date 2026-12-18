// Local export for the docs site. Runs inside Figma Desktop.
// documentAccess is dynamic-page, so every page is loaded before the walk.
// This file does not call the network. Styles are read from the Plugin API.

var PLUGIN_WIDTH = 420;
var PLUGIN_HEIGHT = 640;

figma.showUI(__html__, { width: PLUGIN_WIDTH, height: PLUGIN_HEIGHT, themeColors: true });

figma.ui.onmessage = function (message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "rescan") {
    void scan();
    return;
  }
  if (message.type === "close") figma.closePlugin();
};

void scan();

async function scan() {
  try {
    var payload = await buildExport();
    figma.ui.postMessage({ type: "export", payload: payload });
  } catch (error) {
    figma.ui.postMessage({
      type: "error",
      message: error && error.message ? String(error.message) : "Could not read this file.",
    });
  }
}

async function buildExport() {
  await figma.loadAllPagesAsync();

  var components = [];
  walk(figma.root, "", components);
  components.sort(function (a, b) {
    return compareText(a.pageName, b.pageName) || compareText(a.name, b.name) || compareText(a.nodeId, b.nodeId);
  });

  var paints = await figma.getLocalPaintStylesAsync();
  var texts = await figma.getLocalTextStylesAsync();
  var effects = await figma.getLocalEffectStylesAsync();
  var styles = []
    .concat(paints.map(function (style) { return paintStyle(style); }))
    .concat(texts.map(function (style) { return textStyle(style); }))
    .concat(effects.map(function (style) { return effectStyle(style); }));
  styles.sort(function (a, b) {
    return compareText(a.styleType, b.styleType) || compareText(a.name, b.name) || compareText(a.nodeId, b.nodeId);
  });

  return {
    schemaVersion: 1,
    fileName: figma.root && figma.root.name ? String(figma.root.name) : "",
    fileKey: figma.fileKey || null,
    exportedAt: new Date().toISOString(),
    components: components,
    styles: styles,
  };
}

// Pages, sections, frames, and groups are walked at any depth.
// A component set keeps its variant components and is not walked further,
// so a variant is never also listed as its own component.
// A standalone component is recorded and not walked further.
function walk(node, pageName, components) {
  if (!node) return;
  var type = node.type;
  if (type === "PAGE") pageName = node.name || pageName;
  if (type === "COMPONENT_SET") {
    components.push(captureSet(node, pageName));
    return;
  }
  if (type === "COMPONENT") {
    components.push(captureComponent(node, pageName));
    return;
  }
  if (type === "INSTANCE") return;
  var children = node.children;
  if (!children || !children.length) return;
  for (var i = 0; i < children.length; i++) walk(children[i], pageName, components);
}

function captureSet(node, pageName) {
  var variants = [];
  var children = node.children || [];
  for (var i = 0; i < children.length; i++) {
    var child = children[i];
    if (!child || child.type !== "COMPONENT") continue;
    variants.push(captureVariant(child));
  }
  return {
    nodeId: node.id,
    name: node.name || "Component set",
    kind: "component_set",
    description: typeof node.description === "string" ? node.description : "",
    pageName: pageName || "",
    variants: variants,
    componentProperties: readComponentProperties(node),
    variantGroupProperties: readVariantGroups(node),
  };
}

function captureComponent(node, pageName) {
  return {
    nodeId: node.id,
    name: node.name || "Component",
    kind: "component",
    description: typeof node.description === "string" ? node.description : "",
    pageName: pageName || "",
    variants: [],
    componentProperties: readComponentProperties(node),
    variantGroupProperties: readVariantGroups(node),
  };
}

function captureVariant(node) {
  var variant = {
    nodeId: node.id,
    name: node.name || "Variant",
  };
  try {
    var source = node.variantProperties;
    if (source && typeof source === "object") {
      var properties = {};
      var keys = Object.keys(source);
      for (var i = 0; i < keys.length; i++) {
        if (typeof source[keys[i]] === "string") properties[keys[i]] = source[keys[i]];
      }
      if (Object.keys(properties).length > 0) variant.properties = properties;
    }
  } catch (error) {
    // A variant without readable properties still exports its name and node id.
  }
  return variant;
}

function readComponentProperties(node) {
  try {
    return serializePropertyDefinitions(node.componentPropertyDefinitions);
  } catch (error) {
    return {};
  }
}

function readVariantGroups(node) {
  try {
    if (!node.variantGroupProperties) return {};
    return serializeVariantGroups(node.variantGroupProperties);
  } catch (error) {
    return {};
  }
}

function serializePropertyDefinitions(defs) {
  var out = {};
  if (!defs || typeof defs !== "object") return out;
  var keys = Object.keys(defs);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    var row = defs[key];
    if (!row || typeof row !== "object") continue;
    var entry = { type: row.type ? String(row.type) : "UNKNOWN" };
    if (typeof row.defaultValue === "string" || typeof row.defaultValue === "boolean" || typeof row.defaultValue === "number") {
      entry.defaultValue = row.defaultValue;
    } else {
      entry.defaultValue = "";
    }
    if (Array.isArray(row.variantOptions)) {
      entry.variantOptions = row.variantOptions.map(function (option) { return String(option); });
    }
    out[key] = entry;
  }
  return out;
}

function serializeVariantGroups(groups) {
  var out = {};
  if (!groups || typeof groups !== "object") return out;
  var keys = Object.keys(groups);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    var row = groups[key];
    var values = row && Array.isArray(row.values) ? row.values.map(function (value) { return String(value); }) : [];
    out[key] = { values: values };
  }
  return out;
}

function paintStyle(style) {
  var paints = Array.isArray(style.paints) ? style.paints : [];
  return styleRecord(style, "FILL", {
    paints: paints.map(function (paint) {
      var opacity = typeof paint.opacity === "number" ? paint.opacity : 1;
      var solid = paint && paint.type === "SOLID" && paint.color;
      return {
        type: paint && paint.type ? String(paint.type) : "UNKNOWN",
        visible: !paint || paint.visible !== false,
        opacity: opacity,
        color: solid ? { r: paint.color.r, g: paint.color.g, b: paint.color.b } : null,
        hex: solid ? hexFrom(paint.color, opacity) : null,
        rgba: solid ? rgbaFrom(paint.color, opacity) : null,
      };
    }),
  });
}

function textStyle(style) {
  var font = style.fontName || {};
  var lineHeight = style.lineHeight || {};
  var letterSpacing = style.letterSpacing || {};
  return styleRecord(style, "TEXT", {
    fontFamily: font.family ? String(font.family) : "",
    fontStyle: font.style ? String(font.style) : "",
    fontSize: typeof style.fontSize === "number" ? style.fontSize : null,
    lineHeight: {
      unit: lineHeight.unit ? String(lineHeight.unit) : "AUTO",
      value: typeof lineHeight.value === "number" ? lineHeight.value : null,
    },
    letterSpacing: {
      unit: letterSpacing.unit ? String(letterSpacing.unit) : "PIXELS",
      value: typeof letterSpacing.value === "number" ? letterSpacing.value : 0,
    },
    textCase: style.textCase ? String(style.textCase) : "ORIGINAL",
  });
}

function effectStyle(style) {
  var effects = Array.isArray(style.effects) ? style.effects : [];
  return styleRecord(style, "EFFECT", {
    effects: effects.map(function (effect) {
      var color = effect && effect.color;
      var offset = effect && effect.offset;
      return {
        type: effect && effect.type ? String(effect.type) : "EFFECT",
        visible: !effect || effect.visible !== false,
        radius: effect && typeof effect.radius === "number" ? effect.radius : null,
        spread: effect && typeof effect.spread === "number" ? effect.spread : null,
        offset: offset ? { x: typeof offset.x === "number" ? offset.x : 0, y: typeof offset.y === "number" ? offset.y : 0 } : null,
        color: color ? {
          r: color.r,
          g: color.g,
          b: color.b,
          a: typeof color.a === "number" ? color.a : 1,
        } : null,
      };
    }),
  });
}

function styleRecord(style, styleType, value) {
  return {
    nodeId: style.id,
    styleId: typeof style.key === "string" && style.key ? style.key : style.id,
    name: style.name || "Untitled",
    styleType: styleType,
    description: typeof style.description === "string" ? style.description : "",
    value: value,
  };
}

function hexFrom(color, opacity) {
  var red = channel(color.r);
  var green = channel(color.g);
  var blue = channel(color.b);
  var alpha = clamp01(opacity);
  var hex = "#" + byte(red) + byte(green) + byte(blue);
  return alpha >= 0.999 ? hex : hex + byte(Math.round(alpha * 255));
}

function rgbaFrom(color, opacity) {
  var red = channel(color.r);
  var green = channel(color.g);
  var blue = channel(color.b);
  var alpha = Math.round(clamp01(opacity) * 1000) / 1000;
  if (alpha >= 0.999) return "rgb(" + red + ", " + green + ", " + blue + ")";
  return "rgba(" + red + ", " + green + ", " + blue + ", " + alpha + ")";
}

function channel(value) {
  var scaled = value <= 1 ? value * 255 : value;
  return Math.max(0, Math.min(255, Math.round(scaled)));
}

function byte(value) {
  var hex = value.toString(16).toUpperCase();
  return hex.length === 1 ? "0" + hex : hex;
}

function clamp01(value) {
  if (typeof value !== "number" || !isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

function compareText(a, b) {
  return String(a || "").localeCompare(String(b || ""));
}
