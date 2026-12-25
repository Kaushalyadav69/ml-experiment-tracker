// A glass ball with glowing smoke inside. Each pixel bends at the glass, walks through the inside and adds up what it meets.
import * as THREE from 'three';
import { cloud } from './cloud';

let noise: THREE.Data3DTexture | null = null;

export function orb(color: string, time: THREE.IUniform, day: THREE.IUniform, detail = 22) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { noise: { value: noise ??= cloud() }, color: { value: new THREE.Color(color) }, time, day, seed: { value: color.charCodeAt(1) + color.charCodeAt(3) * 0.7 } },
    vertexShader: `varying vec3 at, eye;
void main() { at = position; eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 at, eye; uniform vec3 color; uniform float time, day, seed; uniform sampler3D noise;
float thick(vec3 p) {
  float r = length(p), turn = time * 0.35 + r * 2.4, c = cos(turn), s = sin(turn); vec3 q = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) + seed; // it swirls, faster near the middle
  float n = texture(noise, q * 0.3 + vec3(0, time * 0.03, 0)).r * 0.62 + texture(noise, q * 0.83 - vec3(0, time * 0.05, 0)).r * 0.38;
  return smoothstep(0.36, 0.76, n + (0.7 - r) * 0.42) * smoothstep(0.97, 0.74, r);
}
float lamp(vec3 r, vec3 at, vec3 side, vec2 size) { // a soft rectangular studio light, seen in the glass
  vec3 up = cross(at, side); float front = dot(r, at); vec2 q = abs(vec2(dot(r, side), dot(r, up)) / max(front, 0.01)) - size;
  return step(0.0, front) * smoothstep(0.07, -0.05, max(q.x, q.y));
}
void main() {
  vec3 look = normalize(at - eye); float b = dot(eye, look), h = b * b - dot(eye, eye) + 1.0; if (h <= 0.0) discard;
  h = sqrt(h); vec3 skin = eye + look * (-b - h), dir = refract(look, skin, 0.8); float through = -2.0 * dot(skin, dir), stepSize = through / float(${detail});
  vec3 light = vec3(0.0), deep = pow(color, vec3(1.35)), sun = normalize(vec3(-0.6, 0.65, 0.1)); float clear = 1.0;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < ${detail}; i++) {
    vec3 p = skin + dir * ((float(i) + jitter) * stepSize); float d = thick(p); if (d < 0.004) continue;
    float r = length(p), shade = exp(-thick(p + sun * 0.26) * 2.6), a = 1.0 - exp(-d * stepSize * 7.5);
    vec3 fire = mix(deep * 0.9, color * 1.6 + 0.12, smoothstep(0.75, 0.1, r)) + (color * 0.6 + 0.4) * 3.2 * exp(-r * r * 14.0);
    vec3 cloud = (color * 1.05 + 0.04) * (0.4 + 0.75 * shade);
    light += clear * a * mix(fire * (0.45 + 0.75 * shade) * 1.5, cloud + fire * 0.16, day); clear *= 1.0 - a;
    if (clear < 0.02) break;
  }
  // the glass: tinted, darker where you look through more of it, with studio lights on its surface
  float rim = clamp(1.0 - h, 0.0, 1.0), facing = pow(rim, 3.2); vec3 mirror = reflect(look, skin), back = skin + dir * through;
  vec3 tint = mix(color * 0.1 + 0.006, color * 0.5 + 0.2, day) * (1.0 - 0.62 * smoothstep(0.55, 0.98, rim) * day);
  float body = mix(0.16 + 0.5 * facing, 0.2 + 0.7 * smoothstep(0.35, 1.0, rim), day);
  light += clear * body * tint; clear *= 1.0 - body;
  light += (color * 0.8 + 0.2) * pow(max(0.0, dot(back, -sun)), 7.0) * mix(0.5, 0.6, day);               // light gathered on the far side
  light += (color * 0.55 + 0.35) * facing * mix(0.5, 0.12, day);                                            // bright skin at the rim
  float shine = lamp(mirror, normalize(vec3(-0.55, 0.62, 0.56)), normalize(vec3(0.71, 0.0, 0.7)), vec2(0.3, 0.42)) * 0.85 + lamp(mirror, normalize(vec3(0.8, -0.32, 0.5)), normalize(vec3(0.53, 0.0, -0.85)), vec2(0.09, 0.7)) * 0.3 + smoothstep(0.1, 0.95, mirror.y) * 0.1 * (0.4 + facing);
  light += vec3(shine) * mix(0.8, 1.1, day); clear *= 1.0 - min(1.0, shine * 0.8);
  float whole = smoothstep(0.0, 0.16, h), solid = clamp(1.0 - clear, 0.02, 1.0) ; // smooth outline
  gl_FragColor = vec4(light / solid, 1.0); // colours are corrected first and faded after, or thin smoke turns white
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * solid, solid) * whole;
}`,
  });
}
