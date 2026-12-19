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
  { angle: 0.2, dist: 1.05, size: 0.2, mint: true },
  { angle: 0.75, dist: 1.22, size: 0.24, mint: false },
  { angle: 1.32, dist: 0.94, size: 0.18, mint: false },
  { angle: 1.88, dist: 1.18, size: 0.22, mint: true },
  { angle: 2.45, dist: 1.1, size: 0.25, mint: false },
  { angle: 3.02, dist: 1.14, size: 0.2, mint: false },
  { angle: 3.58, dist: 1.0, size: 0.22, mint: true },
  { angle: 4.15, dist: 1.2, size: 0.18, mint: false },
  { angle: 4.72, dist: 1.08, size: 0.24, mint: false },
  { angle: 5.28, dist: 0.92, size: 0.17, mint: true },
  { angle: 5.82, dist: 1.12, size: 0.21, mint: false },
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

function SculptedHeadphones3D() {
  return (
    <group position={[0, 0.2, 0]}>
      <mesh position={[0, 0.16, 0]}>
        <torusGeometry args={[0.52, 0.044, 20, 64, Math.PI]} />
        <meshPhysicalMaterial
          color="#242b30"
          roughness={0.28}
          metalness={0.35}
          clearcoat={0.45}
        />
      </mesh>

      <mesh position={[0, 0.16, 0]} rotation={[0, 0, Math.PI * 0.24]}>
        <torusGeometry args={[0.505, 0.054, 20, 48, Math.PI * 0.52]} />
        <meshStandardMaterial color="#161b1f" roughness={0.6} metalness={0.1} />
      </mesh>

      {/* Left Earcup */}
      <group position={[-0.52, 0.02, 0]} rotation={[0, 0, 0.12]}>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.22, 16]} />
          <meshStandardMaterial color="#9aa5a0" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0.02, -0.1, 0]} scale={[0.62, 1.05, 0.8]}>
          <sphereGeometry args={[0.24, 32, 32]} />
          <meshPhysicalMaterial
            color="#22292e"
            roughness={0.25}
            metalness={0.3}
            clearcoat={0.5}
          />
        </mesh>
        <mesh position={[0.11, -0.1, 0]} rotation={[0, Math.PI / 2, 0]} scale={[0.82, 1.06, 1]}>
          <torusGeometry args={[0.17, 0.052, 20, 40]} />
          <meshStandardMaterial color="#101417" roughness={0.68} metalness={0.05} />
        </mesh>
        <mesh position={[-0.12, -0.08, 0.08]} rotation={[0, -Math.PI / 2, 0]}>
          <ringGeometry args={[0.022, 0.036, 20]} />
          <meshBasicMaterial color="#4cc38a" toneMapped={false} />
        </mesh>
      </group>

      {/* Right Earcup */}
      <group position={[0.52, 0.02, 0]} rotation={[0, 0, -0.12]}>
        <mesh position={[0, 0.09, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.22, 16]} />
          <meshStandardMaterial color="#9aa5a0" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[-0.02, -0.1, 0]} scale={[0.62, 1.05, 0.8]}>
          <sphereGeometry args={[0.24, 32, 32]} />
          <meshPhysicalMaterial
            color="#22292e"
            roughness={0.25}
            metalness={0.3}
            clearcoat={0.5}
          />
        </mesh>
        <mesh position={[-0.11, -0.1, 0]} rotation={[0, Math.PI / 2, 0]} scale={[0.82, 1.06, 1]}>
          <torusGeometry args={[0.17, 0.052, 20, 40]} />
          <meshStandardMaterial color="#101417" roughness={0.68} metalness={0.05} />
        </mesh>
        <mesh position={[0.12, -0.08, 0.08]} rotation={[0, Math.PI / 2, 0]}>
          <ringGeometry args={[0.022, 0.036, 20]} />
          <meshBasicMaterial color="#4cc38a" toneMapped={false} />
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
        freezeProgress >= 0.99 ? 'Cart ready' : '48h freeze',
        freezeProgress >= 0.99 ? 'emerald' : 'neutral'
      ),
    [freezeProgress >= 0.99]
  )

  const savedPlaqueTex = useMemo(
    () =>
      createPlaqueTexture(
        'Item purged',
        'Sony WH-1000XM5 cleared',
        '+$240 kept',
        'emerald'
      ),
    []
  )

  const progressArcGeo = useMemo(() => {
    const arc = Math.max(0.03, freezeProgress * Math.PI * 2)
    return new THREE.TorusGeometry(1.28, 0.034, 18, 84, arc)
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
      -0.05 + state.pointer.x * 0.1,
      1 - Math.exp(-6 * dt)
    )
    rootRef.current.rotation.x = THREE.MathUtils.lerp(
      rootRef.current.rotation.x,
      -state.pointer.y * 0.06,
      1 - Math.exp(-6 * dt)
    )

    if (headphonesSpinRef.current) {
      headphonesSpinRef.current.rotation.y = THREE.MathUtils.lerp(
        headphonesSpinRef.current.rotation.y,
        0.25 + freezeProgress * 0.55 + state.pointer.x * 0.25,
        1 - Math.exp(-6 * dt)
      )
    }

    purgeAnimRef.current = THREE.MathUtils.lerp(
      purgeAnimRef.current,
      purged ? 1 : 0,
      1 - Math.exp(-6 * dt)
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
          ((idx % 3) - 1) * 0.16 * p
        )
        const bell = Math.sin(Math.min(1, p * 1.15) * Math.PI)
        child.scale.setScalar(Math.max(0.001, bell * 1.15))
      })
    }

    if (savedCardRef.current) {
      const appear = THREE.MathUtils.smoothstep(p, 0.32, 0.88)
      savedCardRef.current.visible = appear > 0.01
      savedCardRef.current.scale.setScalar(0.9 + 0.1 * appear)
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
      {/* Matte Graphite Chrono Backplate */}
      <mesh position={[0, 0, -0.18]}>
        <circleGeometry args={[1.56, 64]} />
        <meshStandardMaterial color="#151a1e" roughness={0.5} metalness={0.14} />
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
              args={[tk.isMajor ? 0.03 : 0.016, tk.isMajor ? 0.12 : 0.07, 0.02]}
            />
            <meshStandardMaterial
              color={active ? '#4cc38a' : '#2a3238'}
              emissive={active ? '#4cc38a' : '#000000'}
              emissiveIntensity={active ? 0.3 : 0}
              roughness={0.35}
            />
          </mesh>
        )
      })}

      {/* Brushed Graphite Inner Chrono Track */}
      <mesh>
        <torusGeometry args={[1.28, 0.022, 16, 96]} />
        <meshStandardMaterial color="#273036" metalness={0.5} roughness={0.35} />
      </mesh>

      {/* Emerald Progress Arc */}
      <mesh
        geometry={progressArcGeo}
        rotation={[0, 0, Math.PI / 2 - freezeProgress * Math.PI * 2]}
      >
        <meshStandardMaterial
          color="#4cc38a"
          emissive="#4cc38a"
          emissiveIntensity={freezeProgress >= 0.99 ? 0.42 : 0.2}
          roughness={0.28}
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
            <cylinderGeometry args={[0.11, 0.11, 0.055, 32]} />
            <meshStandardMaterial color="#1c2227" roughness={0.3} metalness={0.25} />
          </mesh>
          <mesh position={[0, 0, 0.034]}>
            <sphereGeometry args={[0.048, 20, 20]} />
            <meshBasicMaterial color={dragging ? '#ebf0ee' : '#4cc38a'} toneMapped={false} />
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

      {/* Center Item: Headphones + Product Plaque */}
      <group ref={itemGroupRef}>
        <group ref={headphonesSpinRef}>
          <SculptedHeadphones3D />
        </group>

        <group position={[0, -0.62, 0.08]}>
          <RoundedBox args={[1.4, 0.59, 0.055]} radius={0.055} smoothness={4}>
            <meshStandardMaterial color="#151a1e" roughness={0.38} metalness={0.14} />
          </RoundedBox>
          <mesh position={[0, 0, 0.03]}>
            <planeGeometry args={[1.36, 0.56]} />
            <meshBasicMaterial map={itemPlaqueTex} transparent toneMapped={false} />
          </mesh>
        </group>
      </group>

      {/* Clean Purge Dissolve Puffs */}
      <group ref={poofGroupRef} visible={false}>
        {POOF_PUFFS.map((puff, i) => (
          <mesh key={i}>
            <sphereGeometry args={[puff.size, 20, 20]} />
            <meshStandardMaterial
              color={puff.mint ? '#4cc38a' : '#2a3339'}
              roughness={0.6}
            />
          </mesh>
        ))}
      </group>

      {/* Post-Purge Confirmation Plaque */}
      <group ref={savedCardRef} visible={false}>
        <RoundedBox args={[1.66, 0.74, 0.07]} radius={0.07} smoothness={4}>
          <meshStandardMaterial color="#19211e" roughness={0.36} metalness={0.16} />
        </RoundedBox>
        <mesh position={[0, 0, 0.038]}>
          <planeGeometry args={[1.6, 0.7]} />
          <meshBasicMaterial map={savedPlaqueTex} transparent toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}
