import { useEffect, useMemo, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import { CanvasTexture, CustomBlending, LinearFilter, OneMinusSrcAlphaFactor, ShaderMaterial, ZeroFactor } from 'three';
import { coverMask } from './scenery-cover';

/** Put inside a model's Canvas: after the model is drawn, it erases the parts that scenery stands in front of. */
export function SceneryCut({ wrapper, size }: { wrapper: RefObject<HTMLDivElement | null>; size: number }) {
  const invalidate = useThree(s => s.invalidate);
  const material = useMemo(() => new ShaderMaterial({
    uniforms: { mask: { value: null as CanvasTexture | null } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D mask; varying vec2 vUv; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, texture2D(mask, vUv).a); }',
    transparent: true, depthTest: false, depthWrite: false, visible: false,
    // Keeps what is already drawn only where the mask is clear.
    blending: CustomBlending, blendSrc: ZeroFactor, blendDst: OneMinusSrcAlphaFactor,
  }), []);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(() => {
    const element = wrapper.current;
    if (!element) return;
    const mask = coverMask(element, size);
    const texture = new CanvasTexture(mask.canvas);
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    const refresh = () => { texture.needsUpdate = true; invalidate(); };
    material.uniforms['mask'] = { value: texture };
    material.visible = true;
    mask.listeners.add(refresh);
    refresh();
    return () => { mask.listeners.delete(refresh); material.visible = false; texture.dispose(); };
  }, [wrapper, size, material, invalidate]);
  return (
    <mesh renderOrder={999} frustumCulled={false} material={material}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
