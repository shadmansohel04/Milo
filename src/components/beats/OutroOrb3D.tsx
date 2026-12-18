import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { MiloOrbSculpture } from './MiloOrbSculpture'

interface OutroOrb3DProps {
  position?: [number, number, number]
  scale?: number
  weight: number
}

/**
 * 3D milo-chatbot-icon Crystal Orb flanked by kinetic glass & emerald orbital rings.
 */
export function OutroOrb3D({
  position = [1.92, 0, 0],
  scale = 1,
  weight,
}: OutroOrb3DProps) {
  const rootRef = useRef<THREE.Group>(null)
  const orbRef = useRef<THREE.Group>(null)
  const ring1Ref = useRef<THREE.Mesh>(null)
  const ring2Ref = useRef<THREE.Mesh>(null)
  const smoothWeight = useRef(weight)

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime

    smoothWeight.current = THREE.MathUtils.lerp(
      smoothWeight.current,
      weight,
      1 - Math.exp(-16 * dt)
    )
    const w = smoothWeight.current
    if (!rootRef.current) return
    rootRef.current.visible = w > 0.02
    if (w <= 0.02) return

    rootRef.current.scale.setScalar(scale * (0.86 + 0.14 * w))
    rootRef.current.position.set(
      position[0] + (1 - w) * 0.4,
      position[1] - (1 - w) * 0.3,
      position[2] - (1 - w) * 0.5
    )

    if (orbRef.current) {
      orbRef.current.position.y = 0.12 + Math.sin(t * 1.2) * 0.05
      orbRef.current.rotation.y = THREE.MathUtils.lerp(
        orbRef.current.rotation.y,
        state.pointer.x * 0.25,
        1 - Math.exp(-5 * dt)
      )
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += dt * 0.3
      ring1Ref.current.rotation.x = 0.85 + Math.sin(t * 0.6) * 0.08
    }

    if (ring2Ref.current) {
      ring2Ref.current.rotation.z -= dt * 0.24
      ring2Ref.current.rotation.y = 0.55 + Math.cos(t * 0.5) * 0.1
    }
  })

  return (
    <group ref={rootRef} position={position}>
      {/* Dark Obsidian Studio Plinth */}
      <group position={[0, -1.24, 0]}>
        <mesh>
          <cylinderGeometry args={[1.4, 1.5, 0.08, 64]} />
          <meshStandardMaterial color="#1a2026" roughness={0.35} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[1.0, 1.05, 0.05, 64]} />
          <meshStandardMaterial color="#0f1419" roughness={0.3} metalness={0.3} />
        </mesh>
      </group>

      {/* 3D milo-chatbot-icon Crystal Orb */}
      <group ref={orbRef}>
        <MiloOrbSculpture mood={0.4} radius={0.9} />

        <mesh ref={ring1Ref} rotation={[0.85, 0.2, 0]}>
          <torusGeometry args={[1.3, 0.022, 16, 84]} />
          <meshStandardMaterial
            color="#10b981"
            emissive="#4edea3"
            emissiveIntensity={0.35}
            metalness={0.4}
            roughness={0.2}
          />
        </mesh>

        <mesh ref={ring2Ref} rotation={[0.4, 0.55, 0]}>
          <torusGeometry args={[1.48, 0.016, 16, 84]} />
          <meshStandardMaterial color="#2c353d" metalness={0.65} roughness={0.25} />
        </mesh>
      </group>
    </group>
  )
}
