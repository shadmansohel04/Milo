import { MutableRefObject, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer } from '@react-three/drei'
import * as THREE from 'three'
import { isWebGLAvailable } from '../utils/webgl'
import { MiloCore3D } from './beats/MiloCore3D'
import { UnifiedAccounts3D } from './beats/UnifiedAccounts3D'
import { FreezeTimer3D } from './beats/FreezeTimer3D'
import { BudgetState, SelfHealBudgets3D } from './beats/SelfHealBudgets3D'
import { OutroOrb3D } from './beats/OutroOrb3D'

export interface SceneStateProps {
  chapterWeightsRef: MutableRefObject<number[]>
  week: number
  freezeProgress: number
  onScrubFreeze: (next: number) => void
  purged: boolean
  budgetState: BudgetState
  diningSpent: number
}

/**
 * Super subtle 3D architectural banking ledger backdrop:
 * faint concentric wealth-orbit rings & fine vertical ledger hairlines.
 */
function SubtleBankingBackdrop() {
  const groupRef = useRef<THREE.Group>(null)

  const ledgerLinesGeo = useMemo(() => {
    const pts: THREE.Vector3[] = []
    for (let x = -7; x <= 7; x += 1.4) {
      pts.push(new THREE.Vector3(x, -4.5, 0), new THREE.Vector3(x, 4.5, 0))
    }
    for (let y = -3.6; y <= 3.6; y += 1.2) {
      pts.push(new THREE.Vector3(-8, y, 0), new THREE.Vector3(8, y, 0))
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts)
    return geo
  }, [])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    if (!groupRef.current) return
    groupRef.current.position.x = THREE.MathUtils.lerp(
      groupRef.current.position.x,
      -state.pointer.x * 0.18,
      1 - Math.exp(-3 * dt)
    )
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      -state.pointer.y * 0.12,
      1 - Math.exp(-3 * dt)
    )
  })

  return (
    <group ref={groupRef} position={[0, 0, -4.4]}>
      <lineSegments geometry={ledgerLinesGeo}>
        <lineBasicMaterial color="#4edea3" transparent opacity={0.045} />
      </lineSegments>

      {[2.4, 3.6, 4.9].map((r, i) => (
        <mesh key={r} position={[1.4, 0.1, -0.2]}>
          <ringGeometry args={[r, r + 0.012, 96]} />
          <meshBasicMaterial
            color="#4edea3"
            transparent
            opacity={0.075 - i * 0.018}
          />
        </mesh>
      ))}
    </group>
  )
}

function StudioRig({
  chapterWeightsRef,
  week,
  freezeProgress,
  onScrubFreeze,
  purged,
  budgetState,
  diningSpent,
}: SceneStateProps) {
  const { camera, viewport } = useThree()
  const isMobile = viewport.width < 5.8
  const xOffset = isMobile ? 0 : Math.min(1.92, viewport.width * 0.225)
  const yMobileShift = isMobile ? 0.92 : 0.04
  const objScale = isMobile ? 0.68 : 1

  const [weights, setWeights] = useState<number[]>([1, 0, 0, 0, 0])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    const targetX = state.pointer.x * 0.09
    const targetY = 0.04 + state.pointer.y * 0.05

    camera.position.x = THREE.MathUtils.lerp(
      camera.position.x,
      targetX,
      1 - Math.exp(-5 * dt)
    )
    camera.position.y = THREE.MathUtils.lerp(
      camera.position.y,
      targetY,
      1 - Math.exp(-5 * dt)
    )
    camera.lookAt(0, 0, 0)

    const next = chapterWeightsRef.current
    setWeights((prev) => {
      let changed = false
      for (let i = 0; i < 5; i++) {
        if (Math.abs((prev[i] ?? 0) - (next[i] ?? 0)) > 0.002) {
          changed = true
          break
        }
      }
      return changed ? [...next] : prev
    })
  })

  return (
    <>
      <ambientLight intensity={0.62} color="#dce8e2" />
      <directionalLight position={[5, 8, 6]} intensity={1.45} color="#eef4f0" />
      <directionalLight position={[-6, 3, 4]} intensity={0.82} color="#4edea3" />
      <pointLight position={[0, 2.5, 4]} intensity={0.55} color="#4edea3" />

      <Environment resolution={256}>
        <group rotation={[-Math.PI / 4, 0, 0]}>
          <Lightformer
            form="rect"
            intensity={2.0}
            position={[0, 5, -2]}
            scale={[11, 5, 1]}
            color="#e4ece8"
          />
          <Lightformer
            form="circle"
            intensity={1.35}
            position={[6, 2, 3]}
            scale={4.5}
            color="#cfdcd5"
          />
          <Lightformer
            form="rect"
            intensity={1.2}
            position={[-6, -2, 2]}
            scale={[6, 4, 1]}
            color="#4edea3"
          />
        </group>
      </Environment>

      <SubtleBankingBackdrop />

      <ContactShadows
        position={[0, isMobile ? -0.35 : -1.36, 0]}
        opacity={0.48}
        scale={11}
        blur={2.4}
        far={4.2}
        color="#000000"
      />

      <MiloCore3D
        position={[xOffset, yMobileShift, 0]}
        scale={objScale}
        weight={weights[0] ?? 1}
      />

      <UnifiedAccounts3D
        position={[-xOffset, yMobileShift, 0]}
        scale={objScale}
        weight={weights[1] ?? 0}
        week={week}
      />

      <FreezeTimer3D
        position={[xOffset, yMobileShift, 0]}
        scale={objScale}
        weight={weights[2] ?? 0}
        freezeProgress={freezeProgress}
        onScrub={onScrubFreeze}
        purged={purged}
      />

      <SelfHealBudgets3D
        position={[-xOffset, yMobileShift, 0]}
        scale={objScale}
        weight={weights[3] ?? 0}
        budgetState={budgetState}
        diningSpent={diningSpent}
      />

      <OutroOrb3D
        position={[xOffset, yMobileShift, 0]}
        scale={objScale}
        weight={weights[4] ?? 0}
      />
    </>
  )
}

export function SceneCanvas(props: SceneStateProps) {
  const [webglOk, setWebglOk] = useState(true)

  useEffect(() => {
    setWebglOk(isWebGLAvailable())
  }, [])

  return (
    <div className="canvas-layer studio-bg">
      {webglOk && (
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 0.04, 6.4], fov: 39 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
        >
          <StudioRig {...props} />
        </Canvas>
      )}
    </div>
  )
}
