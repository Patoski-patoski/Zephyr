import React, { createContext, useContext, useMemo } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { Program, AnchorProvider} from '@coral-xyz/anchor';
import type {Idl } from '@coral-xyz/anchor';
import { PublicKey, Transaction, VersionedTransaction } from '@solana/web3.js';
import idl from '../../idl/zephyr.json';



// Define the Anchor-compatible wallet interface locally to avoid versioning issues
interface AnchorWallet {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(transaction: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(transactions: T[]): Promise<T[]>;
}

interface ProgramContextState {
  program: Program<Idl> | null
}


const ProgramContext = createContext<ProgramContextState>({
  program: null,
});
// eslint-disable-next-line react-refresh/only-export-components
export const useProgram = () => useContext(ProgramContext);

export const ProgramProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { connection } = useConnection();
  const wallet = useWallet();

  const program = useMemo(() => {
    if (!wallet || !wallet.publicKey) return null;

    const anchorWallet: AnchorWallet = {
      publicKey: wallet.publicKey,
      signTransaction: wallet.signTransaction!,
      signAllTransactions: wallet.signAllTransactions!,
    };

    const provider = new AnchorProvider(connection, anchorWallet, {
      preflightCommitment: 'processed',
    });

   return new Program(idl as Idl, provider)

  }, [connection, wallet]);

  return (
    <ProgramContext.Provider value={{ program }}>
      {children}
    </ProgramContext.Provider>
  );
};
