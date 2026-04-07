import { createContext } from 'react';
import { Program } from '@coral-xyz/anchor';

export interface ProgramContextState {
  program: Program | null;
}

export const ProgramContext = createContext<ProgramContextState>({
  program: null,
});
