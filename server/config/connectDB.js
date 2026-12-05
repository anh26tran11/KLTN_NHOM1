import mongoose from "mongoose";
import dotenv from 'dotenv';
import dns from 'dns';
dotenv.config();

try {
    // Attempt to set public DNS servers for resolving SRV records on networks with strict DNS
    dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch {
    // Ignore in restricted environments
}

const getFallbackUri = (srvUri) => {
    if (process.env.MONGODB_FALLBACK_URL) {
        return process.env.MONGODB_FALLBACK_URL;
    }
    return srvUri;
};

let connectionPromise = null;

async function connectDB() {
    if (mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }
    if (connectionPromise) {
        return connectionPromise;
    }
    if (!process.env.MONGODB_URL) {
        throw new Error(
            "Vui lòng cung cấp MONGODB_URL trong tệp .env"
        );
    }

    const isVercel = process.env.VERCEL === "1";

    connectionPromise = (async () => {
        try {
            await mongoose.connect(process.env.MONGODB_URL);
        } catch (connErr) {
            console.warn("⚠️ MONGODB_URL connection failed:", connErr.message);
            const fallbackUri = getFallbackUri(process.env.MONGODB_URL);
            if (fallbackUri !== process.env.MONGODB_URL) {
                try {
                    console.log("Attempting fallback URI connection...");
                    await mongoose.connect(fallbackUri);
                } catch (atlasErr) {
                    console.warn("⚠️ Fallback Atlas URI failed:", atlasErr.message);
                    if (isVercel) throw atlasErr;
                    console.log("Attempting fallback to local MongoDB (127.0.0.1:27017)...");
                    await mongoose.connect("mongodb://127.0.0.1:27017/RestoHub");
                    console.log("✅ Connected to local MongoDB fallback");
                }
            } else {
                if (isVercel) throw connErr;
                try {
                    console.log("Attempting fallback to local MongoDB (127.0.0.1:27017)...");
                    await mongoose.connect("mongodb://127.0.0.1:27017/RestoHub");
                    console.log("✅ Connected to local MongoDB fallback");
                } catch {
                    throw connErr;
                }
            }
        }
        return mongoose.connection;
    })()
        .catch((error) => {
            console.error("MongoDB connect error", error);
            throw error;
        })
        .finally(() => {
            connectionPromise = null;
        });

    return connectionPromise;
}

export default connectDB