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
  const ringRef = useRef<THREE.Mesh>(null)
  const [hovered, setHovered] = useState(false)
  const [moodToggle, setMoodToggle] = useState(false)
  const smoothWeight = useRef(weight)
  const mountProgress = useRef(0)
  const pressBounce = useRef(1)

  const chipTextures = useMemo(() => {
    return [
      {
        tex: createMicroChipTexture({
          eyebrow: 'Net Worth',
          value: '$22,100',
          tag: '4 accounts',
          accent: '#4edea3',
          featured: true,
        }),
        featured: true,
      },
      {
        tex: createMicroChipTexture({
          eyebrow: 'Rent in 4 days',
          value: '$1,450',
          tag: 'Protected',
          accent: '#fbbf24',
          featured: false,
        }),
        featured: false,
      },
      {
        tex: createMicroChipTexture({
          eyebrow: 'Dining Out',
          value: '+$95',
          tag: 'Auto-healed',
          accent: '#4edea3',
          featured: false,
        }),
        featured: false,
      },
    ]
  }, [])

  const chipOffsets: [number, number, number][] = [
    [-1.24, 0.94, 0.56],
    [1.24, 0.34, 0.44],
    [-1.08, -0.74, 0.66],
  ]

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime

    // Clean initial load-in rise & settle
    mountProgress.current = Math.min(1, mountProgress.current + dt * 1.35)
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

    rootRef.current.scale.setScalar(scale * (0.86 + 0.14 * w))
    rootRef.current.position.set(
      position[0] + (1 - w) * 0.25,
      position[1] - (1 - w) * 0.35,
      position[2] - (1 - w) * 0.45
    )

    pressBounce.current = THREE.MathUtils.lerp(
      pressBounce.current,
      hovered ? 1.05 : 1.0,
      1 - Math.exp(-10 * dt)
    )

    if (orbGroupRef.current) {
      const breathe = (1 + Math.sin(t * 1.9) * 0.024) * pressBounce.current
      orbGroupRef.current.scale.setScalar(breathe)
      orbGroupRef.current.position.y = 0.14 + Math.sin(t * 1.25) * 0.06
      orbGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        orbGroupRef.current.rotation.y,
        state.pointer.x * 0.28,
        1 - Math.exp(-5 * dt)
      )
      orbGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        orbGroupRef.current.rotation.x,
        -state.pointer.y * 0.2,
        1 - Math.exp(-5 * dt)
      )
    }

    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.25
    }

    chipOffsets.forEach((base, idx) => {
      const card = cardsRef.current[idx]
      if (!card) return
      const floatY = Math.sin(t * 1.4 + idx * 1.9) * 0.045
      card.position.x = THREE.MathUtils.lerp(
        card.position.x,
        base[0] + state.pointer.x * (0.14 + idx * 0.04),
        1 - Math.exp(-5 * dt)
      )
      card.position.y = THREE.MathUtils.lerp(
        card.position.y,
        base[1] + floatY + state.pointer.y * 0.08,
        1 - Math.exp(-5 * dt)
      )
      card.position.z = base[2]
      card.rotation.y = THREE.MathUtils.lerp(
        card.rotation.y,
        -base[0] * 0.11 + state.pointer.x * 0.14,
        1 - Math.exp(-5 * dt)
      )
      card.rotation.x = THREE.MathUtils.lerp(
        card.rotation.x,
        -state.pointer.y * 0.08,
        1 - Math.exp(-5 * dt)
      )
    })
  })

  return (
    <group ref={rootRef} position={position}>
      {/* Dark Obsidian Studio Plinth */}
      <group position={[0, -1.24, 0]}>
        <mesh>
          <cylinderGeometry args={[1.45, 1.54, 0.08, 64]} />
          <meshStandardMaterial color="#1a2026" roughness={0.35} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.055, 0]}>
          <cylinderGeometry args={[1.04, 1.09, 0.05, 64]} />
          <meshStandardMaterial color="#0f1419" roughness={0.28} metalness={0.3} />
        </mesh>
        <mesh ref={ringRef} position={[0, 0.083, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.76, 0.81, 64]} />
          <meshBasicMaterial color="#4edea3" toneMapped={false} transparent opacity={0.9} />
        </mesh>
      </group>

      {/* 3D milo-chatbot-icon Crystal Orb */}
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
          pressBounce.current = 0.9
          setMoodToggle((m) => !m)
        }}
      >
        <MiloOrbSculpture mood={moodToggle || hovered ? 1 : 0} radius={0.92} />
      </group>

      {/* Crisp High-Contrast 3D Micro-Cards */}
      {chipTextures.map((item, idx) => (
        <group
          key={idx}
          ref={(el) => {
            cardsRef.current[idx] = el
          }}
          position={chipOffsets[idx]}
        >
          <RoundedBox args={[1.34, 0.425, 0.055]} radius={0.06} smoothness={4}>
            <meshPhysicalMaterial
              color={item.featured ? '#10241d' : '#151c22'}
              roughness={0.28}
              metalness={0.22}
              clearcoat={0.5}
            />
          </RoundedBox>
          <mesh position={[0, 0, 0.03]}>
            <planeGeometry args={[1.3, 0.41]} />
            <meshBasicMaterial map={item.tex} transparent toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
