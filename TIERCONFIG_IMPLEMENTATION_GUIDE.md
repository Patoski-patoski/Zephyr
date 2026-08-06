# TierConfig Implementation Guide

## 🎯 Your Situation

You're seeing this error every time the backend tries to fetch tier configuration:

```zsh
[error]: Failed to fetch protocol TierConfig {"module":"TierService","service":"zephyr-backend","env":"development","err":"Account does not exist or has no data 8KDyhGb7bnfXLfipPLFvdpZCpSzWDscdqCyy1hfXaDbs"}
[warn]: TierConfig has not been initialised on-chain yet. Run initialize_tier_config first.
```

**The Fix:** Initialize the TierConfig account on-chain (one-time operation, takes 30 seconds).

---

## 📦 Solution Provided

I've created everything you need in `zephyr-web`:

### Files Created

1. **`src/features/admin/useInitializeTierConfig.ts`** - React hook that calls the Rust instruction
2. **`src/shared/Modals/TierConfigInitModal/TierConfigInitModal.tsx`** - Pre-built UI modal
3. **`TIERCONFIG_QUICKSTART.md`** - 5-minute guide
4. **`TIERCONFIG_SETUP.md`** - Complete reference

### How They Work Together

```markdown
User clicks button in Dashboard
        ↓
TierConfigInitModal opens
        ↓
User clicks "Initialize"
        ↓
useInitializeTierConfig hook triggers
        ↓
Anchor program method is called
        ↓
Wallet signs transaction
        ↓
Transaction sent to Solana
        ↓
TierConfig PDA is created on-chain
        ↓
Success! Backend can now fetch tier config
```

---

## 🚀 Integration Steps

### Step 1: Add the Modal to Your Dashboard

Open one of these files (or where makes sense for your UI):

- `src/features/dashboard/dashboardComponents/sidenavPages/Portfolio/Portfolio.tsx`
- Or your main admin/settings page

Add this code:

```typescript
import { useState } from 'react';
import { TierConfigInitModal } from '../../shared/Modals/TierConfigInitModal';

export function YourComponent() {
  const [tierConfigModalOpen, setTierConfigModalOpen] = useState(false);

  return (
    <div>
      {/* Your existing content */}
      
      {/* Add this button (style to match your theme) */}
      <button
        onClick={() => setTierConfigModalOpen(true)}
        className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 font-medium"
      >
        Initialize TierConfig (Admin)
      </button>

      {/* Add modal at bottom */}
      <TierConfigInitModal
        isOpen={tierConfigModalOpen}
        onClose={() => setTierConfigModalOpen(false)}
        onSuccess={() => {
          console.log('TierConfig initialized successfully!');
          // Optional: refresh some data
        }}
      />
    </div>
  );
}
```

### Step 2: Test in Browser

1. Start zephyr-web: `npm run dev` (if not running)
2. Open http://localhost:3000 in browser
3. Navigate to the page with the button
4. Click "Initialize TierConfig (Admin)" button
5. Modal opens with instructions
6. Click "Initialize TierConfig"
7. Watch for:
   - Loading spinner appears
   - Transaction gets sent to Solana
   - Success message shows with transaction hash
   - Link to Solana Explorer (click to verify)

### Step 3: Verify Backend Fixed

In terminal, run:

```bash
curl http://localhost:3000/api/tier/config
```

**Before initialization:**

```json
{
  "statusCode": 400,
  "message": "TierConfig has not been initialised on-chain yet. Run initialize_tier_config first."
}
```

**After initialization:**

```json
{
  "success": true,
  "data": {
    "tiers": [
      {
        "tierIndex": 1,
        "label": "Community Trader",
        "minVolumeUsd": 50000000000,
        "minAumUsd": 0,
        "maxDrawdownBps": 3500,
        "minTrackRecordDays": 30,
        "minCopiers": 1,
        "requiredFlags": 0,
        "traderFeeBps": 8000,
        "platformFeeBps": 2000
      },
      // ... 4 more tiers
    ],
    "authority": "...",
    "admin": "...",
    "tierConfigPda": "8KDyhGb7bnfXLfipPLFvdpZCpSzWDscdqCyy1hfXaDbs"
  }
}
```

✅ **Done!** No more errors in the backend logs.

---

## 🔧 Technical Details

### What the Hook Does

```typescript
useInitializeTierConfig()
  ├── Derives TierConfig PDA from seed "tier_config"
  ├── Calls program.methods.initializeTierConfig()
  ├── Sends transaction to Solana
  └── Returns: { initializeTierConfig, isLoading, error, txSignature, success }
```

### What Gets Created On-Chain

A PDA (Program Derived Address) containing:

```rust
pub struct TierConfig {
  // Tier 1 (Community): 80/20 fee split
  pub community_min_trades: u16,
  pub community_min_volume_usd: u64,  // $50k
  pub community_trader_fee_bps: u16,  // 8000 = 80%
  pub community_platform_fee_bps: u16, // 2000 = 20%
  // ...similar fields for Tiers 2-5...
  
  pub authority: Pubkey,  // Can update config
  pub admin: Pubkey,      // Can manage verified flags
  pub bump: u8,
}
```

The five tiers range from:

- **Tier 1**: Easy entry, 80% to trader
- **Tier 5**: Institutional, 95% to trader

---

## 📊 Architecture Flow

```markdown
Zephyr Frontend (React)
    ↓
[TierConfigInitModal]
    ↓
[useInitializeTierConfig Hook]
    ↓
Anchor Program Client (@coral-xyz/anchor)
    ↓
Solana Devnet RPC
    ↓
Zephyr Smart Contract (Rust)
    ↓
Create PDA: seeds = b"tier_config"
    ↓
Store 5 tier configs on-chain
    ↓
Return transaction signature
    ↓
[Modal shows success]
    ↓
Backend can now fetch it
```

---

## ✅ Checklist

- [ ] Files added to `zephyr-web/src/`
- [ ] Modal imported in your dashboard
- [ ] Button added to UI
- [ ] Clicked button in browser
- [ ] Transaction confirmed on Solana
- [ ] `curl /api/tier/config` returns 200
- [ ] Backend logs no longer show TierConfig errors
- [ ] Verified transaction on Solana Explorer

---

## 🐛 Troubleshooting

### Problem: "Program or wallet not initialized"

**Solution:** Make sure wallet is connected (Phantom/Solflare) before clicking

### Problem: "Cannot find module useInitializeTierConfig"

**Solution:** Check paths are correct (relative imports, no @ aliases)

### Problem: Modal won't open

**Solution:** Verify ProgramProvider is in component tree above your component

### Problem: "Account already exists" error

**Solution:** TierConfig already initialized; check `curl http://localhost:3000/api/tier/config`

### Problem: Transaction timeout

**Solution:** Devnet can be slow; wait 60+ seconds or retry

---

## 📚 Additional Resources

- **`TIERCONFIG_QUICKSTART.md`** in `zephyr-web/` - Quick reference
- **`TIERCONFIG_SETUP.md`** in `zephyr-web/` - All options and details
- **Hook source:** `zephyr-web/src/features/admin/useInitializeTierConfig.ts`
- **Modal source:** `zephyr-web/src/shared/Modals/TierConfigInitModal/TierConfigInitModal.tsx`

---

## 🎉 What's Next?

After initialization:

1. ✅ **TierConfig is on-chain** - All tier requirements stored
2. ✅ **Backend can fetch it** - No more 400 errors
3. ✅ **Tier assignment works** - Traders ranked into tiers
4. ✅ **Fee splits active** - Platform and traders get their shares
5. ✅ **Admin controls** - Can set verified flags for traders

The tier system is now live! 🚀

---

## Questions?

Check the detailed guides:

- Starting from scratch? → Read `TIERCONFIG_QUICKSTART.md`
- Need all options? → Read `TIERCONFIG_SETUP.md`
- Want to understand deeper? → Check hook and modal source code
