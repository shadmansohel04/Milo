import { MutableRefObject, useEffect, useState } from 'react'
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
  const yMobileShift = isMobile ? 0.92 : 0.02
  const objScale = isMobile ? 0.68 : 1

  const [weights, setWeights] = useState<number[]>([1, 0, 0, 0, 0])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)

    // Subtle pointer framing shift only (no vertical scroll drift)
    const targetX = state.pointer.x * 0.06
    const targetY = 0.02 + state.pointer.y * 0.035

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
      <color attach="background" args={['#0f1316']} />

      {/* Quiet Neutral Studio Lighting — color lives in the objects, not the lights */}
      <ambientLight intensity={0.58} color="#e6ecea" />
      <directionalLight position={[5, 8, 6]} intensity={1.4} color="#f2f5f4" />
      <directionalLight position={[-6, 3, 4]} intensity={0.55} color="#cdd6d3" />

      <Environment resolution={256}>
        <group rotation={[-Math.PI / 4, 0, 0]}>
          <Lightformer
            form="rect"
            intensity={1.9}
            position={[0, 5, -2]}
            scale={[10, 5, 1]}
            color="#eef2f0"
          />
          <Lightformer
            form="circle"
            intensity={1.2}
            position={[6, 2, 3]}
            scale={4}
            color="#d5dedb"
          />
          <Lightformer
            form="rect"
            intensity={0.85}
            position={[-6, -2, 2]}
            scale={[6, 4, 1]}
            color="#b8c4c0"
          />
        </group>
      </Environment>

      {/* Soft Neutral Studio Ground Contact Shadows */}
      <ContactShadows
        position={[0, isMobile ? -0.35 : -1.36, 0]}
        opacity={0.44}
        scale={10}
        blur={2.4}
        far={4}
        color="#050708"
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
    <div className="canvas-layer">
      {webglOk && (
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 0.02, 6.4], fov: 39 }}
          gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        >
          <StudioRig {...props} />
        </Canvas>
      )}
    </div>
  )
}
