"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { StoryChapter } from "./story-data";

const homeFormations: [number, number][][] = [
  [[-4.2, 0], [-2.8, -2.1], [-2.9, -0.7], [-2.9, 0.7], [-2.8, 2.1], [-1.4, -1.3], [-1.6, 0], [-1.4, 1.3], [-0.3, -2.0], [-0.2, 0], [-0.3, 2.0]],
  [[-3.8, 0], [-1.5, -2.0], [-1.7, -0.6], [-1.7, 0.7], [-1.4, 2.1], [0.4, -1.4], [0.1, 0.1], [0.6, 1.4], [2.2, -1.9], [2.0, 0.1], [2.3, 1.8]],
  [[-3.5, 0], [-0.8, -1.8], [-1.1, -0.5], [-1.1, 0.8], [-0.6, 2.1], [1.1, -1.1], [0.9, 0.3], [1.7, 1.4], [2.9, -1.3], [3.4, 0.2], [2.7, 1.45]],
  [[-4.0, 0], [-2.4, -1.9], [-2.6, -0.6], [-2.6, 0.6], [-2.4, 1.9], [-0.6, -1.2], [-0.8, 0], [-0.5, 1.2], [1.4, -1.6], [1.7, 0], [1.4, 1.6]],
];

const awayFormations: [number, number][][] = [
  [[4.2, 0], [2.8, -2.1], [2.9, -0.7], [2.9, 0.7], [2.8, 2.1], [1.6, -0.9], [1.6, 0.9], [0.7, -1.9], [0.7, 0], [0.7, 1.9], [0.2, 0.1]],
  [[4.1, 0], [2.4, -1.8], [2.6, -0.6], [2.6, 0.6], [2.4, 1.8], [1.2, -0.8], [1.3, 0.8], [0.1, -1.8], [0.4, -0.1], [0.2, 1.6], [-0.8, 0.2]],
  [[4.4, 0], [3.5, -1.5], [3.6, -0.4], [3.6, 0.6], [3.3, 1.6], [2.4, -0.7], [2.5, 0.8], [1.7, -1.4], [1.9, 0.2], [1.8, 1.5], [0.4, -0.2]],
  [[4.0, 0], [2.4, -1.9], [2.6, -0.6], [2.6, 0.6], [2.4, 1.9], [0.9, -0.9], [0.9, 0.9], [-0.4, -1.5], [-0.3, 0], [-0.4, 1.5], [-1.5, 0]],
];

const passPairs: [number, number][] = [[5, 6], [6, 7], [7, 10], [6, 9], [5, 8], [7, 9]];

const W = 9.6;
const H = 6.2;

export default function PitchScene({ chapter, reduced }: { chapter: StoryChapter; reduced: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chapterRef = useRef(chapter);
  const reducedRef = useRef(reduced);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    chapterRef.current = chapter;
  }, [chapter]);

  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Created outside React so StrictMode remounts always get a fresh WebGL context.
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText =
      "position:absolute;inset:0;height:100%;width:100%;opacity:0;transition:opacity 500ms";
    container.appendChild(canvas);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    } catch {
      canvas.remove();
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, container.clientWidth / container.clientHeight, 0.1, 100);
    const initial = chapterRef.current;
    camera.position.set(...initial.camPos);

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dirLight = new THREE.DirectionalLight(0x10b981, 1.2);
    dirLight.position.set(4, 10, 6);
    scene.add(dirLight);
    const violetLight = new THREE.PointLight(0x8b5cf6, 1.5, 18);
    violetLight.position.set(-4, 4, -3);
    scene.add(violetLight);

    const pitchGroup = new THREE.Group();
    scene.add(pitchGroup);

    const baseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.7, 0.22, H + 0.7),
      new THREE.MeshStandardMaterial({ color: 0x0d1520, roughness: 0.75, metalness: 0.2 }),
    );
    baseMesh.position.y = -0.12;
    pitchGroup.add(baseMesh);

    for (let i = 0; i < 10; i++) {
      const stripeW = W / 10;
      const stripe = new THREE.Mesh(
        new THREE.PlaneGeometry(stripeW, H),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0x0f1f1d : 0x0c1818,
          transparent: true,
          opacity: 0.92,
        }),
      );
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(-W / 2 + stripeW * (i + 0.5), 0.002, 0);
      pitchGroup.add(stripe);
    }

    const lineMat = new THREE.LineBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.55 });
    const addLine = (points: [number, number][]) => {
      const geometry = new THREE.BufferGeometry().setFromPoints(
        points.map(([x, z]) => new THREE.Vector3(x, 0.02, z)),
      );
      pitchGroup.add(new THREE.Line(geometry, lineMat));
    };

    addLine([[-W / 2, -H / 2], [W / 2, -H / 2], [W / 2, H / 2], [-W / 2, H / 2], [-W / 2, -H / 2]]);
    addLine([[0, -H / 2], [0, H / 2]]);
    const circlePoints: [number, number][] = [];
    for (let i = 0; i <= 48; i++) {
      const angle = (i / 48) * Math.PI * 2;
      circlePoints.push([Math.cos(angle) * 0.95, Math.sin(angle) * 0.95]);
    }
    addLine(circlePoints);

    const boxW = 1.65;
    const boxH = 3.6;
    addLine([[-W / 2, -boxH / 2], [-W / 2 + boxW, -boxH / 2], [-W / 2 + boxW, boxH / 2], [-W / 2, boxH / 2]]);
    addLine([[W / 2, -boxH / 2], [W / 2 - boxW, -boxH / 2], [W / 2 - boxW, boxH / 2], [W / 2, boxH / 2]]);
    const sBoxW = 0.55;
    const sBoxH = 1.8;
    addLine([[-W / 2, -sBoxH / 2], [-W / 2 + sBoxW, -sBoxH / 2], [-W / 2 + sBoxW, sBoxH / 2], [-W / 2, sBoxH / 2]]);
    addLine([[W / 2, -sBoxH / 2], [W / 2 - sBoxW, -sBoxH / 2], [W / 2 - sBoxW, sBoxH / 2], [W / 2, sBoxH / 2]]);

    const goalMat = new THREE.LineBasicMaterial({ color: 0xe5e7eb, transparent: true, opacity: 0.75 });
    const addGoal = (side: number) => {
      const x = side * (W / 2);
      const gx = side * (W / 2 + 0.32);
      const gh = 0.58;
      const gw = 0.75;
      pitchGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(x, 0.02, -gw), new THREE.Vector3(x, gh, -gw),
            new THREE.Vector3(x, gh, gw), new THREE.Vector3(x, 0.02, gw),
            new THREE.Vector3(gx, 0.02, gw), new THREE.Vector3(gx, gh, gw),
            new THREE.Vector3(x, gh, gw), new THREE.Vector3(x, gh, -gw),
            new THREE.Vector3(gx, gh, -gw), new THREE.Vector3(gx, 0.02, -gw),
            new THREE.Vector3(x, 0.02, -gw),
          ]),
          goalMat,
        ),
      );
    };
    addGoal(-1);
    addGoal(1);

    const puckGeometry = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 20);
    const homeMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.7 });
    const awayMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.55 });

    const homeMeshes = homeFormations[0].map(([x, z]) => {
      const mesh = new THREE.Mesh(puckGeometry, homeMat);
      mesh.position.set(x, 0.06, z);
      pitchGroup.add(mesh);
      return mesh;
    });
    const awayMeshes = awayFormations[0].map(([x, z]) => {
      const mesh = new THREE.Mesh(puckGeometry, awayMat);
      mesh.position.set(x, 0.06, z);
      pitchGroup.add(mesh);
      return mesh;
    });

    const passNetMat = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0 });
    const passLines = passPairs.map(() => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(geometry, passNetMat);
      pitchGroup.add(line);
      return line;
    });

    const shotCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(2.7, 0.12, 1.45),
      new THREE.Vector3(3.85, 1.35, 0.45),
      new THREE.Vector3(4.82, 0.44, -0.35),
    );
    const shotTubeMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0 });
    const shotArc = new THREE.Mesh(new THREE.TubeGeometry(shotCurve, 44, 0.042, 10, false), shotTubeMat);
    pitchGroup.add(shotArc);

    const ballMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 });
    const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 16), ballMat);
    pitchGroup.add(ballMesh);

    const heatMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
    });
    const heatMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.4), heatMat);
    heatMesh.rotation.x = -Math.PI / 2;
    heatMesh.position.set(2.8, 0.015, 0);
    pitchGroup.add(heatMesh);

    let dragging = false;
    let prevX = 0;
    let prevY = 0;
    let userYaw = 0;
    let userPitch = 0;

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      prevX = event.clientX;
      prevY = event.clientY;
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      userYaw += (event.clientX - prevX) * 0.005;
      userPitch = Math.max(-0.28, Math.min(0.28, userPitch + (event.clientY - prevY) * 0.004));
      prevX = event.clientX;
      prevY = event.clientY;
    };
    const onPointerUp = () => {
      dragging = false;
    };
    container.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointermove", onPointerMove);

    let contextLost = false;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      contextLost = true;
      setFailed(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    const resizeObserver = new ResizeObserver(() => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    });
    resizeObserver.observe(container);

    const lookTarget = new THREE.Vector3(...initial.camLook);
    const impact = new THREE.Mesh(
      new THREE.RingGeometry(0.41, 0.45, 48),
      new THREE.MeshBasicMaterial({ color: 0xc4b5fd, transparent: true, side: THREE.DoubleSide }),
    );
    impact.rotation.y = Math.PI / 2;
    impact.position.copy(shotCurve.v2);
    pitchGroup.add(impact);

    let shotStart: number | null = null;
    let elapsed = 0;
    let last = performance.now();
    let frame = 0;

    const animate = () => {
      if (contextLost) return;
      frame = requestAnimationFrame(animate);
      const now = performance.now();
      elapsed += Math.min((now - last) / 1000, 0.05);
      last = now;

      const active = chapterRef.current;
      const calm = reducedRef.current;
      const step = calm ? 1 : 0.08;
      const homeFormation = homeFormations[active.index] ?? homeFormations[0];
      const awayFormation = awayFormations[active.index] ?? awayFormations[0];

      for (let i = 0; i < 11; i++) {
        const wobbleX = calm ? 0 : Math.sin(elapsed * 1.4 + i) * 0.04;
        const wobbleZ = calm ? 0 : Math.cos(elapsed * 1.2 + i) * 0.04;
        const home = homeMeshes[i];
        home.position.x += (homeFormation[i][0] + wobbleX - home.position.x) * step;
        home.position.z += (homeFormation[i][1] + wobbleZ - home.position.z) * step;
        const away = awayMeshes[i];
        away.position.x += (awayFormation[i][0] - wobbleX - away.position.x) * step;
        away.position.z += (awayFormation[i][1] - wobbleZ - away.position.z) * step;
      }

      passNetMat.opacity += ((active.showPassNet ? 0.5 : 0) - passNetMat.opacity) * 0.08;
      if (passNetMat.opacity > 0.01) {
        passPairs.forEach(([a, b], index) => {
          const start = homeMeshes[a].position;
          const end = homeMeshes[b].position;
          const attribute = passLines[index].geometry.getAttribute("position") as THREE.BufferAttribute;
          const array = attribute.array as Float32Array;
          array[0] = start.x;
          array[1] = 0.08;
          array[2] = start.z;
          array[3] = end.x;
          array[4] = 0.08;
          array[5] = end.z;
          attribute.needsUpdate = true;
        });
      }

      // Allow the camera to settle before each replay, then trace the flight.
      if (!active.showShotArc) shotStart = null;
      else shotStart ??= elapsed;
      const time = (elapsed - (shotStart ?? elapsed)) % 3.4;
      const flight = calm ? 1 : THREE.MathUtils.clamp((time - 0.65) / 1.05, 0, 1);
      const fade = calm ? 1 : THREE.MathUtils.clamp((3.4 - time) / 0.55, 0, 1);
      ballMat.opacity = active.showShotArc ? fade : 0;
      shotTubeMat.opacity = ballMat.opacity * 0.92;
      const segments = Math.floor(flight * shotArc.geometry.parameters.tubularSegments);
      shotArc.geometry.setDrawRange(0, segments * shotArc.geometry.parameters.radialSegments * 6);
      shotCurve.getPoint(flight, ballMesh.position);

      const pulse = THREE.MathUtils.clamp((time - 1.7) / 0.75, 0, 1);
      impact.visible = active.showShotArc && !calm && pulse > 0 && pulse < 1;
      impact.scale.setScalar(0.3 + pulse * 2);
      impact.material.opacity = 1 - pulse;
      const heat = calm ? 0.16 : 0.16 + Math.sin(elapsed * 2) * 0.04;
      heatMat.opacity += ((active.showHeatZone ? heat : 0) - heatMat.opacity) * step;

      const idleX = calm ? 0 : Math.sin(elapsed * 0.35) * 0.35;
      camera.position.x += (active.camPos[0] + idleX - camera.position.x) * (calm ? 1 : 0.05);
      camera.position.y += (active.camPos[1] - camera.position.y) * (calm ? 1 : 0.05);
      camera.position.z += (active.camPos[2] - camera.position.z) * (calm ? 1 : 0.05);
      lookTarget.x += (active.camLook[0] - lookTarget.x) * step;
      lookTarget.y += (active.camLook[1] - lookTarget.y) * step;
      lookTarget.z += (active.camLook[2] - lookTarget.z) * step;
      camera.lookAt(lookTarget);

      pitchGroup.rotation.y += (userYaw - pitchGroup.rotation.y) * 0.08;
      pitchGroup.rotation.x += (userPitch - pitchGroup.rotation.x) * 0.08;

      renderer.render(scene, camera);
    };

    canvas.style.opacity = "1";
    setReady(true);
    const visibility = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) {
        last = performance.now();
        animate();
      }
    });
    visibility.observe(container);

    return () => {
      visibility.disconnect();
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      container.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          object.geometry.dispose();
          const material = object.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
      });
      renderer.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full cursor-grab touch-pan-y active:cursor-grabbing"
    >
      <div className={ready && !failed ? "invisible" : undefined}>
        <StaticPitch />
      </div>
      {failed ? (
        <p className="absolute right-3 bottom-3 rounded-lg border border-line/70 bg-background/70 px-2.5 py-1 text-[10px] text-muted-foreground">
          Static view · WebGL unavailable
        </p>
      ) : null}
    </div>
  );
}

function StaticPitch() {
  const home = [
    [18, 34], [30, 18], [28, 27], [28, 41], [30, 50], [42, 24], [40, 34], [42, 44], [52, 20], [53, 34], [52, 48],
  ];
  const away = [
    [87, 34], [75, 18], [77, 27], [77, 41], [75, 50], [63, 26], [63, 42], [56, 18], [57, 34], [56, 50], [52, 34],
  ];

  return (
    <svg viewBox="0 0 105 68" className="absolute inset-0 h-full w-full" aria-hidden>
      <rect x="1" y="1" width="103" height="66" fill="#0d1520" stroke="#10b981" strokeOpacity="0.35" rx="2" />
      <line x1="52.5" y1="1" x2="52.5" y2="67" stroke="#10b981" strokeOpacity="0.3" />
      <circle cx="52.5" cy="34" r="9" fill="none" stroke="#10b981" strokeOpacity="0.3" />
      <rect x="1" y="18" width="17" height="32" fill="none" stroke="#10b981" strokeOpacity="0.3" />
      <rect x="87" y="18" width="17" height="32" fill="none" stroke="#10b981" strokeOpacity="0.3" />
      {home.map(([x, y], index) => (
        <circle key={`h${index}`} cx={x} cy={y} r="1.15" fill="#10b981" />
      ))}
      {away.map(([x, y], index) => (
        <circle key={`a${index}`} cx={x} cy={y} r="1.15" fill="#38bdf8" />
      ))}
    </svg>
  );
}
