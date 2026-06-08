import { Connection, PublicKey, clusterApiUrl } from '@solana/web3.js';

// The standard SPL Token Program ID
const TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
// The newer Token-2022 Program ID (optional, but good for completeness)
const TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

async function getPdaTokenBalances() {
  // Connect to the mainnet-beta cluster (or use your custom RPC provider like Helius/Alchemy)
  const connection = new Connection(clusterApiUrl('mainnet-beta'));
  const pdaAddress = new PublicKey('EtdJ7jbGR2LJLcgkFV7uJreq474nc3LJ1Mg3kCW8LNbY');

  try {
    // 1. Fetch standard SPL tokens
    const splAccounts = await connection.getParsedTokenAccountsByOwner(
      pdaAddress,
      { programId: TOKEN_PROGRAM_ID }
    );

    // 2. Fetch Token-2022 tokens (optional, if your PDA holds newer token standards)
    const token2022Accounts = await connection.getParsedTokenAccountsByOwner(
      pdaAddress,
      { programId: TOKEN_2022_PROGRAM_ID }
    );

    // Combine the results
    const allTokenAccounts = [...splAccounts.value, ...token2022Accounts.value];

    console.log(`Found ${allTokenAccounts.length} token accounts for PDA.`);

    // 3. Parse and log the details
    allTokenAccounts.forEach((accountInfo, index) => {
      const parsedInfo = accountInfo.account.data.parsed.info;
      
      const mintAddress = parsedInfo.mint;
      const tokenBalance = parsedInfo.tokenAmount.uiAmount; // The human-readable balance
      const decimals = parsedInfo.tokenAmount.decimals;

      // Filter out empty token accounts (accounts that exist but have 0 balance)
      if (tokenBalance > 0) {
        console.log(`--- Token ${index + 1} ---`);
        console.log(`Mint Address: ${mintAddress}`);
        console.log(`Balance: ${tokenBalance}`);
        console.log(`Decimals: ${decimals}`);
      }
    });

  } catch (error) {
    console.error("Failed to fetch token accounts:", error);
  }
}

getPdaTokenBalances();