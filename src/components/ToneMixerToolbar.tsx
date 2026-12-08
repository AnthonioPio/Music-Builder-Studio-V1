import React from 'react';
import type { MixerTool, SelectSubMode } from '../types/music';
import {
  SvgAddSelection,
  SvgClear,
  SvgCopy,
  SvgErase,
  SvgGrid,
  SvgPan,
  SvgPaste,
  SvgRedo,
  SvgSelect,
  SvgSelectAll,
  SvgSubtractSelection,
  SvgUndo,
  SvgZoomIn,
  SvgZoomOut,
} from './Icons';

interface ToneMixerToolbarProps {
  activeTool: MixerTool;
  onChangeTool: (tool: MixerTool) => void;
  selectSubMode: SelectSubMode;
  onChangeSelectSubMode: (mode: SelectSubMode) => void;
  snapToGrid: boolean;
  onToggleSnapToGrid: () => void;
  onSelectAll: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  hasSelection: boolean;
  hasClipboard: boolean;
  onDeleteSelected: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export const ToneMixerToolbar: React.FC<ToneMixerToolbarProps> = ({
  activeTool,
  onChangeTool,
  selectSubMode,
  onChangeSelectSubMode,
  snapToGrid,
  onToggleSnapToGrid,
  onSelectAll,
  onZoomIn,
  onZoomOut,
  onCopy,
  onPaste,
  hasSelection,
  hasClipboard,
  onDeleteSelected,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}) => {
  const toolButton = (tool: MixerTool, title: string, icon: React.ReactNode) => {
    const active = activeTool === tool;
    return (
      <button
        type="button"
        onClick={() => onChangeTool(tool)}
        title={title}
        aria-label={title}
        aria-pressed={active}
        className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
          active
            ? 'bg-amber-500 text-slate-950 shadow-sm'
            : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
        }`}
      >
        {icon}
      </button>
    );
  };

  return (
    <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 max-w-[96vw]">
      {activeTool === 'select' && (
        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.12] shadow-xl">
          <button
            type="button"
            onClick={onSelectAll}
            title="Select All Nodes (Ctrl+A)"
            aria-label="Select All Nodes"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <SvgSelectAll className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeSelectSubMode(selectSubMode === 'add' ? 'replace' : 'add')
            }
            title="Add to Selection (Shift+Click)"
            aria-label="Add to Selection"
            aria-pressed={selectSubMode === 'add'}
            className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              selectSubMode === 'add'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <SvgAddSelection className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeSelectSubMode(selectSubMode === 'subtract' ? 'replace' : 'subtract')
            }
            title="Subtract from Selection (Alt+Click)"
            aria-label="Subtract from Selection"
            aria-pressed={selectSubMode === 'subtract'}
            className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              selectSubMode === 'subtract'
                ? 'bg-rose-400 text-slate-950'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <SvgSubtractSelection className="w-4 h-4" />
          </button>

          {hasSelection && (
            <button
              type="button"
              onClick={onDeleteSelected}
              title="Delete Selected (Del)"
              aria-label="Delete Selected"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <SvgClear className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      <div
        role="toolbar"
        aria-label="Tone Mixer Tools"
        className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-2xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.12] shadow-2xl overflow-x-auto no-scrollbar max-w-full"
      >
        {toolButton('select', 'Select / Move / Wire (S)', <SvgSelect className="w-5 h-5" />)}
        {toolButton('erase', 'Erase Node or Cable (E)', <SvgErase className="w-5 h-5" />)}
        {toolButton('pan', 'Pan Graph (H)', <SvgPan className="w-5 h-5" />)}

        <button
          type="button"
          onClick={onToggleSnapToGrid}
          title={snapToGrid ? 'Snap to Grid: On (G)' : 'Snap to Grid: Off (G)'}
          aria-label="Toggle Snap to Grid"
          aria-pressed={snapToGrid}
          className={`h-9 sm:h-11 px-2.5 rounded-xl flex items-center gap-1.5 text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            snapToGrid
              ? 'bg-sky-500/25 border border-sky-400/50 text-sky-200 shadow-sm'
              : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          <SvgGrid className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Snap</span>
        </button>

        <div className="w-px h-6 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgUndo className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgRedo className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out (-)"
          aria-label="Zoom Out"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <SvgZoomOut className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In (+)"
          aria-label="Zoom In"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <SvgZoomIn className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onCopy}
          disabled={!hasSelection}
          title="Copy Selected Nodes (Ctrl+C)"
          aria-label="Copy Selected Nodes"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgCopy className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onPaste}
          disabled={!hasClipboard}
          title="Paste Nodes (Ctrl+V)"
          aria-label="Paste Nodes"
          className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgPaste className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
