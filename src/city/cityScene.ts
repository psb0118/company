import * as THREE from 'three';
import type { Company, Facility, FacilityType, WorldState } from '../types/game';
import { FACILITIES } from '../game/data/industries';

export interface CitySelection {
  companyId: string;
  facilityId: string;
}

const TYPE_HEIGHT: Record<FacilityType, number> = {
  hq: 20,
  factory: 6,
  lab: 12,
  logistics: 5.5,
  office: 11,
  branch: 16,
};

const TYPE_FOOTPRINT: Record<FacilityType, { w: number; d: number }> = {
  hq: { w: 6.4, d: 6.4 },
  factory: { w: 9, d: 7 },
  lab: { w: 6, d: 6 },
  logistics: { w: 9.5, d: 7.5 },
  office: { w: 5.2, d: 5.2 },
  branch: { w: 5.8, d: 5.8 },
};

const TOWER_TYPES: FacilityType[] = ['hq', 'office', 'branch', 'lab'];

/** Builds a facade texture with a window grid and a matching emissive map. */
function makeFacade(
  wallColor: string,
  glassColor: string,
  cols: number,
  rows: number,
  litChance: number,
  stripe?: boolean,
): { map: THREE.CanvasTexture; emissiveMap: THREE.CanvasTexture } {
  const cell = 12;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const lit = document.createElement('canvas');
  lit.width = canvas.width;
  lit.height = canvas.height;
  const ctx = canvas.getContext('2d');
  const litCtx = lit.getContext('2d');
  if (ctx && litCtx) {
    ctx.fillStyle = wallColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    litCtx.fillStyle = '#000000';
    litCtx.fillRect(0, 0, lit.width, lit.height);
    if (stripe) {
      ctx.fillStyle = 'rgba(0,0,0,0.14)';
      for (let y = 0; y < canvas.height; y += cell / 2) ctx.fillRect(0, y, canvas.width, 2);
    }
    let seed = 9173;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const x = col * cell + 2;
        const y = row * cell + 2;
        const w = cell - 4;
        const h = cell - 4;
        const isLit = rnd() < litChance;
        const glass = new THREE.Color(glassColor).offsetHSL(0, 0, (rnd() - 0.5) * 0.12);
        ctx.fillStyle = isLit ? '#ffe3b0' : `#${glass.getHexString()}`;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        if (isLit) {
          litCtx.fillStyle = 'rgba(255,214,150,0.95)';
          litCtx.fillRect(x, y, w, h);
        }
      }
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const emissiveMap = new THREE.CanvasTexture(lit);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return { map, emissiveMap };
}

function makeSky(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#3c6a98');
    gradient.addColorStop(0.5, '#7ea6c6');
    gradient.addColorStop(1, '#d3e2ec');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 8, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class CityRenderer {
  private container: HTMLElement;
  private onSelect: (selection: CitySelection | null) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private buildingRoot = new THREE.Group();
  private decorationRoot = new THREE.Group();
  private clickable: THREE.Object3D[] = [];
  private selectionRing: THREE.Mesh;
  private signature = '';
  private world: WorldState | null = null;
  private selected: CitySelection | null = null;
  private rafHandle = 0;
  private resizeObserver: ResizeObserver;
  private target = new THREE.Vector3(0, 3, 0);
  private theta = Math.PI * 0.32;
  private phi = 0.9;
  private radius = 92;
  private dragging = false;
  private moved = false;
  private lastX = 0;
  private lastY = 0;
  private button = 0;
  private traffic: Array<{ mesh: THREE.Mesh; axis: 'x' | 'z'; z: number; speed: number; offset: number }> = [];

  constructor(container: HTMLElement, onSelect: (selection: CitySelection | null) => void) {
    this.container = container;
    this.onSelect = onSelect;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setSize(container.clientWidth || 800, container.clientHeight || 520);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = makeSky();
    this.scene.fog = new THREE.Fog('#b8cad9', 120, 260);
    this.camera = new THREE.PerspectiveCamera(52, (container.clientWidth || 800) / (container.clientHeight || 520), 0.5, 400);

    this.setupLights();
    this.setupGround();
    this.setupDecor();
    this.scene.add(this.buildingRoot);
    this.scene.add(this.decorationRoot);

    const ringGeometry = new THREE.RingGeometry(3.8, 4.7, 48);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.9, side: THREE.DoubleSide });
    this.selectionRing = new THREE.Mesh(ringGeometry, ringMaterial);
    this.selectionRing.rotation.x = -Math.PI / 2;
    this.selectionRing.position.y = 0.06;
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.updateCamera();
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(container);
    this.animate();
  }

  private setupLights(): void {
    const hemisphere = new THREE.HemisphereLight(0xdff1ff, 0x7a8794, 1.15);
    this.scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(0xffffff, 0.35);
    this.scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff2da, 2.1);
    sun.position.set(62, 96, 44);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -80;
    sun.shadow.camera.right = 80;
    sun.shadow.camera.top = 80;
    sun.shadow.camera.bottom = -80;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xbcd7ff, 0.5);
    fill.position.set(-48, 34, -38);
    this.scene.add(fill);
    const plaza = new THREE.PointLight(0xffe7b8, 18, 42, 2);
    plaza.position.set(0, 9, 0);
    this.scene.add(plaza);
  }

  private setupGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: '#6f7f8c', roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const roadMaterial = new THREE.MeshStandardMaterial({ color: '#3f4b57', roughness: 0.92, metalness: 0.04 });
    const laneMaterial = new THREE.MeshBasicMaterial({ color: '#e8eef3' });
    const crossMaterial = new THREE.MeshBasicMaterial({ color: '#dfe7ee' });
    for (let offset = -36; offset <= 28; offset += 8) {
      const horizontal = new THREE.Mesh(new THREE.BoxGeometry(176, 0.06, 3.6), roadMaterial);
      horizontal.position.set(0, 0.02, offset + 4);
      horizontal.receiveShadow = true;
      this.scene.add(horizontal);
      const vertical = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.06, 176), roadMaterial);
      vertical.position.set(offset + 4, 0.02, 0);
      vertical.receiveShadow = true;
      this.scene.add(vertical);
      for (let dash = -82; dash <= 82; dash += 12) {
        const dashX = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.04, 0.22), laneMaterial);
        dashX.position.set(dash, 0.06, offset + 4);
        this.scene.add(dashX);
        const dashZ = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 4.4), laneMaterial);
        dashZ.position.set(offset + 4, 0.06, dash);
        this.scene.add(dashZ);
      }
    }

    for (let x = -32; x <= 32; x += 8) {
      for (let z = -32; z <= 32; z += 8) {
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(7.4, 0.16, 7.4),
          new THREE.MeshStandardMaterial({ color: '#a3afb9', roughness: 0.95 }),
        );
        pad.position.set(x, 0.06, z);
        pad.receiveShadow = true;
        this.scene.add(pad);
        // Crosswalk stripes at the pavement corners.
        if ((x + z) % 16 === 0) {
          for (let stripe = 0; stripe < 5; stripe += 1) {
            const walk = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 2.6), crossMaterial);
            walk.position.set(x + 3.9 - stripe * 0.9, 0.1, z + 5.9);
            this.scene.add(walk);
          }
        }
      }
    }

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(9.4, 9.4, 0.18, 64),
      new THREE.MeshStandardMaterial({ color: '#b9c5cf', roughness: 0.75, metalness: 0.05 }),
    );
    plaza.position.y = 0.12;
    plaza.receiveShadow = true;
    this.scene.add(plaza);
    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(9.5, 10.1, 64),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = 0.23;
    this.scene.add(glowRing);

    // Street trees and parks around the plaza.
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#6b5540', roughness: 0.9 });
    const leafMaterial = new THREE.MeshStandardMaterial({ color: '#4f7a45', roughness: 0.85 });
    for (let index = 0; index < 18; index += 1) {
      const angle = (index / 18) * Math.PI * 2;
      const distance = 14 + (index % 3) * 2.5;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.5, 6), trunkMaterial);
      trunk.position.set(x, 0.75, z);
      trunk.castShadow = true;
      this.scene.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.05 + (index % 3) * 0.12, 10, 8), leafMaterial);
      crown.position.set(x, 2.3, z);
      crown.castShadow = true;
      this.scene.add(crown);
    }

    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#5c6773', roughness: 0.6, metalness: 0.4 });
    const lampMaterial = new THREE.MeshBasicMaterial({ color: '#fff3c4' });
    for (let x = -32; x <= 32; x += 16) {
      for (const z of [-6, 6]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.6, 6), poleMaterial);
        pole.position.set(x + 2, 2.3, z + 1.4);
        pole.castShadow = true;
        this.scene.add(pole);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.08), poleMaterial);
        arm.position.set(x + 2.5, 4.55, z + 1.4);
        this.scene.add(arm);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), lampMaterial);
        lamp.position.set(x + 3.0, 4.5, z + 1.4);
        this.scene.add(lamp);
      }
    }
  }

  private setupDecor(): void {
    let seed = 1337;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const distantColors = ['#b3bfc9', '#a8b5c0', '#bcc7d0'];
    for (let index = 0; index < 56; index += 1) {
      const angle = (index / 56) * Math.PI * 2 + rnd() * 0.09;
      const distance = 56 + rnd() * 32;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (Math.abs(x) < 36 && Math.abs(z) < 36) continue;
      const height = 6 + rnd() * 26;
      const width = 3 + rnd() * 3.4;
      const columns = Math.max(3, Math.round(width * 1.4));
      const rows = Math.max(4, Math.round(height / 3));
      const facade = makeFacade(distantColors[index % 3], '#56697c', columns, rows, 0.18);
      const material = new THREE.MeshStandardMaterial({
        map: facade.map,
        emissiveMap: facade.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.35,
        roughness: 0.85,
      });
      const roof = new THREE.MeshStandardMaterial({ color: '#6c7783', roughness: 0.9 });
      const tower = new THREE.Mesh(new THREE.BoxGeometry(width, height, width), [material, material, roof, roof, material, material]);
      tower.position.set(x, height / 2, z);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.decorationRoot.add(tower);
      if (index % 4 === 0) {
        const cap = new THREE.Mesh(new THREE.BoxGeometry(width * 0.6, 2.4, width * 0.6), material);
        cap.position.set(x, height + 1.2, z);
        this.decorationRoot.add(cap);
      }
    }

    for (let index = 0; index < 30; index += 1) {
      const angle = rnd() * Math.PI * 2;
      const distance = 36 + rnd() * 18;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (Math.abs(x) < 32 && Math.abs(z) < 32) continue;
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.18, 1.6, 5),
        new THREE.MeshStandardMaterial({ color: '#6b5540' }),
      );
      trunk.position.set(x, 0.8, z);
      this.decorationRoot.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(1.3, 9, 7),
        new THREE.MeshStandardMaterial({ color: index % 3 === 0 ? '#5b8a4a' : '#4d7940', roughness: 0.9 }),
      );
      crown.position.set(x, 2.8, z);
      crown.castShadow = true;
      this.decorationRoot.add(crown);
    }

    // Light traffic.
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#d7dee6', roughness: 0.45, metalness: 0.25 });
    const windowMaterial = new THREE.MeshStandardMaterial({ color: '#33465a', roughness: 0.3, metalness: 0.4 });
    for (let index = 0; index < 22; index += 1) {
      const axis = index % 2 === 0 ? 'x' : 'z';
      const lane = Math.floor(rnd() * 8) * 8 - 28 + 4;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 1.9), bodyMaterial);
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.34, 1.0), windowMaterial);
      cabin.position.set(0, 0.36, -0.1);
      body.add(cabin);
      body.position.y = 0.32;
      body.castShadow = true;
      this.scene.add(body);
      this.traffic.push({
        mesh: body,
        axis,
        z: lane,
        speed: 3.5 + rnd() * 4,
        offset: rnd() * 60 - 30,
      });
    }
  }

  update(world: WorldState): void {
    const first = !this.world;
    this.world = world;
    const signature = this.signatureOf(world);
    if (signature !== this.signature) {
      this.signature = signature;
      this.rebuild(world);
    }
    if (first) {
      const player = world.companies.find((company) => company.isPlayer);
      const hq = player?.facilities.find((facility) => facility.type === 'hq');
      this.radius = this.container.clientWidth < 620 ? 132 : 96;
      if (hq) {
        this.target.set(hq.x, 3, hq.z);
        this.updateCamera();
      }
    }
    this.syncSelection();
  }

  private signatureOf(world: WorldState): string {
    return world.companies
      .map((company) =>
        company.facilities
          .map((facility) => `${company.id}:${facility.id}:${facility.level}:${facility.constructionDaysLeft}:${facility.x},${facility.z}:${company.color}:${company.bankrupt}`)
          .join(';'),
      )
      .join('|');
  }

  private rebuild(world: WorldState): void {
    while (this.buildingRoot.children.length > 0) {
      const child = this.buildingRoot.children[0];
      this.buildingRoot.remove(child);
      this.disposeObject(child);
    }
    this.clickable = [];
    for (const company of world.companies) {
      for (const facility of company.facilities) {
        this.buildFacility(company, facility);
      }
    }
  }

  private buildFacility(company: Company, facility: Facility): void {
    const group = new THREE.Group();
    const footprint = TYPE_FOOTPRINT[facility.type];
    const baseHeight = TYPE_HEIGHT[facility.type];
    const underConstruction = facility.constructionDaysLeft > 0;
    const height = underConstruction
      ? Math.max(1.4, baseHeight * 0.28)
      : baseHeight + (facility.level - 1) * (facility.type === 'factory' ? 1.2 : 2.8);
    const tower = TOWER_TYPES.includes(facility.type);
    const accent = new THREE.Color(company.bankrupt ? '#7d8792' : company.color);
    const wall = accent.clone().lerp(new THREE.Color('#e9eef3'), 0.76);
    const wallHex = `#${wall.getHexString()}`;
    const glassHex = `#${accent.clone().lerp(new THREE.Color('#33526d'), 0.82).getHexString()}`;

    const columns = Math.max(3, Math.min(12, Math.round(footprint.w * 1.35)));
    const rows = Math.max(4, Math.min(22, Math.round(height / 2.6)));
    const facade = makeFacade(
      underConstruction ? '#a6acb4' : wallHex,
      glassHex,
      columns,
      rows,
      tower ? 0.32 : 0.12,
      facility.type === 'factory' || facility.type === 'logistics',
    );
    const sideMaterial = new THREE.MeshStandardMaterial({
      map: facade.map,
      emissiveMap: facade.emissiveMap,
      emissive: 0xffffff,
      emissiveIntensity: underConstruction ? 0.12 : 0.5,
      roughness: facility.type === 'hq' || facility.type === 'branch' ? 0.45 : 0.7,
      metalness: facility.type === 'hq' || facility.type === 'branch' ? 0.28 : 0.12,
    });
    const roofMaterial = new THREE.MeshStandardMaterial({
      color: underConstruction ? '#8e959d' : '#9aa6b2',
      roughness: 0.9,
      metalness: 0.08,
    });

    // Podium / plinth around the plot.
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(footprint.w + 1.6, 0.35, footprint.d + 1.6),
      new THREE.MeshStandardMaterial({
        color: underConstruction ? '#9aa1a9' : `#${accent.clone().lerp(new THREE.Color('#b7c2cb'), 0.8).getHexString()}`,
        roughness: 0.9,
      }),
    );
    pad.position.y = 0.18;
    pad.receiveShadow = true;
    group.add(pad);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(footprint.w, height, footprint.d),
      [sideMaterial, sideMaterial, roofMaterial, roofMaterial, sideMaterial, sideMaterial],
    );
    body.position.y = height / 2 + 0.3;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Roof parapet and rooftop equipment.
    if (!underConstruction) {
      const parapetMaterial = new THREE.MeshStandardMaterial({ color: '#c3ced8', roughness: 0.8 });
      const parapetHeight = 0.45;
      for (const [dx, dz, w, d] of [
        [0, footprint.d / 2, footprint.w, 0.3],
        [0, -footprint.d / 2, footprint.w, 0.3],
        [footprint.w / 2, 0, 0.3, footprint.d],
        [-footprint.w / 2, 0, 0.3, footprint.d],
      ] as Array<[number, number, number, number]>) {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(w, parapetHeight, d), parapetMaterial);
        piece.position.set(dx, height + 0.3 + parapetHeight / 2, dz);
        group.add(piece);
      }
      const unitMaterial = new THREE.MeshStandardMaterial({ color: '#aab6c2', roughness: 0.75, metalness: 0.2 });
      for (let index = 0; index < (tower ? 2 : 3); index += 1) {
        const unit = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.9), unitMaterial);
        unit.position.set(
          (index - 1) * 1.5 + (index === 1 ? 0.4 : 0),
          height + 0.95,
          (index % 2 === 0 ? 1 : -1) * 0.9,
        );
        unit.castShadow = true;
        group.add(unit);
      }
      if (tower) {
        const antenna = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.08, 3.4, 6),
          new THREE.MeshStandardMaterial({ color: '#c2ccd6', metalness: 0.6, roughness: 0.4 }),
        );
        antenna.position.set(0, height + 2.6, 0);
        group.add(antenna);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: '#f87171' }));
        beacon.position.set(0, height + 4.3, 0);
        group.add(beacon);
      }

      // Entrance with a glass lobby and canopy.
      const lobby = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(footprint.w * 0.55, 3.4), 2.1, 0.35),
        new THREE.MeshStandardMaterial({ color: '#2c4358', emissive: '#7cc4e8', emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.3 }),
      );
      lobby.position.set(0, 1.35, footprint.d / 2 + 0.18);
      group.add(lobby);
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(Math.min(footprint.w * 0.7, 4.4), 0.18, 1.5),
        new THREE.MeshStandardMaterial({ color: '#dbe4ec', roughness: 0.6, metalness: 0.25 }),
      );
      canopy.position.set(0, 2.7, footprint.d / 2 + 0.75);
      canopy.castShadow = true;
      group.add(canopy);
    }

    // HQ gets a setback tower and a crown.
    if (facility.type === 'hq' && !underConstruction) {
      const upperHeight = height * 0.42;
      const upperFacade = makeFacade(wallHex, glassHex, Math.max(3, columns - 2), Math.max(3, Math.round(upperHeight / 2.4)), 0.34);
      const upperMaterial = new THREE.MeshStandardMaterial({
        map: upperFacade.map,
        emissiveMap: upperFacade.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
        roughness: 0.4,
        metalness: 0.3,
      });
      const upper = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 0.7, upperHeight, footprint.d * 0.7),
        [upperMaterial, upperMaterial, roofMaterial, roofMaterial, upperMaterial, upperMaterial],
      );
      upper.position.y = height + 0.3 + upperHeight / 2;
      upper.castShadow = true;
      group.add(upper);
      const crown = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 0.42, 1.6, footprint.d * 0.42),
        new THREE.MeshStandardMaterial({ color: `#${accent.getHexString()}`, emissive: accent, emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.35 }),
      );
      crown.position.y = height + 0.3 + upperHeight + 0.8;
      group.add(crown);
      const label = this.makeLabel(company.name, company.color);
      label.position.set(0, height + upperHeight + 5.2, 0);
      group.add(label);
    }

    if (facility.type === 'factory') {
      const chimneyMaterial = new THREE.MeshStandardMaterial({ color: '#b7c0c9', roughness: 0.85 });
      for (const offset of [-2.1, 2.1]) {
        const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, height + 5, 12), chimneyMaterial);
        chimney.position.set(offset, (height + 5) / 2, -footprint.d * 0.24);
        chimney.castShadow = true;
        group.add(chimney);
        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(0.47, 0.47, 0.5, 12),
          new THREE.MeshStandardMaterial({ color: '#e2e8ee', roughness: 0.7 }),
        );
        band.position.set(offset, height + 4.6, -footprint.d * 0.24);
        group.add(band);
      }
      const dockMaterial = new THREE.MeshStandardMaterial({ color: '#4a5a69', roughness: 0.7 });
      for (let index = 0; index < 3; index += 1) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.9, 0.14), dockMaterial);
        door.position.set(-2.6 + index * 2.6, 1.25, footprint.d / 2 + 0.05);
        group.add(door);
      }
      for (let index = 0; index < 3; index += 1) {
        const skylight = new THREE.Mesh(
          new THREE.BoxGeometry(footprint.w * 0.24, 0.12, footprint.d * 0.5),
          new THREE.MeshStandardMaterial({ color: '#cfe6f3', emissive: '#9ed4ea', emissiveIntensity: 0.25, roughness: 0.3 }),
        );
        skylight.position.set(-2.6 + index * 2.6, height + 0.38, 0.4);
        group.add(skylight);
      }
    }

    if (facility.type === 'lab' && !underConstruction) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(footprint.w * 0.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({
          color: '#9fd3e6',
          emissive: '#7fd0ea',
          emissiveIntensity: 0.3,
          roughness: 0.15,
          metalness: 0.35,
          transparent: true,
          opacity: 0.82,
        }),
      );
      dome.position.y = height + 0.3;
      dome.castShadow = true;
      group.add(dome);
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(footprint.w * 0.42, footprint.w * 0.42, 0.5, 24),
        new THREE.MeshStandardMaterial({ color: '#cdd8e2', roughness: 0.6 }),
      );
      collar.position.y = height + 0.3;
      group.add(collar);
    }

    if (facility.type === 'logistics' && !underConstruction) {
      const doorMaterial = new THREE.MeshStandardMaterial({ color: '#7b8894', roughness: 0.8, metalness: 0.15 });
      for (let index = 0; index < 4; index += 1) {
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.4, 0.16), doorMaterial);
        door.position.set(-3.3 + index * 2.2, 1.5, footprint.d / 2 + 0.06);
        group.add(door);
      }
      const ventMaterial = new THREE.MeshStandardMaterial({ color: '#c4ced8', roughness: 0.7 });
      for (let index = 0; index < 3; index += 1) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.45, 1.0), ventMaterial);
        vent.position.set(-2.8 + index * 2.8, height + 0.55, 0);
        group.add(vent);
      }
    }

    if (facility.type === 'branch' && !underConstruction) {
      const terrace = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 0.82, 0.22, footprint.d * 0.82),
        new THREE.MeshStandardMaterial({ color: '#d5dee7', roughness: 0.6 }),
      );
      terrace.position.y = height * 0.62;
      group.add(terrace);
    }

    if (underConstruction) {
      const wire = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 1.02, typeToFullHeight(facility), footprint.d * 1.02),
        new THREE.MeshBasicMaterial({ color: '#f59e0b', wireframe: true, transparent: true, opacity: 0.35 }),
      );
      wire.position.y = typeToFullHeight(facility) / 2 + 0.2;
      group.add(wire);
      const scaffoldMaterial = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.6, metalness: 0.3 });
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.35, height + 10, 0.35), scaffoldMaterial);
      mast.position.set(footprint.w / 2 + 1.4, (height + 10) / 2, 0);
      group.add(mast);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.26, 0.26), scaffoldMaterial);
      arm.position.set(footprint.w / 2 - 2.4, height + 9.8, 0);
      group.add(arm);
      const hook = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), scaffoldMaterial);
      hook.position.set(footprint.w / 2 + 1.4 - 3.4, height + 8.9, 0);
      group.add(hook);
    }

    group.position.set(facility.x, 0, facility.z);
    group.traverse((object) => {
      object.userData.companyId = company.id;
      object.userData.facilityId = facility.id;
    });
    group.userData.companyId = company.id;
    group.userData.facilityId = facility.id;
    this.buildingRoot.add(group);
    this.clickable.push(group);
  }

  private makeLabel(text: string, color: string): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 160;
    const context = canvas.getContext('2d');
    if (context) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = 'rgba(12,20,30,0.86)';
      roundRect(context, 8, 24, 624, 112, 22);
      context.fill();
      context.strokeStyle = color;
      context.lineWidth = 4;
      roundRect(context, 8, 24, 624, 112, 22);
      context.stroke();
      context.font = 'bold 54px "Malgun Gothic", "Segoe UI", sans-serif';
      context.fillStyle = '#eef4fa';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(text.length > 14 ? `${text.slice(0, 13)}…` : text, 320, 84);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(7.5, 1.9, 1);
    return sprite;
  }

  private disposeObject(object: THREE.Object3D): void {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((item) => disposeMaterial(item));
      else if (material) disposeMaterial(material);
    });
  }

  setSelected(selection: CitySelection | null): void {
    this.selected = selection;
    this.syncSelection();
  }

  private syncSelection(): void {
    if (!this.selected || !this.world) {
      this.selectionRing.visible = false;
      return;
    }
    const company = this.world.companies.find((item) => item.id === this.selected?.companyId);
    const facility = company?.facilities.find((item) => item.id === this.selected?.facilityId);
    if (!facility) {
      this.selectionRing.visible = false;
      return;
    }
    this.selectionRing.position.set(facility.x, 0.22, facility.z);
    this.selectionRing.visible = true;
  }

  focusPlayer(): void {
    const world = this.world;
    if (!world) return;
    const player = world.companies.find((company) => company.isPlayer);
    const hq = player?.facilities.find((facility) => facility.type === 'hq') ?? player?.facilities[0];
    if (hq) {
      this.target.set(hq.x, 3, hq.z);
      this.radius = this.container.clientWidth < 620 ? 105 : 72;
      this.updateCamera();
    }
  }

  focusFacility(facilityId: string): void {
    const world = this.world;
    if (!world) return;
    for (const company of world.companies) {
      const facility = company.facilities.find((item) => item.id === facilityId);
      if (facility) {
        this.target.set(facility.x, 3, facility.z);
        this.radius = Math.min(this.radius, 48);
        this.updateCamera();
        return;
      }
    }
  }

  rotateBy(delta: number): void {
    this.theta += delta;
    this.updateCamera();
  }

  zoomBy(factor: number): void {
    this.radius = THREE.MathUtils.clamp(this.radius * factor, 26, 150);
    this.updateCamera();
  }

  resetView(): void {
    this.theta = Math.PI * 0.32;
    this.phi = 0.9;
    this.radius = 92;
    this.target.set(0, 3, 0);
    this.updateCamera();
  }

  dispose(): void {
    cancelAnimationFrame(this.rafHandle);
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.disposeObject(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private animate = (): void => {
    this.rafHandle = requestAnimationFrame(this.animate);
    const clock = performance.now() / 1000;
    for (const vehicle of this.traffic) {
      const travel = ((clock * vehicle.speed + vehicle.offset + 75) % 150) - 75;
      const direction = vehicle.offset > 0 ? 1 : -1;
      if (vehicle.axis === 'x') {
        vehicle.mesh.position.set(travel * direction, 0.32, vehicle.z);
        vehicle.mesh.rotation.y = direction > 0 ? Math.PI / 2 : -Math.PI / 2;
      } else {
        vehicle.mesh.position.set(vehicle.z, 0.32, travel * direction);
        vehicle.mesh.rotation.y = direction > 0 ? 0 : Math.PI;
      }
    }
    this.renderer.render(this.scene, this.camera);
  };

  private updateCamera(): void {
    const sinPhi = Math.sin(this.phi);
    this.camera.position.set(
      this.target.x + this.radius * sinPhi * Math.cos(this.theta),
      this.target.y + this.radius * Math.cos(this.phi),
      this.target.z + this.radius * sinPhi * Math.sin(this.theta),
    );
    this.camera.lookAt(this.target);
  }

  private pick(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects(this.clickable, true);
    if (intersections.length === 0) {
      this.selected = null;
      this.syncSelection();
      this.onSelect(null);
      return;
    }
    let object: THREE.Object3D | null = intersections[0].object;
    while (object && !object.userData.facilityId) object = object.parent;
    if (object?.userData.facilityId && object.userData.companyId) {
      const selection = { companyId: object.userData.companyId as string, facilityId: object.userData.facilityId as string };
      this.selected = selection;
      this.syncSelection();
      this.onSelect(selection);
    }
  }

  private onPointerDown = (event: PointerEvent): void => {
    this.dragging = true;
    this.moved = false;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.button = event.button;
    this.renderer.domElement.setPointerCapture(event.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging) {
      this.hoverTest(event);
      return;
    }
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) this.moved = true;
    if (this.button === 2 || event.shiftKey) {
      const cameraRight = new THREE.Vector3().crossVectors(this.camera.up, new THREE.Vector3().subVectors(this.camera.position, this.target).normalize());
      cameraRight.y = 0;
      cameraRight.normalize();
      const forward = new THREE.Vector3().subVectors(this.target, this.camera.position);
      forward.y = 0;
      forward.normalize();
      this.target.addScaledVector(cameraRight, -dx * 0.06 * (this.radius / 70));
      this.target.addScaledVector(forward, dy * 0.06 * (this.radius / 70));
      this.target.x = THREE.MathUtils.clamp(this.target.x, -55, 55);
      this.target.z = THREE.MathUtils.clamp(this.target.z, -55, 55);
    } else {
      this.theta -= dx * 0.006;
      this.phi = THREE.MathUtils.clamp(this.phi - dy * 0.004, 0.28, 1.32);
    }
    this.updateCamera();
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (this.renderer.domElement.hasPointerCapture(event.pointerId)) {
      this.renderer.domElement.releasePointerCapture(event.pointerId);
    }
    this.dragging = false;
    this.renderer.domElement.style.cursor = 'grab';
    if (!this.moved) this.pick(event);
  };

  private onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.radius = THREE.MathUtils.clamp(this.radius * (1 + event.deltaY * 0.0012), 26, 150);
    this.updateCamera();
  };

  private onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private hoverTest(event: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects(this.clickable, true);
    this.renderer.domElement.style.cursor = intersections.length > 0 ? 'pointer' : 'grab';
  }

  private onResize = (): void => {
    const width = this.container.clientWidth || 800;
    const height = this.container.clientHeight || 520;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  private bindEvents(): void {
    const element = this.renderer.domElement;
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    element.addEventListener('contextmenu', this.onContextMenu);
  }

  private unbindEvents(): void {
    const element = this.renderer.domElement;
    element.removeEventListener('pointerdown', this.onPointerDown);
    element.removeEventListener('pointermove', this.onPointerMove);
    element.removeEventListener('pointerup', this.onPointerUp);
    element.removeEventListener('pointercancel', this.onPointerUp);
    element.removeEventListener('wheel', this.onWheel);
    element.removeEventListener('contextmenu', this.onContextMenu);
  }
}

function typeToFullHeight(facility: Facility): number {
  return TYPE_HEIGHT[facility.type] + (facility.level - 1) * (facility.type === 'factory' ? 1.2 : 2.8);
}

function disposeMaterial(material: THREE.Material): void {
  const map = (material as THREE.MeshStandardMaterial).map;
  if (map) map.dispose();
  const emissiveMap = (material as THREE.MeshStandardMaterial).emissiveMap;
  if (emissiveMap) emissiveMap.dispose();
  material.dispose();
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.arcTo(x + width, y, x + width, y + height, radius);
  context.arcTo(x + width, y + height, x, y + height, radius);
  context.arcTo(x, y + height, x, y, radius);
  context.arcTo(x, y, x + width, y, radius);
  context.closePath();
}

export function facilityTypeLabel(type: FacilityType): string {
  return FACILITIES[type].name;
}
