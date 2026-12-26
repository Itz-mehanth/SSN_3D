import { useEffect, useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial, Sphere,
  Vector2, Vector3, type DirectionalLight, type HemisphereLight, type IUniform, type Object3D, type Scene, type Texture,
} from 'three'
import { basin, breakAge, chop, drums, GRAVITY, landing, skirt, SPOUTS, spouts } from './fountain-flow'
import { wetSkin } from './fountain-stone'
import { lampGlsl, lampUniforms } from './night'
import type { BuildingModel } from '../campus-exterior'

/**
 * The fountain's water in five draws: standing water, the skirt under the bowl, jets, drops and mist. Everything that
 * moves is a function of time worked out on the graphics card from the launch speeds in fountain-flow.ts.
 */
const f = (v: number) => v.toFixed(5)

/** Four tiling noises in one small picture: soft, bubbles, fine, broad. */
function noiseTile(size: number) {
  const data = new Uint8Array(size * size * 4)
  const hash = (x: number, y: number, k: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s) }
  const ease = (t: number) => t * t * (3 - 2 * t)
  const soft = (u: number, v: number, cells: number, k: number) => {
    const x = u * cells, y = v * cells, i = Math.floor(x), j = Math.floor(y), a = ease(x - i), b = ease(y - j), at = (p: number, q: number) => hash(p % cells, q % cells, k)
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }
  const sum = (u: number, v: number, cells: number, k: number) => soft(u, v, cells, k) * 0.53 + soft(u, v, cells * 2, k + 1) * 0.29 + soft(u, v, cells * 4, k + 2) * 0.18
  const cells = 20
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = Math.floor(u * cells), j = Math.floor(v * cells)
    let near = 9
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
      const a = (i + p + cells) % cells, b = (j + q + cells) % cells
      near = Math.min(near, Math.hypot(i + p + hash(a, b, 5) - u * cells, j + q + hash(a, b, 6) - v * cells))
    }
    data.set([sum(u, v, 8, 10) * 255, Math.min(1, near) * 255, sum(u, v, 24, 20) * 255, sum(u, v, 4, 30) * 255], (y * size + x) * 4)
  }
  const texture = new DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = RepeatWrapping
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true; texture.anisotropy = 4; texture.needsUpdate = true
  return texture
}

/** What light there is, and where the stone stands in its way. Shared by the materials. */
const light = /* glsl */ `
  uniform float time, uNight; uniform vec3 uCentre, uSun, uSunLight, uAmbient, uZenith, uHorizon, uGlow; uniform sampler2D uNoise, uClouds;
  ${lampGlsl}
  vec3 skyTone(vec3 d) {
    float h = max(d.y, 0.), s = max(dot(d, uSun), 0.);
    return mix(uHorizon, uZenith, 1. - pow(1. - h, 2.6)) + uGlow * (pow(s, 6.) * .16 + pow(s, 64.) * .35) * (1. - uNight * .8);
  }
  /** Distance along a sight line to an upright drum, or a long way off. */
  float drum(vec3 o, vec3 d, float r, float foot, float head) {
    float a = dot(d.xz, d.xz) + 1e-6, b = dot(o.xz, d.xz), q = b * b - a * (dot(o.xz, o.xz) - r * r);
    if (q < 0.) return 1e3;
    q = sqrt(q); vec2 across = vec2(-b - q, -b + q) / a, tall = (vec2(foot, head) - o.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y);
    float enter = max(across.x, min(tall.x, tall.y)), leave = min(across.y, max(tall.x, tall.y));
    return enter < leave && enter > .002 ? enter : 1e3;
  }
  float stone(vec3 o, vec3 d) {
    return ${drums.map(([r, a, b]) => `drum(o, d, ${f(r)}, ${f(a)}, ${f(b)})`).reduce((a, b) => `min(${a}, ${b})`)};
  }`

/** The garden as the water sees it, worked out from where each sight line meets the pergola ring. */
const garden = /* glsl */ `
  vec3 mirrored(vec3 o, vec3 d) {
    vec3 sky = skyTone(d);
    #ifdef FINE
      vec2 deck = texture2D(uClouds, vec2(fract(atan(d.z, d.x) * .1591549 + time * .00022), asin(clamp(d.y, 0., 1.)) * .6366198)).rg;
      sky = mix(sky, mix(mix(uHorizon, uZenith, .3) * .9, vec3(1.2) * mix(vec3(1.), uGlow, .5), deck.g) * mix(1., .1, uNight), deck.r * smoothstep(.004, .07, d.y) * .85);
    #endif
    float a = dot(d.xz, d.xz) + 1e-5, b = dot(o.xz, d.xz), t = (-b + sqrt(max(0., b * b - a * (dot(o.xz, o.xz) - 133.4)))) / a, y = o.y + d.y * t;
    vec3 hit = o + d * t; float round = atan(hit.z, hit.x) * 3.8197186, fluff = texture2D(uNoise, vec2(round / 24. * 5., y * .22)).r;
    vec3 lit = uSunLight * .13 + uAmbient + lampLight(vec3(uCentre.x + hit.x, max(y, .3), uCentre.z + hit.z)) * .6;
    float post = smoothstep(.09, .075, abs(fract(round - .5) - .5));
    vec3 near = y < .75 + fluff * .3 ? vec3(.075, .11, .022) : mix(mix(vec3(.10, .14, .045), vec3(.30, .32, .27), smoothstep(1.1, 1.3, y)), vec3(.46, .43, .37), post);
    near = mix(near, mix(vec3(.04, .08, .02), vec3(.26, .05, .20), smoothstep(.36, .56, fluff)), step(2.9, y)) * lit;
    // The lamp on each pillar.
    near += vec3(.86, 1., .93) * uLampsOn * 9. * post * smoothstep(.17, .05, abs(y - 2.3));
    return mix(near, sky, smoothstep(-.12, .12, y - 3.75 - fluff * 1.2));
  }`

const waterVertex = /* glsl */ `
  varying vec3 vAt;
  void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`

const waterFragment = /* glsl */ `
  varying vec3 vAt;
  ${light}${garden}
  vec2 slope; vec3 bend; float pixel;
  /** Adds one ripple: its slope, and how it bends the surface, which is what gathers light on the floor. */
  void ripple(vec2 k, float height, float phase) {
    float keep = 1. - smoothstep(.7, 2.2, length(k) * pixel); vec2 w = height * keep * vec2(cos(phase), sin(phase));
    slope += k * w.x; bend -= w.y * vec3(k.x * k.x, k.x * k.y, k.y * k.y);
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  /** A drop's ring: a short packet of ripples running outward and dying as it spreads. */
  void ring(vec2 d, float age, float height) {
    float r = length(d) + 1e-4, front = r - age * .34, k = 74.;
    ripple(d / r * k, height * exp(-front * front * 900.) * (1. - age / .9) * smoothstep(0., .08, age) / (1. + r * 5.), front * k);
  }
  void disturb(vec2 p) {
    slope = vec2(0.); bend = vec3(0.);
    float r = length(p) + 1e-4; vec2 away = p / r; float jitter = texture2D(uNoise, p * .55).r * 5.;
    ${chop.map((w, i) => `${i === 6 ? '\n#ifdef FINE\n' : ''}ripple(vec2(${f(w.x)}, ${f(w.z)}), ${w.height.toFixed(6)}, dot(p, vec2(${f(w.x)}, ${f(w.z)})) - time * ${f(w.speed)}${i % 3 ? '' : ' + jitter * .5'});`).join('\n')}
    #endif
    // The falling water keeps a ring of the basin churning; ripples leave it both ways.
    float from = r - ${f(landing)}, side = from < 0. ? -1. : 1., calm = exp(-abs(from) * 1.3) * smoothstep(0., .12, abs(from));
    ripple(away * side * 23., .0030 * calm, abs(from) * 23. - time * 15.4 + jitter);
    ripple(away * side * 41., .0014 * calm, abs(from) * 41. - time * 22.4 - jitter * 1.7);
    // Rings from single jets, wandering about the places where they land.
    float turn = (floor(atan(p.y, p.x) / 6.2831853 * ${f(SPOUTS / 4)}) + .5) / ${f(SPOUTS / 4)} * 6.2831853;
    for (int i = 0; i < RINGS; i++) {
      float beat = time * 1.11 + turn * 7.3 + float(i) / float(RINGS), id = floor(beat), t = turn + (hash(vec2(id, turn)) - .5) * .3, far = ${f(landing)} + (hash(vec2(turn, id + 3.)) - .4) * .4;
      ring(p - vec2(cos(t), sin(t)) * far, fract(beat) * .9, .010);
    }
    #ifdef FINE
      // Stray drops, one to a cell, wherever the spray reaches.
      vec2 cell = floor(p / .34), in_ = p / .34 - cell; float beat = time * .8 + hash(cell) * 9., q = hash(cell + floor(beat) * 7.1), edge = min(min(in_.x, 1. - in_.x), min(in_.y, 1. - in_.y));
      ring((in_ - .3 - .4 * vec2(q, fract(q * 57.))) * .34, fract(beat) * .5, .005 * step(.45, fract(q * 91.)) * smoothstep(2.7, 1.3, r) * smoothstep(0., .12, edge));
    #endif
  }
  /** Small square glass tiles in uneven blues, paler grout between them. */
  vec3 tiles(vec2 at, float wide) {
    vec2 g = at / .1, id = floor(g), e = abs(fract(g) - .5); float px = wide / .1, near = 1. - smoothstep(.3, 1.1, px), h = hash(id);
    float grout = smoothstep(.462 - px * .5, .478 + px * .5, max(e.x, e.y));
    vec3 c = mix(vec3(.016, .21, .37), vec3(.035, .36, .48), h); c = mix(c, vec3(.010, .12, .27), step(.9, h)); c = mix(vec3(.025, .28, .42), c, near);
    return mix(c, vec3(.10, .38, .47), mix(.12, grout, near));
  }
  void main() {
    vec3 toEye = cameraPosition - uCentre - vAt, v = normalize(toEye); vec2 p = vAt.xz;
    // Smoothed edges ask about points just past the rim. Held inside it, or the way to the wall turns negative and the light grows without end.
    p *= min(1., ${f(basin.radius - 0.001)} / max(length(p), 1e-4)); float r = length(p);
    pixel = length(fwidth(p)) * .7;
    vec3 lamp = lampLight(vAt + uCentre), down = refract(-uSun, vec3(0., 1., 0.), .7519);
    float open = stone(vAt + vec3(0., .004, 0.), uSun) > 99. ? 1. : 0.;
    float churn = texture2D(uNoise, p * 1.3 + vec2(time * .05, -time * .037)).r, bubbles = texture2D(uNoise, p * 1.9 + p / (r + .1) * (churn * .1 - time * .02)).g;
    disturb(p);
    // Broken water where the jets come down has no clean ripples left, only chop and froth.
    float patchy = texture2D(uNoise, p * .8 - time * vec2(.09, .06)).r, land = r - ${f(landing)} - (patchy - .5) * .35, zone = exp(-land * land * 22.);
    slope += (vec2(texture2D(uNoise, p * 2.1 + time * vec2(.21, .13)).r, texture2D(uNoise, p * 2.1 + vec2(.37, .61) - time * vec2(.17, .2)).r) - .5) * zone * 1.1;
    float foam = smoothstep(.55, 1.45, zone * .95 + (churn - .5) * 2. * smoothstep(0., .2, zone)) * .85 + smoothstep(.62, .8, churn) * exp(-abs(land) * 2.6) * .45 + exp(-pow((r - ${f(basin.radius)}) * 40., 2.)) * .1 * churn;
    vec3 n = normalize(vec3(-slope.x, 1., -slope.y)), go = refract(-v, n, .7519);
    // Follow the bent sight line to the floor, the wall or the foot of the column.
    float a = dot(go.xz, go.xz) + 1e-6, b = dot(p, go.xz), wall = (-b + sqrt(max(0., b * b - a * (r * r - ${f(basin.radius ** 2)})))) / a, bottom = ${f(basin.level - basin.floor)} / max(-go.y, .05);
    float foot = drum(vAt, go, .4, 0., 2.), path = max(0., min(min(wall, bottom), foot)); vec3 at = vAt + go * path; float deep = ${f(basin.level)} - at.y, wide = pixel * (1. + deep);
    float round = atan(at.z, at.x) * ${f(basin.radius)}, up = 1.; vec3 paint = tiles(at.xz, wide);
    if (path == wall) { paint = tiles(vec2(round, at.y), wide); up = .45; }
    if (path == foot) { paint = vec3(.27, .29, .27) * (.7 + .5 * texture2D(uNoise, vec2(round, at.y) * .7).r); up = .5; }
    else paint *= .8 + .35 * texture2D(uNoise, at.xz * .31).a;
    // Trace the sun back to the surface: where ripples focus it the floor is bright, between them it is dim.
    vec2 s = at.xz + down.xz / down.y * deep, over = s + uSun.xz / uSun.y * ${f(basin.top - basin.level)};
    float sunny = 1. - smoothstep(${f(basin.radius - 0.06)}, ${f(basin.radius + 0.05)}, length(over));
    #ifdef FINE
      disturb(s);
      vec2 off = s + slope * .22; sunny *= stone(vec3(off.x, ${f(basin.level)}, off.y), uSun) > 99. ? 1. : .06;
    #else
      sunny *= open;
    #endif
    vec3 q = bend * deep * .52; float web = min(1. / (abs((1. + q.x) * (1. + q.z) - q.y * q.y) + .15), 6.) * .84;
    vec3 bright = uSunLight * .3183 * max(uSun.y, .2) * sunny * mix(1., web, smoothstep(.02, .2, deep)) * up + uAmbient * mix(.55, .95, up) * (1. - .45 * smoothstep(2.9, 3.44, length(at.xz))) + lamp * .8;
    vec3 seen = paint * bright * exp(-(path + deep / max(uSun.y, .3)) * vec3(.62, .14, .075));
    // A little light scattered back by the water itself.
    seen += vec3(.008, .040, .055) * (uSunLight * .3183 * open + uAmbient + lamp * .6) * (1. - exp(-path * 1.4));
    vec3 back = reflect(-v, n); back.y = abs(back.y); back = normalize(back + vec3(0., .01, 0.));
    float fresnel = .02 + .98 * pow(1. - max(dot(n, v), 0.), 5.);
    vec3 mirror = mirrored(vAt, back);
    if (stone(vAt + vec3(0., .003, 0.), back) < 99.) mirror = vec3(.30, .31, .28) * (uSunLight * .12 + uAmbient * .6 + lamp * .7);
    #ifdef FINE
      // The falling water, upside down in the pool.
      float veil = drum(vAt, back, ${f(landing * 0.94)}, .6, 2.25); vec3 hung = vAt + back * min(veil, 99.);
      if (veil < 99.) mirror = mix(mirror, uSunLight * .2 + uAmbient + lamp, .55 * smoothstep(.42, .68, texture2D(uNoise, vec2(atan(hung.z, hung.x) * 2.0690, hung.y * .25 + time * .9)).b));
    #endif
    vec3 c = mix(seen, mirror, fresnel);
    // The sun on the ripples. Far off, one pixel holds many of them, so the glint is wider and softer.
    float rough = mix(900., 60., smoothstep(.002, .05, pixel));
    c += uSunLight * open * min(pow(max(dot(back, uSun), 0.), rough) * rough * .012, 7.) * (fresnel * 6. + .1);
    foam *= mix(smoothstep(.62, .2, bubbles - foam * .3), .62, smoothstep(.01, .04, pixel));
    c = mix(c, vec3(.62, .68, .72) * (uSunLight * .3183 * (.25 + .75 * uSun.y) * mix(.12, 1., open) + uAmbient + lamp), clamp(foam, 0., .92));
    c = clamp(c, 0., 24.);
    gl_FragColor = vec4(c, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const skirtVertex = /* glsl */ `
  attribute vec3 face; attribute float falls; varying vec4 vWay; varying vec3 vAt, vFace; uniform float time;
  void main() {
    vec3 at = position; vFace = face;
    if (falls > .5) {
      // position.x is the turn, position.y counts down the fall from 0 to 1.
      float turn = position.x, age = position.y * ${f(skirt.time)}, birth = time - age;
      // Slow swells leave the bowl and ride down with the water that carried them.
      float sway = (sin(turn * 7. + birth * 5.1) + sin(turn * 13. - birth * 7.7) * .6 + sin(turn * 29. + birth * 11.3) * .35) * .035 * position.y, r = ${f(skirt.lip)} + ${f(skirt.out)} * age * (1. + sway * 3.) + sway * .4;
      vec2 way = vec2(cos(turn), sin(turn)); float drop = ${f(GRAVITY)} * age - ${f(skirt.up)};
      at = vec3(way.x * r, ${f(skirt.y)} + ${f(skirt.up)} * age - ${f(GRAVITY / 2)} * age * age, way.y * r);
      vFace = normalize(vec3(way.x * drop, ${f(skirt.out)}, way.y * drop)); vWay = vec4(turn / 6.2831853, position.y, birth, 1.);
    } else vWay = vec4(atan(at.z, at.x) / 6.2831853, at.y, time, 0.);
    vAt = at; gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
  }`

const skirtFragment = /* glsl */ `
  varying vec4 vWay; varying vec3 vAt, vFace;
  ${light}
  void main() {
    vec3 v = normalize(cameraPosition - uCentre - vAt), n = normalize(vFace), lamp = lampLight(vAt + uCentre); if (dot(n, v) < 0.) n = -n;
    float sunny = stone(vAt + uSun * .03, uSun) > 99. ? 1. : .1, aerated, body;
    if (vWay.w > .5) {
      // The pattern is fixed to the moment the water left the bowl, so gravity stretches it by itself.
      float s = vWay.y, broad = texture2D(uNoise, vec2(vWay.x * 3., vWay.z * .35)).r, strand = texture2D(uNoise, vec2(vWay.x * 6., vWay.z * .8)).b, fine = texture2D(uNoise, vec2(vWay.x * 17., vWay.z * .9)).b;
      float hole = .5 + .5 * cos(vWay.x * ${f(SPOUTS * 2 * Math.PI)} + broad * 2.2);
      // Fast water is thin water. As the skirt thins, surface tension tears it and pulls it into strands.
      float tear = mix(.06, .62, pow(s, .55)); body = smoothstep(tear - .10, tear + .12, strand * .75 + hole * .30 + broad * .3 - .26);
      aerated = .12 + smoothstep(.1, .8, s) * .4 + smoothstep(.52, .8, fine) * .35;
      body *= mix(.8, .3 + smoothstep(.35, .65, fine) * .5, smoothstep(.05, .4, s)) * smoothstep(1., .92, s);
      n = normalize(n + vec3(-n.z, 0., n.x) * (fine - .5) * 1.8 + vec3(0., (strand - .5) * 1.1, 0.));
    } else {
      // A film running down stone: hardly any colour, all shine.
      float strand = texture2D(uNoise, vec2(vWay.x * 4., vWay.y * .35 + vWay.z * .42)).b, fine = texture2D(uNoise, vec2(vWay.x * 3., vWay.y * .8 + vWay.z * .66)).r;
      n = normalize(n + vec3(-n.z, 0., n.x) * (strand - .5) * 1.5 + vec3(0., (fine - .5) * .9, 0.)); body = .55 * smoothstep(.3, .6, texture2D(uNoise, vec2(vWay.x * 4., vWay.z * .02)).r + .1); aerated = smoothstep(.62, .8, strand) * .12;
    }
    #ifdef FINE
      if (vWay.w < .5 && length(vAt.xz) > 3.) {
        // The coping: puddled splashes that lie flat and mirror the sky, ending in uneven edges.
        float pool = texture2D(uNoise, vAt.xz * .9).r, out_ = length(vAt.xz) - 3.44;
        n = normalize(mix(vec3(0., 1., 0.), normalize(vec3(-vAt.x, 3., -vAt.z)), smoothstep(.06, 0., out_)) + vec3(texture2D(uNoise, vAt.xz * 2.3).b - .5, 0., texture2D(uNoise, vAt.zx * 2.3).b - .5) * .3); aerated = 0.; body = smoothstep(.46, .54, pool + .16 - out_ * 1.4);
      }
    #endif
    float fresnel = .03 + .97 * pow(1. - max(dot(n, v), 0.), 5.), through = pow(max(dot(-v, uSun), 0.), 5.); vec3 back = reflect(-v, n), around = uSunLight * .2 + uAmbient;
    vec3 mirror = mix(back.y > 0. ? skyTone(back) : vec3(.04, .12, .16) * around, vec3(.12, .15, .06) * around, smoothstep(.3, .05, back.y) * step(0., back.y) * .7) + lamp * .12;
    vec3 white = vec3(.92, .96, 1.) * (uSunLight * .3183 * (.45 + through * 2.2) * sunny + uAmbient * 1.05 + lamp * .85);
    float glint = min(pow(max(dot(back, uSun), 0.), 180.) * 3.5, 3.) * sunny, shine = clamp(fresnel * 1.6 + .10, 0., 1.); aerated = clamp(aerated, 0., .9);
    gl_FragColor = vec4(mix(mirror, white, aerated / (aerated + shine)) + uSunLight * glint, clamp(body * (aerated + shine * .8 + glint), 0., .95));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const jetVertex = /* glsl */ `
  attribute vec3 aFrom, aGo; attribute vec4 aJet; varying vec4 vJet; varying vec3 vAt, vSide; varying float vThin; uniform vec2 uView;
  uniform float time; uniform vec3 uCentre;
  void main() {
    float age = position.y * aJet.x, birth = time - age;
    // The pump never holds quite still, and what left the hole early keeps the speed it had.
    float push = 1. + .05 * sin(birth * 6.3 + aJet.z * 9.) + .035 * sin(birth * 17. + aJet.z * 31.);
    vec3 go = aGo * push, at = aFrom + go * age - vec3(0., ${f(GRAVITY / 2)} * age * age, 0.), speed = go - vec3(0., ${f(GRAVITY)} * age, 0.);
    vec3 side = normalize(cross(speed, normalize(cameraPosition - uCentre - at)));
    float wide = aJet.y * (1. + .7 * position.y), pixel = 1.3 * -(modelViewMatrix * vec4(at, 1.)).z / (projectionMatrix[1][1] * uView.y * .5), shown = max(wide, pixel);
    vThin = wide / shown; at += side * position.x * shown * .5; vAt = at; vSide = side; vJet = vec4(position.x, age / aJet.w, birth, aJet.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
  }`

const jetFragment = /* glsl */ `
  varying vec4 vJet; varying vec3 vAt, vSide; varying float vThin;
  ${light}
  void main() {
    // Smooth rod, then pinched rod, then a string of beads.
    float pinch = texture2D(uNoise, vec2(vJet.w, vJet.z * 3.1)).b, broken = smoothstep(.35, 1.1, vJet.y), wide = mix(1., smoothstep(.36, .66, pinch) * .8, broken), x = vJet.x / max(wide, .02);
    if (abs(x) > 1. || wide < .12) discard;
    vec3 v = normalize(cameraPosition - uCentre - vAt), lamp = lampLight(vAt + uCentre), n = normalize(vSide * x + v * sqrt(1. - x * x)), back = reflect(-v, n), bent = refract(-v, n, .75), around = uSunLight * .2 + uAmbient;
    float fresnel = .05 + .95 * pow(1. - max(dot(n, v), 0.), 3.), through = pow(max(dot(-v, uSun), 0.), 5.), sunny = stone(vAt + uSun * .03, uSun) > 99. ? 1. : .15;
    vec3 clear = bent.y > 0. ? skyTone(bent) : vec3(.10, .16, .12) * around, white = vec3(.93, .97, 1.) * (uSunLight * .3183 * (.5 + through * 2.4) * sunny + uAmbient * 1.1 + lamp * .9);
    vec3 c = mix(mix(clear, back.y > 0. ? skyTone(back) : clear, fresnel), white, .22 + .34 * broken) + uSunLight * min(pow(max(dot(back, uSun), 0.), 60.) * 1.4, 2.) * sunny;
    gl_FragColor = vec4(c, vThin * mix(.6, .7, broken) * smoothstep(1., .45, abs(x)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const dropVertex = /* glsl */ `
  attribute vec3 aFrom, aGo; attribute vec4 aDrop; attribute float aStray; varying vec2 vUv; varying float vShow; varying vec3 vLight; uniform vec2 uView;
  ${light}
  void main() {
    float beat = time / aDrop.x + aDrop.z, id = floor(beat), age = fract(beat) * aDrop.x; vUv = position.xy;
    // Each launch differs a little from the one before.
    vec3 odd = fract(sin(vec3(id + aDrop.z * 71., id * 1.7 + aDrop.z * 113., id * 2.3 + aDrop.z * 37.)) * 43758.5453) - .5, go = aGo + odd * aStray;
    vec3 at = aFrom + go * age - vec3(0., ${f(GRAVITY / 2)} * age * age, 0.), speed = go - vec3(0., ${f(GRAVITY)} * age, 0.);
    vec4 mv = modelViewMatrix * vec4(at, 1.);
    float size = aDrop.y * (.7 + .6 * fract(odd.x * 9.1)), pixel = -mv.z / (projectionMatrix[1][1] * uView.y * .5), shown = max(size, pixel * 1.25);
    // The eye, like a camera, sees about a sixtieth of a second of movement.
    vec3 drift = mat3(modelViewMatrix) * speed / 60.; float along = length(drift.xy); vec2 way = along > 1e-5 ? drift.xy / along : vec2(0., 1.);
    float tall = shown + along; mv.xy += (way * position.y * tall + vec2(-way.y, way.x) * position.x * shown) * .5;
    vShow = min(1., size / shown * 1.5) * min(1., shown / tall * 2.6) * step(aDrop.w, age);
    if (at.y < ${f(basin.level)} && age > .04) vShow = 0.;
    vec3 v = normalize(cameraPosition - uCentre - at); float toward = max(dot(-v, uSun), 0.);
    vLight = vec3(.95, .98, 1.) * (uSunLight * .3183 * (.55 + 3.2 * pow(toward, 6.)) * (stone(at, uSun) > 99. ? 1. : .12) + uAmbient * 1.15 + lampLight(at + uCentre) * 1.1);
    gl_Position = vShow <= .003 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
  }`

const dropFragment = /* glsl */ `
  varying vec2 vUv; varying float vShow; varying vec3 vLight;
  void main() {
    float r = dot(vUv, vUv); if (r > 1.) discard;
    // Brighter at the edge than the middle: a drop is a tiny lens that turns the sky upside down.
    gl_FragColor = vec4(vLight * (.72 + .5 * r), vShow * smoothstep(1., .45, r));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const mistVertex = /* glsl */ `
  attribute vec4 aPuff; varying vec2 vUv; varying float vShow, vSeed, vOver; varying vec3 vLight;
  ${light}
  void main() {
    float beat = time / 2.6 + aPuff.w, age = fract(beat), size = .2 + age * .45; vUv = position.xy; vSeed = aPuff.w + floor(beat) * .37;
    vec3 at = aPuff.xyz; at.xz *= 1. + age * .2; at += vec3(.3, .28, .1) * age * (.5 + aPuff.w);
    vec4 mv = modelViewMatrix * vec4(at, 1.); mv.xy += position.xy * size;
    // Soft particles: a puff thins out before it touches the water, so no straight edge shows where they meet.
    vOver = at.y + (viewMatrix[1][0] * position.x + viewMatrix[1][1] * position.y) * size - ${f(basin.level)};
    vec3 v = normalize(cameraPosition - uCentre - at);
    vLight = vec3(.95, .98, 1.) * (uSunLight * .3183 * (.35 + 2.6 * pow(max(dot(-v, uSun), 0.), 4.)) + uAmbient + lampLight(at + uCentre));
    vShow = smoothstep(0., .25, age) * smoothstep(1., .35, age) * smoothstep(.6, 2.2, -mv.z); gl_Position = projectionMatrix * mv;
  }`

const mistFragment = /* glsl */ `
  varying vec2 vUv; varying float vShow, vSeed, vOver; varying vec3 vLight; uniform sampler2D uNoise;
  void main() {
    gl_FragColor = vec4(vLight, smoothstep(1., .1, length(vUv)) * smoothstep(.25, .8, texture2D(uNoise, vUv * .22 + vSeed).r) * smoothstep(0., .22, vOver) * vShow * .2);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

const random = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }

/** Rows and columns of points, joined up. */
function grid(across: number, down: number, base: number, index: number[]) {
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) { const a = base + j * (across + 1) + i, b = a + across + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
}

/** The colour of every pixel is worked out on its own, so a flat ring is enough. The hole keeps it out of the column. */
function standingWater() {
  const g = new BufferGeometry(), position: number[] = [], index: number[] = [], sides = 128
  for (const r of [0.37, basin.radius + 0.025]) for (let i = 0; i <= sides; i++) { const a = i / sides * Math.PI * 2; position.push(Math.cos(a) * r, basin.level, Math.sin(a) * r) }
  grid(sides, 1, 0, index)
  g.setAttribute('position', new Float32BufferAttribute(position, 3)); g.setIndex(index)
  return g
}

function skirtAndFilm(fine: boolean) {
  const g = new BufferGeometry(), position: number[] = [], face: number[] = [], falls: number[] = [], index: number[] = [], around = fine ? 44 : 28, across = fine ? 132 : 88, down = fine ? 12 : 8
  for (const skin of wetSkin) {
    grid(around, skin.length - 1, falls.length, index)
    skin.forEach(([r, y], j) => {
      const [r0, y0] = skin[Math.max(0, j - 1)], [r1, y1] = skin[Math.min(skin.length - 1, j + 1)], l = Math.hypot(r1 - r0, y1 - y0)
      for (let i = 0; i <= around; i++) { const a = i / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); position.push(c * r, y, s * r); face.push(c * (y0 - y1) / l, (r1 - r0) / l, s * (y0 - y1) / l); falls.push(0) }
    })
  }
  grid(across, down, falls.length, index)
  for (let j = 0; j <= down; j++) for (let i = 0; i <= across; i++) { position.push(i / across * Math.PI * 2, j / down, 0); face.push(0, 1, 0); falls.push(1) }
  g.setAttribute('position', new Float32BufferAttribute(position, 3)); g.setAttribute('face', new Float32BufferAttribute(face, 3)); g.setAttribute('falls', new Float32BufferAttribute(falls, 1)); g.setIndex(index)
  return g
}

function instanced(corners: number[], index: number[], data: Record<string, [size: number, values: number[]]>) {
  const g = new InstancedBufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(corners, 3)); g.setIndex(index)
  for (const [name, [size, values]] of Object.entries(data)) { g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(values), size)); g.instanceCount = values.length / size }
  return g
}
const quad = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], quadIndex = [0, 1, 2, 0, 2, 3]
/** Width of one jet as it leaves the bowl. */
const JET = 0.012
/** Falling water keeps speeding up, so the speed that matters is the one half-way down. */
const parting = (t: (typeof spouts)[number]) => breakAge(JET, Math.hypot(t.go[0], t.go[2], GRAVITY * t.time / 2))

function jets(steps: number) {
  const corners: number[] = [], index: number[] = []
  for (let i = 0; i <= steps; i++) corners.push(-1, i / steps, 0, 1, i / steps, 0)
  for (let i = 0; i < steps; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  return instanced(corners, index, {
    aFrom: [3, spouts.flatMap((t) => t.from)], aGo: [3, spouts.flatMap((t) => t.go)], aJet: [4, spouts.flatMap((t, i) => [t.time, JET * (0.7 + random(i, 2) * 0.7), random(i, 1), Math.min(parting(t), t.time * 0.7)])],
  })
}

/** Loose drops, shared out between the breaking jets and the splashes where they land. */
function drops(count: number) {
  const from: number[] = [], go: number[] = [], drop: number[] = [], stray: number[] = []
  for (let i = 0; i < count; i++) {
    const t = spouts[i % SPOUTS], seed = random(i, 3), size = 0.0035 + random(i, 4) ** 2 * 0.0065
    if (random(i, 1) < 0.6) {
      from.push(...t.from); go.push(...t.go); drop.push(t.time * 1.03, size * 1.1, seed, Math.min(parting(t), t.time * 0.7) * (0.3 + random(i, 5))); stray.push(0.1 + random(i, 6) ** 2 * 0.4)
    } else {
      // Thrown up where a jet lands, mostly outward.
      const a = Math.atan2(t.go[2], t.go[0]) + (random(i, 6) - 0.5) * 0.1, r = Math.hypot(t.from[0] + t.go[0] * t.time, t.from[2] + t.go[2] * t.time), up = 0.5 + random(i, 7) ** 2 * 1.5, out = (random(i, 8) - 0.35) * 0.9, turn = (random(i, 9) - 0.5) * 0.7, c = Math.cos(a), s = Math.sin(a)
      from.push(c * r, basin.level + 0.004, s * r); go.push(c * out - s * turn, up, s * out + c * turn); drop.push(2 * up / GRAVITY, size * 0.8, seed, 0); stray.push(0.25)
    }
  }
  return instanced(quad, quadIndex, { aFrom: [3, from], aGo: [3, go], aDrop: [4, drop], aStray: [1, stray] })
}

const mist = (count: number) => instanced(quad, quadIndex, {
  aPuff: [4, Array.from({ length: count }, (_, i) => { const a = i * 2.39996; return [Math.cos(a) * landing, basin.level + 0.1 + random(i, 1) * 0.2, Math.sin(a) * landing, random(i, 2)] }).flat()],
})

/** The lights and the sky the campus is using now. They change with the hour and are replaced when graphics change. */
function findLight(scene: Scene) {
  let sun: DirectionalLight | undefined, fill: HemisphereLight | undefined, sky: Mesh | undefined
  scene.traverse((o) => {
    if ((o as DirectionalLight).isDirectionalLight) sun ??= o as DirectionalLight
    else if ((o as HemisphereLight).isHemisphereLight) fill ??= o as HemisphereLight
    else { const u = ((o as Mesh).material as ShaderMaterial | undefined)?.uniforms; if (u?.uZenith && u.uStorm) sky ??= o as Mesh }
  })
  return sun && fill && sky ? { sun, fill, uniforms: (sky.material as ShaderMaterial).uniforms, owner: sky as Object3D } : null
}

const tint = new Color(), skyNames = ['uSun', 'uZenith', 'uHorizon', 'uGlow', 'uNight', 'uClouds']

class Fountain extends Group {
  private readonly uniforms: Record<string, IUniform>
  private readonly moving: Mesh[] = []
  private readonly materials: ShaderMaterial[] = []
  private readonly noise: DataTexture
  private found: ReturnType<typeof findLight> = null

  constructor([x, z]: [number, number], detail: 'plain' | 'full' | 'best') {
    super()
    const fine = detail !== 'plain', best = detail === 'best'
    this.position.set(x, 0, z)
    this.noise = noiseTile(fine ? 256 : 128)
    this.uniforms = {
      ...lampUniforms, time: { value: 0 }, uCentre: { value: this.position }, uNoise: { value: this.noise }, uView: { value: new Vector2(1, 720) }, uSunLight: { value: new Color() }, uAmbient: { value: new Color() },
      uSun: { value: new Vector3(0, 1, 0) }, uZenith: { value: new Color() }, uHorizon: { value: new Color() }, uGlow: { value: new Color() }, uNight: { value: 0 }, uClouds: { value: null as Texture | null },
    }
    const add = (name: string, geometry: BufferGeometry, vertexShader: string, fragmentShader: string, order: number) => {
      const falls = order > 0, material = new ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, defines: { RINGS: fine ? 3 : 1, ...(fine && { FINE: 1 }) }, transparent: falls, depthWrite: !falls, side: DoubleSide })
      const mesh = new Mesh(geometry, material)
      // The shaders move every point, so the space they stay inside is given by hand.
      geometry.boundingSphere = new Sphere(new Vector3(0, 1.4, 0), 3.7)
      mesh.name = `fountain-${name}`; mesh.renderOrder = order
      this.materials.push(material)
      if (falls) this.moving.push(mesh)
      this.add(mesh)
    }
    add('water', standingWater(), waterVertex, waterFragment, 0)
    add('skirt', skirtAndFilm(fine), skirtVertex, skirtFragment, 1)
    add('jets', jets(fine ? 24 : 16), jetVertex, jetFragment, 2)
    add('drops', drops(best ? 2000 : fine ? 1300 : 480), dropVertex, dropFragment, 2)
    if (fine) add('mist', mist(best ? 34 : 20), mistVertex, mistFragment, 3)
  }

  update(time: number, scene: Scene, away: number, height: number) {
    const u = this.uniforms
    u.time.value = time
    u.uView.value.y = height
    // From far off only the pool can be made out.
    for (const mesh of this.moving) mesh.visible = away < 170
    if (!this.found?.owner.parent?.parent) {
      this.found = findLight(scene)
      if (!this.found) return
      for (const { uniforms } of this.materials) for (const name of skyNames) uniforms[name] = this.found.uniforms[name]
    }
    const { sun, fill } = this.found
    u.uSunLight.value.copy(sun.color).multiplyScalar(sun.intensity)
    // Skylight from above, a little of what the ground throws back.
    u.uAmbient.value.copy(fill.color).multiplyScalar(0.8).add(tint.copy(fill.groundColor).multiplyScalar(0.2)).multiplyScalar(fill.intensity / Math.PI * 1.35)
  }

  dispose() {
    this.noise.dispose()
    this.materials.forEach((m) => m.dispose())
    for (const child of this.children) (child as Mesh).geometry.dispose()
  }
}

export function FountainWater({ model, animated, plain, best }: { model: BuildingModel; animated: boolean; plain: boolean; best: boolean }) {
  const fountain = useMemo(() => new Fountain(model.center as [number, number], plain ? 'plain' : best ? 'best' : 'full'), [model, plain, best])
  useEffect(() => () => fountain.dispose(), [fountain])
  useFrame(({ clock, camera, gl, scene }) => fountain.update(animated ? clock.elapsedTime : 0, scene, camera.position.distanceTo(fountain.position), gl.domElement.height))
  return <primitive object={fountain} dispose={null} />
}
