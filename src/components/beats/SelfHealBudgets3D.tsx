import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { createPlaqueTexture } from '../../utils/cardTextures'

export type BudgetState = 'balanced' | 'overspent' | 'healing' | 'healed'

interface SelfHealBudgets3DProps {
  position?: [number, number, number]
  scale?: number
  weight: number
  budgetState: BudgetState
  diningSpent: number
}

export function SelfHealBudgets3D({
  position = [-1.92, 0, 0],
  scale = 1,
  weight,
  budgetState,
  diningSpent,
}: SelfHealBudgets3DProps) {
  const rootRef = useRef<THREE.Group>(null)
  const diningFillRef = useRef<THREE.Mesh>(null)
  const diningLimitRef = useRef<THREE.Mesh>(null)
  const transFillRef = useRef<THREE.Mesh>(null)
  const transLimitRef = useRef<THREE.Mesh>(null)
  const ribbonMatRef = useRef<THREE.MeshStandardMaterial>(null)
  const dropletsRef = useRef<(THREE.Mesh | null)[]>([])
  const smoothWeight = useRef(weight)

  const isCoral = budgetState === 'overspent'
  const isHealing = budgetState === 'healing'
  const isHealed = budgetState === 'healed'

  const overage = Math.max(0, diningSpent - 320)
  const healedLimit = isHealing || isHealed ? 320 + Math.max(95, overage) : 320
  const transLimit = isHealing || isHealed ? 165 : 260

  const diningFillNorm = Math.min(1.18, (diningSpent / 415) * 0.96)
  const diningLimitNorm = (healedLimit / 415) * 0.96
  const transFillNorm = (110 / 260) * 0.85
  const transLimitNorm = (transLimit / 260) * 0.85

  const diningPlaque = useMemo(() => {
    if (isCoral) {
      return createPlaqueTexture(
        'Dining out',
        `$${Math.round(diningSpent)} / $320`,
        `+$${Math.max(5, Math.round(diningSpent - 320))} over`,
        'coral'
      )
    }
    if (isHealing || isHealed) {
      return createPlaqueTexture('Dining out', '$415 / $415', 'Healed', 'emerald')
    }
    return createPlaqueTexture(
      'Dining out',
      `$${Math.round(diningSpent)} / $320`,
      'On track',
      'neutral'
    )
  }, [isCoral, isHealing, isHealed, Math.round(diningSpent / 5)])

  const transPlaque = useMemo(() => {
    if (isHealing || isHealed) {
      return createPlaqueTexture(
        'Transportation',
        '$110 / $165',
        '-$95 shared',
        'emerald'
      )
    }
    return createPlaqueTexture(
      'Transportation',
      '$110 / $260',
      '$150 surplus',
      'neutral'
    )
  }, [isHealing, isHealed])

  const rentPlaque = useMemo(
    () => createPlaqueTexture('Housing & rent', '$1,450 / $1,450', 'Protected', 'locked'),
    []
  )

  const ribbonCurve = useMemo(() => {
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.52, 0.14),
      new THREE.Vector3(-0.28, 1.12, 0.32),
      new THREE.Vector3(-0.76, 1.12, 0.32),
      new THREE.Vector3(-1.04, 0.65, 0.14),
    ])
  }, [])

  const ribbonGeo = useMemo(
    () => new THREE.TubeGeometry(ribbonCurve, 48, 0.024, 14, false),
    [ribbonCurve]
  )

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

    rootRef.current.scale.setScalar(scale * (0.92 + 0.08 * w))
    rootRef.current.position.set(
      position[0],
      position[1] - (1 - w) * 0.22,
      position[2] - (1 - w) * 0.25
    )

    rootRef.current.rotation.y = THREE.MathUtils.lerp(
      rootRef.current.rotation.y,
      0.06 + state.pointer.x * 0.1,
      1 - Math.exp(-6 * dt)
    )
    rootRef.current.rotation.x = THREE.MathUtils.lerp(
      rootRef.current.rotation.x,
      0.04 - state.pointer.y * 0.06,
      1 - Math.exp(-6 * dt)
    )

    const colHeight = 1.48
    const baseBottom = -0.58

    if (diningFillRef.current) {
      const ny = THREE.MathUtils.lerp(
        diningFillRef.current.scale.y,
        diningFillNorm,
        1 - Math.exp(-8 * dt)
      )
      diningFillRef.current.scale.y = ny
      diningFillRef.current.position.y = baseBottom + (ny * colHeight) / 2
    }

    if (diningLimitRef.current) {
      const targetY = baseBottom + diningLimitNorm * colHeight
      diningLimitRef.current.position.y = THREE.MathUtils.lerp(
        diningLimitRef.current.position.y,
        targetY,
        1 - Math.exp(-7 * dt)
      )
    }

    if (transFillRef.current) {
      const ny = THREE.MathUtils.lerp(
        transFillRef.current.scale.y,
        transFillNorm,
        1 - Math.exp(-7 * dt)
      )
      transFillRef.current.scale.y = ny
      transFillRef.current.position.y = baseBottom + (ny * colHeight) / 2
    }

    if (transLimitRef.current) {
      const targetY = baseBottom + transLimitNorm * colHeight
      transLimitRef.current.position.y = THREE.MathUtils.lerp(
        transLimitRef.current.position.y,
        targetY,
        1 - Math.exp(-7 * dt)
      )
    }

    if (ribbonMatRef.current) {
      const targetOp = isHealing ? 0.92 : isHealed ? 0.3 : 0
      ribbonMatRef.current.opacity = THREE.MathUtils.lerp(
        ribbonMatRef.current.opacity,
        targetOp,
        1 - Math.exp(-8 * dt)
      )
    }

    dropletsRef.current.forEach((drop, idx) => {
      if (!drop) return
      drop.visible = isHealing
      if (isHealing) {
        const u = (t * 1.4 + idx * 0.33) % 1
        drop.position.copy(ribbonCurve.getPointAt(u))
      }
    })
  })

  return (
    <group ref={rootRef} position={position}>
      {/* Matte Graphite Plinth */}
      <RoundedBox
        args={[3.36, 0.1, 1.36]}
        radius={0.04}
        smoothness={4}
        position={[0, -0.68, 0.08]}
      >
        <meshStandardMaterial color="#151a1e" roughness={0.48} metalness={0.14} />
      </RoundedBox>

      {/* PILLAR 1 (LEFT): DINING OUT */}
      <group position={[-1.04, 0, 0]}>
        <RoundedBox args={[0.7, 1.66, 0.4]} radius={0.08} smoothness={4} position={[0, 0.2, 0]}>
          <meshPhysicalMaterial
            color="#1c2227"
            transmission={0.62}
            roughness={0.18}
            thickness={0.4}
            ior={1.42}
            transparent
            opacity={0.78}
          />
        </RoundedBox>

        <mesh ref={diningLimitRef} position={[0, 0.55, 0]}>
          <boxGeometry args={[0.76, 0.032, 0.45]} />
          <meshStandardMaterial
            color={isCoral ? '#e5534b' : '#4cc38a'}
            emissive={isCoral ? '#e5534b' : '#4cc38a'}
            emissiveIntensity={0.25}
            roughness={0.3}
          />
        </mesh>

        <mesh ref={diningFillRef} position={[0, 0, 0]}>
          <boxGeometry args={[0.5, 1.48, 0.24]} />
          <meshStandardMaterial
            color={isCoral ? '#e5534b' : '#4cc38a'}
            emissive={isCoral ? '#e5534b' : '#1b7a52'}
            emissiveIntensity={isCoral ? 0.32 : 0.2}
            roughness={0.28}
          />
        </mesh>

        <group position={[0, -0.96, 0.34]} rotation={[-0.22, 0, 0]}>
          <RoundedBox args={[0.96, 0.43, 0.04]} radius={0.04} smoothness={3}>
            <meshStandardMaterial color="#151a1e" roughness={0.4} metalness={0.14} />
          </RoundedBox>
          <mesh position={[0, 0, 0.023]}>
            <planeGeometry args={[0.93, 0.4]} />
            <meshBasicMaterial map={diningPlaque} transparent toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* PILLAR 2 (CENTER): TRANSPORTATION */}
      <group position={[0, 0, 0]}>
        <RoundedBox args={[0.7, 1.66, 0.4]} radius={0.08} smoothness={4} position={[0, 0.2, 0]}>
          <meshPhysicalMaterial
            color="#1c2227"
            transmission={0.62}
            roughness={0.18}
            thickness={0.4}
            ior={1.42}
            transparent
            opacity={0.78}
          />
        </RoundedBox>

        <mesh ref={transLimitRef} position={[0, 0.68, 0]}>
          <boxGeometry args={[0.76, 0.032, 0.45]} />
          <meshStandardMaterial color="#6e7c76" roughness={0.35} />
        </mesh>

        <mesh ref={transFillRef} position={[0, -0.2, 0]}>
          <boxGeometry args={[0.5, 1.48, 0.24]} />
          <meshStandardMaterial
            color={isHealing || isHealed ? '#4cc38a' : '#3a4642'}
            emissive={isHealing || isHealed ? '#1b7a52' : '#000000'}
            emissiveIntensity={0.2}
            roughness={0.32}
          />
        </mesh>

        <group position={[0, -0.96, 0.34]} rotation={[-0.22, 0, 0]}>
          <RoundedBox args={[0.96, 0.43, 0.04]} radius={0.04} smoothness={3}>
            <meshStandardMaterial color="#151a1e" roughness={0.4} metalness={0.14} />
          </RoundedBox>
          <mesh position={[0, 0, 0.023]}>
            <planeGeometry args={[0.93, 0.4]} />
            <meshBasicMaterial map={transPlaque} transparent toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* PILLAR 3 (RIGHT): HOUSING & RENT (PROTECTED) */}
      <group position={[1.04, 0, 0]}>
        <RoundedBox args={[0.7, 1.66, 0.4]} radius={0.08} smoothness={4} position={[0, 0.2, 0]}>
          <meshPhysicalMaterial
            color="#1c2227"
            transmission={0.62}
            roughness={0.18}
            thickness={0.4}
            ior={1.42}
            transparent
            opacity={0.78}
          />
        </RoundedBox>

        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[0.78, 0.042, 0.47]} />
          <meshStandardMaterial color="#d9a036" metalness={0.55} roughness={0.28} />
        </mesh>

        <mesh position={[0, 0.07, 0]}>
          <boxGeometry args={[0.5, 1.3, 0.24]} />
          <meshStandardMaterial color="#273036" roughness={0.4} metalness={0.16} />
        </mesh>

        <group position={[0, -0.96, 0.34]} rotation={[-0.22, 0, 0]}>
          <RoundedBox args={[0.96, 0.43, 0.04]} radius={0.04} smoothness={3}>
            <meshStandardMaterial color="#151a1e" roughness={0.4} metalness={0.14} />
          </RoundedBox>
          <mesh position={[0, 0, 0.023]}>
            <planeGeometry args={[0.93, 0.4]} />
            <meshBasicMaterial map={rentPlaque} transparent toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Emerald Rebalance Arc */}
      <mesh geometry={ribbonGeo}>
        <meshStandardMaterial
          ref={ribbonMatRef}
          color="#4cc38a"
          emissive="#4cc38a"
          emissiveIntensity={0.45}
          transparent
          opacity={0}
          roughness={0.25}
        />
      </mesh>

      {/* Surplus Transfer Droplets */}
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            dropletsRef.current[i] = el
          }}
          visible={false}
        >
          <sphereGeometry args={[0.06 - i * 0.008, 20, 20]} />
          <meshBasicMaterial color="#4cc38a" toneMapped={false} />
        </mesh>
      ))}
    </group>
  )
}
