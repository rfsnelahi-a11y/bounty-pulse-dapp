
import {
    PINATA_API_URL,
    PINATA_GATEWAY
} from "./config.js";

export async function uploadToPinata(file) {
    if (!file) {
        throw new Error("No file selected.");
    }

    const formData = new FormData();

    formData.append(
        "file",
        file
    );

    const response = await fetch(
        `${PINATA_API_URL}/upload`,
        {
            method: "POST",
            body: formData
        }
    );

    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error(
            "Pinata server returned an invalid response."
        );
    }

    if (!response.ok) {
        throw new Error(
            data.error ||
            "Pinata upload failed."
        );
    }

    if (!data.cid) {
        throw new Error(
            "Pinata server did not return a CID."
        );
    }

    return data.cid;
}

export function getIPFSUrl(cid) {
    if (!cid) {
        return "";
    }

    return `${PINATA_GATEWAY}${cid}`;
}

/**
 * Fetch a text CID and return its contents.
 *
 * Useful for bounty-details.txt or other text metadata.
 */
export async function fetchIPFSText(cid) {
    if (!cid) {
        return "";
    }

    const response = await fetch(
        getIPFSUrl(cid)
    );

    if (!response.ok) {
        throw new Error(
            `Could not load IPFS content (${response.status}).`
        );
    }

    return await response.text();
}

/**
 * Determine whether a CID points to an image.
 */
export function isImageCID(cid) {
    if (!cid) {
        return false;
    }

    return true;
}

