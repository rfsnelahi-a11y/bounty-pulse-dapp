
import { ethers } from "ethers";

import BountyPulse from "../contract/BountyPulse.json";

import {
    CONTRACT_ADDRESS
} from "./config.js";

import {
    getSigner,
    getProvider
} from "./wallet.js";

export function getContract() {
    return new ethers.Contract(
        CONTRACT_ADDRESS,
        BountyPulse.abi,
        getSigner()
    );
}

export function getReadOnlyContract() {
    return new ethers.Contract(
        CONTRACT_ADDRESS,
        BountyPulse.abi,
        getProvider()
    );
}

