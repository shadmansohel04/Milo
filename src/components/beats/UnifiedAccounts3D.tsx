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
    scatteredPos: [-0.42, 1.04, -0.32],
    scatteredRot: [0.1, 0.2, 0.04],
    alignedPos: [0, 0.96, 0.02],
  },
  {
    scatteredPos: [0.44, 0.34, 0.24],
    scatteredRot: [-0.08, -0.18, -0.04],
    alignedPos: [0, 0.32, 0.02],
  },
  {
    scatteredPos: [-0.34, -0.34, 0.12],
    scatteredRot: [0.07, 0.14, 0.03],
    alignedPos: [0, -0.32, 0.02],
  },
  {
    scatteredPos: [0.32, -1.02, -0.26],
    scatteredRot: [-0.09, -0.14, -0.04],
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
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const alignFactorRef = useRef(0)
  const smoothWeight = useRef(weight)

  const targetAlign = (week - 1) / 11

  // Consistent whole-dollar formatting and sentence case
  const slabs = useMemo(() => {
    return [
      {
        featured: true,
        tex: createAccountSlabTexture({
          title: 'Net worth',
          subtitle: 'Assets $22,510 · Cards $410',
          amount: '$22,100',
          badgeText: '4 accounts',
          badgeBg: 'rgba(76, 195, 138, 0.12)',
          badgeColor: '#4cc38a',
          iconBg: 'rgba(76, 195, 138, 0.12)',
          iconColor: '#4cc38a',
          iconType: 'networth',
          featured: true,
        }),
      },
      {
        featured: false,
        tex: createAccountSlabTexture({
          title: 'Chase Checking',
          subtitle: 'Checking · 4821',
          amount: '$1,840',
          iconBg: 'rgba(235, 240, 238, 0.06)',
          iconColor: '#9ba6a1',
          iconType: 'bank',
        }),
      },
      {
        featured: false,
        tex: createAccountSlabTexture({
          title: 'Ally Savings',
          subtitle: 'Savings · 9104 · 4.25% APY',
          amount: '$6,420',
          iconBg: 'rgba(235, 240, 238, 0.06)',
          iconColor: '#9ba6a1',
          iconType: 'savings',
        }),
      },
      {
        featured: false,
        tex: createAccountSlabTexture({
          title: 'Apartments LLC · Rent',
          subtitle: 'Upcoming bill · Due in 4d',
          amount: '-$1,450',
          badgeText: 'Protected',
          badgeBg: 'rgba(217, 160, 54, 0.14)',
          badgeColor: '#d9a036',
          iconBg: 'rgba(217, 160, 54, 0.12)',
          iconColor: '#d9a036',
          iconType: 'shield',
        }),
      },
    ]
  }, [])

  const { curveGeo, milestones } = useMemo(() => {
    const spread = 1 - targetAlign
    const pts: THREE.Vector3[] = []
    for (let i = 0; i <= 28; i++) {
      const u = i / 28
      const x = -1.32 + u * 2.64
      const wave = Math.sin(u * Math.PI * 3.2) * (0.26 * spread + 0.012)
      const slope = (u - 0.5) * 0.22 * targetAlign
      const y = 1.48 + wave + slope
      const z = Math.cos(u * Math.PI * 2) * (0.16 * spread) + 0.1
      pts.push(new THREE.Vector3(x, y, z))
    }
    const c = new THREE.CatmullRomCurve3(pts)
    const geo = new THREE.TubeGeometry(c, 52, 0.02, 14, false)
    const nodes = [0.08, 0.36, 0.66, 0.94].map((u) => c.getPointAt(u))
    return { curveGeo: geo, milestones: nodes }
  }, [targetAlign])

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

    rootRef.current.rotation.y = THREE.MathUtils.lerp(
      rootRef.current.rotation.y,
      0.06 + state.pointer.x * 0.1,
      1 - Math.exp(-6 * dt)
    )
    rootRef.current.rotation.x = THREE.MathUtils.lerp(
      rootRef.current.rotation.x,
      -state.pointer.y * 0.06,
      1 - Math.exp(-6 * dt)
    )

    alignFactorRef.current = THREE.MathUtils.lerp(
      alignFactorRef.current,
      targetAlign,
      1 - Math.exp(-7 * dt)
    )
    const a = alignFactorRef.current

    SLAB_LAYOUTS.forEach((cfg, i) => {
      const card = cardRefs.current[i]
      if (!card) return
      const hoverZ = hoveredIdx === i ? 0.2 : 0

      const tx = THREE.MathUtils.lerp(cfg.scatteredPos[0], cfg.alignedPos[0], a)
      const ty = THREE.MathUtils.lerp(cfg.scatteredPos[1], cfg.alignedPos[1], a)
      const tz = THREE.MathUtils.lerp(cfg.scatteredPos[2], cfg.alignedPos[2], a) + hoverZ

      card.position.x = THREE.MathUtils.lerp(card.position.x, tx, 1 - Math.exp(-8 * dt))
      card.position.y = THREE.MathUtils.lerp(card.position.y, ty, 1 - Math.exp(-8 * dt))
      card.position.z = THREE.MathUtils.lerp(card.position.z, tz, 1 - Math.exp(-9 * dt))

      card.rotation.x = THREE.MathUtils.lerp(
        card.rotation.x,
        cfg.scatteredRot[0] * (1 - a),
        1 - Math.exp(-8 * dt)
      )
      card.rotation.y = THREE.MathUtils.lerp(
        card.rotation.y,
        cfg.scatteredRot[1] * (1 - a),
        1 - Math.exp(-8 * dt)
      )
      card.rotation.z = THREE.MathUtils.lerp(
        card.rotation.z,
        cfg.scatteredRot[2] * (1 - a),
        1 - Math.exp(-8 * dt)
      )
    })
  })

  const activeNodeIndex = [1, 4, 8, 12].indexOf(week)

  return (
    <group ref={rootRef} position={position}>
      {/* Matte Graphite Backplane */}
      <RoundedBox
        args={[2.76, 2.74, 0.04]}
        radius={0.1}
        smoothness={4}
        position={[0, 0, -0.14]}
      >
        <meshStandardMaterial
          color="#121619"
          roughness={0.5}
          metalness={0.12}
          transparent
          opacity={0.75 + targetAlign * 0.2}
        />
      </RoundedBox>

      {/* 3D Guidance Trajectory Curve */}
      <mesh geometry={curveGeo}>
        <meshStandardMaterial
          color="#4cc38a"
          emissive="#4cc38a"
          emissiveIntensity={0.22 + targetAlign * 0.18}
          roughness={0.3}
        />
      </mesh>

      {/* Week Milestone Nodes */}
      {milestones.map((pt, idx) => {
        const reached = idx <= activeNodeIndex
        return (
          <mesh key={idx} position={pt}>
            <sphereGeometry args={[reached ? 0.052 : 0.036, 20, 20]} />
            <meshStandardMaterial
              color={reached ? '#4cc38a' : '#3a444a'}
              emissive={reached ? '#4cc38a' : '#000000'}
              emissiveIntensity={reached ? 0.35 : 0}
              roughness={0.3}
            />
          </mesh>
        )
      })}

      {/* 4 Crisp Dark-Slate Account Slabs */}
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
          <RoundedBox args={[2.46, 0.57, 0.065]} radius={0.055} smoothness={4}>
            <meshPhysicalMaterial
              color={slab.featured ? '#19211e' : hoveredIdx === i ? '#1c2227' : '#151a1e'}
              roughness={0.36}
              metalness={0.14}
              clearcoat={0.25}
            />
          </RoundedBox>

          <mesh position={[0, 0, 0.036]}>
            <planeGeometry args={[2.4, 0.55]} />
            <meshBasicMaterial map={slab.tex} transparent toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
