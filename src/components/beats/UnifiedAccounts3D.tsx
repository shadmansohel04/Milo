import { useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { createAccountSlabTexture } from '../../utils/cardTextures'

interface UnifiedAccounts3DProps {
  position?: [number, number, number]
  scale?: number
  weight: number
  week: number
}

interface SlabConfig {
  scatteredPos: [number, number, number]
  scatteredRot: [number, number, number]
  alignedPos: [number, number, number]
}

const SLAB_LAYOUTS: SlabConfig[] = [
  {
    scatteredPos: [-0.42, 1.05, -0.35],
    scatteredRot: [0.11, 0.22, 0.05],
    alignedPos: [0, 0.96, 0.02],
  },
  {
    scatteredPos: [0.46, 0.35, 0.28],
    scatteredRot: [-0.09, -0.2, -0.04],
    alignedPos: [0, 0.32, 0.02],
  },
  {
    scatteredPos: [-0.36, -0.34, 0.14],
    scatteredRot: [0.08, 0.16, 0.04],
    alignedPos: [0, -0.32, 0.02],
  },
  {
    scatteredPos: [0.34, -1.04, -0.28],
    scatteredRot: [-0.1, -0.15, -0.05],
    alignedPos: [0, -0.96, 0.02],
  },
]

export function UnifiedAccounts3D({
  position = [-1.92, 0, 0],
  scale = 1,
  weight,
  week,
}: UnifiedAccounts3DProps) {
  const rootRef = useRef<THREE.Group>(null)
  const cardRefs = useRef<(THREE.Group | null)[]>([])
  const pulseRef = useRef<THREE.Mesh>(null)
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const alignFactorRef = useRef(0)
  const smoothWeight = useRef(weight)

  const targetAlign = (week - 1) / 11

  const slabs = useMemo(() => {
    return [
      {
        featured: true,
        tex: createAccountSlabTexture({
          title: 'Net Worth',
          subtitle: 'Assets $22,510 · Cards $410',
          amount: '$22,100.00',
          badgeText: '4 accounts',
          badgeBg: 'rgba(78, 222, 163, 0.16)',
          badgeColor: '#4edea3',
          iconBg: 'rgba(78, 222, 163, 0.14)',
          iconColor: '#4edea3',
          iconType: 'networth',
          featured: true,
        }),
      },
      {
        featured: false,
        tex: createAccountSlabTexture({
          title: 'Chase Total Checking',
          subtitle: 'Checking · ••4821',
          amount: '$1,840.00',
          iconBg: 'rgba(78, 222, 163, 0.12)',
          iconColor: '#4edea3',
          iconType: 'bank',
        }),
      },
      {
        featured: false,
        tex: createAccountSlabTexture({
          title: 'Ally High-Yield Savings',
          subtitle: 'Savings · ••9104 · 4.25% APY',
          amount: '$6,420.00',
          iconBg: 'rgba(94, 234, 212, 0.12)',
          iconColor: '#5eead4',
          iconType: 'savings',
        }),
      },
      {
        featured: false,
        tex: createAccountSlabTexture({
          title: 'Apartments LLC · Rent',
          subtitle: 'Upcoming Bill · Due in 4 days',
          amount: '−$1,450.00',
          badgeText: 'Protected',
          badgeBg: 'rgba(251, 191, 36, 0.14)',
          badgeColor: '#fbbf24',
          iconBg: 'rgba(251, 191, 36, 0.14)',
          iconColor: '#fbbf24',
          iconType: 'shield',
        }),
      },
    ]
  }, [])

  const { curve, curveGeo, milestones } = useMemo(() => {
    const spread = 1 - targetAlign
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 28; i++) {
      const u = i / 28
      const x = -1.35 + u * 2.7
      const wave = Math.sin(u * Math.PI * 3.2) * (0.28 * spread + 0.015)
      const slope = (u - 0.5) * 0.24 * targetAlign
      const y = 1.48 + wave + slope
      const z = Math.cos(u * Math.PI * 2) * (0.18 * spread) + 0.12
      pts.push(new THREE.Vector3(x, y, z))
    }
    const c = new THREE.CatmullRomCurve3(pts)
    const geo = new THREE.TubeGeometry(c, 52, 0.024, 14, false)
    const nodes = [0.08, 0.36, 0.66, 0.94].map((u) => c.getPointAt(u))
    return { curve: c, curveGeo: geo, milestones: nodes }
  }, [targetAlign])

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

    rootRef.current.scale.setScalar(scale * (0.88 + 0.12 * w))
    rootRef.current.position.set(
      position[0] - (1 - w) * 0.45,
      position[1] - (1 - w) * 0.3,
      position[2] - (1 - w) * 0.55
    )

    rootRef.current.rotation.y = THREE.MathUtils.lerp(
      rootRef.current.rotation.y,
      0.08 + state.pointer.x * 0.12,
      1 - Math.exp(-5 * dt)
    )
    rootRef.current.rotation.x = THREE.MathUtils.lerp(
      rootRef.current.rotation.x,
      -state.pointer.y * 0.08,
      1 - Math.exp(-5 * dt)
    )

    if (pulseRef.current) {
      const u = (t * 0.45) % 1
      pulseRef.current.position.copy(curve.getPointAt(u))
    }

    alignFactorRef.current = THREE.MathUtils.lerp(
      alignFactorRef.current,
      targetAlign,
      1 - Math.exp(-6 * dt)
    )
    const a = alignFactorRef.current

    SLAB_LAYOUTS.forEach((cfg, i) => {
      const card = cardRefs.current[i]
      if (!card) return
      const isHovered = hoveredIdx === i
      const hoverZ = isHovered ? 0.24 : 0
      const floatY = Math.sin(t * 1.2 + i * 1.3) * 0.022 * (1 - a * 0.7)

      const tx = THREE.MathUtils.lerp(cfg.scatteredPos[0], cfg.alignedPos[0], a)
      const ty = THREE.MathUtils.lerp(cfg.scatteredPos[1], cfg.alignedPos[1], a) + floatY
      const tz = THREE.MathUtils.lerp(cfg.scatteredPos[2], cfg.alignedPos[2], a) + hoverZ

      card.position.x = THREE.MathUtils.lerp(card.position.x, tx, 1 - Math.exp(-7 * dt))
      card.position.y = THREE.MathUtils.lerp(card.position.y, ty, 1 - Math.exp(-7 * dt))
      card.position.z = THREE.MathUtils.lerp(card.position.z, tz, 1 - Math.exp(-8 * dt))

      card.rotation.x = THREE.MathUtils.lerp(
        card.rotation.x,
        cfg.scatteredRot[0] * (1 - a),
        1 - Math.exp(-7 * dt)
      )
      card.rotation.y = THREE.MathUtils.lerp(
        card.rotation.y,
        cfg.scatteredRot[1] * (1 - a),
        1 - Math.exp(-7 * dt)
      )
      card.rotation.z = THREE.MathUtils.lerp(
        card.rotation.z,
        cfg.scatteredRot[2] * (1 - a),
        1 - Math.exp(-7 * dt)
      )
    })
  })

  const activeNodeIndex = [1, 4, 8, 12].indexOf(week)

  return (
    <group ref={rootRef} position={position}>
      {/* Dark Slate Frosted Backplane */}
      <RoundedBox
        args={[2.78, 2.76, 0.05]}
        radius={0.14}
        smoothness={4}
        position={[0, 0, -0.14]}
      >
        <meshPhysicalMaterial
          color="#161d23"
          roughness={0.3}
          metalness={0.18}
          clearcoat={0.45}
          transparent
          opacity={0.7 + targetAlign * 0.25}
        />
      </RoundedBox>

      {/* 3D Guidance Trajectory Curve */}
      <mesh geometry={curveGeo}>
        <meshStandardMaterial
          color="#00875a"
          emissive="#4edea3"
          emissiveIntensity={0.35 + targetAlign * 0.35}
          roughness={0.2}
        />
      </mesh>

      {/* Traveling Mint Pulse on Spline */}
      <mesh ref={pulseRef}>
        <sphereGeometry args={[0.05, 16, 16]} />
        <meshBasicMaterial color="#6ffbbe" toneMapped={false} />
      </mesh>

      {/* Week Milestone Nodes */}
      {milestones.map((pt, idx) => {
        const reached = idx <= activeNodeIndex
        return (
          <mesh key={idx} position={pt}>
            <sphereGeometry args={[reached ? 0.06 : 0.042, 20, 20]} />
            <meshStandardMaterial
              color={reached ? '#00875a' : '#b8c7bf'}
              emissive={reached ? '#4edea3' : '#000000'}
              emissiveIntensity={reached ? 0.6 : 0}
              roughness={0.2}
            />
          </mesh>
        )
      })}

      {/* 4 Crisp Account Slabs */}
      {slabs.map((slab, i) => (
        <group
          key={i}
          ref={(el) => {
            cardRefs.current[i] = el
          }}
          onPointerOver={(e) => {
            e.stopPropagation()
            setHoveredIdx(i)
            document.body.style.cursor = 'pointer'
          }}
          onPointerOut={() => {
            setHoveredIdx(null)
            document.body.style.cursor = 'auto'
          }}
        >
          <RoundedBox args={[2.46, 0.57, 0.075]} radius={0.07} smoothness={4}>
            <meshPhysicalMaterial
              color={slab.featured ? '#10241d' : hoveredIdx === i ? '#1d262e' : '#151c22'}
              roughness={0.28}
              metalness={0.22}
              clearcoat={0.5}
              clearcoatRoughness={0.18}
            />
          </RoundedBox>

          <mesh position={[0, 0, 0.04]}>
            <planeGeometry args={[2.4, 0.55]} />
            <meshBasicMaterial map={slab.tex} transparent toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
