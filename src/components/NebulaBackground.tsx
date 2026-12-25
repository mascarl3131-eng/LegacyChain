import { useEffect, useRef } from 'react';

interface Particle {
  x: number; y: number; vx: number; vy: number; r: number; a: number;
  col: string;
}

export default function NebulaBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let lastFrame = 0;
    const mobile = window.matchMedia('(pointer: coarse)');
    const particles: Particle[] = [];

    function resize() {
      canvas!.width = window.innerWidth;
      canvas!.height = window.innerHeight;
    }

    function init() {
      particles.length = 0;
      const count = mobile.matches ? 32 : 65;
      for (let i = 0; i < count; i++) {
        particles.push({
          x: Math.random() * canvas!.width,
          y: Math.random() * canvas!.height,
          vx: (Math.random() - 0.5) * 0.28,
          vy: (Math.random() - 0.5) * 0.28,
          r: Math.random() * 1.3 + 0.4,
          a: Math.random() * 0.4 + 0.05,
          col: Math.random() < 0.65 ? '0,255,209' : '192,132,252',
        });
      }
    }

    function draw(now: number) {
      animId = requestAnimationFrame(draw);
      const elapsed = now - lastFrame;
      if (mobile.matches && elapsed < 32) return;
      lastFrame = now;
      const step = Math.min(elapsed, 50) / (1000 / 60);
      ctx!.clearRect(0, 0, canvas!.width, canvas!.height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx!.beginPath();
        ctx!.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx!.fillStyle = `rgba(${p.col},${p.a})`;
        ctx!.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const squared = dx * dx + dy * dy;
          if (squared < 6400) {
            const d = Math.sqrt(squared);
            ctx!.beginPath();
            ctx!.moveTo(p.x, p.y);
            ctx!.lineTo(q.x, q.y);
            ctx!.strokeStyle = `rgba(0,255,209,${0.018 * (1 - d / 80)})`;
            ctx!.lineWidth = 0.4;
            ctx!.stroke();
          }
        }

        p.x += p.vx * step;
        p.y += p.vy * step;
        if (p.x < 0 || p.x > canvas!.width) p.vx *= -1;
        if (p.y < 0 || p.y > canvas!.height) p.vy *= -1;
      }
    }

    resize();
    init();
    animId = requestAnimationFrame(draw);
    const onResize = () => { resize(); init(); };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        pointerEvents: 'none',
      }}
    />
  );
}
