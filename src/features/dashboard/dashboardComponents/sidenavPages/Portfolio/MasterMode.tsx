// import { useEffect, useState } from 'react'
// import { useGeneralContext } from '../../../../../Context/GeneralContext'
// import { fmt, fmtSol } from '../../../../../utils/currencyHelpers'
// import type { PinnedVault, Strategy } from './portfolio.types'
// interface MasterModeProps {
//   pinnedVaults: PinnedVault[]
//   activeTab: string
//   strategies: Strategy[]
//   removeStrategy: (id: string) => void
//   setShowModal: (show: boolean) => void
// }

// const MasterMode = ({
//   pinnedVaults,
//   strategies,
//   removeStrategy,
//   setShowModal
// }: MasterModeProps) => {
//   const { setDepositOpen, setWithdrawOpen, setOpenStopModal, stopCopyConfirm } =
//     useGeneralContext()
//   const [id, setId] = useState<string>('')

//   useEffect(() => {
//     if (stopCopyConfirm) {
//       removeStrategy(id)
//     }
//   }, [stopCopyConfirm, id, removeStrategy])
//   return (
//     <div className=''>
//       <div className='flex items-center justify-between gap-3 mt-8 mb-3'>
//         <div className='flex items-center gap-3'>
//           <span
//             className='bg-center bg-cover w-[20px] h-[20px] inline-block '
//             style={{ backgroundImage: `url("/images/badgechek.svg")` }}
//           ></span>
//           <span className='text-[14px] text-white font-[900] leading-[20px] tracking-[4.2px] uppercase'>
//             Master Vault
//           </span>
//         </div>
//         <span className='text-[9px] font-[900] text-[#009883] uppercase'>
//           Locked Index
//         </span>
//       </div>
//       {pinnedVaults.map((vault, i) => (
//         <div
//           key={i}
//           className='flex flex-col gap-8 overflow-x-auto
// '
//         >
//           {/* Connected Copiers */}
//           <div className='bg-[#102221] border-2 border-[#009883] rounded-2xl p-6 '>
//             {/* <span className='text-[10px] bg-[#0e1c28] border border-[#162030] px-2 py-0.5 rounded text-[#7a9ab0]'>
//   {vault.walletSnippet}
// </span> */}
//             <div className='flex gap-4 flex-col lg:flex-row'>
//               <div className='flex justify-center items-center'>
//                 <div className=' p-3 bg-[#0a1414] rounded-2xl flex justify-center items-center  w-[60px] h-[60px]'>
//                   <span
//                     className='bg-center bg-cover w-[32px] h-[32px] inline-block '
//                     style={{
//                       backgroundImage: `url("/images/badgechek.svg")`
//                     }}
//                   ></span>
//                 </div>
//               </div>

//               <div className='mt-8 lg:mt-auto'>
//                 {/* Top Stats Row */}
//                 <div className='flex justify-between items-center gap-12 lg:gap-8 mb-6 flex-col lg:flex-row'>
//                   {/* Left info */}
//                   <div className='flex items-start justify-center md:justify-start lg:items-center gap-8  w-full lg:w-auto flex-wrap md:flex-nowrap'>
//                     <div className='flex flex-col gap-4 leftinfo  '>
//                       <div className='bg-[#0a1414] justify-center rounded-lg flex items-center gap-2 w-[6.5rem] px-2 py-1 '>
//                         <span className='text-[#3c5250] text-[9px] font-[700]'>
//                           3vK1...9pX4
//                         </span>
//                         <span
//                           className='h-[10px] w-[10px] bg-center bg-cover'
//                           style={{
//                             backgroundImage: `url("/images/copy.svg")`
//                           }}
//                         ></span>
//                       </div>
//                       <div className='flex items-center gap-3'>
//                         <span
//                           className='h-[12px] w-[12px] bg-center bg-cover'
//                           style={{
//                             backgroundImage: `url("/images/totalAum.svg")`
//                           }}
//                         ></span>
//                         <p className='text-[10px] font-[900] text-[#009883] uppercase '>
//                           {vault.connectedCopiers}{' '}
//                           <span>Connected Copiers</span>
//                         </p>
//                       </div>
//                       <div className='flex items-center justify-start gap-3  '>
//                         <span
//                           className='h-[12px] w-[12px] bg-center bg-cover'
//                           style={{
//                             backgroundImage: `url("/images/time.svg")`
//                           }}
//                         ></span>

//                         <p className='text-[10px] text-[#304947] font-[900]'>
//                           Last execution: {vault.lastExecution}
//                         </p>
//                       </div>
//                     </div>

//                     <div className=' gap-2 leftinfo'>
//                       <p className='text-[10px] text-[#546462] uppercase font-bold'>
//                         Total Balance
//                       </p>
//                       <p className='text-white font-bold text-lg'>
//                         {fmtSol(vault.totalBalanceSol)} SOL
//                       </p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         {fmt(vault.totalBalanceUsd)}
//                       </p>
//                     </div>

//                     <div className=' gap-2 leftinfo'>
//                       <p className='text-[10px] text-[#546462] uppercase font-bold'>
//                         Active Positions
//                       </p>
//                       <p className='text-white text-[16px] font-[900]'>
//                         {vault.activePositions}
//                       </p>
//                       <p className='text-[#546462]  text-[11px] font-[700]'>
//                         Master Executing
//                       </p>
//                     </div>

//                     <div className='gap-2 leftinfo'>
//                       <p className='text-[9px] text-[#546462] uppercase font-[900]'>
//                         Risk Protection
//                       </p>
//                       <p className='text-white font-bold text-sm'>
//                         SL: {vault.stopLoss ?? 'N/A'}
//                       </p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         TP: {vault.takeProfit ?? 'N/A'}
//                       </p>
//                     </div>
//                   </div>

//                   {/* Buttons */}
//                   <div className='flex gap-3'>
//                     <button
//                       onClick={() => setDepositOpen(true)}
//                       className='border border-[#0a4e45] text-[#009883] rounded-lg px-5 py-2 text-[11px] font-bold tracking-[0.1em] hover:bg-[#00ffa3]/10 transition'
//                     >
//                       + DEPOSIT
//                     </button>
//                     <button
//                       onClick={() => setWithdrawOpen(true)}
//                       className='border border-[#0a4e45] text-[#fff] rounded-lg px-5 py-2 text-[11px] font-bold tracking-[0.1em] hover:border-[#2e4050] hover:bg-[#00ffa3]/10 transition'
//                     >
//                       − WITHDRAW
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           </div>
//           {/* Earnings Section */}
//           <div className='flex flex-col md:flex-row justify-between items-center bg-[#102221] border-[1.2px] border-[#18312b] rounded-xl p-5  gap-5 lg:gap-0'>
//             <div className='flex items-center gap-5  w-full lg:w-auto'>
//               <div className='border-[1.5px] bg-earn border-earnparent p-3 rounded-2xl flex justify-center items-center'>
//                 <span
//                   style={{ backgroundImage: `url("/images/dollar.svg")` }}
//                   className='bg-cover bg-center w-[24px]  lg:w-[40px] h-[24px] lg:h-[40px] inline-block'
//                 ></span>
//               </div>
//               <div>
//                 <p className='text-[10px] text-[#FE9A00] tracking-[0.15em] uppercase font-bold'>
//                   Earning Performance Fees
//                 </p>

//                 <p className='text-white text-[14px] md:text-[24px] font-[900]'>
//                   {vault.availableFeesSol} SOL Available
//                 </p>
//                 <div className='flex flex-row   items-center gap-2'>
//                   <p className='text-[8px] md:text-[10px] text-[#546462] font-[900]'>
//                     Historical Claimed: {vault.historicalClaimedSol} SOL
//                   </p>
//                   <span className='text-[6px] md:text-[8px] bg-[#2a1140] text-[#c084fc] border border-titer px-2 py-0.5 rounded font-[900] italic'>
//                     {vault.tier}
//                   </span>
//                 </div>
//               </div>
//             </div>

//             <button className='bg-[#FE9A00]     shadow-[0_6px_12px_rgba(254,154,0,0.6)] lg:px-8 md:px-5 py-3 px-3 rounded-xl hover:brightness-110 transition flex items-center gap-2 w-full lg:w-auto md:w-[80%]'>
//               <span className='text-black font-[900]  tracking-[0.15em] '>
//                 CLAIM EARNING FEES
//               </span>
//               <span
//                 style={{ backgroundImage: `url("/images/claim.svg")` }}
//                 className='bg-cover bg-center w-[20px] h-[20px] inline-block'
//               ></span>
//             </button>
//           </div>
//         </div>
//       ))}

//       <div className='mt-10'>
//         {/*
//               ── Each strategy object is mapped directly to card JSX here ──
//               No child component — the full card UI lives inline in this map.
//               To add a strategy: fill in the modal → onAdd appends to the array.
//               To remove one: "STOP COPY" calls removeStrategy which filters it out.
//             */}

//         <div className='flex items-center gap-4'>
//           <span
//             className='h-[20px] w-[20px]'
//             style={{ backgroundImage: `url("/images/thunder.svg")` }}
//           ></span>
//           <p className='text-white text-[10px] md:text-[14px] font-[900] uppercase leading-5 tracking-[4.2px]'>
//             Mirroring Vaults
//           </p>
//         </div>
//         <div className='flex flex-col gap-4 mt-5'>
//           {strategies.map(strategy => {
//             const pnlPos = strategy.unrealizedPnlUsd >= 0

//             return (
//               <div
//                 key={strategy.id}
//                 className='bg-[#102221] border border-[#162030] rounded-xl flex items-center justify-between  overflow-hidden hover:border-[#1e3040] transition-colors p-4'
//               >
//                 {/* Card body */}
//                 <div className='flex gap-6 lg:gap-0 items-center justify-between  py-5  w-full flex-col md:flex-row  flex-wrap lg:flex-nowrap'>
//                   {/* ── Left: icon + name + meta ── */}
//                   <div className='flex items-center gap-2 min-w-[230px] md:min-w-[300px]'>
//                     {/* Icon box */}
//                     <div className='rounded-lg bg-[#0a1414] p-2 flex justify-center items-center'>
//                       <span
//                         className='h-[32px] w-[32px] inline-block bg-center bg-cover'
//                         style={{
//                           backgroundImage: `url("/images/thunder.svg")`
//                         }}
//                       ></span>
//                     </div>
//                     <div className='flex flex-col gap-4 '>
//                       {/* Vault name — split on \n */}
//                       <p className='text-[14px] md:text-[18px] font-[900] leading-[28px] tracking-[-0.45px] text-white  m-0 whitespace-pre-line'>
//                         {strategy.name}
//                       </p>

//                       {/* Last activity */}
//                       <div className='flex items-center gap-1 text-[10px] text-[#2e4050] tracking-[0.1em]'>
//                         <svg
//                           width='11'
//                           height='11'
//                           viewBox='0 0 24 24'
//                           fill='none'
//                           stroke='currentColor'
//                           strokeWidth='2'
//                         >
//                           <circle cx='12' cy='12' r='10' />
//                           <polyline points='12 6 12 12 16 14' />
//                         </svg>
//                         <span>LAST ACTIVITY: {strategy.lastActivityLabel}</span>
//                       </div>
//                     </div>
//                     {/* Wallet Snppite */}
//                     <div className='flex items-center gap-1.5 text-[#4a6070]'>
//                       <div className=' bg-[#0a1414] border border-[#162030] px-2 py-0.5 rounded flex items-center gap-2 '>
//                         <span className='text-[10px] text-[#7a9ab0] tracking-wide'>
//                           {strategy.walletSnippet}
//                         </span>
//                         <span
//                           className='h-[7px] w-[7px] inline-block bg-center bg-cover'
//                           style={{
//                             backgroundImage: `url("/images/copy.svg")`
//                           }}
//                         ></span>
//                       </div>
//                     </div>
//                   </div>

//                   {/* ── Middle: stats ── */}
//                   <div className='flex items-start gap-10 '>
//                     {/* Balance */}
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         BALANCE
//                       </span>
//                       <span className='md:text-[16px] text-[10px] font-[900] text-white tracking-wide'>
//                         {fmtSol(strategy.balanceSol)} SOL
//                       </span>
//                       <span className='text-[11px] text-[#546462] font-[700]'>
//                         {fmt(strategy.balanceUsd)}
//                       </span>
//                     </div>
//                     {/* Unrealized PnL */}
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         UNREALIZED PNL
//                       </span>
//                       <span
//                         className={`md:text-[16px] text-[10px] font-[900] tracking-wide ${
//                           pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
//                         }`}
//                       >
//                         {pnlPos ? '+' : ''}
//                         {fmt(strategy.unrealizedPnlUsd)}
//                       </span>
//                       <span
//                         className={`text-[11px] font-[700] ${
//                           pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
//                         }`}
//                       >
//                         {pnlPos ? '+' : ''}
//                         {strategy.unrealizedPnlPct}% Total
//                       </span>
//                     </div>
//                     {/* Risk rules */}
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         RISK RULES
//                       </span>
//                       <span className='text-[16px] font-[900] text-white tracking-wide'>
//                         TP: {strategy.riskRules.tp}%
//                       </span>
//                       <span className='text-[11px] text-[#546462]  font-[700]'>
//                         SL: {strategy.riskRules.sl}%
//                       </span>
//                     </div>
//                   </div>

//                   {/* ── Right: action buttons ── */}
//                   <div className='flex items-center gap-2 '>
//                     <button className='border border-[#1f4d47]  rounded-lg px-2 py-[5px]    cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{
//                           backgroundImage: `url("/images/plus.svg")`
//                         }}
//                       ></span>
//                       <span
//                         onClick={() => setDepositOpen(true)}
//                         className='text-[8px] font-[900] tracking-[0.1em] text-[#009883]'
//                       >
//                         DEPOSIT
//                       </span>
//                     </button>
//                     <button className='border border-[#1f4d47]  rounded-lg px-2 py-[5px]    cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{
//                           backgroundImage: `url("/images/minus.svg")`
//                         }}
//                       ></span>
//                       <span
//                         onClick={() => setWithdrawOpen(true)}
//                         className='text-[8px] font-[900]tracking-[0.1em] text-[#009883]'
//                       >
//                         WITHDRAW
//                       </span>
//                     </button>
//                     <button
//                       onClick={() => {
//                         // removeStrategy(strategy.id)
//                         setId(strategy.id)
//                         setOpenStopModal(true)
//                       }}
//                       className='border bg-pad border-padborder  rounded-lg px-2 py-[5px]  cursor-pointer hover:bg-pad2 hover:border-padborde2 transition-colors flex items-center gap-1.5   tracking-[0.1em]'
//                     >
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{
//                           backgroundImage: `url("/images/pad.svg")`
//                         }}
//                       ></span>
//                       <span className='text-[8px] font-[900]  tracking-[0.1em] text-[#FA6938]'>
//                         STOP COPY
//                       </span>
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             )
//           })}
//         </div>
//         {/* ── Deploy new vault ── */}
//         <button
//           onClick={() => setShowModal(true)}
//           className='border border-dashed border-[#162030] rounded-xl py-8 flex flex-col items-center gap-2 cursor-pointer hover:border-[#1e3040] transition-colors w-full bg-transparent  mt-5'
//         >
//           <span
//             className='h-[24px] w-[24px] inline-block bg-center bg-cover'
//             style={{
//               backgroundImage: `url("/images/deploy.svg")`
//             }}
//           ></span>
//           <span className='text-[10px] text-[#46514f] group-hover:text-[#3a4f60] tracking-[0.15em] uppercase transition-colors font-[900]'>
//             DEPLOY NEW STRATEGY VAULT
//           </span>
//         </button>
//       </div>
//     </div>
//   )
// }

// export default MasterMode

// import { useEffect, useState } from 'react'
// import { useGeneralContext } from '../../../../../Context/GeneralContext'
// import { fmt, fmtSol } from '../../../../../utils/currencyHelpers'
// import type { PinnedVault, Strategy } from './portfolio.types'

// interface MasterModeProps {
//   pinnedVaults: PinnedVault[]
//   activeTab: string
//   strategies: Strategy[]
//   removeStrategy: (id: string) => void
//   setShowModal: (show: boolean) => void
// }

// const MasterMode = ({
//   pinnedVaults,
//   strategies,
//   removeStrategy,
//   setShowModal
// }: MasterModeProps) => {
//   const { setDepositOpen, setWithdrawOpen, setOpenStopModal, stopCopyConfirm } =
//     useGeneralContext()
//   const [id, setId] = useState<string>('')

//   useEffect(() => {
//     if (stopCopyConfirm) {
//       removeStrategy(id)
//     }
//   }, [stopCopyConfirm, id, removeStrategy])

//   return (
//     <div className=''>
//       <div className='flex items-center justify-between gap-3 mt-8 mb-3'>
//         <div className='flex items-center gap-3'>
//           <span
//             className='bg-center bg-cover w-[20px] h-[20px] inline-block '
//             style={{ backgroundImage: `url("/images/badgechek.svg")` }}
//           ></span>
//           <span className='text-[14px] text-white font-[900] leading-[20px] tracking-[4.2px] uppercase'>
//             Master Vault
//           </span>
//         </div>
//         <span className='text-[9px] font-[900] text-[#009883] uppercase'>
//           Locked Index
//         </span>
//       </div>

//       {pinnedVaults.map((vault, i) => (
//         <div key={i} className='flex flex-col gap-8 overflow-x-auto'>
//           {/* Connected Copiers */}
//           <div className='bg-[#102221] border-2 border-[#009883] rounded-2xl p-6 '>
//             <div className='flex gap-4 flex-col lg:flex-row'>
//               <div className='flex justify-center items-center'>
//                 <div className=' p-3 bg-[#0a1414] rounded-2xl flex justify-center items-center  w-[60px] h-[60px]'>
//                   <span
//                     className='bg-center bg-cover w-[32px] h-[32px] inline-block '
//                     style={{ backgroundImage: `url("/images/badgechek.svg")` }}
//                   ></span>
//                 </div>
//               </div>

//               <div className='mt-8 lg:mt-auto'>
//                 {/* Top Stats Row */}
//                 <div className='flex justify-between items-center gap-12 lg:gap-8 mb-6 flex-col lg:flex-row'>
//                   {/* Left info */}
//                   <div className='flex items-start justify-center md:justify-start lg:items-center gap-8  w-full lg:w-auto flex-wrap md:flex-nowrap'>
//                     <div className='flex flex-col gap-4 leftinfo'>
//                       <div className='bg-[#0a1414] justify-center rounded-lg flex items-center gap-2 w-[6.5rem] px-2 py-1 '>
//                         <span className='text-[#3c5250] text-[9px] font-[700]'>
//                           {vault.walletSnippet}
//                         </span>
//                         <span
//                           className='h-[10px] w-[10px] bg-center bg-cover'
//                           style={{ backgroundImage: `url("/images/copy.svg")` }}
//                         ></span>
//                       </div>
//                       <div className='flex items-center gap-3'>
//                         <span
//                           className='h-[12px] w-[12px] bg-center bg-cover'
//                           style={{
//                             backgroundImage: `url("/images/totalAum.svg")`
//                           }}
//                         ></span>
//                         <p className='text-[10px] font-[900] text-[#009883] uppercase '>
//                           {vault.connectedCopiers}{' '}
//                           <span>Connected Copiers</span>
//                         </p>
//                       </div>
//                       <div className='flex items-center justify-start gap-3'>
//                         <span
//                           className='h-[12px] w-[12px] bg-center bg-cover'
//                           style={{ backgroundImage: `url("/images/time.svg")` }}
//                         ></span>
//                         <p className='text-[10px] text-[#304947] font-[900]'>
//                           Last execution: {vault.lastExecution}
//                         </p>
//                       </div>
//                     </div>

//                     <div className=' gap-2 leftinfo'>
//                       <p className='text-[10px] text-[#546462] uppercase font-bold'>
//                         Total Balance
//                       </p>
//                       <p className='text-white font-bold text-lg'>
//                         {fmtSol(vault.totalBalanceSol)} SOL
//                       </p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         {fmt(vault.totalBalanceUsd)}
//                       </p>
//                     </div>

//                     <div className=' gap-2 leftinfo'>
//                       <p className='text-[10px] text-[#546462] uppercase font-bold'>
//                         Active Positions
//                       </p>
//                       <p className='text-white text-[16px] font-[900]'>
//                         {vault.activePositions}
//                       </p>
//                       <p className='text-[#546462]  text-[11px] font-[700]'>
//                         Master Executing
//                       </p>
//                     </div>

//                     <div className='gap-2 leftinfo'>
//                       <p className='text-[9px] text-[#546462] uppercase font-[900]'>
//                         Risk Protection
//                       </p>
//                       <p className='text-white font-bold text-sm'>
//                         SL: {vault.stopLoss ?? 'N/A'}
//                       </p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         TP: {vault.takeProfit ?? 'N/A'}
//                       </p>
//                     </div>
//                   </div>

//                   {/* Buttons */}
//                   <div className='flex gap-3'>
//                     <button
//                       onClick={() => setDepositOpen(true)}
//                       className='border border-[#0a4e45] text-[#009883] rounded-lg px-5 py-2 text-[11px] font-bold tracking-[0.1em] hover:bg-[#00ffa3]/10 transition'
//                     >
//                       + DEPOSIT
//                     </button>
//                     <button
//                       onClick={() => setWithdrawOpen(true)}
//                       className='border border-[#0a4e45] text-[#fff] rounded-lg px-5 py-2 text-[11px] font-bold tracking-[0.1em] hover:border-[#2e4050] hover:bg-[#00ffa3]/10 transition'
//                     >
//                       − WITHDRAW
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           </div>

//           {/* Earnings Section */}
//           <div className='flex flex-col md:flex-row justify-between items-center bg-[#102221] border-[1.2px] border-[#18312b] rounded-xl p-5  gap-5 lg:gap-0'>
//             <div className='flex items-center gap-5  w-full lg:w-auto'>
//               <div className='border-[1.5px] bg-earn border-earnparent p-3 rounded-2xl flex justify-center items-center'>
//                 <span
//                   style={{ backgroundImage: `url("/images/dollar.svg")` }}
//                   className='bg-cover bg-center w-[24px]  lg:w-[40px] h-[24px] lg:h-[40px] inline-block'
//                 ></span>
//               </div>
//               <div>
//                 <p className='text-[10px] text-[#FE9A00] tracking-[0.15em] uppercase font-bold'>
//                   Earning Performance Fees
//                 </p>
//                 <p className='text-white text-[14px] md:text-[24px] font-[900]'>
//                   {vault.availableFeesSol} SOL Available
//                 </p>
//                 <div className='flex flex-row items-center gap-2'>
//                   <p className='text-[8px] md:text-[10px] text-[#546462] font-[900]'>
//                     Historical Claimed: {vault.historicalClaimedSol} SOL
//                   </p>
//                   <span className='text-[6px] md:text-[8px] bg-[#2a1140] text-[#c084fc] border border-titer px-2 py-0.5 rounded font-[900] italic'>
//                     {vault.tier}
//                   </span>
//                 </div>
//               </div>
//             </div>

//             <button className='bg-[#FE9A00] shadow-[0_6px_12px_rgba(254,154,0,0.6)] lg:px-8 md:px-5 py-3 px-3 rounded-xl hover:brightness-110 transition flex items-center gap-2 w-full lg:w-auto md:w-[80%]'>
//               <span className='text-black font-[900] tracking-[0.15em]'>
//                 CLAIM EARNING FEES
//               </span>
//               <span
//                 style={{ backgroundImage: `url("/images/claim.svg")` }}
//                 className='bg-cover bg-center w-[20px] h-[20px] inline-block'
//               ></span>
//             </button>
//           </div>
//         </div>
//       ))}

//       <div className='mt-10'>
//         <div className='flex items-center gap-4'>
//           <span
//             className='h-[20px] w-[20px]'
//             style={{ backgroundImage: `url("/images/thunder.svg")` }}
//           ></span>
//           <p className='text-white text-[10px] md:text-[14px] font-[900] uppercase leading-5 tracking-[4.2px]'>
//             Mirroring Vaults
//           </p>
//         </div>
//         <div className='flex flex-col gap-4 mt-5'>
//           {strategies.map(strategy => {
//             const pnlPos = strategy.unrealizedPnlUsd >= 0

//             return (
//               <div
//                 key={strategy.id}
//                 className='bg-[#102221] border border-[#162030] rounded-xl flex items-center justify-between  overflow-hidden hover:border-[#1e3040] transition-colors p-4'
//               >
//                 {/* Card body */}
//                 <div className='flex gap-6 lg:gap-0 items-center justify-between  py-5  w-full flex-col md:flex-row  flex-wrap lg:flex-nowrap'>
//                   {/* ── Left: icon + name + meta ── */}
//                   <div className='flex items-center gap-2 min-w-[230px] md:min-w-[300px]'>
//                     <div className='rounded-lg bg-[#0a1414] p-2 flex justify-center items-center'>
//                       <span
//                         className='h-[32px] w-[32px] inline-block bg-center bg-cover'
//                         style={{
//                           backgroundImage: `url("/images/thunder.svg")`
//                         }}
//                       ></span>
//                     </div>
//                     <div className='flex flex-col gap-4 '>
//                       <p className='text-[14px] md:text-[18px] font-[900] leading-[28px] tracking-[-0.45px] text-white  m-0 whitespace-pre-line'>
//                         {strategy.name}
//                       </p>
//                       <div className='flex items-center gap-1 text-[10px] text-[#2e4050] tracking-[0.1em]'>
//                         <svg
//                           width='11'
//                           height='11'
//                           viewBox='0 0 24 24'
//                           fill='none'
//                           stroke='currentColor'
//                           strokeWidth='2'
//                         >
//                           <circle cx='12' cy='12' r='10' />
//                           <polyline points='12 6 12 12 16 14' />
//                         </svg>
//                         <span>LAST ACTIVITY: {strategy.lastActivityLabel}</span>
//                       </div>
//                     </div>
//                     <div className='flex items-center gap-1.5 text-[#4a6070]'>
//                       <div className=' bg-[#0a1414] border border-[#162030] px-2 py-0.5 rounded flex items-center gap-2 '>
//                         <span className='text-[10px] text-[#7a9ab0] tracking-wide'>
//                           {strategy.walletSnippet}
//                         </span>
//                         <span
//                           className='h-[7px] w-[7px] inline-block bg-center bg-cover'
//                           style={{ backgroundImage: `url("/images/copy.svg")` }}
//                         ></span>
//                       </div>
//                     </div>
//                   </div>

//                   {/* ── Middle: stats ── */}
//                   <div className='flex items-start gap-10 '>
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         BALANCE
//                       </span>
//                       <span className='md:text-[16px] text-[10px] font-[900] text-white tracking-wide'>
//                         {fmtSol(strategy.balanceSol)} SOL
//                       </span>
//                       <span className='text-[11px] text-[#546462] font-[700]'>
//                         {fmt(strategy.balanceUsd)}
//                       </span>
//                     </div>
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         UNREALIZED PNL
//                       </span>
//                       <span
//                         className={`md:text-[16px] text-[10px] font-[900] tracking-wide ${
//                           pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
//                         }`}
//                       >
//                         {pnlPos ? '+' : ''}
//                         {fmt(strategy.unrealizedPnlUsd)}
//                       </span>
//                       <span
//                         className={`text-[11px] font-[700] ${
//                           pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
//                         }`}
//                       >
//                         {pnlPos ? '+' : ''}
//                         {strategy.unrealizedPnlPct}% Total
//                       </span>
//                     </div>
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         RISK RULES
//                       </span>
//                       <span className='text-[16px] font-[900] text-white tracking-wide'>
//                         TP: {strategy.riskRules.tp}%
//                       </span>
//                       <span className='text-[11px] text-[#546462]  font-[700]'>
//                         SL: {strategy.riskRules.sl}%
//                       </span>
//                     </div>
//                   </div>

//                   {/* ── Right: action buttons ── */}
//                   <div className='flex items-center gap-2 '>
//                     <button className='border border-[#1f4d47]  rounded-lg px-2 py-[5px] cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{ backgroundImage: `url("/images/plus.svg")` }}
//                       ></span>
//                       <span
//                         onClick={() => setDepositOpen(true)}
//                         className='text-[8px] font-[900] tracking-[0.1em] text-[#009883]'
//                       >
//                         DEPOSIT
//                       </span>
//                     </button>
//                     <button className='border border-[#1f4d47]  rounded-lg px-2 py-[5px] cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{ backgroundImage: `url("/images/minus.svg")` }}
//                       ></span>
//                       <span
//                         onClick={() => setWithdrawOpen(true)}
//                         className='text-[8px] font-[900]tracking-[0.1em] text-[#009883]'
//                       >
//                         WITHDRAW
//                       </span>
//                     </button>
//                     <button
//                       onClick={() => {
//                         setId(strategy.id)
//                         setOpenStopModal(true)
//                       }}
//                       className='border bg-pad border-padborder  rounded-lg px-2 py-[5px]  cursor-pointer hover:bg-pad2 hover:border-padborde2 transition-colors flex items-center gap-1.5 tracking-[0.1em]'
//                     >
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{ backgroundImage: `url("/images/pad.svg")` }}
//                       ></span>
//                       <span className='text-[8px] font-[900] tracking-[0.1em] text-[#FA6938]'>
//                         STOP COPY
//                       </span>
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             )
//           })}
//         </div>

//         {/* ── Deploy new vault ── */}
//         <button
//           onClick={() => setShowModal(true)}
//           className='border border-dashed border-[#162030] rounded-xl py-8 flex flex-col items-center gap-2 cursor-pointer hover:border-[#1e3040] transition-colors w-full bg-transparent  mt-5'
//         >
//           <span
//             className='h-[24px] w-[24px] inline-block bg-center bg-cover'
//             style={{ backgroundImage: `url("/images/deploy.svg")` }}
//           ></span>
//           <span className='text-[10px] text-[#46514f] group-hover:text-[#3a4f60] tracking-[0.15em] uppercase transition-colors font-[900]'>
//             DEPLOY NEW STRATEGY VAULT
//           </span>
//         </button>
//       </div>
//     </div>
//   )
// }

// export default MasterMode

// import { useEffect, useState } from 'react'
// import { useGeneralContext } from '../../../../../Context/GeneralContext'
// import { fmt, fmtSol } from '../../../../../utils/currencyHelpers'
// import type { Strategy } from './portfolio.types'
// import type { GetMasterVaultResponse } from '../../../../../shared/Modals/MasterVaultModal/masterValt'

// interface MasterModeProps {
//   masterVault: GetMasterVaultResponse['data'] | null
//   activeTab: string
//   strategies: Strategy[]
//   removeStrategy: (id: string) => void
//   setShowModal: (show: boolean) => void
// }

// const MasterMode = ({
//   masterVault,
//   strategies,
//   removeStrategy,
//   setShowModal
// }: MasterModeProps) => {
//   const { setDepositOpen, setWithdrawOpen, setOpenStopModal, stopCopyConfirm } =
//     useGeneralContext()
//   const [id, setId] = useState<string>('')

//   useEffect(() => {
//     if (stopCopyConfirm) {
//       removeStrategy(id)
//     }
//   }, [stopCopyConfirm, id, removeStrategy])

//   return (
//     <div className=''>
//       <div className='flex items-center justify-between gap-3 mt-8 mb-3'>
//         <div className='flex items-center gap-3'>
//           <span
//             className='bg-center bg-cover w-[20px] h-[20px] inline-block '
//             style={{ backgroundImage: `url("/images/badgechek.svg")` }}
//           ></span>
//           <span className='text-[14px] text-white font-[900] leading-[20px] tracking-[4.2px] uppercase'>
//             Master Vault
//           </span>
//         </div>
//         <span className='text-[9px] font-[900] text-[#009883] uppercase'>
//           Locked Index
//         </span>
//       </div>

//       {masterVault && (
//         <div className='flex flex-col gap-8 overflow-x-auto'>
//           {/* Connected Copiers */}
//           <div className='bg-[#102221] border-2 border-[#009883] rounded-2xl p-6'>
//             <div className='flex gap-4 flex-col lg:flex-row'>
//               <div className='flex justify-center items-center'>
//                 <div className='p-3 bg-[#0a1414] rounded-2xl flex justify-center items-center w-[60px] h-[60px]'>
//                   <span
//                     className='bg-center bg-cover w-[32px] h-[32px] inline-block'
//                     style={{ backgroundImage: `url("/images/badgechek.svg")` }}
//                   ></span>
//                 </div>
//               </div>

//               <div className='mt-8 lg:mt-auto'>
//                 <div className='flex justify-between items-center gap-12 lg:gap-8 mb-6 flex-col lg:flex-row'>
//                   <div className='flex items-start justify-center md:justify-start lg:items-center gap-8 w-full lg:w-auto flex-wrap md:flex-nowrap'>
//                     <div className='flex flex-col gap-4 leftinfo'>
//                       <div className='bg-[#0a1414] justify-center rounded-lg flex items-center gap-2 w-[6.5rem] px-2 py-1'>
//                         <span className='text-[#3c5250] text-[9px] font-[700]'>
//                           {`${masterVault.vaultPda.slice(
//                             0,
//                             4
//                           )}...${masterVault.vaultPda.slice(-4)}`}
//                         </span>
//                         <span
//                           className='h-[10px] w-[10px] bg-center bg-cover'
//                           style={{ backgroundImage: `url("/images/copy.svg")` }}
//                         ></span>
//                       </div>
//                       <div className='flex items-center gap-3'>
//                         <span
//                           className='h-[12px] w-[12px] bg-center bg-cover'
//                           style={{
//                             backgroundImage: `url("/images/totalAum.svg")`
//                           }}
//                         ></span>
//                         <p className='text-[10px] font-[900] text-[#009883] uppercase'>
//                           0 <span>Connected Copiers</span>
//                         </p>
//                       </div>
//                       <div className='flex items-center justify-start gap-3'>
//                         <span
//                           className='h-[12px] w-[12px] bg-center bg-cover'
//                           style={{ backgroundImage: `url("/images/time.svg")` }}
//                         ></span>
//                         <p className='text-[10px] text-[#304947] font-[900]'>
//                           Last execution: {masterVault.updatedAt}
//                         </p>
//                       </div>
//                     </div>

//                     <div className='gap-2 leftinfo'>
//                       <p className='text-[10px] text-[#546462] uppercase font-bold'>
//                         Total Balance
//                       </p>
//                       <p className='text-white font-bold text-lg'>
//                         {fmtSol(Number(masterVault.totalDeposits) / 1e9)} SOL
//                       </p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         {fmt(0)}
//                       </p>
//                     </div>

//                     <div className='gap-2 leftinfo'>
//                       <p className='text-[10px] text-[#546462] uppercase font-bold'>
//                         Active Positions
//                       </p>
//                       <p className='text-white text-[16px] font-[900]'>
//                         {masterVault.totalTrades}
//                       </p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         Master Executing
//                       </p>
//                     </div>

//                     <div className='gap-2 leftinfo'>
//                       <p className='text-[9px] text-[#546462] uppercase font-[900]'>
//                         Risk Protection
//                       </p>
//                       <p className='text-white font-bold text-sm'>SL: N/A</p>
//                       <p className='text-[#546462] text-[11px] font-[700]'>
//                         TP: N/A
//                       </p>
//                     </div>
//                   </div>

//                   <div className='flex gap-3'>
//                     <button
//                       onClick={() => setDepositOpen(true)}
//                       className='border border-[#0a4e45] text-[#009883] rounded-lg px-5 py-2 text-[11px] font-bold tracking-[0.1em] hover:bg-[#00ffa3]/10 transition'
//                     >
//                       + DEPOSIT
//                     </button>
//                     <button
//                       onClick={() => setWithdrawOpen(true)}
//                       className='border border-[#0a4e45] text-[#fff] rounded-lg px-5 py-2 text-[11px] font-bold tracking-[0.1em] hover:border-[#2e4050] hover:bg-[#00ffa3]/10 transition'
//                     >
//                       − WITHDRAW
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             </div>
//           </div>

//           {/* Earnings Section */}
//           <div className='flex flex-col md:flex-row justify-between items-center bg-[#102221] border-[1.2px] border-[#18312b] rounded-xl p-5 gap-5 lg:gap-0'>
//             <div className='flex items-center gap-5 w-full lg:w-auto'>
//               <div className='border-[1.5px] bg-earn border-earnparent p-3 rounded-2xl flex justify-center items-center'>
//                 <span
//                   style={{ backgroundImage: `url("/images/dollar.svg")` }}
//                   className='bg-cover bg-center w-[24px] lg:w-[40px] h-[24px] lg:h-[40px] inline-block'
//                 ></span>
//               </div>
//               <div>
//                 <p className='text-[10px] text-[#FE9A00] tracking-[0.15em] uppercase font-bold'>
//                   Earning Performance Fees
//                 </p>
//                 <p className='text-white text-[14px] md:text-[24px] font-[900]'>
//                   {fmtSol(Number(masterVault.totalFeesEarned) / 1e9)} SOL
//                   Available
//                 </p>
//                 <div className='flex flex-row items-center gap-2'>
//                   <p className='text-[8px] md:text-[10px] text-[#546462] font-[900]'>
//                     Historical Claimed: 0 SOL
//                   </p>
//                   <span className='text-[6px] md:text-[8px] bg-[#2a1140] text-[#c084fc] border border-titer px-2 py-0.5 rounded font-[900] italic'>
//                     TIER {masterVault.currentTier}
//                   </span>
//                 </div>
//               </div>
//             </div>

//             <button className='bg-[#FE9A00] shadow-[0_6px_12px_rgba(254,154,0,0.6)] lg:px-8 md:px-5 py-3 px-3 rounded-xl hover:brightness-110 transition flex items-center gap-2 w-full lg:w-auto md:w-[80%]'>
//               <span className='text-black font-[900] tracking-[0.15em]'>
//                 CLAIM EARNING FEES
//               </span>
//               <span
//                 style={{ backgroundImage: `url("/images/claim.svg")` }}
//                 className='bg-cover bg-center w-[20px] h-[20px] inline-block'
//               ></span>
//             </button>
//           </div>
//         </div>
//       )}

//       <div className='mt-10'>
//         <div className='flex items-center gap-4'>
//           <span
//             className='h-[20px] w-[20px]'
//             style={{ backgroundImage: `url("/images/thunder.svg")` }}
//           ></span>
//           <p className='text-white text-[10px] md:text-[14px] font-[900] uppercase leading-5 tracking-[4.2px]'>
//             Mirroring Vaults
//           </p>
//         </div>
//         <div className='flex flex-col gap-4 mt-5'>
//           {strategies.map(strategy => {
//             const pnlPos = strategy.unrealizedPnlUsd >= 0

//             return (
//               <div
//                 key={strategy.id}
//                 className='bg-[#102221] border border-[#162030] rounded-xl flex items-center justify-between overflow-hidden hover:border-[#1e3040] transition-colors p-4'
//               >
//                 <div className='flex gap-6 lg:gap-0 items-center justify-between py-5 w-full flex-col md:flex-row flex-wrap lg:flex-nowrap'>
//                   <div className='flex items-center gap-2 min-w-[230px] md:min-w-[300px]'>
//                     <div className='rounded-lg bg-[#0a1414] p-2 flex justify-center items-center'>
//                       <span
//                         className='h-[32px] w-[32px] inline-block bg-center bg-cover'
//                         style={{
//                           backgroundImage: `url("/images/thunder.svg")`
//                         }}
//                       ></span>
//                     </div>
//                     <div className='flex flex-col gap-4'>
//                       <p className='text-[14px] md:text-[18px] font-[900] leading-[28px] tracking-[-0.45px] text-white m-0 whitespace-pre-line'>
//                         {strategy.name}
//                       </p>
//                       <div className='flex items-center gap-1 text-[10px] text-[#2e4050] tracking-[0.1em]'>
//                         <svg
//                           width='11'
//                           height='11'
//                           viewBox='0 0 24 24'
//                           fill='none'
//                           stroke='currentColor'
//                           strokeWidth='2'
//                         >
//                           <circle cx='12' cy='12' r='10' />
//                           <polyline points='12 6 12 12 16 14' />
//                         </svg>
//                         <span>LAST ACTIVITY: {strategy.lastActivityLabel}</span>
//                       </div>
//                     </div>
//                     <div className='flex items-center gap-1.5 text-[#4a6070]'>
//                       <div className='bg-[#0a1414] border border-[#162030] px-2 py-0.5 rounded flex items-center gap-2'>
//                         <span className='text-[10px] text-[#7a9ab0] tracking-wide'>
//                           {strategy.walletSnippet}
//                         </span>
//                         <span
//                           className='h-[7px] w-[7px] inline-block bg-center bg-cover'
//                           style={{ backgroundImage: `url("/images/copy.svg")` }}
//                         ></span>
//                       </div>
//                     </div>
//                   </div>

//                   <div className='flex items-start gap-10'>
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         BALANCE
//                       </span>
//                       <span className='md:text-[16px] text-[10px] font-[900] text-white tracking-wide'>
//                         {fmtSol(strategy.balanceSol)} SOL
//                       </span>
//                       <span className='text-[11px] text-[#546462] font-[700]'>
//                         {fmt(strategy.balanceUsd)}
//                       </span>
//                     </div>
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         UNREALIZED PNL
//                       </span>
//                       <span
//                         className={`md:text-[16px] text-[10px] font-[900] tracking-wide ${
//                           pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
//                         }`}
//                       >
//                         {pnlPos ? '+' : ''}
//                         {fmt(strategy.unrealizedPnlUsd)}
//                       </span>
//                       <span
//                         className={`text-[11px] font-[700] ${
//                           pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
//                         }`}
//                       >
//                         {pnlPos ? '+' : ''}
//                         {strategy.unrealizedPnlPct}% Total
//                       </span>
//                     </div>
//                     <div className='flex flex-col gap-0.5'>
//                       <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
//                         RISK RULES
//                       </span>
//                       <span className='text-[16px] font-[900] text-white tracking-wide'>
//                         TP: {strategy.riskRules.tp}%
//                       </span>
//                       <span className='text-[11px] text-[#546462] font-[700]'>
//                         SL: {strategy.riskRules.sl}%
//                       </span>
//                     </div>
//                   </div>

//                   <div className='flex items-center gap-2'>
//                     <button className='border border-[#1f4d47] rounded-lg px-2 py-[5px] cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{ backgroundImage: `url("/images/plus.svg")` }}
//                       ></span>
//                       <span
//                         onClick={() => setDepositOpen(true)}
//                         className='text-[8px] font-[900] tracking-[0.1em] text-[#009883]'
//                       >
//                         DEPOSIT
//                       </span>
//                     </button>
//                     <button className='border border-[#1f4d47] rounded-lg px-2 py-[5px] cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{ backgroundImage: `url("/images/minus.svg")` }}
//                       ></span>
//                       <span
//                         onClick={() => setWithdrawOpen(true)}
//                         className='text-[8px] font-[900] tracking-[0.1em] text-[#009883]'
//                       >
//                         WITHDRAW
//                       </span>
//                     </button>
//                     <button
//                       onClick={() => {
//                         setId(strategy.id)
//                         setOpenStopModal(true)
//                       }}
//                       className='border bg-pad border-padborder rounded-lg px-2 py-[5px] cursor-pointer hover:bg-pad2 hover:border-padborde2 transition-colors flex items-center gap-1.5 tracking-[0.1em]'
//                     >
//                       <span
//                         className='h-[10px] w-[10px] inline-block bg-center bg-cover'
//                         style={{ backgroundImage: `url("/images/pad.svg")` }}
//                       ></span>
//                       <span className='text-[8px] font-[900] tracking-[0.1em] text-[#FA6938]'>
//                         STOP COPY
//                       </span>
//                     </button>
//                   </div>
//                 </div>
//               </div>
//             )
//           })}
//         </div>

//         <button
//           onClick={() => setShowModal(true)}
//           className='border border-dashed border-[#162030] rounded-xl py-8 flex flex-col items-center gap-2 cursor-pointer hover:border-[#1e3040] transition-colors w-full bg-transparent mt-5'
//         >
//           <span
//             className='h-[24px] w-[24px] inline-block bg-center bg-cover'
//             style={{ backgroundImage: `url("/images/deploy.svg")` }}
//           ></span>
//           <span className='text-[10px] text-[#46514f] group-hover:text-[#3a4f60] tracking-[0.15em] uppercase transition-colors font-[900]'>
//             DEPLOY NEW STRATEGY VAULT
//           </span>
//         </button>
//       </div>
//     </div>
//   )
// }

// export default MasterMode

import { useEffect, useState } from 'react'
import { useGeneralContext } from '../../../../../Context/GeneralContext'
import { fmt, fmtSol } from '../../../../../utils/currencyHelpers'
import type { Strategy } from './portfolio.types'
import type { GetMasterVaultResponse } from '../../../../../shared/Modals/MasterVaultModal/masterValt'
import { DepositModal } from '../../../../../shared/Modals/DepositModal/DepositModal'
import { Skeleton } from '../../../../../shared/components/Skeleton'
import { WithdrawModal } from '../../../../../shared/Modals/WithdrawModal/WithdrawModal'

import { Connection, PublicKey, LAMPORTS_PER_SOL } from '@solana/web3.js'

// ─── Helpers ──────────────────────────────────────────────────────────────────

const CONNECTION = new Connection('https://api.devnet.solana.com')

/** Convert basis points to a percentage string. e.g. 2000 → "20.00%" */
const bpsToPercent = (bps: number) => (bps / 100).toFixed(2)

/** Convert lamport string → SOL number */
const lamportsToSol = (lamports: string) => Number(lamports) / 1e9

/** Format an ISO date string to something readable. e.g. "2026-03-29T18:05:44.363Z" → "Mar 29, 2026" */
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })

// ─── Props ────────────────────────────────────────────────────────────────────

interface MasterModeProps {
  masterVault: GetMasterVaultResponse['data'] | null
  activeTab: string
  strategies: Strategy[]
  removeStrategy: (id: string) => void
  setShowModal: (show: boolean) => void
  isLoading?: boolean
}

// ─── Component ────────────────────────────────────────────────────────────────

const MasterMode = ({
  masterVault,
  strategies,
  removeStrategy,
  setShowModal,
  isLoading
}: MasterModeProps) => {
  const {
    setDepositOpen,
    setWithdrawOpen,
    setOpenStopModal,
    stopCopyConfirm,
    depositOpen,
    withdrawOpen
  } = useGeneralContext()
  const [id, setId] = useState<string>('')
  const [vaultBalance, setVaultBalance] = useState<number | null>(null)

  useEffect(() => {
    if (!masterVault?.vaultPda) return

    const fetchVaultBalance = async () => {
      try {
        const pda = new PublicKey(masterVault.vaultPda)
        const lamports = await CONNECTION.getBalance(pda)
        setVaultBalance(lamports / LAMPORTS_PER_SOL)
      } catch (err) {
        console.error('Master vault balance fetch error:', err)
        setVaultBalance(null)
      }
    }

    fetchVaultBalance()
  }, [masterVault?.vaultPda, isLoading])

  useEffect(() => {
    if (stopCopyConfirm) {
      removeStrategy(id)
    }
  }, [stopCopyConfirm, id, removeStrategy])
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    await navigator.clipboard.writeText(masterVault!.vaultPda)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className=''>
      {/* ── Section Header ── */}
      <div className='flex items-center justify-between gap-3 mt-8 mb-3'>
        <div className='flex items-center gap-3'>
          <span
            className='bg-center bg-cover w-[20px] h-[20px] inline-block'
            style={{ backgroundImage: `url("/images/badgechek.svg")` }}
          ></span>
          <span className='text-[14px] text-white font-[900] leading-[20px] tracking-[4.2px] uppercase'>
            Master Vault
          </span>
        </div>
        <span className='text-[9px] font-[900] text-[#009883] uppercase'>
          Locked Index
        </span>
      </div>

      {/* ── Master Vault Card ── */}
      {masterVault ? (
        <div className='flex flex-col gap-8 overflow-x-auto'>
          {/* ── Connected Copiers Card ── */}
          <div className='bg-[#102221] border-2 border-[#009883] rounded-2xl p-6'>
            <div className='flex gap-4 flex-col lg:flex-row'>
              {/* Badge Icon */}
              <div className='flex justify-center items-center'>
                <div className='p-3 bg-[#0a1414] rounded-2xl flex justify-center items-center w-[60px] h-[60px]'>
                  <span
                    className='bg-center bg-cover w-[32px] h-[32px] inline-block'
                    style={{ backgroundImage: `url("/images/badgechek.svg")` }}
                  ></span>
                </div>
              </div>

              <div className='mt-8 lg:mt-auto w-full'>
                <div className='flex justify-between items-center gap-12 lg:gap-8 mb-6 flex-col lg:flex-row'>
                  <div className='flex items-start justify-center md:justify-start lg:items-center gap-8 w-full lg:w-auto flex-wrap md:flex-nowrap'>
                    {/* Wallet + Status + Last Updated */}
                    <div className='flex flex-col gap-4 leftinfo'>
                      {/* vaultPda — first 4 … last 4 */}
                      <div
                        onClick={handleCopy}
                        className='bg-[#0a1414] justify-center rounded-lg flex items-center gap-2 w-[6.5rem] px-2 py-1 cursor-pointer hover:bg-[#0f1f1f] transition-colors'
                      >
                        <span className='text-[#3c5250] text-[9px] font-[700]'>
                          {copied
                            ? 'Copied!'
                            : `${masterVault.vaultPda.slice(
                                0,
                                4
                              )}...${masterVault.vaultPda.slice(-4)}`}
                        </span>
                        <span
                          className='h-[10px] w-[10px] bg-center bg-cover'
                          style={{ backgroundImage: `url("/images/copy.svg")` }}
                        ></span>
                      </div>
                      {/* Paused / Active status */}
                      <div className='flex items-center gap-3'>
                        <span
                          className='h-[12px] w-[12px] bg-center bg-cover'
                          style={{
                            backgroundImage: `url("/images/totalAum.svg")`
                          }}
                        ></span>
                        <p
                          className={`text-[10px] font-[900] uppercase ${
                            masterVault.isPaused
                              ? 'text-[#FA6938]'
                              : 'text-[#009883]'
                          }`}
                        >
                          {masterVault.isPaused ? 'PAUSED' : 'ACTIVE'}
                        </p>
                      </div>
                      {/* Last updated — from updatedAt */}
                      <div className='flex items-center justify-start gap-3'>
                        <span
                          className='h-[12px] w-[12px] bg-center bg-cover'
                          style={{ backgroundImage: `url("/images/time.svg")` }}
                        ></span>
                        <p className='text-[10px] text-[#304947] font-[900]'>
                          Updated: {fmtDate(masterVault.updatedAt)}
                        </p>
                      </div>
                    </div>

                    {/* Vault Balance (Live) + Total Deposits (Cumulative) */}
                    <div className='gap-2 leftinfo'>
                      <p className='text-[10px] text-[#546462] uppercase font-bold'>
                        Vault Balance
                      </p>
                      {isLoading || vaultBalance === null ? (
                        <Skeleton className='h-6 w-24 mt-1' />
                      ) : (
                        <>
                          <p className='text-white font-bold text-[10px] md:text-[12px]'>
                            {fmtSol(vaultBalance)} SOL
                          </p>
                          <p className='text-[#546462] text-[10px] md:text-[12px] font-[700] uppercase'>
                            Deposits: {fmtSol(lamportsToSol(masterVault.totalDeposits))}
                            SOL
                          </p>
                        </>
                      )}
                    </div>

                    {/* Total Trades */}
                    <div className='gap-2 leftinfo'>
                      <p className='text-[10px] text-[#546462] uppercase font-bold'>
                        Total Trades
                      </p>
                      {isLoading ? (
                        <Skeleton className='h-6 w-12 mt-1' />
                      ) : (
                        <>
                          <p className='text-white text-[10px] md:text-[12px] font-[900]'>
                            {masterVault.totalTrades}
                          </p>
                          <p className='text-[#546462] text-[11px] font-[700]'>
                            {masterVault.daysActive} Days Active
                          </p>
                        </>
                      )}
                    </div>

                    {/* Fee Structure — successFeeBps + volumeFeeBps */}
                    <div className='gap-2 leftinfo'>
                      <p className='text-[9px] text-[#546462] uppercase font-[900]'>
                        Fee Structure
                      </p>
                      <p className='text-white font-bold text-[10px]'>
                        Perf: {bpsToPercent(masterVault.successFeeBps)}%
                      </p>
                      <p className='text-[#546462] text-[10px] font-[700]'>
                        Vol: {bpsToPercent(masterVault.volumeFeeBps)}%
                      </p>
                    </div>

                    {/* Performance — winRate + maxDrawdown */}
                    <div className='gap-2 leftinfo'>
                      <p className='text-[9px] text-[#546462] uppercase font-[900]'>
                        Performance
                      </p>
                      <p className='text-[#009883] font-bold text-[10px] '>
                        Win: {bpsToPercent(masterVault.winRateBps)}%
                      </p>
                      <p className='text-[#FA6938] text-[11px] font-[700]'>
                        DD: {bpsToPercent(masterVault.maxDrawdownBps)}%
                      </p>
                    </div>
                  </div>

                  {/* Deposit / Withdraw */}
                  <div className='flex gap-3'>
                    <button
                      onClick={() => setDepositOpen(true)}
                      className='border border-[#0a4e45] text-[#009883] rounded-lg px-3 py-2 text-[10px] font-bold tracking-[0.1em] hover:bg-[#00ffa3]/10 transition flex items-center gap-2'
                    >
                      + DEPOSIT
                    </button>
                    <button
                      onClick={() => setWithdrawOpen(true)}
                      className='border border-[#0a4e45] text-[#fff] rounded-lg  px-3 py-2 text-[10px] flex items-center gap-2 font-bold tracking-[0.1em] hover:border-[#2e4050] hover:bg-[#00ffa3]/10 transition'
                    >
                      − WITHDRAW
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ── Stats Row (Volume, Profit, Tier) ── */}
          <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
            <div className='bg-[#102221] border border-[#18312b] rounded-xl p-4'>
              <p className='text-[9px] text-[#546462] uppercase font-[900] tracking-[0.15em] mb-1'>
                Total Volume
              </p>
              <p className='text-white font-[900] text-[12px]'>
                {fmtSol(lamportsToSol(masterVault.totalVolume))} SOL
              </p>
            </div>
            <div className='bg-[#102221] border border-[#18312b] rounded-xl p-4'>
              <p className='text-[9px] text-[#546462] uppercase font-[900] tracking-[0.15em] mb-1'>
                Realized Profit
              </p>
              <p className='text-[#009883] font-[900] text-[12px]'>
                {fmtSol(lamportsToSol(masterVault.totalRealizedProfit))} SOL
              </p>
            </div>
            <div className='bg-[#102221] border border-[#18312b] rounded-xl p-4'>
              <p className='text-[9px] text-[#546462] uppercase font-[900] tracking-[0.15em] mb-1'>
                AUM (Rolling)
              </p>
              <p className='text-white font-[900] text-[12px]'>
                ${Number(masterVault.rollingAumUsd).toFixed(2)}
              </p>
            </div>
            <div className='bg-[#102221] border border-[#18312b] rounded-xl p-4'>
              <p className='text-[9px] text-[#546462] uppercase font-[900] tracking-[0.15em] mb-1'>
                Copier Retention
              </p>
              <p className='text-white font-[900] text-[12px]'>
                {bpsToPercent(masterVault.copierRetentionBps)}%
              </p>
            </div>
          </div>

          {/* ── Earnings Section ── */}
          <div className='flex flex-col md:flex-row justify-between items-center bg-[#102221] border-[1.2px] border-[#18312b] rounded-xl p-5 gap-5 lg:gap-0'>
            <div className='flex items-center gap-5 w-full lg:w-auto'>
              <div className='border-[1.5px] bg-earn border-earnparent p-3 rounded-2xl flex justify-center items-center'>
                <span
                  style={{ backgroundImage: `url("/images/dollar.svg")` }}
                  className='bg-cover bg-center w-[24px] lg:w-[40px] h-[24px] lg:h-[40px] inline-block'
                ></span>
              </div>
              <div>
                <p className='text-[10px] text-[#FE9A00] tracking-[0.15em] uppercase font-bold'>
                  Earning Performance Fees
                </p>
                {/* totalFeesEarned lamports → SOL */}
                <p className='text-white text-[14px] md:text-[24px] font-[900]'>
                  {fmtSol(lamportsToSol(masterVault.totalFeesEarned))} SOL
                  Available
                </p>
                <div className='flex flex-row items-center gap-2'>
                  <p className='text-[8px] md:text-[10px] text-[#546462] font-[900]'>
                    Since: {fmtDate(masterVault.createdAt)}
                  </p>
                  {/* currentTier from API */}
                  <span className='text-[6px] md:text-[8px] bg-[#2a1140] text-[#c084fc] border border-titer px-2 py-0.5 rounded font-[900] italic'>
                    TIER {masterVault.currentTier}
                  </span>
                </div>
              </div>
            </div>

            <button className='bg-[#FE9A00] shadow-[0_6px_12px_rgba(254,154,0,0.6)] lg:px-8 md:px-5 py-3 px-3 rounded-xl hover:brightness-110 transition flex items-center gap-2 w-full lg:w-auto md:w-[80%]'>
              <span className='text-black font-[900] tracking-[0.15em]'>
                CLAIM EARNING FEES
              </span>
              <span
                style={{ backgroundImage: `url("/images/claim.svg")` }}
                className='bg-cover bg-center w-[20px] h-[20px] inline-block'
              ></span>
            </button>
          </div>
        </div>
      ) : isLoading ? (
        <div className='flex flex-col gap-8'>
          {/* Main Card Skeleton */}
          <div className='bg-[#102221] border-2 border-[#18312b] rounded-2xl p-6'>
            <div className='flex gap-4 flex-col lg:flex-row'>
              <Skeleton className='w-[60px] h-[60px] rounded-2xl shrink-0' />
              <div className='flex-1 flex flex-col gap-6'>
                <div className='flex justify-between items-center flex-wrap gap-6'>
                  <div className='flex gap-8 flex-wrap'>
                    <div className='flex flex-col gap-3'>
                      <Skeleton className='h-4 w-24' />
                      <Skeleton className='h-3 w-16' />
                      <Skeleton className='h-3 w-32' />
                    </div>
                    <div className='flex flex-col gap-3'>
                      <Skeleton className='h-4 w-20' />
                      <Skeleton className='h-6 w-28' />
                      <Skeleton className='h-3 w-20' />
                    </div>
                    <div className='flex flex-col gap-3'>
                      <Skeleton className='h-4 w-20' />
                      <Skeleton className='h-6 w-12' />
                      <Skeleton className='h-3 w-24' />
                    </div>
                    <div className='flex flex-col gap-3'>
                      <Skeleton className='h-4 w-20' />
                      <Skeleton className='h-4 w-16' />
                      <Skeleton className='h-4 w-16' />
                    </div>
                  </div>
                  <div className='flex gap-3'>
                    <Skeleton className='h-10 w-28 rounded-lg' />
                    <Skeleton className='h-10 w-28 rounded-lg' />
                  </div>
                </div>
              </div>
            </div>
          </div>
          {/* Stats Grid Skeleton */}
          <div className='grid grid-cols-2 md:grid-cols-4 gap-4'>
            {[1, 2, 3, 4].map(i => (
              <div
                key={i}
                className='bg-[#102221] border border-[#18312b] rounded-xl p-4'
              >
                <Skeleton className='h-3 w-20 mb-2' />
                <Skeleton className='h-6 w-24' />
              </div>
            ))}
          </div>
          {/* Earnings Skeleton */}
          <div className='bg-[#102221] border border-[#18312b] rounded-xl p-5 flex flex-col md:flex-row justify-between items-center gap-5'>
            <div className='flex items-center gap-5 w-full'>
              <Skeleton className='w-12 h-12 lg:w-16 lg:h-16 rounded-2xl shrink-0' />
              <div className='flex flex-col gap-2'>
                <Skeleton className='h-3 w-32' />
                <Skeleton className='h-8 w-48' />
                <Skeleton className='h-3 w-40' />
              </div>
            </div>
            <Skeleton className='h-12 w-full lg:w-48 rounded-xl shrink-0' />
          </div>
        </div>
      ) : (
        /* ── Empty state ── */
        <div className='bg-[#102221] border border-dashed border-[#1a3a30] rounded-2xl p-10 flex flex-col items-center justify-center gap-3 text-center'>
          <span
            className='h-[32px] w-[32px] bg-center bg-cover'
            style={{ backgroundImage: `url("/images/badgechek.svg")` }}
          ></span>
          <p className='text-[12px] font-[900] text-[#304947] tracking-[0.15em] uppercase'>
            No Master Vault Found
          </p>
          <p className='text-[10px] text-[#2a3a38] font-[700]'>
            Create a master vault to start earning performance fees.
          </p>
        </div>
      )}

      {/* ── Mirroring Vaults ── */}
      <div className='mt-10'>
        <div className='flex items-center gap-4'>
          <span
            className='h-[20px] w-[20px] bg-center bg-cover'
            style={{ backgroundImage: `url("/images/thunder.svg")` }}
          ></span>
          <p className='text-white text-[10px] md:text-[14px] font-[900] uppercase leading-5 tracking-[4.2px]'>
            Mirroring Vaults
          </p>
        </div>

        <div className='flex flex-col gap-4 mt-5'>
          {strategies.map(strategy => {
            const pnlPos = strategy.unrealizedPnlUsd >= 0

            return (
              <div
                key={strategy.id}
                className='bg-[#102221] border border-[#162030] rounded-xl flex items-center justify-between overflow-hidden hover:border-[#1e3040] transition-colors p-4'
              >
                <div className='flex gap-6 lg:gap-0 items-center justify-between py-5 w-full flex-col md:flex-row flex-wrap lg:flex-nowrap'>
                  {/* Left: icon + name + wallet */}
                  <div className='flex items-center gap-2 min-w-[230px] md:min-w-[300px]'>
                    <div className='rounded-lg bg-[#0a1414] p-2 flex justify-center items-center'>
                      <span
                        className='h-[32px] w-[32px] inline-block bg-center bg-cover'
                        style={{
                          backgroundImage: `url("/images/thunder.svg")`
                        }}
                      ></span>
                    </div>
                    <div className='flex flex-col gap-4'>
                      <p className='text-[14px] md:text-[18px] font-[900] leading-[28px] tracking-[-0.45px] text-white m-0 whitespace-pre-line'>
                        {strategy.name}
                      </p>
                      <div className='flex items-center gap-1 text-[10px] text-[#2e4050] tracking-[0.1em]'>
                        <svg
                          width='11'
                          height='11'
                          viewBox='0 0 24 24'
                          fill='none'
                          stroke='currentColor'
                          strokeWidth='2'
                        >
                          <circle cx='12' cy='12' r='10' />
                          <polyline points='12 6 12 12 16 14' />
                        </svg>
                        <span>LAST ACTIVITY: {strategy.lastActivityLabel}</span>
                      </div>
                    </div>
                    <div className='flex items-center gap-1.5 text-[#4a6070]'>
                      <div className='bg-[#0a1414] border border-[#162030] px-2 py-0.5 rounded flex items-center gap-2'>
                        <span className='text-[10px] text-[#7a9ab0] tracking-wide'>
                          {strategy.walletSnippet}
                        </span>
                        <span
                          className='h-[7px] w-[7px] inline-block bg-center bg-cover'
                          style={{ backgroundImage: `url("/images/copy.svg")` }}
                        ></span>
                      </div>
                    </div>
                  </div>

                  {/* Middle: Balance, PnL, Risk Rules */}
                  <div className='flex items-start gap-10'>
                    <div className='flex flex-col gap-0.5'>
                      <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
                        BALANCE
                      </span>
                      <span className='md:text-[16px] text-[10px] font-[900] text-white tracking-wide'>
                        {fmtSol(strategy.balanceSol)} SOL
                      </span>
                      <span className='text-[11px] text-[#546462] font-[700]'>
                        {fmt(strategy.balanceUsd)}
                      </span>
                    </div>
                    <div className='flex flex-col gap-0.5'>
                      <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
                        UNREALIZED PNL
                      </span>
                      <span
                        className={`md:text-[16px] text-[10px] font-[900] tracking-wide ${
                          pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
                        }`}
                      >
                        {pnlPos ? '+' : ''}
                        {fmt(strategy.unrealizedPnlUsd)}
                      </span>
                      <span
                        className={`text-[11px] font-[700] ${
                          pnlPos ? 'text-[#00c0a8]' : 'text-[#FA6938]'
                        }`}
                      >
                        {pnlPos ? '+' : ''}
                        {strategy.unrealizedPnlPct}% Total
                      </span>
                    </div>
                    <div className='flex flex-col gap-0.5'>
                      <span className='text-[9px] text-[#546462] tracking-[0.18em] uppercase font-[900] mb-0.5'>
                        RISK RULES
                      </span>
                      <span className='text-[16px] font-[900] text-white tracking-wide'>
                        TP: {strategy.riskRules.tp}%
                      </span>
                      <span className='text-[11px] text-[#546462] font-[700]'>
                        SL: {strategy.riskRules.sl}%
                      </span>
                    </div>
                  </div>

                  {/* Right: Action Buttons */}
                  <div className='flex items-center gap-2'>
                    <button className='border border-[#1f4d47] rounded-lg px-2 py-[5px] cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
                      <span
                        className='h-[10px] w-[10px] inline-block bg-center bg-cover'
                        style={{ backgroundImage: `url("/images/plus.svg")` }}
                      ></span>
                      <span
                        onClick={() => setDepositOpen(true)}
                        className='text-[8px] font-[900] tracking-[0.1em] text-[#009883]'
                      >
                        DEPOSIT
                      </span>
                    </button>
                    <button className='border border-[#1f4d47] rounded-lg px-2 py-[5px] cursor-pointer hover:bg-[#1f4d47]/10 hover:border-[#1f4d47]/70 transition-colors bg-transparent flex items-center gap-1.5 text-[#009883] text-[10px] font-bold tracking-[0.1em]'>
                      <span
                        className='h-[10px] w-[10px] inline-block bg-center bg-cover'
                        style={{ backgroundImage: `url("/images/minus.svg")` }}
                      ></span>
                      <span
                        onClick={() => setWithdrawOpen(true)}
                        className='text-[8px] font-[900] tracking-[0.1em] text-[#009883]'
                      >
                        WITHDRAW
                      </span>
                    </button>
                    <button
                      onClick={() => {
                        setId(strategy.id)
                        setOpenStopModal(true)
                      }}
                      className='border bg-pad border-padborder rounded-lg px-2 py-[5px] cursor-pointer hover:bg-pad2 hover:border-padborde2 transition-colors flex items-center gap-1.5 tracking-[0.1em]'
                    >
                      <span
                        className='h-[10px] w-[10px] inline-block bg-center bg-cover'
                        style={{ backgroundImage: `url("/images/pad.svg")` }}
                      ></span>
                      <span className='text-[8px] font-[900] tracking-[0.1em] text-[#FA6938]'>
                        STOP COPY
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Deploy New Vault */}
        <button
          onClick={() => setShowModal(true)}
          className='border border-dashed border-[#162030] rounded-xl py-8 flex flex-col items-center gap-2 cursor-pointer hover:border-[#1e3040] transition-colors w-full bg-transparent mt-5'
        >
          <span
            className='h-[24px] w-[24px] inline-block bg-center bg-cover'
            style={{ backgroundImage: `url("/images/deploy.svg")` }}
          ></span>
          <span className='text-[10px] text-[#46514f] group-hover:text-[#3a4f60] tracking-[0.15em] uppercase transition-colors font-[900]'>
            DEPLOY NEW STRATEGY VAULT
          </span>
        </button>
      </div>

      <DepositModal
        open={depositOpen}
        onClose={() => setDepositOpen(false)}
        vaultPda={masterVault?.vaultPda ?? ''}
      />
      <WithdrawModal
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        vaultPda={masterVault?.vaultPda ?? ''}
      />
    </div>
  )
}

export default MasterMode
