import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  INSIDE_FRAGMENT_SHADER,
  INSIDE_VERTEX_SHADER,
  MAX_CUSP_COLORS,
  MAX_FACETS,
  MAX_IDEAL_VERTICES,
  initialCamera,
  moveCamera,
  turnCamera,
  type InsideCamera,
  type InsideViewData,
} from "../render/insideView";
import { cuspColorRgb } from "../render/cuspPalette";

export interface InsideViewProps {
  data: InsideViewData;
  facetColors: string[];
  labelByPoint: Map<string, string>;
  colorScheme: "light" | "dark";
  /** Called when the camera enters another cell of M. */
  onCellChange?: (pointId: string) => void;
}

const MOVE_KEYS: Record<string, [1 | 2 | 3, number]> = {
  KeyW: [3, 1],
  ArrowUp: [3, 1],
  KeyS: [3, -1],
  ArrowDown: [3, -1],
  KeyA: [1, -1],
  KeyD: [1, 1],
  KeyQ: [2, -1],
  KeyE: [2, 1],
};

/**
 * A ray-traced first-person view from inside H \ H^3. It renders only when
 * something changes (a key is held, the view is dragged, the theme or size
 * changes), and at reduced resolution while moving.
 */
export function InsideView(props: InsideViewProps) {
  const { data } = props;
  const mountRef = useRef<HTMLDivElement>(null);
  const [cellLabel, setCellLabel] = useState("");
  const [ready, setReady] = useState(false);
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });
  const themeRef = useRef<{ applyTheme: () => void; draw: () => void }>(
    undefined,
  );
  // On-screen fly buttons for touch screens, which have no keyboard.
  const flyRef = useRef<{
    press: (code: string) => void;
    release: (code: string) => void;
  }>(undefined);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const renderer = new THREE.WebGLRenderer({ antialias: false });
    renderer.domElement.className = "inside-view-canvas";
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute(
      "aria-label",
      "Inside view: drag to look, W A S D to fly, Q and E down and up, Shift to move faster",
    );
    mount.appendChild(renderer.domElement);

    const actTexture = new THREE.DataTexture(
      data.act,
      data.facetCount,
      data.pointCount,
      THREE.RedIntegerFormat,
      THREE.IntType,
    );
    actTexture.internalFormat = "R32I";
    actTexture.needsUpdate = true;
    const cuspTexture = new THREE.DataTexture(
      data.cusp,
      MAX_IDEAL_VERTICES,
      data.pointCount,
      THREE.RedIntegerFormat,
      THREE.IntType,
    );
    cuspTexture.internalFormat = "R32I";
    cuspTexture.needsUpdate = true;

    const pad = <T,>(values: T[], length: number, fill: T) => [
      ...values,
      ...Array(Math.max(0, length - values.length)).fill(fill),
    ];
    const uniforms = {
      uNormals: {
        value: pad(
          data.normals.map((n) => new THREE.Vector4(n[0], n[1], n[2], n[3])),
          MAX_FACETS,
          new THREE.Vector4(),
        ),
      },
      uFacetCount: { value: data.facetCount },
      uIdeal: {
        value: pad(
          data.idealVertices.map(
            (u) => new THREE.Vector4(u[0], u[1], u[2], u[3]),
          ),
          MAX_IDEAL_VERTICES,
          new THREE.Vector4(),
        ),
      },
      uIdealCount: { value: data.idealVertices.length },
      uFrame: { value: new THREE.Matrix4() },
      uPoint: { value: data.basePoint },
      uAspect: { value: 1 },
      uFov: { value: Math.tan((70 * Math.PI) / 360) },
      uAct: { value: actTexture },
      uCusp: { value: cuspTexture },
      uFacetColors: { value: [] as THREE.Color[] },
      uBackground: { value: new THREE.Color() },
      uEdgeColor: { value: new THREE.Color() },
      uEdgeWidth: { value: 0.035 },
      uHoroball: { value: data.horoball },
      uCuspColors: { value: [] as THREE.Color[] },
      uMaxCrossings: { value: 64 },
      // Beyond about 7 units the tiles are smaller than a pixel.
      uMaxDistance: { value: 7 },
    };
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: INSIDE_VERTEX_SHADER,
      fragmentShader: INSIDE_FRAGMENT_SHADER,
      uniforms,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    const scene = new THREE.Scene();
    scene.add(quad);
    const camera3 = new THREE.Camera();

    let camera: InsideCamera = initialCamera(data);
    let lastPoint = -1;
    // The ray tracer is a large shader; compiling it synchronously froze the
    // page for most of a second on first open. compileAsync lets the driver
    // compile in parallel (KHR_parallel_shader_compile) and we draw after.
    let compiled = false;
    let disposed = false;
    let moving = false;
    let frame = 0;
    const held = new Set<string>();
    let fast = false;
    let lastTime = 0;

    const applyTheme = () => {
      const { colorScheme, facetColors } = propsRef.current;
      uniforms.uBackground.value.set(
        colorScheme === "dark" ? "#05070d" : "#e8edf3",
      );
      uniforms.uEdgeColor.value.set(
        colorScheme === "dark" ? "#e2e8f0" : "#1e293b",
      );
      // The same colours as the Glued cells and Cusps views.
      uniforms.uCuspColors.value = Array.from(
        { length: MAX_CUSP_COLORS },
        (_, index) => new THREE.Color(...cuspColorRgb(index, colorScheme)),
      );
      uniforms.uFacetColors.value = pad(
        facetColors.map((color) => new THREE.Color(color)),
        MAX_FACETS,
        new THREE.Color("#888888"),
      );
    };

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      // Ray tracing costs per pixel: full ratio (capped) at rest, 0.6x while
      // moving so flying stays fluid on integrated GPUs.
      const ratio = Math.min(window.devicePixelRatio, 1.5) * (moving ? 0.6 : 1);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      uniforms.uAspect.value = width / height;
    };

    const draw = () => {
      if (!compiled) return;
      const f = camera.frame;
      uniforms.uFrame.value.fromArray([...f[0], ...f[1], ...f[2], ...f[3]]);
      uniforms.uPoint.value = camera.point;
      renderer.render(scene, camera3);
      if (camera.point !== lastPoint) {
        lastPoint = camera.point;
        const pointId = data.pointIds[camera.point];
        setCellLabel(propsRef.current.labelByPoint.get(pointId) ?? pointId);
        propsRef.current.onCellChange?.(pointId);
      }
    };

    const tick = (time: number) => {
      const dt = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0;
      lastTime = time;
      const speed = (fast ? 1.6 : 0.55) * dt;
      for (const code of held) {
        const move = MOVE_KEYS[code];
        if (move) camera = moveCamera(camera, move[0], move[1] * speed, data);
        if (code === "ArrowLeft") camera = turnCamera(camera, -1.4 * dt, 0);
        if (code === "ArrowRight") camera = turnCamera(camera, 1.4 * dt, 0);
      }
      draw();
      if (held.size > 0) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        lastTime = 0;
        setMoving(false);
      }
    };
    const setMoving = (next: boolean) => {
      if (moving === next) return;
      moving = next;
      resize();
      if (!next) draw();
    };
    const start = () => {
      setMoving(true);
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target !== renderer.domElement) return;
      if (event.code === "ShiftLeft" || event.code === "ShiftRight")
        fast = true;
      if (
        MOVE_KEYS[event.code] ||
        event.code === "ArrowLeft" ||
        event.code === "ArrowRight"
      ) {
        event.preventDefault();
        // The app's own camera keys must not also fire.
        event.stopPropagation();
        held.add(event.code);
        start();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "ShiftLeft" || event.code === "ShiftRight")
        fast = false;
      held.delete(event.code);
    };
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let settleTimer = 0;
    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      lastX = event.clientX;
      lastY = event.clientY;
      renderer.domElement.setPointerCapture(event.pointerId);
      renderer.domElement.focus();
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const scale = 2.2 / Math.max(1, mount.clientHeight);
      camera = turnCamera(
        camera,
        (event.clientX - lastX) * scale,
        -(event.clientY - lastY) * scale,
      );
      lastX = event.clientX;
      lastY = event.clientY;
      if (!moving) setMoving(true);
      draw();
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        if (held.size === 0) setMoving(false);
      }, 180);
    };
    const onPointerUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp);
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerup", onPointerUp);
    const observer = new ResizeObserver(() => {
      resize();
      draw();
    });
    observer.observe(mount);
    applyTheme();
    resize();
    void renderer
      .compileAsync(scene, camera3)
      .catch(() => undefined)
      .then(() => {
        if (disposed) return;
        compiled = true;
        setReady(true);
        draw();
      });
    renderer.domElement.focus({ preventScroll: true });

    const themeHandle = { applyTheme, draw };
    themeRef.current = themeHandle;
    flyRef.current = {
      press: (code) => {
        held.add(code);
        start();
      },
      release: (code) => {
        held.delete(code);
      },
    };
    return () => {
      disposed = true;
      themeRef.current = undefined;
      flyRef.current = undefined;
      cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      observer.disconnect();
      renderer.domElement.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerup", onPointerUp);
      material.dispose();
      quad.geometry.dispose();
      actTexture.dispose();
      cuspTexture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [data]);

  useEffect(() => {
    themeRef.current?.applyTheme();
    themeRef.current?.draw();
  }, [props.colorScheme, props.facetColors]);

  return (
    <section className="inside-view" aria-label="Inside view">
      <div ref={mountRef} className="inside-view-mount" />
      {ready ? null : (
        <div className="viewer-progress">Preparing the view…</div>
      )}
      <div className="inside-view-fly" role="group" aria-label="Fly">
        {(
          [
            ["KeyW", "Forward"],
            ["KeyS", "Back"],
            ["KeyE", "Up"],
            ["KeyQ", "Down"],
          ] as const
        ).map(([code, label]) => (
          <button
            key={code}
            type="button"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              flyRef.current?.press(code);
            }}
            onPointerUp={() => flyRef.current?.release(code)}
            onPointerCancel={() => flyRef.current?.release(code)}
            onLostPointerCapture={() => flyRef.current?.release(code)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="inside-view-hud" aria-live="polite">
        <strong>In cell {cellLabel}</strong>
        <span>
          Drag to look · W A S D to fly · Q / E down and up · Shift faster
        </span>
        <span>
          Dark lines are cell edges; faint veils are faces, tinted by generator;
          coloured balls are cusps.
        </span>
      </div>
    </section>
  );
}
