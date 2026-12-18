import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'

interface MiloOrbSculptureProps {
  mood?: number
  radius?: number
}

const CORE_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`

const CORE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uMood;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float ndotv = max(dot(N, V), 0.0);

    // 1:1 radial emerald-to-mint gradient matching uploaded milo-chatbot-icon.png
    vec3 rimJade    = vec3(0.035, 0.565, 0.408); // #099068
    vec3 midEmerald = mix(vec3(0.086, 0.765, 0.545), vec3(0.11, 0.84, 0.68), uMood);
    vec3 softMint   = vec3(0.388, 0.933, 0.733); // #63eebb
    vec3 glowCore   = vec3(0.84, 0.99, 0.93);

    // Center-lower-right bright mint glow
    vec3 glowDir = normalize(vec3(0.22, -0.24, 0.94));
    float centerGlow = pow(max(dot(N, glowDir), 0.0), 2.4);

    vec3 col = mix(rimJade, midEmerald, smoothstep(0.08, 0.78, ndotv));
    col = mix(col, softMint, centerGlow * 0.72);
    col = mix(col, glowCore, pow(centerGlow, 2.5) * 0.55);

    // Crisp tilted oval specular reflection in upper-left (-25 deg)
    vec3 specN = N;
    float cs = cos(0.44);
    float sn = sin(0.44);
    vec2 rotXY = vec2(specN.x * cs - specN.y * sn, specN.x * sn + specN.y * cs);
    vec2 ovalOffset = (rotXY - vec2(-0.18, 0.28)) / vec2(0.24, 0.14);
    float ovalDist = length(ovalOffset);
    float ovalMask = (1.0 - smoothstep(0.88, 0.96, ovalDist)) * step(0.0, N.z);
    col = mix(col, vec3(0.86, 0.99, 0.94), ovalMask * 0.42);

    // Sharp thin bright-mint inner rim ring (at ~90% radius)
    float ringPos = 1.0 - ndotv;
    float innerRing = smoothstep(0.50, 0.535, ringPos) * (1.0 - smoothstep(0.565, 0.60, ringPos));
    col = mix(col, vec3(0.68, 0.98, 0.86), innerRing * 0.48);

    // Subtle bottom-right deep shadow crescent
    float shadowMask = smoothstep(0.25, 0.85, max(0.0, N.x * 0.6 - N.y * 0.75)) * (1.0 - ndotv);
    col = mix(col, vec3(0.02, 0.24, 0.17), shadowMask * 0.65);

    gl_FragColor = vec4(col, 1.0);
  }
`

const LOBE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    float ndotv = max(dot(N, V), 0.0);
    // Crisp silhouette edge so the overlapping crescent lobes read cleanly in 3D
    float edge = smoothstep(0.0, 0.35, 1.0 - ndotv);
    float alpha = uOpacity * (0.45 + 0.55 * edge);
    gl_FragColor = vec4(uColor, alpha);
  }
`

/**
 * 1:1 3D recreation of the uploaded milo-chatbot-icon.png:
 * - Core sphere with exact emerald->mint radial glow, upper-left tilted oval highlight, & thin inner ring
 * - Two crisp overlapping translucent ellipsoid lobes (upper-right & lower-left crescents)
 * - Bottom-right deep emerald crescent shadow + soft mint outer aura
 */
export function MiloOrbSculpture({ mood = 0, radius = 0.94 }: MiloOrbSculptureProps) {
  const groupRef = useRef<THREE.Group>(null)
  const lobeRightRef = useRef<THREE.Mesh>(null)
  const lobeLeftRef = useRef<THREE.Mesh>(null)
  const auraRef = useRef<THREE.Mesh>(null)

  const coreUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uMood: { value: mood },
    }),
    []
  )

  const lobeRightUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#2dd49f') },
      uOpacity: { value: 0.44 },
    }),
    []
  )

  const lobeLeftUniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color('#6ee7b7') },
      uOpacity: { value: 0.38 },
    }),
    []
  )

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    coreUniforms.uTime.value = t
    coreUniforms.uMood.value = THREE.MathUtils.lerp(
      coreUniforms.uMood.value,
      mood,
      1 - Math.exp(-5 * dt)
    )

    if (lobeRightRef.current) {
      lobeRightRef.current.position.x = radius * 0.13 + Math.sin(t * 1.1) * 0.018
      lobeRightRef.current.position.y = radius * 0.04 + Math.cos(t * 0.9) * 0.018
    }

    if (lobeLeftRef.current) {
      lobeLeftRef.current.position.x = -radius * 0.11 + Math.cos(t * 1.0) * 0.018
      lobeLeftRef.current.position.y = -radius * 0.11 + Math.sin(t * 0.95) * 0.018
    }

    if (auraRef.current) {
      auraRef.current.scale.setScalar(1 + Math.sin(t * 1.7) * 0.035)
    }
  })

  return (
    <group ref={groupRef}>
      {/* Soft Outer Mint Aura */}
      <mesh ref={auraRef}>
        <sphereGeometry args={[radius * 1.25, 32, 32]} />
        <meshBasicMaterial
          color="#4edea3"
          transparent
          opacity={0.14}
          depthWrite={false}
          side={THREE.BackSide}
          toneMapped={false}
        />
      </mesh>

      {/* Main 1:1 Emerald-Mint Core Sphere */}
      <mesh>
        <sphereGeometry args={[radius * 0.88, 64, 64]} />
        <shaderMaterial
          vertexShader={CORE_VERT}
          fragmentShader={CORE_FRAG}
          uniforms={coreUniforms}
          toneMapped={false}
        />
      </mesh>

      {/* Overlapping Lobe #1: Right / Upper-Right Crescent */}
      <mesh
        ref={lobeRightRef}
        position={[radius * 0.13, radius * 0.04, -0.04]}
        scale={[1.05, 0.92, 0.92]}
        rotation={[0, 0, -0.22]}
      >
        <sphereGeometry args={[radius * 0.89, 48, 48]} />
        <shaderMaterial
          vertexShader={CORE_VERT}
          fragmentShader={LOBE_FRAG}
          uniforms={lobeRightUniforms}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Overlapping Lobe #2: Bottom-Left Crescent */}
      <mesh
        ref={lobeLeftRef}
        position={[-radius * 0.11, -radius * 0.11, -0.05]}
        scale={[0.93, 1.05, 0.92]}
        rotation={[0, 0, 0.28]}
      >
        <sphereGeometry args={[radius * 0.89, 48, 48]} />
        <shaderMaterial
          vertexShader={CORE_VERT}
          fragmentShader={LOBE_FRAG}
          uniforms={lobeLeftUniforms}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
