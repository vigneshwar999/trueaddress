import type { Abi } from "viem";
import taskJson from "../abi/taskAbi.json";

type AbiFile = Abi | { abi: Abi };
const unwrap = (j: AbiFile): Abi => ("abi" in j ? j.abi : j);

/** Primus Network task contract ABI, from @primuslabs/network-core-sdk 0.1.19 (see abi/README.md). */
export const taskAbi = unwrap(taskJson as AbiFile);

export const PRIMUS_TASK = {
  84532: "0xC02234058caEaA9416506eABf6Ef3122fCA939E8",
  8453: "0x151cb5eD5D10A42B607bB172B27BDF6F884b9707",
} as const;

/** The wallet that submits TrueAddress's Primus tasks (Base Sepolia). */
export const TRUEADDRESS_SUBMITTER = "0x45B8Ee5158294F9663ecD4716Bb06E05CE5271cd";
