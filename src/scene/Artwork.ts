import * as THREE from 'three';
import type { Artwork } from '../data/schema';
import { buildFrame, sweepRectangle } from '../frames/FrameBuilder';

const MAT_THICKNESS = 0.003; // 3 mm board
const MAT_OVERLAP = 0.006; // mat runs this far under the frame lip
const PANEL_DEPTH = 0.02; // unframed works are mounted on a 2 cm panel
const BEVEL_CORE = '#fffdf8';

export interface ArtworkObject {
  group: THREE.Group;
  data: Artwork;
  /** Outer dimensions including frame, in meters. */
  outerW: number;
  outerH: number;
  /** Total depth from the wall, in meters. */
  depth: number;
  /**
   * The wall label's box relative to the artwork's center, in meters along the
   * wall (x, + = right when facing it) and up (y). Set once the label is hung.
   */
  label?: { x: number; y: number; w: number; h: number };
  /** The image itself; see `normalizePictureLight`. */
  picture: THREE.Mesh;
  /** Meshes that should respond to pointer picking. */
  pickables: THREE.Object3D[];
}

function rectWithHole(outerW: number, outerH: number, holeW: number, holeH: number, holeX: number, holeY: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-outerW / 2, -outerH / 2);
  shape.lineTo(outerW / 2, -outerH / 2);
  shape.lineTo(outerW / 2, outerH / 2);
  shape.lineTo(-outerW / 2, outerH / 2);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(holeX - holeW / 2, holeY - holeH / 2);
  hole.lineTo(holeX - holeW / 2, holeY + holeH / 2);
  hole.lineTo(holeX + holeW / 2, holeY + holeH / 2);
  hole.lineTo(holeX + holeW / 2, holeY - holeH / 2);
  hole.closePath();
  shape.holes.push(hole);
  return new THREE.ShapeGeometry(shape);
}

/**
 * Builds one artwork with its local origin at the center of its outer edge
 * on the wall surface; +Z points into the room.
 */
export function buildArtwork(data: Artwork, texture: THREE.Texture): ArtworkObject {
  const img = texture.image as { width: number; height: number } | undefined;
  const aspect = img && img.width && img.height ? img.height / img.width : 0.75;
  const imgW = data.size.w;
  const imgH = data.size.h ?? imgW * aspect;

  const group = new THREE.Group();
  group.name = data.id;
  group.userData.artworkId = data.id;

  const mat = data.passepartout;
  const frame = data.frame;

  // Visible opening inside the frame (= mat outer edge, or the image itself).
  const openingW = mat ? imgW + mat.width.left + mat.width.right : imgW;
  const openingH = mat ? imgH + mat.width.top + mat.width.bottom : imgH;
  // Image offset inside the opening when the mat is asymmetric (e.g. bottom-weighted).
  const imgX = mat ? (mat.width.left - mat.width.right) / 2 : 0;
  const imgY = mat ? (mat.width.bottom - mat.width.top) / 2 : 0;

  const zFront = frame ? frame.depth * 0.3 : PANEL_DEPTH;

  // --- picture ---
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(imgW, imgH), pictureMaterial(texture));
  picture.position.set(imgX, imgY, zFront);
  picture.receiveShadow = true;
  picture.name = 'picture';
  group.add(picture);

  // --- passepartout ---
  if (mat) {
    const bevelW = mat.bevel ? MAT_THICKNESS * 1.2 : 0;
    const extra = frame ? MAT_OVERLAP : 0;
    const board = new THREE.Mesh(
      rectWithHole(openingW + extra * 2, openingH + extra * 2, imgW + bevelW * 2, imgH + bevelW * 2, imgX, imgY),
      new THREE.MeshStandardMaterial({ color: mat.color, roughness: 0.95, metalness: 0 }),
    );
    board.position.z = zFront + MAT_THICKNESS;
    board.receiveShadow = true;
    board.name = 'passepartout';
    group.add(board);

    if (mat.bevel) {
      const bevel = new THREE.Mesh(
        sweepRectangle({
          halfW: imgW / 2,
          halfH: imgH / 2,
          profile: [
            { d: 0, z: 0 },
            { d: bevelW, z: MAT_THICKNESS },
          ],
        }),
        new THREE.MeshStandardMaterial({ color: BEVEL_CORE, roughness: 0.9, metalness: 0 }),
      );
      bevel.position.set(imgX, imgY, zFront);
      bevel.receiveShadow = true;
      bevel.name = 'bevel';
      group.add(bevel);
    }
  }

  // --- frame or panel ---
  let outerW = openingW;
  let outerH = openingH;
  let depth = zFront;
  if (frame) {
    group.add(buildFrame(frame, openingW, openingH));
    outerW += frame.width * 2;
    outerH += frame.width * 2;
    depth = frame.depth;
  } else {
    // Unframed: a thin panel the print/canvas is mounted on.
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(openingW, openingH, PANEL_DEPTH),
      new THREE.MeshStandardMaterial({ color: '#ece9e2', roughness: 0.8 }),
    );
    panel.position.z = PANEL_DEPTH / 2 - 0.0005;
    panel.castShadow = true;
    panel.receiveShadow = true;
    panel.name = 'panel';
    group.add(panel);
    picture.castShadow = false;
  }


  group.traverse((o) => {
    o.userData.artworkId = data.id;
  });

  return { group, data, outerW, outerH, depth, picture, pickables: [group] };
}

/**
 * The picture is lit like everything else (spot falloff, frame shadows), but
 * only the light's brightness is applied, scaled by `lightNorm` so that full
 * light shows the image's own colors — no tint from warm lights, no tone mapping.
 */
function pictureMaterial(texture: THREE.Texture): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 1, metalness: 0, envMapIntensity: 0 });
  material.toneMapped = false;
  const lightNorm = { value: 1 };
  material.userData.lightNorm = lightNorm;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lightNorm = lightNorm;
    shader.fragmentShader = ('uniform float lightNorm;\n' + shader.fragmentShader)
      // Light a white surface; the image is applied after lighting.
      .replace('#include <map_fragment>', 'vec4 pictureTexel = texture2D( map, vMapUv );')
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight = pictureTexel.rgb * min( dot( totalDiffuse, vec3( 0.2126, 0.7152, 0.0722 ) ) * lightNorm, 1.0 );
        #include <opaque_fragment>`,
      );
  };
  return material;
}
