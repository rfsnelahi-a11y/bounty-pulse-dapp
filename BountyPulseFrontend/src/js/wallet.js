
import { ethers } from "ethers";

let provider = null;
let signer = null;
let currentAddress = null;

function ensureMetaMask() {
    if (!window.ethereum) {
        throw new Error(
            "MetaMask is not installed. Please install MetaMask first."
        );
    }
}

export async function detectWallet() {
    ensureMetaMask();

    provider = new ethers.BrowserProvider(window.ethereum);

    const accounts = await provider.send(
        "eth_accounts",
        []
    );

    if (accounts.length === 0) {
        signer = null;
        currentAddress = null;
        return null;
    }

    currentAddress = ethers.getAddress(accounts[0]);
    signer = await provider.getSigner();

    return currentAddress;
}

export async function connectWallet() {
    ensureMetaMask();

    provider = new ethers.BrowserProvider(window.ethereum);

    const accounts = await provider.send(
        "eth_requestAccounts",
        []
    );

    if (accounts.length === 0) {
        throw new Error("No wallet account was selected.");
    }

    currentAddress = ethers.getAddress(accounts[0]);
    signer = await provider.getSigner();

    return currentAddress;
}

export function getProvider() {
    ensureMetaMask();

    if (!provider) {
        provider = new ethers.BrowserProvider(
            window.ethereum
        );
    }

    return provider;
}

export function getSigner() {
    if (!signer) {
        throw new Error(
            "Wallet is not connected."
        );
    }

    return signer;
}

export function getCurrentAccount() {
    return currentAddress;
}

/**
 * Listen for MetaMask account changes.
 *
 * The callback receives:
 *   null      -> wallet disconnected
 *   address   -> new active wallet
 */
export function setupAccountListener(callback) {
    ensureMetaMask();

    window.ethereum.removeListener(
        "accountsChanged",
        handleAccountsChanged
    );

    window.ethereum.on(
        "accountsChanged",
        handleAccountsChanged
    );

    async function handleAccountsChanged(accounts) {
        if (accounts.length === 0) {
            signer = null;
            currentAddress = null;

            callback(null);
            return;
        }

        provider = new ethers.BrowserProvider(
            window.ethereum
        );

        currentAddress =
            ethers.getAddress(accounts[0]);

        signer =
            await provider.getSigner();

        callback(currentAddress);
    }
}

