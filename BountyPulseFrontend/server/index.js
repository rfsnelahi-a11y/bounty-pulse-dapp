
import express from "express";
import cors from "cors";
import multer from "multer";
import dotenv from "dotenv";

dotenv.config();

const app = express();

const PORT =
    Number(process.env.PORT) || 3001;

app.use(
    cors({
        origin: true
    })
);

app.use(
    express.json()
);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 25 * 1024 * 1024
    }
});

app.get("/", (req, res) => {
    res.json({
        success: true,
        message:
            "BountyPulse Pinata server is running."
    });
});

app.post(
    "/upload",
    upload.single("file"),
    async (req, res) => {
        try {
            if (!req.file) {
                return res.status(400).json({
                    success: false,
                    error:
                        "No file uploaded."
                });
            }

            const jwt =
                process.env.PINATA_JWT;

            if (!jwt) {
                return res.status(500).json({
                    success: false,
                    error:
                        "PINATA_JWT is not configured."
                });
            }

            const formData =
                new FormData();

            const blob = new Blob(
                [req.file.buffer],
                {
                    type:
                        req.file.mimetype ||
                        "application/octet-stream"
                }
            );

            formData.append(
                "file",
                blob,
                req.file.originalname
            );

            const pinataResponse =
                await fetch(
                    "https://uploads.pinata.cloud/v3/files",
                    {
                        method: "POST",
                        headers: {
                            Authorization:
                                `Bearer ${jwt}`
                        },
                        body: formData
                    }
                );

            const data =
                await pinataResponse.json();

            if (!pinataResponse.ok) {
                console.error(
                    "Pinata error:",
                    data
                );

                return res.status(
                    pinataResponse.status
                ).json({
                    success: false,
                    error:
                        data.message ||
                        data.error ||
                        "Pinata upload failed."
                });
            }

            const cid =
                data?.data?.cid ||
                data?.cid;

            if (!cid) {
                console.error(
                    "Unexpected Pinata response:",
                    data
                );

                return res.status(500).json({
                    success: false,
                    error:
                        "Pinata did not return a CID."
                });
            }

            return res.json({
                success: true,
                cid
            });

        } catch (error) {
            console.error(
                "Upload error:",
                error
            );

            return res.status(500).json({
                success: false,
                error:
                    error.message ||
                    "Unexpected upload error."
            });
        }
    }
);

app.listen(
    PORT,
    () => {
        console.log(
            `BountyPulse Pinata server running on http://localhost:${PORT}`
        );
    }
);

