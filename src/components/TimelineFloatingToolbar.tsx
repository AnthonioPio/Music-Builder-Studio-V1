import React from 'react';
import type { SelectSubMode, TimelineTool } from '../types/music';
import {
  SvgAddSelection,
  SvgClear,
  SvgCopy,
  SvgDraw,
  SvgErase,
  SvgMove,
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

interface TimelineFloatingToolbarProps {
  activeTool: TimelineTool;
  onChangeTool: (tool: TimelineTool) => void;
  selectSubMode: SelectSubMode;
  onChangeSelectSubMode: (mode: SelectSubMode) => void;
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

export const TimelineFloatingToolbar: React.FC<TimelineFloatingToolbarProps> = ({
  activeTool,
  onChangeTool,
  selectSubMode,
  onChangeSelectSubMode,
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
  const toolButton = (
    tool: TimelineTool,
    title: string,
    icon: React.ReactNode,
  ) => {
    const active = activeTool === tool;
    return (
      <button
        type="button"
        onClick={() => onChangeTool(tool)}
        title={title}
        aria-label={title}
        aria-pressed={active}
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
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
      {/* Contextual Select Sub-Toolbar (All, Add, Subtract, Delete) */}
      {activeTool === 'select' && (
        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.12] shadow-xl">
          <button
            type="button"
            onClick={onSelectAll}
            title="Select All Visible Notes (Ctrl+A)"
            aria-label="Select All Visible Notes"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-200 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <SvgSelectAll className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() =>
              onChangeSelectSubMode(selectSubMode === 'add' ? 'replace' : 'add')
            }
            title="Add to Selection (Shift+Drag)"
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
            title="Subtract from Selection (Alt+Drag)"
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

      {/* Main Icon-Only Floating Toolbar */}
      <div
        role="toolbar"
        aria-label="Timeline Tools"
        className="pointer-events-auto flex items-center gap-1 p-1.5 rounded-2xl bg-[#131722]/95 backdrop-blur-md border border-white/[0.12] shadow-2xl overflow-x-auto no-scrollbar max-w-full"
      >
        {toolButton('draw', 'Draw Note (D)', <SvgDraw className="w-5 h-5" />)}
        {toolButton('move', 'Move / Resize Note (M)', <SvgMove className="w-5 h-5" />)}
        {toolButton('erase', 'Erase Note (E)', <SvgErase className="w-5 h-5" />)}
        {toolButton('select', 'Select Notes (S)', <SvgSelect className="w-5 h-5" />)}
        {toolButton('pan', 'Pan Grid (H)', <SvgPan className="w-5 h-5" />)}

        <div className="w-px h-6 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgUndo className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgRedo className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onZoomOut}
          title="Zoom Out Horizontal (-)"
          aria-label="Zoom Out Horizontal"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <SvgZoomOut className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          title="Zoom In Horizontal (+)"
          aria-label="Zoom In Horizontal"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] shrink-0 cursor-pointer"
        >
          <SvgZoomIn className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onCopy}
          disabled={!hasSelection}
          title="Copy Selected Notes (Ctrl+C)"
          aria-label="Copy Selected Notes"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgCopy className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onPaste}
          disabled={!hasClipboard}
          title="Paste Notes at Ruler (Ctrl+V)"
          aria-label="Paste Notes at Ruler"
          className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgPaste className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
