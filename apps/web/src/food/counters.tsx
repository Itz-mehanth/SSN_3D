import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { CanvasTexture, DoubleSide, Group, SRGBColorSpace } from 'three'
import { shops, type Shop } from './menu'

/** A board over the spot with what is sold there, drawn once. */
function board(shop: Shop) {
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 128
  const c = canvas.getContext('2d')!
  c.fillStyle = '#b4471f'; c.beginPath(); c.roundRect(4, 4, 376, 120, 26); c.fill()
  c.lineWidth = 6; c.strokeStyle = '#ffd27a'; c.stroke()
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff6e4'
  c.font = '700 40px "Instrument Sans Variable","Segoe UI",sans-serif'; c.fillText(shop.name, 192, 46, 344)
  c.fillStyle = '#ffd27a'; c.font = '600 32px "Instrument Sans Variable","Segoe UI",sans-serif'; c.fillText(`${shop.kind} menu`, 192, 90, 344)
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace
  return map
}

/** Marks the spot at each food counter where the menu comes up: a ring on the ground and a board above head height. */
export function FoodCounters({ height }: { height: (x: number, z: number) => number }) {
  const boards = useMemo(() => shops.map(board), [])
  useEffect(() => () => boards.forEach((map) => map.dispose()), [boards])
  const marks = useRef<(Group | null)[]>([])
  useFrame(({ camera }) => {
    shops.forEach((shop, i) => {
      const mark = marks.current[i]; if (!mark) return
      const far = Math.hypot(shop.at[0] - camera.position.x, shop.at[1] - camera.position.z)
      mark.visible = far < 70
      // Near to, the board is out of the way of the menu and the player's own view.
      if (mark.visible) { mark.position.y = height(...shop.at); mark.children[1].visible = far > 5.5 }
    })
  })
  return <>{shops.map((shop, i) => <group key={shop.place} ref={(g) => { marks.current[i] = g }} position={[shop.at[0], 0, shop.at[1]]} visible={false}>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} renderOrder={4}>
      <ringGeometry args={[0.62, 0.82, 36]} />
      <meshBasicMaterial color="#ff8a2a" side={DoubleSide} transparent opacity={0.9} depthWrite={false} polygonOffset polygonOffsetFactor={-6} polygonOffsetUnits={-20} toneMapped={false} />
    </mesh>
    <sprite position={[0, 2.75, 0]} scale={[2.1, 0.7, 1]}><spriteMaterial map={boards[i]} toneMapped={false} /></sprite>
  </group>)}</>
}
