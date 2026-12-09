import { create } from 'zustand';

export type Tool = 'none' | 'pen' | 'highlighter' | 'eraser';

/** Active annotation tool of the reader (colours and sizes live in settings so they persist). */
export const useTool = create<{ tool: Tool; last: Exclude<Tool, 'none' | 'eraser'>; setTool: (t: Tool) => void; toggleEraser: () => void }>((set, get) => ({
  tool: 'none',
  last: 'pen',
  setTool: (tool) => set(tool === 'pen' || tool === 'highlighter' ? { tool, last: tool } : { tool }),
  /** Quick pen ⇄ eraser switch (the on-screen equivalent of Pencil double-tap). */
  toggleEraser: () => set({ tool: get().tool === 'eraser' ? get().last : 'eraser' }),
}));
