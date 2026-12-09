import React, { useCallback, useRef } from 'react';
import { normalizeHexColor } from '../constants/audioCatalog';
import { SvgLock, SvgUnlock } from './Icons';

function getContrastTextColor(hex: string): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 142 ? '#090C12' : '#F8FAFC';
}

function formatConsoleDb(volume: number): string {
  if (volume <= 0.001) return '-∞';
  const db = 20 * Math.log10(volume);
  if (Math.abs(db) < 0.05) return '0.0';
  return db > 0 ? `+${db.toFixed(1)}` : db.toFixed(1);
}

function formatPanLabel(pan: number): string {
  const pct = Math.round(pan * 100);
  if (Math.abs(pct) <= 2) return 'C';
  return pct < 0 ? `L${Math.abs(pct)}` : `R${pct}`;
}

interface RotaryPanKnobProps {
  value: number;
  disabled?: boolean;
  label: string;
  onChange: (nextPan: number) => void;
}

const RotaryPanKnob: React.FC<RotaryPanKnobProps> = ({
  value,
  disabled = false,
  label,
  onChange,
}) => {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const clamped = Math.max(-1, Math.min(1, value));
  const deg = clamped * 135;

  return (
    <div className="flex flex-col items-center gap-0.5">
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} Pan`}
        aria-valuemin={-100}
        aria-valuemax={100}
        aria-valuenow={Math.round(clamped * 100)}
        aria-valuetext={formatPanLabel(clamped)}
        title={
          disabled
            ? `${label} Pan (${formatPanLabel(clamped)})`
            : `Drag vertically to pan · Double-click to center (${formatPanLabel(clamped)})`
        }
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { startY: e.clientY, startVal: clamped };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current || disabled) return;
          const dy = dragRef.current.startY - e.clientY;
          const next = Math.max(
            -1,
            Math.min(1, Number((dragRef.current.startVal + dy / 90).toFixed(2))),
          );
          onChange(Math.abs(next) < 0.03 ? 0 : next);
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
        onDoubleClick={() => {
          if (!disabled) onChange(0);
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          const step = e.shiftKey ? 0.2 : 0.05;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(1, Number((clamped + step).toFixed(2))));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(-1, Number((clamped - step).toFixed(2))));
          } else if (e.key === '0' || e.key === 'Home') {
            e.preventDefault();
            onChange(0);
          }
        }}
        className={`relative w-8 h-8 rounded-full border border-white/[0.14] flex items-center justify-center touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
          disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-ns-resize'
        }`}
        style={{
          background:
            'radial-gradient(circle at 35% 30%, #2b3242 0%, #141822 58%, #090b10 100%)',
          boxShadow:
            'inset 0 1px 1px rgba(255,255,255,0.16), 0 2px 5px rgba(0,0,0,0.85)',
        }}
      >
        {/* Dial pointer indicator */}
        <div
          className="absolute inset-0 flex justify-center pt-[3px] pointer-events-none"
          style={{ transform: `rotate(${deg}deg)` }}
        >
          <span className="w-[2px] h-[10px] rounded-full bg-white shadow-[0_0_3px_rgba(255,255,255,0.65)]" />
        </div>
      </div>
      <span className="text-[9px] font-mono-tabular text-slate-400 leading-none">
        {formatPanLabel(clamped)}
      </span>
    </div>
  );
};

interface VerticalConsoleFaderProps {
  value: number;
  max: number;
  defaultResetValue: number;
  disabled?: boolean;
  isMuted?: boolean;
  stereoMeter?: boolean;
  meterLevel?: number;
  meterLevelR?: number;
  ariaLabel: string;
  onChange: (nextVal: number) => void;
}

const CAP_HEIGHT_PX = 36;
const TRACK_PAD_PX = CAP_HEIGHT_PX / 2;

const SCALE_MARKS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

export const VerticalConsoleFader: React.FC<VerticalConsoleFaderProps> = ({
  value,
  max,
  defaultResetValue,
  disabled = false,
  isMuted = false,
  stereoMeter = false,
  meterLevel = 0,
  meterLevelR = 0,
  ariaLabel,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  const clampedVal = Math.max(0, Math.min(max, value));
  const ratio = max > 0 ? clampedVal / max : 0;
  const unityRatio = max > 0 ? Math.min(1, 1 / max) : 1;

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const el = trackRef.current;
      if (!el || disabled) return;
      const rect = el.getBoundingClientRect();
      const usableHeight = Math.max(20, rect.height - CAP_HEIGHT_PX);
      const localY = clientY - rect.top - TRACK_PAD_PX;
      const nextRatio = Math.max(0, Math.min(1, 1 - localY / usableHeight));
      const nextVal = Math.round(nextRatio * max * 100) / 100;
      onChange(Math.max(0, Math.min(max, nextVal)));
    },
    [disabled, max, onChange],
  );

  const meterFillPctL = Math.max(0, Math.min(100, meterLevel * 100));
  const meterFillPctR = Math.max(0, Math.min(100, meterLevelR * 100));
  const faderPct = Math.max(0, Math.min(100, ratio * 100));

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={ariaLabel}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={Math.round(max * 100)}
      aria-valuenow={Math.round(clampedVal * 100)}
      aria-valuetext={`${Math.round(clampedVal * 100)}% (${formatConsoleDb(clampedVal)} dB)`}
      onPointerDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        draggingRef.current = true;
        updateFromClientY(e.clientY);
      }}
      onPointerMove={(e) => {
        if (!draggingRef.current || disabled) return;
        updateFromClientY(e.clientY);
      }}
      onPointerUp={() => {
        draggingRef.current = false;
      }}
      onPointerCancel={() => {
        draggingRef.current = false;
      }}
      onDoubleClick={() => {
        if (!disabled) onChange(defaultResetValue);
      }}
      onKeyDown={(e) => {
        if (disabled) return;
        const step = e.shiftKey ? 0.1 : 0.01;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          onChange(Math.min(max, Number((clampedVal + step).toFixed(2))));
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          onChange(Math.max(0, Number((clampedVal - step).toFixed(2))));
        } else if (e.key === 'PageUp') {
          e.preventDefault();
          onChange(Math.min(max, Number((clampedVal + 0.1).toFixed(2))));
        } else if (e.key === 'PageDown') {
          e.preventDefault();
          onChange(Math.max(0, Number((clampedVal - 0.1).toFixed(2))));
        } else if (e.key === 'Home') {
          e.preventDefault();
          onChange(max);
        } else if (e.key === 'End') {
          e.preventDefault();
          onChange(0);
        }
      }}
      className={`relative w-full h-[228px] sm:h-[256px] flex items-center justify-center touch-none select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded-md ${
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-ns-resize'
      }`}
    >
      {/* Left & Right Precision Scale Ticks */}
      <div
        className="absolute inset-x-2 pointer-events-none"
        style={{ top: TRACK_PAD_PX, bottom: TRACK_PAD_PX }}
      >
        {SCALE_MARKS.map((mark) => {
          const isBottom = mark === 0;
          const isTop = mark === 1;
          return (
            <div
              key={mark}
              className="absolute left-0 right-0 flex items-center justify-between"
              style={{ bottom: `${mark * 100}%` }}
            >
              <span
                className={`h-[1px] ${
                  isTop || isBottom ? 'w-2 bg-slate-400/55' : 'w-1.5 bg-slate-500/40'
                }`}
              />
              <span
                className={`h-[1px] ${
                  isTop || isBottom ? 'w-2 bg-slate-400/55' : 'w-1.5 bg-slate-500/40'
                }`}
              />
            </div>
          );
        })}

        {/* Unity 0 dB (100%) marker */}
        <div
          className="absolute left-0.5 right-0.5 flex items-center justify-between"
          style={{ bottom: `${unityRatio * 100}%` }}
        >
          <span className="w-3 h-[1.5px] bg-emerald-400/70" />
          <span className="w-3 h-[1.5px] bg-emerald-400/70" />
        </div>
      </div>

      {/* Recessed Fader Slot & Level Meter Track */}
      <div
        className="relative w-3 h-full rounded-[3px] bg-[#05070B] border border-white/[0.08] overflow-hidden"
        style={{
          boxShadow: 'inset 0 2px 6px rgba(0, 0, 0, 0.95)',
        }}
      >
        {/* Subtle idle fader-level tint */}
        <div
          className="absolute bottom-0 inset-x-0 pointer-events-none transition-[height] duration-75"
          style={{
            height: `${faderPct}%`,
            backgroundColor: isMuted
              ? 'rgba(244, 63, 94, 0.12)'
              : 'rgba(82, 183, 56, 0.18)',
          }}
        />

        {/* Real-time Audio Output Meter Bar(s) */}
        {stereoMeter ? (
          <div className="absolute inset-x-[2px] bottom-[2px] top-[2px] flex items-end justify-center gap-[1.5px] pointer-events-none">
            <div className="w-[3px] h-full flex items-end bg-transparent">
              <div
                className="w-full rounded-t-[1px]"
                style={{
                  height: `${meterFillPctL}%`,
                  background:
                    'linear-gradient(to top, #3F9B2B 0%, #58C83E 75%, #F59E0B 92%, #EF4444 100%)',
                }}
              />
            </div>
            <div className="w-[3px] h-full flex items-end bg-transparent">
              <div
                className="w-full rounded-t-[1px]"
                style={{
                  height: `${meterFillPctR}%`,
                  background:
                    'linear-gradient(to top, #3F9B2B 0%, #58C83E 75%, #F59E0B 92%, #EF4444 100%)',
                }}
              />
            </div>
          </div>
        ) : (
          <div className="absolute inset-x-[2.5px] bottom-[2px] top-[2px] flex items-end pointer-events-none">
            <div
              className="w-full rounded-t-[1px]"
              style={{
                height: `${meterFillPctL}%`,
                background: isMuted
                  ? '#64748B'
                  : 'linear-gradient(to top, #3F9B2B 0%, #58C83E 75%, #F59E0B 92%, #EF4444 100%)',
              }}
            />
          </div>
        )}
      </div>

      {/* Brushed Metallic 3D Fader Cap */}
      <div
        className="absolute inset-x-0 pointer-events-none"
        style={{ top: TRACK_PAD_PX, bottom: TRACK_PAD_PX }}
      >
        <div
          className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-[32px] h-[36px] rounded-[4px] border flex items-center justify-center ${
            disabled ? 'border-amber-500/60' : 'border-black/90'
          }`}
          style={{
            bottom: `${faderPct}%`,
            background:
              'linear-gradient(180deg, #94A3B8 0%, #475569 13%, #0F172A 33%, #1E293B 50%, #0F172A 67%, #475569 87%, #64748B 100%)',
            boxShadow:
              '0 5px 12px rgba(0, 0, 0, 0.88), inset 0 1px 0 rgba(255, 255, 255, 0.35), inset 0 -1px 0 rgba(255, 255, 255, 0.18)',
          }}
        >
          {/* Signature crisp white center hairline */}
          <span className="w-full h-[2px] bg-white shadow-[0_0_5px_rgba(255,255,255,0.65)]" />
        </div>
      </div>
    </div>
  );
};

export interface ConsoleChannelStripProps {
  variant: 'layer' | 'section' | 'master';
  title: string;
  subtitle: string;
  headerColor: string;
  volume: number;
  maxVolume: number;
  resetVolume: number;
  muted: boolean;
  muteLabel?: string;
  volumeLocked?: boolean;
  lockDisabled?: boolean;
  lockTitle?: string;
  pan?: number;
  soloActive?: boolean;
  meterLevel?: number;
  meterLevelR?: number;
  isHighlighted?: boolean;
  onChangeVolume: (nextVol: number) => void;
  onToggleMute: () => void;
  onToggleLock: () => void;
  onChangePan?: (nextPan: number) => void;
  onToggleSolo?: () => void;
  onOpenGraph?: () => void;
  onReset?: () => void;
}

export const ConsoleChannelStrip: React.FC<ConsoleChannelStripProps> = ({
  variant,
  title,
  subtitle,
  headerColor,
  volume,
  maxVolume,
  resetVolume,
  muted,
  muteLabel = 'M',
  volumeLocked = false,
  lockDisabled = false,
  lockTitle,
  pan = 0,
  soloActive = false,
  meterLevel = 0,
  meterLevelR,
  isHighlighted = false,
  onChangeVolume,
  onToggleMute,
  onToggleLock,
  onChangePan,
  onToggleSolo,
  onOpenGraph,
  onReset,
}) => {
  const safeColor = normalizeHexColor(headerColor, '#38BDF8');
  const headerTextColor = getContrastTextColor(safeColor);
  const maxPct = Math.round(maxVolume * 100);
  const pct = Math.round(volume * 100);

  return (
    <div
      className={`w-[92px] sm:w-[100px] shrink-0 px-1.5 py-2 flex flex-col items-center gap-2 select-none ${
        variant === 'master'
          ? 'bg-gradient-to-b from-[#171C28] via-[#11151E] to-[#090B10] border-l-2 border-white/[0.16]'
          : 'bg-gradient-to-b from-[#131722] via-[#0F131C] to-[#090B10]'
      } ${isHighlighted ? 'ring-1 ring-inset ring-white/40' : ''}`}
    >
      {/* 1. Scribble Strip Nameplate */}
      <div className="w-full space-y-0.5">
        <div
          title={`${title} — ${subtitle}`}
          className="w-full h-7 rounded-[4px] px-1.5 flex items-center justify-center gap-1 text-[11px] font-bold tracking-tight truncate shadow-sm"
          style={{ backgroundColor: safeColor, color: headerTextColor }}
        >
          <span className="truncate">{title}</span>
        </div>
        <div
          title={subtitle}
          className="text-[9px] text-slate-400 text-center truncate px-0.5 leading-tight"
        >
          {subtitle}
        </div>
      </div>

      {/* 2. Top Hardware Dial / Action Slot (fixed height for crisp horizontal alignment) */}
      <div className="h-[44px] w-full flex items-center justify-center">
        {variant === 'layer' && onChangePan ? (
          <RotaryPanKnob
            value={pan}
            disabled={volumeLocked}
            label={title}
            onChange={onChangePan}
          />
        ) : variant === 'master' && onReset ? (
          <button
            type="button"
            disabled={volumeLocked}
            onClick={onReset}
            title="Reset Master Fader to 85%"
            className="w-full h-7 rounded-md bg-[#161B26] hover:bg-[#1F2636] border border-white/[0.1] text-[10px] font-mono-tabular font-medium text-slate-300 cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
          >
            85% Unity
          </button>
        ) : (
          <span className="text-[10px] font-mono-tabular text-slate-500">
            Section
          </span>
        )}
      </div>

      {/* 3. Mute Button ("M") */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-pressed={muted}
        title={muted ? `Unmute ${title}` : `Mute ${title}`}
        className={`w-full h-7 rounded-md border text-xs font-bold tracking-wide transition-colors cursor-pointer ${
          muted
            ? 'bg-rose-500/25 border-rose-400 text-rose-200 shadow-[0_0_8px_rgba(244,63,94,0.25)]'
            : 'bg-[#171C27] hover:bg-[#202736] border-white/[0.12] text-slate-300 hover:text-white'
        }`}
      >
        {muteLabel}
      </button>

      {/* 4. Console dB Readout + Editable Percentage Input */}
      <div className="w-full flex flex-col items-center gap-0.5">
        <div
          className={`text-xs font-mono-tabular font-semibold leading-none ${
            muted
              ? 'text-rose-300'
              : variant === 'master'
                ? 'text-amber-300'
                : 'text-slate-200'
          }`}
          title="Gain in decibels relative to 100% (0.0 dB)"
        >
          {formatConsoleDb(volume)}
          <span className="text-[9px] text-slate-400 ml-0.5">dB</span>
        </div>
        <div className="flex items-center gap-0.5">
          <input
            type="number"
            disabled={volumeLocked}
            min={0}
            max={maxPct}
            step={1}
            value={pct}
            onChange={(e) => {
              const v = parseInt(e.target.value, 10);
              if (!Number.isNaN(v)) {
                onChangeVolume(Math.max(0, Math.min(maxPct, v)) / 100);
              }
            }}
            aria-label={`${title} volume percentage`}
            className="w-12 h-5 px-1 rounded bg-[#07090E] border border-white/[0.08] text-[10px] font-mono-tabular text-center text-slate-300 focus:outline-none focus:border-amber-400 disabled:opacity-45"
          />
          <span className="text-[9px] text-slate-500">%</span>
        </div>
      </div>

      {/* 5. Vertical Metallic Fader + Live LED Meter */}
      <VerticalConsoleFader
        value={volume}
        max={maxVolume}
        defaultResetValue={resetVolume}
        disabled={volumeLocked}
        isMuted={muted}
        stereoMeter={variant === 'master'}
        meterLevel={meterLevel}
        meterLevelR={meterLevelR ?? meterLevel}
        ariaLabel={`${title} Volume`}
        onChange={onChangeVolume}
      />

      {/* 6. Lock & Graph Utility Row */}
      <div className="w-full flex items-center gap-1">
        <button
          type="button"
          disabled={lockDisabled}
          onClick={onToggleLock}
          aria-pressed={volumeLocked}
          title={
            lockTitle ??
            (volumeLocked ? `Unlock ${title} volume` : `Lock ${title} volume`)
          }
          aria-label={volumeLocked ? `Unlock ${title} volume` : `Lock ${title} volume`}
          className={`h-7 flex-1 rounded-md border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
            volumeLocked
              ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
              : 'bg-[#121620] hover:bg-[#1C2230] border-white/[0.08] text-slate-400 hover:text-white'
          }`}
        >
          {volumeLocked ? (
            <SvgLock className="w-3.5 h-3.5" />
          ) : (
            <SvgUnlock className="w-3.5 h-3.5" />
          )}
        </button>

        {onOpenGraph && (
          <button
            type="button"
            onClick={onOpenGraph}
            title={`Open ${title} Volume Graph`}
            className="h-7 flex-[1.4] rounded-md bg-[#121620] hover:bg-[#1C2230] border border-white/[0.08] text-[10px] font-medium text-amber-300 cursor-pointer"
          >
            Graph
          </button>
        )}
      </div>

      {/* 7. Bottom SOLO / Master LR Footer */}
      {onToggleSolo ? (
        <button
          type="button"
          onClick={onToggleSolo}
          aria-pressed={soloActive}
          title={soloActive ? `Unsolo ${title}` : `Solo ${title} (mute other layers)`}
          className={`w-full h-7 rounded-md border text-[10px] font-bold tracking-wider uppercase transition-colors cursor-pointer ${
            soloActive
              ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.35)]'
              : 'bg-[#090B10] hover:bg-[#151A25] border-white/[0.12] text-slate-400 hover:text-slate-100'
          }`}
        >
          SOLO
        </button>
      ) : (
        <div
          className={`w-full h-7 rounded-md border text-[10px] font-bold tracking-wider uppercase flex items-center justify-center ${
            variant === 'master'
              ? muted
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-[#090B10] border-white/[0.1] text-emerald-300'
              : 'bg-[#090B10] border-white/[0.08] text-slate-400'
          }`}
        >
          {variant === 'master' ? (muted ? 'MUTED' : 'MAIN LR') : muted ? 'MUTED' : 'ACTIVE'}
        </div>
      )}
    </div>
  );
};
