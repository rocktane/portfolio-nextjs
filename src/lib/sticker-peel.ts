import {
  CanvasTexture,
  Color,
  DoubleSide,
  LinearMipmapLinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderer,
} from "three";

/**
 * A floating logo drawn as a sticker that can be peeled off.
 *
 * The sticker is a finely divided plane. Past a fold line, the peeled part
 * wraps around a cylinder lying on the page, then leaves it in a straight
 * flap, like the corner of a book page being turned. Front shows the logo,
 * back shows the sticker paper; the flap casts a soft shadow on the page.
 */

const VERTEX = /* glsl */ `
  uniform vec2 uCorner;
  uniform vec2 uDir;
  uniform float uPeel;
  uniform float uRadius;
  uniform float uArc;
  uniform float uShadow;
  uniform float uLift;
  uniform float uScale;
  uniform float uPad;
  uniform vec2 uLight;
  varying vec2 vUv;
  varying float vTheta;
  varying float vHeight;

  void main() {
    // The shadow plane is larger than the sticker so its blur can spread;
    // the art sits in the middle of a padded texture.
    vUv = (uv - 0.5) * uScale / uPad + 0.5;
    vec3 p = position * uScale;
    // The shadow's blur margin moves with the nearest edge of the sticker
    // instead of curling up on its own past the corner.
    vec2 q = clamp(p.xy, -0.5, 0.5);
    // Distance from the peeled corner towards the inside of the sticker.
    float s = dot(q - uCorner, uDir);
    float u = uPeel - s;
    float theta = 0.0;
    float z = 0.0;
    float s2 = s;
    if (u > 0.0) {
      float arc = uRadius * uArc;
      if (u < arc) {
        theta = u / uRadius;
        s2 = uPeel - uRadius * sin(theta);
        z = uRadius * (1.0 - cos(theta));
      } else {
        float w = u - arc;
        theta = uArc;
        s2 = uPeel - uRadius * sin(uArc) - w * cos(uArc);
        z = uRadius * (1.0 - cos(uArc)) + w * sin(uArc);
      }
    }
    p.xy += uDir * (s2 - s);
    // Fully peeled off, the whole sticker floats above the page.
    z += uLift;
    p.z = z;
    vTheta = theta;
    vHeight = z;
    if (uShadow > 0.5) {
      // Projected on the page, slightly above the stuck part of the sticker.
      p.xy += uLight * z;
      p.z = 0.002;
    }
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const STICKER_FRAGMENT = /* glsl */ `
  uniform sampler2D uTexture;
  uniform vec3 uBack;
  uniform vec2 uDir;
  varying vec2 vUv;
  varying float vTheta;

  void main() {
    vec4 art = texture2D(uTexture, vUv);
    if (art.a < 0.02) discard;
    // Surface normal of the curl, lit from the top left of the screen.
    vec3 normal = vec3(uDir * sin(vTheta), cos(vTheta));
    vec3 light = normalize(vec3(-0.35, 0.45, 1.0));
    vec3 color;
    float shade;
    if (gl_FrontFacing) {
      color = art.rgb;
      shade = max(0.74, dot(normal, light) / light.z);
    } else {
      color = uBack;
      shade = mix(0.62, 1.0, clamp(dot(-normal, light) / light.z, 0.0, 1.0));
      // The roll stays darker near the fold, then catches a gloss.
      shade *= 0.8 + 0.2 * smoothstep(0.35, 2.4, vTheta);
      shade += 0.1 * pow(max(0.0, sin(vTheta)), 8.0);
    }
    shade = clamp(shade, 0.45, 1.12);
    gl_FragColor = vec4(color * shade, art.a);
    #include <colorspace_fragment>
  }
`;

const SHADOW_FRAGMENT = /* glsl */ `
  uniform sampler2D uTexture;
  uniform float uRadius;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying float vHeight;

  void main() {
    // A blurred mip of the sticker's alpha gives the shadow a soft edge,
    // softer as the paper gets higher above the page.
    float coverage = texture2D(uTexture, vUv, min(4.5, 2.0 + vHeight * 5.5)).a;
    float lift = smoothstep(0.0, 0.08, vHeight);
    float alpha = coverage * lift * 0.36;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uTint, alpha);
    #include <colorspace_fragment>
  }
`;

export type PeelArt = {
  face: string;
  border: string;
  back: string;
  shadow: string;
  logo: HTMLImageElement | null;
  /** Logo box inside the sticker, as fractions of its side. */
  logoBox: { x: number; y: number; width: number; height: number };
};

const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

type Spring = { value: number; velocity: number; target: number };
const spring = (value = 0): Spring => ({ value, velocity: 0, target: value });

function advance(s: Spring, dt: number, stiffness: number, damping: number) {
  s.velocity += (stiffness * (s.target - s.value) - damping * s.velocity) * dt;
  s.value += s.velocity * dt;
}

/** Ratio of the canvas to the sticker side: room for the lifted flap. */
export const CANVAS_RATIO = 2.4;
const PAD = 2;
const ART = 512;
const TEXTURE = Math.round(ART * PAD);

export class StickerPeel {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: PerspectiveCamera;
  private sticker: ShaderMaterial;
  private shadow: ShaderMaterial;
  private texture: CanvasTexture;
  private paint = document.createElement("canvas");
  private size: number;
  // Where the peel starts (the corner on the pointer's side) and the
  // direction the fold travels across the sticker. Both follow a smoothed
  // copy of the pointer, so the fold turns continuously around the sticker.
  private anchor = new Vector2(0.5, 0.5);
  private dir = new Vector2(-1, -1).normalize();
  private pointerX = spring(0.5);
  private pointerY = spring(0.5);
  private peel = spring();
  private lift = spring();
  private radius = spring(0.06);
  private arc = spring(Math.PI * 0.94);
  private frame: number | null = null;
  private last = 0;
  private timers: number[] = [];
  private hovering = false;
  private held = false;

  constructor(
    private canvas: HTMLCanvasElement,
    size: number,
    private onIdle: (idle: boolean) => void,
  ) {
    this.size = size;
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.sortObjects = false;

    this.paint.width = this.paint.height = TEXTURE;
    this.texture = new CanvasTexture(this.paint);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.anisotropy = 4;

    const shared = {
      uCorner: { value: new Vector2() },
      uDir: { value: new Vector2() },
      uPeel: { value: 0 },
      uRadius: { value: 1 },
      uArc: { value: Math.PI * 0.9 },
      uLift: { value: 0 },
      uLight: { value: new Vector2(0.28, -0.5) },
      uTexture: { value: this.texture },
      uPad: { value: PAD },
    };
    this.sticker = new ShaderMaterial({
      uniforms: {
        ...shared,
        uShadow: { value: 0 },
        uScale: { value: 1 },
        uBack: { value: new Color() },
      },
      vertexShader: VERTEX,
      fragmentShader: STICKER_FRAGMENT,
      side: DoubleSide,
      transparent: true,
    });
    this.shadow = new ShaderMaterial({
      uniforms: {
        ...shared,
        uShadow: { value: 1 },
        uScale: { value: PAD },
        uTint: { value: new Color() },
      },
      vertexShader: VERTEX,
      fragmentShader: SHADOW_FRAGMENT,
      transparent: true,
      depthWrite: false,
    });
    const geometry = new PlaneGeometry(1, 1, 96, 96);
    this.scene.add(new Mesh(geometry, this.sticker));
    this.scene.add(new Mesh(geometry, this.shadow));
    this.camera = new PerspectiveCamera(30, 1, 1, 10000);
    this.resize(size);
  }

  resize(size: number) {
    this.size = size;
    const view = size * CANVAS_RATIO;
    const distance = size * 5;
    this.camera.fov = (2 * Math.atan(view / 2 / distance) * 180) / Math.PI;
    this.camera.position.set(0, 0, distance);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(view, view, false);
    for (const mesh of this.scene.children) mesh.scale.set(size, size, size);
  }

  /** Redraws the sticker art from the live tile (colours follow the theme). */
  setArt(art: PeelArt) {
    const ctx = this.paint.getContext("2d")!;
    const n = ART;
    const radius = n * 0.24;
    ctx.clearRect(0, 0, TEXTURE, TEXTURE);
    ctx.save();
    ctx.translate((TEXTURE - ART) / 2, (TEXTURE - ART) / 2);
    ctx.beginPath();
    ctx.roundRect(1, 1, n - 2, n - 2, radius);
    ctx.fillStyle = art.face;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = art.border;
    ctx.stroke();
    if (art.logo?.complete) {
      const box = art.logoBox;
      ctx.drawImage(art.logo, box.x * n, box.y * n, box.width * n, box.height * n);
    }
    ctx.restore();
    this.texture.needsUpdate = true;
    (this.sticker.uniforms.uBack.value as Color).set(art.back);
    (this.shadow.uniforms.uTint.value as Color).set(art.shadow);
  }

  /** Pointer in sticker space: -0.5…0.5 on each axis, y pointing up. */
  hover(x: number, y: number) {
    this.hovering = true;
    if (this.held) return;
    this.pointerX.target = x;
    this.pointerY.target = y;
    // Coming back to a flat sticker: start the fold where the pointer is.
    if (this.peel.value < 0.003 && this.lift.value < 0.003) {
      this.pointerX.value = x;
      this.pointerY.value = y;
      this.pointerX.velocity = this.pointerY.velocity = 0;
    }
    this.wake();
  }

  /** Keeps the page lit from the same side whatever the tile's tilt. */
  setTilt(degrees: number) {
    const angle = (degrees * Math.PI) / 180;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const [x, y] = [0.28, -0.5];
    (this.sticker.uniforms.uLight.value as Vector2).set(
      x * cos - y * sin,
      x * sin + y * cos,
    );
  }

  leave() {
    this.hovering = false;
    if (this.held) return;
    this.clearTimers();
    this.peel.target = 0;
    this.wake();
  }

  /**
   * Peels the sticker off from the lifted corner in sticky jerks, until it
   * comes off whole and floats above the page, ready to be moved.
   */
  press() {
    this.held = true;
    this.clearTimers();
    const steps = [0.34, 0.56, 0.8, 1.04];
    steps.forEach((amount, index) =>
      this.later(index * 110, () => {
        this.peel.target = amount;
        this.radius.target = 0.12;
        this.arc.target = Math.PI * 0.3;
      }),
    );
    this.later(steps.length * 110 + 40, () => {
      this.lift.target = 0.42;
      this.peel.target = 0.16;
    });
    this.wake();
  }

  /** Dragged away: the sticker comes off whole at once, staged peel or not. */
  detach() {
    if (!this.held || this.lift.target > 0) return;
    this.clearTimers();
    this.peel.target = 0.16;
    this.radius.target = 0.12;
    this.arc.target = Math.PI * 0.3;
    this.lift.target = 0.42;
    this.wake();
  }

  /** Lays the sticker back down flat and presses it onto the page. */
  release() {
    if (!this.held) return;
    this.held = false;
    this.clearTimers();
    this.lift.target = 0;
    this.peel.target = 0;
    // Wait for it to land before following the pointer again.
    this.later(360, () => undefined);
    this.wake();
  }

  dispose() {
    this.clearTimers();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.texture.dispose();
    this.sticker.dispose();
    this.shadow.dispose();
    this.renderer.dispose();
  }

  /**
   * Places the fold from the smoothed pointer. Pointing at a corner rolls it
   * over like a book page; between corners, the edge lifts as a short lip.
   * The blend is continuous, so moving the pointer turns the fold around.
   */
  private aimHover() {
    const x = this.pointerX.value;
    const y = this.pointerY.value;
    // Bias towards the axes so the middle of an edge lifts squarely.
    const bx = Math.sign(x) * Math.abs(x) ** 1.6;
    const by = Math.sign(y) * Math.abs(y) ** 1.6;
    const length = Math.hypot(bx, by);
    if (length > 1e-5) {
      this.dir.set(-bx / length, -by / length);
      this.anchor.set(x < 0 ? -0.5 : 0.5, y < 0 ? -0.5 : 0.5);
    }
    const cornerness = smoothstep(0.35, 0.95, 2 * Math.abs(this.dir.x * this.dir.y));
    const reach = Math.min(1, Math.max(Math.abs(x), Math.abs(y)) * 2);
    // Near the centre the fold lays down, so it can flip sides unseen.
    const presence = smoothstep(0.05, 0.4, reach);
    const lip = 0.07 + 0.07 * reach;
    const curl = 0.16 + 0.22 * reach;
    this.peel.target = presence * (lip + (curl - lip) * cornerness);
    this.radius.target = 0.06 + 0.01 * cornerness;
    this.arc.target = Math.PI * (0.42 + 0.52 * cornerness);
  }

  private later(delay: number, run: () => void) {
    const id = window.setTimeout(() => {
      this.timers = this.timers.filter((timer) => timer !== id);
      run();
      this.wake();
    }, delay);
    this.timers.push(id);
  }

  private clearTimers() {
    for (const id of this.timers) clearTimeout(id);
    this.timers = [];
  }

  private wake() {
    if (this.frame !== null) return;
    this.draw();
    this.onIdle(false);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.step);
  }

  private step = (time: number) => {
    const dt = Math.min(0.05, (time - this.last) / 1000);
    this.last = time;
    const substeps = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / substeps;
    for (let i = 0; i < substeps; i++) {
      // Hovering answers fast; peeling it off is slower and gives a little
      // with each jerk, as the glue lets go.
      if (this.held) advance(this.peel, h, 260, 22);
      else advance(this.peel, h, 620, 44);
      advance(this.radius, h, 420, 40);
      advance(this.arc, h, 420, 40);
      advance(this.lift, h, 200, 25);
      advance(this.pointerX, h, 380, 39);
      advance(this.pointerY, h, 380, 39);
    }
    if (this.hovering && !this.held && this.timers.length === 0) this.aimHover();
    if (this.peel.value < 0) this.peel.value = this.peel.velocity = 0;
    if (this.lift.value < 0) this.lift.value = this.lift.velocity = 0;
    this.draw();

    const settled =
      Math.abs(this.peel.target - this.peel.value) < 0.0005 &&
      Math.abs(this.peel.velocity) < 0.002 &&
      Math.abs(this.lift.target - this.lift.value) < 0.0005 &&
      Math.abs(this.lift.velocity) < 0.002 &&
      Math.abs(this.pointerX.target - this.pointerX.value) < 0.001 &&
      Math.abs(this.pointerY.target - this.pointerY.value) < 0.001 &&
      Math.abs(this.radius.target - this.radius.value) < 0.001 &&
      Math.abs(this.arc.target - this.arc.value) < 0.002 &&
      this.timers.length === 0;
    if (settled) {
      this.frame = null;
      if (this.peel.target === 0 && this.lift.target === 0) this.onIdle(true);
      return;
    }
    this.frame = requestAnimationFrame(this.step);
  };

  private draw() {
    const u = this.sticker.uniforms;
    (u.uCorner.value as Vector2).copy(this.anchor);
    (u.uDir.value as Vector2).copy(this.dir);
    u.uLift.value = this.lift.value;
    u.uPeel.value = this.peel.value;
    u.uRadius.value = Math.max(0.02, this.radius.value);
    u.uArc.value = this.arc.value;
    this.renderer.render(this.scene, this.camera);
  }
}
