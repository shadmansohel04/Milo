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
 * Quiet, unadorned 1:1 3D Milo orb on a matte charcoal plinth.
 */
export function OutroOrb3D({
  position = [1.92, 0, 0],
  scale = 1,
  weight,
}: OutroOrb3DProps) {
  const rootRef = useRef<THREE.Group>(null)
  const orbRef = useRef<THREE.Group>(null)
  const smoothWeight = useRef(weight)

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    smoothWeight.current = THREE.MathUtils.lerp(
      smoothWeight.current,
      weight,
      1 - Math.exp(-16 * dt)
    )
    const w = smoothWeight.current
    if (!rootRef.current) return
    rootRef.current.visible = w > 0.02
    if (w <= 0.02) return

    rootRef.current.scale.setScalar(scale * (0.92 + 0.08 * w))
    rootRef.current.position.set(
      position[0],
      position[1] - (1 - w) * 0.22,
      position[2] - (1 - w) * 0.25
    )

    if (orbRef.current) {
      orbRef.current.position.y = 0.14
      orbRef.current.rotation.y = THREE.MathUtils.lerp(
        orbRef.current.rotation.y,
        state.pointer.x * 0.22,
        1 - Math.exp(-6 * dt)
      )
      orbRef.current.rotation.x = THREE.MathUtils.lerp(
        orbRef.current.rotation.x,
        -state.pointer.y * 0.14,
        1 - Math.exp(-6 * dt)
      )
    }
  })

  return (
    <group ref={rootRef} position={position}>
      <group position={[0, -1.24, 0]}>
        <mesh>
          <cylinderGeometry args={[1.4, 1.46, 0.07, 64]} />
          <meshStandardMaterial color="#151a1e" roughness={0.48} metalness={0.14} />
        </mesh>
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[1.0, 1.04, 0.04, 64]} />
          <meshStandardMaterial color="#1c2227" roughness={0.4} metalness={0.18} />
        </mesh>
      </group>

      <group ref={orbRef}>
        <MiloOrbSculpture mood={0.25} radius={0.96} />
      </group>
    </group>
  )
}
