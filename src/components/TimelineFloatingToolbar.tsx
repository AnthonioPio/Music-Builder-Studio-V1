import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { SelectSubMode, TimelineTool } from '../types/music';
import {
  SvgAddSelection,
  SvgChevronDown,
  SvgClear,
  SvgCopy,
  SvgDeleteColumn,
  SvgDraw,
  SvgErase,
  SvgMove,
  SvgPan,
  SvgPaste,
  SvgRedo,
  SvgSelect,
  SvgSelectAll,
  SvgSelectColumns,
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
  columnSelectMode: boolean;
  onToggleColumnSelectMode: (next?: boolean) => void;
  onSelectAll: () => void;
  onSelectColumnAtRuler: (mode?: SelectSubMode) => void;
  onSelectBeforeRuler: (mode?: SelectSubMode) => void;
  onSelectAfterRuler: (mode?: SelectSubMode) => void;
  onSelectInsideIsolation: (mode?: SelectSubMode) => void;
  onSelectOutsideIsolation: (mode?: SelectSubMode) => void;
  onClearSelection: () => void;
  rulerBeat: number;
  isolationMinBeat: number;
  isolationMaxBeat: number;
  onOpenDeleteColumn: () => void;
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

type ToolbarMenuId = 'edit' | 'select' | 'view';

interface FixedMenuPos {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

function computeFixedMenuPosition(
  btn: HTMLButtonElement | null,
  preferredWidth: number,
): FixedMenuPos | null {
  if (!btn) return null;
  const rect = btn.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pad = 8;
  const width = Math.min(preferredWidth, Math.max(196, vw - pad * 2));
  let left = rect.right - width;
  if (left < pad) {
    left = Math.min(rect.left, vw - width - pad);
  }
  left = Math.max(pad, Math.min(left, vw - width - pad));
  const top = Math.min(rect.bottom + 6, Math.max(pad, vh - 180));
  const maxHeight = Math.max(160, vh - top - pad);
  return { top, left, width, maxHeight };
}

export const TimelineFloatingToolbar: React.FC<TimelineFloatingToolbarProps> = ({
  activeTool,
  onChangeTool,
  selectSubMode,
  onChangeSelectSubMode,
  columnSelectMode,
  onToggleColumnSelectMode,
  onSelectAll,
  onSelectColumnAtRuler,
  onSelectBeforeRuler,
  onSelectAfterRuler,
  onSelectInsideIsolation,
  onSelectOutsideIsolation,
  onClearSelection,
  rulerBeat,
  isolationMinBeat,
  isolationMaxBeat,
  onOpenDeleteColumn,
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
  const [openMenu, setOpenMenu] = useState<ToolbarMenuId | null>(null);
  const [menuPos, setMenuPos] = useState<FixedMenuPos | null>(null);
  const [lastEditTool, setLastEditTool] = useState<'draw' | 'move' | 'erase'>('draw');

  const editBtnRef = useRef<HTMLButtonElement | null>(null);
  const selectBtnRef = useRef<HTMLButtonElement | null>(null);
  const viewBtnRef = useRef<HTMLButtonElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeTool === 'draw' || activeTool === 'move' || activeTool === 'erase') {
      setLastEditTool(activeTool);
    }
  }, [activeTool]);

  const recalcMenuPosition = useCallback((menu: ToolbarMenuId | null) => {
    if (!menu) {
      setMenuPos(null);
      return;
    }
    const targetBtn =
      menu === 'edit'
        ? editBtnRef.current
        : menu === 'select'
          ? selectBtnRef.current
          : viewBtnRef.current;
    const prefWidth = menu === 'select' ? 276 : 224;
    setMenuPos(computeFixedMenuPosition(targetBtn, prefWidth));
  }, []);

  useEffect(() => {
    if (!openMenu) {
      setMenuPos(null);
      return;
    }
    recalcMenuPosition(openMenu);
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        editBtnRef.current?.contains(target) ||
        selectBtnRef.current?.contains(target) ||
        viewBtnRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return;
      }
      setOpenMenu(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const handleReposition = () => recalcMenuPosition(openMenu);

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [openMenu, recalcMenuPosition]);

  const toggleMenu = (menu: ToolbarMenuId) => {
    setOpenMenu((prev) => (prev === menu ? null : menu));
  };

  const resolveModeFromEvent = (e: React.MouseEvent): SelectSubMode =>
    e.altKey ? 'subtract' : e.shiftKey ? 'add' : selectSubMode;

  const isEditActive = activeTool === 'draw' || activeTool === 'move' || activeTool === 'erase';
  const currentEditIcon =
    lastEditTool === 'move' ? (
      <SvgMove className="w-4 h-4 shrink-0" />
    ) : lastEditTool === 'erase' ? (
      <SvgErase className="w-4 h-4 shrink-0" />
    ) : (
      <SvgDraw className="w-4 h-4 shrink-0" />
    );
  const currentEditLabel =
    lastEditTool === 'move' ? 'Move' : lastEditTool === 'erase' ? 'Erase' : 'Write';

  const isSelectActive = activeTool === 'select';
  const isPanActive = activeTool === 'pan';

  return (
    <div className="flex flex-wrap items-center gap-1 max-w-full">
      {/* Main Fixed Toolbar with 3 Grouped Tool Menus + Quick Actions */}
      <div
        role="toolbar"
        aria-label="Timeline Tools"
        className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0B0E14] border border-white/[0.1] overflow-x-auto no-scrollbar max-w-full"
      >
        {/* Group 1: Write / Move / Erase Dropdown */}
        <button
          ref={editBtnRef}
          type="button"
          aria-expanded={openMenu === 'edit'}
          aria-haspopup="menu"
          onClick={() => toggleMenu('edit')}
          title="Write, Move & Erase Tools"
          className={`h-7 sm:h-8 px-2 rounded-lg flex items-center gap-1 text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            isEditActive
              ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
              : openMenu === 'edit'
                ? 'bg-white/[0.1] text-white'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          {currentEditIcon}
          <span className="hidden sm:inline">{currentEditLabel}</span>
          <SvgChevronDown
            className={`w-3 h-3 transition-transform ${
              openMenu === 'edit' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Group 2: All Select Tools Dropdown */}
        <button
          ref={selectBtnRef}
          type="button"
          aria-expanded={openMenu === 'select'}
          aria-haspopup="menu"
          onClick={() => toggleMenu('select')}
          title="Select Tools (Box, Multi-Column, Add/Subtract, Ruler, A-B)"
          className={`h-7 sm:h-8 px-2 rounded-lg flex items-center gap-1 text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            isSelectActive
              ? 'bg-sky-500 text-slate-950 font-semibold shadow-sm'
              : openMenu === 'select'
                ? 'bg-sky-500/20 text-sky-200'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          {isSelectActive && columnSelectMode ? (
            <SvgSelectColumns className="w-4 h-4 shrink-0" />
          ) : (
            <SvgSelect className="w-4 h-4 shrink-0" />
          )}
          <span className="hidden sm:inline">
            {isSelectActive && columnSelectMode ? 'Cols' : 'Select'}
          </span>
          {selectSubMode !== 'replace' && (
            <span
              className={`text-[10px] font-mono-tabular px-1 rounded ${
                isSelectActive
                  ? 'bg-slate-950/20 text-slate-950'
                  : 'bg-sky-500/20 text-sky-300'
              }`}
            >
              {selectSubMode === 'add' ? '+' : '−'}
            </span>
          )}
          <SvgChevronDown
            className={`w-3 h-3 transition-transform ${
              openMenu === 'select' ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Group 3: Zoom & Pan Dropdown */}
        <button
          ref={viewBtnRef}
          type="button"
          aria-expanded={openMenu === 'view'}
          aria-haspopup="menu"
          onClick={() => toggleMenu('view')}
          title="Zoom & Pan Tools"
          className={`h-7 sm:h-8 px-2 rounded-lg flex items-center gap-1 text-xs font-medium transition-colors shrink-0 cursor-pointer ${
            isPanActive
              ? 'bg-amber-500 text-slate-950 font-semibold shadow-sm'
              : openMenu === 'view'
                ? 'bg-white/[0.1] text-white'
                : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
          }`}
        >
          {isPanActive ? (
            <SvgPan className="w-4 h-4 shrink-0" />
          ) : (
            <SvgZoomIn className="w-4 h-4 shrink-0" />
          )}
          <span className="hidden sm:inline">{isPanActive ? 'Pan' : 'Zoom'}</span>
          <SvgChevronDown
            className={`w-3 h-3 transition-transform ${
              openMenu === 'view' ? 'rotate-180' : ''
            }`}
          />
        </button>

        <div className="w-px h-5 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgUndo className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgRedo className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-white/[0.1] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onCopy}
          disabled={!hasSelection}
          title="Copy Selected Notes (Ctrl+C)"
          aria-label="Copy Selected Notes"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgCopy className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onPaste}
          disabled={!hasClipboard}
          title="Paste Notes at Ruler (Ctrl+V)"
          aria-label="Paste Notes at Ruler"
          className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none shrink-0 cursor-pointer"
        >
          <SvgPaste className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenDeleteColumn}
          title="Delete Selected Column (Delete Notes Only or Shift Succeeding Notes)"
          aria-label="Delete Selected Column"
          className="h-7 sm:h-8 px-2 rounded-lg flex items-center gap-1 text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 shrink-0 cursor-pointer text-[11px] font-medium"
        >
          <SvgDeleteColumn className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">Del Col</span>
        </button>
      </div>

      {/* Group 1 Popover: Write / Move / Erase */}
      {openMenu === 'edit' && menuPos && (
        <div
          ref={dropdownRef}
          role="menu"
          aria-label="Write, Move and Erase Tools"
          style={{
            position: 'fixed',
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            maxHeight: menuPos.maxHeight,
          }}
          className="overflow-y-auto studio-scroll rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-1"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Note Editing Tools
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onChangeTool('draw');
              setOpenMenu(null);
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
              activeTool === 'draw'
                ? 'bg-amber-500/20 text-amber-200 font-semibold'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2">
              <SvgDraw className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Write (Draw)</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">D</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onChangeTool('move');
              setOpenMenu(null);
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
              activeTool === 'move'
                ? 'bg-amber-500/20 text-amber-200 font-semibold'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2">
              <SvgMove className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Move / Resize</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">M</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onChangeTool('erase');
              setOpenMenu(null);
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
              activeTool === 'erase'
                ? 'bg-rose-500/20 text-rose-200 font-semibold'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2">
              <SvgErase className="w-4 h-4 text-rose-400 shrink-0" />
              <span>Erase</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">E</span>
          </button>
        </div>
      )}

      {/* Group 2 Popover: All Select-Related Tools & Actions */}
      {openMenu === 'select' && menuPos && (
        <div
          ref={dropdownRef}
          role="menu"
          aria-label="Select Tools and Actions"
          style={{
            position: 'fixed',
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            maxHeight: menuPos.maxHeight,
          }}
          className="overflow-y-auto studio-scroll rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-1"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Select Tool Mode
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onChangeTool('select');
              onToggleColumnSelectMode(false);
              setOpenMenu(null);
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
              isSelectActive && !columnSelectMode
                ? 'bg-sky-500/20 text-sky-200 font-semibold'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2">
              <SvgSelect className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Box / Note Select</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">S</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onChangeTool('select');
              onToggleColumnSelectMode(true);
              setOpenMenu(null);
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
              isSelectActive && columnSelectMode
                ? 'bg-sky-500/20 text-sky-200 font-semibold'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2">
              <SvgSelectColumns className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Multi-Column Select</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-sky-300">Cols</span>
          </button>

          {/* Selection Sub-Mode (Replace / Add / Subtract) */}
          <div className="pt-1 border-t border-white/[0.07]">
            <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400">
              Drag / Pick Mode
            </div>
            <div className="grid grid-cols-3 gap-1 px-1 py-1">
              <button
                type="button"
                onClick={() => {
                  onChangeSelectSubMode('replace');
                  onChangeTool('select');
                }}
                className={`h-7 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                  selectSubMode === 'replace'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'bg-[#0B0E14] text-slate-300 hover:text-white'
                }`}
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSelectSubMode(selectSubMode === 'add' ? 'replace' : 'add');
                  onChangeTool('select');
                }}
                className={`h-7 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  selectSubMode === 'add'
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'bg-[#0B0E14] text-slate-300 hover:text-white'
                }`}
              >
                <SvgAddSelection className="w-3 h-3" />
                <span>Add</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSelectSubMode(selectSubMode === 'subtract' ? 'replace' : 'subtract');
                  onChangeTool('select');
                }}
                className={`h-7 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                  selectSubMode === 'subtract'
                    ? 'bg-rose-400 text-slate-950 font-semibold'
                    : 'bg-[#0B0E14] text-slate-300 hover:text-white'
                }`}
              >
                <SvgSubtractSelection className="w-3 h-3" />
                <span>Sub</span>
              </button>
            </div>
          </div>

          {/* Quick Unhidden Selections */}
          <div className="pt-1 border-t border-white/[0.07]">
            <div className="px-2 py-0.5 text-[10px] font-semibold text-slate-400">
              Quick Select (Unhidden)
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onSelectAll();
                setOpenMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <SvgSelectAll className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>All Unhidden Notes</span>
              </span>
              <span className="text-[10px] font-mono-tabular text-slate-400">Ctrl+A</span>
            </button>
          </div>

          <div className="pt-1 border-t border-white/[0.07]">
            <div className="px-2 py-0.5 text-[10px] font-semibold text-amber-300/90 flex items-center justify-between">
              <span>Timeline Ruler</span>
              <span className="font-mono-tabular text-slate-400">
                Beat {Number(rulerBeat.toFixed(2))}
              </span>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                onSelectColumnAtRuler(resolveModeFromEvent(e));
                setOpenMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
            >
              <span>Column at Ruler</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">Col</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                onSelectBeforeRuler(resolveModeFromEvent(e));
                setOpenMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
            >
              <span>Before Ruler</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">
                &lt; {Number(rulerBeat.toFixed(2))}
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                onSelectAfterRuler(resolveModeFromEvent(e));
                setOpenMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
            >
              <span>After Ruler</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">
                ≥ {Number(rulerBeat.toFixed(2))}
              </span>
            </button>
          </div>

          <div className="pt-1 border-t border-white/[0.07]">
            <div className="px-2 py-0.5 text-[10px] font-semibold text-sky-300/90 flex items-center justify-between">
              <span>Isolation Point A – B</span>
              <span className="font-mono-tabular text-slate-400">
                {Number(isolationMinBeat.toFixed(2))}–{Number(isolationMaxBeat.toFixed(2))}
              </span>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                onSelectInsideIsolation(resolveModeFromEvent(e));
                setOpenMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
            >
              <span>Inside Point A – B</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">A–B</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={(e) => {
                onSelectOutsideIsolation(resolveModeFromEvent(e));
                setOpenMenu(null);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
            >
              <span>Outside Point A – B</span>
              <span className="text-[10px] font-mono-tabular text-slate-400">Out</span>
            </button>
          </div>

          {hasSelection && (
            <div className="pt-1 border-t border-white/[0.07] space-y-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDeleteSelected();
                  setOpenMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-rose-300 hover:bg-rose-500/15 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <SvgClear className="w-3.5 h-3.5" />
                  <span>Delete Selected</span>
                </span>
                <span className="text-[10px] font-mono-tabular text-rose-400">Del</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClearSelection();
                  setOpenMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-slate-300 hover:bg-white/[0.06] cursor-pointer"
              >
                Clear Selection
              </button>
            </div>
          )}

          <div className="px-2 pt-1 border-t border-white/[0.06] text-[10px] text-slate-500">
            Shift+Click adds · Alt+Click subtracts
          </div>
        </div>
      )}

      {/* Group 3 Popover: Zoom & Pan */}
      {openMenu === 'view' && menuPos && (
        <div
          ref={dropdownRef}
          role="menu"
          aria-label="Zoom and Pan Tools"
          style={{
            position: 'fixed',
            top: menuPos.top,
            left: menuPos.left,
            width: menuPos.width,
            maxHeight: menuPos.maxHeight,
          }}
          className="overflow-y-auto studio-scroll rounded-xl bg-[#131722] border border-white/[0.14] shadow-2xl p-1.5 z-50 space-y-1"
        >
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Zoom &amp; Pan
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onChangeTool('pan');
              setOpenMenu(null);
            }}
            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs flex items-center justify-between cursor-pointer ${
              activeTool === 'pan'
                ? 'bg-amber-500/20 text-amber-200 font-semibold'
                : 'text-slate-200 hover:bg-white/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2">
              <SvgPan className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Pan Grid</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">H</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={onZoomIn}
            className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <SvgZoomIn className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Zoom In Horizontal</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">+</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={onZoomOut}
            className="w-full px-2.5 py-2 rounded-lg text-left text-xs text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <SvgZoomOut className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Zoom Out Horizontal</span>
            </span>
            <span className="text-[10px] font-mono-tabular text-slate-400">-</span>
          </button>
        </div>
      )}
    </div>
  );
};
