// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/shaders.js — the GLSL of the glass and of its shadow, as Cogl
// fragment snippets. Written for Aero Blur from the Cogl snippet docs.
//
// Glass: samples the blurred backdrop (layer 0); pixelates and bends the
// samples near the edge (liquid glass); runs the color effects in the order
// the user chose (brightness, contrast, saturation, tint, grain); keeps text
// readable; adds the rim light and the border; fades if asked; and finally
// cuts the rounded shape (a radius per corner) with a one-pixel soft edge.
// The result is premultiplied, as Cogl expects.
//
// Shadow: a soft, Gaussian-like falloff around a rounded rectangle. The part
// under the glass itself is left out, so a translucent glass is not darkened
// by its own shadow.

const SHAPE_FUNCTIONS = `
float aero_rounded_box(vec2 p, vec2 half_size, float radius)
{
    vec2 q = abs(p) - half_size + vec2(radius);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
}
`;

const GLASS_UNIFORMS = `
uniform vec2 aero_size;
uniform vec4 aero_radii;
uniform float aero_brightness;
uniform float aero_contrast;
uniform float aero_saturation;
uniform vec4 aero_tint;
uniform float aero_noise;
uniform float aero_opacity;
uniform float aero_pixel;
uniform float aero_border;
uniform vec4 aero_border_color;
uniform float aero_liquid;
uniform float aero_bezel;
uniform float aero_curve;
uniform float aero_thickness;
uniform float aero_glare;
uniform vec2 aero_glare_dir;
uniform float aero_glare_width;
uniform float aero_two_sided;
uniform float aero_specular;
uniform float aero_edge_shadow;
uniform float aero_edge_glow;
uniform float aero_dispersion;
uniform float aero_solid;
uniform float aero_sheen;
uniform float aero_luma_max;
uniform float aero_luma_min;
uniform float aero_veil;
uniform float aero_veil_on;
uniform vec3 aero_veil_color;
uniform float aero_fade;
`;

// Each tint blend is a small function of the backdrop color (a) and the
// tint color (b), on straight (not premultiplied) colors.
const TINT_BLENDS = {
    'normal': 'b',
    'multiply': 'a * b',
    'screen': '1.0 - (1.0 - a) * (1.0 - b)',
    'overlay': 'mix(2.0 * a * b, 1.0 - 2.0 * (1.0 - a) * (1.0 - b), step(0.5, a))',
    'soft-light': '(1.0 - 2.0 * b) * a * a + 2.0 * b * a',
};

// One step per color effect; the user decides their order.
const COLOR_STEPS = {
    brightness: 'rgb *= aero_brightness;',
    contrast: 'rgb = (rgb - 0.5) * aero_contrast + 0.5;',
    saturation: 'rgb = mix(vec3(aero_luma(rgb)), rgb, aero_saturation);',
    tint: 'rgb = mix(rgb, aero_blend(rgb, aero_tint.rgb), aero_tint.a);',
    noise: 'rgb += (aero_grain(floor(px)) - 0.5) * aero_noise;',
};

/**
 * The glass fragment snippet for an effect order and a tint blend.
 *
 * @param {string[]} order - COLOR_EFFECTS in the order to apply them
 * @param {string} blend - a key of TINT_BLENDS
 * @returns {{declarations: string, code: string}}
 */
export function glassShader(order, blend) {
    const declarations = `${GLASS_UNIFORMS}
float aero_corner_box(vec2 p, vec2 half_size, vec4 radii)
{
    float r = p.x > 0.0 ? (p.y > 0.0 ? radii.z : radii.y) : (p.y > 0.0 ? radii.w : radii.x);
    r = min(r, min(half_size.x, half_size.y));
    vec2 q = abs(p) - half_size + vec2(r);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float aero_shape(vec2 px)
{
    return aero_corner_box(px - aero_size * 0.5, aero_size * 0.5, aero_radii);
}

float aero_grain(vec2 p)
{
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float aero_luma(vec3 c)
{
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 aero_blend(vec3 a, vec3 b)
{
    return ${TINT_BLENDS[blend] ?? TINT_BLENDS.normal};
}
`;

    const code = `
vec2 uv = cogl_tex_coord0_in.st;
vec2 px = uv * aero_size;
float dist = aero_shape(px);
float inside = clamp(0.5 - dist, 0.0, 1.0);
float depth = max(-dist, 0.0);

vec2 sample_uv = uv;
if (aero_pixel > 1.0)
    sample_uv = (floor(px / aero_pixel) + 0.5) * aero_pixel / aero_size;

// Liquid glass: the edge works as a lens (it bends the samples inwards) and
// catches light from one direction (and optionally the opposite one).
vec2 normal = vec2(0.0);
float edge = 0.0;
float facing = 0.0;
if (aero_liquid > 0.0) {
    vec2 dx = vec2(1.0, 0.0);
    vec2 dy = vec2(0.0, 1.0);
    normal = vec2(aero_shape(px + dx) - aero_shape(px - dx),
                  aero_shape(px + dy) - aero_shape(px - dy));
    normal /= max(length(normal), 0.0001);
    edge = clamp(1.0 - depth / max(aero_bezel, 1.0), 0.0, 1.0);
    float bend = pow(edge, aero_curve);
    sample_uv -= normal * bend * aero_liquid * aero_bezel * 0.5 / aero_size;
    sample_uv = 0.5 + (sample_uv - 0.5) * (1.0 - aero_thickness * (1.0 - edge));
    float lit = dot(normal, aero_glare_dir);
    facing = aero_two_sided > 0.5 ? abs(lit) : max(lit, 0.0);
}

vec4 color = texture2D(cogl_sampler0, clamp(sample_uv, vec2(0.0), vec2(1.0)));
// Dispersion: near the edge, red and blue are bent a little differently,
// like light through a real lens.
if (aero_liquid > 0.0 && aero_dispersion > 0.0) {
    vec2 spread = normal * pow(edge, aero_curve) * aero_dispersion * aero_bezel * 0.12 / aero_size;
    color.r = texture2D(cogl_sampler0, clamp(sample_uv + spread, vec2(0.0), vec2(1.0))).r;
    color.b = texture2D(cogl_sampler0, clamp(sample_uv - spread, vec2(0.0), vec2(1.0))).b;
}
float alpha = max(color.a, 0.0001);
vec3 rgb = color.rgb / alpha;

${order.map(step => COLOR_STEPS[step] ?? '').join('\n')}

// Reading veil (popups, dialogs…): a translucent layer in the veil color,
// at least as strong as the style asks, and stronger when what is behind is
// too bright (dark style) or too dark (light style) for the Shell's text.
// The brightness behind is measured on 9 points of the blurred backdrop, so
// the whole glass adapts at once and smoothly, not pixel by pixel.
if (aero_veil_on > 0.5) {
    float average = 0.0;
    for (int i = 0; i < 3; i++) {
        for (int j = 0; j < 3; j++) {
            vec4 probe = texture2D(cogl_sampler0, vec2(0.17 + 0.33 * float(i), 0.17 + 0.33 * float(j)));
            average += aero_luma(probe.rgb / max(probe.a, 0.0001));
        }
    }
    average = average / 9.0 * aero_brightness;
    average = mix(average, aero_luma(aero_tint.rgb), aero_tint.a);
    float veil_luma = aero_luma(aero_veil_color);
    float needed = 0.0;
    if (veil_luma < 0.5 && average > aero_luma_max)
        needed = (average - aero_luma_max) / max(average - veil_luma, 0.0001);
    else if (veil_luma >= 0.5 && average < aero_luma_min)
        needed = (aero_luma_min - average) / max(veil_luma - average, 0.0001);
    rgb = mix(rgb, aero_veil_color, clamp(max(aero_veil, needed), 0.0, 1.0));
}

// Liquid glass, part 1: what changes the body of the glass (sheen across it,
// glow of the colors at the edge, the thin dark line).
float rim = 0.0;
float shine = 0.0;
if (aero_liquid > 0.0) {
    // Like Apple's liquid glass: the light sits in a thin line right on the
    // rim (a few pixels, not a wide white band), the colors seen through
    // the lens get a little more vivid near the edge, the side away from
    // the light gets a faint inner shadow, and the body stays clear (the
    // sheen is only a whisper of light, never a white wash).
    rim = pow(clamp(1.0 - depth / max(3.0 * aero_glare_width, 1.0), 0.0, 1.0), 1.5);
    shine = pow(clamp(1.0 - depth / max(1.5 * aero_glare_width, 1.0), 0.0, 1.0), 2.0);
    float inner = pow(clamp(1.0 - depth / max(aero_bezel * 0.5, 1.0), 0.0, 1.0), 2.0);
    float glow = aero_edge_glow * edge * (max(max(rgb.r, rgb.g), rgb.b) - min(min(rgb.r, rgb.g), rgb.b));
    rgb = mix(vec3(aero_luma(rgb)), rgb, 1.0 + glow);
    rgb *= 1.0 - aero_edge_shadow * inner * (1.0 - facing) * 0.5;
    float toward = dot((uv - 0.5) * 2.0, -aero_glare_dir);
    rgb += (1.0 - rgb) * aero_sheen * 0.12 * smoothstep(0.2, 1.0, toward);
}

// Keep the Shell's text readable: cap (dark theme) or raise (light theme)
// the brightness of the glass, pixel by pixel. Everything the text can sit
// on is above; only the thin lights right on the edge come after.
float luma = aero_luma(rgb);
if (luma > aero_luma_max)
    rgb *= aero_luma_max / max(luma, 0.0001);
if (luma < aero_luma_min)
    rgb = mix(rgb, vec3(1.0), (aero_luma_min - luma) / max(1.0 - luma, 0.0001));

// Liquid glass, part 2: the light caught by the rim and the sharp highlight.
// Mixed toward white (bounded), so the rim brightens what is behind it
// instead of painting a flat white line.
if (aero_liquid > 0.0) {
    rgb = mix(rgb, vec3(1.0), clamp(aero_glare * 0.7 * rim * pow(facing, 1.5), 0.0, 1.0));
    rgb = mix(rgb, vec3(1.0), clamp(aero_specular * shine * pow(facing, 6.0), 0.0, 1.0));
}

if (aero_border > 0.0) {
    float ring = clamp(0.5 - dist, 0.0, 1.0) - clamp(0.5 - (dist + aero_border), 0.0, 1.0);
    rgb = mix(rgb, aero_border_color.rgb, ring * aero_border_color.a);
}

float fade = 1.0;
if (aero_fade > 0.5)
    fade = 1.0 - smoothstep(0.0, 1.0, uv.y);
else if (aero_fade < -0.5)
    fade = smoothstep(0.0, 1.0, uv.y);

// A tiny screen-space grain (1/255) so darkened gradients do not band.
float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
rgb += (dither - 0.5) / 255.0;

rgb = clamp(rgb, vec3(0.0), vec3(1.0));
// Solid: a glass that stands for the whole screen behind it (the frozen
// blur behind an open app folder) is opaque, so nothing behind shows
// through where the copied screen had some transparency.
float out_alpha = mix(color.a, 1.0, aero_solid);
cogl_color_out = vec4(rgb * out_alpha, out_alpha) * inside * fade * aero_opacity;
`;
    return {declarations, code};
}

export const SHADOW_DECLARATIONS = `
uniform vec2 aero_area;
uniform vec4 aero_box;
uniform float aero_radius;
uniform float aero_softness;
uniform float aero_spread;
uniform float aero_offset_y;
uniform vec4 aero_color;
uniform float aero_opacity;
${SHAPE_FUNCTIONS}
`;

export const SHADOW_CODE = `
vec2 p = cogl_tex_coord0_in.st * aero_area;
vec2 half_size = aero_box.zw * 0.5;
vec2 center = aero_box.xy + half_size;
float radius = min(aero_radius, min(half_size.x, half_size.y));

float dist = aero_rounded_box(p - center - vec2(0.0, aero_offset_y),
    half_size + vec2(aero_spread), radius + aero_spread);
float sigma = max(aero_softness * 0.42, 0.5);
float outside = max(dist, 0.0) / sigma;
float strength = exp(-outside * outside);

float glass = clamp(0.5 - aero_rounded_box(p - center, half_size, radius), 0.0, 1.0);
cogl_color_out = aero_color * strength * (1.0 - glass) * aero_opacity;
`;

// Downscale: four bilinear samples per output pixel, so moving content does
// not shimmer when the copy of the screen is made smaller before blurring.
export const DOWNSCALE_DECLARATIONS = `
uniform vec2 aero_texel;
uniform vec2 aero_uv_max;
`;

export const DOWNSCALE_CODE = `
vec2 uv = cogl_tex_coord0_in.st;
vec2 d = aero_texel * 0.5;
// The buffers can be larger than the part in use (aero_uv_max): never read
// past that part.
cogl_color_out = 0.25 * (
    texture2D(cogl_sampler0, clamp(uv + vec2(-d.x, -d.y), vec2(0.0), aero_uv_max)) +
    texture2D(cogl_sampler0, clamp(uv + vec2(d.x, -d.y), vec2(0.0), aero_uv_max)) +
    texture2D(cogl_sampler0, clamp(uv + vec2(-d.x, d.y), vec2(0.0), aero_uv_max)) +
    texture2D(cogl_sampler0, clamp(uv + vec2(d.x, d.y), vec2(0.0), aero_uv_max)));
`;

// One direction of a Gaussian blur (13 taps), run twice: across, then down.
export const BLUR_DECLARATIONS = `
uniform vec2 aero_step;
uniform float aero_sigma;
uniform vec2 aero_uv_max;
`;

export const BLUR_CODE = `
vec2 uv = cogl_tex_coord0_in.st;
vec4 sum = vec4(0.0);
float total = 0.0;
for (int i = -6; i <= 6; i++) {
    float x = float(i);
    float w = exp(-0.5 * x * x / (aero_sigma * aero_sigma));
    sum += texture2D(cogl_sampler0, clamp(uv + x * aero_step, vec2(0.0), aero_uv_max)) * w;
    total += w;
}
cogl_color_out = sum / total;
`;
