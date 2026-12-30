import type { GridOverlayConfig } from '../types';

interface GridOverlayProps {
  config?: GridOverlayConfig;
}

export function GridOverlay({ config }: GridOverlayProps) {
  if (!config || config.type === 'none') return null;

  const lineClass = 'stroke-white/65';
  const shadowClass = 'stroke-black/45';

  const renderLines = (cls: string, width: number) => {
    if (config.type === 'thirds') {
      return (
        <>
          <line x1="33.33" y1="0" x2="33.33" y2="100" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          <line x1="66.67" y1="0" x2="66.67" y2="100" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="33.33" x2="100" y2="33.33" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="66.67" x2="100" y2="66.67" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
        </>
      );
    }

    if (config.type === 'crosshair') {
      return (
        <>
          <line x1="50" y1="0" x2="50" y2="100" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="50" x2="100" y2="50" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
        </>
      );
    }

    if (config.type === 'diagonals') {
      return (
        <>
          <line x1="0" y1="0" x2="100" y2="100" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          <line x1="100" y1="0" x2="0" y2="100" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
          <line x1="50" y1="0" x2="50" y2="100" className={cls} strokeWidth={width * 0.7} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
          <line x1="0" y1="50" x2="100" y2="50" className={cls} strokeWidth={width * 0.7} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        </>
      );
    }

    if (config.type === 'square') {
      const div = Math.max(2, Math.min(20, config.divisions || 6));
      const lines = [];
      for (let i = 1; i < div; i++) {
        const pct = (i / div) * 100;
        lines.push(
          <line key={`v-${i}`} x1={pct} y1="0" x2={pct} y2="100" className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />,
          <line key={`h-${i}`} x1="0" y1={pct} x2="100" y2={pct} className={cls} strokeWidth={width} vectorEffect="non-scaling-stroke" />
        );
      }
      return <>{lines}</>;
    }

    return null;
  };

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full pointer-events-none z-10"
    >
      {renderLines(shadowClass, 2.2)}
      {renderLines(lineClass, 1)}
    </svg>
  );
}
