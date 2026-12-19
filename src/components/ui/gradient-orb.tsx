"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { orbFragmentShader, orbVertexShader } from "./gradient-orb-shaders";
import "./gradient-orb.css";

export type GradientOrbConfig = {
  background?: string;
  hue?: number;
  rotationSpeed?: number;
  noiseScale?: number;
  innerRadius?: number;
};

// Small repeated identity marks share a still frame, rather than each owning a GPU context.
const stillFrames = new Map<string, string>();

/** The supplied gradient-orb shader, rendered directly on one fullscreen WebGL triangle. */
export function GradientOrb({ config, className, animated = true }: {
  config?: GradientOrbConfig;
  className?: string;
  animated?: boolean;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const elapsed = useRef(0);
  const rotation = useRef(0);
  const [stillFrame, setStillFrame] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();
  const background = config?.background ?? "rgba(255, 255, 255, 0.16)";
  const hue = config?.hue ?? 0;
  const rotationSpeed = config?.rotationSpeed ?? 0.3;
  const noiseScale = config?.noiseScale ?? 0.65;
  const innerRadius = config?.innerRadius ?? 0.1;
  const animate = animated && !reducedMotion;

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const frameKey = `${hue}:${noiseScale}:${innerRadius}`;
    if (!animate && stillFrames.has(frameKey)) {
      setStillFrame(stillFrames.get(frameKey)!);
      return;
    }
    setStillFrame(null);
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power", preserveDrawingBuffer: !animate });
    if (!gl) return; // A CSS orb remains visible on devices without WebGL.
    const shaders: WebGLShader[] = [];
    const buffers: WebGLBuffer[] = [];
    const program = gl.createProgram();
    let animationFrame = 0;
    let disposed = false;
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(animationFrame);
      buffers.forEach((buffer) => gl.deleteBuffer(buffer));
      shaders.forEach((shader) => gl.deleteShader(shader));
      if (program) gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    };
    const compile = (kind: number, source: string) => {
      const shader = gl.createShader(kind);
      if (!shader) return null;
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vertex = compile(gl.VERTEX_SHADER, orbVertexShader);
    const fragment = compile(gl.FRAGMENT_SHADER, orbFragmentShader);
    if (!program || !vertex || !fragment) { dispose(); return; }
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { dispose(); return; }
    gl.useProgram(program);
    const attribute = (name: string, values: number[], dimensions: number) => {
      const buffer = gl.createBuffer();
      if (!buffer) return;
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, dimensions, gl.FLOAT, false, 0, 0);
    };
    attribute("position", [-1, -1, 0, 3, -1, 0, -1, 3, 0], 3);
    attribute("uv", [0, 0, 2, 0, 0, 2], 2);
    const uniforms = Object.fromEntries(["iTime", "iResolution", "hue", "rot", "noiseScale", "innerRadius"].map((name) => [name, gl.getUniformLocation(program, name)]));
    gl.uniform1f(uniforms.hue, hue);
    gl.uniform1f(uniforms.noiseScale, noiseScale);
    gl.uniform1f(uniforms.innerRadius, innerRadius);
    const resize = () => {
      const size = Math.max(32, Math.min(192, Math.round(container.clientWidth * Math.min(window.devicePixelRatio, 1.5))));
      canvas.width = size;
      canvas.height = size;
      gl.viewport(0, 0, size, size);
      gl.uniform3f(uniforms.iResolution, size, size, 1);
    };
    const draw = () => {
      gl.uniform1f(uniforms.iTime, animate ? elapsed.current : 1.5);
      gl.uniform1f(uniforms.rot, animate ? rotation.current : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    container.appendChild(canvas);
    resize();
    draw();
    if (!animate) {
      const image = canvas.toDataURL("image/png");
      stillFrames.set(frameKey, image);
      setStillFrame(image);
      dispose();
      return;
    }

    let inView = true;
    let previous = performance.now();
    const tick = (now: number) => {
      if (disposed || !inView || document.hidden) { animationFrame = 0; return; }
      if (now - previous >= 1000 / 30) {
        const delta = Math.min((now - previous) / 1000, 0.1);
        elapsed.current += delta;
        rotation.current += delta * rotationSpeed;
        previous = now;
        draw();
      }
      animationFrame = requestAnimationFrame(tick);
    };
    const resume = () => {
      if (!inView || document.hidden || disposed) {
        cancelAnimationFrame(animationFrame);
        animationFrame = 0;
      } else if (!animationFrame) {
        previous = performance.now();
        animationFrame = requestAnimationFrame(tick);
      }
    };
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; resume(); });
    observer.observe(container);
    const resizeObserver = new ResizeObserver(() => { resize(); draw(); });
    resizeObserver.observe(container);
    document.addEventListener("visibilitychange", resume);
    const onContextLost = (event: Event) => { event.preventDefault(); dispose(); };
    canvas.addEventListener("webglcontextlost", onContextLost);
    resume();
    return () => {
      observer.disconnect();
      resizeObserver.disconnect();
      document.removeEventListener("visibilitychange", resume);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      dispose();
    };
  }, [animate, hue, rotationSpeed, noiseScale, innerRadius]);

  return (
    <span className={cn("gradient-orb", className)} aria-hidden="true">
      <span className="gradient-orb-glass" style={{ background }} />
      <span className="gradient-orb-fallback" />
      <span ref={host} className="gradient-orb-canvas" />
      {/* This is a cached rendering of the supplied shader, not an external image. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!animate && stillFrame && <img src={stillFrame} className="gradient-orb-still" alt="" />}
    </span>
  );
}

export default GradientOrb;
