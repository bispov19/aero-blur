// Aero Blur
// Copyright (C) 2026 ViniB19
// SPDX-License-Identifier: GPL-3.0-or-later
//
// lib/render/shaders.js — the GLSL of the glass and of its shadow, as Cogl
// fragment snippets. Written for Aero Blur from the Cogl snippet docs.
//
// Glass: samples the blurred backdrop (layer 0) and, in this order,
// pixelates, bends the samples near the edge (liquid glass), adjusts the
// brightness, tints, adds grain, a specular rim and an optional border, and
// finally cuts the rounded shape with a one-pixel soft edge (no aliasing).
// Everything stays premultiplied, as Cogl expects.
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

export const GLASS_DECLARATIONS = `
uniform vec2 aero_size;
uniform float aero_radius;
uniform float aero_brightness;
uniform vec4 aero_tint;
uniform float aero_noise;
uniform float aero_opacity;
uniform float aero_pixel;
uniform float aero_liquid;
uniform float aero_edge;
uniform float aero_border;
uniform vec4 aero_border_color;
${SHAPE_FUNCTIONS}
float aero_grain(vec2 p)
{
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float aero_shape(vec2 px, vec2 half_size, float radius)
{
    return aero_rounded_box(px - half_size, half_size, radius);
}
`;

export const GLASS_CODE = `
vec2 uv = cogl_tex_coord0_in.st;
vec2 px = uv * aero_size;
vec2 half_size = aero_size * 0.5;
float radius = min(aero_radius, min(half_size.x, half_size.y));
float dist = aero_shape(px, half_size, radius);
float inside = clamp(0.5 - dist, 0.0, 1.0);

vec2 sample_uv = uv;
if (aero_pixel > 1.0)
    sample_uv = (floor(px / aero_pixel) + 0.5) * aero_pixel / aero_size;

vec3 rim = vec3(0.0);
if (aero_liquid > 0.0 && aero_edge > 0.0) {
    float band = clamp(1.0 + dist / aero_edge, 0.0, 1.0);
    float bend = band * band;
    vec2 step_x = vec2(1.0, 0.0);
    vec2 step_y = vec2(0.0, 1.0);
    vec2 normal = vec2(
        aero_shape(px + step_x, half_size, radius) - aero_shape(px - step_x, half_size, radius),
        aero_shape(px + step_y, half_size, radius) - aero_shape(px - step_y, half_size, radius));
    normal = normal / max(length(normal), 0.0001);
    sample_uv -= normal * bend * aero_liquid * aero_edge * 0.45 / aero_size;
    float light = max(dot(normal, normalize(vec2(-0.55, -0.85))), 0.0);
    rim = vec3(pow(bend, 3.0) * (0.25 + 0.75 * light) * aero_liquid * 0.85);
}

vec4 color = texture2D(cogl_sampler0, clamp(sample_uv, vec2(0.0), vec2(1.0)));
color.rgb *= aero_brightness;
color.rgb = mix(color.rgb, aero_tint.rgb * color.a, aero_tint.a);
color.rgb += (aero_grain(floor(px)) - 0.5) * aero_noise * color.a;
color.rgb += rim * color.a;

if (aero_border > 0.0) {
    float ring = clamp(0.5 - dist, 0.0, 1.0) - clamp(0.5 - (dist + aero_border), 0.0, 1.0);
    color = mix(color, vec4(aero_border_color.rgb, 1.0) * color.a, ring * aero_border_color.a);
}

color.rgb = clamp(color.rgb, vec3(0.0), vec3(color.a));
cogl_color_out = color * inside * aero_opacity;
`;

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
`;

export const DOWNSCALE_CODE = `
vec2 uv = cogl_tex_coord0_in.st;
vec2 d = aero_texel * 0.5;
cogl_color_out = 0.25 * (
    texture2D(cogl_sampler0, uv + vec2(-d.x, -d.y)) +
    texture2D(cogl_sampler0, uv + vec2(d.x, -d.y)) +
    texture2D(cogl_sampler0, uv + vec2(-d.x, d.y)) +
    texture2D(cogl_sampler0, uv + vec2(d.x, d.y)));
`;

// One direction of a Gaussian blur (13 taps), run twice: across, then down.
export const BLUR_DECLARATIONS = `
uniform vec2 aero_step;
uniform float aero_sigma;
`;

export const BLUR_CODE = `
vec2 uv = cogl_tex_coord0_in.st;
vec4 sum = vec4(0.0);
float total = 0.0;
for (int i = -6; i <= 6; i++) {
    float x = float(i);
    float w = exp(-0.5 * x * x / (aero_sigma * aero_sigma));
    sum += texture2D(cogl_sampler0, uv + x * aero_step) * w;
    total += w;
}
cogl_color_out = sum / total;
`;
