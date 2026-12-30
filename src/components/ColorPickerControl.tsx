import { useEffect, useState } from 'react';
import { hexToRgb, hslToRgb, rgbToHex, rgbToHsl } from '../utils/color';

interface ColorPickerControlProps {
  value: string;
  onChange: (hex: string) => void;
}

export function ColorPickerControl({ value, onChange }: ColorPickerControlProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'rgb' | 'hls'>('rgb');
  const [hexDraft, setHexDraft] = useState(value || '#ffffff');

  const rgb = hexToRgb(value) ?? { r: 255, g: 255, b: 255 };
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);

  useEffect(() => {
    setHexDraft(value.toLowerCase());
  }, [value]);

  const isWhite = value.toLowerCase() === '#ffffff' || value.toLowerCase() === '#fff';
  const isBlack = value.toLowerCase() === '#000000' || value.toLowerCase() === '#000';

  const commitRgb = (r: number, g: number, b: number) => {
    onChange(rgbToHex(r, g, b));
  };

  const commitHls = (h: number, l: number, s: number) => {
    const next = hslToRgb(h, s, l);
    onChange(rgbToHex(next.r, next.g, next.b));
  };

  return (
    <div className="space-y-2">
      {/* Row: White, Black, and Custom Color Box */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange('#ffffff')}
          title="纯白 (#ffffff)"
          className={`w-7 h-7 rounded-full bg-white border transition-transform shrink-0 ${
            isWhite
              ? 'scale-110 ring-2 ring-[#6e7bf2] ring-offset-1 ring-offset-[#18181d] border-white'
              : 'border-white/30 hover:scale-105'
          }`}
        />
        <button
          type="button"
          onClick={() => onChange('#000000')}
          title="纯黑 (#000000)"
          className={`w-7 h-7 rounded-full bg-black border transition-transform shrink-0 ${
            isBlack
              ? 'scale-110 ring-2 ring-[#6e7bf2] ring-offset-1 ring-offset-[#18181d] border-white/60'
              : 'border-white/25 hover:scale-105'
          }`}
        />

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={`flex items-center gap-2 h-7 px-2.5 rounded-lg border text-[11px] font-mono transition-colors ${
            open || (!isWhite && !isBlack)
              ? 'bg-[#252530] border-[#6e7bf2]/70 text-white'
              : 'bg-[#1f1f26] border-[#30303b] text-[#d4d4de] hover:border-[#4b4b5c]'
          }`}
        >
          <span
            className="w-4 h-4 rounded border border-white/25 shrink-0"
            style={{ backgroundColor: value }}
          />
          <span>自定义 {value.toUpperCase()}</span>
        </button>
      </div>

      {/* Expandable HEX / RGB / HLS Editor */}
      {open && (
        <div className="rounded-xl border border-[#2d2d39] bg-[#131318] p-3 space-y-3">
          {/* HEX Input + Mode Toggle */}
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 flex-1 bg-[#1b1b22] border border-[#2c2c38] focus-within:border-[#6e7bf2] rounded-md px-2 h-7">
              <span className="text-[10px] text-[#787886] font-mono">HEX</span>
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => {
                  const v = e.target.value;
                  setHexDraft(v);
                  const normalized = v.startsWith('#') ? v : `#${v}`;
                  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(normalized)) {
                    const parsed = hexToRgb(normalized);
                    if (parsed) onChange(rgbToHex(parsed.r, parsed.g, parsed.b));
                  }
                }}
                placeholder="#FFFFFF"
                className="w-full bg-transparent text-[11px] font-mono text-[#f0f0f5] outline-none uppercase"
              />
            </label>

            <div className="flex items-center bg-[#1b1b22] border border-[#2c2c38] rounded-md p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setMode('rgb')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                  mode === 'rgb' ? 'bg-[#2e2e3b] text-white' : 'text-[#888896] hover:text-white'
                }`}
              >
                RGB
              </button>
              <button
                type="button"
                onClick={() => setMode('hls')}
                className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                  mode === 'hls' ? 'bg-[#2e2e3b] text-white' : 'text-[#888896] hover:text-white'
                }`}
              >
                HLS
              </button>
            </div>
          </div>

          {mode === 'rgb' ? (
            <div className="space-y-2">
              {[
                {
                  label: 'R',
                  val: rgb.r,
                  max: 255,
                  bg: `linear-gradient(to right, rgb(0,${rgb.g},${rgb.b}), rgb(255,${rgb.g},${rgb.b}))`,
                  onInput: (n: number) => commitRgb(n, rgb.g, rgb.b),
                },
                {
                  label: 'G',
                  val: rgb.g,
                  max: 255,
                  bg: `linear-gradient(to right, rgb(${rgb.r},0,${rgb.b}), rgb(${rgb.r},255,${rgb.b}))`,
                  onInput: (n: number) => commitRgb(rgb.r, n, rgb.b),
                },
                {
                  label: 'B',
                  val: rgb.b,
                  max: 255,
                  bg: `linear-gradient(to right, rgb(${rgb.r},${rgb.g},0), rgb(${rgb.r},${rgb.g},255))`,
                  onInput: (n: number) => commitRgb(rgb.r, rgb.g, n),
                },
              ].map((ch) => (
                <div key={ch.label} className="flex items-center gap-2 text-[11px]">
                  <span className="w-4 text-[#9898a6] font-mono">{ch.label}</span>
                  <input
                    type="range"
                    min={0}
                    max={ch.max}
                    value={ch.val}
                    onChange={(e) => ch.onInput(Number(e.target.value))}
                    style={{ background: ch.bg }}
                    className="meowbox-slider flex-1"
                  />
                  <span className="w-8 text-right text-[#d8d8e4] font-mono tabular-nums">
                    {ch.val}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[11px]">
                <span className="w-4 text-[#9898a6] font-mono">H</span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  value={hsl.h}
                  onChange={(e) => commitHls(Number(e.target.value), hsl.l, hsl.s)}
                  style={{
                    background:
                      'linear-gradient(to right, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)',
                  }}
                  className="meowbox-slider flex-1"
                />
                <span className="w-9 text-right text-[#d8d8e4] font-mono tabular-nums">
                  {hsl.h}°
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="w-4 text-[#9898a6] font-mono">L</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={hsl.l}
                  onChange={(e) => commitHls(hsl.h, Number(e.target.value), hsl.s)}
                  style={{
                    background: `linear-gradient(to right, hsl(${hsl.h}, ${hsl.s}%, 0%), hsl(${hsl.h}, ${hsl.s}%, 50%), hsl(${hsl.h}, ${hsl.s}%, 100%))`,
                  }}
                  className="meowbox-slider flex-1"
                />
                <span className="w-9 text-right text-[#d8d8e4] font-mono tabular-nums">
                  {hsl.l}%
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="w-4 text-[#9898a6] font-mono">S</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={hsl.s}
                  onChange={(e) => commitHls(hsl.h, hsl.l, Number(e.target.value))}
                  style={{
                    background: `linear-gradient(to right, hsl(${hsl.h}, 0%, ${hsl.l}%), hsl(${hsl.h}, 100%, ${hsl.l}%))`,
                  }}
                  className="meowbox-slider flex-1"
                />
                <span className="w-9 text-right text-[#d8d8e4] font-mono tabular-nums">
                  {hsl.s}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
