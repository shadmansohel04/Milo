import { useMemo, useRef, useState } from 'react'
import { useFrame, ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { createPlaqueTexture } from '../../utils/cardTextures'

interface FreezeTimer3DProps {
  position?: [number, number, number]
  scale?: number
  weight: number
  freezeProgress: number
  onScrub: (next: number) => void
  purged: boolean
}

const POOF_PUFFS = [
  { angle: 0.2, dist: 1.05, size: 0.22, mint: true },
  { angle: 0.75, dist: 1.25, size: 0.26, mint: false },
  { angle: 1.32, dist: 0.96, size: 0.19, mint: false },
  { angle: 1.88, dist: 1.22, size: 0.25, mint: true },
  { angle: 2.45, dist: 1.12, size: 0.28, mint: false },
  { angle: 3.02, dist: 1.18, size: 0.22, mint: false },
  { angle: 3.58, dist: 1.02, size: 0.24, mint: true },
  { angle: 4.15, dist: 1.24, size: 0.19, mint: false },
  { angle: 4.72, dist: 1.12, size: 0.27, mint: false },
  { angle: 5.28, dist: 0.94, size: 0.18, mint: true },
  { angle: 5.82, dist: 1.16, size: 0.23, mint: false },
  { angle: 1.05, dist: 0.58, size: 0.24, mint: true },
  { angle: 2.75, dist: 0.54, size: 0.23, mint: false },
  { angle: 4.45, dist: 0.62, size: 0.21, mint: true },
]

const TICKS_48 = Array.from({ length: 48 }, (_, i) => {
  const frac = i / 48
  const angle = Math.PI / 2 - frac * Math.PI * 2
  return {
    frac,
    angle,
    isMajor: i % 12 === 0,
    x: Math.cos(angle) * 1.44,
    y: Math.sin(angle) * 1.44,
  }
})

/**
 * Midnight-Obsidian & Brushed Titanium Sony WH-1000XM5 Headphones
 * High-contrast finish so the 3D silhouette pops dramatically against the light studio.
 */
function SculptedHeadphones3D() {
  return (
    <group position={[0, 0.2, 0]}>
      <mesh position={[0, 0.16, 0]}>
        <torusGeometry args={[0.52, 0.044, 20, 64, Math.PI]} />
        <meshPhysicalMaterial
          color="#17241e"
          roughness={0.22}
          metalness={0.32}
          clearcoat={0.75}
        />
      </mesh>

      <mesh position={[0, 0.16, 0]} rotation={[0, 0, Math.PI * 0.24]}>
        <torusGeometry args={[0.505, 0.054, 20, 48, Math.PI * 0.52]} />
        <meshStandardMaterial color="#0f1a15" roughness={0.55} metalness={0.1} />
      </mesh>

      {/* Left Earcup */}
      <group position={[-0.52, 0.02, 0]} rotation={[0, 0, 0.12]}>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.22, 16]} />
          <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0.02, -0.1, 0]} scale={[0.62, 1.05, 0.8]}>
          <sphereGeometry args={[0.24, 32, 32]} />
          <meshPhysicalMaterial
            color="#1a2922"
            roughness={0.2}
            metalness={0.28}
            clearcoat={0.8}
          />
        </mesh>
        <mesh position={[0.11, -0.1, 0]} rotation={[0, Math.PI / 2, 0]} scale={[0.82, 1.06, 1]}>
          <torusGeometry args={[0.17, 0.052, 20, 40]} />
          <meshStandardMaterial color="#0b120f" roughness={0.65} metalness={0.05} />
        </mesh>
        <mesh position={[-0.12, -0.08, 0.08]} rotation={[0, -Math.PI / 2, 0]}>
          <ringGeometry args={[0.024, 0.04, 20]} />
          <meshBasicMaterial color="#4edea3" toneMapped={false} />
        </mesh>
      </group>

      {/* Right Earcup */}
      <group position={[0.52, 0.02, 0]} rotation={[0, 0, -0.12]}>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.22, 16]} />
          <meshStandardMaterial color="#d4af37" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[-0.02, -0.1, 0]} scale={[0.62, 1.05, 0.8]}>
          <sphereGeometry args={[0.24, 32, 32]} />
          <meshPhysicalMaterial
            color="#1a2922"
            roughness={0.2}
            metalness={0.28}
            clearcoat={0.8}
          />
        </mesh>
        <mesh position={[-0.11, -0.1, 0]} rotation={[0, Math.PI / 2, 0]} scale={[0.82, 1.06, 1]}>
          <torusGeometry args={[0.17, 0.052, 20, 40]} />
          <meshStandardMaterial color="#0b120f" roughness={0.65} metalness={0.05} />
        </mesh>
        <mesh position={[0.12, -0.08, 0.08]} rotation={[0, Math.PI / 2, 0]}>
          <ringGeometry args={[0.024, 0.04, 20]} />
          <meshBasicMaterial color="#4edea3" toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}

export function FreezeTimer3D({
  position = [1.92, 0, 0],
  scale = 1,
  weight,
  freezeProgress,
  onScrub,
  purged,
}: FreezeTimer3DProps) {
  const rootRef = useRef<THREE.Group>(null)
  const itemGroupRef = useRef<THREE.Group>(null)
  const headphonesSpinRef = useRef<THREE.Group>(null)
  const poofGroupRef = useRef<THREE.Group>(null)
  const savedCardRef = useRef<THREE.Group>(null)
  const [dragging, setDragging] = useState(false)
  const purgeAnimRef = useRef(0)
  const smoothWeight = useRef(weight)

  const itemPlaqueTex = useMemo(
    () =>
      createPlaqueTexture(
        'Sony WH-1000XM5',
        'Amazon · $240',
        freezeProgress >= 0.99 ? 'Cart Ready' : '48h Freeze',
        freezeProgress >= 0.99 ? 'emerald' : 'neutral'
      ),
    [freezeProgress >= 0.99]
  )

  const savedPlaqueTex = useMemo(
    () =>
      createPlaqueTexture(
        'Poof. Urge gone.',
        'Sony WH-1000XM5 cleared',
        '+$240 kept',
        'emerald'
      ),
    []
  )

  const progressArcGeo = useMemo(() => {
    const arc = Math.max(0.03, freezeProgress * Math.PI * 2)
    return new THREE.TorusGeometry(1.28, 0.038, 18, 84, arc)
  }, [freezeProgress])

  const handleAngle = Math.PI / 2 - freezeProgress * Math.PI * 2
  const handleX = Math.cos(handleAngle) * 1.28
  const handleY = Math.sin(handleAngle) * 1.28

  const updateFromPointer = (e: ThreeEvent<PointerEvent>) => {
    if (!rootRef.current || purged) return
    const local = rootRef.current.worldToLocal(e.point.clone())
    const angle = Math.atan2(local.y, local.x)
    let norm = (Math.PI / 2 - angle) / (Math.PI * 2)
    if (norm < 0) norm += 1
    if (norm > 0.94) norm = 1
    onScrub(Math.max(0, Math.min(1, norm)))
  }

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
      position[0] + (1 - w) * 0.45,
      position[1] - (1 - w) * 0.3,
      position[2] - (1 - w) * 0.55
    )

    rootRef.current.rotation.y = THREE.MathUtils.lerp(
      rootRef.current.rotation.y,
      -0.06 + state.pointer.x * 0.12,
      1 - Math.exp(-5 * dt)
    )
    rootRef.current.rotation.x = THREE.MathUtils.lerp(
      rootRef.current.rotation.x,
      -state.pointer.y * 0.08,
      1 - Math.exp(-5 * dt)
    )

    if (headphonesSpinRef.current) {
      headphonesSpinRef.current.rotation.y = Math.sin(t * 0.85) * 0.42
      headphonesSpinRef.current.position.y = Math.sin(t * 1.45) * 0.04
    }

    purgeAnimRef.current = THREE.MathUtils.lerp(
      purgeAnimRef.current,
      purged ? 1 : 0,
      1 - Math.exp(-5.5 * dt)
    )
    const p = purgeAnimRef.current

    if (itemGroupRef.current) {
      const s = Math.max(0.001, 1 - Math.min(1, p * 1.6))
      itemGroupRef.current.scale.setScalar(s)
      itemGroupRef.current.visible = p < 0.65
    }

    if (poofGroupRef.current) {
      poofGroupRef.current.visible = p > 0.02 && p < 0.98
      poofGroupRef.current.children.forEach((child, idx) => {
        const puff = POOF_PUFFS[idx]
        if (!puff) return
        const travel = Math.pow(p, 0.55) * puff.dist
        child.position.set(
          Math.cos(puff.angle) * travel,
          Math.sin(puff.angle) * travel * 0.68,
          ((idx % 3) - 1) * 0.18 * p
        )
        const bell = Math.sin(Math.min(1, p * 1.15) * Math.PI)
        child.scale.setScalar(Math.max(0.001, bell * 1.25))
      })
    }

    if (savedCardRef.current) {
      const appear = THREE.MathUtils.smoothstep(p, 0.32, 0.88)
      savedCardRef.current.visible = appear > 0.01
      savedCardRef.current.scale.setScalar(0.85 + 0.15 * appear)
      savedCardRef.current.position.y = Math.sin(t * 1.3) * 0.03
    }
  })

  return (
    <group
      ref={rootRef}
      position={position}
      onPointerMove={(e) => {
        if (dragging) {
          e.stopPropagation()
          updateFromPointer(e)
        }
      }}
      onPointerUp={() => {
        if (dragging) {
          setDragging(false)
          document.body.style.cursor = 'auto'
        }
      }}
    >
      {/* Dark Slate Chrono Backplate */}
      <mesh position={[0, 0, -0.18]}>
        <circleGeometry args={[1.56, 64]} />
        <meshPhysicalMaterial
          color="#161d23"
          roughness={0.3}
          metalness={0.2}
          clearcoat={0.5}
          transparent
          opacity={0.88}
        />
      </mesh>

      {/* 48 Radial Precision Hour Ticks */}
      {TICKS_48.map((tk, i) => {
        const active = freezeProgress >= tk.frac && freezeProgress > 0.005
        return (
          <mesh
            key={i}
            position={[tk.x, tk.y, -0.04]}
            rotation={[0, 0, tk.angle - Math.PI / 2]}
          >
            <boxGeometry
              args={[tk.isMajor ? 0.034 : 0.018, tk.isMajor ? 0.13 : 0.075, 0.02]}
            />
            <meshStandardMaterial
              color={active ? '#4edea3' : '#2d3741'}
              emissive={active ? '#4edea3' : '#000000'}
              emissiveIntensity={active ? 0.55 : 0}
              roughness={0.25}
            />
          </mesh>
        )
      })}

      {/* Brushed Titanium Inner Chrono Track */}
      <mesh>
        <torusGeometry args={[1.28, 0.024, 16, 96]} />
        <meshStandardMaterial color="#2c353d" metalness={0.7} roughness={0.25} />
      </mesh>

      {/* Luminous Emerald Progress Arc */}
      <mesh
        geometry={progressArcGeo}
        rotation={[0, 0, Math.PI / 2 - freezeProgress * Math.PI * 2]}
      >
        <meshStandardMaterial
          color="#00875a"
          emissive="#4edea3"
          emissiveIntensity={freezeProgress >= 0.99 ? 0.65 : 0.35}
          roughness={0.2}
        />
      </mesh>

      {/* Interactive 3D Scrubber Knob */}
      {!purged && (
        <group
          position={[handleX, handleY, 0.05]}
          onPointerOver={(e) => {
            e.stopPropagation()
            document.body.style.cursor = 'grab'
          }}
          onPointerOut={() => {
            if (!dragging) document.body.style.cursor = 'auto'
          }}
          onPointerDown={(e) => {
            e.stopPropagation()
            setDragging(true)
            document.body.style.cursor = 'grabbing'
          }}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.115, 0.115, 0.06, 32]} />
            <meshStandardMaterial color="#0f1f19" roughness={0.2} metalness={0.2} />
          </mesh>
          <mesh position={[0, 0, 0.036]}>
            <sphereGeometry args={[0.056, 20, 20]} />
            <meshBasicMaterial color={dragging ? '#6ffbbe' : '#4edea3'} toneMapped={false} />
          </mesh>
        </group>
      )}

      {/* Wide Hit Torus */}
      {!purged && (
        <mesh
          onPointerDown={(e) => {
            e.stopPropagation()
            setDragging(true)
            updateFromPointer(e)
            document.body.style.cursor = 'grabbing'
          }}
        >
          <torusGeometry args={[1.28, 0.24, 10, 48]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {/* Center Item: Obsidian Headphones + Crisp Product Plaque */}
      <group ref={itemGroupRef}>
        <group ref={headphonesSpinRef}>
          <SculptedHeadphones3D />
        </group>

        <group position={[0, -0.62, 0.08]}>
          <RoundedBox args={[1.4, 0.59, 0.06]} radius={0.07} smoothness={4}>
            <meshPhysicalMaterial
              color="#151c22"
              roughness={0.28}
              metalness={0.2}
              clearcoat={0.5}
              clearcoatRoughness={0.18}
            />
          </RoundedBox>
          <mesh position={[0, 0, 0.033]}>
            <planeGeometry args={[1.36, 0.56]} />
            <meshBasicMaterial map={itemPlaqueTex} transparent toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Mint & Jade Cloud Poof Burst */}
      <group ref={poofGroupRef} visible={false}>
        {POOF_PUFFS.map((puff, i) => (
          <mesh key={i}>
            <sphereGeometry args={[puff.size, 24, 24]} />
            <meshStandardMaterial
              color={puff.mint ? '#4edea3' : '#d1fae5'}
              emissive={puff.mint ? '#10b981' : '#4edea3'}
              emissiveIntensity={puff.mint ? 0.35 : 0.15}
              roughness={0.55}
            />
          </mesh>
        ))}
      </group>

      {/* Post-Poof Confirmation Plaque */}
      <group ref={savedCardRef} visible={false}>
        <RoundedBox args={[1.66, 0.74, 0.08]} radius={0.09} smoothness={4}>
          <meshPhysicalMaterial
            color="#10241d"
            roughness={0.25}
            metalness={0.22}
            clearcoat={0.6}
            clearcoatRoughness={0.15}
          />
        </RoundedBox>
        <mesh position={[0, 0, 0.043]}>
          <planeGeometry args={[1.6, 0.7]} />
          <meshBasicMaterial map={savedPlaqueTex} transparent toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}
