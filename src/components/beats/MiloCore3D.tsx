import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { createMicroChipTexture } from '../../utils/cardTextures'
import { MiloOrbSculpture } from './MiloOrbSculpture'

interface MiloCore3DProps {
  position?: [number, number, number]
  scale?: number
  weight: number
}

export function MiloCore3D({
  position = [1.92, 0, 0],
  scale = 1,
  weight,
}: MiloCore3DProps) {
  const rootRef = useRef<THREE.Group>(null)
  const orbGroupRef = useRef<THREE.Group>(null)
  const cardsRef = useRef<(THREE.Group | null)[]>([])
  const [hovered, setHovered] = useState(false)
  const [moodToggle, setMoodToggle] = useState(false)
  const smoothWeight = useRef(weight)
  const mountProgress = useRef(0)
  const pressScale = useRef(1)

  const chipTextures = useMemo(() => {
    return [
      {
        tex: createMicroChipTexture({
          eyebrow: 'Net worth',
          value: '$22,100',
          tag: '4 accounts',
          accent: '#4cc38a',
          featured: true,
        }),
        featured: true,
      },
      {
        tex: createMicroChipTexture({
          eyebrow: 'Rent in 4d',
          value: '$1,450',
          tag: 'Protected',
          accent: '#d9a036',
          featured: false,
        }),
        featured: false,
      },
      {
        tex: createMicroChipTexture({
          eyebrow: 'Dining out',
          value: '+$95',
          tag: 'Healed',
          accent: '#4cc38a',
          featured: false,
        }),
        featured: false,
      },
    ]
  }, [])

  const chipOffsets: [number, number, number][] = [
    [-1.24, 0.92, 0.56],
    [1.24, 0.32, 0.44],
    [-1.08, -0.72, 0.66],
  ]

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    // Single smooth entrance rise on load
    mountProgress.current = Math.min(1, mountProgress.current + dt * 1.6)
    const mountEase = 1 - Math.pow(1 - mountProgress.current, 3)

    smoothWeight.current = THREE.MathUtils.lerp(
      smoothWeight.current,
      weight,
      1 - Math.exp(-16 * dt)
    )
    const w = smoothWeight.current * mountEase
    if (!rootRef.current) return
    rootRef.current.visible = w > 0.02
    if (w <= 0.02) return

    rootRef.current.scale.setScalar(scale * (0.92 + 0.08 * w))
    rootRef.current.position.set(
      position[0],
      position[1] - (1 - w) * 0.22,
      position[2] - (1 - w) * 0.25
    )

    pressScale.current = THREE.MathUtils.lerp(
      pressScale.current,
      hovered ? 1.03 : 1.0,
      1 - Math.exp(-12 * dt)
    )

    if (orbGroupRef.current) {
      orbGroupRef.current.scale.setScalar(pressScale.current)
      orbGroupRef.current.position.y = 0.14
      orbGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        orbGroupRef.current.rotation.y,
        state.pointer.x * 0.24,
        1 - Math.exp(-6 * dt)
      )
      orbGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        orbGroupRef.current.rotation.x,
        -state.pointer.y * 0.16,
        1 - Math.exp(-6 * dt)
      )
    }

    chipOffsets.forEach((base, idx) => {
      const card = cardsRef.current[idx]
      if (!card) return
      card.position.x = THREE.MathUtils.lerp(
        card.position.x,
        base[0] + state.pointer.x * 0.08,
        1 - Math.exp(-6 * dt)
      )
      card.position.y = THREE.MathUtils.lerp(
        card.position.y,
        base[1] + state.pointer.y * 0.05,
        1 - Math.exp(-6 * dt)
      )
      card.position.z = base[2]
      card.rotation.y = THREE.MathUtils.lerp(
        card.rotation.y,
        -base[0] * 0.1 + state.pointer.x * 0.1,
        1 - Math.exp(-6 * dt)
      )
      card.rotation.x = THREE.MathUtils.lerp(
        card.rotation.x,
        -state.pointer.y * 0.06,
        1 - Math.exp(-6 * dt)
      )
    })
  })

  return (
    <group ref={rootRef} position={position}>
      {/* Quiet Matte Slate Architectural Plinth */}
      <group position={[0, -1.24, 0]}>
        <mesh>
          <cylinderGeometry args={[1.42, 1.48, 0.07, 64]} />
          <meshStandardMaterial color="#151a1e" roughness={0.48} metalness={0.14} />
        </mesh>
        <mesh position={[0, 0.05, 0]}>
          <cylinderGeometry args={[1.02, 1.06, 0.04, 64]} />
          <meshStandardMaterial color="#1c2227" roughness={0.4} metalness={0.18} />
        </mesh>
      </group>

      {/* 1:1 3D Milo Crystal Orb — the one bright focal element */}
      <group
        ref={orbGroupRef}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHovered(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHovered(false)
          document.body.style.cursor = 'auto'
        }}
        onClick={(e) => {
          e.stopPropagation()
          pressScale.current = 0.94
          setMoodToggle((m) => !m)
        }}
      >
        <MiloOrbSculpture mood={moodToggle || hovered ? 1 : 0} radius={0.92} />
      </group>

      {/* Crisp Dark-Slate 3D Micro-Cards */}
      {chipTextures.map((item, idx) => (
        <group
          key={idx}
          ref={(el) => {
            cardsRef.current[idx] = el
          }}
          position={chipOffsets[idx]}
        >
          <RoundedBox args={[1.34, 0.42, 0.05]} radius={0.05} smoothness={4}>
            <meshPhysicalMaterial
              color={item.featured ? '#19211e' : '#151a1e'}
              roughness={0.36}
              metalness={0.14}
              clearcoat={0.25}
            />
          </RoundedBox>
          <mesh position={[0, 0, 0.028]}>
            <planeGeometry args={[1.3, 0.405]} />
            <meshBasicMaterial map={item.tex} transparent toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
