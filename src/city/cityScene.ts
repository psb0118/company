import * as THREE from 'three';
import type { Company, Facility, FacilityType, WorldState } from '../types/game';
import { FACILITIES } from '../game/data/industries';

export interface CitySelection {
  companyId: string;
  facilityId: string;
}

const TYPE_HEIGHT: Record<FacilityType, number> = {
  hq: 18,
  factory: 5,
  lab: 12,
  logistics: 4.5,
  office: 9,
  branch: 15,
};

const TYPE_FOOTPRINT: Record<FacilityType, { w: number; d: number }> = {
  hq: { w: 6, d: 6 },
  factory: { w: 8.5, d: 6.5 },
  lab: { w: 5.5, d: 5.5 },
  logistics: { w: 9, d: 7 },
  office: { w: 4.8, d: 4.8 },
  branch: { w: 5.5, d: 5.5 },
};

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
    this.scene.background = new THREE.Color('#070b12');
    this.scene.fog = new THREE.Fog('#070b12', 95, 200);
    this.camera = new THREE.PerspectiveCamera(52, (container.clientWidth || 800) / (container.clientHeight || 520), 0.5, 400);

    this.setupLights();
    this.setupGround();
    this.setupDecor();
    this.scene.add(this.buildingRoot);
    this.scene.add(this.decorationRoot);

    const ringGeometry = new THREE.RingGeometry(3.6, 4.5, 48);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: '#e7c463', transparent: true, opacity: 0.85, side: THREE.DoubleSide });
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
    const hemisphere = new THREE.HemisphereLight(0x8fd6ff, 0x0a0f18, 0.85);
    this.scene.add(hemisphere);
    const ambient = new THREE.AmbientLight(0xffffff, 0.22);
    this.scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xfff1d6, 1.5);
    sun.position.set(48, 82, 34);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -70;
    sun.shadow.camera.right = 70;
    sun.shadow.camera.top = 70;
    sun.shadow.camera.bottom = -70;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 240;
    sun.shadow.bias = -0.0006;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x3b82f6, 0.35);
    fill.position.set(-40, 30, -30);
    this.scene.add(fill);
    const plaza = new THREE.PointLight(0x4cc9f0, 30, 46, 2);
    plaza.position.set(0, 8, 0);
    this.scene.add(plaza);
  }

  private setupGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ color: '#0a121d', roughness: 1, metalness: 0 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const roadMaterial = new THREE.MeshStandardMaterial({ color: '#131d2c', roughness: 0.9, metalness: 0.05 });
    for (let offset = -36; offset <= 28; offset += 8) {
      const horizontal = new THREE.Mesh(new THREE.BoxGeometry(170, 0.06, 3.4), roadMaterial);
      horizontal.position.set(0, 0.02, offset + 4);
      horizontal.receiveShadow = true;
      this.scene.add(horizontal);
      const vertical = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.06, 170), roadMaterial);
      vertical.position.set(offset + 4, 0.02, 0);
      vertical.receiveShadow = true;
      this.scene.add(vertical);
    }

    const sidewalkMaterial = new THREE.MeshStandardMaterial({ color: '#172436', roughness: 0.85 });
    for (let x = -32; x <= 32; x += 8) {
      for (let z = -32; z <= 32; z += 8) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.12, 7.2), sidewalkMaterial);
        pad.position.set(x, 0.05, z);
        pad.receiveShadow = true;
        this.scene.add(pad);
      }
    }

    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(9, 9, 0.16, 64),
      new THREE.MeshStandardMaterial({ color: '#0f2230', emissive: '#0d3a4a', emissiveIntensity: 0.4, roughness: 0.6 }),
    );
    plaza.position.y = 0.1;
    plaza.receiveShadow = true;
    this.scene.add(plaza);
    const glowRing = new THREE.Mesh(
      new THREE.RingGeometry(9.2, 9.8, 64),
      new THREE.MeshBasicMaterial({ color: '#4cc9f0', transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
    );
    glowRing.rotation.x = -Math.PI / 2;
    glowRing.position.y = 0.2;
    this.scene.add(glowRing);

    // Street lights.
    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.7 });
    const lampMaterial = new THREE.MeshBasicMaterial({ color: '#fde68a' });
    for (let x = -32; x <= 32; x += 16) {
      for (const z of [-4, 4]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.4, 6), poleMaterial);
        pole.position.set(x + 2, 2.2, z + 1.2);
        this.scene.add(pole);
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), lampMaterial);
        lamp.position.set(x + 2, 4.5, z + 1.2);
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
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    for (let index = 0; index < 52; index += 1) {
      const angle = (index / 52) * Math.PI * 2 + rnd() * 0.08;
      const distance = 46 + rnd() * 34;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (Math.abs(x) < 34 && Math.abs(z) < 34) continue;
      const height = 4 + rnd() * 22;
      const width = 2.4 + rnd() * 2.8;
      const material = new THREE.MeshStandardMaterial({
        color: '#101a29',
        emissive: '#0b2534',
        emissiveIntensity: 0.18 + rnd() * 0.25,
        roughness: 0.85,
      });
      const tower = new THREE.Mesh(geometry, material);
      tower.scale.set(width, height, width);
      tower.position.set(x, height / 2, z);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.decorationRoot.add(tower);
    }

    for (let index = 0; index < 26; index += 1) {
      const angle = rnd() * Math.PI * 2;
      const distance = 34 + rnd() * 16;
      const x = Math.cos(angle) * distance;
      const z = Math.sin(angle) * distance;
      if (Math.abs(x) < 30 && Math.abs(z) < 30) continue;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.4, 5), new THREE.MeshStandardMaterial({ color: '#1f2c1d' }));
      trunk.position.set(x, 0.7, z);
      this.decorationRoot.add(trunk);
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(1.1, 2.8, 7),
        new THREE.MeshStandardMaterial({ color: '#14532d', emissive: '#052e16', emissiveIntensity: 0.4 }),
      );
      crown.position.set(x, 2.6, z);
      this.decorationRoot.add(crown);
    }

    const trafficGeometry = new THREE.BoxGeometry(0.5, 0.32, 0.9);
    for (let index = 0; index < 26; index += 1) {
      const material = new THREE.MeshBasicMaterial({ color: index % 3 === 0 ? '#fca5a5' : index % 3 === 1 ? '#fef3c7' : '#bae6fd' });
      const mesh = new THREE.Mesh(trafficGeometry, material);
      const axis = index % 2 === 0 ? 'x' : 'z';
      const lane = Math.floor(rnd() * 8) * 8 - 28 + 4;
      const z = lane;
      mesh.position.y = 0.3;
      this.scene.add(mesh);
      this.traffic.push({
        mesh,
        axis,
        z,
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
    const height = facility.constructionDaysLeft > 0 ? Math.max(1.2, baseHeight * 0.25) : baseHeight + (facility.level - 1) * (facility.type === 'factory' ? 1.1 : 2.6);
    const buildingColor = new THREE.Color(company.bankrupt ? '#64748b' : company.color);
    const underConstruction = facility.constructionDaysLeft > 0;

    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(footprint.w + 1.4, 0.2, footprint.d + 1.4),
      new THREE.MeshStandardMaterial({
        color: underConstruction ? '#3f3f46' : buildingColor.clone().multiplyScalar(0.32),
        emissive: buildingColor.clone().multiplyScalar(underConstruction ? 0.04 : 0.22),
        roughness: 0.7,
        metalness: 0.3,
      }),
    );
    pad.position.y = 0.15;
    pad.receiveShadow = true;
    group.add(pad);

    const material = new THREE.MeshStandardMaterial({
      color: underConstruction ? new THREE.Color('#475569') : buildingColor.clone().multiplyScalar(0.82),
      roughness: 0.55,
      metalness: 0.38,
      emissive: buildingColor.clone().multiplyScalar(underConstruction ? 0.03 : 0.1),
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(footprint.w, height, footprint.d), material);
    body.position.y = height / 2 + 0.2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const trimMaterial = new THREE.MeshStandardMaterial({
      color: '#dbeafe',
      emissive: '#7dd3fc',
      emissiveIntensity: underConstruction ? 0.15 : 0.5,
      roughness: 0.35,
      metalness: 0.6,
    });
    if (!underConstruction) {
      const floors = Math.max(2, Math.round(height / 3.2));
      for (let floor = 1; floor < floors; floor += 1) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(footprint.w + 0.06, 0.07, footprint.d + 0.06), trimMaterial);
        band.position.y = 0.2 + (height / floors) * floor;
        group.add(band);
      }
    }

    if (facility.type === 'hq') {
      const crown = new THREE.Mesh(new THREE.BoxGeometry(footprint.w * 0.55, 3.2, footprint.d * 0.55), material);
      crown.position.y = height + 1.8;
      crown.castShadow = true;
      group.add(crown);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 10, 10),
        new THREE.MeshBasicMaterial({ color: '#e7c463' }),
      );
      beacon.position.y = height + 3.8;
      group.add(beacon);
      if (company.isPlayer) {
        const label = this.makeLabel(company.name, company.color);
        label.position.set(0, height + 4.8, 0);
        group.add(label);
      }
    }

    if (facility.type === 'factory') {
      const chimneyMaterial = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.8 });
      for (const offset of [-1.9, 1.9]) {
        const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, height + 4.5, 12), chimneyMaterial);
        chimney.position.set(offset, (height + 4.5) / 2, -footprint.d * 0.22);
        chimney.castShadow = true;
        group.add(chimney);
      }
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 0.9, 0.4, footprint.d * 0.5),
        new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 }),
      );
      roof.position.set(0, height + 0.4, 0.6);
      group.add(roof);
    }

    if (facility.type === 'lab') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(footprint.w * 0.44, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#0e7490', emissive: '#22d3ee', emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.4 }),
      );
      dome.position.y = height + 0.2;
      dome.castShadow = true;
      group.add(dome);
    }

    if (facility.type === 'logistics') {
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 1.02, 0.5, footprint.d * 1.02),
        new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.7 }),
      );
      roof.position.y = height + 0.25;
      group.add(roof);
    }

    if (facility.type === 'branch') {
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), trimMaterial);
      antenna.position.y = height + 2.3;
      group.add(antenna);
    }

    if (underConstruction) {
      const wire = new THREE.Mesh(
        new THREE.BoxGeometry(footprint.w * 1.02, typeToFullHeight(facility), footprint.d * 1.02),
        new THREE.MeshBasicMaterial({ color: '#fbbf24', wireframe: true, transparent: true, opacity: 0.45 }),
      );
      wire.position.y = typeToFullHeight(facility) / 2 + 0.2;
      group.add(wire);
      const craneMaterial = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.6, metalness: 0.4 });
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.35, height + 9, 0.35), craneMaterial);
      mast.position.set(footprint.w / 2 + 1.2, (height + 9) / 2, 0);
      group.add(mast);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(8, 0.28, 0.28), craneMaterial);
      arm.position.set(footprint.w / 2 - 2.2, height + 8.8, 0);
      group.add(arm);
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
      context.fillStyle = 'rgba(6,12,20,0.82)';
      roundRect(context, 8, 24, 624, 112, 22);
      context.fill();
      context.strokeStyle = color;
      context.lineWidth = 4;
      roundRect(context, 8, 24, 624, 112, 22);
      context.stroke();
      context.font = 'bold 54px "Malgun Gothic", "Segoe UI", sans-serif';
      context.fillStyle = '#e2e8f0';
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
  return TYPE_HEIGHT[facility.type] + (facility.level - 1) * (facility.type === 'factory' ? 1.1 : 2.6);
}

function disposeMaterial(material: THREE.Material): void {
  const texture = (material as THREE.MeshStandardMaterial).map;
  if (texture) texture.dispose();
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
