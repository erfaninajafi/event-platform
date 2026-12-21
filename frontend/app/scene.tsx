'use client'
import { Canvas, useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Group } from 'three'
function Orbit() {
    const g = useRef<Group>(null)
    useFrame(({ clock, pointer }) => { if (g.current) { g.current.rotation.z = clock.elapsedTime * .16; g.current.rotation.y = .48 + pointer.x * .32; g.current.rotation.x = .45 + pointer.y * .24 } })
    return <group ref={g}><mesh><torusGeometry args={[2.6, .008, 8, 128]} /><meshBasicMaterial color="#ffd67c" transparent opacity={.5} /></mesh>
        {Array.from({ length: 42 }, (_, i) => <mesh key={i} position={[Math.cos(i) * 2.6, Math.sin(i) * 2.6, Math.sin(i * 12) * .15]}><sphereGeometry args={[i % 7 ? .014 : .055, 10, 8]} /><meshStandardMaterial color="#ffca63" metalness={.7} roughness={.2} /></mesh>)}</group>
}
export default function Scene() {
    const [ok, set] = useState(false)
    useEffect(() => { set(!matchMedia('(prefers-reduced-motion: reduce)').matches && !!document.createElement('canvas').getContext('webgl2')) }, [])
    return ok ? <Canvas dpr={[1, 1.4]} camera={{ position: [0, 0, 7], fov: 48 }}><ambientLight intensity={1.6} /><directionalLight position={[3, 4, 6]} intensity={3} /><Orbit /></Canvas> : null
}
