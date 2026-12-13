import * as THREE from 'three';
import { dreamFxUniforms } from '../builders/buildingBuilders';
import { withCloudShadow } from './cloudShadow';
import { filmGlowFx, markFilmEmitter } from './filmGlow';
import { withMaterialShimmer } from './materialShimmer';

let shell: THREE.MeshStandardMaterial | undefined;
/** Pearl ceramic. Keep the scene lighting and make the lower part cooler. */
export function pearlShell(): THREE.MeshStandardMaterial {
  if (shell) return shell;
  const mat = withMaterialShimmer(withCloudShadow(new THREE.MeshStandardMaterial({
    color: 0xfff6f2, roughness: 0.32, metalness: 0.08
  })), 'ceramic');
  const previous = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    previous.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      float heightTint = smoothstep(0.0, 0.93, inverseTransformDirection(normalize(vNormal), viewMatrix).y);
      diffuseColor.rgb *= mix(vec3(0.51, 0.42, 0.88), vec3(0.99, 0.93, 1.0), heightTint);
    `);
  };
  mat.customProgramCacheKey = () => key() + '|observatory-pearl';
  return shell = mat;
}

let moon: THREE.MeshStandardMaterial | undefined;
export function crescentLight(): THREE.MeshStandardMaterial {
  if (moon) return moon;
  moon = new THREE.MeshStandardMaterial({
    color: 0xffe6bd, roughness: 0.38, emissive: 0xffcd86, emissiveIntensity: 0.85
  });
  moon.onBeforeCompile = shader => {
    shader.uniforms.uGlow = dreamFxUniforms.uGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        totalEmissiveRadiance *= 0.28 + 0.96 * uGlow;
      `);
    markFilmEmitter(shader);
  };
  return moon;
}

let stars: THREE.ShaderMaterial | undefined;
/** A recessed inner sky. Project onto a polar chart to avoid an azimuth seam. */
export function starVault(): THREE.ShaderMaterial {
  return stars ??= new THREE.ShaderMaterial({
    uniforms: {
      uTime: dreamFxUniforms.uTime, uGlow: dreamFxUniforms.uGlow, uFilmGlow: filmGlowFx.uFilmGlow
    },
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uGlow;
      uniform bool uFilmGlow;
      varying vec3 vLocal;
      void main() {
        vec3 n = normalize(vLocal);
        float a = uTime * 0.038;
        vec2 p = mat2(cos(a), sin(a), -sin(a), cos(a)) * n.xz / (0.95 + n.y);
        float veil = exp(-7.0 * abs(p.y + 0.36 * sin(4.0 * p.x)));
        vec3 sky = mix(vec3(0.019, 0.022, 0.095), vec3(0.13, 0.16, 0.46), veil);
        sky += vec3(0.14, 0.04, 0.16) * (1.0 - n.y);
        vec2 grid = p * 9.0;
        vec2 cell = floor(grid);
        float h = fract(sin(dot(cell, vec2(41.8, 78.9))) * 1387.4);
        vec2 shift = vec2(h, fract(h * 31.7)) * 0.54 + 0.23;
        float size = mix(0.035, 0.12, h * h);
        float aa = max(0.024, length(fwidth(grid)) * 0.48);
        float star = (1.0 - smoothstep(size - aa, size + aa, length(fract(grid) - shift)))
          * min(1.0, size / aa) * (0.77 + 0.23 * sin(0.75 * uTime + h * 80.0));
        vec3 col = sky + vec3(0.86, 0.91, 1.4) * star * (0.86 + uGlow * 0.6);
        gl_FragColor = vec4(col, uFilmGlow ? 1.0 - star : 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
}
